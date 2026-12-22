// @vitest-environment node
import {randomBytes,randomUUID} from "node:crypto";
import {afterAll,describe,expect,it} from "vitest";
import {archiveChat,carryOn,condense,listChats,nameFrom,newChat,openChat,readChat,remembered,renameChat,reopen} from "@/lib/librarian/chats";
import {decideSuggestion,NOTES_LENGTH,notesFor,readNotes,readSuggestions,saveNotes} from "@/lib/librarian/notes";
import type {LibrarianProvider,LibrarianTool,Turn,WireEvent} from "@/lib/librarian/model";
import {beginTask,type Task} from "@/lib/librarian/tasks";
import {runTurn} from "@/lib/librarian/turn";
import {closeDb,db} from "@/lib/world/db";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {createWorld,ownerDigest} from "@/lib/world/world-access";
import {MEMORY_REPOSITORY} from "./support";
afterAll(closeDb);

type Reply=string|((turn:Turn,use:(name:string,input:Record<string,unknown>)=>Promise<string>)=>Promise<string>|string);
function saying(...replies:Reply[]){
  const asked:Turn[]=[];
  const provider={ready:true,name:"openai",model:"test",async *converse(turn:Turn,tools:readonly LibrarianTool[]){
    const reply=replies[Math.min(asked.push(turn),replies.length)-1]??"Ready.";
    yield {type:"done",body:typeof reply==="string"?reply:await reply(turn,async(name,input)=>(await tools.find(t=>t.name===name)?.run(input,randomUUID()))?.told??"no tool "+name)};
  }} as unknown as LibrarianProvider;
  return {provider,asked};
}
async function scene(token=randomBytes(32).toString("hex")){
  const owner=ownerDigest(token)!,world=await createWorld(db(),token,"Lowmarket"),repository=PostgresDeskRepository.open(db()),{compositionId}=await repository.openDesk(world);
  const say=async(chat:string,ask:string,answer="Noted.")=>{await repository.recordExchange({worldId:world,compositionId,ask,answer,sources:[],chat:{id:chat,name:nameFrom(ask)}});};
  const turn=async(provider:LibrarianProvider,chat:string,ask:string)=>{
    const task:Task={id:randomUUID(),owner,world,mode:"auto"};
    await beginTask(task,compositionId,ask);
    const events:WireEvent[]=[];
    for await(const event of (await runTurn({repository,provider,task,ask,chat,vantage:{compositionId,focusCardId:null,selectedCardIds:[],here:null,sessionId:null}}))!)events.push(event);
    await db()`update librarian_tasks set status='finished' where id=${task.id}`;
    return events;
  };
  return {token,owner,world,repository,compositionId,say,turn};
}

describe("naming a chat",()=>{
  it("uses what it was opened to ask",()=>{
    expect(nameFrom("Please, can you make three rival guilds for the harbour. They should hate each other.")).toBe("Make three rival guilds for the harbour");
    expect(nameFrom("who runs the ferry?")).toBe("Who runs the ferry?");
    const long=nameFrom("Work out every single thing that happened between the two families before the bridge was closed to traffic");
    expect(long.length).toBeLessThanOrEqual(49);
    expect(long).toMatch(/\w…$/);
  });
});

