"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {microphone,pcm,commandActive} from "@/lib/stage/microphone";
import {manifest,saveClip,upload} from "@/lib/stage/segments";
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
  const lease=useRef<Awaited<ReturnType<typeof microphone>>|null>(null);
  const controller=useRef<AbortController|null>(null);
  const [cloudMessage,setCloudMessage]=useState("");
  const [paused,setPaused]=useState(false);
  const pauseCloud=useCallback(()=>{
    controller.current?.abort();
    setPaused(true);
    if(key.current)void manifest(key.current,m=>{m.cloud=false}).catch(()=>setCloudMessage("Check local storage."));
    setCloudMessage("Uploads paused. Recording locally.");
  },[]);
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
    lease.current?.release();
    lease.current=null;
  }, []);

  const startSpeech = useCallback(async (request: number) => {
    const constructor = (window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition;
    if (!constructor?.available) {
      setState(current => ({ ...current, message: "This browser can’t transcribe on its own. The recording stays on this device." }));
      return;
    }
    const availability = await constructor.available({ langs: ["en-US"], processLocally: true });
    if (commandActive() || pendingStart.current !== request || recorder.current?.state !== "recording") return;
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

  const start = useCallback(async (sessionId: string, recordingId: string,cloud=false): Promise<boolean> => {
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
      setCloudMessage("");setPaused(false);
      const mic=await microphone("session",()=>fail("Microphone disconnected."));
      const nextStream=mic.stream;
      if (pendingStart.current !== request) {
        mic.release();
        return false;
      }
      lease.current=mic;
      const localKey=key.current;
      const control=new AbortController();
      controller.current=cloud?control:null;
      let finish:(()=>Promise<void>)|undefined;
      let saved=Promise.resolve(),sent=Promise.resolve(),broken=false;
      function status(value:string){if(key.current===localKey&&!control.signal.aborted)setCloudMessage(value)}
      function schedule(){
        if(control.signal.aborted)return;
        sent=sent.then(()=>upload(localKey,control.signal,status)).catch(error=>{
          status((error instanceof Error?error.message:"Upload interrupted.")+" Audio stays local. Resume in Local recordings.");
          control.abort();
        });
      }
      if(cloud){
        try{
          await manifest(localKey,()=>{},true);
          finish=await pcm(nextStream,60,(blob,offset)=>{
            saved=saved.then(()=>saveClip(localKey,blob,offset)).then(schedule).catch(()=>{
              broken=true;control.abort();setCloudMessage("A clip could not be stored. Check free space. The recording goes on.");
            });
          });
          status("OpenAI · waiting for first minute");
        }catch{broken=true;setCloudMessage("OpenAI could not be reached. Still recording on this device.")}
      }
      if(pendingStart.current!==request){control.abort();await finish?.();mic.release();return false}
      function command(event:Event){
        const muted=(event as CustomEvent<boolean>).detail;
        if(muted){
          if(speech.current){speech.current.onresult=null;speech.current.stop();speech.current=null}
        }else if(!cloud&&pendingStart.current===request){
          speechIndex.current=0;void startSpeech(request).catch(()=>{});
        }
        if(cloud)void manifest(localKey,m=>{
          const time=Date.now()-m.started;
          if(muted)m.commands.push([time]);else m.commands.at(-1)?.push(time);
        }).catch(()=>{});
      }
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
          window.removeEventListener("relic:command",command);
          stopTracks();
          if(finish){
            try{
              await finish();await saved;
              await manifest(localKey,m=>{
                m.sealed=!broken&&!fatal.current;
                if(m.sealed&&m.days&&m.clips.every(c=>c.done))m.expires??=Date.now()+m.days*86400000;
              });
            }catch{status("The audio is kept on this device, but not all of it was split into clips.")}
          }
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
      window.addEventListener("relic:command",command);
      setState({ ...EMPTY, status: "recording" });
      if(!cloud&&!commandActive())void startSpeech(request).catch(error => setState(current => ({ ...current, message: errorMessage(error) })));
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
    controller.current?.abort();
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
  }, [stopTracks]);
  useEffect(()=>()=>{if(state.audioUrl)URL.revokeObjectURL(state.audioUrl)},[state.audioUrl]);

  return { state, start, stop, updateTranscript, discard,cloudMessage,pauseCloud,paused };
}
