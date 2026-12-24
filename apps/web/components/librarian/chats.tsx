"use client";
import {useEffect,useRef,useState} from "react";
import type {Chat,ChatRow} from "@/lib/librarian/chats";
import type {Notes,Suggestion} from "@/lib/librarian/notes";
import {Button} from "@/components/ui/control";
import {FloatingSurface} from "@/components/ui/floating-surface";
import {Glyph} from "@/components/ui/glyph";
import styles from "./chats.module.css";

/** What the GM may do with a chat. Every one of them ends with a chat open. */
export type ChatAct=(action:"new"|"open"|"rename"|"archive"|"continue",id?:string,title?:string)=>Promise<boolean>;

const DAY=86_400_000;
/** "Today", "Yesterday", then the date. */
function when(at:string|null){
  if(!at)return "";
  const date=new Date(at),today=new Date();
  const days=Math.round((new Date(today.toDateString()).getTime()-new Date(date.toDateString()).getTime())/DAY);
  return days<=0?"Today":days===1?"Yesterday":date.toLocaleDateString(undefined,{day:"numeric",month:"short",...(date.getFullYear()===today.getFullYear()?{}:{year:"numeric"})});
}

/** The open chat's name, which is also the way to every other one. */
export function ChatBar({chat,busy,act,onNotes,request}:{chat:Chat|null;/** Being summed up, or opened. */busy:string|null;act:ChatAct;onNotes:()=>void;request:typeof fetch}){
  const [open,setOpen]=useState(false),[naming,setNaming]=useState<string|null>(null),[find,setFind]=useState("");
  const [rows,setRows]=useState<readonly ChatRow[]|null>(null),[away,setAway]=useState(false),[problem,setProblem]=useState("");
  const trigger=useRef<HTMLButtonElement>(null);
  const said=Boolean(chat?.spokeAt);
  const close=(focus=false)=>{setOpen(false);setNaming(null);setFind("");if(focus)trigger.current?.focus();};
  // Read when the menu opens and as the GM types. The newest answer wins.
  useEffect(()=>{
    if(!open)return;
    let live=true;
    const timer=setTimeout(async()=>{
      try{
        const response=await request("/api/librarian/chats?find="+encodeURIComponent(find.trim()));
        if(!response.ok)throw Error();
        const body=await response.json() as {chats:ChatRow[]};
        if(live){setRows(body.chats);setProblem("");}
      }catch{if(live)setProblem("Your chats couldn’t be read. Try again.");}
    },find?200:0);
    return()=>{live=false;clearTimeout(timer);};
  },[open,find,request,chat?.id,chat?.title]);
  const go=async(...what:Parameters<ChatAct>)=>{close(true);await act(...what);};
  const others=(rows??[]).filter(row=>row.id!==chat?.id||find),recent=others.filter(row=>!row.archived),archived=others.filter(row=>row.archived);
  const line=(row:ChatRow)=><li key={row.id} className={styles.row}>
    <button type="button" className={styles.chat} aria-current={row.id===chat?.id||undefined} onClick={()=>void go("open",row.id)}>
      <span className={styles.name}>{row.title||"Untitled chat"}</span><span className={styles.when}>{row.archived&&find?"Archived":when(row.spokeAt)}</span>
      {row.found?<span className={styles.found}>{row.found}</span>:null}
    </button>
    {row.archived?null:<button type="button" className={styles.put} aria-label={`Archive ${row.title||"untitled chat"}`} title="Archive" onClick={async()=>{
      if(await act("archive",row.id))setRows(was=>was?.map(r=>r.id===row.id?{...r,archived:true}:r)??was);
    }}><Glyph name="set-aside" size={16}/></button>}
  </li>;
  return <div className={styles.bar}>
    <button ref={trigger} type="button" className={styles.title} aria-haspopup="dialog" aria-expanded={open} disabled={!chat||Boolean(busy)} onClick={()=>open?close():setOpen(true)}>
      <span className={styles.name}>{busy??(chat?.title||"New chat")}</span>
      <svg aria-hidden="true" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m3 4.5 3 3 3-3"/></svg>
    </button>
    <button type="button" className={styles.fresh} aria-label="New chat" title="New chat" disabled={!said||Boolean(busy)} onClick={()=>void act("new")}><Glyph name="plus" size={18}/></button>
    <FloatingSurface open={open} onClose={close} triggerRef={trigger} label="Chats" role="dialog" placement="bottom" align="start" width={316}>
      {naming===null?<input className={styles.find} type="search" value={find} onChange={e=>setFind(e.target.value)} placeholder="Search chats" aria-label="Search chats"/>
        :<form className={styles.naming} onSubmit={e=>{e.preventDefault();if(naming.trim())void go("rename",chat!.id,naming);}}>
          <input autoFocus value={naming} maxLength={120} aria-label="Chat name" onChange={e=>setNaming(e.target.value)}/>
          <Button type="submit" variant="primary" density="compact" disabled={!naming.trim()}>Save</Button>
        </form>}
      {said&&!find&&naming===null?<div className={styles.here} role="group" aria-label="This chat">
        <button type="button" onClick={()=>setNaming(chat!.title)}><Glyph name="edit"/>Rename</button>
        <button type="button" onClick={()=>void go("continue",chat!.id)}><Glyph name="chevron-right"/><span>Continue in a new chat<small>Takes a short summary with it</small></span></button>
        <button type="button" onClick={()=>void go("archive",chat!.id)}><Glyph name="set-aside"/>Archive</button>
      </div>:null}
      <div className={styles.lists} aria-busy={rows===null}>
        {problem?<p className={styles.none} role="alert">{problem}</p>:rows===null?<p className={styles.none}>Reading…</p>:!recent.length&&!(find&&archived.length)?<p className={styles.none}>{find?"No chat says that.":"No other chats yet."}</p>:null}
        {recent.length||find&&archived.length?<ul aria-label={find?"Chats found":"Recent chats"}>{[...recent,...(find?archived:[])].map(line)}</ul>:null}
        {!find&&archived.length?<>
          <button type="button" className={styles.more} aria-expanded={away} onClick={()=>setAway(!away)}>Archived · {archived.length}</button>
          {away?<ul aria-label="Archived chats">{archived.map(line)}</ul>:null}
        </>:null}
      </div>
      <button type="button" className={styles.notes} onClick={()=>{close();onNotes();}}>Notes for the Librarian</button>
    </FloatingSurface>
  </div>;
}

