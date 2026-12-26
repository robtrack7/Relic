/**
 * Relic's own step: puts what the Librarian wrote into the session and onto its run
 * sheet, all at once. The GM's own words stay. Only scenes made wholly by the
 * Librarian, which the table never reached, may be set aside for a better one, and
 * one Undo puts everything back.
 */
import {randomUUID} from "node:crypto";
import type {Sql,TransactionSql} from "postgres";
import type {Hands} from "@/lib/librarian/hands";
import type {LibrarianTool} from "@/lib/librarian/model";
import {preparedHash,type Gone} from "@/lib/librarian/reverse";
import {asBeatId,asCompositionId,asContextEntryId,asSceneId,asSessionId,asWorldObjectId,type Prep,type SceneId,type WorldId} from "@/lib/world/model";
import type {WriteResult} from "@/lib/world/repository";
import {removeScenes} from "@/lib/story/actions";
import {diff} from "@/lib/story/canvas";
import type {StoryDoc} from "@/lib/story/model";
import {keepInStory,Problem} from "@/lib/story/prepare";
import {canPrepare,sameTitle,sourcesOf} from "@/lib/story/start";
import {readStory,saveStoryIn,StoryRefused,type OpenStory} from "@/lib/story/store";
import {readSheetValue,type Sheet} from "./sheet";

export type FillScene=Readonly<{/** The scene it adds to, or stands in for. */id?:string;how:"keep"|"add"|"replace"|"new";title:string;purpose?:string;place?:string;beats:readonly Readonly<{body:string;refs:readonly string[]}>[]}>;
export type Fill=Readonly<{/** Left out to begin a new session. */session?:string;title:string;aim:string;sheet?:Sheet;/** In running order. */scenes:readonly FillScene[];context:readonly string[]}>;

/** Whether a scene may give way to another: nothing in it is the GM's own, here or in the story, and nobody has played it. `own` are the Librarian's scenes in the story that the GM has left as they were. */
export const mayGo=(prep:Pick<Prep,"beats">,scene:string,own?:ReadonlySet<string>)=>{const mine=prep.beats.filter(b=>b.sceneId===scene);return mine.length>0&&mine.every(b=>b.author==="librarian"&&!b.reachedAt&&(!b.storySource||!!own?.has(b.storySource.split("/").at(-1)!)));};
export const ownScenes=(doc:StoryDoc):ReadonlySet<string>=>new Set(doc.story.scenes.filter(s=>s.maker==="librarian"&&s.state==="planned").map(s=>s.id));

