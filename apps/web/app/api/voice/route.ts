import {createHash} from "node:crypto";
import {sameOrigin} from "@/lib/world/request-origin";
import {cookies} from "next/headers";
import {db} from "@/lib/world/db";
import {currentWorld,OWNER_COOKIE} from "@/lib/world/store";
import {ownerDigest} from "@/lib/world/world-access";
import {audioCharge,BudgetError,reconcile,reserve,settings} from "@/lib/librarian/budget";
import {wav} from "@/lib/stage/microphone";

const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const error=(message:string,status=400)=>Response.json({message},{status});
async function access(req:Request){
  if(req.method!=="GET"&&!sameOrigin(req))return;
  const owner=ownerDigest((await cookies()).get(OWNER_COOKIE)?.value);
  if(!owner)return;
  const world=await currentWorld();
  if((await db()`select 1 from world_access where world_id=${world} and owner_digest=${owner}`).length)return world;
}

export async function GET(req:Request){
  const world=await access(req);
  if(!world)return error("This works only in a world of your own.",403);
  const params=new URL(req.url).searchParams;
  const segment=params.get("segment")??"";
  if(uuid.test(segment)){
    const revision=Number(params.get("revision"));
    if(!Number.isSafeInteger(revision)||revision<1)return error("That transcript version is not valid.");
    const [row]=await db()`select s.title,r.started_at,r.timed,t.position_ms,case when t.revision=${revision} then t.passages else v.passages end as passages
      from transcript_segments t join session_recordings r on r.id=t.recording_id join sessions s on s.id=r.session_id
      left join transcript_versions v on v.segment_id=t.id and v.revision=${revision}
      where s.world_id=${world} and t.id=${segment}`;
    return row?.passages?Response.json(row):error("Missing passage.",404);
  }
  const session=params.get("session")??"";
  if(!uuid.test(session))return error("Invalid session.");
  const sql=db();
  const q=params.get("q")?.trim().slice(0,200);
  const rows=await sql`select t.id,t.recording_id,t.position_ms,t.passages,t.revision,r.started_at,r.timed,r.imported
    from transcript_segments t join session_recordings r on r.id=t.recording_id
    join sessions s on s.id=r.session_id where s.world_id=${world} and s.id=${session}
    ${q?sql`and to_tsvector('simple',t.passages::text) @@ plainto_tsquery('simple',${q})`:sql``}
    order by r.started_at,t.position_ms`;
  return Response.json(rows);
}
export async function PATCH(req:Request){
  const world=await access(req);
  if(!world)return error("This works only in a world of your own.",403);
  const input=await req.json().catch(()=>null);
  if(!input||!uuid.test(input.id)||!Number.isSafeInteger(input.revision)||!Number.isSafeInteger(input.index)
    ||typeof input.speaker!=="string"||!input.speaker.trim()||input.speaker.length>100
    ||typeof input.text!=="string"||!input.text.trim()||input.text.length>12000)return error("Check speaker and text.");
  const sql=db();
  const saved=await sql.begin(async tx=>{
    const [row]=await tx`select t.* from transcript_segments t join session_recordings r on r.id=t.recording_id
      join sessions s on s.id=r.session_id where s.world_id=${world} and t.id=${input.id}
      and t.revision=${input.revision} for update of t`;
    if(!row?.passages[input.index])return false;
    await tx`insert into transcript_versions(segment_id,revision,passages) values(${row.id},${row.revision},${tx.json(row.passages)})`;
    Object.assign(row.passages[input.index],{speaker:input.speaker.trim(),text:input.text.trim()});
    await tx`update transcript_segments set revision=revision+1,passages=${tx.json(row.passages)} where id=${row.id}`;
    return true;
  });
  return saved?Response.json({saved}):error("The transcript changed. Reload to see it.",409);
}

