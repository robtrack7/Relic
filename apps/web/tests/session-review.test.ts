// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { db, closeDb } from "@/lib/world/db";
import { asCaptureId, asCompositionId, asSessionId, asWorldId, asWorldObjectId } from "@/lib/world/model";
import { reviewedSaga, reviewEntries, validateReview } from "@/lib/narrative/session-review";
import { readReviews, saveReview, subjectEvents, reviewSubjects } from "@/lib/narrative/review-store";
import { MEMORY_REPOSITORY, must, testRepository } from "./support";

afterAll(closeDb);

it("rejects incomplete, duplicate, foreign and malformed reviews", () => {
  const entry = { id: "a", title: "Ferryman escaped", order: 1, decision: "accepted" };
  for (const input of [[], [entry, entry], [{ ...entry, id: "x" }], [{ ...entry, title: " " }],
      [{ ...entry, order: 0.5 }], [{ ...entry, decision: "ink" }]]) {
    expect(validateReview(input, ["a"])).toBeNull();
  }
  expect(validateReview([entry, entry], ["a", "b"])).toBeNull();
});

it("keeps evidence separate, saves only explicit history and protects revisions", async () => {
  const repo = testRepository();
  const world = asWorldId(randomUUID());
  await repo.openDesk(world);
  const subjectId = asWorldObjectId(randomUUID());
  must(await repo.createEntity({ worldId: world, objectId: subjectId, kind: "character", label: "Mara" }), "character");
  const sessionId = asSessionId(randomUUID());
  const compositionId = asCompositionId(randomUUID());
  const prep = must(await repo.createSession({ worldId: world, sessionId, compositionId, title: "Low Tide" }), "create");
  const live = must(await repo.moveSession({ sessionId, move: "start", observedVersion: prep.session.version }), "start");
  for (const body of ["Mara fled", "The gate fell"]) {
    must(await repo.capture({ sessionId, captureId: asCaptureId(randomUUID()), objectId: asWorldObjectId(randomUUID()),
      sceneId: null, kind: "fragment", body }), "capture");
  }
  must(await repo.capture({ sessionId, captureId: asCaptureId(randomUUID()), sceneId: null, kind: "roll", body: "d20 = 17" }), "roll");
  must(await repo.moveSession({ sessionId, move: "end", observedVersion: live.version }), "end");
  const workspace = await repo.openWorld(world);
  const captures = (await repo.openPrep(compositionId))!.stage.captures;
  const entries = reviewEntries(captures, [], 5);
  expect(entries.map(e => e.title)).toEqual(["Mara fled", "The gate fell"]);
  const review = { sessionId, number: 1, revision: 1, recap: "", entries };
  expect(reviewedSaga(workspace, null, [review])).toBeNull();
  entries[0] = { ...entries[0]!, subjectId, decision: "accepted", title: "Mara swam ashore", order: 3 };
  const saga = reviewedSaga(workspace, null, [review]);
  expect(saga?.beats.map(b => b.title)).toEqual(["Mara swam ashore"]);
  expect(saga?.now.order).toBe(3);
  expect(captures.some(c => c.body === "Mara fled")).toBe(true);
  if (MEMORY_REPOSITORY) return;
  const sql = db();
  expect(await saveReview(sql, world, sessionId, 0, entries)).toHaveProperty("error");
  await sql`update sessions set ended_at = now() - interval '2 minutes', started_at = now() - interval '3 minutes' where id = ${sessionId}`;
  expect(await saveReview(sql, asWorldId(randomUUID()), sessionId, 0, entries)).toHaveProperty("error");
  expect(await reviewSubjects(sql, world)).toContainEqual({id: subjectId, name:"Mara · character"});
  expect(await saveReview(sql, world, sessionId, 0, [{...entries[0], subjectId:randomUUID()},entries[1]])).toHaveProperty("error");
  expect(await saveReview(sql, world, sessionId, 0, entries)).toEqual({revision: 1});
  expect(await saveReview(sql, world, sessionId, 0, entries)).toHaveProperty("error");
  expect(await readReviews(sql, world)).toEqual([review]);
  expect(await subjectEvents(sql, world, subjectId)).toEqual([{sessionId, number:1, title:"Mara swam ashore", position:3}]);
  entries[0].decision = "declined";
  expect(await saveReview(sql, world, sessionId, 1, entries)).toEqual({ revision: 2 });
  expect(await subjectEvents(sql, world, subjectId)).toEqual([]);
  expect(reviewedSaga(workspace, null, await readReviews(sql, world))).toBeNull();
});
