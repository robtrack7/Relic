/** Campaigns in the world's own database: what was asked, what was offered, the plan, and what became of it. */
import type {Sql,TransactionSql} from "postgres";
import {removePressure,putPressure} from "@/lib/story/actions";
import {diff} from "@/lib/story/canvas";
import {readStory,saveStoryIn} from "@/lib/story/store";
import type {ObjectRef,WorldId} from "@/lib/world/model";
import {readBrief,readQuestions,rewritten,sayBrief,viewStory,type Brief,type Question,type StoryView} from "./brief";
import {EMPTY,isSize,mergePlan,nextMove,readPlan,sayPlan,SIZES,words,type Plan,type Size} from "./plan";

export type Pitch=Readonly<{title:string;truth:string;wants:string;play:string;/** Which time of asking it came from. */round:number}>;
/** Names and titles from the plan, and what each became. */
export type Made=Readonly<{objects:Readonly<Record<string,ObjectRef>>;scenes:Readonly<Record<string,string>>;pressures:Readonly<Record<string,string>>;/** The voice this campaign gave its world, so taking it back takes that too. */voice?:string;/** Those that are new, rather than here already. */fresh?:readonly string[];/** Everything is on the table. */laid?:true;session?:string;
  /** The session last written from what was played: by which request, after which session, and what was new in it. */next?:Readonly<{task:string;after:number;chapter:string;kept:readonly string[];fresh:readonly string[];laid?:true}>}>;
export type Campaign=Readonly<{id:string;chat:string|null;task:string|null;stage:"asking"|"heard"|"pitching"|"building"|"running"|"dropped";size:Size|null;/** Everything the GM typed about it, in their own words. */wish:string;/** The questions on the table now. */asked:readonly Question[];brief:Brief;pitches:readonly Pitch[];chosen:string;plan:Plan|null;made:Made;revision:number}>;
/** What the browser is shown while an idea is still being chosen. */
export type PitchView=Readonly<{id:string;size:string;pitches:readonly Pitch[]}>;

const NOTHING:Made={objects:{},scenes:{},pressures:{}};
type Row=Omit<Campaign,"size"|"plan"|"made"|"brief"|"asked">&{size:string|null;plan:unknown;brief:unknown;asked:unknown;made:Partial<Made>};
export const wholePlan=(v:unknown):Plan|null=>v?mergePlan(EMPTY,readPlan(v)):null;
const read=(row:Row|undefined):Campaign|null=>row?{...row,size:isSize(row.size)?row.size:null,plan:wholePlan(row.plan),brief:readBrief(row.brief),asked:readQuestions(row.asked),made:{...NOTHING,...row.made}}:null;
const FIELDS="id,chat_id as chat,task_id as task,stage,size,wish,asked,brief,pitches,chosen,plan,made,revision";
type Db=Sql|TransactionSql;

/** The campaign being talked about in this chat, before it is built. */
export async function openCampaign(sql:Db,world:WorldId,chat:string|undefined):Promise<Campaign|null>{
  const [row]=await sql<Row[]>`select ${sql.unsafe(FIELDS)} from campaigns where world_id=${world} and chat_id is not distinct from ${chat??null} order by created_at desc limit 1`;
  const found=read(row);
  return found&&["asking","heard","pitching"].includes(found.stage)?found:null;
}
/** The campaign this world is playing: the newest one with a plan. */
export async function runningCampaign(sql:Db,world:WorldId):Promise<Campaign|null>{
  const [row]=await sql<Row[]>`select ${sql.unsafe(FIELDS)} from campaigns where world_id=${world} and stage in ('building','running') and plan is not null order by created_at desc limit 1`;
  return read(row);
}
export async function campaignOf(sql:Db,world:WorldId,by:{task:string}|{id:string}):Promise<Campaign|null>{
  const [row]=await sql<Row[]>`select ${sql.unsafe(FIELDS)} from campaigns where world_id=${world} and ${"task" in by?sql`task_id=${by.task}`:sql`id=${by.id}`} order by created_at desc limit 1`;
  return read(row);
}
export async function beginCampaign(sql:Db,world:WorldId,chat:string|undefined,{wish,size,brief,asked}:Pick<Campaign,"wish"|"size"|"brief"|"asked">):Promise<Campaign>{
  // One idea is talked over at a time in a chat. A new one takes its place.
  await sql`update campaigns set stage='dropped' where world_id=${world} and chat_id is not distinct from ${chat??null} and stage in ('asking','heard','pitching')`;
  const [row]=await sql<Row[]>`insert into campaigns(world_id,chat_id,stage,wish,size,asked,brief) values(${world},${chat??null},'asking',${words(wish,6000)},${size},${sql.json(asked as never)},${sql.json(brief as never)}) returning ${sql.unsafe(FIELDS)}`;
  return read(row)!;
}
type Change=Partial<Pick<Campaign,"stage"|"size"|"wish"|"task"|"chosen"|"pitches"|"made"|"plan"|"asked"|"brief">>;
export async function changeCampaign(sql:Db,was:Campaign,change:Change):Promise<Campaign>{
  const next={...was,...change};
  await sql`update campaigns set stage=${next.stage},size=${next.size},wish=${words(next.wish,6000)},task_id=${next.task},chosen=${next.chosen},pitches=${sql.json(next.pitches as never)},asked=${sql.json(next.asked as never)},brief=${sql.json(next.brief as never)},
    plan=${next.plan?sql.json(next.plan as never):null},made=${sql.json(next.made as never)} where id=${was.id}`;
  return next;
}

