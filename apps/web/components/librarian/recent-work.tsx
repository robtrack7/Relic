"use client";
import type {ObjectRef} from "@/lib/world/model";
import type {SagaConflict} from "@/lib/librarian/model";
import {ResolveName,SagaPreview} from "./saga-preview";
import {ProposalActions} from "./proposal-actions";
import {UndoPreparation,type PreparedWork} from "./undo-preparation";
import styles from "./recent-work.module.css";

export type Step={id:string;conflict?:SagaConflict;source_labels?:string[];task:string;goal:string;reversible:boolean;plans?:PreparedWork[]|null;session_id:string|null;board_id?:string;arc_id?:string;story_id?:string;operation:string;status:string;receipt:string|null;proposal:Record<string,unknown>;object_id:ObjectRef["objectId"]|null};

/** Review calls back into the Librarian: id, action, edited draft, conflict reporter, ink. */
export type Review=(id:string,action:string,draft?:Record<string,unknown>,show?:(message:string)=>void,ink?:boolean)=>Promise<void>;

const KIND:Record<string,string>={
  capture:"New note",build_character:"New character",build_saga:"New campaign",prepare_session:"Session plan",
  start_session:"Start Stage",compose_story:"Story element",sketch_story:"Scenes",roll_dice:"Dice roll",attach_artwork:"Artwork",
  assert:"Detail",rewrite:"Rewrite",deepen:"Detail",place:"Placement",arrange:"Arrangement",plan:"Plan",clear:"Removal",attend:"Attention",
  shape_story:"Story changes",prepare_from_story:"Scenes prepared",make_board:"New board",make_artwork:"Picture",
  build_place:"New place",connect:"Connections",note_play:"Note from play",next_scene:"Scene change",encounter:"Encounter"
};
const STATUS:Record<string,string>={saved:"Accepted",skipped:"Not applied",failed:"Failed",undone:"Undone",pending:"Awaiting review"};
// Identifiers and bookkeeping a GM never needs to read.
const PROSE=new Set(["text","narrative","body","premise","intent","description","purpose"]);
const HIDDEN=/^(subject|within|exits|here|launchId|launchVersion|reuse|shared|.*Id|.*_id)$/;

/** The record a change is about. The Librarian cites it by number, which means nothing to a GM. */
function subjectOf(step:Step){
  const n=step.proposal.subject;
  return typeof n==="number"?step.source_labels?.[n-1]:undefined;
}
function kindOf(step:Step){if(step.operation==="build_place"&&step.proposal.subject!==undefined)return "Place update";return step.operation==="build_character"&&step.proposal.subject!==undefined?"Character update":KIND[step.operation]??step.operation.replaceAll("_"," ")}
function titleOf(step:Step){
  const p=step.proposal;
  const named=subjectOf(step)??p.name??p.title??p.session??p.label;
  return typeof named==="string"&&named.trim()?named:step.goal;
}
function words(key:string){
  const spaced=key.replace(/_/g," ").replace(/([a-z])([A-Z])/g,"$1 $2").toLowerCase();
  return spaced.charAt(0).toUpperCase()+spaced.slice(1);
}
/** One row of a list: "Allegiance: The Watch", "Level: 5", or just its name. */
function entry(row:Record<string,unknown>){
  const name=String(row.name??row.title??row.attribute??row.label??""),value=row.value??row.current;
  return value===undefined||value===null||value===""?name:words(name)+": "+String(value);
}
function plain(value:unknown):string|null{
  if(value===null||value===undefined||value==="")return null;
  if(typeof value==="string"||typeof value==="number"||typeof value==="boolean")return String(value);
  if(Array.isArray(value)){
    const parts=value.map(v=>typeof v==="object"&&v?entry(v as Record<string,unknown>):plain(v)).filter(Boolean);
    return parts.length?parts.join(" · "):value.length+" items";
  }
  return null;
}

/** The proposal's fields a GM would read, in order, without raw JSON. */
function Summary({step}:{step:Step}){
  if(step.operation==="sketch_story"&&Array.isArray(step.proposal.scenes))return <dl className={styles.fields}>
    {(step.proposal.scenes as {scene?:{id?:string;title?:string;text?:string}}[]).map(({scene},i)=><div key={scene?.id??i}><dt>{scene?.title}</dt><dd>{scene?.text||"No words yet"}</dd></div>)}
  </dl>;
  if(step.operation==="connect"&&Array.isArray(step.proposal.ties)){
    const label=(n:unknown)=>typeof n==="number"?step.source_labels?.[n-1]??"Something":"Something";
    return <ul className={styles.ties}>{(step.proposal.ties as {from?:unknown;kind?:unknown;to?:unknown}[]).map((tie,i)=><li key={i}><strong>{label(tie.from)}</strong> {String(tie.kind??"")} <strong>{label(tie.to)}</strong></li>)}</ul>;
  }
  const shown=new Set(["name","title","label"]);
  const rows=Object.entries(step.proposal)
    .filter(([key])=>!shown.has(key)&&!HIDDEN.test(key))
    .map(([key,value])=>[key,plain(value)] as const)
    .filter((row):row is readonly [string,string]=>row[1]!==null)
    // Prose first: it says what the thing is before its particulars.
    .sort(([a],[b])=>Number(PROSE.has(b))-Number(PROSE.has(a)));
  if(!rows.length)return null;
  return <dl className={styles.fields}>
    {rows.map(([key,value])=><div key={key}><dt>{words(key)}</dt><dd>{value}</dd></div>)}
  </dl>;
}

