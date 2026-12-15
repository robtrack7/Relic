// These preferences are optional. Private windows may deny storage access.
type Preference = "relic.voice.shortcut" | "relic.dice.mode";
export function readPlayPreference(key:Preference) {
  try { return window.localStorage.getItem(key); }
  catch { return null; }
}
export function savePlayPreference(key:Preference,value:string) {
  try { window.localStorage.setItem(key,value); }
  catch { /* Keep the current selection in the mounted control. */ }
}
