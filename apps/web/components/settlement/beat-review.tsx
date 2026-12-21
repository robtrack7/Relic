"use client";
import {useState} from "react";
import type {Beat,SessionSummary} from "@/lib/world/model";
import type {SessionDraft} from "@/lib/librarian/session-draft";
import type {BeatReview,Resolution} from "@/lib/narrative/reconcile";
import {Button} from "@/components/ui/control";
import styles from "./settlement.module.css";

export function BeatDecision({beat,initial,inked,proposal,evidence,targets,save}:{
  beat:Beat;initial?:BeatReview;
  /** How its scene reads now, once the GM has set it in ink on the Story canvas. */
  inked?:string;
  proposal:SessionDraft|null;evidence:{id:string;label:string;current:boolean}[];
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
  const match=proposal?.matches?.find(m=>m.beat===beat.id);
  async function commit(){
    setBusy(true);setError("");
    try{
      const result=await save({session:beat.sessionId,beat:beat.id,version:beat.version,revision:saved?.revision??0,
        disposition:choice,evidence:selected,target,
        ...(changed?{sourceChoice,observedSource:beat.sourceChange?.revision??null}:{})});
      if(result)setSaved(result);
      else setError("Check the evidence and target. The beat may have changed or already been scheduled.");
    }catch{setError("Couldn’t confirm the save. Reload to check this beat.")}
    finally{setBusy(false)}
  }
  return <details className={styles.review}>
    <summary>{saved?.disposition??(inked?"In ink":"Unreviewed")} · {beat.body}</summary>
    {beat.storySource&&<a href={"/narrative?source="+encodeURIComponent(beat.storySource)}>Story source · {beat.sourceTitle}</a>}
    {inked&&!saved&&<p>You set this in ink on the Story canvas{inked!==beat.body?` as “${inked}”`:""}. Nothing more is needed here.</p>}
    {match&&<p>Suggested · {match.outcome} · {match.reason}</p>}
    {saved?.destination&&<p><a href={"/session/"+saved.destination.sessionId}>Open {saved.destination.title}</a>
      {!saved.destination.active&&" · Beat removed from that session"}</p>}
    {stale.length>0&&<p role="status">This decision cites an earlier GM account. {saved?.successor?"The original evidence stays attached.":"Review the evidence before saving again."}</p>}
    <fieldset className={styles.decision} disabled={busy||!!saved?.successor}>
      {match&&<Button variant="quiet" onClick={()=>setSelected([...new Set([...selected,...match.evidence])])}>Include suggested evidence</Button>}
      <details><summary>Evidence · {selected.length}</summary><div className={styles.sources}>
        {missing.map(id=><label key={id}><input type="checkbox" checked onChange={()=>setSelected(selected.filter(item=>item!==id))}/>Unavailable evidence · {id}</label>)}
        {evidence.filter(c=>c.current||selected.includes(c.id)).map(c=><label key={c.id}><input type="checkbox" checked={selected.includes(c.id)}
          onChange={e=>setSelected(e.target.checked?[...selected,c.id]:selected.filter(id=>id!==c.id))}/>{!c.current?"Earlier version · ":match?.evidence.includes(c.id)?"Suggested · ":""}{c.label}</label>)}
      </div></details>
      <label>Outcome <select value={choice} onChange={e=>setChoice(e.target.value as Resolution["disposition"])}>
        <option value="unknown">Unknown</option><option value="completed">Completed</option><option value="changed">Changed</option>
        <option value="deferred">Defer</option><option value="retired">Retire from this session</option><option value="rescheduled">Reschedule</option>
      </select></label>
      {choice==="rescheduled"&&!saved?.successor&&<label>Move forward to <select value={target} onChange={e=>setTarget(e.target.value)}>
        <option value="">Choose a prepared session</option>{targets.map(s=><option key={s.sessionId} value={s.sessionId}>{s.title}</option>)}
      </select></label>}
      {changed&&!saved?.successor&&<div>
        <p>{beat.sourceChange?"The story changed after play. Choose what to carry forward.":"This source is no longer planned. You can keep the played wording as an independent beat."}</p>
        {beat.sourceChange&&<label><input type="radio" name={"carry-"+beat.id} checked={sourceChoice==="follow"} onChange={()=>setSourceChoice("follow")}/> Follow version {beat.sourceChange.revision} · {beat.sourceChange.title}</label>}
        <label><input type="radio" name={"carry-"+beat.id} checked={sourceChoice==="snapshot"} onChange={()=>setSourceChoice("snapshot")}/> Keep unlinked · {beat.body}</label>
      </div>}
      {choice==="rescheduled"&&!saved?.successor&&!targets.length&&<p>Prepare another session first. You can defer this beat in the meantime.</p>}
      {["completed","changed"].includes(choice)&&!selected.length&&<p>Link evidence for this outcome.</p>}
      {!saved?.successor&&<Button variant="secondary" onClick={commit} disabled={!!stale.length||!!missing.length||(changed&&!sourceChoice)||(choice==="rescheduled"&&!target)||(["completed","changed"].includes(choice)&&!selected.length)}>Save beat decision</Button>}
    </fieldset>
    {error?<p role="alert">{error}</p>:null}
  </details>;
}
