"use client";
import {useId,useRef,useState} from "react";
import {Button} from "@/components/ui/control";
import styles from "./undo-preparation.module.css";

export type PreparedWork={session:string;board:string|null};
export function UndoPreparation({plans,undo}:{plans:PreparedWork[];undo:(showConflict:(message:string)=>void)=>Promise<void>}){
  const dialog=useRef<HTMLDialogElement>(null);
  const title=useId();
  const [conflict,setConflict]=useState("");
  const [busy,setBusy]=useState(false);
  return <>
    <button type="button" disabled={busy} onClick={()=>{setConflict("");dialog.current?.showModal()}}>Undo task…</button>
    <dialog ref={dialog} aria-labelledby={title} className={styles.review}
      onCancel={event=>{if(busy)event.preventDefault()}}>
      <h2 id={title}>Undo this task?</h2>
      <p>Relic will reverse the saved changes in this request, including the following preparation.</p>
      <ul>{plans.map((plan,i)=><li key={i}>
        <strong>{plan.session}</strong> · Remove ready session
        {plan.board&&<p><strong>{plan.board}</strong> · Remove board, retire story plans and archive new cards</p>}
      </li>)}</ul>
      <p>Reused records stay in your world. If play has started or linked work has changed, Relic will keep the entire task. Provider charges stay on your account.</p>
      {conflict&&<p role="alert" className={styles.conflict}>{conflict}</p>}
      <footer>
        <Button variant="quiet" disabled={busy} onClick={()=>dialog.current?.close()}>{conflict?"Close":"Keep changes"}</Button>
        {!conflict&&<Button variant="primary" disabled={busy} onClick={async()=>{
          setBusy(true);
          let blocked=false;
          try{await undo(message=>{blocked=true;setConflict(message)})}
          finally{setBusy(false);if(!blocked)dialog.current?.close()}
        }}>{busy?"Checking changes…":"Undo entire task"}</Button>}
      </footer>
    </dialog>
  </>;
}
