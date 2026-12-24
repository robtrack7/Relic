// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { db, closeDb } from "@/lib/world/db";
import {writePlan} from "@/lib/narrative/thread-store";
import {emptyPlan} from "@/lib/narrative/thread-plan";
import { asCardId,emptyLayoutAt,asBeatId,asCaptureId, asCompositionId, asSessionId, asWorldId, asWorldObjectId } from "@/lib/world/model";
import { reviewedSaga, reviewEntries, validateReview } from "@/lib/narrative/session-review";
import {resolveBeat,beatReviews} from "@/lib/narrative/reconcile";
import {correctHistory,historicalImpact} from "@/lib/narrative/history";
import {authorStory} from "@/lib/narrative/author";
import { reviewHistory, readReviews, saveReview, subjectEvents, reviewSubjects } from "@/lib/narrative/review-store";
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

it("accepts a GM account with no captures and keeps unknown outcomes out of history",()=>{
  const row={id:"gm-"+randomUUID(),title:"The guard vanished",decision:"unknown",order:1};
  expect(validateReview([row],[])).toEqual([row]);
  expect(validateReview([row,row],[])).toBeNull();
  expect(validateReview([{...row,evidence:["foreign"]}],[])).toBeNull();
});

it.skipIf(MEMORY_REPOSITORY).each(["follow","snapshot","archived"] as const)("reschedules a changed source with reviewed wording · %s",async mode=>{
  const sql=db(),repo=testRepository(),world=asWorldId(randomUUID());
  await repo.openDesk(world);
  const guard=asWorldObjectId(randomUUID()),clerk=asWorldObjectId(randomUUID());
  for(const [objectId,label] of [[guard,"Guard"],[clerk,"Clerk"]] as const)
    must(await repo.createEntity({worldId:world,objectId,kind:"character",label}),"cast");
  const plan={title:"Explore the passage",kind:"beat" as const,storyOrder:1,summary:"",arcId:null,threadIds:[],participants:[guard],follows:[]};
  const source=(await authorStory(sql,world,plan))!;
  const create=async(title:string)=>must(await repo.createSession({worldId:world,sessionId:asSessionId(randomUUID()),compositionId:asCompositionId(randomUUID()),title}),"create").session;
  const played=await create("The gates"),next=await create("Return");
  const beat=must(await repo.setBeat({sessionId:played.id,beatId:asBeatId(randomUUID()),storySource:source.id,storyRevision:source.revision,body:plan.title,refs:[guard],author:"gm"}),"link");
  const live=must(await repo.moveSession({sessionId:played.id,move:"start",observedVersion:played.version}),"start");
  must(await repo.moveSession({sessionId:played.id,move:"end",observedVersion:live.version}),"end");
  await sql`update sessions set ended_at=now()-interval '2 minutes',started_at=now()-interval '3 minutes' where id=${played.id}`;
  const event={id:"gm-"+randomUUID(),decision:"accepted",title:"The party skipped the passage",order:1};
  expect(await saveReview(sql,world,played.id,0,[event])).toEqual({revision:1});
  const preview=(await historicalImpact(sql,world,event.id))!;
  const changed=(await authorStory(sql,world,{...plan,id:source.id,revision:source.revision,title:"Use the floodgate",participants:[clerk],retire:mode==="archived"}))!;
  const move={disposition:"rescheduled" as const,beat:beat.id,session:played.id,target:next.id,version:beat.version,revision:0,evidence:["review:1:"+event.id]};
  expect(await resolveBeat(sql,world,move)).toBeNull();
  expect(await resolveBeat(sql,world,{...move,sourceChoice:"follow",observedSource:0})).toBeNull();
  const observedSource=mode==="archived"?null:changed.revision;
  if(mode==="archived")expect(await resolveBeat(sql,world,{...move,observedSource,sourceChoice:"follow"})).toBeNull();
  const decision=await resolveBeat(sql,world,{...move,observedSource,sourceChoice:mode==="follow"?"follow":"snapshot"});
  expect(decision?.destination?.sessionId).toBe(next.id);
  expect((await beatReviews(sql,world,played.id))[0]?.destination?.title).toBe("Return");
  const resulting=(await repo.openPrep(next.compositionId))!.beats;
  expect(resulting).toHaveLength(1);
  expect(resulting[0]!.body).toBe(mode==="follow"?changed.title:plan.title);
  expect(resulting[0]!.refs.map(r=>r.objectId)).toEqual([mode==="follow"?clerk:guard]);
  expect(resulting[0]!.storySource).toBe(mode==="follow"?source.id:undefined);
  expect((await repo.openPrep(played.compositionId))!.beats[0]!.body).toBe(plan.title);
  const impact=(await historicalImpact(sql,world,event.id))!;
  expect(impact.linked).toContain("Beat decision · Explore the passage · rescheduled → Return · review 1");
  expect(await correctHistory(sql,world,event.id,1,"Wrong",1,false,preview.fingerprint)).toHaveProperty("error");
  if(mode==="follow"){
    for(let rev=1;rev<=11;rev++)expect(await saveReview(sql,world,played.id,rev,[{...event,title:"Revision "+(rev+1)}])).toEqual({revision:rev+1});
    const history=await reviewHistory(sql,world,played.id,move.evidence);
    expect(history).toHaveLength(11);
    expect(history.at(-1)?.entries[0]?.title).toBe(event.title);
    expect(await reviewHistory(sql,world,next.id,move.evidence)).toHaveLength(0);
  }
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
  const beat=must(await repo.setBeat({sessionId,beatId:asBeatId(randomUUID()),body:"Explore the hidden passage",refs:[subjectId],author:"gm"}),"prepare");
  const live = must(await repo.moveSession({ sessionId, move: "start", observedVersion: prep.session.version }), "start");
  for (const body of ["Mara fled", "The gate fell"]) {
    must(await repo.capture({ sessionId, captureId: asCaptureId(randomUUID()), objectId: asWorldObjectId(randomUUID()),
      sceneId: null, kind: "fragment", body }), "capture");
  }
  must(await repo.capture({ sessionId, captureId: asCaptureId(randomUUID()), sceneId: null, kind: "roll", body: "d20 = 17" }), "roll");
  const ended = must(await repo.moveSession({ sessionId, move: "end", observedVersion: live.version }), "end");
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
  const confirmed = must(await repo.moveSession({ sessionId, move: "confirm_end", observedVersion: ended.version }), "confirm");
  expect((await repo.openPrep(compositionId))?.session.settlementConfirmedAt).toBe(confirmed.settlementConfirmedAt);
  expect((await repo.moveSession({ sessionId, move: "undo_end", observedVersion: confirmed.version })).state).toBe("refused");
  expect(await saveReview(sql, asWorldId(randomUUID()), sessionId, 0, entries)).toHaveProperty("error");
  const target=must(await repo.createSession({worldId:world,sessionId:asSessionId(randomUUID()),compositionId:asCompositionId(randomUUID()),title:"Return"}),"next");
  const resolution={beat:beat.id,session:sessionId,version:beat.version,revision:0,disposition:"deferred" as const,evidence:[]};
  expect(await resolveBeat(sql,world,{...resolution,disposition:"completed"})).toBeNull();
  expect(await resolveBeat(sql,world,{...resolution,disposition:"changed",evidence:[randomUUID()]})).toBeNull();
  expect(await resolveBeat(sql,world,resolution)).toMatchObject({revision:1});
  expect(await resolveBeat(sql,world,resolution)).toBeNull();
  const move={...resolution,disposition:"rescheduled" as const,revision:1,target:target.session.id};
  expect(await resolveBeat(sql,world,move)).toMatchObject({revision:2});
  expect(await resolveBeat(sql,world,move)).toBeNull();
  expect((await beatReviews(sql,world,sessionId))[0]?.disposition).toBe("rescheduled");
  expect((await repo.openPrep(target.session.compositionId))!.beats).toMatchObject([{body:beat.body,refs:[{objectId:subjectId}]}]);
  expect(await reviewSubjects(sql, world)).toContainEqual({id: subjectId, name:"Mara · character"});
  expect(await saveReview(sql, world, sessionId, 0, [{...entries[0], subjectId:randomUUID()},entries[1]])).toHaveProperty("error");
  expect(await saveReview(sql, world, sessionId, 0, entries)).toEqual({revision: 1});
  expect(await saveReview(sql, world, sessionId, 0, entries)).toHaveProperty("error");
  expect(await readReviews(sql, world)).toEqual([review]);
  expect(await subjectEvents(sql, world, subjectId)).toEqual([{sessionId, number:1, title:"Mara swam ashore", position:3}]);
  const threadId=asWorldObjectId(randomUUID());
  must(await repo.createEntity({worldId:world,objectId:threadId,kind:"thread",label:"The gate"}),"thread");
  const desk=await repo.openDesk(world);
  must(await repo.referenceObjects({compositionId:desk.compositionId,placements:[{objectId:threadId,cardId:asCardId(randomUUID()),layout:emptyLayoutAt(0,0)}]}),"placement");
  const question="Will Mara return?";
  expect(await writePlan(sql,world,threadId,0,{...emptyPlan(),threshold:1,question,evidence:[entries[0].id]})).toBe(true);
  const readMeter=async()=> (await repo.openDesk(world)).cards.find(c=>c.objectId===threadId)?.threadPlan;
  expect(await readMeter()).toMatchObject({question,pressure:"escalating",established:1});
  const impact=await historicalImpact(sql,world,entries[0].id);
  expect(impact?.linked).toContain("Thread · The gate");
  expect(impact?.linked).toContain("About · Mara");
  expect(await historicalImpact(sql,asWorldId(randomUUID()),entries[0].id)).toBeNull();
  must(await repo.setBeat({sessionId:target.session.id,beatId:asBeatId(randomUUID()),body:"Ask Mara at the harbour",refs:[subjectId],author:"gm"}),"new link");
  expect(await correctHistory(sql,world,entries[0].id,1,"She stayed",3,false,impact!.fingerprint)).toMatchObject({error:expect.stringMatching(/mentions this changed/)});
  expect((await historicalImpact(sql,world,entries[0].id))?.linked.join(" ")).toContain("Ask Mara at the harbour");
  entries[0].decision = "declined";
  expect(await saveReview(sql, world, sessionId, 1, entries)).toEqual({ revision: 2 });
  expect(await subjectEvents(sql, world, subjectId)).toEqual([]);
  expect(await readMeter()).toMatchObject({question,pressure:"active",established:0});
  expect(reviewedSaga(workspace, null, await readReviews(sql, world))).toBeNull();
  const manual={id:"gm-"+randomUUID(),title:"Harbour burned",decision:"accepted" as const,order:10,evidence:entries.map(e=>e.id)};
  const revised=[...entries,manual];
  expect(await saveReview(sql,world,sessionId,2,[...entries,{...manual,evidence:[randomUUID()]}])).toHaveProperty("error");
  expect(await saveReview(sql,world,sessionId,2,revised)).toEqual({revision:3});
  const [saved]=await readReviews(sql,world);
  expect(reviewEntries(captures,saved!.entries,10)).toEqual(revised);
  expect(reviewedSaga(workspace,null,[saved!])?.beats[0]?.title).toBe(manual.title);
  const preview=await historicalImpact(sql,world,manual.id,11);
  expect(await correctHistory(sql,world,manual.id,3,"Harbour flooded",11,false,preview!.fingerprint)).toEqual({revision:4});
  expect(await correctHistory(sql,world,manual.id,3,"Stale",12,false,preview!.fingerprint)).toHaveProperty("error");
  expect((await readReviews(sql,world))[0]?.entries.at(-1)?.evidence).toEqual(manual.evidence);
  expect(await correctHistory(sql,world,manual.id,4,"Harbour flooded",11,true,(await historicalImpact(sql,world,manual.id))!.fingerprint)).toEqual({revision:5});
  expect(reviewedSaga(workspace,null,await readReviews(sql,world))).toBeNull();
});
