import { asLibrarianMessageId, type LibrarianMessage, type WireEvent } from "@/lib/librarian/model";
import type { Chat } from "@/lib/librarian/chats";
import { ownWords, readBrief, rewritten, viewStory, type Brief } from "@/lib/librarian/campaign/brief";
import { IDEAS } from "@/lib/librarian/campaign/samples";
import type { JobView } from "@/lib/librarian/job";
import { asCompositionId, asWorldObjectId } from "@/lib/world/model";

/** Authored Storybook data only. Production always uses /api/librarian. */
export const LIBRARIAN_COMPOSITION = asCompositionId("00000000-0000-4000-8000-000000000008");
export const LIBRARIAN_SOURCES = [{ n: 1, ref: { objectId: asWorldObjectId("00000000-0000-4000-8000-000000000009"), kind: "source" as const, label: "Tide ledger · folio 9" } }];
export const LIBRARIAN_HISTORY: readonly LibrarianMessage[] = [
  { id: asLibrarianMessageId("fixture-question"), speaker: "gm", body: "What connects the missing crews to the western quay?", sources: [], compositionId: LIBRARIAN_COMPOSITION, spend: null, saidAt: "2026-11-05T18:00:00Z" },
  { id: asLibrarianMessageId("fixture-answer"), speaker: "librarian", body: "The tide ledger places all three crews at the western quay before they disappeared. Each entry records the same knock pattern. [1]\n\nThe ledger does not establish who was knocking, or why the crews followed it.", sources: LIBRARIAN_SOURCES, compositionId: LIBRARIAN_COMPOSITION, spend: null, saidAt: "2026-11-05T18:00:01Z" }
];

export type LibrarianFixtureState = "ready" | "empty" | "overflow" | "unavailable" | "interrupted" | "submitting" | "conflict" | "job" | "paused" | "chats" | "pitches" | "asking" | "heard";
const made = (id: string, label: string) => [{ objectId: asWorldObjectId(`00000000-0000-4000-8000-0000000000${id}`), kind: "place" as const, label }];
export const LIBRARIAN_JOB: JobView = { task: "00000000-0000-4000-8000-000000000020", goal: "Build the Drowned Mill with its rooms, what lives there and a picture", running: true, items: [
  { title: "The Drowned Mill, a watermill sunk to its eaves", status: "done", made: made("21", "The Drowned Mill") },
  { title: "The Wheel Pit, where the current turns backwards", status: "done", made: made("22", "The Wheel Pit") },
  { title: "The Grain Loft, dry and lived in", status: "review", made: [] },
  { title: "The Miller’s Widow", status: "open", now: true, made: [] },
  { title: "Join the rooms and the people", status: "open", made: [] }
] };

/** A story half asked about, or ready to read over. */
export const STORY_QUESTIONS = [ownWords("heart"), ownWords("focus"), ownWords("against")];
const STORY: Brief = readBrief({ kind: "many", depth: "shape", asked: ["heart", "doing"], sparks: [
  { object: "00000000-0000-4000-8000-000000000071", label: "The north road", kind: "picture", text: "", image: "/world/watchers-spire.png", seen: "A road in the snow.", map: true },
  { object: "00000000-0000-4000-8000-000000000072", label: "What the steward sold, and to whom", kind: "note", text: "Nobody has asked yet." },
  { object: "00000000-0000-4000-8000-000000000073", label: "Old sketch", kind: "picture", text: "", image: "/world/gone.png", unseen: "it is no longer here." }
], lines: {
  heart: { text: "The road company has not paid its menders in three winters, and the road is coming apart on purpose. The players uncover it.", from: "said" },
  against: { text: "The menders. They are owed a fortune and have stopped asking.", from: "guess" },
  doing: { text: "Taking sides. Deals, loyalties and hard choices", from: "picked" },
  feel: { text: "Tense, with jokes. Nobody is a monster.", from: "said" },
  where: { text: "Three towns on one mountain road, in the last week before it closes.", from: "guess" },
  why_now: { text: "The first cart has gone over the edge.", from: "guess" },
  players: { text: "They were hired to get one wagon through.", from: "picked" },
  stakes: { text: "The road closes and the upper town starves by spring.", from: "guess" },
  before: { text: "A lawsuit the menders won and were never told about.", from: "guess" },
  hidden: { text: "The company knows it lost.", from: "guess" },
  others: { text: "", from: "open" }
} });
const sentStory = (init: RequestInit) => JSON.parse(String(init.body)).action === "story";
const changed = (brief: Brief, init: RequestInit): Brief => { const sent = JSON.parse(String(init.body)); const next = rewritten(brief, sent.lines ?? {}); return sent.without ? { ...next, sparks: next.sparks.filter(s => s.object !== sent.without) } : next; };