const sure=<T,>(result:WriteResult<T>):T=>{if(result.state!=="ok")throw Error(result.state==="refused"?result.reason:"Could not prepare the session");return result.data;};
/** What the Librarian wrote for the evening joins the story in pencil, where the GM can see where it goes. What it wrote before and has now replaced leaves it. */
async function tellStory(tx:TransactionSql,world:WorldId,session:string,made:readonly string[],leaving:readonly string[],{doc,revisions,canvasRevision}:OpenStory):Promise<{told:string[];gone:Gone[]}>{
  const told:string[]=[],gone:Gone[]=[];
  if(leaving.length){
    const patch=diff(doc,removeScenes(doc,new Set(leaving)),revisions,canvasRevision);
    // A scene that something else depends on stays where it is.
    const saved=patch&&await tx.savepoint(sp=>saveStoryIn(sp,world,patch,"librarian")).catch(error=>{if(error instanceof StoryRefused)return null;throw error;});
    if(saved&&"saved" in saved)for(const id of leaving){const scene=doc.story.scenes.find(s=>s.id===id),at=doc.layout.at[id];if(scene&&at)gone.push({scene,at,links:doc.story.links.filter(l=>l.from===id||l.to===id)});}
  }
  for(const id of made){
    const [row]=await tx<{title:string}[]>`select title from session_scenes where id=${id}`;
    // Two scenes of one name are the GM's to tell apart. Prepare offers that.
    if(!row||doc.story.scenes.some(s=>!leaving.includes(s.id)&&canPrepare(doc,s)&&sameTitle(s.title,row.title)))continue;
    try{told.push(await tx.savepoint(sp=>keepInStory(sp,world,session,id,"librarian")) as string);}
    catch(error){if(!(error instanceof Problem||error instanceof StoryRefused))throw error;}
  }
  return {told,gone};
}
export function fillTool(hands:Hands,world:WorldId,sql:Sql):LibrarianTool{
  return {name:"fill_session",writes:true,note:()=>"Putting it into the session",description:"Relic puts the prepared scenes into the session.",schema:{type:"object",properties:{}},
    async run(input){
      const fill=input as unknown as Fill,repo=hands.repository,tx=sql as unknown as TransactionSql;
      const [known]=fill.session?await tx<{composition_id:string}[]>`select composition_id from sessions where id=${fill.session} and world_id=${world} for update`:[];
      const started=!known,prep=known?await repo.openPrep(asCompositionId(known.composition_id)):sure(await repo.createSession({worldId:world,sessionId:asSessionId(randomUUID()),compositionId:asCompositionId(randomUUID()),title:fill.title}));
      if(!prep||prep.session.state!=="planned"&&prep.session.state!=="ready")return {told:"That session has already started. Nothing was changed."};
      const session=prep.session,sessionId=session.id,made:string[]=[],added:string[]=[],brought:string[]=[],filled:{id:string;place?:string;purpose?:string}[]=[],aside:string[]=[],cleared:string[]=[];
      const open=await readStory(tx as unknown as Sql,world,""),own=ownScenes(open.doc),from=sourcesOf(prep),leaving:string[]=[];
      const place=(id?:string)=>id?asWorldObjectId(id):null,order:SceneId[]=[];
      for(const row of fill.scenes){
        const was=prep.scenes.find(s=>s.id===row.id);
        if(was&&row.how==="keep"){order.push(was.id);continue;}
        let scene:SceneId;
        if(was&&!(row.how==="replace"&&mayGo(prep,was.id,own))){
          scene=was.id;
          const change={id:was.id as string,...(!was.place&&row.place?{place:row.place}:{}),...(!was.purpose?.trim()&&row.purpose?{purpose:row.purpose}:{})};
          if(change.place||change.purpose){sure(await repo.setScene({sessionId,sceneId:scene,title:was.title,purpose:change.purpose??was.purpose,placeId:was.place?.objectId??place(change.place)}));filled.push(change);}
        }else{
          if(was){
            const beats=prep.beats.filter(b=>b.sceneId===was.id).map(b=>b.id as string);
            sure(await repo.removeScene({sceneId:was.id}));aside.push(was.id);cleared.push(...beats);if(from.has(was.id))leaving.push(from.get(was.id)!);
          }
          scene=asSceneId(randomUUID());made.push(scene);
          sure(await repo.setScene({sessionId,sceneId:scene,title:row.title,purpose:row.purpose??null,placeId:place(row.place)}));
        }
        order.push(scene);
        for(const beat of row.beats){
          const beatId=asBeatId(randomUUID());
          if(scene===was?.id)added.push(beatId);
          sure(await repo.setBeat({sessionId,sceneId:scene,beatId,body:beat.body,refs:beat.refs.map(asWorldObjectId),author:"librarian"}));
        }
      }
      // A scene nobody mentioned stays, after the rest.
      const left=prep.scenes.filter(s=>!order.includes(s.id)&&!aside.includes(s.id)).map(s=>s.id);
      if(order.length)sure(await repo.reorderScenes({sessionId,sceneIds:[...order,...left]}));
      const {told,gone}=await tellStory(tx,world,sessionId,order.filter(id=>made.includes(id)),leaving,open);
      const held=new Set(prep.context.flatMap(c=>c.target.kind==="object"?[c.target.object.objectId as string]:[]));
      for(const id of new Set([...fill.context,...fill.scenes.flatMap(s=>[...(s.place?[s.place]:[]),...s.beats.flatMap(b=>b.refs)])])){
        if(held.has(id))continue;
        const entryId=asContextEntryId(randomUUID());brought.push(entryId);
        sure(await repo.setContextEntry({sessionId,entryId,target:{kind:"object",objectId:asWorldObjectId(id)},relevance:null}));
      }
      const brief=!session.intent?.trim()&&fill.aim?fill.aim:"";
      if(brief)await tx`update sessions set intent=${brief},version=version+1 where id=${sessionId}`;
      let sheet:{before:Sheet|null;after:Sheet}|undefined;
      if(fill.sheet){
        const [now]=await tx<{sheet:unknown}[]>`select run_sheet as sheet from sessions where id=${sessionId}`;
        sheet={before:readSheetValue(now?.sheet),after:fill.sheet};
        await tx`update sessions set run_sheet=${tx.json(fill.sheet as never)} where id=${sessionId}`;
      }
      const [row]=await tx<{version:number}[]>`select version from sessions where id=${sessionId}`,beats=fill.scenes.reduce((n,s)=>n+s.beats.length,0);
      return {told:`Filled ${session.title}: ${order.length} ${order.length===1?"scene":"scenes"}, ${beats} new ${beats===1?"beat":"beats"}.`,effect:{kind:"session",sessionId,title:session.title,version:row!.version},
        reversal:{kind:"prepared",session:sessionId,started,scenes:made,beats:added,brought,...(brief?{brief}:{}),filled,aside,cleared,...(prep.scenes.length?{order:prep.scenes.map(s=>s.id as string)}:{}),...(told.length?{told}:{}),...(gone.length?{gone}:{}),...(sheet?{sheet}:{}),hash:await preparedHash(tx,made,added)}};
    }};
}
