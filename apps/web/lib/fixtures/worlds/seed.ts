import { richText, type EntityBlock, type EntityDocument } from "@/lib/world/entity-document";
import {
  asBeatId,
  asCardId,
  asChecklistItemId,
  asContextEntryId,
  asSceneId,
  asClaimId,
  asCompositionId,
  asSessionId,
  asWorldObjectId,
  type CardId,
  type Claim,
  type FieldValues,
  type RelationshipId,
  type WorldId,
  type WorldObjectId
} from "@/lib/world/model";
import { relationshipTypeFor } from "@/lib/world/relationship-types";
import type { DeskRepository, WriteResult } from "@/lib/world/repository";
import type { SessionMove } from "@/lib/world/session";
import { fixtureId } from "./ids";
import type { FixtureEntity, FixtureFragment, FixtureSessionState, WorldFixture } from "./types";

/**
 * Builds a reference world through the repository port, as a GM would have:
 * create each thing, write it, deepen it, assert what is true about it, connect
 * it, arrange the Desk, plan the next Session. Every write goes through the
 * same port the app uses, so Postgres and the in-memory store end up holding
 * the same world, and nothing here can write what the app could not.
 *
 * Seeds an empty world. Ids are derived from the fixture, so seeding twice
 * into one world is refused by the store's own identity checks rather than
 * duplicating anything; reset the world first.
 */
