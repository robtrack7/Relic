/**
 * Taking back work that changed no words: where cards sit, boards, pictures and
 * prepared scenes. Each tool says exactly what it changed. Undo takes that back
 * only while it is still as the Librarian left it; otherwise the GM's later work
 * stays and nothing is undone.
 */
import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import type {Sql,TransactionSql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import {readSheetValue,type Sheet} from "@/lib/prep/sheet";
import {addPiece,removeScenes} from "@/lib/story/actions";
import {diff} from "@/lib/story/canvas";
import type {Link,Scene} from "@/lib/story/model";
import {readStory,saveStoryIn} from "@/lib/story/store";
import type {Plan} from "./campaign/plan";
import {savePlanIn} from "./campaign/store";

/** `at` is where the Librarian left the card. */
export type CardMark=Readonly<{id:string;version:number;at?:Readonly<{x:number;y:number}>}>;
export type Reversal=
  | Readonly<{kind:"moved";cards:readonly (CardMark&Readonly<{x:number;y:number}>)[]}>
  | Readonly<{kind:"placed";cards:readonly CardMark[]}>
  | Readonly<{kind:"board";id:string;cards:readonly CardMark[]}>
  | Readonly<{kind:"art";object:string}>
  /** Only ties were added. They are taken away with every other tie the request made. */
  | Readonly<{kind:"tied"}>
  | Readonly<{kind:"planned";campaign:string;/** What saving it left the plan at. */revision:number;before:Plan}>
  | Readonly<{kind:"noted";capture:string;object:string}>
  | Readonly<{kind:"prepared";session:string;started:boolean;scenes:readonly string[];hash:string;/** Context entries that came with the scenes. */brought?:readonly string[];
    /** Beats added to scenes that were there before, reminders, and the brief when there was none. */beats?:readonly string[];noted?:readonly string[];brief?:string;
    /** Scenes that were given a place or a purpose they lacked, and scenes and beats that made way for better ones. */filled?:readonly Readonly<{id:string;place?:string;purpose?:string}>[];aside?:readonly string[];cleared?:readonly string[];
    /** The running order before, when it was changed. */order?:readonly string[];
    /** Scenes that joined the story because the session needed them, and ones of the Librarian's own that left it for something better. */told?:readonly string[];gone?:readonly Gone[];
    /** The run sheet, before and after. */sheet?:Readonly<{before:Sheet|null;after:Sheet}>}>;

/** A scene of the story as it was, for putting back. */
export type Gone=Readonly<{scene:Scene;at:Readonly<{x:number;y:number}>;links:readonly Link[]}>;

const COUNTERS=new Set(["version","cardVersion","bodyVersion","revision","updated_at","updatedAt"]);
/**
 * A value without its save counters. Taking a later request back leaves everything as it was but
 * counts as another save, so undo asks whether something is the same, not how often it was saved.
 */
export function uncounted<T>(value:T):T{
  const strip=(v:unknown):unknown=>Array.isArray(v)?v.map(strip):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).filter(([key])=>!COUNTERS.has(key)).map(([key,x])=>[key,strip(x)])):v;
  return strip(JSON.parse(JSON.stringify(value??null))) as T;
}

/** Something changed since. The message is for the GM, and the whole undo rolls back. */
export class Kept extends Error {}

/** Versions this undo itself has moved on, so an earlier step in the same request still matches. */
export type Moved={cards:Map<string,number>;pictures:Map<string,number>;plans?:Map<string,number>};