describe.skipIf(MEMORY_REPOSITORY)("chats",()=>{
  it("starts clean, and keeps every chat's words to itself",async()=>{
    const {world,say,turn}=await scene(),first=await openChat(world);
    await say(first.id,"The tax collector is my villain","Understood.");
    expect(await readChat(world,first.id)).toMatchObject({title:"The tax collector is my villain"});
    const second=await newChat(world),{provider,asked}=saying("Hello.");
    expect(second.id).not.toBe(first.id);
    expect((await openChat(world)).id).toBe(second.id);
    // Asked for twice before anything is said, it is still one empty chat.
    expect((await newChat(world)).id).toBe(second.id);
    await turn(provider,second.id,"What do we have?");
    expect(asked[0]!.history).toEqual([]);
    expect(asked[0]!.brief).not.toMatch(/tax collector|said before/);
    await reopen(world,first.id);
    await turn(provider,first.id,"And his sister?");
    expect(asked[1]!.history.map(m=>m.body)).toEqual(["The tax collector is my villain","Understood."]);
    expect((await listChats(world)).map(c=>c.title)).toEqual(["The tax collector is my villain","What do we have?"]);
  });

  it("condenses what has grown old, sends the model less, and leaves every message readable",async()=>{
    const {world,say,turn,repository}=await scene(),chat=await openChat(world);
    for(let n=1;n<=12;n++)await say(chat.id,`request ${n}`,`answer ${n}`);
    const {provider,asked}=saying("The GM asked for twelve things.");
    expect(await condense(provider,world,chat.id)).toBe(true);
    expect(asked[0]!.brief).toContain("request 8");
    expect(asked[0]!.brief).not.toContain("request 9");
    // Little has been said since, so there is nothing to do.
    expect(await condense(provider,world,chat.id)).toBe(false);
    const next=saying("Yes.");
    await turn(next.provider,chat.id,"Carry on");
    expect(next.asked[0]!.history.map(m=>m.body)).toEqual([9,10,11,12].flatMap(n=>[`request ${n}`,`answer ${n}`]));
    expect(next.asked[0]!.brief).toContain("The GM asked for twelve things.");
    expect(await repository.librarianHistory(world,1000,{chat:chat.id})).toHaveLength(26);
  });

  it("carries only a short account into a new chat, even when the model is unavailable",async()=>{
    const {world,say,turn}=await scene(),chat=await openChat(world);
    await say(chat.id,"No undead anywhere","Understood.");
    const carried=(await carryOn(saying("The GM wants no undead.").provider,world,chat.id))!;
    expect(carried).toMatchObject({carried:"The GM wants no undead.",from:{id:chat.id,title:"No undead anywhere"},spokeAt:null});
    const {provider,asked}=saying("Ready.");
    await turn(provider,carried.id,"Go on");
    expect(asked[0]!.history).toEqual([]);
    expect(asked[0]!.brief).toContain("The GM wants no undead.");
    const broken={ready:true,async *converse(){yield {type:"failed",message:"Down"};}} as unknown as LibrarianProvider;
    expect((await carryOn(broken,world,chat.id))!.carried).toBe("The GM asked: No undead anywhere");
  });

  it("finds, renames and puts away, and never crosses into another world",async()=>{
    const {world,say}=await scene(),other=await scene(),chat=await openChat(world);
    await say(chat.id,"Price of salt is up 40%","The guild will object.");
    expect(await listChats(world,"40%")).toHaveLength(1);
    expect(await listChats(world,"4%0")).toHaveLength(0);
    expect((await listChats(world,"OBJECT"))[0]!.found).toContain("guild will object");
    expect((await renameChat(world,chat.id,"  Salt   prices "))!.title).toBe("Salt prices");
    await archiveChat(world,chat.id);
    expect((await openChat(world)).id).not.toBe(chat.id);
    expect(await listChats(world)).toMatchObject([{id:chat.id,archived:true}]);
    expect(await reopen(world,chat.id)).toMatchObject({archived:false});
    for(const act of [readChat,reopen])expect(await act(other.world,chat.id)).toBeNull();
    expect(await renameChat(other.world,chat.id,"Mine")).toBeNull();
    await archiveChat(other.world,chat.id);
    expect(await carryOn(saying("x").provider,other.world,chat.id)).toBeNull();
    expect(await remembered(other.world,chat.id)).toEqual({told:"",after:0});
    expect(await readChat(world,chat.id)).toMatchObject({title:"Salt prices",archived:false});
    await expect(other.say(chat.id,"Intruding")).resolves.toBeUndefined();
    expect((await listChats(world,"Intruding"))).toHaveLength(0);
  });

  it("gives the pieces of a big job what was settled, and not the talk around it",async()=>{
    const {world,say,turn}=await scene(),chat=await openChat(world);
    await say(chat.id,"I was thinking of a drowned bell","Lovely.");
    const {provider,asked}=saying(async(_,use)=>use("outline",{brief:"Two toll houses on the salt road, no magic.",items:["The upper toll house","The lower toll house"]}),
      async(_,use)=>{for(const [i,name] of ["The upper toll house","The lower toll house"].entries())await use("build_place",{name,narrative:"It stands by the road.",finishes:[i+1]});return "";});
    await turn(provider,chat.id,"Yes, do that");
    expect(asked[0]!.history).toHaveLength(2);
    expect(asked[1]!.history).toEqual([]);
    expect(asked[1]!.ask).toContain("Two toll houses on the salt road, no magic.");
  });
});

