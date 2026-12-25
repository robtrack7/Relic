/** The mark for something with a board of its own. It is the Boards button's own symbol, so it means the same everywhere. */
export function BoardMark({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="2" y="2" width="5" height="5" rx="1.4" /><rect x="9" y="2" width="5" height="5" rx="1.4" /><rect x="2" y="9" width="5" height="5" rx="1.4" /><rect x="9" y="9" width="5" height="5" rx="1.4" /></svg>;
}

/** A level up, which is where zooming out leads. Going back to the last place has a mark of its own. */
export function UpMark({ size = 14 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 11.5v-9M3.25 6.25L7 2.5l3.75 3.75" /></svg>;
}
