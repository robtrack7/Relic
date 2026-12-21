/**
 * A written transcript, read into who said what. Pure, so the browser can show
 * what it found before anything is saved. Takes subtitles (.vtt, .srt), notes
 * with "Name: words" lines (.txt, .md), and exports that put the name and time
 * on a line of their own.
 */
export type Passage = Readonly<{ speaker: string; text: string; /** Seconds from the start. */ start: number; end: number }>;
export type Transcript = Readonly<{ passages: readonly Passage[]; speakers: readonly string[]; /** Whether the text carried its own times. */ timed: boolean }>;

export const MAX_TRANSCRIPT = 1_000_000;
const MAX_PASSAGES = 8000, MAX_PASSAGE = 1500, UNKNOWN = "Unknown";
/** Talking pace, used only to keep lines in order when there are no times. */
const SECONDS_A_WORD = 0.4;

type Line = { speaker?: string; text: string; start?: number; end?: number };

const TIME = String.raw`(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?`;
const CUE = new RegExp(String.raw`^\s*${TIME}\s*-->\s*${TIME}`);
const LEADING = new RegExp(String.raw`^\s*[\[(]?${TIME}[\])]?\s*(?:[-–—|]\s*)?`);
const NAME_THEN_TIME = new RegExp(String.raw`^\s*(\S.{0,39}?)\s*[\[(]?\b${TIME}[\])]?\s*$`);
const seconds = (part: readonly (string | undefined)[]) => Number(part[0] ?? 0) * 3600 + Number(part[1]) * 60 + Number(part[2]) + Number(`0.${part[3] ?? 0}`);
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const plain = (text: string) => text.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** "Name: words". A sentence that happens to hold a colon isn't a name. */
function named(line: string, often: ReadonlySet<string>): { speaker: string; text: string } | null {
  const [, label = "", text = ""] = /^([^:]{1,40}):(?:\s+(.*))?$/.exec(line) ?? [];
  const speaker = label.trim();
  if (!speaker || speaker.split(/\s+/).length > 4 || /[!?,;"]|\.\s|^https?$/i.test(speaker)) return null;
  const capital = speaker.split(/\s+/).every(word => /^[^a-z]/.test(word));
  return capital || often.has(speaker) ? { speaker, text: text.trim() } : null;
}

function cues(lines: readonly string[], often: ReadonlySet<string>): Line[] {
  const found: Line[] = [];
  for (let i = 0; i < lines.length; i++) {
    const time = CUE.exec(lines[i]!);
    if (!time) continue;
    const said: string[] = [];
    while (++i < lines.length && lines[i]!.trim() && !CUE.test(lines[i]!)) said.push(lines[i]!);
    if (i < lines.length && CUE.test(lines[i]!)) i--;
    const voice = /<v(?:\.[^\s>]*)?\s+([^>]+)>/.exec(said.join(" "))?.[1]?.trim();
    const own = voice ? { speaker: voice, text: plain(said.join(" ")) } : named(plain(said.join(" ")), often) ?? { text: plain(said.join(" ")) };
    if (own.text) found.push({ ...own, start: seconds(time.slice(1, 5)), end: seconds(time.slice(5, 9)) });
  }
  return found;
}

function prose(lines: readonly string[], often: ReadonlySet<string>): Line[] {
  const found: Line[] = [];
  let open: Line | null = null, apart = true;
  const start = (line: Line) => { open = line; found.push(line); apart = false; };
  for (const raw of lines) {
    if (!raw.trim()) { apart = true; continue; }
    if (/^\s*(?:#{1,6}\s|-{3,}\s*$|\*{3,}\s*$|```)/.test(raw)) { apart = true; continue; }
    const line = raw.replace(/\*\*|__/g, "").replace(/^\s*(?:[-*•>]\s+)+/, "").trim();
    const heading = NAME_THEN_TIME.exec(line);
    if (heading && !/[.!?:]$/.test(heading[1]!) && heading[1]!.split(/\s+/).length <= 4) { start({ speaker: heading[1]!.trim(), text: "", start: seconds(heading.slice(2, 6)) }); continue; }
    const time = LEADING.exec(line), rest = time ? line.slice(time[0].length) : line, at = time ? { start: seconds(time.slice(1, 5)) } : {};
    const own = named(rest, often);
    if (own) start({ ...own, ...at });
    else if (time) start({ text: rest, ...at });
    // A paragraph after a gap belongs to whoever was speaking, when anyone was.
    else if (open && (!apart || (open as Line).speaker)) { const line = open as Line; line.text = `${line.text} ${rest}`.trim(); apart = false; }
    else start({ text: rest });
  }
  return found.filter(line => line.text.trim());
}

/** Break a long speech at the ends of sentences. */
function pieces(text: string): string[] {
  if (text.length <= MAX_PASSAGE) return [text];
  const out: string[] = [];
  let rest = text;
  while (rest.length > MAX_PASSAGE) {
    const head = rest.slice(0, MAX_PASSAGE), stop = Math.max(head.lastIndexOf(". "), head.lastIndexOf("? "), head.lastIndexOf("! ")), at = stop > 300 ? stop + 1 : Math.max(head.lastIndexOf(" "), 1);
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  return rest ? [...out, rest] : out;
}

export function readTranscript(source: string): Transcript | { problem: string } {
  if (source.length > MAX_TRANSCRIPT) return { problem: "That transcript is too long to add at once. Split it into parts and add each one." };
  const lines = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const seen = new Map<string, number>();
  for (const line of lines) { const label = /^\s*(?:[-*•>]\s+)*(?:\*\*|__)?([^:*]{1,40}):/.exec(line.replace(LEADING, ""))?.[1]?.trim(); if (label) seen.set(label, (seen.get(label) ?? 0) + 1); }
  const often = new Set([...seen].filter(([, n]) => n > 2).map(([label]) => label));
  const subtitles = lines.some(line => CUE.test(line)), read = subtitles ? cues(lines, often) : prose(lines, often);
  if (!read.length) return { problem: "No words were found in that transcript." };
  const timed = read.filter(line => line.start !== undefined).length * 2 >= read.length, anyone = read.some(line => line.speaker);

  const passages: { speaker: string; text: string; start: number; end: number }[] = [];
  let clock = 0, speaker = UNKNOWN;
  for (const line of read) {
    speaker = line.speaker ?? (anyone ? speaker : UNKNOWN);
    const last = passages.at(-1), from = Math.max(clock, timed ? line.start ?? clock : clock);
    // Subtitles cut one sentence into several. Put it back together.
    if (subtitles && last?.speaker === speaker && from - last.end < 3 && last.text.length + line.text.length < 600) {
      last.text = `${last.text} ${line.text}`;
      clock = last.end = Math.max(last.end, line.end ?? 0);
      continue;
    }
    let start = from;
    for (const text of pieces(line.text)) {
      const end = Math.max(start + 0.5, line.end ?? start + words(text) * SECONDS_A_WORD);
      passages.push({ speaker: speaker.slice(0, 100), text, start: round(start), end: round(end) });
      start += words(text) * SECONDS_A_WORD;
    }
    clock = timed ? from : start;
  }
  if (passages.length > MAX_PASSAGES) return { problem: "That transcript is too long to add at once. Split it into parts and add each one." };
  return { passages, timed, speakers: [...new Set(passages.map(p => p.speaker))].filter(name => name !== UNKNOWN) };
}
const round = (n: number) => Math.round(n * 1000) / 1000;