function Proposal({step,review,inkByDefault}:{step:Step;review:Review;inkByDefault:boolean}){
  const editable=step.operation==="build_saga"||step.operation==="prepare_session";
  const accept=(ink:boolean,draft?:Record<string,unknown>)=>review(step.id,"apply",draft,undefined,ink);
  const reject=()=>review(step.id,"skip");
  return <li className={styles.proposal}>
    <header className={styles.proposalHead}>
      <h3 className={styles.title}>{titleOf(step)}</h3>
      <p className={styles.ask}><span className={styles.kind}>{kindOf(step)}</span> · You asked: {step.goal}</p>
    </header>
    {step.receipt?<p className={styles.receipt} role="status">{step.receipt}</p>:null}
    {step.conflict?<ResolveName key={"resolve-"+step.conflict.name} conflict={step.conflict} resolve={choice=>review(step.id,"resolve-name",choice)}/>:null}
    {editable
      ?<details className={styles.edit} open={step.operation==="prepare_session"}>
        <summary>Review and edit wording</summary>
        <SagaPreview key={step.conflict?"preview-"+step.conflict.name:"review"} inkByDefault={inkByDefault}
          sessionLabels={step.operation==="prepare_session"?step.source_labels??[]:undefined} proposal={step.proposal}
          apply={step.conflict?undefined:(draft,ink)=>accept(ink,draft)} reject={reject}/>
      </details>
      :<Summary step={step}/>}
    {!editable||step.conflict?<ProposalActions operation={step.operation} updates={step.proposal.subject!==undefined} inkByDefault={inkByDefault} disabled={Boolean(step.conflict)}
      accept={ink=>accept(ink)} reject={reject}/>:null}
  </li>;
}

function Earlier({step,review,onFollowSource,together}:{/** Changes the same request saved. Undo takes back all of them. */together:number;step:Step;review:Review;onFollowSource:(ref:ObjectRef)=>void}){
  const saved=step.status==="saved";
  return <li className={styles.earlier}>
    <details>
      <summary>
        <span className={styles.status} data-status={step.status}>{STATUS[step.status]??step.status}</span>
        <span className={styles.earlierTitle}><span className={styles.kind}>{kindOf(step)}</span> {titleOf(step)}</span>
      </summary>
      <div className={styles.earlierBody}>
        {step.receipt?<p>{step.status==="undone"?"Original receipt: ":""}{step.receipt}</p>:null}
        <div className={styles.links}>
          {saved&&step.object_id?<button type="button" onClick={()=>onFollowSource({objectId:step.object_id!,label:titleOf(step),kind:null})}>Open record</button>:null}
          {saved&&step.story_id?<a href={"/narrative?source="+step.story_id}>See it in the story</a>:null}
          {saved&&step.board_id?<><a href={"/c/"+step.board_id}>Open board</a><a href={"/narrative?source="+step.arc_id}>Open arc</a></>:null}
          {saved&&step.session_id?<a href={"/session/"+step.session_id}>{step.operation==="start_session"?"Open Stage":"Open prepared session"}</a>:null}
        </div>
        {step.reversible?(step.plans?.length
          ?<UndoPreparation plans={step.plans} undo={show=>review(step.task,"undo",undefined,show)}/>
          :<button type="button" className={styles.undo} onClick={()=>void review(step.task,"undo")}>{together>1?`Undo all ${together} changes from this request`:"Undo this task"}</button>):null}
      </div>
    </details>
  </li>;
}

/**
 * Librarian proposals waiting for the GM, then a quiet record of what
 * happened to earlier ones. Nothing here changes the world until Accept.
 */
export function RecentWork({steps,review,inkByDefault,onFollowSource,error}:{
  steps:readonly Step[];review:Review;inkByDefault:boolean;onFollowSource:(ref:ObjectRef)=>void;error?:string;
}){
  const pending=steps.filter(s=>s.status==="pending");
  const earlier=steps.filter(s=>s.status!=="pending");
  return <div className={styles.review}>
    {/* The button that caused this may be far down the list. */}
    {error?<p key={error} ref={node=>node?.scrollIntoView?.({block:"nearest"})} className={styles.receipt} role="status">{error}</p>:null}
    <section aria-labelledby="review-pending">
      <h2 id="review-pending" className={styles.heading}>Awaiting review</h2>
      {pending.length
        ?<ol className={styles.proposals}>{pending.map(s=><Proposal key={s.id} step={s} review={review} inkByDefault={inkByDefault}/>)}</ol>
        :<p className={styles.empty}>Nothing is waiting. When the Librarian proposes a change, it appears here until you accept or reject it.</p>}
    </section>
    {earlier.length?<section aria-labelledby="review-earlier">
      <h2 id="review-earlier" className={styles.heading}>Earlier</h2>
      <ul className={styles.earlierList}>{earlier.map(s=><Earlier key={s.id} step={s} review={review} onFollowSource={onFollowSource} together={earlier.filter(other=>other.task===s.task&&other.status==="saved").length}/>)}</ul>
    </section>:null}
  </div>;
}
