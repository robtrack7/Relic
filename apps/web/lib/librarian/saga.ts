import {randomUUID} from "node:crypto";
import type {Sql} from "postgres";
import {asCardId,asCompositionId,cardRef,type DeskCard,type WorldId,type ObjectRef} from "@/lib/world/model";
import {createStoryItem} from "@/lib/narrative/story-store";
import {readReviews} from "@/lib/narrative/review-store";
import {builderTool,characterFields,type SharedReceipt} from "./builder";
import {handTools,type Hands} from "./hands";
import {preparationTool} from "./prepare";
import type {LibrarianTool,SagaConflict} from "./model";

const text={type:"string",minLength:1,maxLength:500};
const name={...text,maxLength:120};
const list=(items:object,minItems=1,maxItems=12)=>({type:"array",items,minItems,maxItems});
const shape=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:"object",additionalProperties:false,properties,required});
const beat=shape({title:name,body:text,thread:name,subjects:list(name)});
const schema=shape({
  title:name,premise:text,
  cast:list(shape({name,kind:{enum:["character","place","faction","artifact"],type:"string"},
    narrative:text,reuse:{type:"integer",description:"Exact world citation to reuse. Never change this record."},
    sheet:shape(Object.fromEntries(Object.entries(characterFields).filter(([k])=>!["name","subject","narrative"].includes(k))),[])
  },["name","kind"]),2),
  threads:list(shape({name,question:text,alternatives:list({...text,maxLength:180},2,5)}),2,5),
  session:name,reminders:list(text),scenes:list(shape({title:name,purpose:text,place:name,beats:list(beat,1,8)}),2,8),
  future:list(beat,1,12)
});

function line(value:unknown,max=500){
  if(typeof value!=="string"||!value.trim()||value.length>max)throw Error("Invalid saga text");
  return value.trim();
}
function rows(value:unknown,min=1,max=12):unknown[]{
  if(!Array.isArray(value)||value.length<min||value.length>max)throw Error("Invalid saga length");
  return value;
}
function record(value:unknown){
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid saga entry");
  return value as Record<string,unknown>;
}
const key=(value:unknown)=>line(value,120).toLowerCase();

