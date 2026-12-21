"use client";
import { useEffect, useRef, useState } from "react";
import { FloatingSurface } from "@/components/ui/floating-surface";
import { artFields, thumbnail, type Asset } from "@/lib/art/media";
import type { Entity } from "@/lib/story/model";
import { Picture } from "./picture";
import styles from "./menus.module.css";

/** A picture from the world's own art, from someone or somewhere already linked, or from this computer. */
export function PicturePicker({ triggerRef, linked, has, onClose, onPick }: {
  triggerRef: React.RefObject<HTMLElement | null>; linked: readonly Entity[]; has?: boolean;
  onClose: (restore: boolean) => void; onPick: (image: string | undefined) => void;
}) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "sending" | "failed">("loading");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const stop = new AbortController();
    fetch("/api/art", { signal: stop.signal }).then(async r => { if (!r.ok) throw new Error(); setAssets((await r.json()).assets); }).catch(() => {}).finally(() => { if (!stop.signal.aborted) setState("ready"); });
    return () => stop.abort();
  }, []);
  const send = async (chosen: File | undefined) => {
    if (!chosen) return;
    setState("sending");
    try {
      const name = chosen.name.replace(/\.\w+$/, "").replace(/[-_]+/g, " ").trim() || "Story picture";
      const r = await fetch("/api/art", { method: "POST", headers: { "x-description": encodeURIComponent(name.slice(0, 500)) }, body: chosen });
      if (!r.ok) throw new Error();
      onPick(artFields(await r.json()).image);
    } catch { setState("failed"); }
  };
  const nearby = linked.flatMap(e => e.image ? [{ id: e.id, name: e.name, image: e.image }] : []), taken = new Set(nearby.map(n => n.image));
  const all = [...nearby.map(n => ({ key: n.id, name: n.name, image: n.image, shown: n.image })), ...assets.map(a => ({ key: a.id, name: a.description, image: artFields(a).image, shown: thumbnail(artFields(a).image) ?? artFields(a).image })).filter(a => !taken.has(a.image))];
  return (
    <FloatingSurface open onClose={onClose} triggerRef={triggerRef} label="Choose a picture" placement="bottom" align="start" role="dialog" width={324}>
      <div className={styles.gallery}>{all.map(a => <button key={a.key} type="button" title={a.name} aria-label={a.name} onClick={() => onPick(a.image)}><Picture src={a.shown} width={180} height={120} /></button>)}</div>
      {!all.length ? <p className={styles.note}>{state === "loading" ? "Looking through the world’s pictures…" : "This world has no pictures yet. Add one from this computer."}</p> : null}
      {state === "failed" ? <p className={styles.note} role="alert">That picture couldn’t be added. Use a JPG, PNG or WebP up to 12 MB.</p> : null}
      <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={event => { void send(event.target.files?.[0]); event.target.value = ""; }} />
      <div className={styles.foot}>
        <button type="button" disabled={state === "sending"} onClick={() => file.current?.click()}>{state === "sending" ? "Adding…" : "From this computer"}</button>
        {has ? <button type="button" onClick={() => onPick(undefined)}>Remove picture</button> : null}
      </div>
    </FloatingSurface>
  );
}
