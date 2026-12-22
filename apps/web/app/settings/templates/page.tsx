import type { Metadata } from "next";

import { TemplateBuilder } from "@/components/mechanics/template-builder";
import { db } from "@/lib/world/db";
import { currentWorld } from "@/lib/world/store";
import { readTemplates } from "@/lib/mechanics/template-store";

export const metadata: Metadata = { title: "Stat block templates · Relic" };

export default async function Page() {
  const world = await currentWorld();
  return <TemplateBuilder key={world} world={world} initial={await readTemplates(db(), world)} />;
}
