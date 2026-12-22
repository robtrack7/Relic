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
    } catch { setError("The new key could not be made. Try again before you leave this browser."); }
    finally { setBusy(false); }
  }
  return <details>
    <summary>Save a recovery key</summary>
    <p>Anyone with this key can take over access to all your worlds. Store it in a password manager. Generating a new key cancels the previous one.</p>
    {key ? <label>One-time recovery key<input readOnly type="password" autoComplete="off" value={key} onFocus={e => e.target.select()} /></label>
      : <button type="button" disabled={busy} onClick={generate}>Generate new key</button>}
    {key && <button type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(key); setError("Copied. Save the key before leaving this page."); }
      catch { setError("Select the key and copy it manually."); }
    }}>Copy key</button>}
    <p role="status">{error}</p>
  </details>;
}