export async function preparedHash(tx:TransactionSql,scenes:readonly string[],beats:readonly string[]=[]){
  const rows=[
    await tx`select id,title,purpose,place_id,lifecycle from session_scenes where id=any(${scenes as string[]}::uuid[]) order by id`,
    await tx`select id,scene_id,body,version,lifecycle from session_beats where scene_id=any(${scenes as string[]}::uuid[]) and lifecycle='active' or id=any(${beats as string[]}::uuid[]) order by id`,
    await tx`select r.beat_id,r.object_id from session_beat_refs r join session_beats b on b.id=r.beat_id
      where b.scene_id=any(${scenes as string[]}::uuid[]) and b.lifecycle='active' or b.id=any(${beats as string[]}::uuid[]) order by r.beat_id,r.object_id`
  ];
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

/** Takes the scenes the Librarian added off the story again, and puts back those it had taken away. One the GM has made their own stays. */
async function untell(tx:TransactionSql,world:WorldId,told:readonly string[],gone:readonly Gone[]){
  const {doc,revisions,canvasRevision}=await readStory(tx as unknown as Sql,world,""),theirs=doc.story.scenes.find(s=>told.includes(s.id)&&(s.maker!=="librarian"||s.state==="happened"));
  if(theirs)throw new Kept(`You have changed “${theirs.title}” in the story since. It was preserved.`);
  let next=removeScenes(doc,new Set(told));
  for(const {scene,at} of gone)if(!next.story.scenes.some(s=>s.id===scene.id))next=addPiece(next,scene,at);
  const here=new Set(next.story.scenes.map(s=>s.id)),links=gone.flatMap(g=>g.links).filter((l,i,all)=>here.has(l.from)&&here.has(l.to)&&!next.story.links.some(x=>x.id===l.id)&&all.findIndex(x=>x.id===l.id)===i);
  next={...next,story:{...next.story,links:[...next.story.links,...links]}};
  const patch=diff(doc,next,revisions,canvasRevision),saved=patch&&await saveStoryIn(tx,world,patch,"librarian");
  if(saved&&!("saved" in saved))throw new Kept("The story changed after this. It was preserved.");
}

/**
 * A picture painted for a record since a step saved it. A waiting one is
 * cancelled; one that arrived is taken off the card and stays in the artwork
 * library, and the one it replaced comes back. Says which version the record is at now, when it moved.
 */
export async function takeBackPicture(tx:TransactionSql,world:WorldId,object:string,moved:Moved){
  const [job]=await tx<{id:string;status:string;asset_id:string|null;version:number;replaces:Record<string,string>|null}[]>`
    select id,status,asset_id,version,replaces from art_jobs where world_id=${world} and object_id=${object}
      and status in ('queued','working','paused','attached') order by created_at desc limit 1 for update`;
  if(!job)return;
  if(job.status==="working")throw new Kept("A picture is still being painted. Try again in a minute.");
  if(job.status==="queued"||job.status==="paused"){await tx`delete from art_jobs where id=${job.id}`;return;}
  if(job.status!=="attached"||!job.asset_id)return;
  const [rep]=await tx<{version:number}[]>`update representations set fields=(fields-'image'-'imageAlt'-'imagePosition')||${tx.json(job.replaces??{})}::jsonb,version=version+1
    where object_id=${object} and lifecycle='active' and fields->>'image'=${"/api/art?id="+job.asset_id} returning version`;
  if(!rep)return;
  await tx`update art_jobs set status='candidate' where id=${job.id}`;
  // The picture it had taken the place of is back, and can be taken back in turn.
  if(job.replaces?.image)await tx`update art_jobs set version=${rep.version-1} where object_id=${object} and status='attached' and '/api/art?id='||asset_id=${job.replaces.image}`;
  moved.pictures.set(object,rep.version);
}

export async function reverse(tx:TransactionSql,world:WorldId,step:Reversal,moved:Moved){
  const expected=(card:CardMark)=>moved.cards.get(card.id)??card.version;
  const left=(card:CardMark)=>tx`(i.version=${expected(card)} or (i.x=${card.at?.x??null}::float8 and i.y=${card.at?.y??null}::float8))`;
  if(step.kind==="tied")return;
  if(step.kind==="planned"){
    const back=await savePlanIn(tx,world,step.campaign,moved.plans?.get(step.campaign)??step.revision,step.before);
    if("refused" in back)throw new Kept("The campaign plan changed after this. It was preserved.");
    // An earlier change in the same request is one save further back.
    (moved.plans??=new Map()).set(step.campaign,back.revision);
    return;
  }
  if(step.kind==="moved"){
    for(const card of step.cards){
      const [row]=await tx<{version:number}[]>`update composition_items i set x=${card.x},y=${card.y},version=i.version+1
        from compositions c where c.id=i.composition_id and c.world_id=${world} and i.id=${card.id} and ${left(card)} and i.lifecycle='active' returning i.version`;
      if(!row)throw new Kept("Cards were moved after this. Your layout was preserved.");
      moved.cards.set(card.id,row.version);
    }
  }else if(step.kind==="placed"){
    for(const card of step.cards){
      const rows=await tx`update composition_items i set lifecycle='deleted',version=i.version+1
        from compositions c where c.id=i.composition_id and c.world_id=${world} and i.id=${card.id} and ${left(card)} and i.lifecycle='active' returning i.id`;
      if(!rows.length)throw new Kept("A card was moved or removed after this. Your changes were preserved.");
    }
  }else if(step.kind==="board"){
    const [board]=await tx`select version from compositions where world_id=${world} and id=${step.id} and kind='board' for update`;
    const items=await tx<CardMark[]>`select id,version from composition_items where composition_id=${step.id}`;
    const same=board?.version===1&&items.length===step.cards.length&&step.cards.every(c=>items.some(i=>i.id===c.id&&i.version===expected(c)));
    if(!same)throw new Kept("The board changed after this. It was preserved.");
    if((await tx`select 1 from librarian_tasks where composition_id=${step.id} limit 1`).length||
       (await tx`select 1 from session_context where composition_id=${step.id} limit 1`).length)
      throw new Kept("The board is in use. It was preserved.");
    await tx`delete from compositions where world_id=${world} and id=${step.id} and kind='board'`;
  }else if(step.kind==="art"){
    await takeBackPicture(tx,world,step.object,moved);
  }else if(step.kind==="noted"){
    // What was captured in play feeds Settlement, so it can only be taken back before that begins.
    const [note]=await tx<{state:string}[]>`select s.state from session_captures c join sessions s on s.id=c.session_id
      where c.id=${step.capture} and s.world_id=${world} for update of c`;
    if(!note||note.state!=="in_play")throw new Kept("That session is over. Its notes were preserved.");
    const [object]=await tx`update world_objects o set lifecycle='archived',version=o.version+1 from fragments f
      where o.id=${step.object} and o.world_id=${world} and f.object_id=o.id and f.version=1 and o.version=1 and o.maturity='pencil' and o.lifecycle='active'
        and not exists(select 1 from claims where subject_id=o.id) and not exists(select 1 from composition_items i where i.object_id=o.id and i.lifecycle='active')
      returning o.id`;
    if(!object)throw new Kept("The note was used after this. It was preserved.");
    await tx`delete from session_captures where id=${step.capture}`;
  }else{
    const [session]=await tx<{state:string;composition_id:string}[]>`select state,composition_id from sessions where world_id=${world} and id=${step.session} for update`;
    if(!session||session.state!=="planned"&&session.state!=="ready")throw new Kept("The session has started. Its scenes were preserved.");
    if(await preparedHash(tx,step.scenes,step.beats)!==step.hash)throw new Kept("The prepared scenes changed after this. They were preserved.");
    await tx`update session_scenes set lifecycle='archived',version=version+1 where id=any(${step.scenes as string[]}::uuid[])`;
    await tx`update session_beats set lifecycle='archived',version=version+1 where (scene_id=any(${step.scenes as string[]}::uuid[]) or id=any(${(step.beats??[]) as string[]}::uuid[])) and lifecycle='active'`;
    // A reminder the GM has ticked or reworded, and a brief they have changed, are theirs now.
    if(step.noted?.length)await tx`delete from session_checklist where session_id=${step.session} and id=any(${step.noted as string[]}::uuid[]) and version=1`;
    if(step.brief)await tx`update sessions set intent=null,version=version+1 where id=${step.session} and intent=${step.brief}`;
    if(step.brought?.length)await tx`delete from session_context where session_id=${step.session} and id=any(${step.brought as string[]}::uuid[])`;
    // What the GM has put in since stays.
    for(const s of step.filled??[]){
      if(s.place)await tx`update session_scenes set place_id=null,version=version+1 where id=${s.id} and place_id=${s.place}`;
      if(s.purpose)await tx`update session_scenes set purpose=null,version=version+1 where id=${s.id} and purpose=${s.purpose}`;
    }
    if(step.aside?.length){
      await tx`update session_scenes set lifecycle='active',version=version+1 where session_id=${step.session} and id=any(${step.aside as string[]}::uuid[]) and lifecycle='archived'`;
      await tx`update session_beats set lifecycle='active',version=version+1 where session_id=${step.session} and id=any(${(step.cleared??[]) as string[]}::uuid[]) and lifecycle='archived'`;
    }
    if(step.order?.length)await tx`update session_scenes p set position=o.n,version=p.version+1 from unnest(${step.order as string[]}::uuid[]) with ordinality o(id,n) where p.id=o.id and p.session_id=${step.session} and p.position<>o.n`;
    if(step.told?.length||step.gone?.length)await untell(tx,world,step.told??[],step.gone??[]);
    if(step.sheet){
      const [now]=await tx<{sheet:unknown}[]>`select run_sheet as sheet from sessions where id=${step.session}`;
      if(isDeepStrictEqual(readSheetValue(now?.sheet),readSheetValue(step.sheet.after)))await tx`update sessions set run_sheet=${step.sheet.before?tx.json(step.sheet.before as never):null} where id=${step.session}`;
    }
    if(!step.started)return;
    // The session exists only because of this request. Anything else in it now is the GM's, so it stays.
    const [used]=await tx`select 1 from session_scenes where session_id=${step.session} and lifecycle='active'
      union all select 1 from session_beats where session_id=${step.session} and lifecycle='active'
      union all select 1 from session_context where session_id=${step.session}
      union all select 1 from session_checklist where session_id=${step.session}
      union all select 1 from composition_items where composition_id=${session.composition_id}
      union all select 1 from librarian_tasks where composition_id=${session.composition_id} limit 1`;
    if(!used)await tx`delete from compositions where world_id=${world} and id=${session.composition_id} and kind='prep'`;
  }
}
