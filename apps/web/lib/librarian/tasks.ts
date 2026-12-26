import {createHash,randomUUID} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {authorStoryIn} from "@/lib/narrative/author";
import {storyTool} from "./story";
import {planSketch,readSketches,saysGoAhead,saysJustDoIt,saysSuggest} from "./sketch";
import {sayScenes} from "@/lib/story/sketch";
import {removeSketch,type Built,type Stood} from "@/lib/story/sketch-store";
import {readStory} from "@/lib/story/store";
import type {Sql,TransactionSql} from "postgres";
import {db} from "@/lib/world/db";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {scopedRepository} from "@/lib/world/scoped-repository";
import type {CompositionId,DeskCard,ObjectRef,WorldId} from "@/lib/world/model";
import type {EntitySnapshot} from "@/lib/world/entity-document";
import type {Settled} from "@/lib/world/repository";
import {catalogue} from "./context";
import {handTools,type Hands} from "./hands";
import {preparationReceipt,revertPreparation,type PreparationReceipt} from "./preparation-undo";
import {sagaTool} from "./saga";
import {artTools,cannotPaint} from "./art";
import {paintedUnasked} from "@/lib/art/jobs";
import {rollTool} from "./roll";
import {launchTool,explicitStart} from "./launch";
import {preparationTool} from "./prepare";
import {builderTool,type SharedReceipt} from "./builder";
import {wordingLimit} from "./saga-wording";
import type {LibrarianTool,ToolOutcome,SagaConflict} from "./model";
import {allTools} from "./registry";
import {unshape,type Shaped} from "./story-shape";
import {Kept,reverse,takeBackPicture,uncounted,type Moved,type Reversal} from "./reverse";
import {forget,untie,type Ties} from "./ties";

export type Task={storyThread?:{id:string;revision:number};storyTarget?:{id:string;revision:number};id:string; world:WorldId; owner:string; mode:"auto"|"autonomous"|"collaborative"; signal?:AbortSignal};
type Proposal={conflict?:SagaConflict;input:Record<string,unknown>;refs:readonly ObjectRef[];here:Hands["here"];prepId:CompositionId|null;before:EntitySnapshot[]};
export async function beginTask(task:Task,composition:CompositionId,goal:string){
  const result=await db()`insert into librarian_tasks(id,world_id,composition_id,mode,goal)
    select ${task.id},c.world_id,c.id,${task.mode},${goal} from compositions c join world_access a using(world_id)
    where c.id=${composition} and c.world_id=${task.world} and a.owner_digest=${task.owner}
    on conflict do nothing returning id`;
  return result.length===1;
}

// Serialize cancellation against step creation and application. Committed
// receipts remain available for inspection and undo if the stream breaks.
export async function cancelTask(world:WorldId,owner:string,id:string){
  return db().begin(async tx=>{
    const [cancelled]=await tx`update librarian_tasks t set status='cancelled' from world_access a
      where t.id=${id} and t.world_id=${world} and t.world_id=a.world_id and a.owner_digest=${owner}
      and t.status='running' returning t.id`;
    if(!cancelled)return false;
    // A job can be picked up again, so what it has already put in Review stays there.
    await tx`update librarian_steps set status='skipped',receipt='Cancelled before saving.'
      where task_id=${id} and status='pending' and not exists(select 1 from librarian_tasks where id=${id} and job is not null)`;
    return true;
  });
}

/** Tools whose changed records are restored whole by one Undo. Others carry their own reversal. */
const RESTORED=["build_character","build_place","capture","rewrite","compose_story","sketch_story","shape_story","lay_story","attach_artwork"];
/** Tools that change what a record says, rather than where it sits. */
const WRITES_RECORD=new Set(["rewrite","assert","deepen","build_character","build_place","attach_artwork","make_artwork"]);
const PICTURE=["image","imageAlt","imagePosition"] as const;
const plainCopy=<T,>(value:T):T=>JSON.parse(JSON.stringify(value));
function pictureOf(fields:Record<string,unknown>){return Object.fromEntries(PICTURE.filter(key=>key in fields).map(key=>[key,fields[key]]));}
/** A record with a picture also shows an Images section. It holds no words of its own. */
function wordBlocks(entity:EntitySnapshot){return entity.document.blocks.filter(b=>b.id!==entity.objectId+":media");}
function unpictured(entity:EntitySnapshot):EntitySnapshot{
  const rep=entity.representation;
  if(!rep)return entity;
  return {...entity,document:{...entity.document,blocks:wordBlocks(entity)},representation:{...rep,version:0,fields:Object.fromEntries(Object.entries(rep.fields).filter(([key])=>!(PICTURE as readonly string[]).includes(key)))}};
}

/**
 * The part of a record a step is about to write. Only a change to this part
 * makes a proposal out of date. A picture that arrived, or a sibling step in the
 * same request that wrote something else, leaves it standing.
 */
function writes(operation:string,input:Record<string,unknown>,entity:EntitySnapshot):unknown{
  const {lifecycle,maturity,representation:rep}=entity,base={lifecycle,maturity};
  if(operation==="rewrite")return {...base,body:entity.body,blocks:wordBlocks(entity).filter(b=>b.kind==="text"&&b.role==="narrative")};
  if(operation==="connect")return base;
  if(operation==="assert")return {...base,claims:entity.claims.filter(c=>c.claimKind.toLowerCase()===String(input.attribute).trim().toLowerCase())};
  if(operation==="deepen")return {...base,kind:rep?.kind,label:rep?.label};
  if(operation==="build_character")return {...base,kind:rep?.kind,label:rep?.label,
    mechanics:["template","fields","features","resources","equipment","shared"].some(key=>input[key]!==undefined)?rep?.mechanics:null,
    blocks:wordBlocks(entity).filter(b=>b.kind==="text"&&input[b.role]!==undefined)};
  if(operation==="build_place")return {...base,kind:rep?.kind,label:rep?.label,blocks:wordBlocks(entity).filter(b=>b.kind==="text")};
  if(operation==="attach_artwork"||operation==="make_artwork")return {...base,picture:rep?pictureOf(rep.fields):null};
  return unpictured(entity);
}

