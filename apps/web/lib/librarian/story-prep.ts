/** "Prepare the next session from the story": the same step as the canvas's own Prepare, for scenes named by title. */
import type {Sql,TransactionSql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import {prepareSceneIn} from "@/lib/story/prepare";
import {readStory} from "@/lib/story/store";
import type {Hands} from "./hands";
import type {LibrarianTool} from "./model";
import {preparedHash} from "./reverse";

const same=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();
class Refused extends Error {}

export function storyPrepTool(_hands:Hands,world:WorldId,sql:Sql):LibrarianTool{
  return {name:"prepare_from_story",writes:true,note:()=>"Preparing scenes for the next session",
    description:"Put scenes from the Story canvas into the next session, in order, with their place, people and beats, ready for Prepare. Name them by exact title. Usually the scenes that come straight after Now. Include every side of a branch, so the GM is ready whichever way it goes. If one can't be prepared, none are.",
    schema:{type:"object",additionalProperties:false,properties:{
      title:{type:"string",maxLength:120,description:"What to call the session, when the GM names it. Only for a session this starts"},
      brief:{type:"string",maxLength:400,description:"What the session is for, in a sentence or two, when it has no brief yet"},
      scenes:{type:"array",items:{type:"string",maxLength:180},minItems:1,maxItems:8,description:"Exact titles, in the order they should run"}
    },required:["scenes"]},
    async run(input){
      const tx=sql as unknown as TransactionSql;
      if(typeof tx.savepoint!=="function")throw Error("Preparing needs a transaction");
      const titles=Array.isArray(input.scenes)?input.scenes.filter((t):t is string=>typeof t==="string").slice(0,8):[];
      if(!titles.length)return {told:"Name the scenes to prepare."};
      const {doc}=await readStory(sql,world,"");
      const scenes=titles.map(t=>doc.story.scenes.filter(s=>same(s.title,t)&&!s.sheet).at(-1));
      const missing=titles.find((_,i)=>!scenes[i]);
      if(missing)return {told:`“${missing}” isn’t a scene on the canvas. Use an exact title.`};
      const listed=async()=>(await tx<{id:string}[]>`select p.id from session_scenes p join sessions s on s.id=p.session_id where s.world_id=${world} and p.lifecycle='active'`).map(r=>r.id);
      const context=async()=>(await tx<{id:string}[]>`select c.id from session_context c join sessions s on s.id=c.session_id where s.world_id=${world}`).map(r=>r.id);
      const had=new Set(await listed()),held=new Set(await context());
      let session="",started=false;
      try{
        await tx.savepoint(async sp=>{
          for(const scene of scenes){
            const result=await prepareSceneIn(sp,world,scene!.id,typeof input.title==="string"?input.title:undefined);
            if("problem" in result)throw new Refused(`“${scene!.title}”: ${result.problem} Nothing was prepared.`);
            session=result.sessionId;started||=result.started;
          }
        });
      }catch(error){if(error instanceof Refused)return {told:error.message};throw error;}
      const made=(await listed()).filter(id=>!had.has(id));
      // The GM's own words for the evening stay.
      const brief=typeof input.brief==="string"&&made.length?input.brief.replace(/\s+/g," ").trim().slice(0,400):"";
      const [filled]=brief?await tx`update sessions set intent=${brief},version=version+1 where id=${session} and coalesce(btrim(intent),'')='' returning id`:[];
      const [row]=await tx<{title:string}[]>`select title from sessions where id=${session}`;
      const names=scenes.map(s=>`“${s!.title}”`).join(", "),where=row?.title??"the next session";
      if(!made.length)return {told:`${names} ${scenes.length===1?"is":"are"} already in ${where}.`};
      return {told:`Put ${names} into ${where}. Open it in Prepare to run through it.`,
        effect:{kind:"story",storyId:scenes[0]!.id,revision:0,prepared:{id:session,title:where}},
        reversal:{kind:"prepared",session,started,scenes:made,...(filled?{brief}:{}),hash:await preparedHash(tx,made),brought:(await context()).filter(id=>!held.has(id))}};
    }};
}
