import { DeskSurface } from "@/components/desk/desk-surface";
import { currentWorld, deskRepository } from "@/lib/world/store";

/**
 * The world's home composition. Boards are siblings of it under
 * /c/[compositionId]. `?library=` arrives from surfaces without a Desk (the
 * Narrative views) and opens the Library with that query. `?show=` names a
 * record to look at here, bringing its card in when the Desk doesn't hold it.
 */
export const dynamic = "force-dynamic";

export default async function DeskPage({ searchParams }: { searchParams: Promise<{ library?: string; show?: string }> }) {
  const { library, show } = await searchParams;
  const repository = deskRepository();
  const world = await currentWorld();
  const desk = await repository.openDesk(world);
  const workspace = await repository.openWorld(world);

  return <DeskSurface workspace={workspace} initial={desk} initialLibraryQuery={library ?? null} initialShow={typeof show === "string" && /^[0-9a-f-]{36}$/i.test(show) ? show : null} />;
}
