/** Names of the world's people, places and things, found in ordinary writing. Nothing is stored: a name that changes is simply found again. */
export type Named = Readonly<{ id: string; name: string; kind?: string; /** Its own board, if it has one. */ board?: string }>;
export type Piece = string | Readonly<{ id: string; text: string }>;
export type Mentions = (text: string, /** Not linked from its own page. */ self?: string) => readonly Piece[];

/** Words that begin or end a name without being what someone is called. */
const PLAIN = new Set(["the", "a", "an", "of", "and", "old", "young", "captain", "lord", "lady", "sir", "dame", "king", "queen", "prince", "princess", "master", "mistress", "brother", "sister", "father", "mother", "doctor", "keeper", "elder", "saint", "general", "sergeant", "commander", "councillor", "warden", "guard", "matron"]);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Either kind of apostrophe, and any run of spaces. */
const loose = (s: string) => escape(s).replace(/['’]/g, "['’]").replace(/\s+/g, "\\s+");
const key = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/\s+/g, " ").trim();

/**
 * Finds whole names, the longest first. A name of one word has to be written with its capital, or every "salt" would lead to
 * someone called Salt. A person is also known by one word of their name, as long as nobody and nothing else shares it.
 */
export function mentionsOf(names: readonly Named[]): Mentions {
  const known = new Map<string, string | null>(), exact = new Set<string>(), add = (name: string, id: string) => { const k = key(name); known.set(k, known.has(k) && known.get(k) !== id ? null : id); };
  const words = new Map<string, Set<string>>();
  for (const { id, name } of names) for (const w of name.split(/\s+/)) { const k = key(w); if (!words.has(k)) words.set(k, new Set()); words.get(k)!.add(id); }
  for (const { id, name, kind } of names) {
    const full = name.trim(), bare = full.replace(/^the\s+/i, "");
    if (bare.length < 3) continue;
    // Two of the same name lead nowhere, rather than to the wrong one. "The ford" is only its name with its "the".
    const one = !/\s/.test(bare), common = one && !/^\p{Lu}/u.test(bare);
    add(common ? full : bare, id);
    if (one && !common) exact.add(key(bare));
    if (kind === "character" || kind === "person") for (const word of bare.split(/\s+/)) if (/^\p{Lu}[\p{L}'’-]{2,}$/u.test(word) && !PLAIN.has(key(word)) && words.get(key(word))!.size === 1 && !known.has(key(word))) { add(word, id); exact.add(key(word)); }
  }
  const all = [...known].flatMap(([k, id]) => id ? [k] : []).sort((a, b) => b.length - a.length);
  if (!all.length) return text => [text];
  const find = new RegExp(`(?<![\\p{L}\\p{N}])(?:${all.map(loose).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return (text, self) => {
    const pieces: Piece[] = [];
    let from = 0;
    for (const hit of text.matchAll(find)) {
      const said = hit[0], id = known.get(key(said));
      if (!id || id === self || exact.has(key(said)) && !/^\p{Lu}/u.test(said)) continue;
      if (hit.index > from) pieces.push(text.slice(from, hit.index));
      pieces.push({ id, text: said });
      from = hit.index + said.length;
    }
    if (from < text.length || !pieces.length) pieces.push(text.slice(from));
    return pieces;
  };
}
