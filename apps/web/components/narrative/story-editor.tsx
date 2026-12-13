"use client";
import {HistoryEditor} from "./history-editor";
import {useState} from "react";
import type {Saga} from "@/lib/narrative/model";
import type {Draft} from "@/lib/narrative/author";
import type {Planning} from "./thread-editor";
import {Button} from "@/components/ui/control";
import styles from "./narrative.module.css";

export type StoryTool="Select"|"Create"|"Compose"|"Connect"|"Threads";
export function StoryEditor({planning,saga,tool,selected,pick}:{planning:Planning;saga:Saga;tool:StoryTool;selected:string;pick:(id:string)=>void}){
  const items=planning.items??[];
  const current=items.find(i=>i.id===selected);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [review,setReview]=useState(false);
  const [draft,setDraft]=useState<Draft>(()=>current?{
    ...current,participants:(current.metadata.participants??[]) as string[],follows:(current.metadata.follows??[]) as string[]
  }:{kind:"beat",title:"",summary:"",storyOrder:saga.now.order+1,arcId:null,threadIds:[],participants:[],follows:[]});
  const change=(patch:Partial<Draft>)=>{setReview(false);setDraft(old=>({...old,...patch}));};
  async function save(patch:Partial<Draft>={}){
    if(busy||!planning.saveStory)return;
    if(!patch.retire&&!patch.undo&&draft.kind!=="arc"&&draft.storyOrder<=saga.now.order&&!review){setReview(true);return;}
    setBusy(true);setError("");
    try{
      const saved=await planning.saveStory({...draft,...patch});
      if(!saved)setError("Check for newer edits, missing links or a circular dependency. Unlink dependent items before archiving.");
      else pick(saved.id);
    }catch{setError("Couldn’t save. Your writing is still here.");}
    finally{setBusy(false);}
  }
  const checks=(field:"participants"|"threadIds"|"follows",title:string,choices:{id:string;name:string}[])=>choices.length?<fieldset>
    <legend>{title}</legend>
    {choices.map(c=><label key={c.id}><input type="checkbox" checked={draft[field].includes(c.id)} onChange={e=>change({[field]:e.target.checked?[...draft[field],c.id]:draft[field].filter(id=>id!==c.id)})}/> {c.name}</label>)}
  </fieldset>:null;
  const event=planning.events.find(e=>e.id===selected);
  if(event&&tool!=="Select"&&planning.inspectEvent&&planning.reviseEvent)return <HistoryEditor key={event.id} event={event} close={()=>pick("")} inspectEvent={planning.inspectEvent} reviseEvent={planning.reviseEvent}/>;
  if(tool==="Select"||(!current&&tool!=="Create"))return <section className={styles.threadDialog}>
    <p>Select a story element or choose Create to write one.</p>
    {planning.events.map(e=><button type="button" key={e.id} className={styles.storyRow} onClick={()=>pick(e.id)}><small>Recorded · session {e.session}</small>{e.title}</button>)}
    {items.map(item=><button key={item.id} className={styles.storyRow} onClick={()=>pick(item.id)}>
      <small>{item.kind} · {item.state} · {item.storyOrder}</small>{item.title}
    </button>)}
  </section>;
  return <form className={styles.threadDialog} onSubmit={e=>{e.preventDefault();void save();}}>
    <label>Story element<select disabled={!!current} value={draft.kind} onChange={e=>change({kind:e.target.value as Draft["kind"],arcId:null})}>
      <option value="beat">Beat</option><option value="arc">Campaign arc</option><option value="event">Planned event</option>
    </select></label>
    <label>Title<input required maxLength={180} value={draft.title} onChange={e=>change({title:e.target.value})}/></label>
    {tool!=="Connect"?<>
      <label>What happens?<textarea rows={5} maxLength={12000} value={draft.summary} onChange={e=>change({summary:e.target.value})}/></label>
      <label>Story position · Now is {saga.now.order}<input type="number" required value={Number.isFinite(draft.storyOrder)?draft.storyOrder:""} onChange={e=>change({storyOrder:e.target.valueAsNumber})}/></label>
      <p>Use the same position for simultaneous events.</p>
    </>:null}
    {draft.kind!=="arc"?<label>Arc<select value={draft.arcId??""} onChange={e=>change({arcId:e.target.value||null})}>
      <option value="">Main story</option>{items.filter(i=>i.kind==="arc"&&i.state!=="retired").map(i=><option key={i.id} value={i.id}>{i.title}</option>)}
    </select></label>:null}
    {checks("threadIds","Threads",planning.threads)}
    {checks("follows","Follows",items.filter(i=>i.id!==selected&&i.state!=="retired").map(i=>({id:i.id,name:i.title})))}
    {checks("participants","People and places",saga.objects.filter(o=>["character","place","faction"].includes(o.family)))}
    {review?<p role="alert">This falls at or before Now. Saving keeps it planned. Review actual history in Settlement.</p>:null}
    {error?<p role="alert">{error}</p>:null}
    {current?.state!=="retired"?<Button type="submit" variant="primary" disabled={busy}>{review?"Keep as plan":"Save plan"}</Button>:null}
    {current?<><Button type="button" variant="quiet" disabled={busy} onClick={()=>void save({undo:true})}>Undo last change</Button>
      {current.state!=="retired"?<Button type="button" variant="quiet" disabled={busy} onClick={()=>void save({retire:true})}>Archive</Button>:null}</>:null}
  </form>;
}
