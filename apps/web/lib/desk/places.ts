/**
 * Going back to where the GM just was, like a browser. Zooming out is a different question: it goes up a level.
 *
 * The browser's own history is the only record of the route, so its Back button, Alt+Left and these controls always agree.
 * All that is kept here is what each entry in it is called.
 */
export type Place = Readonly<{ id: string; name: string; world: string }>;
export type Stop = Place & Readonly<{ key: string; path: string }>;
type Entry = Readonly<{ key: string; url: string | null }>;
type BrowserHistory = EventTarget & { entries(): readonly Entry[]; readonly currentEntry: (Entry & { index: number }) | null; traverseTo(key: string): { committed: Promise<unknown>; finished: Promise<unknown> } };

const KEPT = "relic.places", MOST = 8;
/** Missing in older browsers, which still have their own Back button. */
export const browserHistory = (): BrowserHistory | null => typeof window === "undefined" ? null : (window as unknown as { navigation?: BrowserHistory }).navigation ?? null;

const pathOf = (url: string | null) => { try { return url ? new URL(url).pathname : ""; } catch { return ""; } };
function names(): Record<string, Place> {
  try { const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? "{}"); return kept && typeof kept === "object" ? kept : {}; } catch { return {}; }
}

/** Says what the page being looked at is called. */
export function callThis(place: Place) {
  begun = true;
  const history = browserHistory(), here = history?.currentEntry;
  if (!history || !here) return;
  const was = names(), still = new Set(history.entries().map(e => e.key));
  try { sessionStorage.setItem(KEPT, JSON.stringify({ ...Object.fromEntries(Object.entries(was).filter(([key]) => still.has(key))), [here.key]: place })); } catch { /* a private window remembers nothing */ }
}
/** Whether this tab has already shown a page. Until then, what is drawn has to match what the server sent. */
let begun = false;
/** Whether the page now arriving was reached by going back or forward, so it may be showing how things were. */
let returned = false;
export const noteMove = (type: string | null | undefined) => { returned = type === "traverse"; };
export const hasReturned = () => { const was = returned; returned = false; return was; };
export const hasBegun = () => begun;
export const isCalled = (key: string | undefined) => !!key && key in names();

export type Ways = Readonly<{ back: readonly Stop[]; forward: readonly Stop[] }>;
export const NOWHERE: Ways = { back: [], forward: [] };

/** Where Back and Forward lead, nearest first. The same place twice in a row is one stop, and another world's are left out. */
export function waysFrom(entries: readonly Entry[], at: number, called: Readonly<Record<string, Place>>, here: Place): Ways {
  const along = (step: 1 | -1) => {
    const stops: Stop[] = [];
    for (let i = at + step, last = here.id; i >= 0 && i < entries.length && stops.length < MOST; i += step) {
      const entry = entries[i]!, place = called[entry.key];
      if (!place || place.world !== here.world || place.id === last) continue;
      last = place.id; stops.push({ ...place, key: entry.key, path: pathOf(entry.url) });
    }
    return stops;
  };
  return { back: along(-1), forward: along(1) };
}
export function waysHere(here: Place): Ways {
  const history = browserHistory(), at = history?.currentEntry?.index ?? -1;
  return !history || at < 0 ? NOWHERE : waysFrom(history.entries(), at, names(), here);
}
export function goTo(stop: Stop) {
  // Overtaken by another press, which is where the GM wants to be instead.
  const going = browserHistory()?.traverseTo(stop.key);
  going?.committed.catch(() => {}); going?.finished.catch(() => {});
}
