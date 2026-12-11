import { SettlementSurface } from "@/components/settlement/settlement-surface";
import { IRONSHORE_BEFORE_SESSION_11, SESSION_11_CHANGES } from "@/lib/narrative/fixtures/ironshore-session-11";
import { currentWorld, deskRepository } from "@/lib/world/store";

export const dynamic = "force-dynamic";

/**
 * Session Settlement (REV-002). Reached from Sessions in the rail for a
 * played Session. No Session's change set is gathered or stored yet, so the
 * surface shows Ironshore's Session 11, labelled as a sample.
 */
export default async function SettlementPage() {
  const workspace = await deskRepository().openWorld(await currentWorld());
  return <SettlementSurface before={IRONSHORE_BEFORE_SESSION_11} changes={SESSION_11_CHANGES} workspace={workspace} sample />;
}
