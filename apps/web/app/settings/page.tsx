import {redirect} from "next/navigation";
import type {Sql} from "postgres";
import {currentWorld} from "@/lib/world/store";
import {db} from "@/lib/world/db";
import {dollars,parseLimit,categories, type Limits, settings, ledger, totals} from "@/lib/librarian/budget";
import {PictureStyleFields} from "@/components/settings/picture-style";
import {styleOf} from "@/lib/art/template";
import styles from "../worlds/worlds.module.css";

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
  const global=limits(form,"global"), campaign=limits(form,"campaign");
  const changed=await db().begin(async tx=>{
    const row=await settings(tx as unknown as Sql,world,true);
    if(!row||row.version!==Number(form.get("version"))) return false;
    await tx`update ai_workspaces set limits=${tx.json(global)},version=version+1 where id=${row.id}`;
    await tx`insert into ai_world_settings(world_id,limits,art,retention_days,accept_ink,picture) values(${world},${tx.json(campaign)},${art},${days},${acceptInk},${tx.json(picture)})
      on conflict(world_id) do update set limits=excluded.limits,art=excluded.art,retention_days=excluded.retention_days,accept_ink=excluded.accept_ink,picture=excluded.picture`;
    return true;
  });
  redirect("/settings?status="+(changed?"saved":"stale"));
}
export default async function Page({searchParams}:{searchParams:Promise<{status?:string}>}){
 const world=await currentWorld(), row=await settings(db(),world);
 const status=(await searchParams).status;
 if(!row) return <main className={styles.library}><a href="/worlds">Your worlds</a><p>Paid tools require a private workspace. Development worlds have no spending account.</p></main>;
 const rows=await ledger(db(),row.id);
 return <main className={styles.library}>
 <a href="/">← Desk</a><h1>AI usage and settings</h1>
 <p>Monthly limits in USD reset on the first day of the month (UTC). Leave a limit blank for no cap. Enter zero to pause paid requests. Reserved funds include unconfirmed charges. Estimates use configured rates.</p>
 {status && <p role="status">{status==="saved"?"Settings saved.":status==="stale"?"Settings changed elsewhere. Check the values and try again.":"Check the active world and values."}</p>}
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
 <label><input type="checkbox" name="acceptInk" defaultChecked={row.acceptInk}/> Accepting Librarian work marks it as Ink</label>
 <p>Turn this off to accept Librarian work in Pencil. Review then also offers Accept as Ink.</p>
 <label>Automatic artwork <select name="art" defaultValue={row.art}>
 <option value="selective">Prioritize important objects</option><option value="all">Every eligible new object</option><option value="off">Off</option></select></label>
 <p>When enabled on the server, automatic artwork sends the name, type and description of a new record to OpenAI, never your notes. Selective covers characters and places. All also includes artifacts and factions. Unused generated candidates expire after 30 days. Choose Off to stop new requests.</p>
 <PictureStyleFields saved={styleOf(row.picture)}/>
 <div><label>Delete audio after transcription (days) <input name="days" type="number" min={1} max={3650} required defaultValue={row.days}/></label></div>
 <p>Pending and preserved recordings are exempt. Transcripts remain searchable.</p>
 <button type="submit">Save settings</button></form></main>;
}
