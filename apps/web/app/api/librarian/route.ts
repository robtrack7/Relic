import type { Vantage, WireEvent } from "@/lib/librarian/model";
import { reckon } from "@/lib/librarian/spend";
import { librarian } from "@/lib/librarian/store";
import { runTurn } from "@/lib/librarian/turn";
import { chosenPace, modelChoices } from "@/lib/librarian/models";
import { asCompositionId, asSessionId } from "@/lib/world/model";
import { db } from "@/lib/world/db";
import {settings} from "@/lib/librarian/budget";
import { readReviews } from "@/lib/narrative/review-store";
import {cookies} from "next/headers";
import {ownerDigest} from "@/lib/world/world-access";
import {closeJob,currentJob,resumeJob} from "@/lib/librarian/job";
import {running} from "@/lib/librarian/running";
import {openChat,readChat} from "@/lib/librarian/chats";
import {readSuggestions} from "@/lib/librarian/notes";
import {readAnswers} from "@/lib/librarian/campaign/brief";
import {editStory,openCampaign,pitchView,storyView} from "@/lib/librarian/campaign/store";
import {resolveSagaName,applyStep,beginTask,cancelTask,recentSteps,undoTask} from "@/lib/librarian/tasks";
import { currentWorld, deskRepository, OWNER_COOKIE } from "@/lib/world/store";

/**
 * The Librarian's boundary.
 *
 * A route handler rather than a server action, for one reason: the answer
 * streams. Everything else in Relic commits and returns, and a server action is
 * the right shape for that; a sentence arriving a word at a time is not.
 *
 * What crosses this boundary inward is identifiers, one point, and one sentence
 * of the GM's. No world content, and no transcript — both are read in `turn.ts`,
 * from the ids, so that nothing able to write to the page is able to write to
 * the model's context or to choose what it writes to. What crosses outward is
 * newline-delimited JSON: we own both ends, and SSE's field grammar would be
 * ceremony over a channel that carries five kinds of event.
 *
 * The turn itself is deliberately not here. This file parses a request and
 * pumps a stream; what a turn *is* belongs somewhere a suite can reach without
 * standing up HTTP.
 */

/** A question, not a document. Long enough for a paragraph of context. */
const ASK_LIMIT = 4000;

/**
 * Every id in Relic is a uuid, and this is the one place that has to say so.
 *
 * Not a security boundary — the re-resolution in `runTurn` is that, and an id
 * that gets past this still only reaches a composition that actually exists. It
 * is about *how* a bad request fails. Anything that is not a uuid reaches
 * Postgres as a uuid comparison and comes back as a 500, which reports Relic as
 * broken when the request was merely malformed. Server actions do not have this
 * problem because `run()` catches into a typed `failed`; a route has to say it
 * itself.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const identifier = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

export async function GET(request: Request) {
  const compositionId = new URL(request.url).searchParams.get("composition");
  if (!identifier(compositionId)) return bad("No board was named.");

  const repository = deskRepository();
  const view = await repository.openComposition(asCompositionId(compositionId));
  if (!view) return bad("That board is no longer here.", 404);
  // Asked every few seconds while a job runs that this page is not the one streaming.
  if (new URL(request.url).searchParams.has("job")) return Response.json({ job: await currentJob(view.worldId, view.compositionId), cards: view.cards });

  /*
   * The transcript and the bill are two different windows onto the same rows.
   * The transcript is one chat, whole, however much of it the model is still
   * sent word for word; spend is every message this world ever paid for, because "what has
   * this cost me" is a lifetime question and answering it from the visible tail
   * would answer it low.
   *
   * Priced here rather than in the browser: the rate table and
   * `LIBRARIAN_RATES` are the server's, and shipping them to the client to
   * multiply four numbers would put a cost model in the one place that cannot
   * be trusted to hold one.
   */
  const named = new URL(request.url).searchParams.get("chat");
  const chat = (identifier(named) ? await readChat(view.worldId, named) : null) ?? await openChat(view.worldId);
  const [messages, tally, suggestions, campaign] = await Promise.all([
    repository.librarianHistory(view.worldId, 1000, { chat: chat.id }),
    repository.librarianSpend(view.worldId),
    readSuggestions(view.worldId),
    openCampaign(db(), view.worldId, chat.id)
  ]);

  const provider = librarian();
  return Response.json({
    ready: provider.ready,
    models: modelChoices(provider.ready ? provider.name : undefined),
    model: provider.model,
    messages,
    chat,
    suggestions,
    campaign: pitchView(campaign),
    asking: storyView(campaign),
    steps:await recentSteps(view.worldId),
    job:await currentJob(view.worldId,view.compositionId),
    acceptInk:(await settings(db(),view.worldId))?.acceptInk!==false,
    spent: reckon(tally)
  });
}

