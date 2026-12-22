/**
 * The plan behind a campaign: what is really going on, who is moving, what can
 * be found out and where it might lead. It belongs to the GM alone, and nothing
 * in it has happened. Relic checks it; the model only writes it.
 */
export type Size="evening"|"short"|"full";
export type TurningPoint=Readonly<{title:string;when:string;what:string;/** What players can still find of it today. */left:string;at:string}>;
/** Someone with a will and a way. `moves` are what they do, in order, if nobody interferes. */
export type Power=Readonly<{name:string;kind:"character"|"faction";who:string;want:string;method:string;moves:readonly string[];/** Moves already made. */done:number;place?:string}>;
export type Place=Readonly<{name:string;what:string}>;
export type Person=Readonly<{name:string;who:string;want:string;place:string;/** The power they answer to. */side?:string;tie?:Readonly<{to:string;how:string}>}>;
export type Clue=Readonly<{clue:string;at:string;found?:true}>;
export type Secret=Readonly<{name:string;truth:string;clues:readonly Clue[]}>;
export type Chapter=Readonly<{title:string;question:string;change:string;ways:readonly string[];state:"ahead"|"now"|"done"}>;
export type PlanScene=Readonly<{title:string;happens:string;place:string;cast:readonly string[];beats:readonly string[];after:readonly string[];/** The choice that leads here, when another way leads elsewhere. */only?:string;ending?:true}>;
export type Plan=Readonly<{
  title:string;/** Safe to read to the players. */premise:string;truth:string;
  history:readonly TurningPoint[];powers:readonly Power[];places:readonly Place[];people:readonly Person[];
  secrets:readonly Secret[];chapters:readonly Chapter[];/** The chapter being played, scene by scene. */scenes:readonly PlanScene[];
}>;
export const EMPTY:Plan={title:"",premise:"",truth:"",history:[],powers:[],places:[],people:[],secrets:[],chapters:[],scenes:[]};

type Range=readonly [number,number];
export type Shape=Readonly<{label:string;says:string;history:Range;powers:Range;places:Range;people:Range;secrets:Range;chapters:Range;scenes:Range;/** People and places written in full at the start. */full:number}>;
export const SIZES:Record<Size,Shape>={
  evening:{label:"One evening",says:"one evening of play, with an ending in reach",history:[1,1],powers:[1,2],places:[2,4],people:[3,5],secrets:[1,2],chapters:[1,1],scenes:[4,5],full:9},
  short:{label:"A few sessions",says:"a story of about three to six sessions",history:[2,3],powers:[2,3],places:[3,5],people:[4,7],secrets:[2,3],chapters:[2,3],scenes:[4,6],full:9},
  full:{label:"A full campaign",says:"a campaign of many sessions",history:[3,5],powers:[3,5],places:[4,7],people:[6,10],secrets:[3,5],chapters:[3,6],scenes:[4,6],full:12}
};
export const isSize=(v:unknown):v is Size=>v==="evening"||v==="short"||v==="full";

