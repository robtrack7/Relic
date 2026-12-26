"use client";
import type {PitchView} from "@/lib/librarian/campaign/store";
import {Button} from "@/components/ui/control";
import styles from "./pitches.module.css";

type Pitch=PitchView["pitches"][number];
function Card({pitch,onPick}:{pitch:Pitch;onPick:()=>void}){
  return <li className={styles.pitch}>
    <h3>{pitch.title}</h3>
    <p>{pitch.truth}</p>
    {pitch.wants?<p>{pitch.wants}</p>:null}
    {pitch.play?<p><strong>At the table</strong> {pitch.play}</p>:null}
    <Button variant="secondary" density="compact" aria-label={`Start from “${pitch.title}”`} onClick={onPick}>Start from this</Button>
  </li>;
}
/** Ideas for a campaign, waiting for one to be chosen. Anything else is said in the chat, as usual. */
export function Pitches({campaign,onSay}:{campaign:PitchView;onSay:(words:string)=>void}){
  const latest=Math.max(...campaign.pitches.map(p=>p.round)),now=campaign.pitches.filter(p=>p.round===latest),earlier=campaign.pitches.filter(p=>p.round!==latest);
  const list=(pitches:readonly Pitch[],label:string)=><ul className={styles.pitches} aria-label={label}>{pitches.map(p=><Card key={p.title} pitch={p} onPick={()=>onSay(`Start from “${p.title}”`)}/>)}</ul>;
  return <section data-offer className={styles.offer} aria-label="Campaign ideas">
    {list(now,"Ideas")}
    <div className={styles.foot}><Button variant="quiet" density="compact" onClick={()=>onSay("More ideas")}>More ideas</Button></div>
    {earlier.length?<details className={styles.earlier}><summary>Earlier ideas ({earlier.length})</summary>{list(earlier,"Earlier ideas")}</details>:null}
  </section>;
}
