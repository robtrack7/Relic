/**
 * Finding out what the GM wants, a few quick questions at a time.
 *
 * Relic decides what still needs asking, how many questions there may be and
 * when to stop. The Librarian says what it understood and words the questions
 * for this idea. If it falters, Relic's own questions are asked instead, so an
 * interview never stops half way.
 */
import type {LibrarianEvent} from "../model";
import {AT_ONCE,askable,DEPTHS,isSlot,justSaid,KINDS,left,lost,missing,ownWords,readQuestions,sayBrief,saySparks,SLOTS,theirs,understood,type Brief,type Depth,type Line,type Question,type SlotId} from "./brief";
import {SIZES,words,type Size} from "./plan";
import {list,shape,text} from "./steps";
import {step,Unfinished,type Work} from "./step";

export const LISTENING=`You are helping a game master turn an idea into a story they will run for their friends. The idea is theirs. You find out what they want by asking a little at a time, and you never decide it for them. Call what_i_heard once.

- kind: what they came with. moment: a scene or an image in their head. turn: a twist or a secret. someone: a person or a group. somewhere: a place. map: a map to build on. many: several scraps, pictures or half-thoughts that need joining. feeling: a mood or a genre with something particular about it. none: only a wish for something to play, or just a genre or a known setting, with no idea of their own yet. Then nothing goes under heart.
- heard: what they have told you, each part under the heading it belongs to. Write it as a plain statement about the story, in their terms, keeping every name and detail they gave. In words, copy the exact few words of theirs that show it. Leave words out when it is your own suggestion. Never pass off a suggestion as something they said. One plain sentence each, two at most, and under forty words. When they have just answered a question, write that heading again, joining the answer to everything already under it and losing no detail they gave. Every single thing they wrote belongs under some heading, and small remarks are often what matters most to them. Speak only of what is true in the story: the people, places and events themselves, never the game master, or a note, card or picture. A heading they have said nothing about is left out: never write there that something is unknown. Only a question they wrote themselves, or something they said they had not decided, goes under open.
- reply: one short sentence, the way a friend at the table would say it, that shows you see what they mean. No praise, no filler, and nothing about headings, questions or how the work is going.
- questions: only as many as you are told to ask.

A good question
- starts from what they gave you, and uses their words and names for it. It could not be asked about anybody else’s idea.
- asks one thing, in fifteen words or fewer, and can be answered at once by somebody who has not thought about it yet.
- has three or four answers that would each make a truly different story, all of them good. None is silly, obviously right or a restating of what they said. At least one is something they may not have thought of.
- gives each answer a label of two to five words, and says in means what choosing it would change for the players. One plain sentence of at most sixteen words.
- never mentions these headings, how long the story runs, or that it is a story at all when it can speak of what is in it.
- never asks about rules, names, what they have already settled, or who the players’ characters are inside.
- never gives away an answer you would only be guessing at. You offer, and they choose.

What to find out first depends on what they came with. A moment: does it open the story, does the story build to it, or is it long past? A turn: why would the players believe otherwise, and what if they see it early? Someone: what do they want that somebody else cannot allow? Somewhere: what is wrong there now? A map: where on it is the trouble, and where do the players begin? Many scraps: what could join them? Offer different ways they belong together, naming the pieces each way puts at the centre. A feeling: what would the players be doing while they feel it?
What is seen in a picture is how something looks. What it means is for the game master to say, so ask.`;

const HEADINGS=Object.entries(SLOTS).map(([id,s])=>`${id}: ${s.holds}.`).join("\n");
export const listeningSchema=(open:readonly SlotId[],many:number)=>shape({
  kind:{type:"string",enum:[...KINDS]},
  heard:list(shape({about:{type:"string",enum:Object.keys(SLOTS)},text:text("One plain sentence, two at most",500),words:text("Their exact words that say so. Leave out for your own suggestion.",200)},["about","text"]),[0,Object.keys(SLOTS).length]),
  reply:text("One short sentence",200),
  ...(many?{questions:list(shape({about:{type:"string",enum:[...open]},ask:text("The question",140),options:list(shape({label:text("Two to five words",50),means:text("What choosing it would change",120)}),[3,4])}),[many,many])}:{})
},many?["kind","heard","reply","questions"]:["kind","heard","reply"]);