function sameOrigin(request:Request){
  const origin=request.headers.get("origin");
  return origin!==null && new URL(origin).host===request.headers.get("host");
}

export async function PATCH(request:Request){
  if(!sameOrigin(request)) return bad("Invalid origin.",403);
  const world=await currentWorld();
  const owner=ownerDigest((await cookies()).get(OWNER_COOKIE)?.value);
  const payload=await request.json().catch(()=>null);
  if(!owner||!identifier(payload?.id))return bad("Invalid operation.");
  if(payload.action==="cancel"){
    const cancelled=await cancelTask(world,owner,payload.id);
    const work=running.get(payload.id);
    work?.stop.abort();
    // The conversation is read again next, so let the work finish its last sentence first.
    if(work)await Promise.race([work.ended,new Promise(resolve=>setTimeout(resolve,3000))]);
    return Response.json({cancelled});
  }
  if(payload.action==="story"){
    const asking=await editStory(db(),world,payload.id,payload);
    return asking?Response.json({asking}):bad("That story is no longer open.",409);
  }
  if(payload.action==="close-job")return Response.json({closed:await closeJob(world,owner,payload.id)});
  if(payload.action==="undo")return Response.json(await undoTask(world,owner,payload.id));
  if(payload.action==="resolve-name")return Response.json(await resolveSagaName(world,owner,payload.id,payload.draft));
  if(payload.action==="apply"){
    // Accept inks new work when the world says so, or when the GM chose "Accept as Ink".
    const ink=payload.ink===true||(await settings(db(),world))?.acceptInk!==false;
    return Response.json(await applyStep(world,owner,payload.id,undefined,undefined,payload.draft,0,ink));
  }
  if(payload.action==="skip"){
    await db()`update librarian_steps s set status='skipped' from librarian_tasks t join world_access a using(world_id)
      where a.owner_digest=${owner} and s.id=${payload.id} and t.id=s.task_id and t.world_id=${world} and s.status='pending'`;
    return Response.json({});
  }
  return bad("Unknown operation.");
}

