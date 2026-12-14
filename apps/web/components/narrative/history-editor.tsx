"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {Button} from "@/components/ui/control";
import type {inspectEvent as Inspect,reviseEvent as Revise} from "@/app/narrative/actions";
import type {StoryBeat} from "@/lib/narrative/model";
import styles from "./narrative.module.css";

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
  return <form className={styles.threadDialog} onSubmit={e=>{e.preventDefault();void submit()}}>
    <strong>Recorded in session {event.session}</strong>
    <label>Account<textarea required maxLength={12000} rows={5} disabled={busy||withdraw} value={title} onChange={e=>{setTitle(e.target.value);setImpact(null)}}/></label>
    <label>Story position<input type="number" required disabled={busy||withdraw} value={Number.isFinite(order)?order:""} onChange={e=>{setOrder(e.target.valueAsNumber);setImpact(null)}}/></label>
    <label><input type="checkbox" checked={withdraw} disabled={busy} onChange={e=>{setWithdraw(e.target.checked);setImpact(null);setTitle(event.title);setOrder(event.order)}}/> Withdraw from Chronicle</label>
    {impact&&<>
      <strong>Review impact</strong>
      <p>Original account · {event.title}</p>
      <p>Evidence and earlier revisions stay in Settlement. Check these links for contradictions. Linked records keep their wording.</p>
      {impact.linked.length?impact.linked.map((s,i)=><p key={i}>{s}</p>):<p>No direct links found.</p>}
      <a href={"/settlement?session="+impact.session+"#"+event.id}>Review original evidence</a>
    </>}
    {error&&<p role="alert">{error}</p>}
    <Button variant="primary" type="submit" disabled={busy}>{!impact?"Review impact":withdraw?"Confirm withdrawal":"Save correction"}</Button>
  </form>;
}
