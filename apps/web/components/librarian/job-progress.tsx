"use client";
import type {JobView} from "@/lib/librarian/job";
import type {ObjectRef} from "@/lib/world/model";
import {Button} from "@/components/ui/control";
import styles from "./job-progress.module.css";

const SAID={done:"Done",review:"In Review",left:"Left out",open:"To do"} as const;

/**
 * The checklist of a request with several parts. Relic ticks an item when its
 * work is saved. One that stopped early can be continued, or left as it is.
 */
export function JobProgress({job,onFollow,onContinue,onClose}:{job:JobView;onFollow:(ref:ObjectRef)=>void;onContinue?:()=>void;onClose?:()=>void}){
  const finished=job.items.filter(item=>item.status!=="open").length;
  return <section className={styles.job} aria-label="Checklist">
    <header className={styles.head}>
      <h3>{job.running?"Working through the list":finished===job.items.length?"Finished":"Not finished yet"}</h3>
      <span role="status">{finished} of {job.items.length}</span>
    </header>
    <progress className={styles.bar} max={job.items.length} value={finished} aria-label="Items finished"/>
    <ol className={styles.items}>
      {job.items.map((item,i)=>{
        const now=Boolean(job.running&&item.now&&item.status==="open"),[first]=item.made;
        return <li key={i} data-status={now?"now":item.status}>
          <span className={styles.mark} aria-hidden="true">{item.status==="done"?"✓":item.status==="review"?"?":item.status==="left"?"–":""}</span>
          <span className={styles.what}>
            {first?<button type="button" onClick={()=>onFollow(first)}>{item.title}</button>:item.title}
            <span className={styles.hidden}>. {now?"In progress":SAID[item.status]}</span>
            {item.note?<small>{item.note}</small>:item.status==="review"?<small>Waiting for you in Review</small>:null}
          </span>
        </li>;
      })}
    </ol>
    {!job.running&&finished<job.items.length?<footer className={styles.foot}>
      {job.paused?<p>{job.paused}</p>:null}
      <Button variant="primary" density="compact" onClick={onContinue}>Continue</Button>
      <Button variant="quiet" density="compact" onClick={onClose}>Leave the rest</Button>
    </footer>:null}
  </section>;
}
