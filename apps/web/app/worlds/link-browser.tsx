"use client";

import { useEffect, useRef, useState } from "react";
import type { LinkedBrowser } from "@/lib/world/world-access";
import { joinBrowser, makeBrowserCode, removeBrowser } from "./actions";

/** On the browser that has the worlds: a code for one more browser, and the ones already let in. */
export function LinkBrowser({ browsers }: { browsers: readonly LinkedBrowser[] }) {
  const [code, setCode] = useState<string | null>(null), [busy, setBusy] = useState(false), [said, setSaid] = useState("");
  const make = async () => {
    setBusy(true); setSaid("");
    try { const next = await makeBrowserCode(); if (!next) throw new Error(); setCode(next); }
    catch { setSaid("Couldn’t make a code. Try again."); }
    finally { setBusy(false); }
  };
  return <details open={browsers.length > 0 || undefined}>
    <summary>Use another browser</summary>
    <p>Anyone with the code can change everything here.</p>
    {code ? <>
      <label>Code (works once, for 10 minutes)<input readOnly value={code} onFocus={event => event.target.select()} /></label>
      <p>In the other browser: Your worlds → Open worlds from another browser.</p>
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(`${window.location.origin}/worlds#code=${code}`); setSaid("Link copied"); }
        catch { setSaid("Select the code and copy it yourself."); }
      }}>Copy link</button>
    </> : <button type="button" disabled={busy} onClick={make}>Make a code</button>}
    <p role="status">{said}</p>
    {browsers.map(browser => <form key={browser.id} action={removeBrowser}>
      <input type="hidden" name="browser" value={browser.id} />
      <div><p style={{ flex: "1 1 200px" }}>{browser.label}, added {new Date(browser.addedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}</p>
        <button type="submit" aria-label={`Remove ${browser.label}`}>Remove</button></div>
    </form>)}
  </details>;
}

/** On the other one. A copied link brings the code with it, after the #, so it never reaches a server log. */
export function JoinBrowser() {
  const details = useRef<HTMLDetailsElement>(null), [code, setCode] = useState("");
  useEffect(() => {
    const given = /^#code=([0-9A-Z-]{10,12})$/i.exec(window.location.hash)?.[1];
    if (!given) return;
    setCode(given);
    if (details.current) details.current.open = true;
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }, []);
  return <details ref={details}>
    <summary>Open worlds from another browser</summary>
    <p>In the other browser: Your worlds → Use another browser → Make a code.</p>
    <form action={joinBrowser}><label>Code
      <input name="code" required autoComplete="off" spellCheck={false} maxLength={14} placeholder="XXXXX-XXXXX" value={code} onChange={event => setCode(event.target.value)} />
    </label><button type="submit">Open worlds</button></form>
  </details>;
}
