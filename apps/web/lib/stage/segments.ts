import {openDatabase} from "./audio-recorder";

type Clip={offset:number;id:string;hash:string;duration:number;done:boolean};
export type Manifest={key:string;started:number;cloud:boolean;preserve:boolean;sealed:boolean;days?:number;expires?:number;clips:Clip[];commands:number[][]};
type Change=(row:Manifest,tx:IDBTransaction)=>void;
export function canExpire(row:Manifest,now:number){
  return row.sealed&&!row.preserve&&row.expires!==undefined&&row.expires<=now&&row.clips.length>0&&row.clips.every(c=>c.done);
}
async function transaction<T>(run:(tx:IDBTransaction,finish:(data:T)=>void)=>void){
  const db=await openDatabase();
  try{return await new Promise<T>((resolve,reject)=>{
    const tx=db.transaction(["manifests","clips","chunks"],"readwrite");
    let result:T;
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject(tx.error??new Error("That recording could not be found."));
    run(tx,value=>{result=value});
  })}finally{db.close()}
}
export function manifest(key:string,change?:Change,create=false){
  return transaction<Manifest|undefined>((tx,finish)=>{
    const store=tx.objectStore("manifests");
    const get=store.get(key);
    get.onsuccess=()=>{
      const row:Manifest|undefined=get.result??(create?{key,started:Date.now(),cloud:true,preserve:false,sealed:false,clips:[],commands:[]}:undefined);
      if(row&&change){change(row,tx);store.put(row)}
      finish(row);
    };
  });
}
export async function expireAudio(only?:ReadonlySet<string>){
  const removed=await transaction<string[]>((tx,finish)=>{
    const all=tx.objectStore("manifests").getAll();
    all.onsuccess=()=>{
      const keys:string[]=[];
      for(const row of all.result as Manifest[])if((!only||only.has(row.key))&&canExpire(row,Date.now())){
        tx.objectStore("manifests").delete(row.key);
        for(const name of ["clips","chunks"])tx.objectStore(name).delete(IDBKeyRange.bound([row.key,0],[row.key,Infinity]));
        keys.push(row.key);
      }
      finish(keys);
    };
  });
  for(const key of removed)window.dispatchEvent(new CustomEvent("relic:recording-deleted",{detail:key}));
}
async function digest(blob:Blob){
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),v=>v.toString(16).padStart(2,"0")).join("");
}
export async function saveClip(key:string,blob:Blob,offset:number){
  const hash=await digest(blob);
  await manifest(key,(row,tx)=>{
    row.clips.push({id:crypto.randomUUID(),offset,hash,duration:(blob.size-44)/32,done:false});
    tx.objectStore("clips").add({key,offset,blob});
  });
}
export async function upload(key:string,signal:AbortSignal,progress:(text:string)=>void,send:typeof fetch=fetch,
  confirmRetry?:(offset:number)=>boolean){
  if(signal.aborted)return;
  const row=await manifest(key);
  if(!row?.cloud)return;
  const queue=row.clips.slice();
  while(queue.length){
    const clip=queue.shift()!;
    if(clip.done)continue;
    const blob=await transaction<Blob>((tx,finish)=>{
      const get=tx.objectStore("clips").get([key,clip.offset]);
      get.onsuccess=()=>finish(get.result?.blob);
    });
    if(!blob||await digest(blob)!==clip.hash)throw new Error("Local clip missing or damaged.");
    const latest=await manifest(key);
    if(!latest?.cloud||signal.aborted)return;
    const pending=latest.clips.find(c=>c.id===clip.id);
    if(!pending||pending.done)continue;
    const url=new URLSearchParams({recording:key.split("/")[1]!,id:clip.id,offset:String(clip.offset)});
    const res=await send("/api/voice?"+url,{method:"POST",headers:{"x-relic-consent":"openai-session"},body:blob,signal});
    const result=await res.json();
    if(!res.ok){
      const approved=result.confirmRetry===true&&!signal.aborted&&confirmRetry?.(clip.offset);
      if(result.retry||approved){
        const replacement=crypto.randomUUID();
        const updated=await manifest(key,m=>{
          const c=m.clips.find(c=>c.id===clip.id);
          if(c&&!c.done&&m.cloud&&!signal.aborted)c.id=replacement;
        });
        if(approved){
          const retry=updated?.clips.find(c=>c.id===replacement);
          if(!retry)return;
          queue.unshift(retry);
          continue;
        }
      }
      throw new Error(result.message);
    }
    await manifest(key,(m,tx)=>{
      const c=m.clips.find(c=>c.id===clip.id);
      if(!c)return;
      c.done=true;
      tx.objectStore("clips").delete([key,c.offset]);
      m.days=result.days;
      if(m.sealed&&m.clips.every(c=>c.done)&&result.days>0)m.expires??=Date.now()+result.days*86400000;
    });
    progress("Transcribed through "+Math.floor((clip.offset+clip.duration)/1000)+"s");
    window.dispatchEvent(new Event("relic:transcribed"));
  }
}
