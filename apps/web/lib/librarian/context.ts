import { endedPhrase } from "@/lib/desk/tie-projection";
import { cardRef, cardTitle } from "@/lib/world/model";
import type {
  Claim,
  DeskCard,
  DeskView,
  Link,
  ObjectRef,
  Prep,
  Workspace,
  WorldEntry
} from "@/lib/world/model";
import type { DeskRepository } from "@/lib/world/repository";

import { textBlocks } from "@/lib/world/entity-composition";
import { richPlainText, type EntitySnapshot } from "@/lib/world/entity-document";

import type { LibrarianTool, Vantage } from "./model";

/**
 * Assembling what the Librarian is allowed to know.
 *
 * Everything here is read on the server from identifiers the client sent. The
 * browser names a composition, a focused card, and a selection; Relic re-reads
 * what those actually are. Nothing that can write to the page can write to this
 * grounding, and the same re-resolution is the seam that becomes tenancy
 * enforcement when Relic grows accounts.
 *
 * The brief is bounded on purpose. A world is much larger than a prompt, and the
 * honest way to handle that is a small accurate view of *where the GM is* plus a
 * way to look up everything else — not a truncated dump of the world that reads
 * as though it were complete. `searchTool` below is that way.
 */

/** How much of the current composition to name before it stops being a view. */
const CARDS_SHOWN = 60;
/** How many selected things get their claims spelled out rather than a line. */
const SELECTION_DETAILED = 6;
const PROSE_SHOWN = 700;
const SEARCH_RESULTS = 8;
/** How many results are read rather than only named. The best matches are what the question is about. */
const SEARCH_READ = 3;

/**
 * The numbering behind every `[n]` in an answer.
 *
 * Shared across the whole turn — the brief and every search result draw from one
 * counter — so an object mentioned twice is cited by one number wherever it came
 * from. That is the identity invariant showing up in the conversation: the
 * Harbour Guild found by search and the Harbour Guild sitting on the Desk must
 * not be two different sources.
 */
export type Catalogue = Readonly<{
  /** Number this object, or return the number it already has. */
  cite: (ref: ObjectRef) => number;
  /**
   * The object a number names, or null when it names nothing.
   *
   * The counterpart of `cite`, and the reason the Librarian can be given hands
   * safely. A model asked to act on `[3]` can only be right or out of range; a
   * model asked to act on an identifier could name anything in the database and
   * would eventually invent one that resolved somewhere real. Numbering is the
   * address space, and it contains exactly the evidence Relic assembled for this
   * turn — nothing the GM was not already looking at or did not already find.
   *
   * Takes `unknown` because that is what arrives: tool arguments come from the
   * model, and "not a number at all" is one of the cases, not an impossibility.
   */
  resolve: (n: unknown) => ObjectRef | null;
  sources: () => readonly ObjectRef[];
}>;

export function catalogue(): Catalogue {
  const refs: ObjectRef[] = [];
  const seen = new Map<string, number>();

  return {
    cite: (ref) => {
      const already = seen.get(ref.objectId);
      if (already !== undefined) return already;
      refs.push(ref);
      seen.set(ref.objectId, refs.length);
      return refs.length;
    },
    resolve: (n) => {
      if (typeof n !== "number" || !Number.isInteger(n) || n < 1) return null;
      return refs[n - 1] ?? null;
    },
    sources: () => refs
  };
}

const clip = (text: string, limit: number): string => {
  const flat = text.trim().replace(/\s+/g, " ");
  return flat.length <= limit ? flat : `${flat.slice(0, limit).trimEnd()}…`;
};

/** How an object reads in one line: what it is called, what it is, how settled. */
function nameLine(card: DeskCard, n: number): string {
  const kind = card.representation?.kind ?? "unclassified";
  const title = cardTitle(card) || "Unnamed";
  return `[${n}] ${title} — ${kind}, ${card.maturity}`;
}

/**
 * A claim as the Librarian must read it: the assertion, whether Relic believes
 * it, and where that belief came from.
 *
 * Truth and provenance are both stated because they answer different questions,
 * and an answer that reports the first without the second is how "the Librarian
 * inferred this" quietly becomes "this is so".
 */
