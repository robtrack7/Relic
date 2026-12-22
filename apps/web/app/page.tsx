import { DeskSurface } from "@/components/desk/desk-surface";
import { currentWorld, deskRepository } from "@/lib/world/store";

/**
 * The world's home composition. Boards are siblings of it under
 * /c/[compositionId]. `?library=` arrives from surfaces without a Desk (the
 * Narrative views) and opens the Library with that query.
 */
export const dynamic = "force-dynamic";

export default async function DeskPage({ searchParams }: { searchParams: Promise<{ library?: string }> }) {
  const { library } = await searchParams;
  const repository = deskRepository();
  const world = await currentWorld();
  const desk = await repository.openDesk(world);
  const workspace = await repository.openWorld(world);

  return <DeskSurface workspace={workspace} initial={desk} initialLibraryQuery={library ?? null} />;
}
