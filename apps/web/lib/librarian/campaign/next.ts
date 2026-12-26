/**
 * The next session of a campaign being played. It is written from what really
 * happened, not from what was planned: the chapter as it stands now, a few new
 * scenes, and only the people and places those need.
 */
import type {Sql,TransactionSql} from "postgres";
import {readReviews} from "@/lib/narrative/review-store";
import {looksAhead,sayParty,whereWeAre} from "@/lib/prep/where";
import type {Link,StoryDoc} from "@/lib/story/model";
import {CARD_WIDTH,linkId} from "@/lib/story/model";
import {GAP_X,nameThread,removeScenes} from "@/lib/story/actions";
import {plannedSessions} from "@/lib/story/arcs";
import {arrange} from "@/lib/story/arrange";
import {readStory} from "@/lib/story/store";
import {richPlainText,type EntityDocument} from "@/lib/world/entity-document";
import type {WorldId} from "@/lib/world/model";
import type {Catalogue} from "../context";
import type {LibrarianEvent,LibrarianTool} from "../model";
import {cards,layCards,layTies,sceneCards,threadFor,toolOf} from "./lay";
import {amendPlan,EMPTY,meant,readPlan,renamed,sceneGaps,short,spots,tidy,words,type Chapter,type Clue,type Plan,type PlanScene,type Size} from "./plan";
import {chapterShape,list,personShape,placeShape,sceneShape,shape,STYLE,text} from "./steps";
import {campaignOf,changeCampaign,savePlanIn,wholePlan,type Campaign,type Made} from "./store";

export type NextPart=Readonly<{chapter?:Omit<Chapter,"state">;keep:readonly string[];clues:readonly Readonly<{secret:string;clue:Clue}>[]}&Pick<Plan,"places"|"people"|"scenes">>;
export const NOTHING_NEXT:NextPart={keep:[],clues:[],places:[],people:[],scenes:[]};
/** What was played, and what was only planned. */
export type Played=Readonly<{told:string;/** Scenes of the last chapter that never happened. */unplayed:readonly PlanScene[];/** Titles already on the canvas. */titles:readonly string[];waiting:string;/** The last session played. */last:number;/** Chapters ahead that the players went through already, planned or not. */passed:readonly string[]}>;

/** Chapters a session could still play. */
export const playable=(plan:Plan)=>plan.chapters.filter(c=>c.state!=="done");

/** A chapter ahead whose scene on the canvas has happened is behind the players now. */
export const behind=(plan:Plan,passed:readonly string[]):Plan=>({...plan,chapters:plan.chapters.map(c=>c.state==="ahead"&&passed.includes(c.title)?{...c,state:"done"}:c)});

const NEW_SCENES=[3,5] as const;
export const nextSteps=(size:Size,chapters:boolean)=>`Part of ${size==="evening"?"this story":"this campaign"} has been played. Write the next session for the game master alone, from what really happened. Call next_session once with all of it. Use every name exactly as it is written below.

- What has happened is fact. Where it disagrees with the plan, the plan is wrong. The players may have skipped, broken or befriended anything. Follow them, and never lead them back to something they passed by.
- chapter: ${chapters?"the one this session plays, by its exact title. Stay with the one being played while its question is still open. Once it is answered, take the one the players' choices lead to.":"a new one, grown from what the players did and left behind, and from what the powers still want."} Give its question, what is different afterwards and at least two ways through, as they stand now.
- scenes: ${NEW_SCENES[0]} to ${NEW_SCENES[1]} new ones, in the order they could be played. The first begins where the last session ended, with something that cannot wait and comes from what the players did. If they said what they mean to do next, start there. In at least one, a power's latest or next move can be seen. One scene holds one place, one open question and one change. The last leaves the players knowing what they could do next.
- after: the titles of the earlier new scenes a scene can follow. Give the players a real choice at least once: two scenes that come after the same one, each with only saying the choice that leads there.
- beats: two to four things that can happen in a scene, each a moment the GM can use or skip. A fight is one beat among others, and there is always another way.
- keep: one entry for each planned scene that was never played, or none if there are none. First say in now where each person in it is after what happened, and whether they still want what the scene has them wanting. fits is yes only when all of them could be there and the scene could be played word for word. Most are no.
- places and people: only what these scenes need and the world does not have. Bring back those the players have met first. Usually none to two of each.
- clues: one to four new ones where these scenes happen or with someone in them, for secrets the players have not worked out. A clue is something they notice by being there. At least one must be within reach in this session.
Never decide what the players do. Leave every outcome open.`+STYLE;
export const nextSchema=(chapters:readonly string[])=>shape({
  chapter:chapterShape(chapters.length?{type:"string",enum:chapters}:text("Two to six words",80)),
  keep:list(shape({title:text("The exact title of a planned scene that was never played",80),now:text("Where each person in it is now, and what they want now",300),fits:{type:"string",enum:["yes","no"]}}),[0,8]),
  places:list(placeShape,[0,3]),people:list(personShape,[0,3]),
  clues:list(shape({secret:text("The exact name of the secret",80),clue:text("What is found, and what it points to",300),at:text("The exact name of the place, person or power where it is found",120)}),[0,4]),
  scenes:list(sceneShape,NEW_SCENES)
});

