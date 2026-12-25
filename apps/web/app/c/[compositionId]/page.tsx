import { notFound, redirect } from "next/navigation";

import { DeskSurface } from "@/components/desk/desk-surface";
import { asCompositionId } from "@/lib/world/model";
import { UUID } from "@/lib/story/canvas";
import { sceneName, scenesWith } from "@/lib/story/here";
import { db } from "@/lib/world/db";
import { currentWorld, deskRepository } from "@/lib/world/store";

export const dynamic = "force-dynamic";

/**
 * Any composition of a world other than its Desk: a Board. A Session's old
 * Prep composition redirects to the Session, which is prepared on the Desk.
 *
 * It renders through exactly the same surface as the Desk, because it *is* the
 * same kind of thing: references plus layout over shared world material. Prep
 * is not an exception to that; it is a composition whose session gives it a
 * running order, and the rail draws that beside the same canvas rather than in
 * place of it. Narrowing Prep into Stage is a further view of this composition,
 * never a copy of it.
 */
export default async function CompositionPage({
  params,
  searchParams
}: {
  params: Promise<{ compositionId: string }>;
  searchParams: Promise<{ via?: string; scene?: string }>;
}) {
  const { compositionId } = await params;
  const { via, scene } = await searchParams;
  const repository = deskRepository();

  const view = await repository.openComposition(asCompositionId(compositionId));
  if (!view) notFound();
  // A composition of another world (a link from before the world was switched) opens that world's Desk instead.
  if (view.worldId !== await currentWorld()) redirect("/");

  const workspace = await repository.openWorld(view.worldId);
  // A Session's Prep is prepared on the Desk now (PREP-001): old Prep links go to the Session.
  if (view.kind === "prep") {
    const session = workspace.sessions.find(item => item.compositionId === view.compositionId);
    if (session) redirect(`/session/${session.sessionId}`);
  }

  // The way back to the story: the scenes this board's subject is in, and the one the GM came from.
  const focus = workspace.compositions.find(item => item.compositionId === view.compositionId)?.focus;
  const [scenes, from] = await Promise.all([focus ? scenesWith(db(), view.worldId, focus.objectId) : undefined, typeof scene === "string" && UUID.test(scene) ? sceneName(db(), view.worldId, scene) : null]);

  return (
    <DeskSurface
      key={view.compositionId}
      workspace={workspace}
      initial={view}
      scenes={scenes}
      fromScene={scene && from ? { id: scene, name: from } : null}
      via={typeof via === "string" ? via : null}
    />
  );
}