/** What this chat was given from the one it carries on. */
export function CarriedOver({chat,onOpen}:{chat:Chat;onOpen:(id:string)=>void}){
  if(!chat.carried)return null;
  return <details className={styles.carried}>
    <summary>Carried over{chat.from?.title?` from “${chat.from.title}”`:""}</summary>
    <p>{chat.carried}</p>
    {chat.from?<Button variant="quiet" density="compact" onClick={()=>onOpen(chat.from!.id)}>Open that chat</Button>:null}
  </details>;
}

/** A line the Librarian would like to remember. It is only kept if the GM says so. */
export function SuggestedNote({suggestion,decide}:{suggestion:Suggestion;decide:(where:"world"|"everywhere"|null)=>void}){
  const [first,second]=suggestion.everywhere?["everywhere","world"] as const:["world","everywhere"] as const;
  const say={world:"This world",everywhere:"All my worlds"};
  return <div className={styles.suggested} role="group" aria-label="Suggested note">
    <header><span>Add this to your notes?</span><Button variant="quiet" density="compact" onClick={()=>decide(null)}>No</Button></header>
    <p>{suggestion.line}</p>
    <div>
      <Button variant="secondary" density="compact" onClick={()=>decide(first)}>{say[first]}</Button>
      <Button variant="quiet" density="compact" onClick={()=>decide(second)}>{say[second]}</Button>
    </div>
  </div>;
}

const MOST={world:2000,everywhere:2000,voice:700} as const;
/** One short page about how the GM likes to work and how this world sounds. The Librarian reads it before every request. */
export function NotesPage({request,onDone,onSuggest}:{request:typeof fetch;onDone:()=>void;/** Has the Librarian think up a voice. */onSuggest?:()=>void}){
  const [saved,setSaved]=useState<Notes|null>(null),[page,setPage]=useState<Notes>({world:"",everywhere:"",voice:""}),[told,setTold]=useState(""),[saving,setSaving]=useState(false);
  useEffect(()=>{
    let live=true;
    void (async()=>{
      try{
        const response=await request("/api/librarian/notes");
        if(!response.ok)throw Error();
        const body=await response.json() as Notes;
        if(live){setSaved(body);setPage(body);}
      }catch{if(live)setTold("Your notes couldn’t be read. Close this page and open it again.");}
    })();
    return()=>{live=false;};
  },[request]);
  const changed=saved!==null&&(page.world!==saved.world||page.everywhere!==saved.everywhere||page.voice!==saved.voice);
  const save=async()=>{
    setSaving(true);setTold("");
    try{
      const response=await request("/api/librarian/notes",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify(page)});
      if(!response.ok)throw Error();
      const body=await response.json() as Notes;
      setSaved(body);setPage(body);setTold("Saved.");
    }catch{setTold("Your notes couldn’t be saved. They are still here to try again.");}
    finally{setSaving(false);}
  };
  const field=(scope:keyof Notes,label:string,hint:string,rows=6)=><label className={styles.field}>
    <span>{label}</span>
    <textarea value={page[scope]} maxLength={MOST[scope]} rows={rows} placeholder={hint} disabled={saved===null} onChange={e=>{setTold("");setPage(was=>({...was,[scope]:e.target.value}));}}/>
    {page[scope].length>MOST[scope]*0.8?<small>{MOST[scope]-page[scope].length} characters left</small>:null}
  </label>;
  return <section className={styles.page} aria-label="Notes for the Librarian">
    <h3>Notes for the Librarian</h3>
    <p>These go to the Librarian with every request. Write down how you run games and what to leave out. Put facts about the world on cards.</p>
    {field("world","This world","For example: no spellcasters, and names I can say out loud.")}
    {field("everywhere","All your worlds","For example: sessions run three hours. Two lines per scene is enough, I improvise the rest.")}
    <div className={styles.voice}>
      {field("voice","How this world sounds","For example: dockside slang and short sentences. Nobody talks like a noble.",4)}
      <p>Used for names, dialogue and descriptions. Clues and rules are written plainly.</p>
      {onSuggest?<Button variant="secondary" density="compact" disabled={saved===null||changed} onClick={onSuggest}>{saved?.voice?"Suggest another":"Suggest one"}</Button>:null}
    </div>
    <div className={styles.saving}>
      <Button variant="primary" density="compact" disabled={!changed||saving} onClick={()=>void save()}>Save</Button>
      <Button variant="quiet" density="compact" onClick={onDone}>{changed?"Close without saving":"Close"}</Button>
      <span role="status">{told}</span>
    </div>
  </section>;
}
