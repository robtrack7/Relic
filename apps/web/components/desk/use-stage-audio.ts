"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clearLocalAudioChunks, loadLocalAudioChunks, localAudioKey, saveLocalAudioChunk } from "@/lib/stage/audio-recorder";

type SpeechResultEvent = Event & { resultIndex?: number; results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }> };
type SpeechLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  processLocally?: boolean;
  onerror: ((event: Event & { error?: string }) => void) | null;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechConstructor = (new () => SpeechLike) & {
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<boolean | "available" | "downloadable" | "unavailable">;
};
type SpeechWindow = Window & { SpeechRecognition?: SpeechConstructor; webkitSpeechRecognition?: SpeechConstructor };

export type StageAudioState = Readonly<{
  status: "idle" | "requesting" | "recording" | "stopping" | "review" | "error";
  message: string | null;
  transcript: string;
  audioUrl: string | null;
  chunkCount: number;
}>;

const EMPTY: StageAudioState = { status: "idle", message: null, transcript: "", audioUrl: null, chunkCount: 0 };

function errorMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === "NotAllowedError") return "Microphone access was declined. Recording did not start.";
  return error instanceof Error ? error.message : "Local audio recording could not start.";
}

/** Local-first MediaRecorder plus on-device SpeechRecognition when the browser can guarantee it. */
export function useStageAudio({ onError }: { onError?: (message: string) => void } = {}) {
  const [state, setState] = useState<StageAudioState>(EMPTY);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const speech = useRef<SpeechLike | null>(null);
  const key = useRef<string | null>(null);
  const chunks = useRef<Blob[]>([]);
  const writes = useRef<Promise<void>[]>([]);
  const chunkIndex = useRef(0);
  const speechIndex = useRef(0);
  const pendingStart = useRef(0);
  const finalTranscript = useRef("");
  const fatal = useRef(false);

  const fail = useCallback((message: string) => {
    fatal.current = true;
    speech.current?.stop();
    speech.current = null;
    setState(current => ({ ...current, status: "error", message }));
    onError?.(message);
    if (recorder.current?.state !== "inactive") recorder.current?.stop();
  }, [onError]);

  const stopTracks = useCallback(() => {
    for (const track of stream.current?.getTracks() ?? []) track.stop();
    stream.current = null;
  }, []);

  const startSpeech = useCallback(async (request: number) => {
    const constructor = (window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition;
    if (!constructor?.available) {
      setState(current => ({ ...current, message: "On-device transcription is unavailable here. Audio remains local." }));
      return;
    }
    const availability = await constructor.available({ langs: ["en-US"], processLocally: true });
    if (pendingStart.current !== request || recorder.current?.state !== "recording") return;
    if (availability !== true && availability !== "available") {
      setState(current => ({ ...current, message: "This browser has no installed on-device speech pack. Audio remains local." }));
      return;
    }
    const recognition = new constructor();
    if (!("processLocally" in recognition)) {
      setState(current => ({ ...current, message: "This browser cannot guarantee local transcription. Audio remains local." }));
      return;
    }
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = "en-US";
    recognition.processLocally = true;
    recognition.onresult = event => {
      const parts: string[] = [];
      const start = event.resultIndex ?? speechIndex.current;
      for (let index = start; index < event.results.length; index++) {
        const result = event.results[index];
        if (result?.isFinal && result[0]?.transcript) parts.push(result[0].transcript.trim());
      }
      speechIndex.current = Math.max(speechIndex.current, event.results.length);
      if (parts.length) {
        finalTranscript.current = [...finalTranscript.current ? [finalTranscript.current] : [], ...parts].join(" ");
        setState(current => ({ ...current, transcript: finalTranscript.current }));
      }
    };
    recognition.onerror = event => {
      setState(current => ({ ...current, message: `Transcription stopped: ${event.error || "browser error"}. Audio remains local.` }));
    };
    speech.current = recognition;
    try { recognition.start(); } catch { speech.current = null; }
  }, []);

  const start = useCallback(async (sessionId: string, recordingId: string): Promise<boolean> => {
    if (recorder.current) return true;
    const request = pendingStart.current + 1;
    pendingStart.current = request;
    setState({ ...EMPTY, status: "requesting" });
    fatal.current = false;
    chunks.current = [];
    writes.current = [];
    chunkIndex.current = 0;
    speechIndex.current = 0;
    finalTranscript.current = "";
    key.current = localAudioKey(sessionId, recordingId);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("This browser cannot record audio locally.");
      const nextStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (pendingStart.current !== request) {
        for (const track of nextStream.getTracks()) track.stop();
        return false;
      }
      stream.current = nextStream;
      const nextRecorder = new MediaRecorder(nextStream);
      recorder.current = nextRecorder;
      nextRecorder.ondataavailable = event => {
        if (!event.data || event.data.size === 0 || !key.current) return;
        const index = chunkIndex.current++;
        chunks.current.push(event.data);
        const write = saveLocalAudioChunk(key.current, index, event.data);
        writes.current.push(write);
        void write.catch(error => fail(errorMessage(error)));
        setState(current => ({ ...current, chunkCount: index + 1 }));
      };
      nextRecorder.onerror = event => fail(errorMessage((event as Event & { error?: DOMException }).error));
      nextRecorder.onstop = () => {
        void (async () => {
          await Promise.allSettled(writes.current);
          const stored = key.current ? await loadLocalAudioChunks(key.current).catch(() => []) : [];
          const complete = stored.length === chunks.current.length ? stored : chunks.current;
          const blob = complete.length ? new Blob([...complete], { type: nextRecorder.mimeType || "audio/webm" }) : null;
          stopTracks();
          recorder.current = null;
          setState(current => ({ ...current, status: fatal.current ? "error" : "review", audioUrl: blob ? URL.createObjectURL(blob) : null, transcript: finalTranscript.current }));
        })().catch(error => fail(errorMessage(error)));
      };
      nextRecorder.start(1000);
      setState({ ...EMPTY, status: "recording" });
      void startSpeech(request).catch(error => setState(current => ({ ...current, message: errorMessage(error) })));
      return true;
    } catch (error) {
      if (pendingStart.current !== request) return false;
      stopTracks();
      recorder.current = null;
      fail(errorMessage(error));
      return false;
    }
  }, [fail, startSpeech, stopTracks]);

  const stop = useCallback(() => {
    pendingStart.current++;
    speech.current?.stop();
    speech.current = null;
    const current = recorder.current;
    if (!current) { setState(EMPTY); return; }
    setState(value => ({ ...value, status: "stopping" }));
    if (current.state !== "inactive") current.stop();
  }, []);

  const updateTranscript = useCallback((transcript: string) => setState(current => ({ ...current, transcript })), []);

  const discard = useCallback(async () => {
    if (key.current) {
      try { await clearLocalAudioChunks(key.current); }
      catch {
        setState(current => ({...current, message:"Local audio could not be deleted. Retry Discard before leaving."}));
        return false;
      }
    }
    if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
    setState(EMPTY);
    key.current = null;
    chunks.current = [];
    finalTranscript.current = "";
    return true;
  }, [state.audioUrl]);

  useEffect(() => () => {
    pendingStart.current++;
    speech.current?.stop();
    if (recorder.current?.state !== "inactive") recorder.current?.stop();
    stopTracks();
    if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
  }, [state.audioUrl, stopTracks]);

  return { state, start, stop, updateTranscript, discard };
}

