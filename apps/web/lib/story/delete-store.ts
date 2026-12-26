/** Deletes a scene from a board, or brings one back. The scene is kept whole, so the GM can change their mind. */
import type { Sql } from "postgres";
import type { WorldId } from "@/lib/world/model";
import { sceneOf } from "./actions";
import { asideOf, deleteScenes, restoreScene } from "./aside";
import { diff } from "./canvas";
import { readStory, saveStoryIn, StoryRefused } from "./store";

export async function deleteScene(sql: Sql, world: WorldId, id: string, back = false): Promise<boolean> {
  try {
    return await sql.begin(async tx => {
      if (!(await tx`select id from worlds where id=${world} for update`).length) return false;
      const { doc, revisions, canvasRevision } = await readStory(tx as unknown as Sql, world, ""), scene = sceneOf(doc, id);
      // Asked for twice, it is already so.
      if (back ? !!scene : asideOf(doc).some(a => a.id === id && a.deleted)) return true;
      if (!back && (!scene || scene.record || scene.state === "happened")) return false;
      const next = back ? restoreScene(doc, id) : deleteScenes(doc, [id]), patch = diff(doc, next, revisions, canvasRevision);
      return !!patch && "saved" in await saveStoryIn(tx, world, patch);
    }) as boolean;
  } catch (error) {
    if (error instanceof StoryRefused) return false;
    throw error;
  }
}