describe.skipIf(MEMORY_REPOSITORY)("notes for the Librarian",()=>{
  it("reach every request in that world, and the ones for all worlds reach the next world too",async()=>{
    const here=await scene(),there=await scene(here.token),stranger=await scene();
    await saveNotes(here.world,here.owner,{world:"Nobody casts spells.",everywhere:"We play three hours."});
    // Somebody else's word counts for nothing here.
    await saveNotes(here.world,stranger.owner,{world:"Overwritten"});
    const {provider,asked}=saying("Ready.");
    for(const place of [here,there,stranger])await place.turn(provider,(await openChat(place.world)).id,"Hello");
    expect(asked[0]!.soul).toMatch(/We play three hours\.[\s\S]*Nobody casts spells\./);
    expect(asked[1]!.soul).toContain("We play three hours.");
    expect(asked[1]!.soul).not.toContain("Nobody casts spells.");
    expect(asked[2]!.soul).not.toMatch(/three hours|How this GM likes to work/);
  });

  it("gives a world its own voice when asked, and leaves records of play in plain words",async()=>{
    const {world,turn}=await scene(),other=await scene(),chat=(await openChat(world)).id;
    const {provider,asked}=saying(async(_,use)=>use("set_voice",{manner:"Clipped, dry and quick.",words:["graft (work)"],avoid:["speeches"]}),"Ready.");
    await turn(provider,chat,"Talk like a dock worker here");
    expect(await readNotes(world)).toEqual({world:"",everywhere:"",voice:"Clipped, dry and quick.\nPeople say: graft (work).\nNever: speeches."});
    await turn(provider,chat,"Who runs the docks?");
    expect(asked[0]!.soul).not.toContain("How this world sounds");
    expect(asked[1]!.soul).toMatch(/How this world sounds[\s\S]*graft \(work\)[\s\S]*stay in plain words/);
    expect(await notesFor(world,{voiced:false})).toBe("");
    expect((await readNotes(other.world)).voice).toBe("");
  });

  it("only suggests a line, and the GM decides where it goes",async()=>{
    const {world,owner,turn}=await scene(),chat=(await openChat(world)).id;
    const {provider}=saying(async(_,use)=>use("suggest_note",{line:"No undead",everywhere:true}));
    await turn(provider,chat,"I never want undead");
    await turn(provider,chat,"I never want undead, remember");
    const [suggested,...more]=await readSuggestions(world);
    expect(more).toEqual([]);
    expect(await readNotes(world)).toEqual({world:"",everywhere:"",voice:""});
    expect(await decideSuggestion(world,ownerDigest(randomBytes(32).toString("hex"))!,suggested!.id,"world")).toEqual({});
    await saveNotes(world,owner,{world:"x".repeat(NOTES_LENGTH)});
    expect((await decideSuggestion(world,owner,suggested!.id,"world")).told).toMatch(/full/);
    await saveNotes(world,owner,{world:"Short sessions"});
    await decideSuggestion(world,owner,suggested!.id,"world");
    expect((await readNotes(world)).world).toBe("Short sessions\nNo undead");
    expect(await readSuggestions(world)).toEqual([]);
  });
});
