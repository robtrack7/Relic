import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RunSheet, type SheetPerson } from "@/components/prep/run-sheet";
import { castOf, EMPTY_SHEET } from "@/lib/prep/sheet";
import { readSheet } from "@/lib/prep/store";
import { partyOf } from "@/lib/prep/where";
import { db } from "@/lib/world/db";
import { namedIn } from "@/lib/world/mentions-store";
import { asWorldObjectId } from "@/lib/world/model";
import { currentWorld, deskRepository } from "@/lib/world/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Run sheet" };

/** One page to run a session from. It reads what is prepared; only the words read aloud belong to it. */
export default async function SheetPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params, repository = deskRepository(), world = await currentWorld();
  const summary = (await repository.openWorld(world)).sessions.find(s => s.sessionId === sessionId);
  const prep = summary && await repository.openPrep(summary.compositionId);
  if (!prep) notFound();
  const [names, sheet, party] = await Promise.all([namedIn(db(), world), readSheet(db(), world, sessionId), partyOf(db(), world)]), players = new Set(party.map(p => p.objectId));
  const ids = [...new Set(prep.scenes.flatMap(scene => castOf(prep, scene).map(ref => ref.objectId as string)))].filter(id => !players.has(id));
  const entities = await Promise.all(ids.map(id => repository.loadEntity(world, asWorldObjectId(id))));
  const people = entities.flatMap((entity): SheetPerson[] => {
    const rep = entity?.representation;
    return entity && rep && (rep.kind === "character" || rep.kind === "faction") ? [{ id: entity.objectId, name: rep.label ?? "Unnamed", role: String(rep.fields.role ?? ""), about: gist(entity.body), ...(rep.mechanics ? { mechanics: rep.mechanics } : {}) }] : [];
  });
  return <RunSheet key={`${sessionId}/${prep.session.version}`} prep={prep} sheet={sheet ?? EMPTY_SHEET} people={people} party={party} names={names} />;
}

/** The first paragraph of what is written about someone, without its markings. */
const gist = (body: string) => (body.replace(/!\[[^\]]*\]\([^)]*\)/g, "").split(/\n\s*\n/).map(p => p.replace(/^[#>\s*-]+|\*\*/g, "").trim()).find(p => p.length > 20) ?? "").slice(0, 400);
