/**
 * Where the story stands before the next session: what was played, in the GM's own
 * words where there are any, who the players' characters are, and what the GM said
 * they meant to do next. Read straight from the world, so it costs nothing.
 */
import {randomUUID} from "node:crypto";
import type {Sql} from "postgres";
import {readReviews} from "@/lib/narrative/review-store";
import type {WorldId} from "@/lib/world/model";

export type Played=Readonly<{sessionId:string;number:number;title:string;/** Kept by the GM, or only drafted by the Librarian and not checked yet. */recap:string;draft:boolean;events:readonly string[];notes:readonly string[];/** Whether the GM has been through it. */settled:boolean;/** Nothing at all was written down. */empty:boolean}>;
export type Player=Readonly<{objectId:string;name:string;player:string}>;
export type Where=Readonly<{/** Oldest first. The last is the session just before this one. */played:readonly Played[];/** What the GM wrote in play about what comes next. */ahead:readonly Readonly<{number:number;body:string}>[];party:readonly Player[]}>;
export const NOWHERE:Where={played:[],ahead:[],party:[]};

/** A note about what comes next is a plan. It never happened, and it is worth finding again. */
export const looksAhead=(note:string)=>/\b(?:next (?:session|time|game|week)|for later|planning for|remember to|to-?do)\b|\b(?:we|i)(?:['’]?ll|['’]?re| will| are| am)?(?: going to)? need\b/i.test(note);

const MOST=6;
export async function whereWeAre(sql:Sql,world:WorldId,before?:number):Promise<Where>{
  const [sessions,reviews,party]=await Promise.all([
    sql<{id:string;number:number;title:string;draft:string|null;told:string[]}[]>`select s.id,s.number,s.title,
        (select r.recap from settlement_runs r where r.session_id=s.id and r.state='ready' order by r.created_at desc limit 1) as draft,
        coalesce((select array_agg(c.title order by c.decided_at) from settlement_changes c join settlement_runs r on r.id=c.run_id where r.session_id=s.id and c.status='settled' and not c.mutations @> '[{"do":"plan"}]'),'{}') as told
      from sessions s where s.world_id=${world} and s.state='played' and s.number<${before??2147483647} order by s.number desc limit ${MOST}`,
    readReviews(sql,world),partyOf(sql,world)
  ]);
  const notes=sessions.length?await sql<{session:string;body:string}[]>`select session_id as session,body from session_captures
    where session_id=any(${sessions.map(s=>s.id)}::uuid[]) and kind in ('fragment','mark') and trim(body)<>'' order by seq`:[];
  const played=sessions.reverse().map((s):Played=>{
    const review=reviews.find(r=>r.sessionId===s.id),kept=review?.recap?.trim()??"",mine=notes.filter(n=>n.session===s.id).map(n=>n.body.trim());
    const events=[...new Set([...(review?.entries??[]).filter(e=>e.decision==="accepted").sort((a,b)=>a.order-b.order).map(e=>e.title),...s.told])];
    const recap=kept||s.draft?.trim()||"";
    return {sessionId:s.id,number:s.number,title:s.title,recap,draft:!kept&&!!recap,events,notes:mine,settled:!!review,empty:!recap&&!events.length&&!mine.length};
  });
  return {played,party,ahead:played.slice(-3).flatMap(s=>s.notes.filter(looksAhead).map(body=>({number:s.number,body})))};
}

/** The players' own characters: every character with somebody's name under “Played by”. */
export async function partyOf(sql:Sql,world:WorldId):Promise<Player[]>{
  return sql<Player[]>`select distinct on (o.id) o.id as "objectId",trim(r.label) as name,trim(r.fields->>'player') as player from world_objects o join representations r on r.object_id=o.id
    where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' and r.kind='character' and coalesce(trim(r.fields->>'player'),'')<>'' and coalesce(trim(r.label),'')<>'' order by o.id,r.seq desc`;
}
export const sayParty=(party:readonly Player[])=>party.length?`The players’ own characters: ${party.map(p=>`${p.name} (played by ${p.player})`).join(", ")}. The players decide what these do, say and feel. Never write that for them, and never use one as a stranger, a villain or a mystery.`:"";

/** Told to the Librarian. The GM's own words come first and outrank any summary of them. */
export function sayWhere({played,ahead,party}:Where):string{
  const one=(s:string,most:number)=>s.replace(/\s+/g," ").trim().slice(0,most);
  const told=played.map((s,i)=>{
    const happened=s.notes.filter(n=>!looksAhead(n)||!ahead.some(a=>a.body===n));
    return `Session ${s.number}, “${s.title}”${i===played.length-1?", the last one played":""}\n${[
      happened.length?`The GM’s own notes from it:\n${happened.map(n=>`- ${one(n,1500)}`).join("\n")}`:"",
      s.recap?`${s.draft?"A recap drafted by the Librarian, which the GM has not checked":"The recap"}: ${one(s.recap,3000)}`:"",
      s.events.length?`What became true:\n${s.events.slice(-24).map(e=>`- ${one(e,400)}`).join("\n")}`:""
    ].filter(Boolean).join("\n")||"Nothing was written down about it. Do not guess what happened."}`;
  });
  return [told.length?`${told.join("\n\n")}\n\nWhere a note and a recap disagree, the note is right.`:"Nothing has been played yet.",
    ahead.length?`What the GM said they want to do next. It has not happened, and none of it may be left out:\n${ahead.map(a=>`- ${one(a.body,1500)}`).join("\n")}`:"",sayParty(party)].filter(Boolean).join("\n\n");
}

/** What the GM remembers of a session that has no notes. It is kept with that session, for Settlement to read like any other note. */
export async function rememberPlayed(sql:Sql,world:WorldId,session:string,said:string):Promise<boolean>{
  const body=said.trim().slice(0,12_000);
  if(!body)return false;
  return sql.begin(async tx=>{
    const [there]=await tx<{elapsed:string}[]>`select greatest(0,(extract(epoch from coalesce(ended_at,now())-coalesce(started_at,now()))*1000)::bigint) as elapsed from sessions where id=${session} and world_id=${world} and state='played' for update`;
    if(!there)return false;
    const object=randomUUID();
    await tx`insert into world_objects(id,world_id,lifecycle,maturity,version,created_at,creation_kind,creation_author,creation_recorded_at) values(${object},${world},'active','pencil',1,now(),'gm_capture','gm',now())`;
    await tx`insert into fragments(id,object_id,body,version,updated_at) values(${randomUUID()},${object},${body},1,now())`;
    await tx`insert into session_captures(id,session_id,kind,body,object_id,elapsed_ms,captured_at) values(${randomUUID()},${session},'fragment',${body},${object},${there.elapsed},now())`;
    return true;
  });
}