// The entire linked draft is one reviewed operation. applyStep owns the serializable transaction.
export function sagaTool(hands:Hands,world:WorldId,sql:Sql,shared?:SharedReceipt[]):LibrarianTool{
  return {
    name:"build_saga",writes:true,schema,note:()=>"Preparing the campaign and opening session",
    description:"Build a playable campaign from a seed. Give each new person and location a narrative. Add character sheets with GM notes, resources and encounter mechanics. Supply reuse and omit sheet for existing cast. Refer to cast, places and threads by exact names in beats and scenes. Create competing questions, distinct possible consequences, the first session and future beats. Never start play.",
    async run(input){
      const repo=hands.repository;
      const title=line(input.title,120),premise=line(input.premise),session=line(input.session,120);
      await sql`select id from worlds where id=${world} for update`;
      const workspace=await repo.openWorld(world);
      const collisions:string[]=[];
      if(workspace.compositions.some(c=>c.name.trim().toLowerCase()===key(title))||
        (await sql`select 1 from story_items where world_id=${world} and kind='arc' and state<>'retired' and lower(trim(title))=lower(${title})`).length)
        collisions.push("A board or arc already uses “"+title+"”. Change the campaign title.");
      if(workspace.sessions.some(s=>s.title.trim().toLowerCase()===key(session)))
        collisions.push("A session already uses “"+session+"”. Change the session title.");
      if(collisions.length)return {reviewTitles:true,told:collisions.join(" ")+" Review the draft in Recent work. No campaign saved."};
      const cast=rows(input.cast,2).map(record);
      const threads=rows(input.threads,2,5).map(record);
      const names=new Set<string>();
      const refs=new Map<string,ObjectRef>();
      const created=new Set<string>();
      for(const member of [...cast,...threads]){
        const label=line(member.name,120);
        if(names.has(key(label)))throw Error("Duplicate saga name");
        names.add(key(label));
        const matches=await sql`select distinct o.id from world_objects o join representations r on r.object_id=o.id
          where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' and lower(trim(r.label))=lower(${label})`;
        if(cast.includes(member)&&member.reuse!==undefined){
          const ref=hands.catalogue.resolve(member.reuse);
          if(!ref||ref.kind!==member.kind||!matches.some(m=>m.id===ref.objectId)||member.sheet)
            return {told:"Check the citation and kind for "+label+". No campaign saved."};
          refs.set(key(label),ref);
        }else if(matches.length){
          const conflict:SagaConflict={name:label,group:cast.includes(member)?"cast":"threads",matches:[]};
          if(conflict.group==="cast")for(const match of matches){
            const entity=await repo.loadEntity(world,match.id);
            const rep=entity?.representation;
            if(entity&&rep&&rep.kind===member.kind&&key(rep.label)===key(label))
              conflict.matches.push({id:entity.objectId,description:entity.body.slice(0,180),version:rep.version,document:entity.document.version});
          }
          const ask=conflict.matches.length?"Which existing "+label+" should I reuse? You can also rename the new draft.":label+" is already in use. Rename the new draft.";
          return {conflict,told:ask+" Resolve this in Recent work. No campaign saved."};
        }
      }
      const capture=handTools(hands).find(t=>t.name==="capture")!;
      for(const member of [...cast,...threads]){
        const name=line(member.name,120);
        if(refs.has(key(name)))continue;
        const kind=threads.includes(member)?"thread":line(member.kind);
        if(!["character","place","artifact","faction","thread"].includes(kind))throw Error("Unknown kind");
        const narrative=line(kind==="thread"?member.question:member.narrative);
        const sheet=member.sheet?record(member.sheet):{};
        if(sheet.subject!==undefined||sheet.name!==undefined||sheet.narrative!==undefined)throw Error("Invalid nested target");
        const result=kind==="character"?await builderTool(hands,world,sql,shared).run({...sheet,name,narrative})
          :await capture.run({kind,name,text:narrative});
        const card=result.effect?.kind==="cards"?result.effect.cards[0]:undefined;
        if(!card||card.representation?.kind!==kind)throw Error("Could not create cast");
        refs.set(key(name),cardRef(card));created.add(card.objectId);
        if(kind==="thread"){
          const branches=rows(member.alternatives,2,5).map(t=>({id:randomUUID(),title:line(t,180),from:"now",carried:false}));
          await sql`insert into thread_plans(thread_id,revision,plan) values(${card.objectId},1,${sql.json({question:narrative,threshold:3,override:"auto",evidence:[],branches})})`;
        }
      }
      function resolve(value:unknown){
        const ref=refs.get(key(value));
        if(!ref)throw Error("Missing saga reference");
        return ref;
      }
      const boardId=asCompositionId(randomUUID());
      await repo.createBoard({worldId:world,compositionId:boardId,name:title});
      const columns=new Map<string,number>();
      const placed=await repo.referenceObjects({compositionId:boardId,placements:[...refs.values()].map(ref=>{
        const group=ref.kind==="character"?"people":ref.kind==="thread"?"questions":"setting";
        const row=columns.get(group)??0;columns.set(group,row+1);
        return {objectId:ref.objectId,cardId:asCardId(randomUUID()),layout:{x:["people","setting","questions"].indexOf(group)*360,y:row*300,width:300,height:230}};
      })});
      if(placed.state!=="ok"||placed.data.length!==refs.size)throw Error("Board placement failed");
      const threadIds=threads.map(t=>resolve(t.name).objectId);
      const reviews=await readReviews(sql,world);
      const [latest]=await sql`select max(story_order) as position from story_items where world_id=${world} and state<>'retired'`;
      let order=Math.max(0,Number(latest?.position??0),...reviews.flatMap(r=>r.entries.filter(e=>e.decision==="accepted").map(e=>e.order)));
      const arcId=randomUUID();
      const arc=await createStoryItem(sql,world,{id:arcId,worldId:world,kind:"arc",title,summary:premise,state:"planned",arcId:null,storyOrder:order+1,threadIds,revision:0,metadata:{author:"librarian",boardId}});
      if(!arc)throw Error("Could not create arc");
      const sources:{id:string;revision:number}[]=[];
      async function plan(value:unknown){
        const row=record(value),thread=resolve(row.thread);
        if(thread.kind!=="thread")throw Error("Missing thread");
        const participants=rows(row.subjects).map(resolve);
        const body=line(row.body);
        const previous=sources.at(-1);
        const item=await createStoryItem(sql,world,{id:randomUUID(),worldId:world,kind:"beat",title:line(row.title,120),summary:body,state:"planned",
          storyOrder:++order,arcId,threadIds:[thread.objectId],revision:0,metadata:{author:"librarian",participants:participants.map(p=>p.objectId),follows:previous?[previous.id]:[]}});
        if(!item)throw Error("Could not create beat");
        if(previous)await sql`insert into story_links(world_id,from_item_id,to_item_id,kind) values(${world},${previous.id},${item.id},'follows')`;
        sources.push({id:item.id,revision:item.revision});
        return {body,subjects:participants.map(ref=>hands.catalogue.cite(ref))};
      }
      const scenes=[];
      for(const raw of rows(input.scenes,2,8)){
        const scene=record(raw),beats=[];
        for(const entry of rows(scene.beats,1,8))beats.push(await plan(entry));
        scenes.push({title:line(scene.title,120),purpose:line(scene.purpose),place:hands.catalogue.cite(resolve(scene.place)),beats});
      }
      const prepared=await preparationTool(hands,world,sources).run({title:session,intent:premise,scenes,reminders:rows(input.reminders)});
      if(prepared.effect?.kind!=="session")throw Error("Session creation failed");
      for(const entry of rows(input.future))await plan(entry);
      const createdCards:DeskCard[]=(await repo.openComposition(hands.compositionId))!.cards.filter(c=>created.has(c.objectId));
      const citations=[...refs.values()].map(ref=>"["+hands.catalogue.cite(ref)+"] "+ref.label).join(", ");
      return {told:"Saved "+title+" · "+sources.length+" planned beats. "+prepared.told+
          "\n\n"+premise+"\n\n"+scenes.map((scene,index)=>(index+1)+". "+scene.title+" — "+scene.purpose).join("\n")+
          "\n\nBoard references "+citations,
        effect:{...prepared.effect,boardId,arcId,createdCards}};
    }
  };
}