export async function POST(request: Request) {
  if(!sameOrigin(request)) return bad("Invalid origin.",403);
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return bad("Malformed request.");
  }

  const input = payload as Partial<{
    compositionId: string;
    sessionId: string | null;
    story:Vantage["story"];
    focusCardId: string | null;
    selectedCardIds: string[];
    here: { x: number; y: number } | null;
    ask: string;
    mode:"auto"|"autonomous"|"collaborative";
    taskId:string;
    chatId:string;
    /** Taps on the question cards. */
    answers:unknown;
    /** Carry on with the unfinished job named by taskId. Nothing new is asked. */
    resume:boolean;
    model:string;
    effort:string;
  }>;

  const ask = input.resume === true ? "Continue" : typeof input.ask === "string" ? input.ask.trim() : "";
  if (!ask) return bad("Nothing was asked.");
  if (ask.length > ASK_LIMIT) return bad("That is too long to ask at once.");
  if (!identifier(input.compositionId)) return bad("No board was named.");
  // Optional: the Session being prepared on this Desk. Absent and null mean the
  // same thing; anything else that is not a uuid is a malformed request.
  const sessionId = input.sessionId ?? null;
  if (sessionId !== null && !identifier(sessionId)) return bad("That is not a session.");

  const story=input.story;
  if(story!==undefined&&(!story||!["story","settlement"].includes(story.view)||
    (story.id!==undefined&&(typeof story.id!=="string"||story.id.length>100))))return bad("Unknown story selection.");
  const vantage: Vantage = {
    ...(story?{story:{view:story.view,id:story.id}}:{}),
    compositionId: asCompositionId(input.compositionId),
    focusCardId: typeof input.focusCardId === "string" ? input.focusCardId : null,
    selectedCardIds: Array.isArray(input.selectedCardIds)
      ? input.selectedCardIds.filter((id): id is string => typeof id === "string")
      : [],
    here: point(input.here),
    sessionId: sessionId === null ? null : asSessionId(sessionId)
  };

  const world=await currentWorld();
  const owner=ownerDigest((await cookies()).get(OWNER_COOKIE)?.value);
  if(!owner) return bad("The Librarian works only in a world of your own.",403);
  if(!["auto","autonomous","collaborative"].includes(input.mode??"auto")||!identifier(input.taskId)) return bad("Invalid request mode or ID.");
  const resume=input.resume===true?await resumeJob(world,owner,input.taskId,vantage.compositionId):null;
  if(input.resume===true&&!resume)return bad("There is nothing left to continue.",409);
  const chat=(identifier(input.chatId)?await readChat(world,input.chatId):null)??await openChat(world);
  const stop=new AbortController();
  const task={world,owner,id:input.taskId,mode:resume?.mode??input.mode??"auto",signal:stop.signal};
  // A job goes on when the GM closes the page or moves to another. Anything smaller stops with them.
  let job=Boolean(resume),gone=false;
  const leave=()=>{gone=true;if(!job)stop.abort();};
  request.signal.addEventListener("abort",leave);
  if(!resume&&!await beginTask(task,vantage.compositionId,ask))return bad("That was already sent. Look in Review to see how it went.",409);
  const conversation = await (async()=>{
    const reviews = await readReviews(db(), world);
    const settledEvents = reviews.flatMap(r => r.entries.filter(e => e.decision === "accepted")
      .map(e => ({ session: r.number, order: e.order, title: e.title }))).sort((a,b) => a.order - b.order);
    const provider = librarian();
    return runTurn({ settledEvents, task, repository: deskRepository(), provider, vantage, ask, resume, chat: chat.id, ...(Array.isArray(input.answers) ? { answers: readAnswers(input.answers) } : {}), pace: chosenPace(provider.name, input.model, input.effort) });
  })().catch(async error=>{
    await cancelTask(world,owner,task.id);
    throw error;
  });
  if (!conversation || stop.signal.aborted) {
    await cancelTask(world,owner,task.id);
    return bad("That chat could not be opened.", conversation ? 409 : 404);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      leave();
      if(!job)return cancelTask(world,owner,task.id).then(()=>undefined);
    },
    start(controller) {
      const send = (event: WireEvent) => {
        if(event.type==="job")job=true;
        if(!gone&&!task.signal.aborted)controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      // Let stream cancellation reach the provider while it is still responding.
      let ended=()=>{};
      running.set(task.id,{stop,ended:new Promise(resolve=>{ended=resolve;})});
      void (async () => {
        try {
          for await (const event of conversation) send(event);
        } catch {
          send({ type: "failed", message: "The conversation was interrupted." });
        } finally {
          running.delete(task.id);
          ended();
          request.signal.removeEventListener("abort",leave);
          if (task.signal.aborted) await cancelTask(world, owner, task.id);
          else await db()`update librarian_tasks set status='finished' where id=${task.id} and status='running'`;
          if (!gone) controller.close();
        }
      })().catch(error => controller.error(error));
    }
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      // Proxies that buffer would turn a streamed sentence back into a pause.
      "x-accel-buffering": "no"
    }
  });
}

/**
 * Where the GM is looking.
 *
 * Bounded rather than trusted — not because a bad coordinate is dangerous, but
 * because `NaN` or `1e300` would reach the layout code and produce a card
 * nobody can find. Anything unreadable becomes null, and the composition's own
 * middle is used instead.
 */
function point(value: unknown): { x: number; y: number } | null {
  if (value === null || typeof value !== "object") return null;
  const { x, y } = value as { x?: unknown; y?: unknown };
  if (typeof x !== "number" || typeof y !== "number") return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (Math.abs(x) > 1e7 || Math.abs(y) > 1e7) return null;
  return { x, y };
}

const bad = (message: string, status = 400) =>
  Response.json({ error: message }, { status });
