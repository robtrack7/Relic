import { DeskSurface } from "@/components/desk/desk-surface";
import { deskRepository, SOLE_WORLD } from "@/lib/world/store";

/**
 * The world's home composition. Boards are siblings of it under
 * /c/[compositionId]. `?library=` arrives from surfaces without a Desk (the
 * Narrative views) and opens the Library with that query.
 */
export const dynamic = "force-dynamic";

export default async function DeskPage({ searchParams }: { searchParams: Promise<{ library?: string }> }) {
  const { library } = await searchParams;
  const repository = deskRepository();
  const desk = await repository.openDesk(SOLE_WORLD);
  const workspace = await repository.openWorld(SOLE_WORLD);

  return <DeskSurface workspace={workspace} initial={desk} initialLibraryQuery={library ?? null} />;
}