export type Said=Readonly<{wish:string;size:Size|null;/** The questions just answered, and what was typed and picked. */asked?:readonly Question[];typed?:string;picked?:string}>;
export type Heard=Readonly<{brief:Brief;reply:string;questions:readonly Question[]}>;

const SIZE_QUESTION:Question={about:"size",ask:"How long should it run?",options:(["evening","short","full"] as const).map(s=>({label:SIZES[s].label,means:{evening:"One session, with an ending",short:"About three to six sessions",full:"Many sessions, with room to grow"}[s]}))};
const DEPTH_QUESTION:Question={about:"depth",ask:"How much do you want to work out together?",options:(Object.keys(DEPTHS) as Depth[]).map(d=>({label:DEPTHS[d].label,means:DEPTHS[d].means}))};
export const sizePicked=(label:string|undefined)=>(Object.keys(SIZES) as Size[]).find(s=>SIZES[s].label===label);

/** An idea needs asking about. A bare wish needs ideas first. */
export const bare=(brief:Brief)=>brief.kind==="none"&&!brief.sparks.length&&!theirs(brief.lines.heart);

/**
 * Takes in what was said and works out what to ask next. `fill` asks nothing,
 * and has every line that is still empty suggested instead.
 */
export async function* listen(work:Work,was:Brief,said:Said,fill=false):AsyncGenerator<LibrarianEvent,Heard>{
  const first=!was.asked.length&&!said.asked?.length,about:Question[]=fill?[]:[...(said.size?[]:[SIZE_QUESTION]),...(was.depth?[]:[DEPTH_QUESTION])];
  const open=askable(was,was.depth??"shape"),many=fill?0:Math.min(AT_ONCE-about.length,was.depth?left(was):AT_ONCE,open.length);
  // What to do well is asked in the same words every time, as soon as there is something to ask it about.
  const fixed=was.depth&&many&&open.includes("focus")?[ownWords("focus")]:[],theirsToWord=open.filter(id=>!("fixed" in SLOTS[id])),wanted=many-fixed.length;
  let brief=was,reply="",asked:Question[]=[];
  const changing=fill&&Boolean(said.typed)&&!said.asked?.length,changed:Partial<Record<SlotId,Line>>={};
  const all=[said.wish,...was.sparks.flatMap(s=>[s.label,s.text])].join("\n");
  yield {type:"consulting",note:fill?"Putting your story together":first?"Thinking about your idea":"Taking that in"};
  try{
    yield* step(work,{name:"what_i_heard",soul:LISTENING,talk:true,room:5000,schema:listeningSchema(theirsToWord,wanted),
      ask:[`What the game master wrote:\n${said.wish}`,was.sparks.length?`What they put on the table to build from:\n${saySparks(was.sparks)}`:"",
        Object.keys(was.lines).length?sayBrief({...was,sparks:[]}):"",
        said.asked?.length?`You just asked:\n${said.asked.filter(q=>isSlot(q.about)).map(q=>`- (${q.about}) ${q.ask} ${q.options.map(o=>o.label).join(" / ")}`).join("\n")}\nThey answered:\n${[said.picked,said.typed].filter(Boolean).join("\n")||"They left it to you."}`:said.typed?`They have read the story so far and say:\n${said.typed}`:"",
        `The headings:\n${HEADINGS}`,
        said.size?`They want ${SIZES[said.size].says}.`:"",
        fill?`${changing?"First make every change they have just asked for, under each heading it touches, and give their exact words for it. What they say now is joined to what was already under that heading, and only what they have plainly taken back goes. ":""}Ask nothing more. These headings are still empty: ${missing(was).join(", ")||"none"}. Suggest what belongs under each, so that it all makes one story that could only have grown from what they gave you. Say each one plainly, as if it were settled: they will change what isn’t theirs. Everything else they said or chose stays as it is. Leave words out for these suggestions.`
          :wanted?`Ask exactly ${wanted===1?"one question":`${wanted} questions, each about a different heading`}. These are the headings left to ask about, the most useful first: ${theirsToWord.join(", ")}. ${first?"In heard, put only what they have really told you.":""}`:"Ask nothing this time."].filter(Boolean).join("\n\n"),
      take(input){
        const kind=KINDS.find(k=>k===input.kind);
        const heard=(Array.isArray(input.heard)?input.heard:[]) as Parameters<typeof understood>[1];
        brief=understood({...brief,...((first||was.kind==="none")&&kind?{kind}:{})},heard,{settled:was.lines,said:all,latest:said.typed,picked:said.picked});
        // A guess nobody asked for is not worth keeping until everything has been asked.
        if(!fill)brief={...brief,lines:Object.fromEntries(Object.entries(brief.lines).filter(([id,l])=>l!.from!=="guess"||was.lines[id as SlotId]))};
        // A wish for something to play is not yet an idea.
        if(brief.kind==="none"&&!was.lines.heart){const {heart:_,...rest}=brief.lines;brief={...brief,lines:rest};}
        reply=words(input.reply,220)||reply;
        for(const q of readQuestions(input.questions)){
          const labels=new Set(q.options.map(o=>o.label.toLowerCase()));
          if(isSlot(q.about)&&theirsToWord.includes(q.about)&&labels.size===q.options.length&&!asked.some(a=>a.about===q.about))asked.push({...q,options:q.options.slice(0,4)});
        }
        // Something they correct has to show in a line that quotes them, not only somewhere in the story.
        for(const r of heard)if(isSlot(r?.about)&&r.about!=="focus"&&justSaid(r.words,said.typed??"",all)&&brief.lines[r.about])changed[r.about]=brief.lines[r.about]!;
        const gone=[...(fill&&said.asked?.length?[]:lost(changing?changed:brief.lines,first?said.wish:said.typed??"").map(s=>`They wrote “${s}”, and it is nowhere in heard. Put it under the heading it belongs to, joined to what is already there, with their words.`)),
          ...Object.entries(brief.lines).flatMap(([id,l])=>/\b(?:the|this) (?:gm|game master)\b/i.test(l!.text)?[`Under ${id}, write about the story and not about the game master.`]:id!=="open"&&/\b(?:not yet|isn[’']t yet|not) (?:known|decided|clear)\b/i.test(l!.text)?[`Under ${id}, say only what is so, and nothing about what is not known.`]:[])];
        if(fill)return [...gone,...missing(brief).map(id=>`Nothing is under ${id} yet.`)];
        return [...gone,...(asked.length<wanted?[`There ${asked.length===1?"is 1 question":`are ${asked.length} questions`} that can be used and there should be ${wanted}, each about a different heading from the list, with three or four different answers.`]:[])];
      }});
  }catch(error){
    // Relic can ask in its own words, or show what there is. Only the very first reading can't be done without.
    if(!(error instanceof Unfinished)||work.turn.signal?.aborted||first&&!fill)throw error;
  }
  if(fill)return {brief,reply,questions:[]};
  // Only what is still open is asked, and Relic's own words fill any gap.
  // One that goes further into something they brought is worth more than a question anybody could be asked.
  const fresh=(q:Question)=>isSlot(q.about)&&(["heart","keep"].includes(q.about)||!theirs(brief.lines[q.about]));
  asked=[...asked.filter(fresh),...asked.filter(q=>!fresh(q)&&isSlot(q.about)&&!theirs(was.lines[q.about]))].slice(0,wanted);
  for(const id of theirsToWord)if(asked.length<wanted&&!asked.some(q=>q.about===id)&&(id==="heart"?brief.kind==="moment"||brief.kind==="turn":id==="keep"||!theirs(brief.lines[id])))asked.push(ownWords(id));
  // Without an idea there is nothing to ask about yet. Some are offered as soon as these are answered.
  if(bare(brief))return {brief,reply:first?`${about.length===1?"One quick thing":"Two quick things"} first, and then I’ll show you some ideas.`:reply,questions:about};
  return {brief,reply,questions:[...about,...fixed,...asked]};
}

