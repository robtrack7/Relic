"use client";

import { useEffect, useState } from "react";
import {Recovery} from "./transcripts";
import { Button } from "@/components/ui/control";
import { clearLocalAudioChunks, interruptedSegments, loadLocalAudioChunks } from "@/lib/stage/audio-recorder";

/** A recording may have survived a refresh or a closed tab. Never resume a microphone automatically. */
export function LocalRecordings({ sessionId }: { sessionId: string }) {
  const [keys, setKeys] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    let active = true;
    const removed = new Set<string>();
    function deleted(event: Event) {
      const key = (event as CustomEvent<string>).detail;
      removed.add(key);
      setKeys(list => list.filter(k => k !== key));
      setCurrent(value => value?.key === key ? null : value);
    }
    window.addEventListener("relic:recording-deleted", deleted);
    interruptedSegments(sessionId).then(found => {
      if (active) setKeys(found.filter(k => !removed.has(k)));
    }).catch(() => {});
    return () => { active = false; window.removeEventListener("relic:recording-deleted", deleted); };
  }, [sessionId]);
  useEffect(() => () => { if (current) URL.revokeObjectURL(current.url); }, [current]);
  if (!keys.length) return null;
  async function open(key: string) {
    try {
      const parts = await loadLocalAudioChunks(key);
      if (!parts.length) { setError("No playback stream is available. Pending clips can still be transcribed."); return; }
      setCurrent({ key, url: URL.createObjectURL(new Blob([...parts], { type: parts[0]?.type || "audio/webm" })) });
      setError("");
    } catch { setError("Couldn’t load the recording. It may have been deleted in another tab."); }
  }
  async function remove(key: string) {
    if (!window.confirm("Delete this local recording? This cannot be undone.")) return;
    try {
      await clearLocalAudioChunks(key);
      setCurrent(null);
      setKeys(list => list.filter(k => k !== key));
      setError("");
    } catch { setError("Couldn’t delete the recording. Try again."); }
  }
  return <details><summary>Local recordings ({keys.length})</summary>
    <p>These recordings remain in this browser. Interrupted recordings may be incomplete.</p>
    {keys.map((key,i) => <div key={key}>
      <Recovery id={key}/>
      <Button variant="secondary" onClick={() => void open(key)}>Review audio {i+1}</Button>
      {current?.key === key && <><audio controls style={{width:"100%"}} src={current.url} />
        <a href={current.url} download={"session-audio-" + (i+1)}>Download</a>
        </>}
      <Button variant="quiet" onClick={() => void remove(key)}>Delete audio</Button>
    </div>)}
    {error && <p role="alert">{error}</p>}
  </details>;
}
