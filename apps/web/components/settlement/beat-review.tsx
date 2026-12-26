"use client";
import {useState} from "react";
import type {Beat,SessionSummary} from "@/lib/world/model";
import type {BeatMatch} from "@/lib/narrative/story-change";
import type {BeatReview,Resolution} from "@/lib/narrative/reconcile";
import {Button} from "@/components/ui/control";
import styles from "./settlement.module.css";

/** What became of a planned beat, in the GM’s words. */
const OUTCOME:Record<Resolution["disposition"],string>={unknown:"Undecided",completed:"Played",changed:"Changed",deferred:"Not yet",retired:"Dropped",rescheduled:"Move to another session"};

export function BeatDecision({beat,initial,inked,match,evidence,targets,save}:{
  beat:Beat;initial?:BeatReview;
  /** How its scene reads now, once the GM has set it in ink on the Story canvas. */
  inked?:string;
  /** What the Librarian thinks came of it. */
  match?:BeatMatch;evidence:{id:string;label:string;current:boolean}[];
  targets:readonly SessionSummary[];save:(input:Resolution)=>Promise<BeatReview|null>
}){
  const [saved,setSaved]=useState(initial);
  const [selected,setSelected]=useState(saved?.evidence??[]);
  const [choice,setChoice]=useState<Resolution["disposition"]>(saved?.disposition??"unknown");
  const [target,setTarget]=useState("");
  const [sourceChoice,setSourceChoice]=useState<Resolution["sourceChoice"]>();
  const changed=choice==="rescheduled"&&beat.sourceChange!==undefined;
  const stale=selected.filter(id=>id.startsWith("review:")&&!evidence.some(c=>c.id===id&&c.current));
  const missing=selected.filter(id=>!evidence.some(c=>c.id===id));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function commit(){
    setBusy(true);setError("");
    try{
      const result=await save({session:beat.sessionId,beat:beat.id,version:beat.version,revision:saved?.revision??0,
        disposition:choice,evidence:selected,target,
        ...(changed?{sourceChoice,observedSource:beat.sourceChange?.revision??null}:{})});
      if(result)setSaved(result);
      else setError("Couldn’t save. This beat changed or moved to another session.");
    }catch{setError("It may not have saved. Reload to check.")}
    finally{setBusy(false)}
  }
  const outcome=saved?OUTCOME[saved.disposition]:inked?"Played":null;
  return <details className={`${styles.review} ${styles.beat}`} data-decided={outcome?"":undefined}>
    <summary><span>{beat.body}</span>{outcome?<small>{outcome}</small>:null}</summary>
    {beat.storySource&&<a href={"/narrative?source="+encodeURIComponent(beat.storySource)}>From the story · {beat.sourceTitle}</a>}
    {inked&&!saved&&<p>Already marked in Story{inked!==beat.body?` as “${inked}”`:""}.</p>}
    {match&&<p>Suggested: {OUTCOME[match.outcome as keyof typeof OUTCOME]??match.outcome}. {match.reason}</p>}
    {saved?.destination&&<p><a href={"/session/"+saved.destination.sessionId}>Open {saved.destination.title}</a>
      {!saved.destination.active&&" · removed since"}</p>}
    {stale.length>0&&<p role="status">These notes changed since.</p>}
    <fieldset className={styles.decision} disabled={busy||!!saved?.successor}>
      {match&&<Button variant="quiet" onClick={()=>setSelected([...new Set([...selected,...match.evidence])])}>Use matching notes</Button>}
      <details><summary>Notes from play · {selected.length}</summary><div className={styles.sources}>
        {missing.map(id=><label key={id}><input type="checkbox" checked onChange={()=>setSelected(selected.filter(item=>item!==id))}/>Deleted note</label>)}
        {evidence.filter(c=>c.current||selected.includes(c.id)).map(c=><label key={c.id}><input type="checkbox" checked={selected.includes(c.id)}
          onChange={e=>setSelected(e.target.checked?[...selected,c.id]:selected.filter(id=>id!==c.id))}/>{!c.current?"Earlier version · ":match?.evidence.includes(c.id)?"Suggested · ":""}{c.label}</label>)}
      </div></details>
      <label>Outcome <select value={choice} onChange={e=>setChoice(e.target.value as Resolution["disposition"])}>
        {(["unknown","completed","changed","deferred","retired","rescheduled"] as const).map(key=><option key={key} value={key}>{OUTCOME[key]}</option>)}
      </select></label>
      {choice==="rescheduled"&&!saved?.successor&&<label>Session <select value={target} onChange={e=>setTarget(e.target.value)}>
        <option value="">Choose…</option>{targets.map(s=><option key={s.sessionId} value={s.sessionId}>{s.title}</option>)}
      </select></label>}
      {changed&&!saved?.successor&&<div>
        <p>{beat.sourceChange?"Changed in Story after play.":"Removed from Story."}</p>
        {beat.sourceChange&&<label><input type="radio" name={"carry-"+beat.id} checked={sourceChoice==="follow"} onChange={()=>setSourceChoice("follow")}/> New wording · {beat.sourceChange.title}</label>}
        <label><input type="radio" name={"carry-"+beat.id} checked={sourceChoice==="snapshot"} onChange={()=>setSourceChoice("snapshot")}/> As played · {beat.body}</label>
      </div>}
      {choice==="rescheduled"&&!saved?.successor&&!targets.length&&<p>No other session prepared</p>}
      {["completed","changed"].includes(choice)&&!selected.length&&<p>Choose the note that shows this</p>}
      {!saved?.successor&&<Button variant="secondary" onClick={commit} disabled={!!stale.length||!!missing.length||(changed&&!sourceChoice)||(choice==="rescheduled"&&!target)||(["completed","changed"].includes(choice)&&!selected.length)}>Save</Button>}
    </fieldset>
    {error?<p role="alert">{error}</p>:null}
  </details>;
}