export async function seedWorld(repo: DeskRepository, world: WorldId, fixture: WorldFixture): Promise<SeedReport> {
  const id = (...parts: (string | number)[]) => fixtureId(world, ...parts);
  const objects = new Map<string, WorldObjectId>();
  const names = new Map<string, string>();
  const report: SeedReport = { entities: 0, fragments: 0, claims: 0, relationships: 0, cards: 0, sessions: 0, beats: 0 };

  must(await repo.renameWorld({ worldId: world, name: fixture.name }), "name the world");
  const desk = await repo.openDesk(world);

  // Things, and what was written about them.
  for (const entity of fixture.entities) {
    const objectId = asWorldObjectId(id("object", entity.key));
    objects.set(entity.key, objectId);
    names.set(entity.key, entity.name);
    const created = must(await repo.createEntity({ worldId: world, objectId, kind: entity.kind, label: entity.name }), `create ${entity.key}`);
    const written = must(await repo.saveEntityDocument({ worldId: world, objectId, observedVersion: created.document.version, document: documentFor(objectId, entity), author: "gm" }), `write ${entity.key}`);
    must(await repo.saveEntityIdentity({ worldId: world, objectId, observedVersion: written.representation!.version, label: entity.name, fields: fieldsFor(entity) }), `deepen ${entity.key}`);
    report.entities++;
  }
  for (const fragment of fixture.fragments) {
    const objectId = asWorldObjectId(id("object", fragment.key));
    objects.set(fragment.key, objectId);
    names.set(fragment.key, fragment.body.split("\n")[0]!);
    const created = must(await repo.createEntity({ worldId: world, objectId }), `capture ${fragment.key}`);
    must(await repo.saveEntityDocument({ worldId: world, objectId, observedVersion: created.document.version, document: fragmentDocument(objectId, fragment), author: "gm" }), `write ${fragment.key}`);
    report.fragments++;
  }

  // What is asserted, and what the GM has since established or contested.
  const settle = new Map<WorldObjectId, { claim: Claim; truth: "ink" | "disputed" }[]>();
  const assert = async (subject: WorldObjectId, claimId: string, claimKind: string, value: string, objectValue: WorldObjectId | null, truth: "ink" | "pencil" | "disputed" | undefined, story: string | undefined) => {
    const claim = must(await repo.setClaim({
      subjectId: subject, claimId: asClaimId(claimId), claimKind, value, objectValue, author: "gm",
      ...(story ? { story: { order: storyOrder(story), precision: "relative" as const, label: story } } : {})
    }), `assert ${claimKind} of ${subject}`);
    if (truth === "ink" || truth === "disputed") settle.set(subject, [...(settle.get(subject) ?? []), { claim, truth }]);
    return claim;
  };
  for (const entity of fixture.entities) {
    // A claim with no story position replaces that kind's current claim; one
    // placed in story time appends. Unplaced first, so neither retires the other.
    const ordered = [...(entity.claims ?? []).entries()].sort(([, a], [, b]) => Number(Boolean(a.story)) - Number(Boolean(b.story)));
    for (const [index, claim] of ordered) {
      await assert(objects.get(entity.key)!, id("claim", entity.key, index), claim.kind, claim.value, null, claim.truth, claim.story);
      report.claims++;
    }
  }
  for (const fragment of fixture.fragments) {
    if (!fragment.attribution) continue;
    // Who it came from is what the GM noted down, not something established.
    await assert(objects.get(fragment.key)!, id("claim", fragment.key, "heard"), "heard_from", fragment.attribution, null, undefined, undefined);
    report.claims++;
  }
  const relationships = new Map<string, RelationshipId>();
  for (const [index, relation] of fixture.relationships.entries()) {
    const subject = objects.get(relation.from)!, target = objects.get(relation.to)!;
    const kind = relationshipTypeFor(relation.predicate)?.key ?? relation.predicate;
    const claim = await assert(subject, id("relationship", index), kind, names.get(relation.to)!, target, relation.truth ?? "ink", relation.story);
    relationships.set(`${relation.from}|${relation.predicate}|${relation.to}`, claim.relationshipId ?? (claim.id as unknown as RelationshipId));
    report.relationships++;
  }
  for (const fragment of fixture.fragments) {
    for (const [index, about] of (fragment.about ?? []).entries()) {
      await assert(objects.get(fragment.key)!, id("about", fragment.key, index), "involved-with", names.get(about)!, objects.get(about)!, undefined, undefined);
    }
  }
  const maturity = new Map([...fixture.entities, ...fixture.fragments].map(item => [objects.get(item.key)!, item.maturity] as const));
  for (const [objectId, level] of maturity) {
    const wanted = settle.get(objectId) ?? [];
    if (level === "pencil" && !wanted.length) continue;
    // Settle what is current: a later assertion may have replaced an earlier one.
    const current = new Map((await repo.loadEntity(world, objectId))?.claims.map(claim => [claim.id, claim]) ?? []);
    const claims = wanted.flatMap(({ claim, truth }) => {
      const now = current.get(claim.id);
      return now ? [{ claimId: now.id, truth, observedVersion: now.version }] : [];
    });
    must(await repo.settleTruth({ objectId, maturity: level, author: "gm", claims }), `settle ${objectId}`);
  }

  // The Desk at rest: placements, Sections, and the ties drawn on it.
  const cards = new Map<string, CardId>();
  if (fixture.desk.cards.length) {
    const placed = must(await repo.referenceObjects({
      compositionId: desk.compositionId,
      placements: fixture.desk.cards.map(card => {
        const cardId = asCardId(id("card", "desk", card.entity));
        cards.set(card.entity, cardId);
        return { cardId, objectId: objects.get(card.entity)!, layout: { x: card.x, y: card.y, width: card.width, height: card.height } };
      })
    }), "arrange the Desk");
    report.cards = placed.length;
    let version = (await repo.openComposition(desk.compositionId))?.spatial?.version ?? 1;
    for (const section of fixture.desk.sections) {
      const spatial = must(await repo.changeCollection({
        compositionId: desk.compositionId, observedVersion: version,
        command: { kind: "create", id: id("section", section.key), title: section.title, cardIds: section.members.map(member => cards.get(member)!), collapsed: section.collapsed }
      }), `section ${section.key}`);
      version = spatial.version;
    }
    for (const tie of fixture.desk.ties) {
      const relationshipId = relationships.get(`${tie.from}|${tie.predicate}|${tie.to}`)!;
      const card = (await repo.openComposition(desk.compositionId))!.cards.find(item => item.cardId === cards.get(tie.from))!;
      must(await repo.setRelationshipVisibility({ compositionId: desk.compositionId, cardId: card.cardId, relationshipId, visible: true, observedCardVersion: card.cardVersion }), `tie ${tie.from} → ${tie.to}`);
    }
  }

  // The Saga's Sessions, in the order they were created: the played history,
  // then the one being prepared. Each is moved through the same lifecycle the
  // app uses, so a played Session really was started and ended.
  const sections = new Map(fixture.desk.sections.map(section => [section.key, section]));
  for (const session of [...fixture.sessions].sort((a, b) => a.number - b.number)) {
    const sessionId = asSessionId(id("session", session.number));
    const compositionId = asCompositionId(id("prep", session.number));
    const created = must(await repo.createSession({ worldId: world, sessionId, compositionId, title: session.title }), `session ${session.number}`);
    if (created.session.number !== session.number) throw new Error(`seed: session ${session.number} was numbered ${created.session.number}`);
    let version = created.session.version;
    if (session.brief) version = must(await repo.editSession({ sessionId, title: session.title, intent: session.brief, observedVersion: version }), `brief ${session.number}`).version;

    for (const [index, scene] of session.scenes.entries()) {
      const sceneId = asSceneId(id("scene", session.number, index));
      must(await repo.setScene({ sessionId, sceneId, title: scene.title, purpose: null, placeId: null }), `scene ${scene.title}`);
      for (const [order, beat] of scene.beats.entries()) {
        must(await repo.setBeat({ sessionId, sceneId, beatId: asBeatId(id("beat", session.number, index, order)), body: beat.body, refs: (beat.about ?? []).map(key => objects.get(key)!), author: "gm" }), `beat ${beat.body}`);
        report.beats++;
      }
    }

    for (const [index, item] of session.context.entries()) {
      const entryId = asContextEntryId(id("context", session.number, index));
      const target = item.entity
        ? { kind: "object" as const, objectId: objects.get(item.entity)! }
        : { kind: "section" as const, compositionId: desk.compositionId, sectionId: id("section", sections.get(item.section!)!.key) };
      must(await repo.setContextEntry({ sessionId, entryId, target, relevance: null }), `context ${item.entity ?? item.section}`);
    }

    for (const [index, item] of session.checklist.entries()) {
      must(await repo.setChecklistItem({ sessionId, itemId: asChecklistItemId(id("checklist", session.number, index)), body: item.label, done: item.done, inStage: false }), `checklist ${item.label}`);
    }

    for (const move of LIFECYCLE[session.state]) {
      version = must(await repo.moveSession({ sessionId, move, observedVersion: version }), `${move} session ${session.number}`).version;
    }
    report.sessions++;
  }

  return report;
}

