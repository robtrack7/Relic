import {randomUUID} from "node:crypto";
import type {Sql} from "postgres";
import {asCardId,asCompositionId,cardRef,type DeskCard,type WorldId,type ObjectRef} from "@/lib/world/model";
import {createStoryItem} from "@/lib/narrative/story-store";
import {readReviews} from "@/lib/narrative/review-store";
import {builderTool,characterFields,type SharedReceipt} from "./builder";
import {handTools,type Hands} from "./hands";
import {preparationTool} from "./prepare";
import type {LibrarianTool,SagaConflict} from "./model";
import {RELATIONSHIP_TYPES} from "@/lib/world/relationship-types";
import {drawTies,type Tie} from "./ties";

const text={type:"string",minLength:1,maxLength:500};
const name={...text,maxLength:120};
const list=(items:object,minItems=1,maxItems=12)=>({type:"array",items,minItems,maxItems});
const shape=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:"object",additionalProperties:false,properties,required});
const beat=shape({title:name,body:{...text,maxLength:1500},thread:name,subjects:list(name)});
const schema=shape({
  title:name,premise:text,
  cast:list(shape({name,kind:{enum:["character","place","faction","artifact"],type:"string",description:"character: anyone or anything with a will of its own, including a god, a spirit, a monster or a sleeping power. faction: a group of people. artifact: an object someone could hold, such as a sword, a letter or a charter. place: somewhere to go"},
    narrative:{...text,maxLength:4000,description:"80 to 200 words a GM would run from: who or what this is, what it wants now, what it hides, one exact detail found nowhere else."},reuse:{type:"integer",description:"Exact world citation to reuse. Never change this record."},
    sheet:shape(Object.fromEntries(Object.entries(characterFields).filter(([k])=>!["name","subject","narrative"].includes(k))),[])
  },["name","kind"]),2),
  threads:list(shape({name,question:text,alternatives:list({...text,maxLength:180},2,5)}),2,5),
  session:name,reminders:list(text),scenes:list(shape({title:name,purpose:text,place:{...name,description:"A place from the cast, by its exact name. Every scene's place is in the cast."},beats:list(beat,1,8)}),2,8),
  future:list(beat,1,12),
  ties:{...list(shape({from:name,kind:{type:"string",maxLength:60,description:"Read as a sentence: from, kind, to. Prefer one of: "+RELATIONSHIP_TYPES.map(type=>type.label).join(", ")+"."},to:name}),0,40),
    description:"How the cast stand to each other, by exact name. Everyone belongs somewhere and wants something of someone: leave nobody out, the oldest secret included."}
});

