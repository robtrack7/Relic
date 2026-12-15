"use client";
import {useState} from "react";
import type {SagaConflict} from "@/lib/librarian/model";

type Data=Record<string,unknown>;
function Fields({values,change}:{values:Data;change?:(next:Data)=>void}){
  return <>{Object.entries(values).map(([key,value])=>{
    const title=key.charAt(0).toUpperCase()+key.slice(1);
    if(Array.isArray(value))return <details key={key}>
      <summary>{title} · {value.length}</summary>
      {value.map((item,i)=>{
        const patch=(v:unknown)=>change?.({...values,[key]:value.map((old,j)=>i===j?v:old)});
        if(item&&typeof item==="object")return <details key={i} style={{marginInlineStart:8}}>
          <summary>{String(item.title??item.name??item.label??i+1)}</summary>
          <Fields values={item} change={change?patch:undefined}/>
        </details>;
        if(key==="subjects"||!change)return <p key={i}>{String(item)}</p>;
        return <label key={i}>{title} {i+1}<textarea rows={2} style={{width:"100%"}} value={String(item)} onChange={e=>patch(e.target.value)}/></label>;
      })}
    </details>;
    if(value&&typeof value==="object")return <details key={key}><summary>{title}</summary><Fields values={value as Data} change={change?child=>change({...values,[key]:child}):undefined}/></details>;
    if(change&&typeof value==="string"&&["title","premise","session","narrative","notes","roleplay","goals","purpose","question","body","description"].includes(key))
      return <label key={key} style={{display:"grid",gap:4,marginBottom:6}}>{title}<textarea rows={value.length>64?4:2} required style={{minWidth:0,width:"100%",resize:"vertical"}} value={value} onChange={e=>change({...values,[key]:e.target.value})}/></label>;
    return <p key={key}><strong>{title}</strong> {String(value)}</p>;
  })}</>;
}

export function ResolveName({conflict,resolve}:{conflict:SagaConflict;resolve:(draft:Data)=>Promise<void>}){
  const [rename,setRename]=useState("");
  const [saving,setSaving]=useState(false);
  async function choose(value:Data){
    setSaving(true);
    try{await resolve({name:conflict.name,...value})}finally{setSaving(false)}
  }
  return <fieldset disabled={saving} style={{minWidth:0,display:"grid",gap:8}}>
    <legend>Resolve {conflict.name}</legend>
    {conflict.matches.length>0&&<p>Link an existing record to keep its narrative and mechanics. The proposed replacement will be discarded.</p>}
    {conflict.matches.map(m=><button key={m.id} type="button" onClick={()=>void choose({reuse:m.id})}
      style={{whiteSpace:"normal",overflowWrap:"anywhere",textAlign:"left"}}>
      Link {conflict.name} · {m.id.slice(0,8)}<br/>{m.description}
    </button>)}
    <label>New draft name<input maxLength={120} value={rename} onChange={e=>setRename(e.target.value)} style={{width:"100%"}}/></label>
    <button type="button" disabled={!rename.trim()||rename.trim().toLowerCase()===conflict.name.toLowerCase()}
      onClick={()=>void choose({rename})}>Rename draft and links</button>
  </fieldset>;
}

export function SagaPreview({proposal,apply}:{proposal:Data;apply?:(draft:Data)=>Promise<void>}){
  const [draft,setDraft]=useState(proposal);
  const [saving,setSaving]=useState(false);
  return <div>
    <Fields values={draft} change={apply&&!saving?setDraft:undefined}/>
    {apply?<button type="button" disabled={saving} onClick={async()=>{
      setSaving(true);
      try{await apply(draft)}finally{setSaving(false)}
    }}>{saving?"Saving…":"Apply campaign"}</button>:null}
  </div>;
}