function claimLine(claim: Claim, cite: (ref: ObjectRef) => number, links: readonly Link[]): string {
  const believed =
    claim.truthState === "ink"
      ? `Ink, established by ${claim.settled?.by ?? "someone"}`
      : claim.truthState === "disputed"
        ? "disputed"
        : "Pencil";
  const from = `${claim.provenance.kind.replace(/_/g, " ")} by ${claim.provenance.authoredBy}`;

  // A relational claim points at an identity. Give the far end its number so the
  // Librarian can cite the thing itself, not only the sentence about it.
  const link = links.find((l) => l.claimId === claim.id);
  const value = link ? `${claim.value} → [${cite(link.other)}]` : claim.value;

  const when = claim.story.label ? `, ${claim.story.label}` : "";
  return `    ${claim.claimKind}: ${value} (${believed}; ${from}${when})`;
}

function linkLine(link: Link, cite: (ref: ObjectRef) => number): string {
  const arrow = link.direction === "out" ? "→" : "←";
  return `    ${arrow} ${link.claimKind}: [${cite(link.other)}] ${link.other.label} (${link.truthState})`;
}

/** What a card already says about itself, after its name: enough to answer from, short enough for a whole Desk. */
function gist(card: DeskCard): string {
  const claims = card.claims.slice(0, 4).map((c) =>
    `${c.claimKind}: ${clip(c.value, 60)}${c.truthState === "ink" ? "" : ` (${c.truthState})`}`);
  const said = clip(card.body, 110);
  const all = [...claims, ...(said && said !== cardTitle(card) ? [said] : [])];
  return all.length > 0 ? ` · ${all.join("; ")}` : "";
}

/** A record as it is written: prose by section, claims, connections. For the record a question is about. */
export function record(entity: EntitySnapshot, cite: (ref: ObjectRef) => number): string {
  const lines: string[] = [];
  const body = clip(entity.body, PROSE_SHOWN);
  if (body) lines.push(`    Written: ${body}`);
  for (const block of textBlocks(entity, ["goals", "roleplay", "notes"])) {
    const text = clip(richPlainText(block.content), 300);
    if (text) lines.push(`    ${block.title}${block.role === "notes" ? " (GM only)" : ""}: ${text}`);
  }
  for (const claim of entity.claims.slice(0, 8)) lines.push(claimLine(claim, cite, entity.links));
  for (const link of entity.links.slice(0, 8)) lines.push(linkLine(link, cite));
  for (const link of (entity.former ?? []).slice(0, 4)) lines.push(`${linkLine(link, cite)} — no longer true, ${endedPhrase(link)}`);
  return lines.join("\n");
}

/** One object in full: prose, mechanical sheet, claims, neighbourhood. */
function inDepth(card: DeskCard, cite: (ref: ObjectRef) => number): string {
  const lines: string[] = [nameLine(card, cite(cardRef(card)))];

  const body = clip(card.body, PROSE_SHOWN);
  if (body) lines.push(`  Written: ${body}`);

  const fields = Object.entries(card.representation?.fields ?? {});
  if (fields.length > 0) {
    lines.push(`  Sheet: ${fields.map(([k, v]) => `${k} ${v}`).join(", ")}`);
  }

  if (card.claims.length > 0) {
    lines.push("  Claims:");
    for (const claim of card.claims) lines.push(claimLine(claim, cite, card.links));
  } else {
    lines.push("  Claims: none asserted.");
  }

  if (card.links.length > 0) {
    lines.push("  Connected to:");
    for (const link of card.links) lines.push(linkLine(link, cite));
  }

  return lines.join("\n");
}

/**
 * Builds the brief for one turn.
 *
 * Ordered widest to narrowest — world, composition, selection, focus — because
 * that is the order of increasing attention. What the GM has deliberately
 * deepened into comes last and in full; what merely happens to be on screen is a
 * list of names.
 */
