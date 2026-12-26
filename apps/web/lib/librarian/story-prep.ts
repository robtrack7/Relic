/** "Prepare the next session from the story": the same step as the canvas's own Prepare, for scenes named by title. */
import type {Sql,TransactionSql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import {prepareSceneIn} from "@/lib/story/prepare";
import {aheadIn,canPrepare,sameTitle} from "@/lib/story/start";
import {readStory} from "@/lib/story/store";
import type {Hands} from "./hands";
import type {LibrarianTool} from "./model";
import {preparedHash} from "./reverse";

/** The session a tool works on: the one Relic names, the one being prepared, or the next that nobody has played. */
const inHand=(hands:Hands,input:Record<string,unknown>)=>input.session??(hands.prep&&["planned","ready"].includes(hands.prep.session.state)?hands.prep.session.id:undefined);
const upcoming=async(tx:TransactionSql,world:WorldId,named:unknown)=>(await tx<{id:string;title:string;number:number}[]>`select id,title,number from sessions where world_id=${world} and state in ('planned','ready') and (${typeof named==="string"?named:null}::uuid is null or id=${typeof named==="string"?named:null}::uuid) order by number limit 1`)[0];
const running=async(tx:TransactionSql,session:string)=>(await tx<{id:string;title:string}[]>`select id,title from session_scenes where session_id=${session} and lifecycle='active' order by position,seq`);
const inContext=async(tx:TransactionSql,world:WorldId)=>(await tx<{id:string}[]>`select c.id from session_context c join sessions s on s.id=c.session_id where s.world_id=${world}`).map(r=>r.id);

/** "Start at the lost ferry instead": what the canvas and Prepare do in one click, for a scene named by title. */
export function startAtTool(hands:Hands,world:WorldId,sql:Sql):LibrarianTool{
  return {name:"start_next_session_at",writes:true,note:()=>"Setting where the session starts",
    description:"Set the scene the next session starts at, by exact title: a scene still ahead on the Story canvas, or one already in the session. Use it when the GM says where they are, that the last session was read wrong, or that they want to start or play from somewhere else. It becomes the session's first scene, and is brought in with its place, people and beats when it isn't there yet. The other scenes stay, after it. Play does not begin.",
    schema:{type:"object",additionalProperties:false,properties:{scene:{type:"string",maxLength:180,description:"Its exact title"}},required:["scene"]},
    async run(input){
      const tx=sql as unknown as TransactionSql,said=String(input.scene??"").trim();
      if(typeof tx.savepoint!=="function")throw Error("Preparing needs a transaction");
      const {doc,entities}=await readStory(sql,world,""),was=await upcoming(tx,world,inHand(hands,input)),before=was?await running(tx,was.id):[],held=await inContext(tx,world),ahead=aheadIn(doc,entities);
      const typed=before.find(s=>sameTitle(s.title,said)),named=doc.story.scenes.filter(s=>canPrepare(doc,s)&&sameTitle(s.title,said)).sort((a,b)=>Number(ahead.next.includes(b.id))-Number(ahead.next.includes(a.id)))[0];
      if(!typed&&!named){
        const played=doc.story.scenes.find(s=>s.state==="happened"&&sameTitle(s.title,said)),next=ahead.scenes.filter(o=>ahead.next.includes(o.id)).map(o=>`“${o.title}”`).join(", ");
        return {told:`${played?`“${played.title}” has been played already, so a session can't start at it.`:`“${said}” isn’t a scene still ahead in the story. Use an exact title.`}${next?` Next in the story: ${next}.`:""} Nothing was changed.`};
      }
      const title=typed?.title??named!.title;
      if(was&&typed&&before[0]!.id===typed.id)return {told:`${was.title} starts at “${title}” already.`};
      let session=was?.id??"",started=false;
      if(typed)await tx`update session_scenes p set position=o.n,version=p.version+1 from unnest(${[typed.id,...before.filter(s=>s.id!==typed.id).map(s=>s.id)]}::uuid[]) with ordinality o(id,n) where p.id=o.id and p.position<>o.n`;
      else{
        const done=await prepareSceneIn(tx,world,named!.id,undefined,{first:true,...(was?{session:was.id}:{})});
        if("problem" in done)return {told:`${done.problem} Nothing was changed.`};
        session=done.sessionId;started=done.started;
      }
      const [row]=await tx<{title:string;number:number}[]>`select title,number from sessions where id=${session}`,had=new Set(before.map(s=>s.id)),made=(await running(tx,session)).map(s=>s.id).filter(id=>!had.has(id));
      return {told:`Session ${row!.number} starts at “${title}”.`,effect:{kind:"story",storyId:named?.id??typed!.id,revision:0,prepared:{id:session,title:row!.title}},
        reversal:{kind:"prepared",session,started,scenes:made,order:before.map(s=>s.id),hash:await preparedHash(tx,made),brought:(await inContext(tx,world)).filter(id=>!held.includes(id))}};
    }};
}
class Refused extends Error {}

export function storyPrepTool(hands:Hands,world:WorldId,sql:Sql):LibrarianTool{
  return {name:"prepare_from_story",writes:true,note:()=>"Preparing scenes for the next session",
    description:"Put scenes from the Story canvas into the next session, in order, with their place, people and beats, ready for Prepare. Name them by exact title. Usually the scenes that come next in the story. Include every side of a branch, so the GM is ready whichever way it goes. If one can't be prepared, none are.",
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
      const scenes=titles.map(t=>doc.story.scenes.filter(s=>sameTitle(s.title,t)&&!s.sheet).at(-1));
      const missing=titles.find((_,i)=>!scenes[i]);
      if(missing)return {told:`“${missing}” isn’t a scene on the canvas. Use an exact title.`};
      const listed=async()=>(await tx<{id:string}[]>`select p.id from session_scenes p join sessions s on s.id=p.session_id where s.world_id=${world} and p.lifecycle='active'`).map(r=>r.id);
      const had=new Set(await listed()),held=new Set(await inContext(tx,world)),to=await upcoming(tx,world,inHand(hands,input)),order=to?(await running(tx,to.id)).map(s=>s.id):[];
      let session="",started=false;
      try{
        await tx.savepoint(async sp=>{
          for(const scene of scenes){
            const result=await prepareSceneIn(sp,world,scene!.id,typeof input.title==="string"?input.title:undefined,to?{session:to.id}:{});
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
        reversal:{kind:"prepared",session,started,scenes:made,...(filled?{brief}:{}),hash:await preparedHash(tx,made),...(order.length?{order}:{}),brought:(await inContext(tx,world)).filter(id=>!held.has(id))}};
    }};
}