/** The moves that bring a new Session to each state. */
const LIFECYCLE: Record<FixtureSessionState, readonly SessionMove[]> = {
  planned: [],
  ready: ["ready"],
  in_play: ["start"],
  played: ["start", "end"]
};

export type SeedReport = { entities: number; fragments: number; claims: number; relationships: number; cards: number; sessions: number; beats: number };

function must<T>(result: WriteResult<T>, what: string): T {
  if (result.state === "ok") return result.data;
  throw new Error(`Seeding failed to ${what}: ${result.state}${result.state === "refused" ? ` (${result.reason})` : ""}`);
}

/** Presentation, sheet and the kind-specific record, as the representation's fields. */
function fieldsFor(entity: FixtureEntity): FieldValues {
  const fields: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(entity.fields ?? {})) {
    // Authored prose lives in the document's blocks, not on the sheet.
    if (key === "portrayal" || key === "goals" || key === "gmNotes") continue;
    fields[key] = value;
  }
  if (entity.pc) fields.player = entity.pc.player;
  if (entity.thread) {
    fields.pressure = entity.thread.pressure;
    fields.established = entity.thread.established;
    fields.beats = entity.thread.total;
    if (entity.thread.movedIn !== null) fields.movedIn = entity.thread.movedIn;
  }
  if (entity.source) { fields.pages = entity.source.pages; fields.confidence = entity.source.confidence; }
  return fields;
}

function documentFor(objectId: WorldObjectId, entity: FixtureEntity): EntityDocument {
  const text = (key: string, role: "roleplay" | "goals" | "notes", title: string): EntityBlock[] => {
    const value = entity.fields?.[key];
    return typeof value === "string" && value.trim() ? [{ id: `${objectId}:${key}`, kind: "text", role, title, content: richText(value) }] : [];
  };
  const blocks: EntityBlock[] = [
    { id: `${objectId}:narrative`, kind: "text", role: "narrative", title: "Narrative", content: richText(entity.body) },
    ...text("portrayal", "roleplay", "At the table"),
    ...text("goals", "goals", "Goals & motives"),
    ...text("gmNotes", "notes", "GM notes")
  ];
  if (entity.fields?.image) blocks.push({ id: `${objectId}:media`, kind: "media", title: "Images" });
  if (entity.kind === "character") blocks.push({ id: `${objectId}:mechanics`, kind: "mechanics", title: "Mechanics" });
  blocks.push({ id: `${objectId}:relationships`, kind: "relationships", title: "Relationships" });
  return { schemaVersion: 1, version: 1, blocks };
}

function fragmentDocument(objectId: WorldObjectId, fragment: FixtureFragment): EntityDocument {
  return { schemaVersion: 1, version: 1, blocks: [{ id: `${objectId}:narrative`, kind: "text", role: "narrative", title: "Narrative", content: richText(fragment.body) }] };
}

/** "Session 4" → its place in story time; anything else is unplaced but labelled. */
function storyOrder(label: string): number | null {
  const session = /session\s+(\d+)/i.exec(label);
  if (session) return Number(session[1]) * 2;
  return /before/i.test(label) ? 0 : null;
}
