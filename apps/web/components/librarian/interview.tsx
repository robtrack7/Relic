"use client";
import {useId,useRef,useState} from "react";
import {Words} from "@/components/story/campaign-plan";
import {Button} from "@/components/ui/control";
import {thumbnail} from "@/lib/art/media";
import {ENOUGH,MAKE,type Answer,type From,type StoryView} from "@/lib/librarian/campaign/brief";
import styles from "./interview.module.css";

/** What has been tapped or typed so far. Words typed for one answer stay when another is chosen, in case they come back to it. */
export type Taps=Readonly<Record<string,Readonly<{way:"pick"|"own"|"leave";pick?:string;own?:string}>>>;
export const answersIn=(taps:Taps):Answer[]=>Object.entries(taps).flatMap(([about,t])=>t.way==="pick"&&t.pick?[{about,pick:t.pick}]:t.way==="own"&&t.own?.trim()?[{about,own:t.own.trim()}]:t.way==="leave"?[{about}]:[]);

const Cross=()=><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>;
/** What the story is being made from, so nothing is used that the GM didn't mean. */
function Brought({sparks,onLeave}:{sparks:StoryView["sparks"];onLeave:(object:string)=>void}){
  if(!sparks.length)return null;
  return <div className={styles.brought}><p className={styles.label}>Working from</p><ul>{sparks.map((s,i)=><li key={s.object??i} title={s.unseen?`This picture couldn’t be looked at: ${s.unseen}`:undefined}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {s.image&&!s.unseen?<img src={thumbnail(s.image)} alt="" width={28} height={28}/>:null}<span>{s.label||"Untitled"}{s.unseen?" (couldn’t be looked at)":""}</span>
    {s.object?<button type="button" aria-label={`Leave out ${s.label||"this card"}`} title="Leave out" onClick={()=>onLeave(s.object!)}><Cross/></button>:null}
  </li>)}</ul></div>;
}

/** A few quick questions about the story. A tap answers one, and nothing is sent until the GM says so. */
export function StoryQuestions({story,taps,onTaps,onSend,onLeave}:{story:StoryView;taps:Taps;onTaps:(taps:Taps)=>void;onSend:(enough:boolean)=>void;onLeave:(object:string)=>void}){
  const id=useId(),fields=useRef<Record<string,HTMLTextAreaElement|null>>({}),given=answersIn(taps).length,most=story.questions.length;
  const put=(about:string,change:Taps[string])=>onTaps({...taps,[about]:{...taps[about],...change}});
  return <section data-offer className={styles.offer} aria-label="Questions about your story">
    <Brought sparks={story.sparks} onLeave={onLeave}/>
    {story.questions.map(q=>{
      const now=taps[q.about],name=`${id}-${q.about}`;
      const row=(key:string,label:string,means:string,checked:boolean,choose:()=>void)=><label key={key} className={styles.row}><input type="radio" name={name} checked={checked} onChange={choose}/><span><b>{label}</b>{means?<small>{means}</small>:null}</span></label>;
      return <fieldset key={q.about} className={styles.question}>
        <legend>{q.ask}</legend>
        {q.options.map(o=>row(o.label,o.label,o.means,now?.way==="pick"&&now.pick===o.label,()=>put(q.about,{way:"pick",pick:o.label})))}
        {q.about==="depth"?null:<>
          {row("own","Something else","",now?.way==="own",()=>{put(q.about,{way:"own"});requestAnimationFrame(()=>fields.current[q.about]?.focus());})}
          {now?.way==="own"?<textarea ref={node=>{fields.current[q.about]=node;}} className={styles.own} rows={2} maxLength={600} aria-label={`Your answer: ${q.ask}`} placeholder="In your own words" value={now.own??""} onChange={e=>put(q.about,{way:"own",own:e.target.value})} onKeyDown={e=>e.stopPropagation()}/>:null}
          {row("leave","You decide","",now?.way==="leave",()=>put(q.about,{way:"leave"}))}
        </>}
      </fieldset>;
    })}
    <div className={styles.foot}>
      <Button variant="primary" disabled={!given} onClick={()=>onSend(false)}>{given===1&&most>1?"Send 1 answer":most===1?"Send answer":"Send answers"}</Button>
      <Button variant="quiet" onClick={()=>onSend(true)}>{ENOUGH}</Button>
    </div>
    <p className={styles.note}>{given&&given<most?"What you skip is left to the Librarian. ":""}{story.left?`About ${story.left} more after ${most===1?"this":"these"}.`:story.lines.some(l=>l.text)&&!story.questions.some(q=>q.about==="depth")?"These are the last ones.":""}</p>
  </section>;
}

const FROM:Record<From,string>={said:"You said",picked:"You chose",guess:"Suggested",open:"Still open"};
/** The story read back, before anything is made from it. Every line can be put right where it stands. */
export function StoryHeard({story,onLine,onLeave,onBuild}:{story:StoryView;onLine:(id:string,text:string)=>void;onLeave:(object:string)=>void;onBuild:()=>void}){
  const [building,setBuilding]=useState(false),guesses=story.lines.filter(l=>l.from==="guess"&&l.text).length;
  return <section data-offer className={styles.offer} aria-label="The story so far">
    <div className={styles.story}>
      <header><h3>The story I heard</h3>{story.size?<p>{story.size}</p>:null}</header>
      <Brought sparks={story.sparks} onLeave={onLeave}/>
      {story.lines.map(l=><Words key={l.id} label={<>{l.label} <em data-from={l.text?l.from:"open"} className={styles.from}>{l.text?FROM[l.from]:l.id==="avoid"?"Nothing yet":FROM.open}</em></>} value={l.text} placeholder={l.id==="avoid"?"Anything you don’t want in it":"Leave this to the Librarian, or say what you want"} onChange={text=>onLine(l.id,text)}/>)}
    </div>
    <div className={styles.foot}><Button variant="primary" loading={building} onClick={()=>{setBuilding(true);onBuild();}}>{MAKE}</Button></div>
    <p className={styles.note}>{guesses?`${guesses===1?"One line is":`${guesses} lines are`} my suggestion. `:""}Change any line here, or tell me what to change.</p>
  </section>;
}