const plain=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const rows=(v:unknown):Record<string,unknown>[]=>Array.isArray(v)?v.filter(x=>x&&typeof x==="object"&&!Array.isArray(x)).slice(0,8):[];
/** Puts what came over what was there. Only the parts that change are sent twice. */
export function amendNext(was:Plan,part:NextPart,input:Record<string,unknown>,worn:(name:string)=>boolean):NextPart{
  const mine:Plan={...EMPTY,places:part.places,people:part.people,scenes:part.scenes},now=amendPlan(renamed(mine,input,worn),input),here=spots(was);
  const chapter=readPlan({chapters:[{...part.chapter,...(input.chapter as object|undefined)}]}).chapters?.[0];
  return {
    // Someone the plan already has is not made again.
    places:now.places.filter(p=>!here.some(n=>plain(n)===plain(p.name))),people:now.people.filter(p=>!here.some(n=>plain(n)===plain(p.name))),scenes:now.scenes,
    keep:Array.isArray(input.keep)?rows(input.keep).flatMap(k=>k.fits==="yes"&&typeof k.title==="string"?[k.title]:[]):part.keep,
    clues:Array.isArray(input.clues)?rows(input.clues).flatMap(c=>{const secret=meant(c.secret,was.secrets.map(s=>s.name)),clue=words(c.clue,400);return secret&&clue?[{secret,clue:{clue,at:words(c.at,120)}}]:[];}):part.clues,
    ...(chapter?{chapter:{title:chapter.title,question:chapter.question,change:chapter.change,ways:chapter.ways}}:{})
  };
}
const together=(was:Plan,part:NextPart):Plan=>({...was,places:[...was.places,...part.places],people:[...was.people,...part.people],scenes:part.scenes,
  secrets:was.secrets.map(s=>({...s,clues:[...s.clues,...part.clues.flatMap(c=>c.secret===s.name&&!s.clues.some(x=>plain(x.clue)===plain(c.clue.clue))?[c.clue]:[])]}))});

/** What the next session still lacks. */
export function nextGaps(was:Plan,part:NextPart,played:Pick<Played,"titles">):string[]{
  const whole=together(was,part),all=spots(whole),near=new Set(part.scenes.flatMap(s=>[s.place,...s.cast]).flatMap(n=>meant(n,all)??[])),open=playable(was).map(c=>c.title);
  const hidden=whole.secrets.flatMap(s=>s.clues.filter(c=>!c.found)),places=whole.places.map(p=>p.name);
  return [
    ...(!part.chapter?["chapter is missing."]:open.length&&!meant(part.chapter.title,open)?[`chapter: title must be exactly one of ${open.map(t=>`“${t}”`).join(", ")}.`]:!part.chapter.question||!part.chapter.change?["chapter needs a question and a change."]:part.chapter.ways.length<2?["chapter needs at least two ways through."]:[]),
    ...short("scenes",part.scenes.length,NEW_SCENES),...sceneGaps(whole),
    ...part.scenes.filter(s=>played.titles.some(t=>plain(t)===plain(s.title))).map(s=>`scene “${s.title}”: that title is taken. If it is the same scene, put it in keep instead. If not, send it with another title.`),
    ...part.people.flatMap(p=>!meant(p.place,places)?[`person “${p.name}”: place must be the exact name of a place.`]:[]),
    ...(was.secrets.length&&part.scenes.length&&!hidden.some(c=>near.has(meant(c.at,all)??""))?["No clue is within reach in this session: put one in clues, where one of the new scenes happens or with someone in it."]:[])
  ];
}
/** The plan once this session is the one ahead. */
export function turnTo(was:Plan,part:NextPart,played:Pick<Played,"titles"|"unplayed">):{plan:Plan;chapter:string;kept:string[];fresh:string[]}{
  const given=part.chapter!,title=meant(given.title,playable(was).map(c=>c.title))??given.title,taken=new Set(played.titles.map(plain));
  const free=(t:string)=>taken.has(plain(t))?`${t}, again`:t,next=tidy({...together(was,part),scenes:part.scenes.map(({ending:_,...s})=>({...s,title:free(s.title),after:s.after.map(free)}))});
  const now:Chapter={...given,title,state:"now"},kept=played.unplayed.filter(s=>part.keep.some(k=>plain(k)===plain(s.title)));
  return {chapter:title,kept:kept.map(s=>s.title),fresh:[...next.places.filter(p=>!was.places.some(w=>w.name===p.name)),...part.people].map(p=>p.name),
    plan:{...next,scenes:[...next.scenes,...kept],chapters:[...was.chapters.map((c):Chapter=>c.title===title?now:c.state==="now"?{...c,state:"done"}:c),...(was.chapters.some(c=>c.title===title)?[]:[now])]}};
}