class Refused extends Error {}
/** Saves a change to the plan of a campaign in play. What is tracked on the canvas follows the powers it stands for, or neither is changed. */
export async function savePlanIn(tx:TransactionSql,world:WorldId,id:string,revision:number,plan:Plan):Promise<{revision:number}|{refused:string}>{
  try{return await tx.savepoint(part=>writePlan(part,world,id,revision,plan));}
  catch(error){if(error instanceof Refused)return {refused:error.message};throw error;}
}
async function writePlan(tx:TransactionSql,world:WorldId,id:string,revision:number,plan:Plan):Promise<{revision:number}>{
  const was=await campaignOf(tx,world,{id});
  if(!was?.plan)throw new Refused("That plan is no longer here.");
  const [row]=await tx<{revision:number}[]>`update campaigns set plan=${tx.json(plan as never)},revision=revision+1 where id=${id} and world_id=${world} and revision=${revision} returning revision`;
  if(!row)throw new Refused("The plan changed in the meantime. Open it again to see the latest.");
  const open=await readStory(tx as unknown as Sql,world,"");
  let doc=open.doc;
  for(const [name,pressure] of Object.entries(was.made.pressures)){
    const now=plan.powers.find(p=>p.name===name),before=was.plan.powers.find(p=>p.name===name),there=doc.story.pressures.find(p=>p.id===pressure);
    if(!there||JSON.stringify(now)===JSON.stringify(before))continue;
    doc=now?putPressure(doc,{...there,next:nextMove(now),steps:Math.max(1,now.moves.length),filled:now.done}):removePressure(doc,pressure);
  }
  const patch=diff(open.doc,doc,open.revisions,open.canvasRevision);
  if(patch&&!("saved" in await saveStoryIn(tx,world,patch)))throw new Refused("The story changed in the meantime. Try again.");
  return {revision:row.revision};
}

/** Told with every request, so whatever is made next belongs to the same story. */
export async function campaignBrief(sql:Db,world:WorldId):Promise<string>{
  const campaign=await runningCampaign(sql,world);
  return campaign?.plan&&campaign.size?`\nThe campaign plan (for the GM only. None of it has happened unless it says so. Never tell players)\n${[sayBrief({...campaign.brief,sparks:[]}).slice(0,3000),sayPlan(campaign.plan,campaign.size).slice(0,9000)].filter(Boolean).join("\n\n")}`:"";
}
export const pitchView=(c:Campaign|null):PitchView|null=>c?.stage==="pitching"&&c.pitches.length?{id:c.id,size:c.size??"",pitches:c.pitches}:null;

/** The questions on the table, or the story waiting to be read over. */
export const storyView=(c:Campaign|null):StoryView|null=>c?.stage==="heard"||c?.stage==="asking"&&c.asked.length?viewStory(c.id,c.stage,c.size?SIZES[c.size].label:"",c.brief,c.stage==="asking"?c.asked:[]):null;
/** The GM changes the story by hand, or leaves out something that was brought. No model is asked. */
export async function editStory(sql:Sql,world:WorldId,id:string,change:Readonly<{lines?:unknown;without?:unknown}>):Promise<StoryView|null>{
  return sql.begin(async tx=>{
    await tx`select 1 from campaigns where id=${id} and world_id=${world} for update`;
    const was=await campaignOf(tx,world,{id});
    if(was?.stage!=="asking"&&was?.stage!=="heard")return null;
    const brief=rewritten(was.brief,change.lines&&typeof change.lines==="object"?change.lines as Record<string,unknown>:{});
    return storyView(await changeCampaign(tx,was,{brief:typeof change.without==="string"?{...brief,sparks:brief.sparks.filter(s=>s.object!==change.without)}:brief}));
  });
}
