"use client";
import {PREFERENCE_EVENT,readPlayPreference,savePlayPreference} from "./play-preferences";
import {useCallback,useEffect,useRef,useState} from "react";
import {microphone,pcm} from "@/lib/stage/microphone";
import styles from "./desk.module.css";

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

export const VOICE_KEYS=["F2","F4","F8","F9"];

type Run={abort:AbortController;release?:()=>void;finish?:()=>Promise<void>;timer?:number;ending?:boolean};
export function VoiceControls({submit,disabled}:{submit:(text:string)=>void;disabled:boolean}){
  // Consent and the hold key are device preferences, set in Settings or here on first use.
  const [allowed,setAllowed]=useState(false);
  const [shortcut,setShortcut]=useState("");
  const [asking,setAsking]=useState(false);
  const held=useRef(false);
  useEffect(()=>{
    const read=()=>{
      setAllowed(readPlayPreference("relic.voice.commands")==="true");
      const saved=readPlayPreference("relic.voice.shortcut");
      setShortcut(saved&&VOICE_KEYS.includes(saved)?saved:"");
    };
    read();
    window.addEventListener(PREFERENCE_EVENT,read);
    window.addEventListener("storage",read);
    return ()=>{window.removeEventListener(PREFERENCE_EVENT,read);window.removeEventListener("storage",read)};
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
  useEffect(()=>{if(disabled||!allowed)cancel()},[disabled,allowed,cancel]);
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
    }catch{if(!run.abort.signal.aborted){cancel();setLabel("No microphone. Check your browser’s permission and try again.")}}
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
  const allow=()=>{savePlayPreference("relic.voice.commands","true");setAllowed(true);setAsking(false)};
  return <>
    <button type="button" className={styles.voiceMic} disabled={disabled} aria-pressed={allowed?listening:undefined}
      aria-label={allowed?"Hold to talk":"Voice commands"} title={allowed?(shortcut?"Hold to talk, or hold "+shortcut:"Hold to talk"):"Voice commands"}
      onClick={()=>{if(!allowed)setAsking(a=>!a)}}
      onPointerDown={e=>{if(allowed&&e.button===0){e.currentTarget.setPointerCapture(e.pointerId);void begin()}}}
      onPointerUp={()=>{if(allowed)void end()}} onPointerCancel={cancel} onBlur={()=>{if(!current.current?.ending)cancel()}}
      onKeyDown={e=>{if(!allowed)return;if(e.key==="Escape")cancel();if([" ","Enter"].includes(e.key)){e.preventDefault();if(!e.repeat)void begin()}}}
      onKeyUp={e=>{if(allowed&&[" ","Enter"].includes(e.key))void end()}}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>
    </button>
    {asking&&!allowed?<div className={styles.voiceBubble} role="dialog" aria-label="Allow voice commands">
      <p>Held speech is sent to OpenAI to be transcribed. Nothing is recorded until you hold the microphone.</p>
      <span><button type="button" className={styles.voiceAllow} onClick={allow}>Allow on this device</button>
      <button type="button" className={styles.voiceDismiss} onClick={()=>setAsking(false)}>Not now</button></span>
    </div>:null}
    <div role="status" className={styles.voiceBubble} hidden={!label}>{label}</div>
  </>;
}