/** The whole words of a name, without its article. */
const spoken=(value:string)=>value.toLowerCase().replace(/^(the|a|an)\s+/,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
/** The one name meant, however it was shortened or dressed up. Two that fit are nobody. */
export function meant(value:unknown,names:readonly string[]):string|undefined{
  if(typeof value!=="string"||!value.trim())return;
  const said=spoken(value),exact=names.find(n=>n===value.trim())??names.find(n=>spoken(n)===said);
  if(exact||!said)return exact;
  const near=names.filter(n=>` ${spoken(n)} `.includes(` ${said} `)||` ${said} `.includes(` ${spoken(n)} `));
  return near.length===1?near[0]:undefined;
}

type Raw=Record<string,unknown>;
const rows=(v:unknown,most:number):Raw[]=>Array.isArray(v)?v.slice(0,most).filter((x):x is Raw=>!!x&&typeof x==="object"&&!Array.isArray(x)):[];
/** Text a little too long is cut where a sentence or a word ends. */
export function words(v:unknown,most:number):string{
  const said=typeof v==="string"?v.trim():"";
  if(said.length<=most)return said;
  const cut=said.slice(0,most),end=Math.max(cut.lastIndexOf(". "),cut.lastIndexOf("? "),cut.lastIndexOf("! "));
  return end>most/2?cut.slice(0,end+1):cut.slice(0,Math.max(1,cut.lastIndexOf(" ",most-1))).trimEnd()+"…";
}
const lines=(v:unknown,many:number,most:number)=>[...new Set((Array.isArray(v)?v:typeof v==="string"?[v]:[]).slice(0,many).map(x=>words(x,most)).filter(Boolean))];
/** “Wants” is already said beside it. */
const wish=(v:unknown,most:number)=>words(v,most+80).replace(/^(?:\p{Lu}[\p{L}’' -]{0,60}?\s)?(?:wants?|wishes)\s+/u,"").slice(0,most).replace(/^\p{Ll}/u,c=>c.toUpperCase());
const by=<T,>(key:(row:T)=>string,list:readonly T[])=>[...new Map(list.filter(key).map(row=>[spoken(key(row)),row])).values()];

/** Reads what a model or a browser sent. Parts that make no sense are left out. */
export function readPlan(v:unknown):Partial<Plan>{
  const p=v&&typeof v==="object"&&!Array.isArray(v)?v as Raw:{},part:{-readonly [K in keyof Plan]?:Plan[K]}={};
  for(const [key,most] of [["title",90],["premise",900],["truth",2400]] as const)if(typeof p[key]==="string")part[key]=words(p[key],most);
  if(Array.isArray(p.history))part.history=by(h=>h.title,rows(p.history,8).map(h=>({title:words(h.title,90),when:words(h.when,80),what:words(h.what,900),left:words(h.left,500),at:words(h.at,120)})));
  if(Array.isArray(p.powers))part.powers=by(w=>w.name,rows(p.powers,8).map((w):Power=>{
    const moves=lines(w.moves,8,240);
    return {name:words(w.name,120),kind:w.kind==="character"?"character":"faction",who:words(w.who,900),want:wish(w.want,400),method:words(w.method,400),moves,
      done:typeof w.done==="number"&&Number.isFinite(w.done)?Math.min(moves.length,Math.max(0,Math.round(w.done))):0,...(words(w.place,120)?{place:words(w.place,120)}:{})};
  }));
  if(Array.isArray(p.places))part.places=by(x=>x.name,rows(p.places,24).map(x=>({name:words(x.name,120),what:words(x.what,900)})));
  if(Array.isArray(p.people))part.people=by(x=>x.name,rows(p.people,30).map((x):Person=>{
    const tie=rows([x.tie],1)[0];
    return {name:words(x.name,120),who:words(x.who,900),want:wish(x.want,300),place:words(x.place,120),...(words(x.side,120)?{side:words(x.side,120)}:{}),
      ...(tie&&words(tie.to,120)&&words(tie.how,60)?{tie:{to:words(tie.to,120),how:words(tie.how,60)}}:{})};
  }));
  if(Array.isArray(p.secrets))part.secrets=by(s=>s.name,rows(p.secrets,12).map(s=>({name:words(s.name,90),truth:words(s.truth,700),
    clues:rows(s.clues,8).map((c):Clue=>({clue:words(c.clue,400),at:words(c.at,120),...(c.found===true?{found:true as const}:{})})).filter(c=>c.clue)})));
  if(Array.isArray(p.chapters))part.chapters=by(c=>c.title,rows(p.chapters,10).map(c=>({title:words(c.title,90),question:words(c.question,300),change:words(c.change,400),ways:lines(c.ways,5,240),
    state:c.state==="done"?"done" as const:c.state==="now"?"now" as const:"ahead" as const})));
  if(Array.isArray(p.scenes))part.scenes=by(s=>s.title,rows(p.scenes,10).map((s):PlanScene=>({title:words(s.title,90),happens:words(s.happens,900),place:words(s.place,120),cast:lines(s.cast,8,120),beats:lines(s.beats,6,180),
    after:lines(s.after,4,90),...(words(s.only,160)?{only:words(s.only,160)}:{}),...(s.ending===true?{ending:true as const}:{})})));
  return part;
}

/** Puts new parts over old ones. In a list, a row takes the place of the one with its name, and the rest stay. */
export function mergePlan(plan:Plan,part:Partial<Plan>):Plan{
  const next:Record<string,unknown>={...plan};
  for(const [key,value] of Object.entries(part)){
    if(!Array.isArray(value)){if(value)next[key]=value;continue;}
    const name=(row:Raw)=>spoken(String(row.name??row.title)),old=plan[key as "people"] as unknown as Raw[],fresh=new Map((value as Raw[]).map(row=>[name(row),row]));
    next[key]=[...old.map(row=>{const mine=fresh.get(name(row));fresh.delete(name(row));return mine??row;}),...fresh.values()];
  }
  return next as unknown as Plan;
}

/** The same, for changes that name a row and only the parts of it that differ. */
export function amendPlan(plan:Plan,change:unknown):Plan{
  const raw=change&&typeof change==="object"&&!Array.isArray(change)?change as Raw:{},filled:Raw={...raw};
  for(const key of ["history","powers","places","people","secrets","chapters","scenes"] as const)if(Array.isArray(raw[key])){
    const old=plan[key] as unknown as Raw[],name=(row:Raw)=>String(row.name??row.title??"");
    filled[key]=rows(raw[key],30).map(row=>{const was=meant(name(row),old.map(name));return was===undefined?row:{...old.find(o=>name(o)===was),...row,...("name" in row?{name:was}:{title:was})};});
  }
  const next=mergePlan(plan,readPlan(filled)),gone=new Set(lines(raw.remove,20,120).flatMap(n=>meant(n,[...spots(next),...next.secrets.map(s=>s.name),...[...next.history,...next.chapters].map(c=>c.title)])??[]));
  if(!gone.size)return next;
  const stay=<T extends {name:string}|{title:string}>(list:readonly T[])=>list.filter(row=>!gone.has("name" in row?row.name:row.title));
  return {...next,history:stay(next.history),powers:stay(next.powers),places:stay(next.places),people:stay(next.people),secrets:stay(next.secrets),chapters:stay(next.chapters)};
}

const LISTS=["history","powers","places","people","secrets","chapters","scenes"] as const;
/**
 * Something sent back over its name returns under another one. The new row takes
 * the old one's place, and everything that spoke of the old name speaks of the new.
 */
export function renamed(plan:Plan,change:unknown,worn:(name:string)=>boolean):Plan{
  const raw=change&&typeof change==="object"?change as Raw:{};
  let next=plan;
  for(const key of LISTS){
    const name=(row:Raw)=>String(row.name??row.title??""),given=rows(raw[key],30).map(name).filter(Boolean),was=(next[key] as unknown as Raw[]).map(name);
    const gone=was.filter(n=>worn(n)&&!meant(n,given)),fresh=given.filter(n=>!meant(n,was));
    if(!gone.length||!fresh.length)continue;
    next={...next,[key]:(next[key] as unknown as Raw[]).filter(row=>!gone.includes(name(row)))};
    if(gone.length===1&&fresh.length===1)next=JSON.parse(JSON.stringify(next).replaceAll(JSON.stringify(gone[0]).slice(1,-1),JSON.stringify(fresh[0]).slice(1,-1))) as Plan;
  }
  return next;
}

/** Everywhere something can be found: places, and people who can be asked. */
export const spots=(plan:Plan)=>[...plan.places.map(p=>p.name),...plan.people.map(p=>p.name),...plan.powers.map(p=>p.name)];
const number=(n:number)=>["none","one","two","three","four","five","six","seven","eight","nine","ten"][n]??String(n);
export const short=(what:string,have:number,[least]:Range)=>have<least?[`${what}: there ${have===1?"is one":have?`are ${number(have)}`:"are none"} and it needs at least ${number(least)}.`]:[];

/** What the world behind the story still lacks, each said so that it can be put right. */
export function worldGaps(plan:Plan,size:Size):string[]{
  const shape=SIZES[size],places=plan.places.map(p=>p.name),all=spots(plan);
  return [
    ...(!plan.title?["title is empty."]:[]),...(!plan.premise?["premise is empty."]:[]),...(plan.truth.length<80?["truth needs to say what is really going on, in a few sentences."]:[]),
    ...short("history",plan.history.length,shape.history),...short("powers",plan.powers.length,shape.powers),...short("places",plan.places.length,shape.places),...short("people",plan.people.length,shape.people),
    ...plan.history.flatMap(h=>!h.left?[`history “${h.title}” leaves nothing to find today: fill in left.`]:!meant(h.at,all)?[`history “${h.title}”: at must be the exact name of one of your places, people or powers.`]:[]),
    ...plan.powers.flatMap(p=>[...(!p.want||!p.method?[`power “${p.name}” needs want and method.`]:[]),...(p.moves.length<3?[`power “${p.name}” needs at least three moves.`]:[])]),
    ...plan.people.flatMap(p=>!meant(p.place,places)?[`person “${p.name}”: place must be the exact name of one of your places.`]:!p.want?[`person “${p.name}” wants nothing yet.`]:[])
  ];
}
/** What a set of scenes needs before anyone could run it. */
export function sceneGaps(plan:Plan):string[]{
  const places=plan.places.map(p=>p.name),titles=plan.scenes.map(s=>s.title),follows=new Map<string,number>();
  plan.scenes.forEach((s,i)=>s.after.forEach(a=>{const from=meant(a,titles.slice(0,i));if(from)follows.set(from,(follows.get(from)??0)+1);}));
  return [
    ...plan.scenes.flatMap(s=>!meant(s.place,places)?[`scene “${s.title}”: place must be the exact name of one of your places.`]:!s.happens?[`scene “${s.title}” needs happens.`]:[]),
    ...(plan.scenes.length>=3&&![...follows.values()].some(n=>n>1)?["The scenes run in a single line. Give the players a real choice: two scenes that both come after the same one, each with only."]:[])
  ];
}
/** What the way in still lacks. */
export function wayGaps(plan:Plan,size:Size):string[]{
  const shape=SIZES[size],all=spots(plan),opening=new Set(plan.scenes.flatMap(s=>[s.place,...s.cast]).flatMap(n=>meant(n,all)??[]));
  return [
    ...short("secrets",plan.secrets.length,shape.secrets),...short("chapters",plan.chapters.length,shape.chapters),...short("scenes",plan.scenes.length,shape.scenes),
    ...plan.secrets.flatMap(s=>{
      const at=new Set(s.clues.flatMap(c=>meant(c.at,all)??[]));
      return s.clues.length<3?[`secret “${s.name}” needs at least three clues.`]:at.size<3?[`secret “${s.name}”: its clues must be in three different places or with different people, each named exactly in at.`]:[];
    }),
    ...(plan.secrets.length&&plan.scenes.length&&!plan.secrets.some(s=>s.clues.some(c=>opening.has(meant(c.at,all)??"")))?["No clue can be found in the opening scenes: put one where a scene happens, or with someone in it."]:[]),
    ...plan.chapters.flatMap(c=>!c.question||!c.change?[`chapter “${c.title}” needs a question and a change.`]:c.ways.length<2?[`chapter “${c.title}” needs at least two ways through.`]:[]),
    ...sceneGaps(plan),
    ...(size==="evening"&&plan.scenes.length&&!plan.scenes.some(s=>s.ending)?["Mark the last scene as the ending."]:[])
  ];
}

/** Every name made exact, and nothing pointing at something that isn't there. Run once the writing is over. */
export function tidy(plan:Plan):Plan{
  const firstLine=(text:string)=>text.split(/(?<=[.!?])\s/)[0]??text;
  // A scene set somewhere nobody listed still happens there, so the place is made.
  const known=plan.places.map(p=>p.name),extra=by(p=>p.name,plan.scenes.flatMap(s=>s.place&&!meant(s.place,known)?[{name:s.place,what:firstLine(s.happens)}]:[]));
  const places=[...plan.places,...extra],names=places.map(p=>p.name),powers=plan.powers.map(p=>p.name),whole={...plan,places},all=spots(whole),home=names[0]??"";
  const living=[...plan.people.map(p=>p.name),...powers],titles=plan.scenes.map(s=>s.title);
  return {...whole,
    history:plan.history.map(h=>({...h,at:meant(h.at,all)??home})),
    powers:plan.powers.map(({place,...p})=>{const at=meant(place,names);return {...p,...(at?{place:at}:{})};}),
    people:plan.people.filter(p=>!powers.some(n=>spoken(n)===spoken(p.name))).map(({side,tie,...p})=>{
      const with_=meant(side,powers),to=tie&&meant(tie.to,living);
      return {...p,place:meant(p.place,names)??home,...(with_?{side:with_}:{}),...(to&&to!==p.name?{tie:{to,how:tie.how}}:{})};
    }),
    secrets:plan.secrets.map(s=>({...s,clues:s.clues.map(c=>({...c,at:meant(c.at,all)??home}))})),
    chapters:plan.chapters.map((c,i)=>plan.chapters.some(x=>x.state!=="ahead")||i?c:{...c,state:"now" as const}),
    scenes:plan.scenes.map((s,i)=>{
      const after=[...new Set(s.after.flatMap(a=>meant(a,titles.slice(0,i))??[]))];
      return {...s,place:meant(s.place,names)??home,cast:[...new Set(s.cast.flatMap(c=>meant(c,living)??[]))],after:after.length||!i?after:[titles[i-1]!]};
    })
  };
}

/** The power's next move, or what it has come to. */
export const nextMove=(p:Power)=>p.moves[Math.min(p.done,p.moves.length-1)]??p.want;
/** The plan as the Librarian reads it before every request. */
export function sayPlan(plan:Plan,size:Size):string{
  const list=(title:string,of:readonly string[])=>of.length?`${title}\n${of.map(x=>`- ${x}`).join("\n")}`:"";
  return [
    `“${plan.title}”, ${SIZES[size].says}. ${plan.premise}`,`What is really going on: ${plan.truth}`,
    list("Before the story:",plan.history.map(h=>`${h.title} (${h.when}): ${h.what} Left behind, at ${h.at}: ${h.left}`)),
    list("Who is moving:",plan.powers.map(p=>`${p.name} wants ${p.want} Works by ${p.method} ${p.done>=p.moves.length?`Has done all it set out to: ${p.moves.at(-1)}`:`Has made ${p.done} of ${p.moves.length} moves. Next, if nobody interferes: ${nextMove(p)}`}`)),
    list("Secrets:",plan.secrets.map(s=>`${s.name}: ${s.truth} Clues: ${s.clues.map(c=>`${c.clue} (${c.at}${c.found?", found":""})`).join("; ")}`)),
    list("Chapters:",plan.chapters.map(c=>`${c.state==="now"?"Now: ":c.state==="done"?"Done: ":""}${c.title}. ${c.question} What changes: ${c.change} Ways through: ${c.ways.join("; ")}`))
  ].filter(Boolean).join("\n");
}
