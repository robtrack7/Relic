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
      <p>This takes back everything the Librarian did for this request, including:</p>
      <ul>{plans.map((plan,i)=><li key={i}>
        <strong>{plan.session}</strong> · the prepared session
        {plan.board&&<p><strong>{plan.board}</strong> · the board, its story plans and its new cards</p>}
      </li>)}</ul>
      <p>Cards you already had stay. If you have played it or changed any of it since, nothing is undone. What it cost is not refunded.</p>
      {conflict&&<p role="alert" className={styles.conflict}>{conflict}</p>}
      <footer>
        <Button variant="quiet" disabled={busy} onClick={()=>dialog.current?.close()}>{conflict?"Close":"Keep it"}</Button>
        {!conflict&&<Button variant="primary" disabled={busy} onClick={async()=>{
          setBusy(true);
          let blocked=false;
          try{await undo(message=>{blocked=true;setConflict(message)})}
          finally{setBusy(false);if(!blocked)dialog.current?.close()}
        }}>{busy?"Checking changes…":"Undo all of it"}</Button>}
      </footer>
    </dialog>
  </>;
}