function needsReview(mode:Task["mode"],name:string,{input,before}:Proposal,/** A short card that this campaign or Prep me laid down itself, being written up. */own=false){
  // Ink is the GM's settled word. Changing it is always theirs to accept, however freely the Librarian works.
  if(WRITES_RECORD.has(name)&&input.subject!==undefined&&before[0]?.maturity==="ink")return true;
  if(name==="attach_artwork"&&(before[0]?.representation?.fields.image||before[0]?.maturity==="ink"))return true;
  if(mode==="collaborative"||name==="clear") return true;
  if(mode==="autonomous"||own&&WRITES_RECORD.has(name)) return false;
  // On the canvas the Librarian builds in pencil, and one undo takes it all back. A request for ideas keeps the sketch.
  if(name==="sketch_story")return false;
  if(name==="compose_story"&&input.action==="revise")return true;
  if(["rewrite","assert","deepen"].includes(name)) return true;
  if(name==="build_place"&&input.subject!==undefined)
    return Boolean(Array.isArray(input.facts)&&input.facts.length)||before[0]!.document.blocks.some(b=>b.kind==="text"&&b.content.content?.some(n=>n.content?.length)&&
      (input[b.role]!==undefined||b.role==="notes"&&input.secrets!==undefined||b.role==="custom"&&["atmosphere","unique","play","dangers","ways"].some(part=>input[part]!==undefined)));
  if(name!=="build_character"||!before.length) return false;
  // A fact about someone already in the world is asked about first, as assert asks.
  if(Array.isArray(input.facts)&&input.facts.length) return true;
  const entity=before[0]!;
  if(input.template && entity.representation?.mechanics) return true;
  if(entity.document.blocks.some(b=>b.kind==="text"&&input[b.role]!==undefined&&b.content.content?.some(n=>n.content?.length))) return true;
  const profile=entity.representation?.mechanics;
  if(!profile) return false;
  return ["fields","features","resources"].some(k=>Array.isArray(input[k])&&input[k].some(row=>{
    const label=String(row?.label??row?.name).toLowerCase();
    return [...profile.fields,...profile.resources,...profile.features].some(f=>
      f.id.toLowerCase()===label||("name" in f?f.name:f.label).toLowerCase()===label);
  }));
}

/** A campaign lays down short cards and then writes them up. The first writing-up is part of the same work, even sessions later, unless the GM has touched the card since. */
async function campaignCard(task:string,name:string,{input,before}:Proposal){
  const subject=before[0];
  if(!["build_place","build_character"].includes(name)||input.subject===undefined||subject?.maturity!=="pencil")return false;
  // Compared with the card as it was laid down. Writing up a place names the people in it without changing them.
  const [laid]=await db()<{after:EntitySnapshot}[]>`select a as after from librarian_tasks t join librarian_steps s on s.task_id=t.id,jsonb_array_elements(s.changes->'after') a
    where (exists(select 1 from campaigns c where c.world_id=t.world_id and (c.task_id=${task} or c.made->'next'->>'task'=${task}))
        or t.id=${task} and exists(select 1 from librarian_steps f where f.task_id=t.id and f.operation='fill_session' and f.status='saved')) and s.status='saved' and s.operation='capture' and a->>'objectId'=${subject.objectId}
    order by s.seq desc limit 1`;
  // By what it says and not its version: undoing a write-up brings back the words, one version on.
  // Connections and pictures don't count: Relic adds those itself, and writing up leaves them alone.
  const says=(entity?:EntitySnapshot)=>plainCopy(entity?.document.blocks.filter(b=>b.kind!=="relationships"&&b.kind!=="media")??null);
  return Boolean(laid)&&isDeepStrictEqual(says(laid?.after),says(subject))&&isDeepStrictEqual(laid?.after.representation?.mechanics??null,plainCopy(subject.representation?.mechanics??null));
}

