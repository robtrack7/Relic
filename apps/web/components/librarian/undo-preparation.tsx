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
    <button type="button" disabled={busy} onClick={()=>{setConflict("");dialog.current?.showModal()}}>Undo this…</button>
    <dialog ref={dialog} aria-labelledby={title} className={styles.review}
      onCancel={event=>{if(busy)event.preventDefault()}}>
      <h2 id={title}>Undo all of this?</h2>
      <p>This removes:</p>
      <ul>{plans.map((plan,i)=><li key={i}>
        <strong>{plan.session}</strong>
        {plan.board&&<p><strong>{plan.board}</strong> · board and new cards</p>}
      </li>)}</ul>
      <p>Your own cards stay.</p>
      {conflict&&<p role="alert" className={styles.conflict}>{conflict}</p>}
      <footer>
        <Button variant="quiet" disabled={busy} onClick={()=>dialog.current?.close()}>{conflict?"Close":"Cancel"}</Button>
        {!conflict&&<Button variant="primary" disabled={busy} onClick={async()=>{
          setBusy(true);
          let blocked=false;
          try{await undo(message=>{blocked=true;setConflict(message)})}
          finally{setBusy(false);if(!blocked)dialog.current?.close()}
        }}>{busy?"Undoing…":"Undo all"}</Button>}
      </footer>
    </dialog>
  </>;
}
