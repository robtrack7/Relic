import {randomUUID} from "node:crypto";
import type {Sql,TransactionSql} from "postgres";
import {asBeatId,asChecklistItemId,asCompositionId,asContextEntryId,asSceneId,asSessionId,type ObjectRef,type SceneId,type WorldId} from "@/lib/world/model";
import type {WriteResult} from "@/lib/world/repository";
import type {Hands} from "./hands";
import type {LibrarianTool} from "./model";
import {preparedHash} from "./reverse";

function checked<T>(result:WriteResult<T>){
  if(result.state!=="ok")throw Error("Preparation changed");
  return result.data;
}
function line(value:unknown,limit=500){
  if(typeof value!=="string"||!value.trim()||value.length>limit)throw Error("Invalid session text");
  return value.trim();
}
function list(value:unknown,max:number,min=0){
  if(!Array.isArray(value)||value.length>max||value.length<min)throw Error("Invalid list");
  return value as unknown[];
}
function record(value:unknown){
  if(!value||typeof value!=="object"||Array.isArray(value)) throw Error("Invalid scene");
  return value as Record<string,unknown>;
}
const same=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();
const text={type:"string",maxLength:500,minLength:1};
const citation={type:"integer",minimum:1};
export function preparationTool(hands:Hands,worldId:WorldId,sources:readonly {id:string;revision:number}[]=[],sql?:Sql):LibrarianTool{
  return {
    name:"prepare_session",writes:true,note:()=>"Preparing a session",
    description:"Prepare a session with ordered scenes, runnable beats, GM reminders, places and characters. A new title makes a new ready session. The title of a session that is only planned fills that one: a scene it already has, by the same title, gains the beats, and the rest are added in order around it. Cite existing objects by number. Include encounter participants in beat subjects. Does not start Stage or record.",
    schema:{type:"object",additionalProperties:false,required:["title","intent","scenes"],properties:{
      title:{...text,maxLength:120},intent:text,reminders:{type:"array",maxItems:24,items:text},
      scenes:{type:"array",minItems:1,maxItems:24,items:{type:"object",additionalProperties:false,required:["title","purpose","beats"],properties:{
        title:text,purpose:text,place:citation,beats:{type:"array",minItems:1,maxItems:24,items:{type:"object",additionalProperties:false,required:["body"],properties:{
          body:{...text,maxLength:2000},subjects:{type:"array",maxItems:24,items:citation}
        }}}
      }}}
    }},
    async run(input){
      const repo=hands.repository;
      const title=line(input.title,120),intent=line(input.intent);
      const workspace=await repo.openWorld(worldId);
      const known=workspace.sessions.find(s=>same(s.title,title));
      const open=known?.state==="planned"?await repo.openPrep(known.compositionId):null;
      if(known&&!open)return {reviewTitles:true,told:"A session already uses “"+title+"”. Change the session title in Review to prepare a separate session. No session saved."};
      const sessionId=open?.session.id??asSessionId(randomUUID());
      const session=open?.session??checked(await repo.createSession({worldId,sessionId,compositionId:asCompositionId(randomUUID()),title})).session;
      // The GM's own words for the evening stay.
      const brief=!session.intent?.trim();
      const edited=brief?checked(await repo.editSession({sessionId,title:session.title,intent,observedVersion:session.version})):session;
      const made:SceneId[]=[],added:string[]=[],brought:string[]=[],noted:string[]=[],order=[...open?.scenes??[]].map(s=>s.id);
      let waiting:SceneId[]=[];
      const context=new Map<string,ObjectRef>();
      const resolve=(n:unknown)=>{
        const ref=hands.catalogue.resolve(n);
        if(!ref)throw Error("Missing subject");
        context.set(ref.objectId,ref);
        return ref;
      };
      let count=0;
      const scenes=list(input.scenes,24,1);
      for(const row of scenes){
        const scene=record(row),named=line(scene.title),there=open?.scenes.find(s=>same(s.title,named)),sceneId=there?.id??asSceneId(randomUUID());
        const place=scene.place===undefined?null:resolve(scene.place);
        if(place&&place.kind!=="place")throw Error("Location required");
        const purpose=line(scene.purpose);
        if(there){order.splice(order.indexOf(sceneId),0,...waiting);waiting=[];}
        else{
          checked(await repo.setScene({sessionId,sceneId,title:named,purpose,placeId:place?.objectId??null}));
          made.push(sceneId);waiting.push(sceneId);
        }
        for(const entry of list(scene.beats,24,1)){
          const beat=record(entry);
          if(++count>100)throw Error("Split this preparation into smaller sessions");
          const refs=list(beat.subjects??[],24).map(n=>resolve(n).objectId);
          const beatId=asBeatId(randomUUID());
          if(there)added.push(beatId);
          checked(await repo.setBeat({sessionId,sceneId,beatId,body:line(beat.body,2000),refs,author:"librarian",storySource:sources[count-1]?.id,storyRevision:sources[count-1]?.revision}));
        }
      }
      if(open&&made.length)checked(await repo.reorderScenes({sessionId,sceneIds:[...order,...waiting]}));
      const held=new Set((open?.context??[]).flatMap(c=>c.target.kind==="object"?[c.target.object.objectId as string]:[]));
      for(const {objectId} of context.values()){
        if(held.has(objectId))continue;
        const entryId=asContextEntryId(randomUUID());brought.push(entryId);
        checked(await repo.setContextEntry({sessionId,entryId,target:{kind:"object",objectId},relevance:null}));
      }
      for(const body of list(input.reminders??[],24)){
        const itemId=asChecklistItemId(randomUUID());noted.push(itemId);
        checked(await repo.setChecklistItem({sessionId,itemId,body:line(body),done:false,inStage:true}));
      }
      if(open){
        if(!sql)throw Error("Preparing needs a transaction");
        return {told:"Filled "+session.title+" · "+scenes.length+(scenes.length===1?" scene · ":" scenes · ")+count+(count===1?" beat":" beats")+"."+(hands.prep?.session.id===sessionId?"":" Open it in Prepare to run through it."),
          effect:{kind:"session",sessionId,title:session.title,version:edited.version},
          reversal:{kind:"prepared",session:sessionId,started:false,scenes:made,beats:added,brought,noted,...brief?{brief:intent}:{},hash:await preparedHash(sql as unknown as TransactionSql,made,added)}};
      }
      const ready=checked(await repo.moveSession({sessionId,move:"ready",observedVersion:edited.version}));
      return {told:"Saved "+title+" · "+scenes.length+" scenes · "+count+" beats. Ready for the GM to start.",effect:{kind:"session",sessionId,title,version:ready.version}};
    }
  };
}
