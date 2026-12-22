// @vitest-environment node
import {randomBytes,randomUUID} from "node:crypto";
import {afterAll,describe,expect,it} from "vitest";
import * as afterPlay from "@/lib/librarian/after-play";
import {SHORTEN} from "@/lib/librarian/chats";
import {catalogue} from "@/lib/librarian/context";
import * as decks from "@/lib/librarian/invention/decks";
import {commonplaceName,firstName,IMAGES,leansOn} from "@/lib/librarian/invention/habits";
import {alreadyNamed,hand,leastAlike,NOTHING_KNOWN,objections,reading,sayHand,writtenIn,type Known} from "@/lib/librarian/invention/invention";
import {namesFor,PEOPLES} from "@/lib/librarian/invention/names";
import {outlineTool} from "@/lib/librarian/job";
import {noteTool,voiceTool} from "@/lib/librarian/notes";
import {SOUL,type LibrarianTool} from "@/lib/librarian/model";
import {ART,BUILD,PLAYBOOKS,WORK} from "@/lib/librarian/playbooks";
import {allTools} from "@/lib/librarian/registry";
import {taskResponse} from "@/lib/librarian/task-response";
import {closeDb,db} from "@/lib/world/db";
import {asWorldObjectId} from "@/lib/world/model";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {createWorld} from "@/lib/world/world-access";
import {MEMORY_REPOSITORY} from "./support";
afterAll(closeDb);

/** Every habit found in a text, so a failure names it. */
const habits=(text:string)=>[...IMAGES.flatMap(i=>text.match(i.is)??[]),...text.split(/[^\p{L}]+/u).filter(w=>/^\p{Lu}/u.test(w)&&commonplaceName(w))];

describe("what models are told",()=>{
  it("holds no story images or names to copy",()=>{
    const hands={repository:{} as never,compositionId:randomUUID() as never,catalogue:catalogue(),here:null,prep:null};
    const tools=[...allTools(hands as never,randomUUID() as never,db()),outlineTool({} as never,()=>{}),noteTool(randomUUID() as never),voiceTool(randomUUID() as never,"")];
    expect(tools.length).toBeGreaterThan(25);
    for(const tool of tools)expect([tool.name,habits(tool.description+JSON.stringify(tool.schema))]).toEqual([tool.name,[]]);
    for(const [name,text] of Object.entries({SOUL,WORK,BUILD,ART,SHORTEN,reads:afterPlay.SOUL,part:afterPlay.READ,rest:afterPlay.REST,...PLAYBOOKS}))expect([name,habits(text)]).toEqual([name,[]]);
  });
  it("deals nothing that is itself a habit",()=>{
    for(const [name,deck] of Object.entries(decks)){
      expect([name,habits(deck.join("\n"))]).toEqual([name,[]]);
      expect(new Set(deck).size).toBe(deck.length);
      expect(deck.length).toBeGreaterThan(20);
    }
  });
});

describe("names",()=>{
  it("belong together in one world, and are new for each request",()=>{
    const a=namesFor("world","one"),b=namesFor("world","two"),again=namesFor("world","one");
    expect(a).toEqual(again);
    expect(a.peoples.map(p=>p.sound)).toEqual(b.peoples.map(p=>p.sound));
    expect(a.peoples[0]!.people).not.toEqual(b.peoples[0]!.people);
    expect(new Set(Array.from({length:40},(_,i)=>namesFor("w"+i,"x").peoples.map(p=>p.sound).join())).size).toBeGreaterThan(25);
  });
  it("are never a habit, one already used, or easily confused",()=>{
    const taken=new Set(namesFor("w","r").peoples[0]!.people.map(firstName));
    for(const name of namesFor("w","r",taken).peoples[0]!.people)expect(taken.has(firstName(name))).toBe(false);
    for(let i=0;i<300;i++)for(const list of namesFor("w"+i,"r"+i).peoples){
      expect(list.people.length).toBeGreaterThan(4);
      expect(list.people.filter(commonplaceName)).toEqual([]);
      const starts=list.people.map(n=>n.normalize("NFD").slice(0,4).toLowerCase());
      expect(new Set(starts).size).toBe(starts.length);
    }
    for(const people of PEOPLES)expect(new Set(people.starts).size).toBe(people.starts.length);
  });
});