export async function POST(req:Request){
  const world=await access(req);
  if(!world)return error("This works only in a world of your own.",403);
  const params=new URL(req.url).searchParams;
  const id=params.get("id")??"", recording=params.get("recording")??"";
  const command=params.get("kind")==="command";
  const position=Number(params.get("offset"));
  const max=44+(command?30:60)*32000;
  const size=Number(req.headers.get("content-length"));
  if(req.headers.get("x-relic-consent")!==(command?"openai-command":"openai-session")||
    !uuid.test(id)||!Number.isSafeInteger(position)||position<0||position>86400000||
    !Number.isSafeInteger(size)||size<=44||size>max||size%2!==0)return error("Invalid audio or consent.");
  const sql=db();
  if(!command&&(!uuid.test(recording)||!(await sql`select 1 from session_recordings r join sessions s on s.id=r.session_id
    where s.world_id=${world} and r.id=${recording}`).length))return error("Unknown recording.",404);
  const bytes=Buffer.from(await req.arrayBuffer());
  if(bytes.length!==size||!bytes.subarray(0,44).equals(Buffer.from(await wav(new Int16Array((size-44)/2)).slice(0,44).arrayBuffer())))return error("Invalid WAV.");
  const digest=createHash("sha256").update(bytes).digest("hex");
  const days=(await settings(sql,world))?.days;
  if(!command){
    const [prior]=await sql`select digest from transcript_segments where recording_id=${recording} and position_ms=${position}`;
    if(prior)return prior.digest===digest?Response.json({days}):error("Different segment already saved.",409);
    // A lost response may have left a paid attempt without a saved passage.
    // Allow the provider timeout plus a margin for the original save.
    const [attempt]=await sql`select cost, created_at < now() - interval '105 seconds' as elapsed
      from ai_usage where id=${id} and world_id=${world} and task_id=${recording} and capability='transcript'`;
    if(attempt){
      if(attempt.cost==="0" || attempt.cost===0)
        return Response.json({message:"Previous attempt was declined. Resume to retry.",retry:true},{status:409});
      if(!attempt.elapsed)return error("A transcription may still be running. Resume in two minutes.",409);
      return Response.json({
        message:"The previous attempt may have been charged. No transcript was saved.",
        confirmRetry:true
      },{status:409});
    }
  }
  const key=process.env.OPENAI_API_KEY;
  const rate=Number(process.env.RELIC_TRANSCRIPTION_MICRODOLLARS_PER_MINUTE);
  if(!key||!Number.isSafeInteger(rate)||rate<=0)return error("Cloud transcription is not configured.",503);
  const duration=Math.ceil((size-44)/32);
  const amount=audioCharge(duration,rate);
  const model="gpt-4o-transcribe-diarize";
  try{
    await reserve(sql,{id,task:command?id:recording,world,model,amount,capability:command?"speech":"transcript",rates:{perMinute:rate}});
    const form=new FormData();
    form.set("file",new Blob([new Uint8Array(bytes)],{type:"audio/wav"}),"segment.wav");
    form.set("model",model);form.set("response_format","diarized_json");form.set("chunking_strategy","auto");
    const response=await fetch("https://api.openai.com/v1/audio/transcriptions",{method:"POST",body:form,headers:{Authorization:"Bearer "+key},signal:AbortSignal.any([req.signal,AbortSignal.timeout(90000)])});
    if(!response.ok){
      if([400,401,403,413,429].includes(response.status)){
        await reconcile(sql,id,0);
        return Response.json({message:"Provider declined this clip.",retry:true},{status:502});
      }
      throw new Error();
    }
    const result=await response.json();
    await reconcile(sql,id,amount);
    if(!Array.isArray(result.segments))throw new Error();
    const passages=result.segments.map((p:{speaker:string;text:string;start:number;end:number})=>{
      if(typeof p.speaker!=="string"||typeof p.text!=="string"||!Number.isFinite(p.start)||!Number.isFinite(p.end)||p.end<p.start)throw new Error();
      return {speaker:p.speaker,text:p.text,start:p.start,end:p.end};
    });
    if(command)return Response.json({text:passages.map((p:{text:string})=>p.text).join(" ").trim()});
    await sql`insert into transcript_segments(id,recording_id,position_ms,duration_ms,digest,passages)
      values(${id},${recording},${position},${duration},${digest},${sql.json(passages)})`;
    return Response.json({days});
  }catch(e){return e instanceof BudgetError?error(e.message,409):error("Transcription interrupted. Check usage before retrying.",502)}
}