/** Three chats and a page of notes, kept for as long as the story is open. */
function fixtureChats() {
  const id = (n: number) => `00000000-0000-4000-8000-00000000005${n}`;
  const chat = (n: number, title: string, spokeAt: string | null, more: Partial<Chat> = {}): Chat => ({ id: id(n), title, spokeAt, archived: false, carried: "", from: null, ...more });
  let all = [
    chat(1, "What connects the missing crews to the quay?", new Date().toISOString()),
    chat(2, "Rival guilds for the harbour", "2026-10-02T18:00:00Z"),
    chat(3, "Names for the salt families", "2026-09-14T18:00:00Z", { archived: true })
  ], open = id(1), made = 3, notes = { world: "", everywhere: "We play for three hours.", voice: "" };
  let suggestions = [{ id: id(9), line: "Leave out undead", everywhere: false }];
  const change = (which: string, to: Partial<Chat>) => { all = all.map(c => c.id === which ? { ...c, ...to } : c); };
  const now = () => all.find(c => c.id === open)!;
  return (url: string, init?: RequestInit): Response | null => {
    const sent = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.startsWith("/api/librarian/notes")) {
      if (init?.method !== "PUT") return Response.json(notes);
      if (sent.suggestion) {
        const line = suggestions.find(s => s.id === sent.suggestion)?.line;
        suggestions = [];
        if (sent.where && line) notes = { ...notes, [sent.where]: [notes[sent.where as "world"], line].filter(Boolean).join("\n") };
        return Response.json({});
      }
      return Response.json(notes = { world: sent.world ?? notes.world, everywhere: sent.everywhere ?? notes.everywhere, voice: sent.voice ?? notes.voice });
    }
    if (url.startsWith("/api/librarian/chats")) {
      if (init?.method !== "POST") {
        const find = decodeURIComponent(url.split("find=")[1] ?? "").toLowerCase();
        return Response.json({ chats: all.filter(c => c.spokeAt && c.title.toLowerCase().includes(find)) });
      }
      if (sent.action === "new" || sent.action === "continue") {
        const from = all.find(c => c.id === sent.id);
        all = [...all, chat(++made, "", null, from ? { carried: "The GM is tracing three missing crews to the western quay.", from: { id: from.id, title: from.title } } : {})];
        open = id(made);
      } else if (sent.action === "open") { change(sent.id, { archived: false }); open = sent.id; }
      else if (sent.action === "rename") change(sent.id, { title: sent.title.trim() });
      else { change(sent.id, { archived: true }); if (open === sent.id) open = all.find(c => !c.archived)!.id; }
      return Response.json({ chat: now() });
    }
    if (init?.method) return null;
    return Response.json({ ready: true, chat: now(), suggestions, cards: [], messages: open === id(1) ? LIBRARIAN_HISTORY : [] });
  };
}

/** A local transport seam: no model calls or world mutations in these stories. */
export function librarianFixtureRequest(state: LibrarianFixtureState = "ready"): typeof fetch {
  let brief = STORY;
  const asking = () => viewStory("story", state === "heard" ? "heard" : "asking", "A few sessions", brief, state === "heard" ? [] : STORY_QUESTIONS);
  let name="June";
  const chats = state === "chats" ? fixtureChats() : null;
  return async (_input, init) => {
    const reply = chats?.(String(_input), init);
    if (reply) return reply;
    if(state==="conflict"){
      if(init?.method==="PATCH"){
        const patch=JSON.parse(String(init.body));
        if(patch.action==="resolve-name"&&patch.draft.name===name)name=patch.draft.rename;
        return Response.json({told:"Review the draft."});
      }
      return Response.json({ready:true,messages:[],steps:[{
        id:"step",task:"task",operation:"build_saga",status:"pending",goal:"A kingdom slowly forgetting itself",
        proposal:{title:"The Forgetting",cast:[{name,kind:"character"}]},
        conflict:name==="June"?{name,group:"cast",matches:[{id:"abcde123",description:"The original clerk."}]}:null
      }]});
    }
    if (init?.method === "PATCH" && sentStory(init)) { brief = changed(brief, init); return Response.json({ asking: asking() }); }
    if (init?.method !== "POST") {
      const messages = state === "empty" ? [] : state === "overflow"
        ? Array.from({ length: 10 }, (_, index) => LIBRARIAN_HISTORY.map(message => ({ ...message, id: asLibrarianMessageId(`${message.id}-${index}`) }))).flat()
        : LIBRARIAN_HISTORY;
      const job = state === "job" ? LIBRARIAN_JOB : state === "paused" ? { ...LIBRARIAN_JOB, running: false, paused: "Paused after 20 minutes.", items: LIBRARIAN_JOB.items.map(({ now: _now, ...item }) => item) } : null;
      const campaign = state === "pitches" ? { id: "campaign", size: "evening", pitches: IDEAS.map((idea, i) => ({ ...idea, round: i < 3 ? 1 : 2 })) } : null;
      return Response.json({ ready: state !== "unavailable", messages, job, campaign, asking: state === "asking" || state === "heard" ? asking() : null, cards: [] });
    }
    if (state === "interrupted") return Response.json({ error: "The connection was interrupted. Your question is kept below." }, { status: 503 });
    const encoder = new TextEncoder();
    let timer: ReturnType<typeof setTimeout>;
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        const events: WireEvent[] = [
          { type: "consulting", note: "Reading the tide ledger" },
          { type: "text", text: LIBRARIAN_HISTORY[1]!.body },
          { type: "done", body: LIBRARIAN_HISTORY[1]!.body, sources: LIBRARIAN_SOURCES, spent: { turns: 0, tokens: 0, usd: null } }
        ];
        let index = 0;
        const send = () => {
          controller.enqueue(encoder.encode(JSON.stringify(events[index++]) + "\n"));
          if (index === events.length) controller.close();
          else timer = setTimeout(send, state === "submitting" ? 5000 : 250);
        };
        send();
      },
      cancel() { clearTimeout(timer); }
    }), { headers: { "content-type": "application/x-ndjson" } });
  };
}
