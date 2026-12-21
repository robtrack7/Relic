"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Review } from "@/lib/narrative/session-review";
import type { AfterPlay } from "@/lib/narrative/story-change";

export type Seen = Readonly<{ view: AfterPlay; review: Review; problem?: string; saved?: number; left?: number }>;
/** How the page talks to Relic. Stories hand over their own. */
export type AfterPlayPort = Readonly<{ look(): Promise<Seen>; act(action: Record<string, unknown>): Promise<Seen> }>;

const LOST = "Couldn’t reach Relic. Check your connection and try again.";
export function overWire(session: string): AfterPlayPort {
  const answer = async (response: Response) => {
    const body = await response.json().catch(() => null);
    if (!response.ok || !body) throw new Error(body?.message ?? LOST);
    return body as Seen;
  };
  // The same model choice as the Librarian's panel, while Relic offers one.
  const picked = () => { try { return JSON.parse(localStorage.getItem("relic:librarian-model") ?? "{}"); } catch { return {}; } };
  return {
    look: () => fetch(`/api/settlement?session=${session}`).then(answer),
    act: action => fetch("/api/settlement", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...(action.do === "read" ? picked() : {}), ...action, session }) }).then(answer)
  };
}

/** The session after play, kept up to date while the Librarian reads. One thing is saved at a time. */
export function useAfterPlay(port: AfterPlayPort, initial: AfterPlay, onReview: (review: Review) => void) {
  const [view, setView] = useState(initial), [busy, setBusy] = useState(""), [problem, setProblem] = useState("");
  const told = useRef(onReview);
  useEffect(() => { told.current = onReview; });
  const take = useCallback((seen: Seen) => { setView(seen.view); told.current(seen.review); }, []);
  useEffect(() => {
    if (view.state !== "reading" || busy) return;
    let here = true;
    const timer = setTimeout(() => void port.look().then(seen => { if (here) take(seen); }).catch(() => { if (here) setView(v => ({ ...v })); }), 2000);
    return () => { here = false; clearTimeout(timer); };
  }, [view, busy, port, take]);
  const act = useCallback(async (action: Record<string, unknown>, what = String(action.do)): Promise<Seen | null> => {
    setBusy(what); setProblem("");
    try {
      const seen = await port.act(action);
      take(seen);
      if (seen.problem) { setProblem(seen.problem); return null; }
      return seen;
    } catch (error) { setProblem(error instanceof Error ? error.message : LOST); return null; }
    finally { setBusy(""); }
  }, [port, take]);
  return { view, busy, problem, act };
}
export type AfterPlayState = ReturnType<typeof useAfterPlay>;