const known=(more:Partial<Known>={}):Known=>({...NOTHING_KNOWN,...more});
describe("reading new work",()=>{
  const about=(input:Record<string,unknown>,said="",k=known(),tool="build_character")=>objections(writtenIn(input,tool),said,k).map(o=>o.about);
  it("notices a name that turns up everywhere, unless the GM said it",()=>{
    expect(about({name:"Sister Mara Venn",narrative:"Counts coins."})).toEqual(["mara"]);
    expect(about({name:"Sister Mara Venn",narrative:"Counts coins."},"Add Mara Venn to the town")).toEqual([]);
    expect(about({name:"Tunnicliffe",narrative:"Counts coins."})).toEqual([]);
  });
  it("notices someone, or somewhere, from another of the GM's worlds",()=>{
    const k=known({people:new Set(["dabbin"]),things:new Set(["glass market"])});
    expect(about({name:"Old Dabbin Clegg"},"",k)).toEqual(["dabbin"]);
    expect(about({name:"The Glass Market"},"",k,"build_place")).toEqual(["glass market"]);
    expect(about({name:"The Glass Market"},"Bring back the glass market",k,"build_place")).toEqual([]);
  });
  it("minds an image in a name, or one the piece leans on, and not a passing word",()=>{
    expect(about({name:"The Bellwater Gallery",overview:"A long room."},"",known(),"build_place")).toEqual(["bells"]);
    expect(about({name:"The Long Room",overview:"There is a lantern by the door."},"",known(),"build_place")).toEqual([]);
    // Bells are the exception: once is enough, because the next piece picks them up.
    expect(about({name:"The Long Room",overview:"There is a bell by the door."},"",known(),"build_place")).toEqual(["bells"]);
    expect(about({name:"The Long Room",overview:"A bell. Another bell answers. The bells never stop."},"",known(),"build_place")).toEqual(["bells"]);
    expect(about({name:"The Bellwater Gallery"},"a gallery with a cracked bell",known(),"build_place")).toEqual([]);
  });

  const saves=()=>{const runs:Record<string,unknown>[]=[];const tool={name:"build_character",writes:true,description:"",schema:{},note:()=>"",run:async(input:Record<string,unknown>)=>{runs.push(input);return {told:"Saved "+input.name+".",effect:{kind:"cards",cards:[]}};}} as unknown as LibrarianTool;return {runs,tool};};
  it("sends a piece back once, then takes what it is given",async()=>{
    const {runs,tool}=saves(),[read]=reading({settled:"",known:known(),seed:"s"})([tool]);
    const first=await read!.run({name:"Mara",narrative:"Counts."});
    expect(first).toMatchObject({again:true});
    expect(first.told).toMatch(/^Not saved yet\. “Mara”.*If it helps: someone wants /);
    expect(runs).toEqual([]);
    expect((await read!.run({name:"Mara",narrative:"Counts."})).again).toBeUndefined();
    // The next one, once something has come back clean, is read as closely as the first.
    await read!.run({name:"Dabbin",narrative:"Counts."});
    expect(await read!.run({name:"Elias",narrative:"Counts."})).toMatchObject({again:true});
  });
  it("reads a checklist by its titles, and lets the work follow what was kept",async()=>{
    const {tool}=saves(),outline={...tool,name:"outline"} as LibrarianTool,read=reading({settled:"",known:known(),seed:"s"}),[list]=read([outline]),[place]=read([{...tool,name:"build_place"} as LibrarianTool]);
    expect((await list!.run({items:["The Bell Chamber","Mara, who keeps the keys"]})).told).toMatch(/“Mara”.*leans on bells/);
    expect((await list!.run({items:["The Bell Chamber","Dabbin, who keeps the keys"]})).again).toBeUndefined();
    expect((await place!.run({name:"The Bell Chamber",overview:"Cold."})).again).toBeUndefined();
  });
  it("leaves changes to what exists alone",async()=>{
    const {runs,tool}=saves(),[read]=reading({settled:"",known:known(),seed:"s"})([tool]);
    await read!.run({subject:3,narrative:"bell bell bell"});
    expect(runs).toHaveLength(1);
  });
  it("reads the writing-up of cards it has just made, each on its own",async()=>{
    const {runs,tool}=saves(),[read]=reading({settled:"",known:known(),seed:"s",ownCards:true})([tool]);
    expect(await read!.run({subject:3,narrative:"A bell rings."})).toMatchObject({again:true});
    expect(await read!.run({subject:4,narrative:"A bell rings."})).toMatchObject({again:true});
    await read!.run({subject:3,narrative:"A door slams."});
    expect(runs).toEqual([{subject:3,narrative:"A door slams."}]);
  });
  it("does not trouble the GM with it",async()=>{
    const {tool}=saves(),tools=reading({settled:"",known:known(),seed:"s"})([tool]);
    const provider={async *converse(_:unknown,given:readonly LibrarianTool[]){await given[0]!.run({name:"Mara"});await given[0]!.run({name:"Dabbin"});yield {type:"done",body:"Made both."};}};
    const out=[];
    for await(const event of taskResponse(provider as never,{} as never,tools))out.push(event);
    expect(out).toEqual([{type:"done",body:"Saved Dabbin."}]);
  });
});