/** Text a little too long is cut where a sentence or a word ends. It is never a reason to lose a campaign. */
function line(value:unknown,max=500,what="Some text"){
  if(typeof value!=="string"||!value.trim())throw Error(what+" is empty");
  const said=value.trim();
  if(said.length<=max)return said;
  const cut=said.slice(0,max),end=Math.max(cut.lastIndexOf(". "),cut.lastIndexOf("? "),cut.lastIndexOf("! "));
  return end>max/2?cut.slice(0,end+1):cut.slice(0,Math.max(1,cut.lastIndexOf(" ",max-1))).trimEnd()+"…";
}
function rows(value:unknown,min=1,max=12,what="A list"):unknown[]{
  if(!Array.isArray(value)||value.length<min)throw Error(what+" needs at least "+min);
  return value.slice(0,max);
}
function record(value:unknown){
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Every entry needs its named parts");
  return value as Record<string,unknown>;
}
/** The whole words of a name, without its article. */
const spoken=(value:string)=>value.toLowerCase().replace(/^(the|a|an)\s+/,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
/** The one name meant, however it was shortened: "Veyran" for "Lord Veyran Reedknife". Two that fit are nobody. */
function meant<T>(value:unknown,known:ReadonlyMap<string,T>):T|undefined{
  if(typeof value!=="string"||!value.trim())return;
  const exact=known.get(value.trim().toLowerCase());
  if(exact)return exact;
  const said=spoken(value),same=[...known].filter(([name])=>spoken(name)===said);
  if(same.length===1)return same[0]![1];
  const near=[...known].filter(([name])=>` ${spoken(name)} `.includes(` ${said} `)||` ${said} `.includes(` ${spoken(name)} `));
  return said&&near.length===1?near[0]![1]:undefined;
}
const key=(value:unknown)=>line(value,120).toLowerCase();

// The entire linked draft is one reviewed operation. applyStep owns the serializable transaction.
export function sagaTool(hands:Hands,world:WorldId,sql:Sql,shared?:SharedReceipt[]):LibrarianTool{
  return {
    name:"build_saga",writes:true,schema,note:()=>"Preparing the campaign and opening session",
    description:"Build a playable campaign from a seed. Give each new person and location a narrative. Add character sheets with GM notes, resources and encounter mechanics. Supply reuse and omit sheet for existing cast. Join the cast with ties. Refer to cast, places and threads by exact names in beats and scenes. Create competing questions, distinct possible consequences, the first session and future beats. Never start play.",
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
      if(collisions.length)return {reviewTitles:true,told:collisions.join(" ")+" Review the draft in Review. No campaign saved."};
      const threads=rows(input.threads,1,5,"The threads list").map(record);
      const once=new Set(threads.map(t=>key(t.name)));
      const cast=rows(input.cast,1,30,"The cast").map(record).filter(member=>{const name=key(member.name);return !once.has(name)&&once.add(name);});
      // A scene set somewhere the cast leaves out still happens there, so the place is made, within the first place named.
      const places=()=>new Map(cast.filter(member=>member.kind==="place").map(member=>[key(member.name),member]));
      const scenery=rows(input.scenes,1,8,"The scenes list").map(record);
      for(const scene of scenery)if(typeof scene.place==="string"&&scene.place.trim()&&!meant(scene.place,places())&&!once.has(key(scene.place))){
        once.add(key(scene.place));
        cast.push({name:line(scene.place,120),kind:"place",narrative:"Where “"+line(scene.title,120)+"” happens. "+line(scene.purpose),within:true});
      }
      const names=new Set<string>();
      const refs=new Map<string,ObjectRef>();
      const created=new Set<string>();
      for(const member of [...cast,...threads]){
        const label=line(member.name,120);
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
          return {conflict,told:ask+" Resolve this in Review. No campaign saved."};
        }
      }
      const capture=handTools(hands).find(t=>t.name==="capture")!;
      for(const member of [...cast,...threads]){
        const name=line(member.name,120);
        if(refs.has(key(name)))continue;
        const kind=threads.includes(member)?"thread":line(member.kind);
        if(!["character","place","artifact","faction","thread"].includes(kind))throw Error(name+" needs a kind: character, place, faction or artifact");
        const narrative=kind==="thread"?line(member.question,500,name+"’s question"):line(member.narrative,4000,name+"’s narrative");
        const sheet=member.sheet?record(member.sheet):{};
        if(sheet.subject!==undefined||sheet.name!==undefined||sheet.narrative!==undefined)throw Error("Invalid nested target");
        const result=kind==="character"?await builderTool(hands,world,sql,shared).run({...sheet,name,narrative})
          :await capture.run({kind,name,text:narrative});
        const card=result.effect?.kind==="cards"?result.effect.cards[0]:undefined;
        if(!card||card.representation?.kind!==kind)throw Error("Could not create cast");
        refs.set(key(name),cardRef(card));created.add(card.objectId);
        if(kind==="thread"){
          const branches=rows(member.alternatives,1,5,name+"’s alternatives").map(t=>({id:randomUUID(),title:line(t,180),from:"now",carried:false}));
          await sql`insert into thread_plans(thread_id,revision,plan) values(${card.objectId},1,${sql.json({question:narrative,threshold:3,override:"auto",evidence:[],branches})})`;
        }
      }
      const questions=new Map([...refs].filter(([,ref])=>ref.kind==="thread")),others=new Map([...refs].filter(([,ref])=>ref.kind!=="thread"));
      const setting=(scene:Record<string,unknown>)=>meant(scene.place,new Map([...others].filter(([,ref])=>ref.kind==="place")));
      const boardId=asCompositionId(randomUUID());
      await repo.createBoard({worldId:world,compositionId:boardId,name:title});
      const columns=new Map<string,number>();
      const placed=await repo.referenceObjects({compositionId:boardId,placements:[...refs.values()].map(ref=>{
        const group=ref.kind==="character"?"people":ref.kind==="thread"?"questions":"setting";
        const row=columns.get(group)??0;columns.set(group,row+1);
        return {objectId:ref.objectId,cardId:asCardId(randomUUID()),layout:{x:["people","setting","questions"].indexOf(group)*360,y:row*300,width:300,height:230}};
      })});
      if(placed.state!=="ok"||placed.data.length!==refs.size)throw Error("Board placement failed");
      const made=cast.filter(member=>member.within),whole=cast.find(member=>member.kind==="place"&&!member.within);
      const wanted=[...made,...(Array.isArray(input.ties)?input.ties.slice(0,40):[])].flatMap((row):Tie[]=>{
        const tie=!row||typeof row!=="object"?{}:"within" in row?{from:row.name,kind:"location",to:whole?.name}:row as Record<string,unknown>,from=meant(tie.from,others),to=meant(tie.to,others),kind=typeof tie.kind==="string"?tie.kind.trim().slice(0,60):"";
        return from&&to&&kind&&from.objectId!==to.objectId&&(created.has(from.objectId)||created.has(to.objectId))?[{from,to,kind}]:[];
      });
      const {ties:drawn}=await drawTies(hands,world,wanted);
      const threadIds=threads.map(t=>refs.get(key(t.name))!.objectId);
      const reviews=await readReviews(sql,world);
      const [latest]=await sql`select max(story_order) as position from story_items where world_id=${world} and state<>'retired'`;
      let order=Math.max(0,Number(latest?.position??0),...reviews.flatMap(r=>r.entries.filter(e=>e.decision==="accepted").map(e=>e.order)));
      const arcId=randomUUID();
      const arc=await createStoryItem(sql,world,{id:arcId,worldId:world,kind:"arc",title,summary:premise,state:"planned",arcId:null,storyOrder:order+1,threadIds,revision:0,metadata:{author:"librarian",boardId}});
      if(!arc)throw Error("Could not create arc");
      const sources:{id:string;revision:number}[]=[];
      let along=[...questions.values()][0]!;
      async function plan(value:unknown,where?:ObjectRef){
        // A beat that names no thread, or one nobody listed, carries on the one before it.
        const row=record(value),thread=along=meant(row.thread,questions)??along;
        const named=(Array.isArray(row.subjects)?row.subjects.slice(0,12):[]).flatMap(subject=>meant(subject,others)??[]);
        const participants=[...new Map((named.length||!where?named:[where]).map(ref=>[ref.objectId,ref])).values()];
        const body=line(row.body,1500);
        const previous=sources.at(-1);
        const item=await createStoryItem(sql,world,{id:randomUUID(),worldId:world,kind:"beat",title:line(row.title,120),summary:body,state:"planned",
          storyOrder:++order,arcId,threadIds:[thread.objectId],revision:0,metadata:{author:"librarian",participants:participants.map(p=>p.objectId),follows:previous?[previous.id]:[]}});
        if(!item)throw Error("Could not create beat");
        if(previous)await sql`insert into story_links(world_id,from_item_id,to_item_id,kind) values(${world},${previous.id},${item.id},'follows')`;
        sources.push({id:item.id,revision:item.revision});
        return {body,subjects:participants.map(ref=>hands.catalogue.cite(ref))};
      }
      const scenes=[];
      for(const scene of scenery){
        const beats=[],place=setting(scene);
        for(const entry of rows(scene.beats,1,8,"Each scene"))beats.push(await plan(entry,place));
        scenes.push({title:line(scene.title,120),purpose:line(scene.purpose),...(place?{place:hands.catalogue.cite(place)}:{}),beats});
      }
      const prepared=await preparationTool(hands,world,sources).run({title:session,intent:premise,scenes,reminders:(Array.isArray(input.reminders)?input.reminders:[]).slice(0,12).flatMap(r=>typeof r==="string"&&r.trim()?[line(r)]:[])});
      if(prepared.effect?.kind!=="session")throw Error("Session creation failed");
      for(const entry of (Array.isArray(input.future)?input.future.slice(0,12):[]))await plan(entry);
      // Laid out by who is joined to whom, once everyone is here.
      const cards=handTools(hands);
      if(created.size>2)await cards.find(t=>t.name==="arrange")!.run({by:"ties",subjects:[...refs.values()].filter(ref=>created.has(ref.objectId)).map(ref=>hands.catalogue.cite(ref))});
      const createdCards:DeskCard[]=(await repo.openComposition(hands.compositionId))!.cards.filter(c=>created.has(c.objectId));
      // Arranging moved the cards on after their ties were drawn, and undo follows them from here.
      const ties={...drawn,cards:drawn.cards.map(mark=>({...mark,version:createdCards.find(c=>c.cardId===mark.id)?.cardVersion??mark.version}))};
      const citations=[...refs.values()].map(ref=>"["+hands.catalogue.cite(ref)+"] "+ref.label).join(", ");
      const run=scenes.map((scene,index)=>(index+1)+". "+scene.title+": "+scene.purpose).join("\n");
      return {told:"Saved "+title+" · "+sources.length+" planned beats. "+prepared.told+
          "\n\n"+premise+"\n\n"+run+"\n\nBoard references "+citations,
        say:"Saved "+title+" in pencil: "+cast.length+" people, places and things, "+questions.size+" open "+(questions.size===1?"question":"questions")+" and "+session+", ready to run.\n\n"+premise+"\n\n"+session+":\n"+run+
          "\n\nAsk for any of these to be built out in full: "+cast.map(member=>{const ref=refs.get(key(member.name))!;return ref.label+" ["+hands.catalogue.cite(ref)+"]";}).join(", ")+".",
        effect:{...prepared.effect,boardId,arcId,createdCards},ties};
    }
  };
}
