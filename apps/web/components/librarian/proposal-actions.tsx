"use client";
import {useState} from "react";
import {Button} from "@/components/ui/control";
import styles from "./recent-work.module.css";

/** Operations whose Accept creates World Objects, so Ink is meaningful. */
export const CREATES_OBJECTS=new Set(["capture","build_character","build_saga","prepare_session"]);

export type Decide=(ink:boolean)=>Promise<void>;

/**
 * Accept / Accept as Ink / Reject for one pending Librarian proposal.
 * The GM's Accept is the deliberate act; the Librarian never inks by itself.
 */
export function ProposalActions({operation,updates=false,inkByDefault,accept,reject,disabled}:{
  /** A change to a record that already exists keeps that record's ink or pencil. */
  updates?:boolean;operation:string;inkByDefault:boolean;accept:Decide;reject:()=>Promise<void>;disabled?:boolean;
}){
  const [busy,setBusy]=useState<null|"accept"|"ink"|"reject">(null);
  const inks=!updates&&CREATES_OBJECTS.has(operation);
  const run=async(which:"accept"|"ink"|"reject",act:()=>Promise<void>)=>{
    setBusy(which);
    try{await act()}finally{setBusy(null)}
  };
  const label=operation==="start_session"?"Start Stage":operation==="roll_dice"?"Roll":operation==="make_artwork"?"Paint it":"Accept";
  const off=disabled||busy!==null;
  return <div className={styles.actions}>
    <div className={styles.actionRow}>
      <Button variant="primary" density="compact" disabled={off} onClick={()=>void run("accept",()=>accept(inks&&inkByDefault))}>
        {busy==="accept"?"Saving…":label}
      </Button>
      {inks&&!inkByDefault?<Button variant="secondary" density="compact" disabled={off} onClick={()=>void run("ink",()=>accept(true))}>
        {busy==="ink"?"Saving…":"Accept as Ink"}
      </Button>:null}
      <Button variant="quiet" density="compact" disabled={off} onClick={()=>void run("reject",reject)}>
        {busy==="reject"?"Rejecting…":"Reject"}
      </Button>
    </div>
    {inks?<p className={styles.actionNote}>{inkByDefault?"Accepted work is marked Ink. Change this in AI settings.":"Accept saves new work in Pencil."}</p>:null}
  </div>;
}
