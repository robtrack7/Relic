"use client";
import {useEffect,useState,useRef} from "react";
import {expireAudio,manifest,upload,type Manifest} from "@/lib/stage/segments";

export function Expiry(){
  useEffect(()=>{
    const check=()=>void expireAudio().catch(()=>{});
    check();
    const interval=setInterval(check,3600000);
    window.addEventListener("online",check);
    return ()=>{clearInterval(interval);window.removeEventListener("online",check)};
  },[]);
  return null;
}

export function Recovery({id}:{id:string}){
  const [row,setRow]=useState<Manifest>();
  const [message,setMessage]=useState("");
  const active=useRef<AbortController|null>(null);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const refresh=()=>void manifest(id).then(setRow).catch(()=>{});
    refresh();
    window.addEventListener("relic:transcribed",refresh);
    return ()=>{active.current?.abort();window.removeEventListener("relic:transcribed",refresh)};
  },[id]);
  async function resume(){
    if(!window.confirm("Does everyone agree to send the remaining clips via Relic to OpenAI for transcription and speaker labels?"))return;
    const controller=new AbortController();
    active.current=controller;
    setBusy(true);
    try{
      await manifest(id,m=>{m.cloud=true});
      await upload(id,controller.signal,setMessage,fetch,offset=>window.confirm(
        `The clip at ${Math.floor(offset/1000)}s has no saved transcript. The previous attempt may have been charged. Retry with a possible second charge against your AI budget?`
      ));
      setRow(await manifest(id));
    }catch(e){setMessage(controller.signal.aborted?"Paused.":e instanceof Error?e.message:"Upload failed.")}
    finally{setBusy(false)}
  }
  if(!row)return null;
  const pending=row.clips.filter(c=>!c.done);
  const last=row.clips.filter(c=>c.done).at(-1);
  return <div>
    <p>{last?"Transcribed through "+Math.floor((last.offset+last.duration)/1000)+"s · ":""}{pending.length?pending.length+(pending.length===1?" clip":" clips")+" still to send":"All sent"}{row.commands.length?" · "+row.commands.length+(row.commands.length===1?" Librarian request":" Librarian requests")+" left out":""}</p>
    {row.expires&&!row.preserve?<p>Audio is deleted on {new Date(row.expires).toLocaleDateString()}</p>:<p>Audio is kept on this device</p>}
    <label><input type="checkbox" checked={row.preserve} onChange={()=>void manifest(id,m=>{m.preserve=!m.preserve}).then(setRow).catch(()=>setMessage("That could not be changed."))}/> Keep the audio</label>
    {busy?<button type="button" onClick={()=>{active.current?.abort();void manifest(id,m=>{m.cloud=false})}}>Pause uploads</button>:pending.length?<button type="button" onClick={()=>void resume()}>Resume with OpenAI</button>:null}
    <p role="status">{message}</p>
  </div>;
}

type Segment={id:string;position_ms:number;started_at:string;/** False when a pasted transcript gave no times. */timed:boolean;/** The file it came from. Null for a recording. */imported:string|null;revision:number;passages:{start:number;end:number;speaker:string;text:string}[]};
export function Transcripts({sessionId}:{sessionId:string}){
  const [rows,setRows]=useState<Segment[]>([]);
  const [q,setQ]=useState("");
  const [version,setVersion]=useState(0);
  const [error,setError]=useState("");
  useEffect(()=>{
    const refresh=()=>setVersion(v=>v+1);
    window.addEventListener("relic:transcribed",refresh);
    return ()=>window.removeEventListener("relic:transcribed",refresh);
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>void fetch("/api/voice?"+new URLSearchParams({session:sessionId,q}),{signal:controller.signal})
    .then(async r=>{if(r.ok)setRows(await r.json())}).catch(()=>{}),250);
    return ()=>{clearTimeout(timer);controller.abort()};
  },[sessionId,q,version]);
  if(!rows.length&&!q)return null;
  return <details><summary>Session transcript</summary>
    <p>{rows.some(r=>r.imported===null)?"Speaker labels restart with each recorded clip. ":""}Transcripts get things wrong, so check anything that matters.</p>
    <input aria-label="Search transcript" placeholder="Search transcript" value={q} onChange={e=>setQ(e.target.value)}/>
    {error?<p role="alert">{error}</p>:null}
    {rows.map(row=><div key={row.id}>
      {row.passages.map((p,index)=>{
        const anchor="passage-"+row.id+"-"+index;
        const into=Math.floor(row.position_ms/1000+p.start),two=(n:number)=>String(n).padStart(2,"0");
        // A file's times count from its own start. A recording's are the clock on the wall.
        const time=!row.timed?"Link":row.imported!==null?[Math.floor(into/3600),Math.floor(into/60)%60,into%60].map(two).join(":"):new Date(Date.parse(row.started_at)+row.position_ms+p.start*1000).toLocaleTimeString();
        return <div key={anchor+row.revision} id={anchor} style={{overflowWrap:"anywhere",paddingBlock:6}}>
          <a href={"#"+anchor}>{time}</a> <b>{p.speaker}</b> {p.text}
          <details><summary>Correct passage</summary>
          <form onSubmit={async e=>{
            e.preventDefault();
            const fields=new FormData(e.currentTarget);
            try{
              const res=await fetch("/api/voice",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({id:row.id,index,revision:row.revision,...Object.fromEntries(fields)})});
              if(!res.ok)throw new Error((await res.json()).message);
              setError("");setVersion(v=>v+1);
            }catch(err){setError(err instanceof Error?err.message:"Could not save correction.")}
          }}>
          <input name="speaker" aria-label="Speaker" required defaultValue={p.speaker}/>
          <textarea name="text" aria-label="Passage" required style={{width:"100%"}} defaultValue={p.text}/>
          <button type="submit">Save correction</button></form></details>
        </div>;
      })}
    </div>)}
  </details>;
}
