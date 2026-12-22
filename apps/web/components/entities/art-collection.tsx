"use client";
import {useEffect,useState} from "react";
import {artFields,thumbnail,type Asset} from "@/lib/art/media";

export function ArtWorker(){
  useEffect(()=>{
    let active=true,timer:number;
    let lastCleanup=0,waiting=true;
    async function next(clean=false){
      waiting=false;
      if(clean)lastCleanup=Date.now();
      let delay=60000;
      try{
        const r=await fetch("/api/art?work=1"+(clean?"&clean=1":""),{method:"POST"});
        if(r.ok&&(await r.json()).processed){
          window.dispatchEvent(new Event("relic:art"));
          delay=1000;
        }
      }catch{/* Pending work stays in the world until the next visit. */}
      waiting=true;
      if(active)timer=window.setTimeout(()=>void next(Date.now()-lastCleanup>3600000),delay);
    }
    timer=window.setTimeout(()=>void next(true),1000);
    // Someone just asked for a picture: start on it now rather than at the next look.
    const wake=()=>{if(waiting){clearTimeout(timer);void next();}};
    window.addEventListener("relic:paint",wake);
    return ()=>{active=false;clearTimeout(timer);window.removeEventListener("relic:paint",wake)};
  },[]);
  return null;
}

/** Where the picture on a card came from, and the exact words that were sent for it. */
export function PaintedFrom({src}:{src:string}){
  const id=/^\/api\/art\?id=([\da-f-]{36})/.exec(src)?.[1];
  const [prompt,setPrompt]=useState<string|null>(null);
  useEffect(()=>{
    setPrompt(null);
    if(!id)return;
    const controller=new AbortController();
    void fetch("/api/art?about="+id,{signal:controller.signal}).then(async r=>{if(r.ok)setPrompt((await r.json()).prompt??null);}).catch(()=>{});
    return ()=>controller.abort();
  },[id]);
  return prompt?<details><summary>How this was painted</summary><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{prompt}</p><p><a href="/settings">Change the picture style</a></p></details>:null;
}

type Job={id:string;description:string;status:string;message?:string;asset_id?:string};
export function ArtCollection({attach,existing}:{attach:(fields:Record<string,string>)=>void;existing:boolean}){
  const [assets,setAssets]=useState<Asset[]>([]);
  const [jobs,setJobs]=useState<Job[]>([]);
  const [file,setFile]=useState<File>();
  const [description,setDescription]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [query,setQuery]=useState("");
  const [open,setOpen]=useState(false);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    const refresh=()=>setRevision(v=>v+1);
    const timer=setTimeout(()=>void fetch("/api/art?q="+encodeURIComponent(query),{signal:controller.signal})
      .then(async r=>{
        if(!r.ok)throw Error();
        const data=await r.json();setError("");setAssets(data.assets);setJobs(data.enabled?data.jobs:[]);
      }).catch(()=>{if(!controller.signal.aborted)setError("Open a private world to use saved artwork.")}),200);
    window.addEventListener("relic:art",refresh);
    return ()=>{controller.abort();clearTimeout(timer);window.removeEventListener("relic:art",refresh)};
  },[open,query,revision]);
  function choose(asset:Asset){
    if(existing&&!window.confirm("Replace the current image with this artwork?"))return;
    attach(artFields(asset));setOpen(false);
  }
  async function upload(){
    if(!file||!description.trim())return;
    setBusy(true);setError("");
    try{
      const r=await fetch("/api/art",{method:"POST",headers:{"x-description":encodeURIComponent(description.trim())},body:file});
      if(!r.ok)throw Error();
      const asset=await r.json();
      setRevision(n=>n+1);choose(asset);setFile(undefined);setDescription("");
    }catch{setError("Couldn’t upload. Use a still JPG, PNG or WebP up to 12 MB.")}
    finally{setBusy(false)}
  }
  return <details open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Upload or choose world artwork</summary>
    <label>Image file<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setFile(e.target.files?.[0])}/></label>
    <label>Describe the artwork<input maxLength={500} value={description} onChange={e=>setDescription(e.target.value)}/></label>
    <button type="button" disabled={busy||!file||!description.trim()} onClick={()=>void upload()}>{busy?"Uploading…":"Upload and use"}</button>
    <label>Find artwork<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    {error&&<p role="alert">{error}</p>}
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(105px,1fr))",gap:8,maxHeight:320,overflow:"auto"}}>
      {assets.map(a=><button type="button" key={a.id} style={{overflowWrap:"anywhere"}} onClick={()=>choose(a)}>
        <img src={thumbnail(artFields(a).image)} alt={a.description} loading="lazy" style={{width:"100%",aspectRatio:"1",objectFit:"cover"}}/>
        {a.description} · {a.origin}
      </button>)}
    </div>
    {jobs.length>0&&<details><summary>Artwork requests</summary>
      <p>Unused generated candidates expire after 30 days. Choose a candidate above to keep it.</p>
      {jobs.map(job=><p key={job.id}>{job.description} · {job.status} {job.message}
        {["failed","paused"].includes(job.status)&&<button type="button" onClick={async()=>{
          if(!window.confirm("Retry this artwork? A new request can incur a charge."))return;
          const r=await fetch("/api/art?retry="+job.id,{method:"POST"});
          if(r.ok)setRevision(n=>n+1);else setError("Could not retry artwork.");
        }}>Retry</button>}</p>)}
    </details>}
  </details>;
}