type Db=Sql|TransactionSql;
/** The same campaign, without the cards and scenes that have been taken away since. */
export async function stillHere(sql:Sql,world:WorldId,campaign:Campaign):Promise<Campaign>{
  const [objects,{doc}]=await Promise.all([sql<{id:string}[]>`select id from world_objects where world_id=${world} and lifecycle='active'`,readStory(sql,world,"")]);
  const cards=new Set(objects.map(o=>o.id)),scenes=new Set(doc.story.scenes.map(s=>s.id)),pressures=new Set(doc.story.pressures.map(p=>p.id));
  const only=<T,>(of:Readonly<Record<string,T>>,keep:(v:T)=>boolean)=>Object.fromEntries(Object.entries(of).filter(([,v])=>keep(v)));
  return {...campaign,made:{...campaign.made,objects:only(campaign.made.objects,o=>cards.has(o.objectId)),scenes:only(campaign.made.scenes,s=>scenes.has(s)),pressures:only(campaign.made.pressures,p=>pressures.has(p))}};
}
const sessionsOf=(sql:Db,world:WorldId,campaign:Campaign)=>sql<{id:string;number:number;title:string;recap:string|null}[]>`select s.id,s.number,s.title,
    (select r.recap from settlement_runs r where r.session_id=s.id and r.state='ready' order by r.created_at desc limit 1) as recap
  from sessions s where s.world_id=${world} and s.state='played' and s.ended_at>(select created_at from campaigns where id=${campaign.id}) order by s.number`;
/** Why there is nothing to carry on from yet, in words for the GM. */
export async function notYet(sql:Sql,world:WorldId,campaign:Campaign):Promise<string|null>{
  const last=(await sessionsOf(sql,world,campaign)).at(-1),next=campaign.made.next,name=campaign.made.session?`“${campaign.made.session}”`:"The first session";
  if(!last)return `${name} hasn’t been played yet. Once it has, I’ll write what follows from what really happened.`;
  if(!next?.laid||next.after!==last.number)return null;
  const [task]=await sql<{status:string}[]>`select status from librarian_tasks where id=${next.task} and world_id=${world}`;
  return task&&task.status!=="undone"?`${name} is already prepared and hasn’t been played yet. Tell me what you’d like different in it, or play it first and I’ll write what follows.`:null;
}

