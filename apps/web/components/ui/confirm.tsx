"use client";
import type { ReactNode, RefObject } from "react";
import { FloatingSurface } from "./floating-surface";
import styles from "./confirm.module.css";

/** Asks once before something goes, beside the button that asked for it. Says what goes, and what stays or can be brought back. */
export function Confirm({ triggerRef, title, children, act, keep = "Cancel", busy, onClose, onConfirm }: {
  triggerRef: RefObject<HTMLElement | null>; title: string; children?: ReactNode; /** What the button that does it says. */ act: string; keep?: string; busy?: boolean; onClose: (restore: boolean) => void; onConfirm: () => void;
}) {
  return <FloatingSurface open onClose={onClose} triggerRef={triggerRef} label={title} placement="bottom" align="center" role="dialog" width={290}>
    <div className={styles.ask} onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation(); }}>
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
      <div><button type="button" autoFocus onClick={() => onClose(true)}>{keep}</button><button type="button" data-act disabled={busy} onClick={onConfirm}>{act}</button></div>
    </div>
  </FloatingSurface>;
}
