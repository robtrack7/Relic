/** Work this server is doing now, so Stop can reach it from another page or after the first page has gone. */
type Work=Readonly<{stop:AbortController;/** Settles once nothing more will be written. */ended:Promise<void>}>;
const shared=globalThis as {relicRunning?:Map<string,Work>};
export const running=shared.relicRunning??=new Map<string,Work>();