export async function whatHappened(sql:Sql,world:WorldId,campaign:Campaign):Promise<Played>{
  const [sessions,{doc,sessions:evenings},reviews,where]=await Promise.all([sessionsOf(sql,world,campaign),readStory(sql,world,""),readReviews(sql,world),whereWeAre(sql,world)]);
  const last=sessions.at(-1),happened=doc.story.scenes.filter(s=>s.state==="happened"),events=(n:number)=>happened.filter(s=>s.session===n).map(s=>`- ${s.title}${s.text&&s.text!==s.title?`: ${s.text.replace(/\s+/g," ").slice(0,500)}`:""}`);
  const recapOf=(s:(typeof sessions)[number])=>reviews.find(r=>r.sessionId===s.id)?.recap?.trim()||s.recap?.trim()||"";
  const said=sessions.slice(-6).map(s=>{
    const recap=recapOf(s),told=events(s.number),ended=s===last;
    // What the GM wrote themselves is always told. A recap can miss it or read it wrongly.
    const notes=(where.played.find(p=>p.sessionId===s.id)?.notes??[]).filter(n=>!looksAhead(n)).map(n=>`- ${n.replace(/\s+/g," ")}`).join("\n").slice(0,5000);
    return `Session ${s.number}, “${s.title}”${ended?", the last one played":""}\n${[recap,...(ended||!recap?told.slice(-24):[]),notes&&`The GM’s own notes from it. Where they and a recap disagree, the notes are right:\n${notes}`].filter(Boolean).join("\n")||"Nothing was written down about it."}`;
  });
  if(where.ahead.length)said.push(`What the GM said they want to do next. It has not happened, and none of it may be left out:\n${where.ahead.map(a=>`- ${a.body.replace(/\s+/g," ").slice(0,1500)}`).join("\n")}`);
  if(where.party.length)said.push(sayParty(where.party));
  const standing=new Map(doc.story.scenes.map(s=>[s.id,s])),mine=new Set(Object.values(campaign.made.scenes)),next=evenings.find(s=>s.state==="planned"||s.state==="ready");
  const waiting=(next?.scenes??[]).flatMap(id=>{const s=standing.get(id);return s&&!mine.has(id)?[`- ${s.title}: ${s.text.replace(/\s+/g," ").slice(0,300)}`]:[];});
  const [plan]=plannedSessions(doc,evenings),there=new Set(next?.scenes),wanted=plan?[plan.name&&`The GM calls it “${plan.name}”.`,plan.aim&&`What the GM wants from it: ${plan.aim}`,
    ...plan.scenes.flatMap(id=>{const s=standing.get(id);return s&&!mine.has(id)&&!there.has(id)?[`- They have already written “${s.title}” for it${s.text?`: ${s.text.replace(/\s+/g," ").slice(0,300)}`:""}. Build around it, and do not write it again.`]:[];})].filter(Boolean):[];
  return {told:said.join("\n\n"),last:last?.number??0,passed:(campaign.plan?.chapters??[]).filter(c=>c.state==="ahead"&&standing.get(campaign.made.scenes[c.title]??"")?.state==="happened").map(c=>c.title),titles:doc.story.scenes.map(s=>s.title),
    unplayed:(campaign.plan?.scenes??[]).filter(s=>{const there=standing.get(campaign.made.scenes[s.title]??"");return there&&there.state!=="happened";}),
    waiting:[waiting.length?`The GM has already put these into the next session. Build around them, and do not write them again:\n${waiting.join("\n")}`:"",wanted.length?`The GM has planned the next session. Follow this over your own ideas:\n${wanted.join("\n")}`:""].filter(Boolean).join("\n\n")};
}

/** Cards that still read as the short note they were laid down as. The rest have been written up, or changed by the GM. */
export async function shortYet(sql:Sql,world:WorldId,campaign:Campaign):Promise<string[]>{
  const {plan,made}=campaign;
  const wanted=cards(plan!).filter(c=>made.fresh?.includes(c.key)&&made.objects[c.key]);
  const found=await sql<{id:string;document:EntityDocument|null;body:string|null}[]>`select o.id,d.document,f.body from world_objects o left join entity_documents d on d.object_id=o.id left join fragments f on f.object_id=o.id
    where o.world_id=${world} and o.id=any(${wanted.map(c=>made.objects[c.key]!.objectId as string)}::uuid[])`;
  const reads=new Map(found.map(({id,document,body})=>{const block=document?.blocks.find(b=>b.kind==="text"&&b.role==="narrative");return [id,plain((block?.kind==="text"?richPlainText(block.content):"")||body||"")];}));
  return wanted.filter(c=>reads.get(made.objects[c.key]!.objectId)===plain(c.text)).map(c=>c.key);
}

