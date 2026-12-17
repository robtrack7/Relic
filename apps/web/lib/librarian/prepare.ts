import {randomUUID} from "node:crypto";
import {asBeatId,asChecklistItemId,asCompositionId,asContextEntryId,asSceneId,asSessionId,type ObjectRef,type WorldId} from "@/lib/world/model";
import type {WriteResult} from "@/lib/world/repository";
import type {Hands} from "./hands";
import type {LibrarianTool} from "./model";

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
const text={type:"string",maxLength:500,minLength:1};
const citation={type:"integer",minimum:1};
export function preparationTool(hands:Hands,worldId:WorldId,sources:readonly {id:string;revision:number}[]=[]):LibrarianTool{
  return {
    name:"prepare_session",writes:true,note:()=>"Preparing a session",
    description:"Create a new ready session with ordered scenes, runnable beats, GM reminders, places and characters. Cite existing objects by number. Include encounter participants in beat subjects. Does not start Stage or record.",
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
      if(workspace.sessions.some(s=>s.title.trim().toLowerCase()===title.toLowerCase()))return {reviewTitles:true,told:"A session already uses “"+title+"”. Change the session title in Recent work to prepare a separate session. No session saved."};
      const sessionId=asSessionId(randomUUID());
      const {session}=checked(await repo.createSession({worldId,sessionId,compositionId:asCompositionId(randomUUID()),title}));
      const edited=checked(await repo.editSession({sessionId,title,intent,observedVersion:session.version}));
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
        const scene=record(row),sceneId=asSceneId(randomUUID());
        const place=scene.place===undefined?null:resolve(scene.place);
        if(place&&place.kind!=="place")throw Error("Location required");
        checked(await repo.setScene({sessionId,sceneId,title:line(scene.title),purpose:line(scene.purpose),placeId:place?.objectId??null}));
        for(const entry of list(scene.beats,24,1)){
          const beat=record(entry);
          if(++count>100)throw Error("Split this preparation into smaller sessions");
          const refs=list(beat.subjects??[],24).map(n=>resolve(n).objectId);
          checked(await repo.setBeat({sessionId,sceneId,beatId:asBeatId(randomUUID()),body:line(beat.body,2000),refs,author:"librarian",storySource:sources[count-1]?.id,storyRevision:sources[count-1]?.revision}));
        }
      }
      for(const {objectId} of context.values())checked(await repo.setContextEntry({sessionId,entryId:asContextEntryId(randomUUID()),target:{kind:"object",objectId},relevance:null}));
      for(const body of list(input.reminders??[],24))checked(await repo.setChecklistItem({sessionId,itemId:asChecklistItemId(randomUUID()),body:line(body),done:false,inStage:true}));
      const ready=checked(await repo.moveSession({sessionId,move:"ready",observedVersion:edited.version}));
      return {told:"Saved "+title+" · "+scenes.length+" scenes · "+count+" beats. Ready for the GM to start.",effect:{kind:"session",sessionId,version:ready.version}};
    }
  };
}
