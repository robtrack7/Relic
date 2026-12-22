// @vitest-environment node
import { randomUUID } from "node:crypto";
import { it, expect, afterAll } from "vitest";
import { librarian } from "@/lib/librarian/store";
import { runTurn } from "@/lib/librarian/turn";
import { finish, readPart } from "@/lib/librarian/after-play";
import { asSessionId, asWorldId, asCompositionId, asCaptureId, asWorldObjectId } from "@/lib/world/model";
import { closeDb, db } from "@/lib/world/db";
import { saveReview, readReviews } from "@/lib/narrative/review-store";
import { scopedRepository } from "@/lib/world/scoped-repository";
import { must, testRepository } from "./support";

afterAll(closeDb);
// Opt in explicitly. No fixture data, real campaign content or audio.
it.skipIf(process.env.RELIC_LIVE_TEST !== "1")("runs a synthetic assisted game with the configured provider", async () => {
  const world = asWorldId(randomUUID());
  const repository = scopedRepository(testRepository(), db(), async () => world);
  const desk = await repository.openDesk(world);
  const provider = librarian();
  expect(provider.ready).toBe(true);
  const sessionId = asSessionId(randomUUID());
  const compositionId = asCompositionId(randomUUID());
  const session = must(await repository.createSession({ worldId: world, sessionId, compositionId, title: "Harbour strike" }), "prepare");
  const stream = await runTurn({ repository, provider, allowEdits: true, vantage: {
    compositionId:desk.compositionId, sessionId, here:null, focusCardId:null, selectedCardIds:[]
  }, ask:"Use capture to create a character called Mara, a ferry pilot who wants the harbour reopened. Then use plan to add one beat for tonight about her strike. Keep your answer short." });
  if (!stream) throw new Error("No stream");
  for await (const event of stream) if (event.type === "failed") throw new Error(event.message);
  const prepared = await repository.openPrep(compositionId);
  expect(prepared?.beats.length).toBeGreaterThan(0);
  expect((await repository.openDesk(world)).cards[0]?.maturity).toBe("pencil");
  const live = must(await repository.moveSession({sessionId,move:"start",observedVersion:session.session.version}),"play");
  const capture = must(await repository.capture({sessionId,kind:"fragment",captureId:asCaptureId(randomUUID()),objectId:asWorldObjectId(randomUUID()),sceneId:null,body:"Mara reopened the ferry before the tide turned."}),"capture");
  must(await repository.moveSession({sessionId,move:"end",observedVersion:live.version}),"end");
  const known = {things:[],ties:[],scenes:[],threads:[],pressures:[],settled:[]};
  const read = await readPart({provider,world},known,[{id:capture.id,said:"The GM's own note: "+capture.body}]);
  expect(read?.changes[0]?.evidence).toEqual([capture.id]);
  const rest = await finish({provider,world},known,[read!.told],read!.changes.map(c=>({...c,id:randomUUID()})),[]);
  expect(await readReviews(db(),world)).toHaveLength(0);
  await db()`update sessions set started_at=now()-interval '3 minutes', ended_at=now()-interval '2 minutes' where id=${sessionId}`;
  expect(await saveReview(db(),world,sessionId,0,[{id:capture.id,title:read!.changes[0]!.title,order:1,decision:"accepted"}],rest!.recap)).toEqual({revision:1});
  expect((await readReviews(db(),world))[0]?.recap).toBe(rest!.recap);
  const next = must(await repository.createSession({worldId:world,sessionId:asSessionId(randomUUID()),compositionId:asCompositionId(randomUUID()),title:"The return crossing"}),"repeat");
  expect(next.session.number).toBe(2);
}, 120000);
