"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Point } from "@/lib/desk/viewport";
import type { Effect, LibrarianMessage, Source, WireEvent } from "@/lib/librarian/model";
import { EFFORTS, type ModelChoice } from "@/lib/librarian/models";
import { sayMoney, saySize, type Reckoning } from "@/lib/librarian/spend";
import type { CardId, CompositionId, DeskCard, ObjectRef, SessionId } from "@/lib/world/model";
import { CarriageFooter, CarriageHeader, CarriageLauncher, CarriageSection, CarriageShell } from "@/components/carriage/carriage";
import { Button } from "@/components/ui/control";
import {JobProgress} from "@/components/librarian/job-progress";
import type {JobView} from "@/lib/librarian/job";
import {promptsFor,type Chosen} from "@/components/librarian/prompts";
import {CarriedOver,ChatBar,NotesPage,SuggestedNote,type ChatAct} from "@/components/librarian/chats";
import type {Chat} from "@/lib/librarian/chats";
import type {Suggestion} from "@/lib/librarian/notes";
import {Pitches} from "@/components/librarian/pitches";
import {answersIn,StoryHeard,StoryQuestions,type Taps} from "@/components/librarian/interview";
import {MAKE,sayAnswers,type Answer,type StoryView} from "@/lib/librarian/campaign/brief";
import type {PitchView} from "@/lib/librarian/campaign/store";
import {RecentWork,type Step} from "@/components/librarian/recent-work";
import {VoiceControls,useReplies} from "./voice-controls";
import { LibrarianComposer } from "@/components/librarian/librarian-composer";
import type { WorkspaceCarriageRenderProps } from "@/components/workspace/workspace-shell";

import styles from "./desk.module.css";

/**
 * The Librarian's carriage.
 *
 * A persistent, collapsible column beside the world — not a chat destination.
 * That distinction is the whole reason it lives here rather than at a route:
 * the canvas stays visible and keeps working while a long exchange sits open
 * next to it, and what the GM is looking at *is* the subject of the
 * conversation.
 *
 * Which makes the context line under the header load-bearing rather than
 * decorative. The current composition, focus, and selection reach the Librarian
 * implicitly, and implicit context that cannot be seen is indistinguishable from
 * a Librarian guessing. The line says what it can see, in the same words the
 * canvas uses.
 *
 * The Librarian now works as well as answers, and the carriage shows that as it
 * happens: an `acted` event carries a change that has *already* committed, so
 * the note goes into the transcript and the effect goes straight to the Desk.
 * Each request defaults to reading. Edit access lasts for one turn.
 *
 * Sources remain the one thing that is not the Librarian acting: clicking one
 * brings that object onto the composition, and that is the GM's own retrieval
 * gesture — the same one search and relationships already use.
 */

type Streaming = Readonly<{
  /** The chat it was asked in. The GM may look at another while it is answered. */
  chat: string | null;
  ask: string;
  scope: string;
  said: string;
  consulting: string | null;
  /** What has been done so far this turn, in the order it was done. */
  did: readonly string[];
  failure: string | null;
}>;

const IDLE: Streaming | null = null;

