"use client";
import {useState} from "react";
import {FRAMES,FRAME_IDS,LIMITS,PRESETS,PRESET_IDS,picturePrompt,wordingOf,type FrameId,type PictureStyle,type PictureWording,type PresetId} from "@/lib/art/template";
import styles from "./picture-style.module.css";

const EXAMPLE:Record<FrameId,{name:string;show:string}>={
  portrait:{name:"Osric Tarn",show:"A weary bridge warden in a patched blue coat, lantern raised."},
  creature:{name:"Siltback Eel",show:"A river eel as long as a cart, mud and weed along its spine."},
  place:{name:"The Drowned Watermill",show:"A leaning mill, half under water, one window lit."},
  item:{name:"The Toll Ledger",show:"A swollen ledger bound in eel skin, one page torn out."},
  emblem:{name:"The River-Knife Bandits",show:"A hooked boat knife over three waves."},
  map:{name:"The Mill Floor",show:"One large room, a broken millstone, a trapdoor to the cellar."}
};
const PARTS:readonly {key:keyof PictureWording;label:string;hint:string;rows:number}[]=[
  {key:"look",label:"Look",hint:"The medium, the light and the mood",rows:3},
  {key:"palette",label:"Colours",hint:"Optional",rows:2},
  {key:"avoid",label:"Leave out",hint:"Lettering and borders are always left out",rows:2}
];

/** The world's picture style, as fields of the settings form it sits in. */
export function PictureStyleFields({saved,uploads=false}:{saved:PictureStyle;/** The GM has added pictures of their own to match. */uploads?:boolean}){
  const [on,setOn]=useState(saved.on);
  const [preset,setPreset]=useState<PresetId>(saved.preset);
  // Each preset keeps the GM's edits while they look at the others.
  const [drafts,setDrafts]=useState<Partial<Record<PresetId,PictureWording>>>({[saved.preset]:{look:saved.look,palette:saved.palette,avoid:saved.avoid}});
  const [frame,setFrame]=useState<FrameId>("portrait");
  const wording=drafts[preset]??wordingOf(preset),original=wordingOf(preset);
  const yours=preset==="yours",unread=yours&&!wording.look;
  const edited=PARTS.some(({key})=>wording[key]!==original[key]);
  const put=(next:PictureWording)=>setDrafts(all=>({...all,[preset]:next}));
  return <fieldset className={styles.style}>
    <legend>Picture style</legend>
    <p>Every picture painted for this world gets the same look, so they belong together. Pictures already painted stay as they are.</p>
    <label className={styles.switch}><input type="checkbox" name="picture.on" checked={on} onChange={event=>setOn(event.target.checked)}/> Use the picture template</label>
    {on?<>
      <div className={styles.presets} role="radiogroup" aria-label="Style">
        {uploads||saved.preset==="yours"?<label><input type="radio" name="picture.preset" value="yours" checked={yours} onChange={()=>setPreset("yours")}/><span>From your pictures</span></label>:null}
        {PRESET_IDS.map(id=><label key={id}><input type="radio" name="picture.preset" value={id} checked={preset===id} onChange={()=>setPreset(id)}/><span>{PRESETS[id].name}</span></label>)}
      </div>
      {unread?<p>Before the next picture is painted, up to 8 of your newest pictures go to the Librarian’s AI service, which describes their look. The description then appears here for you to change.</p>:PARTS.map(({key,label,hint,rows})=><label key={key} className={styles.part}><span>{label} <small>{hint}</small></span>
        <textarea name={"picture."+key} rows={rows} maxLength={LIMITS[key]} required={key==="look"} value={wording[key]} onChange={event=>put({...wording,[key]:event.target.value})}/></label>)}
      {edited?<button type="button" className={styles.reset} onClick={()=>put(original)}>{yours?"Look at my pictures again":"Reset to the usual wording"}</button>:null}
    </>:<>
      <input type="hidden" name="picture.preset" value={preset}/>
      {PARTS.map(({key})=><input key={key} type="hidden" name={"picture."+key} value={wording[key]}/>)}
      <p>Pictures are painted from the words of each request, with nothing added.</p>
    </>}
    <details className={styles.preview}><summary>See what is sent</summary>
      <label>Example <select value={frame} onChange={event=>setFrame(event.target.value as FrameId)}>{FRAME_IDS.map(id=><option key={id} value={id}>{FRAMES[id].name}</option>)}</select></label>
      <pre tabIndex={0} aria-label="Words sent">{picturePrompt({on,preset,...wording},{frame,...EXAMPLE[frame]})}</pre>
    </details>
  </fieldset>;
}
