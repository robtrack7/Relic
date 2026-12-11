import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

import { closeDb } from "@/lib/world/db";
import { asWorldId } from "@/lib/world/model";
import { must, testRepository } from "./support";

afterAll(closeDb);

describe("renameWorld", () => {
  it("names a world on its first visit, creating it and its Desk", async () => {
    const repo = testRepository();
    const world = asWorldId(randomUUID());

    const workspace = must(await repo.renameWorld({ worldId: world, name: "  The Drowned Coast  " }), "rename");

    expect(workspace.name).toBe("The Drowned Coast");
    expect(workspace.compositions.map(c => c.kind)).toEqual(["desk"]);
    expect((await repo.openWorld(world)).name).toBe("The Drowned Coast");
    expect((await repo.openDesk(world)).compositionId).toBe(workspace.compositions[0]?.compositionId);
  });

  it("renames an existing world without touching its compositions", async () => {
    const repo = testRepository();
    const world = asWorldId(randomUUID());
    const before = await repo.openWorld(world);
    expect(before.name).toBe("Untitled world");

    const after = must(await repo.renameWorld({ worldId: world, name: "Ironshore" }), "rename");

    expect(after.name).toBe("Ironshore");
    expect(after.compositions).toEqual(before.compositions);
  });

  it("refuses an empty name or one over 120 characters, and keeps the old name", async () => {
    const repo = testRepository();
    const world = asWorldId(randomUUID());
    must(await repo.renameWorld({ worldId: world, name: "Ironshore" }), "rename");

    expect((await repo.renameWorld({ worldId: world, name: "   " })).state).toBe("refused");
    expect((await repo.renameWorld({ worldId: world, name: "x".repeat(121) })).state).toBe("refused");
    expect(must(await repo.renameWorld({ worldId: world, name: "x".repeat(120) }), "120 characters").name).toHaveLength(120);

    must(await repo.renameWorld({ worldId: world, name: "Ironshore" }), "rename back");
    await repo.renameWorld({ worldId: world, name: "" });
    expect((await repo.openWorld(world)).name).toBe("Ironshore");
  });
});