export function Librarian({
  staging=false,
  story,
  open,
  onOpenChange,
  compositionId,
  compositionName,
  sessionId = null,
  sessionLabel = null,
  focusCardId,
  focusLabel,
  selectedCardIds,
  chosen,
  onFollowSource,
  onActed,
  onChanged,
  opener,
  pulse,
  here,
  carriage,
  request = fetch
}: {
  staging?:boolean;
  story?:import("@/lib/librarian/model").Vantage["story"];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  compositionId: CompositionId;
  compositionName: string;
  /**
   * The Session being prepared on this Desk, when it is in Prepare. Sent with
   * every turn so the Librarian reads tonight; the server resolves it and
   * ignores one that is not this world's.
   */
  sessionId?: SessionId | null;
  /** How the Session is named to the GM: "Session 12". */
  sessionLabel?: string | null;
  focusCardId: CardId | null;
  /** What the focused thing is called, so the carriage says it the same way. */
  focusLabel: string | null;
  selectedCardIds: readonly CardId[];
  /** What is open or selected, by name, so an empty chat can suggest something about it. */
  chosen?: readonly Chosen[];
  onFollowSource: (ref: ObjectRef) => void;
  /** Something the Librarian changed, already committed, for the Desk to adopt. */
  onActed: (effect: Effect, /** One of many. Take it in without moving the GM's view. */ quiet?: boolean) => void;
  /** A request finished or a proposal was decided, whether or not the world changed. */
  onChanged?: () => void;
  /** Words to begin the next request with, put there by something outside the carriage. */
  opener?: {text:string;/** The GM has already asked, by pressing something elsewhere. */send?:boolean}|null;
  /** Moves on when a proposal was decided outside the carriage. */
  pulse?: number;
  /** Where the GM is looking. Asked for at send time, never held as state. */
  here: () => Point | null;
  carriage?: WorkspaceCarriageRenderProps;
  /** Injectable HTTP boundary for isolated stories; production uses the real route. */
  request?: typeof fetch;
}) {
  const [messages, setMessages] = useState<readonly LibrarianMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(true);
  const [mode,setMode]=useState("auto");
  const [models,setModels]=useState<readonly ModelChoice[]>([]);
  const [usual,setUsual]=useState("");
  const [picked,setPicked]=useState<{model?:string;effort?:string}>({});
  const reopen=useRef(onOpenChange);
  useEffect(()=>{reopen.current=onOpenChange;});
  useEffect(()=>{try{if(sessionStorage.getItem(RETURNING)){sessionStorage.removeItem(RETURNING);reopen.current?.(true);}}catch{/* The same. */}},[]);
  useEffect(()=>{try{setPicked(JSON.parse(localStorage.getItem(PICKED)??"{}"));}catch{/* A choice that cannot be read is no choice. */}},[]);
  const pick=(change:{model?:string;effort?:string})=>setPicked(was=>{
    const next={...was,...change};
    try{localStorage.setItem(PICKED,JSON.stringify(next));}catch{/* Kept for this visit only. */}
    return next;
  });
  const abort=useRef<AbortController|null>(null);
  const activeTask=useRef<string|null>(null);
  const requestPending = useRef(false);
  // A job outlives the page that asked for it, so it may be running with no request open here.
  const [job,setJob]=useState<JobView|null>(null);
  /** A session the last request made ready. The next step is one press away. */
  const [prepared,setPrepared]=useState<{id:string;title:string}|null>(null);
  const away=Boolean(job?.running)&&!requestPending.current;
  function stop(){
    const id=activeTask.current??(job?.running?job.task:null);
    if(!id)return;
    setJob(was=>was?{...was,running:false}:was);
    activeTask.current=null;
    abort.current?.abort();
    void request("/api/librarian",{method:"PATCH",headers:{"content-type":"application/json"},
      body:JSON.stringify({action:"cancel",id}),keepalive:true})
      .then(response=>{
        if(!response.ok)throw Error();
        if(!activeTask.current)setLoaded(false);
      }).catch(()=>setReviewError("That may not have stopped. Look in Review to see what was done."));
  }
  const [steps,setSteps]=useState<Step[]>([]);
  const [acceptInk,setAcceptInk]=useState(true);
  const [view,setView]=useState<"conversation"|"review"|"notes">("conversation");
  const [chat,setChat]=useState<Chat|null>(null);
  const chatId=chat?.id??null;
  const shown=useRef(chatId);
  shown.current=chatId;
  /** Said while a chat is being opened or summed up. */
  const [moving,setMoving]=useState<string|null>(null);
  const [suggestions,setSuggestions]=useState<readonly Suggestion[]>([]);
  /** Ideas offered in this chat, until one is chosen. */
  const [campaign,setCampaign]=useState<PitchView|null>(null);
  /** Questions about a new story, or the story waiting to be read over. */
  const [asking,setAsking]=useState<StoryView|null>(null);
  const [taps,setTaps]=useState<Taps>({});
  const onTable=asking?.questions.map(q=>q.ask).join("\n")??"";
  useEffect(()=>{setTaps({});},[asking?.id,onTable]);
  // Changes to the story are saved one after another, and building waits for the last of them.
  const edits=useRef<Promise<void>>(Promise.resolve());
  /** Typed instead of tapped, or as well: what was already tapped goes with it. */
  function send(){
    const answers=asking?.stage==="asking"?answersIn(taps).filter(a=>a.pick||a.own):[];
    void ask(answers.length?sayAnswers(asking!.questions.filter(q=>answers.some(a=>a.about===q.about)),answers)+"\n"+draft:draft,undefined,answers.length?{answers,typed:draft}:undefined);
  }
  function editStory(change:{lines?:Record<string,string>;without?:string}){
    const id=asking?.id;
    if(!id)return;
    edits.current=edits.current.then(async()=>{
      try{
        const response=await request("/api/librarian",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({action:"story",id,...change})});
        if(!response.ok)throw Error();
        setAsking(((await response.json()) as {asking:StoryView}).asking);
        setReviewError("");
      }catch{setReviewError("That change to the story wasn’t saved. Try again.");}
    });
  }
  const pendingCount=steps.filter(s=>s.status==="pending").length;
  // A sketch is decided on the canvas it is drawn on.
  const sketchOnly=story?.view==="story"&&steps.every(s=>s.status!=="pending"||s.operation==="sketch_story");
  const [reviewError,setReviewError]=useState("");
  async function review(id:string,action:string,draft?:Record<string,unknown>,showConflict?: (message:string)=>void,ink?:boolean){
    try{
      const response=await request("/api/librarian",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({id,action,draft,ink})});
      if(!response.ok) throw Error();
      const result=await response.json();
      if(result.reload){
        readAgain(result.removedCompositions?.includes(compositionId)?"/":undefined);
        return;
      }
      if(result.effect?.kind==="session"&&steps.some(s=>s.id===id&&s.operation==="start_session")){
        window.location.assign("/session/"+result.effect.sessionId);return;
      }
      if(showConflict){showConflict(result.told||"That may not have been undone. Look in Review to see.");return;}
      if(result.effect) acted.current(result.effect);
      setReviewError(result.told??"");
      setLoaded(false);
      changed.current?.();
    }catch{(showConflict??setReviewError)("That change may not have been saved. Look in Review before you try again.")}
  }
  /** Go to another chat, or change this one. What is being answered carries on where it was asked. */
  const act:ChatAct=async(action,id,title)=>{
    setMoving(action==="continue"?"Summing up…":null);
    try{
      const response=await request("/api/librarian/chats",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action,id,title})});
      if(!response.ok)throw Error();
      const next=((await response.json()) as {chat:Chat|null}).chat;
      setReviewError("");
      // Another chat put away leaves the GM where they are.
      if(!next||action==="archive"&&id!==chatId)return true;
      setChat(next);
      if(next.id!==chatId){setMessages([]);setCampaign(null);setAsking(null);setPrepared(null);followLatest.current=true;setLoaded(false);}
      setView("conversation");
      requestAnimationFrame(()=>field.current?.focus({preventScroll:true}));
      return true;
    }catch{setReviewError("That chat couldn’t be opened. Try again.");return false;}
    finally{setMoving(null);}
  };
  async function decideNote(id:string,where:"world"|"everywhere"|null){
    try{
      const response=await request("/api/librarian/notes",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({suggestion:id,where})});
      if(!response.ok)throw Error();
      const {told}=await response.json() as {told?:string};
      setReviewError(told??"");
      if(!told)setSuggestions(was=>was.filter(s=>s.id!==id));
    }catch{setReviewError("That note couldn’t be saved. Try again.");}
  }
  function closeJob(){
    if(!job)return;
    setJob(null);
    void request("/api/librarian",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({action:"close-job",id:job.task})}).catch(()=>{});
  }
  const [draft, setDraft] = useState("");
  const [turn, setTurn] = useState<Streaming | null>(IDLE);
  /*
   * What this world's conversation has cost, over its whole life — priced on
   * the server, because the rates live there. Held as state and advanced by
   * each `done` rather than refetched, so the meter moves the moment a turn
   * lands instead of at the next time the carriage happens to open.
   */
  const [spent, setSpent] = useState<Reckoning>(NOTHING_YET);

  const field = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  // While a Session is being prepared, it is the scope the GM is working in —
  // the Desk is only where that work is laid out.
  const session = sessionId ? (sessionLabel ?? "this Session") : null;
  const prompts = promptsFor({ chosen, session, staging, story: story?.view });
  const where = session ?? compositionName;
  const scope = [where, focusLabel ? `Focus: ${focusLabel}` : null, selectedCardIds.length ? `${selectedCardIds.length} selected` : null].filter(Boolean).join(" · ");
  // A running stream must use current workspace visibility, even after collapse.
  const acted = useRef(onActed);
  acted.current = onActed;
  const changed = useRef(onChanged);
  changed.current = onChanged;

  // Decided elsewhere, so what is listed here is out of date.
  const heard = useRef(pulse);
  useEffect(() => { if (heard.current !== pulse) { heard.current = pulse; if (!requestPending.current) setLoaded(false); } }, [pulse]);
  const begun = useRef<typeof opener>(null), [handed, setHanded] = useState<string | null>(null);
  useEffect(() => {
    if (!opener || !open || begun.current === opener) return;
    begun.current = opener;
    setView("conversation");
    if (opener.send) { setHanded(opener.text); return; }
    setDraft(opener.text);
    requestAnimationFrame(() => { const input = field.current; input?.focus({ preventScroll: true }); input?.setSelectionRange(input.value.length, input.value.length); });
  }, [opener, open]);

  /*
   * The conversation is fetched when the carriage first opens, not when the page
   * loads. It is world state the GM has not asked to see, and a collapsed
   * carriage should cost nothing.
   */
  useEffect(() => {
    if (!open || loaded) return;
    let live = true;
    void (async () => {
      try {
        const response = await request(
          `/api/librarian?composition=${encodeURIComponent(compositionId)}${chatId ? `&chat=${chatId}` : ""}`
        );
        if (response.ok) {
          const body = (await response.json()) as {
            ready: boolean;
            messages: readonly LibrarianMessage[];
            chat?: Chat;
            suggestions?: readonly Suggestion[];
            campaign?: PitchView | null;
            asking?: StoryView | null;
            steps?:typeof steps;
            job?:JobView|null;
            acceptInk?:boolean;
            spent?: Reckoning;
            models?: readonly ModelChoice[];
            model?: string;
          };
          if (!live) return;
          setModels(body.models??[]);
          setUsual(body.model??"");
          setSteps(body.steps??[]);
          setJob(body.job??null);
          setAcceptInk(body.acceptInk!==false);
          setMessages(body.messages);
          setChat(body.chat ?? null);
          setSuggestions(body.suggestions ?? []);
          setCampaign(body.campaign ?? null);
          setAsking(body.asking ?? null);
          setReady(body.ready);
          // Optional, and defaulted rather than trusted. A meter is the least
          // important thing in this panel and must never be the reason a
          // conversation fails to open — which is exactly what reading
          // `spent.turns` off an absent field would do.
          setSpent(body.spent ?? NOTHING_YET);
        } else {
          if (live) setReady(false);
        }
      } catch {
        if (live) setReady(false);
      } finally {
        if (live) setLoaded(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [open, loaded, compositionId, request, chatId]);

  // Keep up with a job this page is not streaming: tick items off, and show each card as it arrives.
  useEffect(() => {
    if (!away || !loaded) return;
    let live = true, known: Map<string, number> | null = null;
    const arrived = new Set<CardId>();
    const look = async () => {
      try {
        const response = await request(`/api/librarian?job=1&composition=${encodeURIComponent(compositionId)}`);
        if (!response.ok || !live) return;
        const body = (await response.json()) as { job: JobView | null; cards: readonly DeskCard[] };
        if (!live) return;
        // The first look also catches up on cards made since this page was drawn.
        const made = new Set<string>(body.job?.items.flatMap(item => item.made.map(ref => ref.objectId)) ?? []);
        const fresh = body.cards.filter(card => known ? known.get(card.cardId) !== card.cardVersion : made.has(card.objectId));
        known = new Map(body.cards.map(card => [card.cardId, card.cardVersion]));
        if (fresh.length) acted.current({ kind: "cards", cards: fresh }, true);
        for (const card of fresh) arrived.add(card.cardId);
        if (body.job?.running) setJob(body.job);
        else { if (arrived.size) acted.current({ kind: "attend", cardIds: [...arrived] }); setLoaded(false); changed.current?.(); }
      } catch { /* The next look may get through. */ }
    };
    void look();
    const timer = setInterval(() => void look(), 3000);
    return () => { live = false; clearInterval(timer); };
  }, [away, loaded, compositionId, request]);

  useEffect(() => {
    if (open) field.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    // The browser moves the conversation too, when what is in it grows or shrinks. Only the GM's own hand counts.
    let touched = -Infinity;
    const hands = ["wheel", "touchmove", "pointerdown", "keydown"] as const, hand = () => { touched = performance.now(); };
    const track = () => {
      if (performance.now() - touched > 600) return;
      hand();
      followLatest.current = node.scrollHeight - node.clientHeight - node.scrollTop < 48;
    };
    for (const name of hands) node.addEventListener(name, hand, { passive: true });
    node.addEventListener("scroll", track, { passive: true });
    return () => { node.removeEventListener("scroll", track); for (const name of hands) node.removeEventListener(name, hand); };
  }, [open]);

  // Follow new words unless the GM has scrolled back to read an earlier answer.
  useEffect(() => {
    const node = scroller.current;
    if (!node || !followLatest.current || !open) return;
    // Ideas are read from the first one down, with the words that introduce them above.
    const offer = turn ? null : node.querySelector<HTMLElement>("[data-offer]");
    node.scrollTop = offer ? node.scrollTop + offer.getBoundingClientRect().top - node.getBoundingClientRect().top - 96 : node.scrollHeight;
  }, [messages, turn, job, open, campaign, asking?.id, asking?.stage, onTable]);

  // What waits for a decision is at the top of Review, and the newest words are at the end of the conversation.
  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = view === "conversation" ? node.scrollHeight : 0;
  }, [view]);

  const {speak,controls:voiceSettings}=useReplies(staging);
  const ask = useCallback(
    async (question: string, resume?: string, tapped?: Readonly<{answers:readonly Answer[];/** What is in the composer as well. */typed:string}>) => {
      const said = question.trim();
      if (!said || said.length > 4000 || !loaded || !ready || requestPending.current) return;

      requestPending.current = true;
      abort.current=new AbortController();
      activeTask.current=resume??crypto.randomUUID();
      if(!resume)setJob(null);
      setPrepared(null);
      followLatest.current = true;
      setDraft("");
      const askedIn = shown.current;
      setTurn({ chat: askedIn, ask: said, scope, said: "", consulting: null, did: [], failure: null });
      let launched:string|undefined,undone:readonly string[]|undefined;
      let completed = false;
      let failed = false;
      let working = false;
      const arrived = new Set<CardId>();
      const fail = (message: string) => {
        failed = true;
        setTurn(was => was ? { ...was, failure: message } : was);
        // Never overwrite a next question the GM began while this turn ran.
        if (shown.current === askedIn) setDraft(was => was || (tapped ? tapped.typed : said));
      };

      try {
        const response = await request("/api/librarian", {
          method: "POST",
          signal:abort.current.signal,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            compositionId,
            story,
            sessionId,
            focusCardId,
            selectedCardIds,
            // Where the GM is looking, so what the Librarian brings arrives in
            // front of them rather than wherever the world happens to be empty.
            here: here(),
            mode,taskId:activeTask.current,...(askedIn?{chatId:askedIn}:{}),...picked,
            ask: said,...(tapped?{answers:tapped.answers}:{}),...(resume?{resume:true}:{})
          })
        });

        if (!response.ok || !response.body) {
          const problem = (await response.json().catch(() => null)) as { error?: string } | null;
          fail(problem?.error ?? "The Librarian could not answer. Your question is kept below.");
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let pending = "";

        const readLine = (line: string) => {
            if (completed) return;
            if (!line.trim()) return;
            // One declaration, shared with the route. The wire used to be agreed
            // by hand at both ends, which held until an event kind was added.
            const event = JSON.parse(line) as WireEvent;

            if (event.type === "text") {
              setTurn((was) => (was ? { ...was, said: was.said + event.text } : was));
            } else if (event.type === "consulting") {
              setTurn((was) => (was ? { ...was, consulting: event.note } : was));
            } else if (event.type === "job") {
              working = event.job.running;
              setJob(event.job);
              // The view stays where the GM left it while the work arrives. Then all of it is shown.
              if (!working && arrived.size) acted.current({ kind: "attend", cardIds: [...arrived] });
            } else if (event.type === "acted") {
              /*
               * The world has already changed — this is the browser catching up,
               * not being asked permission. Applying it here rather than at the
               * end of the turn is the point: the Desk moves while the Librarian
               * is still talking, so its work is something the GM watches happen
               * rather than something a panel claims afterwards.
               */
              if(event.effect.kind==="session"&&event.effect.live)launched=event.effect.sessionId;
              if(event.effect.kind==="session"&&!event.effect.live)setPrepared({id:event.effect.sessionId,title:event.effect.title??"The session"});
              if(event.effect.kind==="story"&&event.effect.prepared)setPrepared(event.effect.prepared);
              if(event.effect.kind==="undone")undone=event.effect.removed;
              if (working) acted.current(event.effect, true);
              else acted.current(event.effect);
              if (working && event.effect.kind === "cards") for (const card of event.effect.cards) arrived.add(card.cardId);
              setTurn((was) =>
                was ? { ...was, consulting: null, did: [...was.did, event.note] } : was
              );
            } else if (event.type === "failed") {
              fail(event.message);
            } else if (event.type === "done") {
              // The server has recorded the exchange; adopt its version rather
              // than the streamed text, so what is shown is what was stored.
              completed = true;
              if(!launched)speak(event.body);
              if (shown.current === askedIn) setMessages((was) => [
                ...was,
                provisional("gm", said),
                provisional("librarian", event.body, event.sources)
              ]);
              setSpent((was) => spentAlso(was, event.spent));
              setTurn(IDLE);
            }
        };
        try {
          for (;;) {
            const { done, value } = await reader.read();
            pending += decoder.decode(value, { stream: !done });
            const lines = pending.split("\n");
            pending = lines.pop() ?? "";
            for (const line of lines) readLine(line);
            if (done) { readLine(pending); break; }
          }
        } finally {
          reader.releaseLock();
        }
      } catch {
        // The connection went, or the GM pressed Stop. The checklist says how far it got.
        if (working) { completed = true; setTurn(IDLE); }
        if (!completed && !failed) fail(abort.current?.signal.aborted?"Stopped. Anything already done is in Review.":"The conversation was interrupted. Your question is kept below.");
      } finally {
        if (!completed && !failed) fail("The conversation ended before the answer was complete. Your question is kept below.");
        requestPending.current = false;
        abort.current=null;
        activeTask.current=null;
        if(launched&&request===fetch)window.location.assign("/session/"+launched);
        // The board holds its own copy of every card, so work taken back is shown by reading the page again.
        else if(undone&&!story&&request===fetch)readAgain(undone.includes(compositionId)?"/":undefined);
        else if(request===fetch) setLoaded(false);
        changed.current?.();
      }
    },
    [speak,mode,picked,story, compositionId, focusCardId, here, loaded, ready, request, scope, selectedCardIds, sessionId]
  );

  useEffect(() => {
    if (!handed || !loaded || !ready || requestPending.current) return;
    setHanded(null);
    void ask(handed);
  }, [handed, loaded, ready, turn, ask]);

  if (!open && !carriage) {
    return <CarriageLauncher side="right" label="Librarian" variant="librarian" controls="carriage-librarian" onOpen={() => onOpenChange(true)} />;
  }

  const settled = turn?.failure ?? null;
  // A turn is drawn in the chat it was asked in, and only mentioned in the others.
  const asked = turn && turn.chat === chatId ? turn : null, elsewhere = Boolean(turn && !turn.failure && !asked);

  return (
    <CarriageShell {...carriage} side="right" id="carriage-librarian" variant="librarian" ariaLabel="Librarian"
      header={<CarriageHeader side="right" title="Librarian" variant="librarian" status={turn && !turn.failure || away ? "Working" : !loaded ? "Opening" : ready ? "Ready" : "Offline"} statusTone={!loaded || !ready || away || (turn && !turn.failure) ? "quiet" : "ready"} onCollapse={carriage?.onCollapse ?? (() => onOpenChange(false))} />}
      context={<CarriageSection density="compact">
          {/* Conversation and Review are two views of one Librarian. What it can
              read is shown on the composer, so it is not repeated here. */}
          {loaded&&!chat?null:<ChatBar chat={chat} busy={moving} act={act} onNotes={()=>setView("notes")} request={request}/>}
          <div className={styles.librarianViews}>
            <div role="tablist" aria-label="Librarian views" className={styles.librarianTabs}>
              <button type="button" role="tab" id="librarian-tab-conversation" aria-controls="librarian-conversation" aria-selected={view==="conversation"} onClick={()=>setView("conversation")}>Conversation</button>
              <button type="button" role="tab" id="librarian-tab-review" aria-controls="librarian-review" aria-selected={view==="review"} onClick={()=>setView("review")}>
                Review{pendingCount?<span className={styles.librarianCount} aria-label={pendingCount+" waiting for you"}>{pendingCount}</span>:null}
              </button>
            </div>
          </div>
      </CarriageSection>}
      scrollRef={scroller}
      footer={<CarriageFooter>
        <div className={styles.librarianControls}>
          {/* How far the Librarian may go on its own. The option names say it in plain words. */}
          <label className={styles.librarianMode}>
            {models.length?null:<span className={styles.librarianModeLabel}>Mode</span>}
            <select className={styles.librarianSelect} aria-label="Working mode" title={MODES[mode]} value={mode} disabled={Boolean(turn&&!turn.failure)} onChange={e=>setMode(e.target.value)}>
              <option value="auto">Auto</option>
              <option value="autonomous">Go ahead</option>
              <option value="collaborative">Ask first</option>
            </select>
            <Chevron/>
          </label>
          {voiceSettings?<span className={styles.librarianActions}><span className={styles.librarianVoice}>{voiceSettings}</span></span>:null}
          {/* For comparing models while Relic is built. The server decides whether it is offered. */}
          {models.length?<>
            <label className={styles.librarianMode}>
              <select className={styles.librarianSelect} aria-label="Model" value={models.some(m=>m.id===picked.model)?picked.model:""} disabled={Boolean(turn&&!turn.failure)} onChange={e=>pick({model:e.target.value||undefined})}>
                <option value="">{models.find(m=>m.id===usual)?.label??"Usual model"}</option>
                {models.filter(m=>m.id!==usual).map(m=><option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <Chevron/>
            </label>
            <label className={styles.librarianMode}>
              <select className={styles.librarianSelect} aria-label="Thinking" value={picked.effort??""} disabled={Boolean(turn&&!turn.failure)} onChange={e=>pick({effort:e.target.value||undefined})}>
                <option value="">Usual effort</option>
                {EFFORTS.map(level=><option key={level} value={level}>{level[0]!.toUpperCase()+level.slice(1)} effort</option>)}
              </select>
              <Chevron/>
            </label>
          </>:null}
        </div>
        <LibrarianComposer onStop={stop} meta={<Meter spent={spent} />} accessory={open?<VoiceControls key={mode+compositionId+sessionId+String(staging)+(story?.id??"")+focusCardId+selectedCardIds.join()} disabled={!ready||!loaded||Boolean(turn&&!turn.failure)||Boolean(draft)} submit={text=>void ask(text)}/>:null} value={draft} onChange={setDraft} onSubmit={send} inputRef={field}
          status={!loaded ? "opening" : !ready ? "unavailable" : turn && !turn.failure || away ? "submitting" : "idle"}
          scope={session
            ? `${session}${focusLabel ? ` · ${focusLabel}` : selectedCardIds.length ? ` · ${selectedCardIds.length} selected` : ""}`
            : focusLabel ? `Focus · ${focusLabel}` : `${compositionName}${selectedCardIds.length ? ` · ${selectedCardIds.length} selected` : ""}`} />
      </CarriageFooter>}
    >
      {view==="review"?<div id="librarian-review" role="tabpanel" aria-labelledby="librarian-tab-review" className={styles.librarianReview}>
        <RecentWork steps={steps} review={review} inkByDefault={acceptInk} onFollowSource={onFollowSource} error={reviewError}/>
      </div>:null}
      {view==="notes"?<NotesPage request={request} onDone={()=>setView("conversation")} onSuggest={ready&&!(turn&&!turn.failure)?()=>{setView("conversation");void ask("Think up how this world should sound, from what is already in it, and set it.");}:undefined}/>:null}
      <div hidden={view!=="conversation"} id="librarian-conversation" aria-labelledby="librarian-tab-conversation" className={styles.librarianStream} role="log" aria-label="Librarian conversation" aria-live="polite" aria-relevant="additions" aria-busy={Boolean(turn && !turn.failure)}>
        {!loaded ? <p className={styles.carriageNote}>Opening the conversation…</p> : null}

        {chat?<CarriedOver chat={chat} onOpen={id=>void act("open",id)}/>:null}
        {loaded && ready && messages.length === 0 && !asked ? (
          <div className={styles.beginnings}>
            <p className={styles.carriageNote}>Ask a question, or ask for something new. Anything the Librarian makes starts in pencil.</p>
            {/* Not while the GM is writing something of their own: choosing one would replace it. */}
            {!draft || prompts.includes(draft) ? <ul aria-label="Things to ask">{prompts.map(text => <li key={text}><button type="button" onClick={() => {
              setDraft(text);
              requestAnimationFrame(() => { field.current?.focus({ preventScroll: true }); field.current?.setSelectionRange(text.length, text.length); });
            }}>{text}</button></li>)}</ul> : null}
          </div>
        ) : null}

        {messages.map((message, i) => (
          <Said key={message.id} message={message} onFollowSource={onFollowSource} onAnswer={ready && !turn && i === messages.length - 1 ? answer => void ask(answer) : undefined}
 />
        ))}

        {asked ? (
          <>
            <article className={styles.saidGm} aria-label="You">
              <p className={styles.saidBody}>{asked.ask}</p>
            </article>
            <article className={styles.saidLibrarian} aria-label="Librarian">
              <p className={styles.requestScope}>Sent from {asked.scope}</p>
              {/* What was done, kept visible above whatever is being said about
                  it. The Desk has already changed; this is the account of why,
                  and it must not disappear behind the answer. */}
              {job ? null : asked.did.map((act, i) => (
                <p key={i} className={styles.acted}>
                  {act}
                </p>
              ))}
              {job && !settled ? <JobProgress job={job} onFollow={onFollowSource} /> : null}
              {asked.consulting && !asked.said ? (
                <p className={styles.consulting}>{asked.consulting}…</p>
              ) : null}
              {asked.said ? (
                <p className={styles.saidBody}>
                  {spoken(asked.said)}
                  {!settled ? <span className={styles.cursor} aria-hidden="true" /> : null}
                </p>
              ) : null}
              {!asked.said && !asked.consulting && asked.did.length === 0 && !settled ? (
                <p className={styles.consulting}>Reading…</p>
              ) : null}
              {settled ? <p className={styles.carriageProblem} role="alert">{settled} Look over what was done above before you send it again.</p> : null}
            </article>
          </>
        ) : null}
        {elsewhere && turn?.chat ? <div className={styles.librarianPending} role="status">
          <span>Still working in another chat.</span>
          <Button variant="secondary" density="compact" onClick={()=>void act("open",turn.chat!)}>Go to it</Button>
        </div> : null}
        {job && (!asked || asked.failure) ? <JobProgress job={job} onFollow={onFollowSource} onClose={closeJob}
          onContinue={() => { setTurn(IDLE); void ask("Continue", job.task); }} /> : null}
        {campaign&&loaded&&ready&&!(turn&&!turn.failure)&&!job?.running?<Pitches campaign={campaign} onSay={words=>void ask(words)}/>:null}
        {asking&&loaded&&ready&&!(turn&&!turn.failure)&&!job?.running?asking.stage==="asking"
          ?<StoryQuestions story={asking} taps={taps} onTaps={setTaps} onLeave={without=>editStory({without})} onSend={enough=>{const answers=answersIn(taps);void edits.current.then(()=>ask(sayAnswers(asking.questions,answers,enough),undefined,{answers,typed:""}));}}/>
          :<StoryHeard key={asking.id} story={asking} onLine={(id,text)=>editStory({lines:{[id]:text}})} onLeave={without=>editStory({without})}
            // The line being typed is saved as it loses focus, just before this.
            onBuild={()=>void Promise.resolve().then(()=>edits.current).then(()=>ask(MAKE))}/>:null}
        {prepared&&prepared.id!==sessionId&&!(turn&&!turn.failure)?<div className={styles.librarianPending} role="status">
          <span>{prepared.title} is ready.</span>
          <Button variant="secondary" density="compact" onClick={()=>window.location.assign("/session/"+prepared.id)}>Open in Prepare</Button>
        </div>:null}
        {ready&&!(turn&&!turn.failure)?suggestions.slice(0,1).map(s=><SuggestedNote key={s.id} suggestion={s} decide={where=>void decideNote(s.id,where)}/>):null}
        {pendingCount>0&&!sketchOnly&&!(turn&&!turn.failure)?<div className={styles.librarianPending} role="status">
          <span>{pendingCount===1?"1 suggestion is":pendingCount+" suggestions are"} waiting for you.</span>
          <Button variant="secondary" density="compact" onClick={()=>setView("review")}>Review</Button>
        </div>:null}
        {reviewError&&view==="conversation"?<p className={styles.carriageNote} role="status">{reviewError}</p>:null}
        {/* The one place that explains the outage, where the answer would have appeared. */}
        {loaded && !ready ? <div className={styles.librarianRecovery}>
          <span>The Librarian can’t be reached right now. What you typed is still here, and everything else works.</span>
          <Button variant="quiet" onClick={() => { setLoaded(false); setReady(true); }}>Try again</Button>
        </div> : null}
      </div>

    </CarriageShell>
  );
}

/** A world that has never spoken to its Librarian. */
/** Undo reads the page again. The conversation it was asked in should still be there afterwards. */
const RETURNING="relic:librarian-returning";
function readAgain(to?:string){
  try{sessionStorage.setItem(RETURNING,"1");}catch{/* The panel just stays closed. */}
  if(to)window.location.assign(to);else window.location.reload();
}
const PICKED="relic:librarian-model";
const MODES:Record<string,string>={
  auto:"Adds new things in pencil. Asks before changing what is already written",
  autonomous:"Does what you ask. Stops only before changing something in ink",
  collaborative:"Asks before every change"
};
function Chevron(){return <svg aria-hidden="true" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m3 4.5 3 3 3-3"/></svg>;}

const NOTHING_YET: Reckoning = { turns: 0, tokens: 0, usd: null };

/**
 * The running total, after one more turn.
 *
 * `usd` goes null and stays null the moment any turn cannot be priced, which is
 * the same rule `reckon` applies on the server and for the same reason: a
 * figure that quietly omits the turns it did not recognise would read as a
 * small bill rather than an incomplete one.
 */
function spentAlso(was: Reckoning, turn: Reckoning | undefined): Reckoning {
  if (!turn) return was;
  return {
    turns: was.turns + turn.turns,
    tokens: was.tokens + turn.tokens,
    usd: was.usd === null || turn.usd === null ? null : was.usd + turn.usd
  };
}

/**
 * What this conversation has cost.
 *
 * Two facts of different kinds, and the wording keeps them apart. Tokens are
 * **measured** — the provider counted them and Relic stored them. Money is
 * **estimated** from a published rate that Relic cannot verify against the
 * account being billed, so it is prefixed and dimmed rather than stated. When
 * no rate is known the money simply is not shown: `AI.md` forbids the Librarian
 * from filling a gap with something plausible, and a meter beside it has no
 * business doing what the Librarian may not.
 *
 * Absent entirely before the first turn. An empty conversation showing "0
 * tokens · $0.00" would be drawing attention to a cost nobody has incurred.
 */
function Meter({ spent }: { spent: Reckoning }) {
  if (spent.turns === 0) return null;

  return (
    <p
      className={styles.meter}
      title={`${spent.tokens.toLocaleString()} tokens over ${spent.turns} turn${
        spent.turns === 1 ? "" : "s"
      }. ${
        spent.usd === null
          ? "Relic has no rate for this model — set LIBRARIAN_RATES to estimate cost."
          : // Deliberately not "published rates": the figure may have come from
            // the operator's own LIBRARIAN_RATES, and naming a source Relic
            // cannot be sure of would be the meter overstating what it knows.
            "Cost is an estimate, not a bill."
      }`}
    >
      <span>{saySize(spent.tokens)} tokens</span>
      {spent.usd !== null ? (
        <span className={styles.meterEstimate}>· ≈{sayMoney(spent.usd)}</span>
      ) : null}
    </p>
  );
}

/**
 * A recorded message. The server has already stored it; this only draws it.
 *
 * The GM's own words are rendered as written, and the Librarian's are rendered
 * with their citations resolved — which is why the two are not one component.
 */
function Said({
  message,
  onFollowSource,
  onAnswer
}: {
  message: LibrarianMessage;
  onFollowSource: (ref: ObjectRef) => void;
  /** Given only for the last thing said, while its questions can still be answered. */
  onAnswer?: (answer: string) => void;
}) {
  const [given, setGiven] = useState<Record<number, string>>({});
  if (message.speaker === "gm") {
    return (
      <article className={styles.saidGm} aria-label="You">
        <p className={styles.saidBody}>{message.body}</p>
      </article>
    );
  }

  return (
    <article className={styles.saidLibrarian} aria-label="Librarian">
      {questions(message.body).map((part, i, all) => "text" in part
        ? <p key={i} className={styles.saidBody}><Cited body={part.text} sources={message.sources} onFollowSource={onFollowSource} /></p>
        : onAnswer
          ? <div key={i} className={styles.answers} role="group" aria-label="Suggested answers">
              {part.options.map(option => <button key={option} type="button" aria-pressed={given[i] === option} onClick={() => {
                const next = { ...given, [i]: option }, asked = all.flatMap((p, n) => "options" in p ? [n] : []);
                setGiven(next);
                // One tap each, and it goes once every question has its answer.
                if (asked.every(n => next[n])) onAnswer(asked.map(n => next[n]).join(". ") + ".");
              }}>{option}</button>)}
            </div>
          : <p key={i} className={styles.answered}>{part.options.join(" · ")}</p>)}
      {message.sources.length > 0 ? (
        <p className={styles.sourceList}>
          {message.sources.map((source) => (
            <button
              key={source.n}
              type="button"
              className={styles.sourceChip}
              onClick={() => onFollowSource(source.ref)}
              title={`Open ${source.ref.label}`}
            >
              <span className={styles.sourceMark}>{source.n}</span> {source.ref.label}
            </button>
          ))}
        </p>
      ) : null}
    </article>
  );
}

const OFFERED = /^[ \t]*\[\[([^\]\n]+)\]\][ \t]*$/gm;
/** What was said, with each line of suggested answers taken out of the prose. */
function questions(body: string): ({ text: string } | { options: string[] })[] {
  const parts: ({ text: string } | { options: string[] })[] = [];
  let at = 0;
  const prose = (text: string) => { if (text.trim()) parts.push({ text: text.trim() }); };
  for (const match of body.matchAll(OFFERED)) {
    const options = [...new Set(match[1]!.split("|").map(o => o.trim()).filter(Boolean))].slice(0, 5);
    prose(body.slice(at, match.index));
    if (options.length) parts.push({ options });
    at = match.index + match[0].length;
  }
  prose(body.slice(at));
  return parts.length ? parts : [{ text: body }];
}
/** The same while it is still arriving, when a line of answers may be half there. */
const spoken = (said: string) => said.replace(/\n*[ \t]*\[\[[^\]\n]*(?:\]\]?)?/g, "");

function Evidence({id,index,revision}:{id:string;index:number;revision:string}){
  const [quote,setQuote]=useState("");
  return <><button type="button" className={styles.citation} onClick={async()=>{
    if(quote){setQuote("");return}
    try{
      const r=await fetch("/api/voice?"+new URLSearchParams({segment:id,revision}));
      const data=await r.json();
      const line=data.passages[index];
      const time=new Date(Date.parse(data.started_at)+data.position_ms+line.start*1000);
      setQuote(data.title+" · "+time.toLocaleString()+" · "+line.speaker+" “"+line.text+"”");
    }catch{setQuote("That passage could not be found.")}
  }}>Passage</button>{quote?<span> {quote} </span>:null}</>;
}
const CITATION = /\[(?:(\d{1,3})|voice:([\da-f-]{36}):(\d+):(\d+))\]/g;

/**
 * Turns `[3]` into something that can be followed.
 *
 * A number Relic cannot resolve is left as plain text rather than drawn as a
 * source. A chip that points at nothing would be the interface claiming an
 * answer was grounded when it was not.
 */
function Cited({
  body,
  sources,
  onFollowSource
}: {
  body: string;
  sources: readonly Source[];
  onFollowSource: (ref: ObjectRef) => void;
}) {
  body=body.replace(/\*\*([^*]+)\*\*/g,"$1");
  const byNumber = new Map(sources.map((source) => [source.n, source]));
  const parts: React.ReactNode[] = [];
  let at = 0;

  for (const match of body.matchAll(CITATION)) {
    const source = byNumber.get(Number(match[1]));
    const start = match.index ?? 0;
    if(match[2]&&match[4]){
      parts.push(body.slice(at,start),<Evidence key={start} id={match[2]} index={Number(match[3])} revision={match[4]}/>);
      at=start+match[0].length;
      continue;
    }
    if (!source) continue;

    if (start > at) parts.push(body.slice(at, start));
    parts.push(
      <button
        key={`${start}`}
        type="button"
        className={styles.citation}
        onClick={() => onFollowSource(source.ref)}
        title={`Open ${source.ref.label}`}
        aria-label={`Open citation ${source.n}: ${source.ref.label}`}
      >
        {source.n}
      </button>
    );
    at = start + match[0].length;
  }

  if (at < body.length) parts.push(body.slice(at));
  return <>{parts}</>;
}

/**
 * A message drawn before the page has re-read the conversation.
 *
 * The exchange is already committed — the server wrote it before sending
 * `done` — so this is a local rendering of a stored fact, not an optimistic
 * guess about one. The id is only a React key.
 */
let provisionalCount = 0;
function provisional(
  speaker: LibrarianMessage["speaker"],
  body: string,
  sources: readonly Source[] = []
): LibrarianMessage {
  provisionalCount += 1;
  return {
    id: `said-${provisionalCount}` as LibrarianMessage["id"],
    speaker,
    body,
    sources,
    compositionId: null,
    // The turn's cost is shown by the meter, which is fed from the `done`
    // event. Repeating it on the drawn message would be the same fact twice.
    spend: null,
    saidAt: new Date().toISOString()
  };
}
