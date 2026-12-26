import type { DeskRepository } from "@/lib/world/repository";
import { asCompositionId } from "@/lib/world/model";

import { buildBrief, catalogue, searchTool } from "./context";
import {aheadBrief,storyContext} from "./story";
import {runJob,type Job} from "./job";
import {taskResponse} from "./task-response";
import {saysUndo,taskTools,undoLast,type Task} from "./tasks";
import {transcriptTool} from "./transcripts";
import {condense,nameFrom,remembered} from "./chats";
import {noteTool,notesFor,voiceTool} from "./notes";
import {meter} from "./budget";
import {alreadyNamed,hand,reading,sayHand} from "./invention/invention";
import {notYet} from "./campaign/next";
import {saysStory,campaignTools,carriesOn,nextTool,plainAct,runCampaign,asksNext,saysNext,sayOpen,type Act,type Work} from "./campaign/run";
import {answersWhat, answersWhere, wished,getsReady,readyTool,runReady,saysReady,type ReadyAct} from "./ready";
import type {Answer} from "./campaign/brief";
import {campaignBrief,campaignOf,openCampaign,runningCampaign} from "./campaign/store";
import {saysJustDoIt} from "./sketch";
import {db} from "@/lib/world/db";
import {partyOf,sayParty} from "@/lib/prep/where";
import { handTools } from "./hands";
import { ART, PLAYBOOKS, WORK } from "./playbooks";
import { offered, screenOf, takesJobs } from "./registry";
import type { Pace } from "./models";
import {
  citedSources,
  SOUL,
  type LibrarianEvent,
  type LibrarianProvider,
  type Vantage,
  type WireEvent
} from "./model";
import { combine, reckon, type Spend } from "./spend";

/**
 * One turn, from a vantage to a stream of events.
 *
 * Lifted out of the route handler because everything interesting happens here
 * and none of it is HTTP: assembling the grounding, deciding what the Librarian
 * may reach, running the conversation, resolving citations, and recording the
 * exchange. The route is left holding request parsing and a `ReadableStream`,
 * which is all a route should be holding — and this is drivable by a suite with
 * a scripted provider, which the route never was.
 *
 * The re-resolution is the security property and it lives here. The caller hands
 * over identifiers; every word of world content is read from them, on the
 * server. A card id naming something on another composition resolves to nothing
 * rather than to context, and — now that the Librarian has hands — to nothing
 * rather than to a target.
 */
