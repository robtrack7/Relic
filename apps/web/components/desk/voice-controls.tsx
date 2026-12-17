"use client";
import {PREFERENCE_EVENT,readPlayPreference,savePlayPreference} from "./play-preferences";
import {useCallback,useEffect,useRef,useState} from "react";
import {microphone,pcm} from "@/lib/stage/microphone";

export function useReplies(stage:boolean){
  // Spoken replies are opt-in, set per device in Settings. Off by default.
  const key=stage?"relic.voice.stageReplies":"relic.voice.replies";
  const [enabled,setEnabled]=useState(false);
  const permitted=useRef(false);
  const [notice,setNotice]=useState("");
  useEffect(()=>{
    const read=()=>setEnabled(readPlayPreference(key)==="true");
    read();
    window.addEventListener(PREFERENCE_EVENT,read);
    window.addEventListener("storage",read);
    return ()=>{window.removeEventListener(PREFERENCE_EVENT,read);window.removeEventListener("storage",read)};
  },[key]);
  const speak=useCallback((text:string)=>{
    if(!permitted.current)return;
    const synth=window.speechSynthesis;
    const voice=synth?.getVoices().find(v=>v.localService&&v.lang.startsWith("en"));
    if(!voice){setNotice("No local English voice available.");return}
    setNotice("");
    synth.cancel();
    for(const chunk of text.replace(/[*#`]/g,"").match(/[\s\S]{1,220}(?:\s|$)|\S+/g)??[]){
      const line=new SpeechSynthesisUtterance(chunk);
      line.voice=voice;synth.speak(line);
    }
  },[]);
  useEffect(()=>{
    permitted.current=enabled;
    window.speechSynthesis?.getVoices();
    return ()=>{permitted.current=false;window.speechSynthesis?.cancel()};
  },[stage,enabled]);
  const controls=enabled?<>
    <button type="button" onClick={()=>window.speechSynthesis?.cancel()}>Silence</button>
    {notice?<small>{notice}</small>:null}</>:null;
  return {speak,controls};
}

type Run={abort:AbortController;release?:()=>void;finish?:()=>Promise<void>;timer?:number;ending?:boolean};
export function VoiceControls({submit,disabled}:{submit:(text:string)=>void;disabled:boolean}){
  const [allowed,setAllowed]=useState(false);
  const [shortcut,setShortcut]=useState("");
  const held=useRef(false);
  useEffect(()=>{
    const saved=readPlayPreference("relic.voice.shortcut");
    if(saved&&["F2","F4","F8","F9"].includes(saved))setShortcut(saved);
  },[]);
  const [label,setLabel]=useState("");
  const [listening,setListening]=useState(false);
  const current=useRef<Run|null>(null);
  const cancel=useCallback(()=>{
    held.current=false;
    const run=current.current;
    if(!run)return;
    current.current=null;
    clearTimeout(run.timer);
    run.abort.abort();run.release?.();
    if(!run.ending)void run.finish?.().catch(()=>{});
    setListening(false);setLabel("");
  },[]);
  useEffect(()=>{
    window.addEventListener("blur",cancel);
    return ()=>{window.removeEventListener("blur",cancel);cancel()};
  },[cancel]);
  useEffect(()=>{if(disabled)cancel()},[disabled,cancel]);
  async function begin(){
    if(current.current||disabled||!allowed)return;
    window.speechSynthesis?.cancel();
    const run:Run={abort:new AbortController()};
    current.current=run;
    setLabel("Opening microphone…");
    try{
      const mic=await microphone("command",cancel);
      if(run.abort.signal.aborted){mic.release();return}
      run.release=mic.release;
      let clip:Blob|undefined;
      const finish=await pcm(mic.stream,30,blob=>{clip=blob});
      if(run.abort.signal.aborted){await finish();return}
      setListening(true);setLabel("Listening · release to send");
      run.timer=window.setTimeout(()=>{cancel();setLabel("Command cancelled at 30 seconds.")},30000);
      run.finish=async()=>{
        await finish();
        if(run.abort.signal.aborted)return;
        if(!clip||clip.size<3244)throw new Error("Hold until Listening, then speak.");
        const res=await fetch("/api/voice?kind=command&id="+crypto.randomUUID(),{
          method:"POST",body:clip,signal:run.abort.signal,headers:{"x-relic-consent":"openai-command"}
        });
        const result=await res.json();
        if(!res.ok)throw new Error(result.message);
        if(!result.text||result.text.length>4000)throw new Error("Try a short, clear command.");
        if(!run.abort.signal.aborted){setLabel("");submit(result.text)}
      };
    }catch{if(!run.abort.signal.aborted){cancel();setLabel("Microphone unavailable. Check permission and try again.")}}
  }
  async function end(){
    const run=current.current;
    if(!run||run.ending)return;
    if(!run.finish){cancel();setLabel("Wait for Listening before speaking.");return}
    clearTimeout(run.timer);run.ending=true;run.release?.();
    setListening(false);setLabel("Transcribing command…");
    try{await run.finish()}catch(e){if(!run.abort.signal.aborted)setLabel(e instanceof Error?e.message:"Could not hear command.")}
    finally{if(current.current===run)current.current=null}
  }
  useEffect(()=>{
    if(!allowed||!shortcut||disabled)return;
    const down=(e:KeyboardEvent)=>{
      if(e.key==="Escape"&&held.current){e.preventDefault();cancel();return}
      if(e.key!==shortcut||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing)return;
      e.preventDefault();
      if(e.repeat||current.current)return;
      held.current=true;
      void begin();
    };
    const up=(e:KeyboardEvent)=>{
      if(!held.current||e.key!==shortcut)return;
      held.current=false;e.preventDefault();void end();
    };
    window.addEventListener("keydown",down);
    window.addEventListener("keyup",up);
    return ()=>{window.removeEventListener("keydown",down);window.removeEventListener("keyup",up)};
  });
  return <div style={{fontSize:12,display:"flex",alignItems:"center",flexWrap:"wrap",gap:6}}>
    <label><input type="checkbox" checked={allowed} onChange={e=>{cancel();setAllowed(e.target.checked)}}/> Send voice commands to OpenAI</label>
    {allowed?<label>Hold key <select value={shortcut} onChange={e=>{
      cancel();setShortcut(e.target.value);savePlayPreference("relic.voice.shortcut",e.target.value);
    }}>
      <option value="">Button only</option>{["F2","F4","F8","F9"].map(key=><option key={key}>{key}</option>)}
    </select></label>:null}
    {allowed?<button type="button" disabled={disabled} aria-pressed={listening} style={{touchAction:"none",userSelect:"none",padding:"6px 10px"}}
      onPointerDown={e=>{if(e.button===0){e.currentTarget.setPointerCapture(e.pointerId);void begin()}}}
      onPointerUp={()=>void end()} onPointerCancel={cancel} onBlur={()=>{if(!current.current?.ending)cancel()}}
      onKeyDown={e=>{if(e.key==="Escape")cancel();if([" ","Enter"].includes(e.key)){e.preventDefault();if(!e.repeat)void begin()}}}
      onKeyUp={e=>{if([" ","Enter"].includes(e.key))void end()}}>Hold to talk</button>:null}
    <div role="status">{label}</div>
  </div>;
}