export function buildBrief({
  workspace,
  view,
  prep,
  vantage,
  cite
}: {
  workspace: Workspace;
  view: DeskView;
  /** The Session the GM is preparing, when the Desk is in Prepare. */
  prep?: Prep | null;
  vantage: Vantage;
  cite: (ref: ObjectRef) => number;
}): string {
  const out: string[] = [];

  const here = view.name ?? (view.kind === "desk" ? "the Desk" : "this composition");
  const others = workspace.compositions
    .filter((c) => c.compositionId !== view.compositionId)
    .map((c) => `${c.name} (${c.cardCount})`);

  out.push("# The world");
  out.push(
    `${workspace.name ?? "This world"} holds ${workspace.compositions.length} composition${
      workspace.compositions.length === 1 ? "" : "s"
    }. The GM is on ${here}${others.length > 0 ? `; also: ${others.join(", ")}` : ""}.`
  );
  out.push(
    "Compositions hold references and layout, never world content. The same object may sit on several at once."
  );

  /*
   * What tonight is for, when the GM is preparing a Session.
   *
   * Placed directly after the world and before the composition, because it is
   * the frame everything else on this surface is being read through: Prepare is
   * a state of the Desk, and while it holds, a card on it is being looked at for
   * the sake of an evening. The evening is here.
   *
   * The distinction is stated rather than assumed. A beat is a plan; nothing in
   * this section is a record that anything happened, and a Librarian that
   * summarised it as world history would be inventing a session.
   */
  if (prep) out.push("", ...tonight(prep, view.kind === "desk" ? "the Desk" : here, cite));

  const byCard = new Map(view.cards.map((card) => [card.cardId as string, card]));
  const focused = vantage.focusCardId ? (byCard.get(vantage.focusCardId) ?? null) : null;
  const selected = vantage.selectedCardIds
    .map((id) => byCard.get(id))
    .filter((card): card is DeskCard => card !== undefined);

  out.push("");
  out.push(`# In front of the GM — ${here}`);
  if (view.cards.length === 0) {
    out.push("Nothing is on it yet.");
  } else {
    const shown = [...view.cards].sort((a, b) => a.z - b.z).slice(0, CARDS_SHOWN);
    for (const card of shown) out.push(nameLine(card, cite(cardRef(card))) + gist(card));
    if (view.cards.length > shown.length) {
      out.push(
        `…and ${view.cards.length - shown.length} more on this composition. Search to reach them.`
      );
    }
  }

  out.push("");
  if (selected.length === 0) {
    out.push("# Selected\nNothing is selected.");
  } else if (selected.length > SELECTION_DETAILED) {
    // A large selection is an arrangement, not a reading. Names are the honest
    // amount of attention to pay it.
    out.push(`# Selected (${selected.length})`);
    for (const card of selected) out.push(nameLine(card, cite(cardRef(card))));
  } else {
    out.push(`# Selected (${selected.length})`);
    for (const card of selected) out.push(inDepth(card, cite));
  }

  out.push("");
  if (!focused) {
    out.push("# Open in the entity surface\nNothing is focused.");
  } else {
    out.push("# Open in the entity surface");
    out.push(
      "The GM deliberately deepened into this. It is almost certainly what an unqualified question is about."
    );
    out.push(inDepth(focused, cite));
  }

  return out.join("\n");
}

/** How many members of a Section in context are named before it is a count. */
const MEMBERS_SHOWN = 12;

/**
 * The Session being prepared, as the Librarian should read it: the brief, the
 * running order scene by scene, what has been brought forward, and what is
 * still to do. Every object it names is numbered, so the Librarian can cite —
 * and act on — what tonight involves without searching for it.
 */
