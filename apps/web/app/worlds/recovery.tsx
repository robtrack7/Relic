"use client";

import { useState } from "react";
import { makeRecoveryKey } from "./actions";

export function RecoveryKey() {
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function generate() {
    setBusy(true);
    setError("");
    try {
      const value = await makeRecoveryKey();
      if (!value) throw new Error();
      setKey(value);
    } catch { setError("Couldn’t make a key. Try again."); }
    finally { setBusy(false); }
  }
  return <details>
    <summary>Save a recovery key</summary>
    <p>This key opens all your worlds. Keep it in a password manager. A new key cancels the old one.</p>
    {key ? <label>One-time recovery key<input readOnly type="password" autoComplete="off" value={key} onFocus={e => e.target.select()} /></label>
      : <button type="button" disabled={busy} onClick={generate}>Generate new key</button>}
    {key && <button type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(key); setError("Copied"); }
      catch { setError("Select the key and copy it."); }
    }}>Copy key</button>}
    <p role="status">{error}</p>
  </details>;
}
