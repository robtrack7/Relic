import { asLibrarianMessageId, type LibrarianMessage, type WireEvent } from "@/lib/librarian/model";
import type { JobView } from "@/lib/librarian/job";
import { asCompositionId, asWorldObjectId } from "@/lib/world/model";

/** Authored Storybook data only. Production always uses /api/librarian. */
export const LIBRARIAN_COMPOSITION = asCompositionId("00000000-0000-4000-8000-000000000008");
export const LIBRARIAN_SOURCES = [{ n: 1, ref: { objectId: asWorldObjectId("00000000-0000-4000-8000-000000000009"), kind: "source" as const, label: "Tide ledger · folio 9" } }];
export const LIBRARIAN_HISTORY: readonly LibrarianMessage[] = [
  { id: asLibrarianMessageId("fixture-question"), speaker: "gm", body: "What connects the missing crews to the western quay?", sources: [], compositionId: LIBRARIAN_COMPOSITION, spend: null, saidAt: "2026-11-05T18:00:00Z" },
  { id: asLibrarianMessageId("fixture-answer"), speaker: "librarian", body: "The tide ledger places all three crews at the western quay before they disappeared. Each entry records the same knock pattern. [1]\n\nThe ledger does not establish who was knocking, or why the crews followed it.", sources: LIBRARIAN_SOURCES, compositionId: LIBRARIAN_COMPOSITION, spend: null, saidAt: "2026-11-05T18:00:01Z" }
];

export type LibrarianFixtureState = "ready" | "empty" | "overflow" | "unavailable" | "interrupted" | "submitting" | "conflict" | "job" | "paused";
const made = (id: string, label: string) => [{ objectId: asWorldObjectId(`00000000-0000-4000-8000-0000000000${id}`), kind: "place" as const, label }];
export const LIBRARIAN_JOB: JobView = { task: "00000000-0000-4000-8000-000000000020", goal: "Build the Drowned Mill with its rooms, what lives there and a picture", running: true, items: [
  { title: "The Drowned Mill, a watermill sunk to its eaves", status: "done", made: made("21", "The Drowned Mill") },
  { title: "The Wheel Pit, where the current turns backwards", status: "done", made: made("22", "The Wheel Pit") },
  { title: "The Grain Loft, dry and lived in", status: "review", made: [] },
  { title: "The Miller’s Widow", status: "open", now: true, made: [] },
  { title: "Join the rooms and the people", status: "open", made: [] }
] };

/** A local transport seam: no model calls or world mutations in these stories. */
export function librarianFixtureRequest(state: LibrarianFixtureState = "ready"): typeof fetch {
  let name="June";
  return async (_input, init) => {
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
    if (init?.method !== "POST") {
      const messages = state === "empty" ? [] : state === "overflow"
        ? Array.from({ length: 10 }, (_, index) => LIBRARIAN_HISTORY.map(message => ({ ...message, id: asLibrarianMessageId(`${message.id}-${index}`) }))).flat()
        : LIBRARIAN_HISTORY;
      const job = state === "job" ? LIBRARIAN_JOB : state === "paused" ? { ...LIBRARIAN_JOB, running: false, paused: "Paused after 20 minutes.", items: LIBRARIAN_JOB.items.map(({ now: _now, ...item }) => item) } : null;
      return Response.json({ ready: state !== "unavailable", messages, job, cards: [] });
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
