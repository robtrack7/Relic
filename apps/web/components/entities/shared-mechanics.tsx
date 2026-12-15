"use client";
import {createContext,useContext,useEffect,useRef,useState} from "react";
import {sharedMechanics} from "@/app/mechanic-actions";
import type {Command,Definition,DefinitionFields,Holder,Use} from "@/lib/mechanics/definitions";
import styles from "./shared-mechanics.module.css";

type SheetRoll=(expression:string)=>Promise<string>;
export const LiveSheetRoll=createContext<SheetRoll|undefined>(undefined);
type Props={world:string;holder?:Holder;onRoll?:SheetRoll};
export function MechanicsLibrary({world,className}:{world:string;className:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [opened,setOpened]=useState(false);
  return <><button type="button" className={className} onClick={()=>{setOpened(true);dialog.current?.showModal()}}>Spells & gear</button>
    <dialog ref={dialog} aria-label="Shared mechanics" className={styles.dialog} onClose={()=>setOpened(false)}>
      <button type="button" onClick={()=>dialog.current?.close()}>Close</button>
      <h2>Spells, equipment & abilities</h2>
      {opened?<Collection world={world}/>:null}
    </dialog></>;
}

export function SharedMechanics(props:Props){
  const [open,setOpen]=useState(false);
  return <details className={styles.panel} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Spells, equipment & abilities</summary>
    {open?<Collection {...props}/>:null}
  </details>;
}

function Collection({world,holder,onRoll:provided}:Props){
  const live=useContext(LiveSheetRoll);
  const onRoll=provided??live;
  const [rolled,setRolled]=useState<{id:string;text:string}|null>(null);
  const [data,setData]=useState<{definitions:Definition[];uses:Use[]}|null>(null);
  const [edit,setEdit]=useState<Definition|"new"|null>(null);
  const [query,setQuery]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const request=useRef(0);
  async function run(cmd?:Command){
    const id=++request.current;
    setBusy(true);setError("");
    try{
      const result=await sharedMechanics(world,holder,cmd);
      if(id!==request.current)return;
      if("error" in result)setError(result.error);
      else{setData(result.data);setEdit(null);setQuery("");}
    }catch{setError("Connection lost. Refresh to check the saved values.");}
    finally{if(id===request.current)setBusy(false);}
  }
  useEffect(()=>{void run();return ()=>{request.current++;};},[world,holder&&("objectId" in holder?holder.objectId:holder.instanceId)]);
  const linked=new Map(data?.uses.map(u=>[u.definition_id,u]));
  const matches=data?.definitions.filter(d=>[d.name,d.kind].join(" ").toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>Number(linked.has(b.id))-Number(linked.has(a.id)))??[];
  return <div className={styles.panel} aria-busy={busy}>
    {error?<p role="alert">{error} <button type="button" onClick={()=>void run()}>Refresh</button></p>:null}
    {!data?busy?"Loading…":null:edit?<DefinitionForm editing={edit} busy={busy} holder={!!holder} cancel={()=>setEdit(null)} save={fields=>void run(edit==="new"?{action:"create",fields}:{action:"edit",id:edit.id,version:edit.version,fields})}/>:<>
      <div className={styles.row}><label>Find in this world<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <button type="button" disabled={busy} onClick={()=>setEdit("new")}>{holder?"Create & link":"New definition"}</button></div>
      {!matches.length?<p>{query?"No matches.":"Create a reusable spell, item or ability."}</p>:null}
      {matches.map(d=>{
        const use=linked.get(d.id),expression=use?.override_roll||d.expression;
        return <article key={d.id}><strong>{d.name} · {d.kind}</strong>
          <p>{d.description}</p>
          {use?<UseForm key={use.id+":"+use.version} use={use} busy={busy} run={run}/>:null}
          <div className={styles.row}>
            {expression&&use&&onRoll?<><button type="button" disabled={busy} onClick={async()=>{
              setBusy(true);
              try {setRolled({id:use.id,text:await onRoll(expression)})}
              finally {setBusy(false)}
            }}>Roll {expression}</button>
            {rolled?.id===use.id&&<output style={{display:"block",overflowWrap:"anywhere"}}>{rolled.text}</output>}</>:<span>{expression}</span>}
            {holder&&!use?<button type="button" disabled={busy} onClick={()=>void run({action:"link",id:d.id})}>Link</button>:null}
            <button type="button" disabled={busy} onClick={()=>setEdit(d)}>Edit shared ({d.holders.length})</button>
          </div>
        </article>;
      })}
    </>}
  </div>;
}

function DefinitionForm({editing,holder,busy,cancel,save}:{editing:Definition|"new";holder:boolean;busy:boolean;cancel:()=>void;save:(fields:DefinitionFields)=>void}){
  const original=editing==="new"?null:editing;
  const [fields,set]=useState<DefinitionFields>(original??{kind:"spell",name:"",description:"",expression:""});
  return <form onSubmit={event=>{event.preventDefault();event.stopPropagation();save(fields);}}>
    {original?<p>Changing {original.name} affects {original.holders.join(", ")||"no current holders"}. Local rolls and counters stay in place.</p>:null}
    <label>Name<input required maxLength={120} value={fields.name} onChange={e=>set({...fields,name:e.target.value})}/></label>
    <label>Type<select value={fields.kind} onChange={e=>set({...fields,kind:e.target.value as DefinitionFields["kind"]})}>
      <option value="spell">Spell</option><option value="equipment">Equipment</option><option value="ability">Ability</option></select></label>
    <label>Rules<textarea maxLength={5000} value={fields.description} onChange={e=>set({...fields,description:e.target.value})}/></label>
    <label>Default roll (optional)<input placeholder="2d6 + 3" maxLength={128} value={fields.expression} onChange={e=>set({...fields,expression:e.target.value})}/></label>
    <div className={styles.row}><button type="submit" disabled={busy}>{original?"Save shared changes":holder?"Create & link":"Create"}</button><button type="button" onClick={cancel}>Cancel</button></div>
  </form>;
}

function UseForm({use,busy,run}:{use:Use;busy:boolean;run:(command:Command)=>Promise<void>}){
  const [local,set]=useState(use);
  return <form onSubmit={event=>{event.preventDefault();event.stopPropagation();void run({action:"update",use:local});}}>
    <div className={styles.row}>{(["quantity","spent"] as const).map(key=><label key={key}>{key==="spent"?"Charges spent":"Quantity"}
      <input type="number" min={0} max={99999} required value={local[key]} onChange={e=>set({...local,[key]:e.target.valueAsNumber})}/></label>)}</div>
    <label>Roll for this holder<input placeholder="Use default" maxLength={128} value={local.override_roll} onChange={e=>set({...local,override_roll:e.target.value})}/></label>
    <div className={styles.row}><button type="submit" disabled={busy||local===use}>Save for holder</button>
      <button type="button" disabled={busy} onClick={()=>void run({action:"unlink",use})}>Unlink</button></div>
  </form>;
}
