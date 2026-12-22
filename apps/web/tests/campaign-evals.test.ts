// @vitest-environment node
/**
 * What does the Librarian make up? The same requests to the real model, each in
 * an empty world of its own, kept whole so that runs can be compared.
 *
 * Costs money, so it never runs by itself:
 *   RELIC_CAMPAIGNS=<file with [{id,ask,voice?,answers?,depth?,build?,model?,plan?}]> RELIC_CAMPAIGNS_OUT=<folder> npx vitest run --project app tests/campaign-evals.test.ts
 * RELIC_CAMPAIGNS_CAP is the most one request may spend, in dollars (default 0.40).
 */
import {randomBytes,randomUUID} from "node:crypto";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import path from "node:path";
import {afterAll,describe,expect,it,vi} from "vitest";
import {DEPTHS,MAKE,sayAnswers,type Answer,type Depth} from "@/lib/librarian/campaign/brief";
import {pickWords} from "@/lib/librarian/campaign/run";
import {openCampaign} from "@/lib/librarian/campaign/store";
import type {LibrarianProvider,LibrarianTool,Turn} from "@/lib/librarian/model";
import {saveNotes} from "@/lib/librarian/notes";
import {librarian} from "@/lib/librarian/store";
import {beginTask} from "@/lib/librarian/tasks";
import {runTurn} from "@/lib/librarian/turn";
import {readStory} from "@/lib/story/store";
import {closeDb,db} from "@/lib/world/db";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {createWorld,ownerDigest} from "@/lib/world/world-access";

const FILE=vi.hoisted(()=>{
  const file=process.env.RELIC_CAMPAIGNS;
  if(file){process.loadEnvFile(".env.local");process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE="40000";}
  return file;
});
const OUT=process.env.RELIC_CAMPAIGNS_OUT??".",CAP=Number(process.env.RELIC_CAMPAIGNS_CAP??.4)*1e6;
type Case=Readonly<{id:string;ask:string;/** How the world already sounds. */voice?:string;/** Typed in turn. After that, answers are tapped. */answers?:readonly string[];depth?:Depth;/** Go on and build it, once the story has been read back. */build?:boolean;model?:string;/** A different model for the private plan alone. */plan?:string}>;
const CASES:Case[]=FILE?JSON.parse(readFileSync(FILE,"utf8")):[];
afterAll(closeDb);

const PLANNING=new Set(["world_behind_it","way_in"]);
const planned=(own:LibrarianProvider,model?:string):LibrarianProvider=>!model?own:new Proxy(own,{get:(o,k)=>k!=="converse"?Reflect.get(o,k):(turn:Turn,tools:readonly LibrarianTool[])=>o.converse(tools.some(t=>PLANNING.has(t.name))?{...turn,pace:{...turn.pace,model}}:turn,tools)});

describe.skipIf(!FILE)("made up",()=>{
  it.concurrent.each(CASES.length?CASES:[{id:"none",ask:""}])("$id",async({id,ask,voice,answers=[],depth="shape",build=true,model,plan})=>{
    const token=randomBytes(32).toString("hex"),world=await createWorld(db(),token,"New world"),owner=ownerDigest(token)!,repository=PostgresDeskRepository.open(db()),{compositionId}=await repository.openDesk(world);
    await db()`update ai_workspaces set limits=${db().json({total:CAP})} where owner_digest=${owner}`;
    if(voice)await saveNotes(world,owner,{voice});
    const began=Date.now(),said:{ask:string;answer:string}[]=[],used:string[]=[];
    const rounds:unknown[]=[];
    for(let turn=0;turn<20;turn++){
      const open=await openCampaign(db(),world,undefined),typed=turn?answers[turn-1]:ask;
      if(turn&&!open||open?.stage==="heard"&&!build&&!typed)break;
      // Told nothing else, they tap the first, second or third answer in turn, take the first idea, and build what they are read.
      const answered:Answer[]|undefined=!typed&&open?.stage==="asking"?open.asked.map((q,i)=>({about:q.about,pick:q.about==="depth"?DEPTHS[depth].label:q.options[(turn+i)%Math.min(3,q.options.length)]!.label})):undefined;
      const words=typed??(answered?sayAnswers(open!.asked,answered):open?.stage==="heard"?MAKE:pickWords(open!.pitches[0]!.title));
      const task={id:randomUUID() as string,world,owner,mode:"auto" as const},from=Date.now();
      let answer="";
      await beginTask(task,compositionId,words);
      for await(const event of (await runTurn({repository,provider:planned(librarian(),plan),task,ask:words,...(answered?{answers:answered}:{}),...(model?{pace:{model}}:{}),vantage:{compositionId,focusCardId:null,selectedCardIds:[],here:null,sessionId:null}}))!){
        if(event.type==="done")answer=event.body;
        if(event.type==="failed")answer="FAILED "+event.message;
        if(event.type==="acted")used.push(event.note);
      }
      await db()`update librarian_tasks set status='finished' where id=${task.id}`;
      said.push({ask:words,answer});
      const now=await openCampaign(db(),world,undefined);
      rounds.push({said:words,seconds:Math.round((Date.now()-from)/100)/10,answer,stage:now?.stage,kind:now?.brief.kind,asked:now?.asked,lines:now?.brief.lines,pitches:now?.stage==="pitching"?now.pitches.map(p=>p.title):undefined});
      if(answer.startsWith("FAILED"))break;
    }
    const objects=await db()`select r.kind,r.label,d.document::text as body from world_objects o join representations r on r.object_id=o.id left join entity_documents d on d.object_id=o.id where o.world_id=${world} and o.lifecycle='active' order by o.created_at`;
    const items=await db()`select kind,title,summary,state,story_order as at from story_items where world_id=${world} and state<>'retired' order by story_order`;
    const ties=await db()`select s.label as a,c.claim_kind as kind,t.label as b from claims c join world_objects o on o.id=c.subject_id join representations s on s.object_id=c.subject_id left join representations t on t.object_id=c.object_value where o.world_id=${world} and c.lifecycle='active' and c.object_value is not null`;
    const steps=await db()`select s.operation,s.status,s.payload->'input' as input from librarian_steps s join librarian_tasks t on t.id=s.task_id where t.world_id=${world} order by s.seq`;
    const campaigns=await db()`select stage,size,wish,asked,brief,pitches,chosen,plan,made from campaigns where world_id=${world} order by created_at`;
    const [{cost}]=await db()<{cost:string}[]>`select coalesce(sum(coalesce(cost,reserved)),0) as cost from ai_usage where world_id=${world}` as unknown as [{cost:string}];
    mkdirSync(OUT,{recursive:true});
    writeFileSync(path.join(OUT,id+".json"),JSON.stringify({id,ask,model,world,seconds:Math.round((Date.now()-began)/1000),usd:Number(cost)/1e6,said,rounds,used,campaigns,objects,items,ties,steps,story:(await readStory(db(),world,"")).doc},null,1));
    expect(said[0]!.answer).not.toMatch(/^FAILED/);
  },900_000);
});
