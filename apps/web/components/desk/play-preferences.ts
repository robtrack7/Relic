import { useSyncExternalStore } from "react";

// These preferences are optional. Private windows may deny storage access.
export type Preference = "relic.voice.shortcut" | "relic.voice.commands" | "relic.dice.mode" | "relic.voice.replies" | "relic.voice.stageReplies" | "relic.canvas.select" | "relic.canvas.keepFocus" | "relic.canvas.followKeys" | "relic.canvas.snapCards" | "relic.canvas.snapDots" | "relic.canvas.detail" | "relic.canvas.zoomSpeed";
export const PREFERENCE_EVENT = "relic:preference";
export function readPlayPreference(key:Preference) {
  try { return window.localStorage.getItem(key); }
  catch { return null; }
}
export function savePlayPreference(key:Preference,value:string) {
  try { window.localStorage.setItem(key,value); }
  catch { /* Keep the current selection in the mounted control. */ }
  // Mounted surfaces (the Librarian) follow a change made in Settings.
  window.dispatchEvent(new CustomEvent(PREFERENCE_EVENT,{detail:key}));
}
/** One preference, kept current while Settings changes it. */
export function usePlayPreference(key:Preference) {
  return useSyncExternalStore(changed => {
    window.addEventListener(PREFERENCE_EVENT,changed);
    return () => window.removeEventListener(PREFERENCE_EVENT,changed);
  }, () => readPlayPreference(key), () => null);
}
