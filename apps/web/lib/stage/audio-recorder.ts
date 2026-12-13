const DATABASE = "relic-stage-audio";
const STORE = "chunks";

type AudioChunkRow = Readonly<{ key: string; index: number; blob: Blob }>;

export function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("Local audio storage is unavailable."));
    const request = indexedDB.open(DATABASE, 2);
    request.onupgradeneeded = () => {
      if(!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE,{keyPath:["key","index"]});
      request.result.createObjectStore("manifests",{keyPath:"key"});
      request.result.createObjectStore("clips",{keyPath:["key","offset"]});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Local audio storage could not open."));
  });
}

/** Stores a chunk on this device only. No upload or remote provider is involved. */
export async function saveLocalAudioChunk(key: string, index: number, blob: Blob): Promise<void> {
  const db = await openDatabase();
  try { await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ key, index, blob } satisfies AudioChunkRow);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("Local audio chunk could not be saved."));
  }); } finally {db.close()}
}

export async function loadLocalAudioChunks(key: string): Promise<readonly Blob[]> {
  const db = await openDatabase();
  const rows = await new Promise<AudioChunkRow[]>((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).getAll(IDBKeyRange.bound([key, 0], [key, Number.MAX_SAFE_INTEGER]));
    request.onsuccess = () => resolve((request.result as AudioChunkRow[]).filter(row => row.key === key).sort((a, b) => a.index - b.index));
    request.onerror = () => reject(request.error ?? new Error("Local audio chunks could not load."));
  });
  db.close();
  return rows.map(row => row.blob);
}

export async function clearLocalAudioChunks(key: string): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE,"manifests","clips"], "readwrite");
      tx.objectStore("manifests").delete(key);
      tx.objectStore("clips").delete(IDBKeyRange.bound([key,0],[key,Infinity]));
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("Local recording could not be deleted."));
      tx.objectStore(STORE).delete(IDBKeyRange.bound([key, 0], [key, Number.MAX_SAFE_INTEGER]));
    });
  } finally { db.close(); }
  window.dispatchEvent(new CustomEvent("relic:recording-deleted", { detail: key }));
}

/** List only keys for this session. Never load the other recordings into memory. */
export async function interruptedSegments(sessionId: string) {
  const db = await openDatabase();
  try {
    return await new Promise<string[]>((resolve, reject) => {
      const range = IDBKeyRange.bound([sessionId + "/"], [sessionId + "0"], false, true);
      const request = db.transaction(STORE).objectStore(STORE).getAllKeys(range);
      request.onsuccess = () => resolve([...new Set(request.result.map(k => String((k as IDBValidKey[])[0])))]);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

export function localAudioKey(sessionId: string, recordingId: string): string {
  return `${sessionId}/${recordingId}`;
}