/** The GM said to roll exactly these dice, alone or among other things. */
export function askedToRoll(goal:string,expression:string){
  const tight=(s:string)=>s.toLowerCase().replace(/\s/g,"").replace(/(^|[^\d])1d/g,"$1d"),dice=tight(expression);
  return goal.split(/[,;\n]|\.\s|\.$|\b(?:and|then)\b/i).some(part=>{
    const said=/\broll\s+(?:me\s+|a\s+)?(.+)/i.exec(part);
    if(!said||/\b(?:don['’]t|not|never|if|should)\b/i.test(part))return false;
    const words=tight(said[1]!.replace(/\b(?:for|to|on|against|as)\b.*/i,"").replace(/[.!?]+$/,""));
    return words===dice;
  });
}

export function taskTools(hands:Hands,task:Task){
  return [...allTools(hands,task.world,db()),buildWaitingSketch(task,hands)].map((tool):LibrarianTool=>({
    ...tool, async run(input,callId){
      task.signal?.throwIfAborted();
      const [active]=await db()`select t.goal from librarian_tasks t join world_access a using(world_id)
        where t.id=${task.id} and t.status='running' and t.world_id=${task.world} and a.owner_digest=${task.owner}
        and t.composition_id=${hands.compositionId} and t.mode=${task.mode}`;
      if(!active) throw Error("Inactive request");
      if(!tool.writes)return tool.run(input);
      if(tool.name==="build_sketch")return tool.run({goal:active.goal});
      let requireReview=false;
      if(tool.name==="sketch_story"){
        const {doc}=await readStory(db(),task.world,"");
        const plan=planSketch(input,doc,hands.catalogue,task.storyTarget?.id);
        if("refused" in plan)return {told:plan.refused};
        input=plan as unknown as Record<string,unknown>;
      }
      if(tool.name==="compose_story"){
        const {action,kind,title,summary,order}=input;
        if(action!=="create"&&action!=="revise"&&action!=="extend")return {told:"Choose create, extend or revise."};
        if(action==="revise"&&!task.storyTarget)return {told:"Select something planned in the story first. What has already happened is corrected in its own panel."};
        if(action==="extend"&&!task.storyTarget&&!task.storyThread)return {told:"Select a thread, arc or planned beat first."};
        const source=action==="create"?{}:task.storyTarget?
          {target:task.storyTarget.id,revision:task.storyTarget.revision}:
          {thread:task.storyThread!.id,revision:task.storyThread!.revision};
        input={action,kind,title,summary,order,...source};
      }
      if(tool.name==="roll_dice"){
        if(hands.prep?.session.state!=="in_play")return {told:"Dice require a live session."};
        if(typeof input.expression!=="string")return {told:"Supply a dice expression."};
        requireReview=!askedToRoll(String(active.goal),input.expression);
        input={expression:input.expression,sceneId:hands.prep.stage.sceneId};
      }
      if(tool.name==="start_session"){
        const workspace=await hands.repository.openWorld(task.world);
        const matches=workspace.sessions.filter(s=>s.state==="ready"&&s.title===input.title);
        if(matches.length!==1)return {told:"Ask which ready session to start. No unique title matched."};
        const prep=await hands.repository.openPrep(matches[0]!.compositionId);
        if(!prep||prep.session.state!=="ready")return {told:"This session is no longer ready."};
        input={title:prep.session.title,launchId:prep.session.id,launchVersion:prep.session.version};
        requireReview=!explicitStart(active.goal,prep.session.title);
      }
      // A place cited beside a name that isn't its own is a new place, near the one cited.
      if(tool.name==="build_place"&&input.subject!==undefined&&typeof input.name==="string"){
        const {subject,...rest}=input,ref=hands.catalogue.resolve(subject);
        if(ref&&ref.label.trim().toLowerCase()!==input.name.trim().toLowerCase())input=rest;
      }
      const before:EntitySnapshot[]=[];
      const reused=tool.name==="build_saga"&&Array.isArray(input.cast)?input.cast.map(c=>c?.reuse):[];
      const pairs=tool.name==="connect"&&Array.isArray(input.ties)?input.ties.flatMap(t=>[t?.from,t?.to]):[];
      const targets=[...reused,input.subject,...[input.subjects,input.about].flat(),...(tool.name==="build_place"?[input.within,input.exits,input.here].flat():[]),...pairs];
      for(const n of new Set(targets)){
        if(n===undefined)continue;
        const ref=hands.catalogue.resolve(n);
        if(!ref) return {told:"Unknown citation. Search before making changes."};
        const entity=await hands.repository.loadEntity(task.world,ref.objectId);
        if(!entity) return {told:"That record is unavailable."};
        before.push(entity);
      }
      if(tool.name==="make_artwork"&&before[0]){
        // A proposal the GM accepts must be able to go ahead.
        const no=await cannotPaint(db(),task.world),rep=before[0].representation;
        if(no)return {told:no};
        if(!rep)return {told:"Give it a kind first: a picture needs a person, place, faction or thing."};
        requireReview=Boolean(rep.fields.image)&&!await paintedUnasked(db(),before[0].objectId,rep.fields.image);
        if(requireReview)input={...input,replaces:"The picture it has now"};
      }
      const payload:Proposal={input,refs:hands.catalogue.sources(),here:hands.here,prepId:hands.prep?.session.compositionId??null,before};
      // Provider retries race on the existing primary key, including during review.
      // PostgreSQL accepts the first 128 digest bits as an unhyphenated UUID.
      const stepId=callId?createHash("sha256").update(JSON.stringify([task.id,callId])).digest("hex").slice(0,32):randomUUID();
      const [step]=await db()`insert into librarian_steps(id,task_id,operation,payload)
        select ${stepId},t.id,${tool.name},${db().json(payload as never)} from librarian_tasks t
        where t.id=${task.id} and t.status='running' for update of t
        on conflict(id) do nothing returning id`;
      if(!step)return {told:"Operation already received or request stopped. Check Review before continuing."};
      if(tool.name==="sketch_story"){
        // One sketch stands on the canvas at a time. A new answer to the GM replaces the last.
        await db()`update librarian_steps s set status='skipped',receipt='Replaced by a newer sketch.' from librarian_tasks t
          where t.id=s.task_id and t.world_id=${task.world} and s.operation='sketch_story' and s.status='pending' and s.task_id<>${task.id}`;
        if(needsReview(task.mode,tool.name,payload)||(task.mode==="auto"&&saysSuggest(String(active.goal))&&!saysJustDoIt(String(active.goal)))){
          const plan=input as unknown as Parameters<typeof sayScenes>[0],n=plan.scenes.length;
          return {told:"Proposed for GM review. No change has been saved. Do not retry.",say:`I’d add ${sayScenes(plan)}. ${n===1?"Its place is":"Their places are"} marked on the canvas. Nothing is added until you build ${n===1?"it":"them"}.`};
        }
      }else if(requireReview||needsReview(task.mode,tool.name,payload,await campaignCard(task.id,tool.name,payload)))return {told:"Proposed for GM review. No change has been saved. Do not retry."};
      return applyStep(task.world,task.owner,step!.id,hands.catalogue,task.signal);
    }
  }));
}

/** "Go ahead", said rather than clicked. It builds the sketch the GM is looking at, never a fresh one. */
function buildWaitingSketch(task:Task,hands:Hands):LibrarianTool{
  return {name:"build_sketch",writes:true,note:()=>"Building the sketch",schema:{type:"object",additionalProperties:false,properties:{}},
    description:"Build the sketch already waiting on the Story canvas, exactly as shown. Use only when the GM’s message plainly agrees to it.",
    async run({goal}){
      const {waiting}=await readSketches(db(),task.world);
      if(!waiting)return {told:"No sketch is waiting on the canvas."};
      if(!saysGoAhead(String(goal))&&!saysJustDoIt(String(goal)))return {told:"The GM hasn’t plainly agreed yet. Ask, or let them press Build it."};
      return applyStep(task.world,task.owner,waiting.id,hands.catalogue,task.signal);
    }};
}

function safeRevision(original:unknown,next:unknown,sessionOnly:boolean,key="",root=false):boolean{
  if(typeof original==="string"&&wordingLimit(key,sessionOnly,root))
    return typeof next==="string"&&!!next.trim()&&next.length<=wordingLimit(key,sessionOnly,root);
  if(Array.isArray(original))return Array.isArray(next)&&original.length===next.length&&original.every((item,i)=>safeRevision(item,next[i],sessionOnly,key));
  if(original&&typeof original==="object"){
    return !!next&&typeof next==="object"&&!Array.isArray(next)&&Object.keys(original).length===Object.keys(next).length&&
      Object.entries(original).every(([k,v])=>Object.hasOwn(next,k)&&safeRevision(v,(next as Record<string,unknown>)[k],sessionOnly,k,key===""));
  }
  return original===next;
}

export async function applyStep(world:WorldId,owner:string,id:string,sources?:Hands["catalogue"],signal?:AbortSignal,draft?:Record<string,unknown>,attempt=0,ink=false):Promise<ToolOutcome>{
  try{
    return await db().begin("isolation level serializable",async tx=>{
      await tx`set local lock_timeout='5s'`;
      const [step]=await tx<{operation:string;payload:Proposal;composition_id:CompositionId}[]>`
        select s.operation,s.payload,t.composition_id from librarian_steps s join librarian_tasks t on t.id=s.task_id
        join world_access a using(world_id) where s.id=${id} and t.world_id=${world} and a.owner_digest=${owner}
        and s.status='pending' and t.status<>'undone' and (t.status<>'cancelled' or t.job is not null) for update of s,t`;
      if(!step)return {told:"That has already been answered."};
      if(step.payload.conflict)return {told:"Sort out the name in Review first."};
      if(step.operation==="roll_dice"){
        const [prior]=await tx`select receipt from librarian_steps where task_id=(select task_id from librarian_steps where id=${id}) and operation='roll_dice' and status='saved'`;
        if(prior){
          await tx`update librarian_steps set status='skipped',receipt='Already rolled' where id=${id}`;
          return {told:"Already rolled for this request. "+prior.receipt};
        }
      }
      const repository=scopedRepository(PostgresDeskRepository.within(tx),tx as unknown as Sql,async()=>world);
      if(draft!==undefined){
        if(!["build_saga","prepare_session"].includes(step.operation)||!safeRevision(step.payload.input,draft,step.operation==="prepare_session"))
          return {told:"Only the wording can be changed here. Leave the links as they are."};
        step.payload.input=draft;
        await tx`update librarian_steps set payload=${tx.json(step.payload as never)} where id=${id}`;
      }
      const {input,refs,here,prepId,before}=step.payload;
      // Without the running request's own sources, this is the GM's Accept. That may ink the
      // record, and the next change to it that they accept is still theirs to make.
      const accepted=sources===undefined;
      const part=(entity:EntitySnapshot)=>plainCopy(writes(step.operation,input,accepted?{...entity,maturity:"pencil"}:entity));
      const local=catalogue();
      refs.forEach(ref=>local.cite(ref));
      // Only what this step writes must be exactly as proposed. Records it
      // merely refers to (a place a monster belongs to, a reused cast member) may
      // have been improved since, often by a sibling proposal the GM accepted.
      const written=typeof input.subject==="number"?local.resolve(input.subject)?.objectId:undefined;
      const found:EntitySnapshot[]=[];
      for(const previous of before){
        const now=await repository.loadEntity(world,previous.objectId);
        if(now)found.push(plainCopy(now));
        const changed=!now||now.lifecycle!=="active"||
          (previous.objectId===written&&!isDeepStrictEqual(part(now),part(previous)));
        if(changed){
          const label=refs.find(ref=>ref.objectId===previous.objectId)?.label??"A record";
          const told=label+" has changed since this was suggested, so nothing was saved. Ask the Librarian again.";
          await tx`update librarian_steps set status='failed',receipt=${told} where id=${id}`;
          return {told};
        }
      }
      // Undo returns a record to how it stood when this was applied, not when it was proposed.
      if(!isDeepStrictEqual(found,before)){
        step.payload={...step.payload,before:found};
        await tx`update librarian_steps set payload=${tx.json(step.payload as never)} where id=${id}`;
      }
      const hands={repository,compositionId:step.composition_id,catalogue:local,here,accepted,prep:prepId?await repository.openPrep(prepId):null};
      const shared:SharedReceipt[]=[];
      const tool=allTools(hands,world,tx as unknown as Sql,shared,tx).find(t=>t.name===step.operation&&t.writes);
      if(!tool)throw Error("Tool unavailable");
      signal?.throwIfAborted();
      const planned=await intactPlans(tx,world,id);
      const stood=new Set((await tx<{id:string}[]>`select id from world_objects where world_id=${world}`).map(o=>o.id));
      const result=await tool.run(input);
      if(result.reviewTitles){
        // The proposal editor already supports both titles. Keep all draft
        // edits and recheck uniqueness inside the next apply transaction.
        await tx`update librarian_steps set receipt=${result.told} where id=${id}`;
        return result;
      }
      if(result.conflict){
        step.payload.conflict=result.conflict;
        await tx`update librarian_steps set payload=${tx.json(step.payload as never)},receipt=${result.told} where id=${id}`;
        return result;
      }
      let cards=result.effect?.kind==="cards"?result.effect.cards:result.effect?.kind==="session"?result.effect.createdCards??[]:[];
      let effect=result.effect;
      if(ink&&effect){
        // The GM's Accept is the deliberate act that settles new work. Only
        // objects this step created are inked; cited sources keep their state.
        const settled=new Map<string,Settled>();
        for(const objectId of new Set(cards.map(c=>c.objectId)))
          if(!before.some(e=>e.objectId===objectId)){
            const outcome=await repository.settleTruth({objectId,maturity:"ink",claims:[],author:"gm"});
            if(outcome.state!=="ok")throw Error("Could not ink");
            settled.set(objectId,outcome.data);
          }
        cards=cards.map(c=>{const s=settled.get(c.objectId);return s?{...c,maturity:s.maturity,settled:s.settled}:c;});
        effect=effect.kind==="cards"?{...effect,cards}:effect.kind==="session"&&effect.createdCards?{...effect,createdCards:cards}:effect;
      }
      // A record something new was only tied to comes back with its card. It was here already, so it is not
      // this step's to restore or remove: its ties are kept in the receipt by themselves.
      const ids=new Set([...before.map(e=>e.objectId),...cards.map(c=>c.objectId).filter(o=>!stood.has(o))]);
      const after=await Promise.all([...ids].map(objectId=>repository.loadEntity(world,objectId)));
      const preparation=result.effect?.kind==="session"&&!result.effect.live&&!result.reversal
        ?await preparationReceipt(tx,world,result.effect):undefined;
      if(preparation===null)throw Error("Missing preparation");
      const changes={at:Date.now(),after,effect,shared,preparation,reversal:result.reversal,ties:result.ties};
      signal?.throwIfAborted();
      await tx`update librarian_steps set status=${effect?"saved":"skipped"},receipt=${effect!==result.effect?result.told.replace(/\bPencil\b/g,"Ink"):result.told},
        changes=${tx.json(changes as never)} where id=${id}`;
      // Tools describe their own Pencil writes; say what the GM's Accept made of them.
      const told=effect!==result.effect?result.told.replace(/\bPencil\b/g,"Ink"):result.told;
      // What one request adds to its own campaign is not a later edit to it, so undo still takes all of it.
      for(const plan of planned){
        const now=await preparationReceipt(tx,world,plan.effect);
        if(now)await tx`update librarian_steps set changes=jsonb_set(changes,'{preparation}',${tx.json(now as never)}) where id=${plan.id}`;
      }
      return {...result,told,...(effect?{effect}:{}),refs:local.sources()};
    }).then(result=>{
      if("refs" in result) result.refs.forEach(ref=>sources?.cite(ref));
      return result;
    });
  }catch(error){
    // Postgres explicitly rolled this transaction back. Re-read the pending step,
    // ownership and all observed versions before attempting the write again.
    if(attempt<12&&!signal?.aborted&&error instanceof Error&&"code" in error&&
       (error.code==="40001"||error.code==="40P01")){
      await new Promise(resolve=>setTimeout(resolve,Math.min(20*2**attempt,500)*(1+Math.random())));
      return applyStep(world,owner,id,sources,signal,draft,attempt+1,ink);
    }
    console.error("Librarian step failed",id,error instanceof Error?error.message:error);
    const [tried]=await db()<{name:string|null;known:boolean}[]>`select s.payload->'input'->>'subject' is not null as known,coalesce(s.payload->'refs'->((s.payload->'input'->>'subject')::int-1)->>'label',s.payload->'input'->>'name',s.payload->'input'->>'title') as name
      from librarian_steps s where s.id=${id} and coalesce(s.payload->'input'->>'subject','1')~'^[0-9]{1,6}$'`.catch(()=>[]);
    const said=`Couldn’t save ${tried?.name?(tried.known?"the changes to ":"")+tried.name:"this change"}. Nothing was altered. Ask again to retry.`;
    // The model hears what was wrong, so it can put it right. Database errors stay in the log.
    const why=error instanceof Error&&!("code" in error)?error.message.replace(/\.$/,""):"";
    const told=why?`Could not save this change: ${why}. Correct it and try once more.`:said;
    await db()`update librarian_steps s set status='failed',receipt=${said} from librarian_tasks t join world_access a using(world_id)
      where t.id=s.task_id and t.world_id=${world} and a.owner_digest=${owner} and s.id=${id} and s.status='pending'`;
    return {told,say:said,failed:true};
  }
}

/** Campaigns and sessions the same request made earlier, where nobody has touched them since. */
async function intactPlans(tx:TransactionSql,world:WorldId,id:string){
  const rows=await tx<{id:string;effect:Parameters<typeof preparationReceipt>[2];preparation:PreparationReceipt}[]>`select s.id,s.changes->'effect' as effect,s.changes->'preparation' as preparation
    from librarian_steps s where s.task_id=(select task_id from librarian_steps where id=${id}) and s.status='saved' and s.changes ? 'preparation' order by s.seq`;
  const intact:typeof rows[number][]=[];
  for(const row of rows)if(isDeepStrictEqual(await preparationReceipt(tx,world,row.effect),row.preparation))intact.push(row);
  return intact;
}

type SavedStep={payload:Proposal;operation:string;changes:{/** When it was applied. Proposals can be accepted in any order. */at?:number;after:EntitySnapshot[];effect:{cards?:DeskCard[];createdCards?:DeskCard[];sessionId?:string;boardId?:string;arcId?:string;storyId?:string;revision?:number;sketch?:Built;shaped?:Shaped};preparation?:PreparationReceipt;shared?:SharedReceipt[];reversal?:Reversal;ties?:Ties}};
type Undone={told:string;reload?:boolean;removedCompositions?:string[]};
export async function undoTask(world:WorldId,owner:string,id:string,attempt=0):Promise<Undone>{
  try{
    // A refusal at any point takes back everything this undo had already done.
    return await db().begin("isolation level serializable",async tx=>{
      const outcome=await undoIn(tx,world,owner,id);
      if(!outcome.reload)throw new Kept(outcome.told);
      return outcome;
    }) as Undone;
  }catch(error){
    if(error instanceof Kept)return {told:error.message};
    // Postgres rolled the whole undo back because other work ran beside it. Check everything again.
    if(attempt<12&&error instanceof Error&&"code" in error&&(error.code==="40001"||error.code==="40P01")){
      await new Promise(resolve=>setTimeout(resolve,Math.min(20*2**attempt,500)*(1+Math.random())));
      return undoTask(world,owner,id,attempt+1);
    }
    throw error;
  }
}
/** A message that asks for nothing but the last work back. Anything more is the Librarian's to read. */
export const saysUndo=(goal:string)=>/^(?:(?:no|wait|actually|oops|sorry)[,.!]*\s+)*(?:(?:please|can you|could you)\s+)?(?:undo|revert|reverse|take back|take (?:that|it|this|them|those|all of (?:that|it)) back)(?:\s+(?:that|it|this|them|those|everything you just did|(?:all )?(?:of )?(?:that|it)|(?:the|your) last (?:thing|change|changes|request|one|job|work)(?: you did)?|what you (?:just )?did))?(?:[, ]+please)?[.!?]*$/i.test(goal.trim());
/** Take back the newest request that changed something, and say which one it was. */
export async function undoLast(task:Task):Promise<Undone>{
  const [last]=await db()<{id:string;goal:string}[]>`select t.id,t.goal from librarian_tasks t join world_access a using(world_id) where t.world_id=${task.world} and a.owner_digest=${task.owner} and t.id<>${task.id}
    and t.status<>'undone' and exists(select 1 from librarian_steps s where s.task_id=t.id and s.status='saved') order by t.created_at desc,t.id desc limit 1`;
  if(!last)return {told:"There’s nothing of mine left to undo."};
  const goal=last.goal.replace(/\s+/g," ").trim().replace(/[.\s]+$/,""),named=`“${goal.length>90?goal.slice(0,88).trimEnd()+"…":goal}”`,undone=await undoTask(task.world,task.owner,last.id);
  return undone.reload?{...undone,told:`Undone: ${named}. Everything it changed is back as it was.`}:{told:`I couldn’t undo ${named}. ${undone.told}`};
}
async function undoIn(tx:TransactionSql,world:WorldId,owner:string,id:string):Promise<Undone>{
  const [task]=await tx<{composition_id:CompositionId}[]>`select composition_id from librarian_tasks t join world_access a using(world_id)
    where t.id=${id} and t.world_id=${world} and a.owner_digest=${owner} and t.status in ('finished','cancelled') for update of t`;
  if(!task)return {told:"That is still running, or is no longer here."};
  const steps=await tx<SavedStep[]>`select payload,operation,changes from librarian_steps where task_id=${id} and status='saved' order by seq for update`;
  steps.sort((a,b)=>(a.changes.at??0)-(b.changes.at??0));
  // Older receipts also list records a step only tied something to. Those were made earlier, so they stay out of it.
  const earlier=new Set((await tx<{id:string}[]>`select o.id from world_objects o join librarian_tasks t on t.id=${id} where o.world_id=${world} and o.created_at<t.created_at`).map(o=>o.id)),seen=new Set<string>();
  for(const {payload,changes} of steps){
    if(changes.reversal)continue;
    changes.after=changes.after.filter(e=>payload.before.some(b=>b.objectId===e.objectId)||!earlier.has(e.objectId)&&!seen.has(e.objectId));
    changes.after.forEach(e=>seen.add(e.objectId));
  }
  if(!steps.length||steps.some(s=>(s.payload.input.shared!==undefined&&!s.changes.shared)||(!RESTORED.includes(s.operation)&&!s.changes.reversal&&!(["prepare_session","build_saga"].includes(s.operation)&&s.changes.preparation)))) return {told:"This task includes work that cannot yet be undone together."};
  const preparations:PreparationReceipt[]=[];
  for(const {payload,changes:{effect,preparation}} of steps){
    if(!preparation||!effect.sessionId)continue;
    const current=await preparationReceipt(tx,world,{...effect,sessionId:effect.sessionId});
    if(!current)return {told:"The session has started, or the campaign has changed, so nothing was undone."};
    const changed=Object.keys(preparation.hashes).find(key=>preparation.hashes[key]!==current.hashes[key]);
    if(changed==="Scenes"&&Array.isArray(payload.input.scenes)){
      const titles=await tx`select title from session_scenes where session_id=${current.session} and lifecycle='active' order by position,seq`;
      const before=payload.input.scenes.map(s=>s.title).join(" · ");
      const now=titles.map(s=>s.title).join(" · ");
      if(before!==now)return {told:"You have changed the scenes since, so nothing was undone. They were "+before+". Now they are "+(now||"gone")+"."};
    }
    if(changed||!isDeepStrictEqual(current,preparation))return {told:(changed??"Something in the session")+" changed since, so nothing was undone."};
    if((await tx`select 1 from librarian_tasks where composition_id=any(${current.compositions}::uuid[]) limit 1`).length)
      return {told:"The Librarian has used this board or session again since, so nothing was undone."};
    preparations.push(current);
  }
  // Layout, boards, pictures and prepared scenes first, newest first, so records are as each step left them.
  const moved:Moved={cards:new Map(),pictures:new Map()};
  for(const {changes} of [...steps].reverse()){
    if(changes.reversal)await reverse(tx,world,changes.reversal,moved);
    if(changes.ties)await untie(tx,world,changes.ties,moved);
  }
  // Facts and ties recorded along the way show on both records they join. Each step saw
  // only some of them, so records are compared without them and they are taken away as a group.
  const added=new Set<string>(steps.flatMap(({payload,operation,changes})=>[...(changes.ties?.claims??[]),
    ...(["build_character","build_place"].includes(operation)?changes.after:[]).flatMap(e=>{const was=payload.before.find(b=>b.objectId===e.objectId);return e.claims.filter(c=>!was?.claims.some(w=>w.id===c.id)).map(c=>c.id as string);})]));
  const replaced=new Set<string>(steps.flatMap(s=>s.changes.ties?.replaced??[]));
  const bare=(entity:EntitySnapshot):EntitySnapshot=>{
    return {...entity,claims:entity.claims.filter(c=>!added.has(c.id)&&!replaced.has(c.id)),links:entity.links.filter(l=>!added.has(l.claimId)&&!replaced.has(l.claimId))};
  };
  // The section that lists a record's ties comes and goes with them. It holds no words of its own.
  const plain=(entity:EntitySnapshot)=>uncounted({...entity,document:{...entity.document,blocks:entity.document.blocks.filter(b=>b.kind!=="relationships")}});
  const alike=(a?:EntitySnapshot|null,b?:EntitySnapshot|null)=>a&&b?isDeepStrictEqual(plain(a),plain(b)):a===b;
  await forget(tx,world,[...added]);
  if(replaced.size)await tx`update claims c set lifecycle='active',version=c.version+1 from world_objects o where o.id=c.subject_id and o.world_id=${world}
    and c.id=any(${[...replaced].filter(id=>!added.has(id))}::uuid[]) and c.lifecycle='archived'`;
  // Relic may have painted something this request made. Records that were here before keep their pictures.
  for(const {payload,changes} of steps)if(!changes.reversal)for(const last of changes.after)
    if(!last.representation?.fields.image&&!payload.before.some(e=>e.objectId===last.objectId))await takeBackPicture(tx,world,last.objectId,moved);
  const repo=PostgresDeskRepository.within(tx);
  const view=await repo.openComposition(task.composition_id);
  if(view?.worldId!==world)throw Error("Missing board");
  const edits=new Map<string,{first?:EntitySnapshot;last:EntitySnapshot;created?:DeskCard}>();
  for(const {payload,changes} of steps){
    if(changes.reversal)continue;
    for(const seen of changes.after){
      const last=bare(seen);
      const previous=edits.get(last.objectId);
      const found=payload.before.find(e=>e.objectId===last.objectId),before=found&&bare(found);
      // A picture this undo has just taken off may have arrived between two steps.
      const same=(a?:EntitySnapshot,b?:EntitySnapshot)=>alike(a,b)||Boolean(a&&b&&moved.pictures.has(last.objectId)&&alike(unpictured(a),unpictured(b)));
      if(previous&&!same(previous.last,before))return {told:(last.representation?.label??"A record")+" was edited while the Librarian was working, so nothing was undone."};
      edits.set(last.objectId,{first:previous?previous.first:before,last,created:previous?.created??(!before?(changes.effect.cards??changes.effect.createdCards??[]).find(c=>c.objectId===last.objectId):undefined)});
    }
  }
  const generatedBoards=preparations.flatMap(p=>p.compositions);
  const standing=new Map<string,EntitySnapshot>();
  for(const {first,last,created} of edits.values()){
    const current=await repo.loadEntity(world,last.objectId);
    if(current)standing.set(last.objectId,current);
    const now=current&&JSON.parse(JSON.stringify(bare(current))) as EntitySnapshot|null;
    // Taking a painted picture off again moved the sheet on without changing it.
    const painted=now?.representation&&now.representation.version===moved.pictures.get(last.objectId);
    if(!alike(painted?unpictured(now!):now,painted?unpictured(last):last)){
      return {told:"You have changed "+(last.representation?.label??"a card")+" since, so nothing was undone."};
    }
    if(!first){
      const [placements]=await tx`select count(*)::int as n from composition_items where object_id=${last.objectId} and lifecycle='active' and not (composition_id=any(${generatedBoards}::uuid[]))`;
      if(!created||placements?.n!==1||!view.cards.some(c=>c.cardId===created.cardId&&(c.cardVersion===(moved.cards.get(created.cardId)??created.cardVersion)||isDeepStrictEqual(c.layout,created.layout))))
        return {told:"You have moved this card or used it elsewhere since, so nothing was undone."};
    }
  }
  // Validate every shared link before changing anything. A later holder,
  // rules edit or spent charge makes the whole undo ineligible.
  const links=steps.flatMap(s=>s.changes.shared??[]);
  const groups=new Map<string,SharedReceipt[]>();
  for(const link of links){
    const group=groups.get(link.definition)??[];
    group.push(link);
    groups.set(link.definition,group);
  }
  for(const [definition,group] of groups){
    const [record]=await tx`select version from mechanic_definitions where world_id=${world} and id=${definition} for update`;
    const uses=await tx`select id,version from mechanic_uses where world_id=${world} and definition_id=${definition} for update`;
    const intact=group.every((link,index)=>link.version===group[0]!.version+index &&
      uses.some(u=>u.id===link.use&&u.version===1));
    if(!intact || record?.version!==group.at(-1)!.version || (group[0]!.created&&uses.length!==group.length))
      return {told:"Rules that other cards share have changed since, so nothing was undone."};
  }
  // Undo dependent story items newest first. If any later link blocks retirement,
  // roll back the entire group before returning a comparison to the GM.
  const storySteps=steps.filter(step=>["compose_story","sketch_story","shape_story","lay_story"].includes(step.operation)).reverse();
  if(storySteps.length){
    class StoryConflict extends Error {}
    try {
      await tx.savepoint(async scoped=>{
        const stood:Stood=new Map();
        for(const {changes:{effect}} of storySteps){
          if(effect.shaped){
            const kept=await unshape(scoped,world,effect.shaped,stood);
            if(kept)throw new StoryConflict(kept);
            if(!effect.sketch)continue;
          }
          if(effect.sketch){
            const kept=await removeSketch(scoped,world,effect.sketch,stood);
            if(kept)throw new StoryConflict(kept);
            continue;
          }
          const {storyId,revision}=effect;
          if(!storyId||revision===undefined)throw new StoryConflict("This part of the story can’t be undone here. Nothing was changed.");
          const [current]=await scoped`select revision,title,state from story_items where world_id=${world} and id=${storyId} for update`;
          if(current?.revision!==revision||current.state!=="planned")
            throw new StoryConflict("You have changed "+(current?.title??"something in the story")+" since, so nothing was undone.");
          const [scheduled]=await scoped`select 1 from session_beats b join sessions s on s.id=b.session_id
            where s.world_id=${world} and b.story_source=${storyId} and b.lifecycle='active' limit 1`;
          if(scheduled)throw new StoryConflict(current.title+" is in a session now, so nothing was undone.");
          const restored=await authorStoryIn(scoped,world,{id:storyId,revision,undo:true,title:"",kind:"beat",summary:"",
            storyOrder:0,threadIds:[],arcId:null,participants:[],follows:[]},"gm");
          if(!restored)throw new StoryConflict(current.title+" has other things built on it, so nothing was undone.");
        }
      });
    } catch(error) {
      if(error instanceof StoryConflict)return {told:error.message};
      throw error;
    }
  }
  for(const preparation of preparations)await revertPreparation(tx,world,preparation);
  for(const [definition,group] of groups){
    await tx`delete from mechanic_uses where world_id=${world} and definition_id=${definition} and id in ${tx(group.map(g=>g.use))}`;
    if(group[0]!.created)
      await tx`delete from mechanic_definitions where world_id=${world} and id=${definition}`;
    else
      await tx`update mechanic_definitions set version=version+1 where world_id=${world} and id=${definition}`;
  }
  for(const {first,last,created} of edits.values()){
    if(created){
      const result=await repo.removeCards({compositionId:view.compositionId,cardIds:[created.cardId]});
      if(result.state!=="ok"||result.data.length!==1)throw Error("Card changed");
    }else if(first){
      if(first.document.version!==last.document.version){
        const result=await repo.saveEntityDocument({worldId:world,objectId:last.objectId,observedVersion:standing.get(last.objectId)!.document.version,document:first.document});
        if(result.state!=="ok")throw Error("Document changed");
      }
      // The words exactly as they were. A record without its own document keeps them only here.
      if(first.body!==last.body)await tx`update fragments set body=${first.body},version=version+1,
        edited_by=${first.written?.by??null},edited_at=${first.written?.at??null},superseded_body=${first.written?.superseded??null} where object_id=${last.objectId}`;
      const rep=first.representation;
      if(rep&&rep.version!==last.representation?.version){
        // Restore both projections. Profile merging would retain newly introduced field keys.
        // A picture that came from somewhere else since stays where it is.
        const attached=steps.some(s=>s.operation==="attach_artwork"&&s.payload.before.some(e=>e.objectId===last.objectId));
        const fields=attached||moved.pictures.has(last.objectId)?rep.fields:{...unpictured(first).representation!.fields,...pictureOf(last.representation!.fields)};
        const restored=await tx`update representations set fields=${tx.json(fields as never)},
          mechanics=${rep.mechanics?tx.json(rep.mechanics as never):null},version=version+1
          where id=${rep.id} and object_id=${last.objectId} and version=${standing.get(last.objectId)!.representation!.version} returning id`;
        if(!restored.length)throw Error("Sheet changed");
      }
    }else throw Error("Unknown change");
  }
  await tx`update librarian_steps set status=case when status='saved' then 'undone' else 'skipped' end where task_id=${id} and status in ('pending','saved')`;
  await tx`update librarian_tasks set status='undone' where id=${id}`;
  // The campaign it built goes back to being ideas to choose from, and its voice goes too unless the GM has changed it.
  await tx`update librarian_notes n set voice='' from campaigns c where c.task_id=${id} and c.world_id=${world} and n.world_id=c.world_id and n.voice<>'' and n.voice=c.made->>'voice'`;
  await tx`update campaigns set stage=case when brief is not null then 'heard' when jsonb_array_length(pitches)>0 then 'pitching' else 'dropped' end,task_id=null,made='{}',revision=revision+1 where task_id=${id} and world_id=${world}`;
  return {told:"That request is undone. What it cost is not refunded.",reload:true,
    removedCompositions:[...preparations.flatMap(p=>p.compositions),...steps.flatMap(s=>s.changes.reversal?.kind==="board"?[s.changes.reversal.id]:[])]};
}

// Change only the stored draft. Applying it remains a separate GM decision.
// Retain the citation ordering used by the original task and recheck any
// reused entity again when the GM commits the draft.
export async function resolveSagaName(world:WorldId,owner:string,id:string,choice:unknown){
  if(!choice||typeof choice!=="object")return {told:"Choose a record or enter a new name."};
  const {reuse,rename,name}=choice as Record<string,unknown>;
  return db().begin(async tx=>{
    const [step]=await tx<{payload:Proposal}[]>`select s.payload from librarian_steps s
      join librarian_tasks t on t.id=s.task_id join world_access a using(world_id)
      where s.id=${id} and t.world_id=${world} and a.owner_digest=${owner}
      and s.operation='build_saga' and s.status='pending' and t.status not in ('cancelled','undone')
      for update of s,t`;
    const conflict=step?.payload.conflict;
    if(!step||!conflict||conflict.name!==name)return {told:"This draft has changed. Look at it again in Review."};
    const payload=step.payload;
    const input=payload.input;
    const members=input[conflict.group];
    const member=Array.isArray(members)&&members.find(m=>m.name.trim()===name);
    if(!member)return {told:"This draft no longer contains that name."};
    if(reuse!==undefined){
      const candidate=conflict.matches.find(m=>m.id===reuse);
      if(!candidate||conflict.group!=="cast")return {told:"Select a matching record in this world."};
      const repository=scopedRepository(PostgresDeskRepository.within(tx),tx as unknown as Sql,async()=>world);
      const entity=await repository.loadEntity(world,candidate.id);
      const rep=entity?.representation;
      if(!entity||!rep||entity.lifecycle!=="active"||rep.kind!==member.kind||rep.version!==candidate.version||
         entity.document.version!==candidate.document||rep.label?.trim().toLowerCase()!==conflict.name.toLowerCase())
        return {told:"That card has changed. Look at it first, or choose another name."};
      const refs=catalogue();
      payload.refs.forEach(ref=>refs.cite(ref));
      member.reuse=refs.cite({objectId:entity.objectId,label:rep.label,kind:rep.kind});
      payload.refs=refs.sources();
      payload.before.push(entity);
      delete member.sheet;
      delete member.narrative;
    }else{
      const next=typeof rename==="string"?rename.trim():"";
      const matches=(value:unknown)=>typeof value==="string"&&value.trim().toLowerCase()===conflict.name.toLowerCase();
      if(!next||next.length>120||matches(next)||[input.cast,input.threads].some(group=>Array.isArray(group)&&group.some(m=>m.name.trim().toLowerCase()===next.toLowerCase())))
        return {told:"Choose a distinct name up to 120 characters."};
      member.name=next;
      // Only rewrite structural references. Prose stays available for review.
      const updateBeat=(beat:Record<string,unknown>)=>{
        if(matches(beat.thread))beat.thread=next;
        if(Array.isArray(beat.subjects))beat.subjects=beat.subjects.map(s=>matches(s)?next:s);
      };
      if(Array.isArray(input.scenes))for(const scene of input.scenes){
        if(matches(scene.place))scene.place=next;
        if(Array.isArray(scene.beats))scene.beats.forEach(updateBeat);
      }
      if(Array.isArray(input.future))input.future.forEach(updateBeat);
    }
    delete payload.conflict;
    const told=reuse!==undefined?"The draft now uses the one you have, unchanged. Accept the campaign when you are ready.":"Renamed. The old name may still appear in the text, so read it through.";
    await tx`update librarian_steps set payload=${tx.json(payload as never)},receipt=${told} where id=${id}`;
    return {told};
  });
}

export async function recentSteps(world:WorldId){
  // The history window limits completed work only. Older open decisions
  // must stay reachable while later independent steps run.
  return db()`with recent as (
      select x.id from librarian_steps x join librarian_tasks task on task.id=x.task_id
      where task.world_id=${world} and x.status<>'pending' order by x.seq desc limit 30
    ) select s.id,t.id as task,t.goal,s.operation,s.status,s.receipt, (s.status='saved' and t.status in ('finished','cancelled') and not exists (select 1 from librarian_steps other where other.task_id=t.id and other.status='saved' and ((not (other.operation=any(${RESTORED}::text[])) and not coalesce(other.changes ? 'reversal',false) and not (other.operation in ('build_saga','prepare_session') and other.changes ? 'preparation')) or (other.payload->'input'->'shared' is not null and other.changes->'shared' is null)))) as reversible,s.payload->'input' as proposal,s.payload->'conflict' as conflict,
      jsonb_path_query_array(s.payload,'$.refs[*].label') as source_labels,
      (select jsonb_agg(jsonb_build_object('session',coalesce(p.payload->'input'->>'session',p.payload->'input'->>'title'),
        'board',case when p.operation='build_saga' then p.payload->'input'->>'title' end) order by p.seq)
        from librarian_steps p where p.task_id=t.id and p.status='saved' and p.changes ? 'preparation') as plans,
      s.changes->'effect'->'cards'->0->>'objectId' as object_id,s.changes->'effect'->>'sessionId' as session_id,
      s.changes->'effect'->>'storyId' as story_id,s.changes->'effect'->>'boardId' as board_id,s.changes->'effect'->>'arcId' as arc_id
    from librarian_steps s join librarian_tasks t on t.id=s.task_id where t.world_id=${world}
      and (s.status='pending' or s.id in (select id from recent))
    order by s.seq desc`;
}
