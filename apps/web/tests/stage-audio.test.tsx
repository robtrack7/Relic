import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStageAudio } from "@/components/desk/use-stage-audio";
import { LocalRecordings } from "@/components/desk/local-recordings";
import { TranscriptPanel } from "@/components/desk/stage-carriage";

vi.mock("@/lib/stage/segments",()=>({manifest:async()=>undefined}));
const saveChunk = vi.fn(async (_key: string, _index: number, _blob: Blob) => undefined);
const loadChunks = vi.fn(async (_key: string) => [new Blob(["audio"], { type: "audio/webm" })]);
const clearChunks = vi.fn(async (_key: string) => undefined);
vi.mock("@/lib/stage/audio-recorder", () => ({
  interruptedSegments: async () => ["session-1/recording-1"],
  clearLocalAudioChunks: (key: string) => clearChunks(key),
  loadLocalAudioChunks: (key: string) => loadChunks(key),
  localAudioKey: (sessionId: string, recordingId: string) => `${sessionId}/${recordingId}`,
  saveLocalAudioChunk: (key: string, index: number, blob: Blob) => saveChunk(key, index, blob)
}));

let latestRecorder: MockRecorder | null = null;
let latestSpeech: MockSpeech | null = null;
let getUserMedia: ReturnType<typeof vi.fn>;

class MockRecorder {
  state: RecordingState = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_stream: MediaStream) { latestRecorder = this; }
  start(_timeslice?: number) { this.state = "recording"; }
  stop() { this.ondataavailable?.({ data: new Blob(["audio"], { type: this.mimeType }) }); this.state = "inactive"; this.onstop?.(); }
}

class MockSpeech {
  static available = vi.fn(async () => "available" as const);
  continuous = false;
  interimResults = false;
  lang = "";
  processLocally = false;
  onerror: ((event: Event & { error?: string }) => void) | null = null;
  onresult: ((event: Event & { resultIndex?: number; results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }> }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() { latestSpeech = this; }
  start() { /* mocked browser speech service */ }
  stop() { this.onend?.(); }
}

afterEach(() => { cleanup(); vi.clearAllMocks(); latestRecorder = null; latestSpeech = null; });

beforeEach(() => {
  getUserMedia = vi.fn(async () => ({ clone(){return this},getTracks: () => [{ stop: vi.fn(),addEventListener:vi.fn() }] }) as unknown as MediaStream);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  vi.stubGlobal("MediaRecorder", MockRecorder);
  vi.stubGlobal("SpeechRecognition", MockSpeech);
  vi.stubGlobal("URL", { ...URL, createObjectURL: vi.fn(() => "blob:local"), revokeObjectURL: vi.fn() });
});

describe("useStageAudio", () => {
  it("starts the local recorder even when browser audio startup stalls",async()=>{
    const close=vi.fn(async()=>{});
    const suspended=vi.fn(()=>new Promise<void>(()=>{}));
    vi.stubGlobal("AudioContext",class {
      resume=suspended;
      audioWorklet={addModule:async()=>{}};
      close=close;
    });
    vi.useFakeTimers();
    try{
      const {result}=renderHook(()=>useStageAudio());
      await act(async()=>{
        const starting=result.current.start("session-1","recording-1",true);
        await vi.advanceTimersByTimeAsync(5100);
        expect(await starting).toBe(true);
      });
      expect(suspended).toHaveBeenCalledOnce();
      expect(close).toHaveBeenCalledOnce();
      expect(result.current.cloudMessage).toMatch(/Still recording on this device/);
      expect(result.current.state.status).toBe("recording");
      await act(async()=>result.current.stop());
    }finally{vi.useRealTimers();vi.unstubAllGlobals()}
  });
  it("records locally, uses on-device speech, and exposes a review transcript after stop", async () => {
    const onError = vi.fn();
    const { result } = renderHook(() => useStageAudio({ onError }));
    await act(async () => { expect(await result.current.start("session-1", "recording-1")).toBe(true); });
    expect(result.current.state.status).toBe("recording");
    latestSpeech?.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "The bell rings" } }] } as unknown as Event & { resultIndex?: number; results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }> });
    latestSpeech?.onresult?.({ resultIndex: 1, results: [{ isFinal: true, 0: { transcript: "The bell rings" } }, { isFinal: true, 0: { transcript: "and the chain falls" } }] } as unknown as Event & { resultIndex?: number; results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }> });
    await act(async () => result.current.stop());
    await waitFor(() => expect(result.current.state.status).toBe("review"));
    expect(result.current.state.transcript).toBe("The bell rings and the chain falls");
    expect(result.current.state.audioUrl).toBe("blob:local");
    expect(saveChunk).toHaveBeenCalledWith("session-1/recording-1", 0, expect.any(Blob));
    expect(onError).not.toHaveBeenCalled();
  });

  it("leaves a recoverable error when microphone permission is declined", async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));
    const onError = vi.fn();
    const { result } = renderHook(() => useStageAudio({ onError }));
    await act(async () => { expect(await result.current.start("session-1", "recording-2")).toBe(false); });
    expect(result.current.state.status).toBe("error");
    expect(result.current.state.message).toMatch(/declined/);
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/declined/));
  });

  it("cancels a pending permission request when the Stage unmounts or the user stops", async () => {
    let resolvePermission!: (stream: MediaStream) => void;
    const tracks = [{ stop: vi.fn(),addEventListener:vi.fn() }];
    getUserMedia.mockImplementationOnce(() => new Promise(resolve => { resolvePermission = resolve; }));
    const { result } = renderHook(() => useStageAudio());
    const starting = result.current.start("session-1", "recording-3");
    await act(async () => result.current.stop());
    resolvePermission({clone(){return this}, getTracks: () => tracks } as unknown as MediaStream);
    await expect(starting).resolves.toBe(false);
    expect(tracks[0]!.stop).toHaveBeenCalled();
    expect(result.current.state.status).toBe("idle");
  });

  it("removes the interrupted recording when the matching review deletes it", async () => {
    render(<LocalRecordings sessionId="session-1" />);
    await screen.findByText("Local recordings (1)");
    act(() => { window.dispatchEvent(new CustomEvent("relic:recording-deleted", {detail:"session-1/recording-1"})); });
    expect(screen.queryByText("Local recordings (1)")).toBeNull();
  });

  it("requires review controls before transcript text reaches capture", async () => {
    const user = userEvent.setup();
    const onCapture = vi.fn(async () => undefined);
    const discard = vi.fn(async () => undefined);
    const audio = {
      state: { status: "review" as const, message: null, transcript: "The bell rings", audioUrl: "blob:local", chunkCount: 1 },
      updateTranscript: vi.fn(),
      discard
    };
    render(<TranscriptPanel audio={audio} error={null} onCapture={onCapture} />);
    expect((screen.getByRole("textbox", { name: "Transcript draft" }) as HTMLTextAreaElement).value).toBe("The bell rings");
    await user.click(screen.getByRole("button", { name: "Capture transcript" }));
    await waitFor(() => expect(onCapture).toHaveBeenCalledWith("The bell rings"));
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(discard).toHaveBeenCalled();
  });
});