/** Draws the new scenes after what last happened. The chapter's own open question gives way to them, and what came after it still does. */
export function drawNext(doc:StoryDoc,plan:Plan,made:Made):{doc:StoryDoc;scenes:Record<string,string>}{
  const next=made.next!,kept=new Set(next.kept),fresh=plan.scenes.filter(s=>!kept.has(s.title)),thread=threadFor(doc,plan,made);
  const {drawn,links,scenes}=sceneCards(fresh,made,thread.id),mine=new Set(Object.values(made.scenes)),anchor=doc.story.scenes.find(s=>s.id===made.scenes[next.chapter]&&s.kind==="anchor"&&s.state!=="happened");
  const past=doc.story.scenes.filter(s=>s.state==="happened"&&s.session===next.after),order=(s:{order?:number})=>s.order??0;
  const from=past.sort((a,b)=>order(b)-order(a))[0]?.id??doc.story.links.find(l=>l.to===anchor?.id)?.from??doc.story.scenes.findLast(s=>mine.has(s.id)&&s.state==="planned")?.id;
  const later=plan.chapters.slice(plan.chapters.findIndex(c=>c.title===next.chapter)+1).flatMap(c=>c.state==="ahead"&&made.scenes[c.title]?[made.scenes[c.title]!]:[])[0];
  const onward=anchor?doc.story.links.filter(l=>l.from===anchor.id).map(l=>l.to):later&&doc.story.scenes.some(s=>s.id===later)?[later]:[];
  const line=(a:string,b:string):Link=>({id:linkId(a,b),from:a,to:b}),opens=drawn.filter(s=>!links.some(l=>l.to===s.id)),ends=drawn.filter(s=>!links.some(l=>l.from===s.id));
  const base=nameThread(anchor?removeScenes(doc,new Set([anchor.id])):doc,thread);
  const joined=[...links,...(from?opens.map(s=>line(from,s.id)):[]),...ends.flatMap(s=>onward.map(to=>line(s.id,to)))];
  // Later chapters still to come stand after what is drawn now, where the past has grown over them.
  const chapters=plan.chapters.flatMap(c=>c.state==="ahead"&&made.scenes[c.title]?[made.scenes[c.title]!]:[]),places=new Map([...drawn.map(s=>s.id),...chapters].map((id,i)=>[id,i]));
  const drawing=arrange({...base,story:{...base.story,scenes:[...base.story.scenes,...drawn],links:[...base.story.links,...joined]}},places),reach=Math.max(...drawn.map(s=>drawing.layout.at[s.id]?.x??-Infinity));
  const overgrown=chapters.filter(id=>drawing.story.scenes.some(s=>s.id===id&&s.state!=="happened")&&(drawing.layout.at[id]?.x??Infinity)<=reach),row=drawing.layout.at[drawn[0]!.id]!.y;
  const whole=overgrown.reduce((now,id,i)=>({...now,layout:{...now.layout,at:{...now.layout.at,[id]:{x:reach+(CARD_WIDTH+GAP_X)*(i+1),y:row}}}}),drawing);
  // The chapter's own card is still remembered, for when all this is taken back.
  return {doc:whole,
    scenes:{...made.scenes,...scenes}};
}

/** Relic's own step: the plan turns to the next chapter. Undo turns it back. */
export function turnTool(world:WorldId,sql:Sql):LibrarianTool{
  return {name:"turn_chapter",writes:true,note:()=>"Turning to the next chapter",description:"Relic turns the plan to the next chapter.",schema:{type:"object",properties:{}},
    async run(input){
      const tx=sql as unknown as TransactionSql,campaign=await campaignOf(tx,world,{id:String(input.campaign)}),plan=wholePlan(input.plan);
      if(!campaign?.plan||!plan)throw Error("There is no plan to turn");
      const saved=await savePlanIn(tx,world,campaign.id,Number(input.revision),plan);
      if("refused" in saved)return {told:saved.refused};
      await changeCampaign(tx,(await campaignOf(tx,world,{id:campaign.id}))!,{made:{...campaign.made,next:input.next as NonNullable<Made["next"]>}});
      return {told:"Wrote the next chapter into the plan.",effect:{kind:"plan"},reversal:{kind:"planned",campaign:campaign.id,revision:saved.revision,before:campaign.plan}};
    }};
}

export async function* layNext({tools,campaign,sources,sql,world,signal}:{tools:readonly LibrarianTool[];campaign:Campaign;sources:Catalogue;sql:Sql;world:WorldId;signal?:AbortSignal}):AsyncGenerator<LibrarianEvent,Campaign>{
  const plan=campaign.plan!,next=campaign.made.next!,fresh=new Set(next.fresh),key=(step:string)=>`campaign ${campaign.id} next ${next.task} ${step}`;
  let now=yield* layCards({tools,campaign,list:cards(plan).filter(c=>fresh.has(c.key)),sql,world,signal,key});
  yield* layTies({tools,made:now.made,plan,only:fresh,sources,signal,key});
  signal?.throwIfAborted();
  const drawn=await toolOf(tools,"lay_story").run({campaign:campaign.id,next:true},key("story"));
  if(!drawn.effect)throw Error(drawn.told);
  yield {type:"acted",note:drawn.told,effect:drawn.effect};
  const chapter=plan.chapters.find(c=>c.title===next.chapter),kept=new Set(next.kept),[known]=await sql`select 1 from sessions where world_id=${world} and title=${next.chapter}`;
  const ready=await toolOf(tools,"prepare_from_story").run({title:known?`${next.chapter}, continued`:next.chapter,brief:chapter?.question,scenes:[...next.kept,...plan.scenes.filter(s=>!kept.has(s.title)).map(s=>s.title)].slice(0,8)},key("session"));
  if(ready.effect)yield {type:"acted",note:ready.told,effect:ready.effect};
  now=(await campaignOf(sql,world,{id:campaign.id}))!;
  return changeCampaign(sql,now,{made:{...now.made,next:{...now.made.next!,laid:true},...(ready.effect?.kind==="story"&&ready.effect.prepared?{session:ready.effect.prepared.title}:{})}});
}
