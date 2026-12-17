"use client";
import {useState} from "react";
import {wordingLimit} from "@/lib/librarian/saga-wording";
import {ProposalActions} from "./proposal-actions";
import type {SagaConflict} from "@/lib/librarian/model";

type Data=Record<string,unknown>;
type SessionProps={sessionLabels?:readonly string[]};
function Fields({values,change,root=false,sessionLabels}:SessionProps&{values:Data;root?:boolean;change?:(next:Data)=>void}){
  return <>{Object.entries(values).map(([key,value])=>{
    const limit=wordingLimit(key,!!sessionLabels,root);
    const title=root&&key==="title"?(sessionLabels?"Session title":"Campaign title"):root&&key==="session"?"Session title":key.charAt(0).toUpperCase()+key.slice(1);
    const display=(v:unknown)=>sessionLabels&&(key==="place"||key==="subjects")&&typeof v==="number"
      ?sessionLabels[v-1]??"Unknown reference":String(v);
    if(Array.isArray(value))return <details key={key}>
      <summary>{title} · {value.length}</summary>
      {value.map((item,i)=>{
        const patch=(v:unknown)=>change?.({...values,[key]:value.map((old,j)=>i===j?v:old)});
        if(item&&typeof item==="object")return <details key={i} style={{marginInlineStart:8}}>
          <summary>{String(item.title??item.name??item.label??(key==="beats"?"Beat "+(i+1):i+1))}</summary>
          <Fields sessionLabels={sessionLabels} values={item} change={change?patch:undefined}/>
        </details>;
        if(!limit||!change)return <p key={i}>{display(item)}</p>;
        return <label key={i}>{title} {i+1}<textarea maxLength={limit} required rows={2} style={{width:"100%"}} value={String(item)} onChange={e=>patch(e.target.value)}/></label>;
      })}
    </details>;
    if(value&&typeof value==="object")return <details key={key}><summary>{title}</summary><Fields sessionLabels={sessionLabels} values={value as Data} change={change?child=>change({...values,[key]:child}):undefined}/></details>;
    if(change&&typeof value==="string"&&limit)
      return <label key={key} style={{display:"grid",gap:4,marginBottom:6}}>{title}<textarea maxLength={limit} rows={value.length>64?4:2} required style={{minWidth:0,width:"100%",resize:"vertical"}} value={value} onChange={e=>change({...values,[key]:e.target.value})}/></label>;
    return <p key={key}><strong>{title}</strong> {display(value)}</p>;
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

export function SagaPreview({proposal,apply,reject,inkByDefault=true,sessionLabels}:SessionProps&{
  proposal:Data;
  /** Present while the proposal is pending. Accepts the edited draft. */
  apply?:(draft:Data,ink:boolean)=>Promise<void>;
  reject?:()=>Promise<void>;
  inkByDefault?:boolean;
}){
  const [draft,setDraft]=useState(proposal);
  return <div>
    <Fields root sessionLabels={sessionLabels} values={draft} change={apply?setDraft:undefined}/>
    {apply&&reject?<ProposalActions operation={sessionLabels?"prepare_session":"build_saga"} inkByDefault={inkByDefault}
      accept={ink=>apply(draft,ink)} reject={reject}/>:null}
  </div>;
}