function tonight(prep: Prep, here: string, cite: (ref: ObjectRef) => number): string[] {
  const { session } = prep;
  const out: string[] = ["# Tonight"];
  const named = (ref: ObjectRef) => `[${cite(ref)}] ${ref.label}`;

  out.push(
    `The GM is ${session.state === "in_play" ? "running" : "preparing"} Session ${session.number} · “${session.title}” (${session.state.replace(/_/g, " ")}) on ${here}.`
  );
  out.push(
    session.intent
      ? `The brief: ${clip(session.intent, PROSE_SHOWN)}`
      : "The GM has not yet written a brief."
  );
  out.push(
    "The scenes and beats below are intention, not record. None of it has happened, none of it is a claim about the world, and none of it may be reported as something the world says."
  );

  const beatLine = (beat: Prep["beats"][number], indent: string) => {
    const about = beat.refs.length > 0 ? ` — about ${beat.refs.map(named).join(", ")}` : "";
    const whose = beat.author === "gm" ? "" : " (you proposed this)";
    return `${indent}${beat.position}. ${clip(beat.body, PROSE_SHOWN)}${about}${whose}`;
  };

  if (prep.scenes.length === 0 && prep.beats.length === 0) {
    out.push("Nothing is planned yet.");
  } else {
    for (const scene of prep.scenes) {
      const purpose = scene.purpose ? ` — ${clip(scene.purpose, 180)}` : "";
      const where = scene.place ? ` (at ${named(scene.place)})` : "";
      const now = session.state === "in_play" && prep.stage.sceneId === scene.id ? " (on now)" : "";
      out.push(`Scene ${scene.position} · ${scene.title}${now}${purpose}${where}`);
      const beats = prep.beats.filter((beat) => beat.sceneId === scene.id);
      if (beats.length === 0) out.push("  No beats yet.");
      for (const beat of beats) out.push(beatLine(beat, "  "));
    }
    const unplaced = prep.beats.filter((beat) => beat.sceneId === null);
    if (unplaced.length > 0) {
      out.push(prep.scenes.length > 0 ? "Not yet in a scene:" : "Running order:");
      for (const beat of unplaced) out.push(beatLine(beat, "  "));
    }
  }

  // References to persistent identity, never copies: what is said about an
  // object here is why it matters tonight, not anything the world records.
  if (prep.context.length === 0) {
    out.push("Nothing has been brought into context for tonight yet.");
  } else {
    out.push("In context for tonight:");
    for (const entry of prep.context) {
      const why = entry.relevance ? ` — ${clip(entry.relevance, 180)}` : "";
      if (entry.target.kind === "object") {
        out.push(`  ${named(entry.target.object)}${why}`);
        continue;
      }
      const { title, members } = entry.target;
      const shown = members.slice(0, MEMBERS_SHOWN).map(named);
      const more = members.length > shown.length ? `, and ${members.length - shown.length} more` : "";
      out.push(
        `  Section “${title}”${why}: ${shown.length > 0 ? `${shown.join(", ")}${more}` : "empty"}`
      );
    }
  }

  const open = prep.checklist.filter((item) => !item.done);
  if (open.length > 0) {
    out.push(`Still to do: ${open.map((item) => clip(item.body, 120)).join("; ")}.`);
  } else if (prep.checklist.length > 0) {
    out.push("The checklist is done.");
  }

  return out;
}

/**
 * The one capability offered at this step: looking things up.
 *
 * It is `searchWorld` — the same ranked index behind global search, the Library,
 * and the relationship picker. A second retrieval path for the Librarian would
 * drift from that one, and the one that drifted would be the one that could not
 * find something. What the Librarian can find is exactly what the GM can find.
 *
 * A read, and the only one. Everything that changes the world lives in
 * `hands.ts`; keeping the two files apart is how "what can the Librarian
 * actually do" stays a question with a short answer.
 */
export function searchTool(
  repository: DeskRepository,
  worldId: DeskView["worldId"],
  cite: (ref: ObjectRef) => number
): LibrarianTool {
  return {
    name: "search_world",
    writes: false,
    description:
      "Search this world by name or by prose, across everything in it — not only what is on the current composition. Use it whenever the answer depends on material you cannot already see. Returns numbered entries you may cite.",
    schema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Words to look for. A name matches ahead of a mention in prose. Empty browses the world alphabetically."
        }
      },
      required: ["query"],
      additionalProperties: false
    },
    note: (input) => {
      const query = typeof input.query === "string" ? input.query.trim() : "";
      return query ? `Searching for “${query}”` : "Reading the index";
    },
    run: async (input) => {
      const query = typeof input.query === "string" ? input.query : "";
      const found = await repository.searchWorld({
        worldId,
        query,
        // Archived material is out of reach here. It is what the GM cleared off
        // the Desk, and answering from it without being asked would be the
        // Librarian re-raising something they put down.
        include: "active",
        limit: SEARCH_RESULTS
      });

      if (found.length === 0) {
        return { told: `Nothing in this world matches “${query}”.` };
      }
      // Numbered in rank order before anything is read, so a connection never takes a result's place.
      const named = found.map((entry) => resultLine(entry, cite));
      const read = await Promise.all(
        (query.trim() ? found.slice(0, SEARCH_READ) : []).map((entry) => repository.loadEntity(worldId, entry.ref.objectId))
      );
      return {
        told: named.map((line, i) => {
          const about = read[i] ? record(read[i], cite) : "";
          return about ? `${line}\n${about}` : line;
        }).join("\n")
      };
    }
  };
}

function resultLine(entry: WorldEntry, cite: (ref: ObjectRef) => number): string {
  const kinds = entry.kinds.length > 0 ? entry.kinds.join(", ") : "unclassified";
  const snippet = clip(entry.snippet, 180);
  return `[${cite(entry.ref)}] ${entry.ref.label} — ${kinds}, ${entry.maturity}${
    snippet ? ` · ${snippet}` : ""
  }`;
}
