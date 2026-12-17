"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {Button} from "@/components/ui/control";
import type {inspectEvent as Inspect,reviseEvent as Revise} from "@/app/narrative/actions";
import type {StoryBeat} from "@/lib/narrative/model";
import styles from "./story-carriage.module.css";

export function HistoryEditor({event,close,inspectEvent,reviseEvent}:{event:StoryBeat;close:()=>void;inspectEvent:typeof Inspect;reviseEvent:typeof Revise}){
  const router=useRouter();
  const [title,setTitle]=useState(event.title);
  const [order,setOrder]=useState(event.order);
  const [withdraw,setWithdraw]=useState(false);
  const [impact,setImpact]=useState<Awaited<ReturnType<typeof inspectEvent>>>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function submit(){
    setBusy(true);setError("");
    try{
      if(!impact){
        const result=await inspectEvent(event.id,order);
        if(!result||result.event.title!==event.title||result.event.order!==event.order)setError("This event changed. Reload before editing.");
        else setImpact(result);
        return;
      }
      const result=await reviseEvent(event.id,impact.revision,title,order,withdraw,impact.fingerprint);
      if("error" in result){setImpact(null);setError(result.error??"Could not save this correction.");}
      else{close();router.refresh()}
    }catch{setError("Could not reach the world. Your edits are still here.")}
    finally{setBusy(false)}
  }
  return <form className={styles.editor} aria-label="Correct the record" onSubmit={e=>{e.preventDefault();void submit()}}>
    <p className={styles.kindLine}>Recorded in session {event.session}</p>
    <textarea className={styles.prose} aria-label="Account" required maxLength={12000} rows={4} disabled={busy||withdraw} value={title} onChange={e=>{setTitle(e.target.value);setImpact(null)}}/>
    <div className={styles.properties}>
      <div className={styles.property}><span className={styles.propertyLabel}>Position</span>
        <div className={styles.propertyValue}><input className={styles.select} type="number" aria-label="Story position" required disabled={busy||withdraw} value={Number.isFinite(order)?order:""} onChange={e=>{setOrder(e.target.valueAsNumber);setImpact(null)}}/></div></div>
      <label className={styles.toggleRow} data-plain><input type="checkbox" checked={withdraw} disabled={busy} onChange={e=>{setWithdraw(e.target.checked);setImpact(null);setTitle(event.title);setOrder(event.order)}}/> <span>Withdraw from the Chronicle</span></label>
    </div>
    {impact&&<section className={styles.impact} aria-label="Impact">
      <h3>Before you save</h3>
      <p>Original account: {event.title}</p>
      <p>Evidence and earlier revisions stay in Settlement. Linked records keep their wording, so check them for contradictions.</p>
      {impact.linked.length?<ul>{impact.linked.map((s,i)=><li key={i}>{s}</li>)}</ul>:<p>No direct links found.</p>}
      <a href={"/settlement?session="+impact.session+"#"+event.id}>Review original evidence</a>
    </section>}
    {error&&<p role="alert" className={styles.inlineError}>{error}</p>}
    <div className={styles.formActions}><Button variant="primary" type="submit" disabled={busy}>{!impact?"Check what this affects":withdraw?"Confirm withdrawal":"Save correction"}</Button></div>
  </form>;
}
