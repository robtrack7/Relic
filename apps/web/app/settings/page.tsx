import {redirect} from "next/navigation";
import type {Sql} from "postgres";
import {currentWorld} from "@/lib/world/store";
import {db} from "@/lib/world/db";
import {dollars,parseLimit,categories, type Limits, settings, ledger, totals} from "@/lib/librarian/budget";
import {PictureStyleFields} from "@/components/settings/picture-style";
import {hasUploads,styleFor} from "@/lib/art/match";
import {styleOf} from "@/lib/art/template";
import styles from "../worlds/worlds.module.css";
import own from "./settings.module.css";

const labels={total:"All AI work",assistant:"Librarian",art:"Artwork",speech:"Voice commands",recap:"Settlement",transcript:"Transcription"};
function limits(form:FormData,scope:string){
  const values:Limits={};
  for(const key of categories){
    const raw=form.get(scope+key);
    if(raw==="") continue;
    const limit=typeof raw==="string"?parseLimit(raw):null;
    if(limit===null)redirect("/settings?status=invalid");
    values[key]=limit;
  }
  return values;
}
async function update(form:FormData){
  "use server";
  const world=await currentWorld();
  const days=Number(form.get("days")), art=String(form.get("art")), acceptInk=form.get("acceptInk")==="on";
  if(world!==form.get("world")||!Number.isInteger(days)||days<1||days>3650||!["selective","all","off"].includes(art)) redirect("/settings?status=invalid");
  const said=(key:string)=>{const value=form.get("picture."+key);return typeof value==="string"?value:undefined;};
  const picture=styleOf({on:form.get("picture.on")==="on",preset:said("preset"),look:said("look"),palette:said("palette"),avoid:said("avoid")});
  const uploads=await hasUploads(db(),world);
  const global=limits(form,"global"), campaign=limits(form,"campaign");
  const changed=await db().begin(async tx=>{
    const row=await settings(tx as unknown as Sql,world,true);
    if(!row||row.version!==Number(form.get("version"))) return false;
    await tx`update ai_workspaces set limits=${tx.json(global)},version=version+1 where id=${row.id}`;
    // Left as it was, it stays unchosen, so pictures added later can still set the look.
    const chosen=row.picture||(Object.entries(styleFor(null,uploads)) as [keyof typeof picture,unknown][]).some(([key,value])=>picture[key]!==value)?tx.json(picture):null;
    await tx`insert into ai_world_settings(world_id,limits,art,retention_days,accept_ink,picture) values(${world},${tx.json(campaign)},${art},${days},${acceptInk},${chosen})
      on conflict(world_id) do update set limits=excluded.limits,art=excluded.art,retention_days=excluded.retention_days,accept_ink=excluded.accept_ink,picture=excluded.picture`;
    return true;
  });
  redirect("/settings?status="+(changed?"saved":"stale"));
}
export default async function Page({searchParams}:{searchParams:Promise<{status?:string}>}){
 const world=await currentWorld(), row=await settings(db(),world);
 const status=(await searchParams).status;
 if(!row) return <main className={styles.library}><a href="/worlds">Your worlds</a><p>Paid tools work only in a world of your own. This one is a sample.</p></main>;
 const rows=await ledger(db(),row.id),uploads=await hasUploads(db(),world);
 return <main className={`${styles.library} ${own.page}`}>
 <a href="/" className={own.back}>← Desk</a><h1>AI usage and settings</h1>
 <p>Limits are in US dollars and start over on the first of each month (UTC). Leave one blank for no limit, or enter zero to pause. “Reserved” is for requests still running or not yet billed. Amounts are estimates.</p>
 <form action={update}>
 <input type="hidden" name="world" value={world}/><input type="hidden" name="version" value={row.version}/>
 {(["global","campaign"] as const).map(scope=><section key={scope}>
 <h2>{scope==="global"?"All worlds":"Current world"}</h2>
 {categories.map(key=>{
  const {used,held}=totals(rows,scope==="global"?undefined:world,key);
  const cap=row[scope][key];
  return <div key={key} style={{alignItems:"center",justifyContent:"space-between"}}>
  <label htmlFor={scope+key}>{labels[key]}<br/><small>{dollars(used)} used · {dollars(held)} reserved · {cap===undefined?"No limit":dollars(Math.max(0,cap-used-held))+" remaining"}</small></label>
  <input style={{maxWidth:140}} type="number" step="0.01" min={0} max={999999} placeholder="No limit" id={scope+key} name={scope+key} defaultValue={cap===undefined?"":dollars(cap).slice(1)}/>
  </div>;
 })}</section>)}
 <h2>Campaign preferences</h2>
 <label><input type="checkbox" name="acceptInk" defaultChecked={row.acceptInk}/> What I accept from the Librarian goes in as ink</label>
 <p>When this is off, it goes in as pencil and you can choose ink each time.</p>
 <label>Automatic artwork <select name="art" defaultValue={row.art}>
 <option value="selective">Characters and places</option><option value="all">Artifacts and factions too</option><option value="off">Off</option></select></label>
 <p>New cards get a picture on their own. Their name, kind and description go to OpenAI; your notes never do. If the style is “From your pictures”, some of the pictures you added go once too, so their look can be matched. Pictures you don’t use are deleted after 30 days.</p>
 <PictureStyleFields key={JSON.stringify(row.picture)} saved={styleFor(row.picture,uploads)} uploads={uploads}/>
 <div><label>Delete audio after transcription (days) <input name="days" type="number" min={1} max={3650} required defaultValue={row.days}/></label></div>
 <p>Recordings you chose to keep, or that are not transcribed yet, stay. Transcripts always do.</p>
 <div className={own.save}><button type="submit">Save settings</button>
 {status && <p role="status">{status==="saved"?"Settings saved.":status==="stale"?"Settings changed elsewhere. Check the values and try again.":"Check the amounts and try again."}</p>}</div></form></main>;
}
