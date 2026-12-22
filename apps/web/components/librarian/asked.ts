/** A request made on one screen for the Librarian on the next. It is kept by the tab and not by the address, so no link can ask for anything. */
const KEY = "relic:asked";
/** Read by Relic itself, so it needs no model to understand it. */
export const NEXT_SESSION = "Prepare the next session";
export const askOnArrival = (text: string) => { try { sessionStorage.setItem(KEY, text); } catch { /* Private windows may refuse. The GM can still ask there. */ } };
export function takeAsked(): string | null {
  try { const text = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); return text; } catch { return null; }
}