it("keeps the ideas least like each other",()=>{
  const ideas=["A tax office seizes the orchards and growers hide the harvest","Growers hide the harvest after the tax office takes the orchards","A tax on orchards makes growers smuggle the harvest","Two theatre companies feud over a dead playwright’s missing act","A bell rings and the bell tower’s bells wake the drowned"];
  const kept=leastAlike(ideas,2,i=>i);
  expect(kept).toContain(ideas[3]);
  expect(kept).not.toContain(ideas[4]);
  expect(leastAlike(ideas.slice(0,1),3,i=>i)).toHaveLength(1);
});

it.skipIf(MEMORY_REPOSITORY)("knows what the GM's other worlds hold, and nobody else's",async()=>{
  const token=randomBytes(32).toString("hex"),repository=PostgresDeskRepository.open(db());
  const add=async(world:Awaited<ReturnType<typeof createWorld>>,label:string,kind:"character"|"place")=>{await repository.createEntity({worldId:world,objectId:asWorldObjectId(randomUUID()),kind,label});};
  const here=await createWorld(db(),token,"Here"),there=await createWorld(db(),token,"There"),stranger=await createWorld(db(),randomBytes(32).toString("hex"),"Not theirs");
  await add(here,"Judge Homely","character");await add(there,"Captain Parsnip Underhay","character");await add(there,"The Glass Market","place");await add(stranger,"Quarrel","character");
  const found=await alreadyNamed(db(),here);
  expect([...found.people]).toEqual(["parsnip"]);
  expect([...found.things]).toEqual(["glass market"]);
  expect([...found.here]).toEqual(["homely"]);
  expect(sayHand(hand(here,"r",found))).toMatch(/said little about: People live/);
  expect(sayHand(hand(here,"r",{...found,size:40}))).not.toMatch(/said little about/);
});

describe("paperwork",()=>{
  const papers="The clerk hid the contract behind the ledger.",walk=Array.from({length:600},()=>"walking").join(" ");
  const heavy=(body:string)=>leansOn({names:[],people:[],body}).some(i=>i.what==="paperwork");
  it("is fine as one clue among many, and too much when a piece is built on it",()=>{
    expect(heavy(papers)).toBe(true);
    expect(heavy(`${papers} ${walk}`)).toBe(false);
    expect(heavy(`${papers} ${papers} ${walk}`)).toBe(true);
  });
  it("is left alone when the GM asked for it",()=>{
    expect(objections({names:[],people:[],body:papers},"a heist in an archive",NOTHING_KNOWN)).toEqual([]);
  });
});