export async function runTurn({
  repository,
  provider,
  vantage,
  ask,
  task,
  allowEdits = false,
  settledEvents = [],
  pace,
  resume,
  chat,
  answers
}: {
  /** Taps on the question cards, sent with the words that say the same. */
  answers?: readonly Answer[];
  /** The chat this is said in. Without one, the conversation is the whole world's. */
  chat?: string;
  pace?: Pace;
  /** A job to carry on with, rather than a new request. */
  resume?: { goal: string; job: Job } | null;
  repository: DeskRepository;
  provider: LibrarianProvider;
  vantage: Vantage;
  ask: string;
  task?: Task;
  allowEdits?: boolean;
  settledEvents?: readonly { session: number; order: number; title: string }[];
}): Promise<AsyncIterable<WireEvent> | null> {
  const view = await repository.openComposition(vantage.compositionId);
  if (!view) return null;

  // A chat is its recent words and a summary of the older ones. Nothing said in another chat comes with it.
  const before = chat ? await remembered(view.worldId, chat) : null;
  const [workspace, history, notes, known, campaign, plan, running, party] = await Promise.all([

    repository.openWorld(view.worldId),
    repository.librarianHistory(view.worldId, 40, chat && before ? { chat, after: before.after } : undefined),
    task ? notesFor(view.worldId) : "",
    task ? alreadyNamed(db(), task.world) : null,
    task ? resume ? carriesOn(resume.job) ? runningCampaign(db(), task.world) : campaignOf(db(), task.world, { task: task.id }) : openCampaign(db(), task.world, chat) : null,
    task ? campaignBrief(db(), task.world) : "",
    task ? runningCampaign(db(), task.world) : null,
    task ? partyOf(db(), task.world) : []
  ]);

  /*
   * Which evening is being prepared. Prepare is a state of the ordinary Desk
   * (PREP-001/003), so the surface names the Session — but only by id, and the
   * id is resolved against *this world's* sessions. One from another world
   * resolves to nothing, silently, exactly like a foreign card id: the turn
   * simply runs without a Session, and the planning tool is not offered.
   *
   * A composition that is itself a Prep still answers for itself, so a
   * Session-owned composition is never read without its evening.
   */
  const named = vantage.sessionId
    ? workspace.sessions.find((s) => s.sessionId === vantage.sessionId) ?? null
    : null;
  const prep = named
    ? await repository.openPrep(named.compositionId)
    : view.kind === "prep"
      ? await repository.openPrep(view.compositionId)
      : null;

  // One numbering for the whole turn. The brief, every search result, and
  // anything the Librarian creates all draw from it — so an object reached three
  // ways is one number, and a number is the only way to name anything.
  const sources = catalogue();
  if(task && task.world!==view.worldId) return null;
  const story=task&&vantage.story?await storyContext(db(),task.world,vantage.story):null;
  const brief = buildBrief({ workspace, view, prep, vantage, cite: sources.cite }) +
    (story?"\n"+story.brief:task?await aheadBrief(db(),task.world):"") +
    (settledEvents.length ? "\nSettled events in story order (recent selection, GM only)\n" +
      JSON.stringify(settledEvents.slice(-24).map(e => ({ ...e, title: e.title.slice(0, 500) }))) : "") +
    plan + (party.length ? "\n" + sayParty(party) : "") + (before?.told ?? "");

  const screen = screenOf(vantage, prep);
  const all = task ? offered(screen, [
    searchTool(repository, view.worldId, sources.cite),
    transcriptTool(view.worldId, named?.sessionId),
    noteTool(view.worldId),
    voiceTool(view.worldId, task.owner),
    ...taskTools({repository,compositionId:view.compositionId,catalogue:sources,here:vantage.here,prep},{...task,storyTarget:story?.target,storyThread:story?.thread})
  ]).filter(tool => tool.name !== "change_plan" || plan) : [
    searchTool(repository, view.worldId, sources.cite),
    ...handTools({ repository, compositionId: view.compositionId, catalogue: sources, here: vantage.here, prep })
  ];

  // Names and ideas for whatever is left open are dealt by Relic, and new work is read before it is saved.
  const deals = task && known && all.some(t => t.writes) && screen !== "settlement" ? (round: number) => brief + sayHand(hand(view.worldId, task.id + round, known)) : undefined;
  const said = [ask, resume?.goal, resume?.job.brief, notes, brief, ...history.filter(m => m.speaker === "gm").map(m => m.body)].join("\n");
  // At the table there is no time to write anything twice.
  const readBy = (ownCards: boolean) => reading({ settled: said, known: known!, seed: task!.id, ownCards }), reads = deals && readBy(false);
  const tools = deals && screen !== "stage" ? reads!(all) : all;

  // Who the Librarian is, how it works, and the one playbook for the screen the GM is on.
  const soul = task
    ? SOUL + `\nMode ${task.mode}.` + WORK + PLAYBOOKS[screen] + (tools.some(t => t.name === "make_artwork") ? ART : "") + notes
    : allowEdits ? SOUL : SOUL + "\nRead-only request. Only retrieve and explain. For edits, offer a draft and tell the GM to enable Allow edits for this request.";
  // A campaign is made by Relic, step by step. The Librarian only hears that one is wanted, and which idea was chosen.
  const makes = Boolean(task && takesJobs(screen));
  const inPlay = running?.stage === "running";
  const preparing = screen === "prepare" ? prep : null;
  const asked = history.findLastIndex(m => m.speaker === "librarian");
  let ready: ReadyAct | null = makes && !resume ? saysReady(ask) ?? answersWhat(history[asked]?.body, ask, wished(history.slice(0, asked + 1))) ?? answersWhere(history[asked]?.body, ask, wished(history.slice(0, asked + 1))) : null;
  let act = makes && !resume && !ready ? plainAct(campaign, ask, saysJustDoIt(ask), answers) ?? (inPlay && saysNext(ask) ? { do: "next" } : inPlay && asksNext(ask) && !await notYet(db(), view.worldId, running!) ? { do: "next", steer: ask } : null) : null as Act | null;
  const talk = makes && !resume ? campaignTools(campaign, { ask, before: history.filter(m => m.speaker === "gm" && m.body.trim() !== ask.trim()).map(m => m.body.trim()) }, chosen => { act = chosen; }).concat(inPlay ? [nextTool(chosen => { act = chosen; })] : [], [readyTool(chosen => { ready = chosen; })]) : [];
  const turn={worldId:view.worldId,soul,brief:(deals?.(0)??brief)+(makes?sayOpen(campaign):""),history,ask,...(pace?{pace}:{})};
  const metered={...turn,...(task?{meter:meter(db(),view.worldId,"assistant",task.id),signal:task.signal}:{})};
  const campaigning=(): Work => {
    const reads=deals&&readBy(true),own=taskTools({repository,compositionId:view.compositionId,catalogue:sources,here:vantage.here,prep},{...task!,mode:task!.mode==="collaborative"?"auto":task!.mode}),offers=[searchTool(repository,view.worldId,sources.cite),...offered(screen,own)];
    return {provider,turn:metered,world:view.worldId,composition:view.compositionId,task:task!,chat,campaign,running,cards:view.cards,selected:[...vantage.selectedCardIds,...(vantage.focusCardId?[vantage.focusCardId]:[])],tools:reads?reads(offers):offers,own,sources,known:known!,notes,brief,openPrep:async id=>repository.openPrep(asCompositionId(id)),settled:said,goal:resume?.goal??ask,job:resume?.job,dealt:deals,reads:reads||undefined};
  };
  const usual=task&&!resume&&saysUndo(ask)
    // Relic can do this itself, exactly, so no model is asked.
    ?takeBack(task)
    :task
    // Collaborative work waits for the GM piece by piece, so there is nothing to run ahead with.
    ?resume||task.mode!=="collaborative"&&takesJobs(screen)
      ?runJob({dealt:deals,reads,provider,turn:metered,tools:[...tools,...talk],task,sources,resume,untouched:async spots=>{
        const now=(await repository.openComposition(view.compositionId))?.cards??[];
        return [...spots].every(([id,at])=>now.some(card=>card.objectId===id&&card.layout.x===at.x&&card.layout.y===at.y));
      }})
      :taskResponse(provider,metered,[...tools,...talk])
    :provider.converse(turn,allowEdits?tools:tools.filter(tool=>!tool.writes));
  const conversation=resume&&getsReady(resume.job)?runReady(campaigning(),null,preparing):resume&&campaign?runCampaign(campaigning(),{do:"resume"}):(async function*(){
    // A map or picture to build on has to be there before a story can start from it.
    let painting=false;
    if(!act&&!ready)for await(const event of usual){
      if(act||ready)break;
      if(event.type==="acted"&&event.effect.kind==="art")painting=true;
      yield event.type==="done"&&painting&&makes&&saysStory(ask)?{...event,body:`${event.body}\n\nOnce you like what you see, say “build a story on this” and we’ll work it out together.`}:event;
    }
    if(ready)yield* runReady(campaigning(),ready,preparing);
    else if(act)yield* runCampaign(campaigning(),act);
  })();

  return (async function* stream(): AsyncIterable<WireEvent> {
    // What was done, kept so that a turn which acted without speaking still
    // leaves an account of itself in the transcript.
    const acts: string[] = [];

    /*
     * What each round trip cost. A turn that searches twice before answering is
     * three calls to the provider and one cost to the GM, so they are summed
     * here rather than reported one by one — the transcript's unit is the turn,
     * and so is the question anybody asks about spend.
     *
     * These never reach the browser as tokens. Pricing needs the rate table and
     * `LIBRARIAN_RATES`, both of which are the server's, so `done` carries a
     * priced reckoning instead.
     */
    const costs: Spend[] = [];

    for await (const event of conversation) {
      if (event.type === "acted") acts.push(event.note);
      if (event.type === "spent") {
        costs.push(event.spend);
        continue;
      }
      if (event.type !== "done") {
        yield event;
        continue;
      }

      const body = event.body.trim() || summarise(acts);
      if (!body) {
        // Nothing said and nothing done. Recording it would put a silent turn
        // into every later prompt, reading as a question the Librarian ignored.
        yield { type: "failed", message: "The Librarian had nothing to say." };
        continue;
      }

      const spend = combine(costs);
      const cited = citedSources(body, sources.sources());
      await repository.recordExchange({
        worldId: view.worldId,
        compositionId: view.compositionId,
        ask,
        answer: body,
        sources: cited,
        spend,
        ...(chat ? { chat: { id: chat, name: nameFrom(resume?.goal ?? ask) } } : {})
      });
      // Nobody waits for this. Until it is done, the older words are simply sent whole.
      if (chat && task) void condense(provider, view.worldId, chat).catch(() => {});
      yield {
        type: "done",
        body,
        sources: cited,
        spent: reckon({ turns: spend ? 1 : 0, byModel: spend ? [spend] : [] })
      };
    }
  })();
}

async function* takeBack(task:Task):AsyncIterable<LibrarianEvent>{
  const undone=await undoLast(task);
  if(undone.reload)yield {type:"acted",note:undone.told,effect:{kind:"undone",removed:undone.removedCompositions??[]}};
  yield {type:"done",body:undone.told};
}

/**
 * What to record when the Librarian worked but did not speak.
 *
 * The transcript is part of every later prompt, so a turn that moved half the
 * Desk and then said nothing would replay as though the request had been
 * ignored — and the GM scrolling back would find no account of why their world
 * changed. The notes the tools already produced are that account.
 */
function summarise(acts: readonly string[]): string {
  if (acts.length === 0) return "";
  return acts.join(" ");
}
