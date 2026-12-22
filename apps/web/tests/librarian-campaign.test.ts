// @vitest-environment node
import {randomUUID} from "node:crypto";
import {afterAll,describe,expect,it,vi} from "vitest";
import {drawCampaign} from "@/lib/librarian/campaign/lay";
import {amendPlan,EMPTY,readPlan,renamed,SIZES,tidy,wayGaps,worldGaps,type Size} from "@/lib/librarian/campaign/plan";
import {EMPTY_BRIEF,sayAnswers} from "@/lib/librarian/campaign/brief";
import {plainAct} from "@/lib/librarian/campaign/run";
import {FULLY,PITCHES,pitchSchema,waySchema,waySteps,worldSchema,worldSteps} from "@/lib/librarian/campaign/steps";
import {campaignOf,runningCampaign,type Campaign} from "@/lib/librarian/campaign/store";
import {readNotes,saveNotes} from "@/lib/librarian/notes";
import {commonplaceName,IMAGES} from "@/lib/librarian/invention/habits";
import {undoTask} from "@/lib/librarian/tasks";
import {diff} from "@/lib/story/canvas";
import {emptyDoc} from "@/lib/story/model";
import {readStory,saveStory} from "@/lib/story/store";
import {closeDb,db} from "@/lib/world/db";
import {asWorldObjectId} from "@/lib/world/model";
import {IDEAS,WAY,WORLD} from "@/lib/librarian/campaign/samples";
import {begin,scene,writer,listens,stepsOf} from "./campaign-support";
import {MEMORY_REPOSITORY} from "./support";
// A whole campaign is made, played and taken back in one test.
vi.setConfig({testTimeout:40_000});
afterAll(closeDb);

const whole=amendPlan(amendPlan(EMPTY,WORLD),WAY);

describe("a campaign plan",()=>{
  it("says exactly what is missing, and nothing once it is whole",()=>{
    expect(worldGaps(whole,"evening")).toEqual([]);
    expect(wayGaps(whole,"evening")).toEqual([]);
    const thin=amendPlan(whole,{history:[{title:"The Long Lawsuit",left:""}],powers:[{name:"The Menders",moves:["They wait."]}],people:[{name:"Pell Dunnic",place:"Nowhere"}],
      secrets:[{name:"Where the money went",clues:WAY.secrets[0]!.clues.map(c=>({...c,at:"Toll House"}))}],scenes:[{title:"The Last Cart",ending:false}]});
    expect(worldGaps(thin,"evening").join("\n")).toMatch(/Long Lawsuit” leaves nothing[\s\S]*Menders” needs at least three moves[\s\S]*Pell Dunnic”: place/);
    expect(wayGaps(thin,"evening").join("\n")).toMatch(/three different places[\s\S]*ending/);
    expect(worldGaps(whole,"full").join("\n")).toMatch(/history: there is one and it needs at least three/);
  });
  it("wants a real choice, and a clue the opening can reach",()=>{
    const line=amendPlan(whole,{scenes:WAY.scenes.map((s,i)=>({...s,after:i?[WAY.scenes[i-1]!.title]:[]}))});
    expect(wayGaps(line,"evening").join()).toContain("single line");
    const far=amendPlan({...whole,places:[...whole.places,{name:"A",what:"a"},{name:"B",what:"b"},{name:"C",what:"c"}]},{secrets:[{name:"Where the money went",clues:["A","B","C"].map(at=>({clue:"x",at}))}]});
    expect(wayGaps(far,"evening").join()).toContain("No clue can be found in the opening");
  });
  it("changes one part of a row and keeps the rest, and takes out what is named",()=>{
    const next=amendPlan(whole,{powers:[{name:"menders",done:1}],remove:["Pell Dunnic"]});
    expect(next.powers[0]).toEqual({...whole.powers[0],done:1});
    expect(next.people.map(p=>p.name)).toEqual(["Osk Tamrel","Tibbet Harrun"]);
    expect(amendPlan(whole,{chapters:[{title:"After",question:"What now?",change:"c",ways:["a","b"]}]}).chapters).toHaveLength(2);
  });
  it("puts a renamed row in the old one's place, everywhere it is spoken of",()=>{
    const change={powers:[{...WORLD.powers[0],name:"The Roadhands"}]},next=amendPlan(renamed(whole,change,n=>n==="The Menders"),change);
    expect(next.powers.map(p=>p.name)).toEqual(["The Roadhands"]);
    expect(next.people.find(p=>p.name==="Tibbet Harrun")!.side).toBe("The Roadhands");
    // Someone added beside a good name takes nobody's place.
    expect(renamed(whole,change,()=>false)).toEqual(whole);
  });
  it("is tidied so every name is exact and nothing points nowhere",()=>{
    const plan=tidy(amendPlan(whole,{people:[{name:"Osk Tamrel",place:"the upper yard",side:"menders",tie:{to:"Nobody",how:"knows"}}],
      scenes:[{title:"The Last Cart",place:"The Snow Shed",cast:["Osk","A stranger"],after:["Not a scene"]}]}));
    expect(plan.people[0]).toMatchObject({place:"Upper Yard",side:"The Menders"});
    expect(plan.people[0]!.tie).toBeUndefined();
    expect(plan.places.map(p=>p.name)).toContain("The Snow Shed");
    expect(plan.scenes[3]).toMatchObject({place:"The Snow Shed",cast:["Osk Tamrel"],after:["The Locked Office"]});
    expect(plan.chapters[0]!.state).toBe("now");
  });
  it("says what someone wants without saying “wants” twice",()=>{
    const wants=["He wants the seed back","Vey wants to leave","to be paid","The Wagon Communities want the vote","A place on the winning side"].map((want,i)=>readPlan({people:[{name:`P${i}`,want}]}).people![0]!.want);
    expect(wants).toEqual(["The seed back","To leave","To be paid","The vote","A place on the winning side"]);
  });
  it("survives anything a browser or a model might send",()=>{
    for(const odd of [null,3,"x",[],{powers:"no",people:[null,4,{name:{}}],scenes:[{title:"T",after:5,cast:{}}]}])expect(()=>tidy(amendPlan(whole,odd))).not.toThrow();
    expect(readPlan({truth:"a ".repeat(4000)}).truth!.length).toBeLessThan(2402);
  });
  it("is asked for without a single story image or name to copy",()=>{
    const habits=(text:string)=>[...IMAGES.flatMap(i=>text.match(i.is)??[]),...text.split(/[^\p{L}]+/u).filter(w=>/^\p{Lu}/u.test(w)&&commonplaceName(w))];
    for(const size of Object.keys(SIZES) as Size[])expect(habits([PITCHES,FULLY,worldSteps(size),waySteps(size),JSON.stringify([pitchSchema,worldSchema(size),waySchema(size)])].join("\n"))).toEqual([]);
  });
  it("knows a bell from a toll road or a bellows",()=>{
    const bell=IMAGES.find(i=>i.what==="bells")!;
    expect(["the bell rang","Bellwater Gallery","two bells","a bell-ringer","the belfry"].filter(t=>!t.match(bell.is))).toEqual([]);
    expect(["Toll House","the tolls are due","a smith’s bellows","below","his belly","rebellion"].filter(t=>t.match(bell.is))).toEqual([]);
  });
  it("draws later chapters as open questions after the opening",()=>{
    const plan=tidy(amendPlan(whole,{chapters:[{title:"The Thaw",question:"Who rebuilds?",change:"c",ways:["a","b"]}]}));
    const {doc,scenes}=drawCampaign(emptyDoc(),plan,{objects:{},scenes:{},pressures:{}});
    expect(doc.story.scenes).toHaveLength(5);
    expect(doc.story.scenes.find(s=>s.id===scenes["The Thaw"])).toMatchObject({kind:"anchor",state:"possible"});
    expect(doc.story.links.filter(l=>l.to===scenes["The Thaw"]).map(l=>l.from)).toEqual([scenes["The Last Cart"]]);
    expect(doc.story.links.find(l=>l.to===scenes["The Locked Office"])!.condition).toBe("they go up to the yard");
  });
});

describe("answers that need no reading",()=>{
  const asking={stage:"asking",wish:"Smugglers",size:null,brief:EMPTY_BRIEF,asked:[{about:"size",ask:"How long should it run?",options:[{label:"One evening",means:""},{label:"A few sessions",means:""}]},{about:"feel",ask:"How dark?",options:[{label:"Light",means:"Funny"},{label:"Grim",means:"Not funny"}]}],pitches:[]} as unknown as Campaign;
  it("takes taps, and leaves anything more to the Librarian",()=>{
    const taps=[{about:"size",pick:"A few sessions"},{about:"feel",pick:"Grim"}];
    expect(plainAct(asking,sayAnswers(asking.asked,taps),false,taps)).toEqual({do:"answer",answers:taps});
    // Passed over is left to the Librarian. Ending early leaves the rest unasked.
    expect(plainAct(asking,sayAnswers(asking.asked,[taps[0]!]),false,[taps[0]!])).toEqual({do:"answer",answers:[taps[0],{about:"feel"}]});
    expect(plainAct(asking,sayAnswers(asking.asked,[taps[0]!],true),false,[taps[0]!])).toEqual({do:"answer",answers:[taps[0]],enough:true});
    expect(plainAct(asking,sayAnswers(asking.asked,[],true),false)).toEqual({do:"answer",answers:[],enough:true});
    // A tap is kept when something is typed as well.
    expect(plainAct(asking,sayAnswers([asking.asked[0]!],[taps[0]!])+"\nand no magic please",false,[taps[0]!])).toEqual({do:"answer",answers:[taps[0]],said:"and no magic please"});
    // The words of the buttons, typed out.
    expect(plainAct(asking,"A few sessions. Grim.",false)).toEqual({do:"answer",answers:taps});
    expect(plainAct(asking,"A few sessions, grim, and no magic please",false)).toBeNull();
    expect(plainAct(asking,"just build it",true)).toMatchObject({do:"answer",just:true});
    expect(plainAct({...asking,stage:"heard",asked:[]},"Build this story",false)).toEqual({do:"make"});
    expect(plainAct({...asking,stage:"heard",asked:[]},"Make the ending colder",false)).toBeNull();
    const pitching={...asking,stage:"pitching",pitches:IDEAS.map(p=>({...p,round:1}))} as unknown as Campaign;
    expect(plainAct(pitching,"Start from “Seed Debt”",false)).toEqual({do:"pick",pitches:[3]});
    expect(plainAct(pitching,"More ideas",false)).toEqual({do:"more"});
    expect(plainAct(pitching,"Mix 1 and 3",false)).toBeNull();
    expect(plainAct(null,"More ideas",false)).toBeNull();
  });
});

describe.skipIf(MEMORY_REPOSITORY)("making a campaign",()=>{
  it("offers three ideas to someone with none, and builds the one chosen so it can be played and taken back",async()=>{
    const s=await scene(),first=writer({...begin({size:"short"}),what_i_heard:listens("none")});
    // Luna guessed at the length. The GM never mentioned it, so they are asked.
    await s.say(first.provider,"Make me an adventure about a road in the snow");
    expect((await s.open())!.asked.map(q=>q.about)).toEqual(["size","depth"]);
    expect(await s.cards()).toHaveLength(0);

    const second=writer(),offered=await s.say(second.provider,"One evening. Just get me playing.");
    expect(stepsOf(second.turns)).toEqual(["pitch"]);
    // Six starting points, and nothing said in the chat.
    expect(second.turns[0]!.turn.ask.match(/^Idea \d\./gm)).toHaveLength(6);
    expect(second.turns[0]!.turn.history).toEqual([]);
    const open=(await s.open())!;
    // Their words, and nothing Relic dealt.
    expect(open).toMatchObject({stage:"pitching",size:"evening",wish:"Make me an adventure about a road in the snow"});
    expect(open.pitches).toHaveLength(3);
    for(const p of open.pitches)expect(offered.body).toContain(p.title);

    // An idea answers the three questions a quick start has room for, so the story is read back at once.
    const picking=writer();
    await s.say(picking.provider,`Start from “${open.pitches[0]!.title}”`);
    expect(stepsOf(picking.turns)).toEqual(["what_i_heard"]);
    expect(await s.open()).toMatchObject({stage:"heard",brief:{lines:{heart:{from:"picked"},where:{from:"guess"}}}});
    expect(await s.cards()).toHaveLength(0);

    const third=writer(),built=await s.say(third.provider,"Build this story");
    expect(stepsOf(third.turns).slice(0,2)).toEqual(["world_behind_it","way_in"]);
    expect(built.body).toContain("“The Unpaid Road” is ready");
    // It comes with a voice, told to every step after the one that found it, and the GM hears of it.
    expect(built.body).toContain("Tradespeople who say half of what they mean");
    expect((await readNotes(s.world)).voice).toBe("Tradespeople who say half of what they mean, told drily.\nPeople say: haul (a job of work).\nNever: courtly speech.");
    expect(third.turns[0]!.turn.soul).not.toContain("How this world sounds");
    for(const t of third.turns.slice(1))expect(t.turn.soul.match(/How this world sounds/g)).toHaveLength(1);
    const labels=(await s.cards()).map(c=>c.representation?.label).sort();
    expect(labels).toEqual(["East Bridge","Osk Tamrel","Pell Dunnic","The Long Lawsuit","The Menders","Toll House","Upper Yard","Tibbet Harrun"].sort());
    expect((await s.cards()).every(c=>c.maturity==="pencil")).toBe(true);
    // Written in full, with no second copy and nothing waiting for review.
    const id=(name:string)=>s.cards().then(cards=>cards.find(c=>c.representation?.label===name)!.objectId);
    const osk=(await s.repository.loadEntity(s.world,await id("Osk Tamrel")))!;
    expect(osk.document.blocks.some(b=>b.kind==="text"&&JSON.stringify(b.content).includes("in full"))).toBe(true);
    expect(osk.links.map(l=>l.other.label)).toEqual(expect.arrayContaining(["Upper Yard","Tibbet Harrun"]));
    expect(built.body).not.toContain("Review");
    expect((await s.repository.loadEntity(s.world,await id("The Long Lawsuit")))!.links.map(l=>l.other.label)).toEqual(["Toll House"]);
    const doc=await s.story(),titles=doc.story.scenes.map(x=>x.title);
    expect(titles).toEqual(expect.arrayContaining([...WAY.scenes.map(x=>x.title),"The Long Lawsuit"]));
    expect(doc.layout.shelf).toEqual([]);
    const at=(title:string)=>doc.layout.at[doc.story.scenes.find(x=>x.title===title)!.id]!;
    expect(at("The Long Lawsuit").x).toBeLessThan(at("Stopped at the Gate").x);
    expect(doc.story.scenes.find(x=>x.title==="The Last Cart")!.kind).toBe("anchor");
    expect(doc.story.pressures).toEqual([expect.objectContaining({name:"The Menders",steps:3,filled:0,next:"They close the east bridge."})]);
    const [session]=await db()`select title,intent,(select count(*)::int from session_scenes p where p.session_id=s.id and p.lifecycle='active') as scenes from sessions s where world_id=${s.world}`;
    expect(session).toEqual({title:"The Unpaid Road",intent:WORLD.premise,scenes:4});
    // Told with the next request, whatever it is.
    const later=writer();
    await s.say(later.provider,"Who is at the gate?");
    expect(later.turns[0]!.turn.brief).toContain("What is really going on: The road company spent");

    expect(await undoTask(s.world,s.owner,built.task.id)).toMatchObject({reload:true});
    expect(await s.cards()).toHaveLength(0);
    expect((await readNotes(s.world)).voice).toBe("");
    expect((await s.story()).story).toMatchObject({scenes:[],threads:[],pressures:[]});
    expect(await db()`select 1 from sessions where world_id=${s.world}`).toHaveLength(0);
    // The story is back to read over, with nothing lost.
    expect(await s.open()).toMatchObject({stage:"heard",brief:{lines:{heart:{from:"picked"}}}});
  });

  it("goes straight through when told to, small unless they say otherwise, even when asked before every change",async()=>{
    const s=await scene(),{provider,turns}=writer({...begin({just_build:true}),what_i_heard:listens("none")});
    // A voice the GM chose stays theirs.
    await saveNotes(s.world,s.owner,{voice:"Like a ship’s log."});
    const built=await s.say(provider,"Surprise me with something",{mode:"collaborative"});
    expect(stepsOf(turns).slice(0,4)).toEqual(["chat","what_i_heard","pitch","world_behind_it"]);
    expect((await readNotes(s.world)).voice).toBe("Like a ship’s log.");
    expect(built.body).not.toContain("Tradespeople");
    expect(built.body).toContain("is ready");
    expect(await runningCampaign(db(),s.world)).toMatchObject({size:"evening",stage:"running"});
    expect(await s.cards()).toHaveLength(8);
  });

  it("asks only for what is missing, and keeps the rest",async()=>{
    const told:string[]=[],s=await scene(),{provider}=writer({...begin({just_build:true}),
      world_behind_it:async use=>{told.push(await use("world_behind_it",{...WORLD,history:[],people:WORLD.people.slice(0,2)}));told.push(await use("world_behind_it",{history:WORLD.history,people:[WORLD.people[2]]}));},
      way_in:async use=>{told.push(await use("way_in",{...WAY,secrets:[{...WAY.secrets[0],clues:WAY.secrets[0]!.clues.slice(0,2)}]}));told.push(await use("way_in",{secrets:WAY.secrets}));}});
    await s.say(provider,"Surprise me");
    expect(told[0]).toMatch(/^Kept so far\. history: there are none and it needs at least one\. people: there are two and it needs at least three\. Call/);
    expect(told[2]).toContain("needs at least three clues");
    expect([told[1],told[3]]).toEqual(["Thank you. That is everything.","Thank you. That is everything."]);
    expect((await runningCampaign(db(),s.world))!.plan!.people).toHaveLength(3);
  });

  it("carries on from where it stopped, without making anything twice",async()=>{
    for(const stop of ["world_behind_it","way_in","leave_item"]){
      const s=await scene(),broken=writer(begin({just_build:true}),stop),first=await s.say(broken.provider,"Surprise me");
      const before=(await campaignOf(db(),s.world,{task:first.task.id}))!;
      expect([stop,Boolean(before.plan?.truth)]).toEqual([stop,stop!=="world_behind_it"]);
      if(stop!=="leave_item")expect(first.body).toContain("Press Continue");
      if(stop!=="leave_item"){
        const again=writer(),done=await s.say(again.provider,"Continue",{resume:first.task.id});
        expect(again.turns[0]!.step).toBe(stop);
        expect(done.body).toContain("is ready");
      }
      expect((await s.cards()).map(c=>c.representation?.label).sort()).toEqual([...new Set((await s.cards()).map(c=>c.representation?.label))].sort());
      expect(await s.cards()).toHaveLength(8);
      expect(await undoTask(s.world,s.owner,first.task.id)).toMatchObject({reload:true});
      expect(await s.cards()).toHaveLength(0);
    }
  });

  it("uses who is already here by name, and leaves them as they are",async()=>{
    const s=await scene(),desk=await s.repository.openDesk(s.world);
    const osk=asWorldObjectId(randomUUID());
    await s.repository.captureCard({compositionId:desk.compositionId,cardId:randomUUID() as never,objectId:osk,body:"My own steward.",layout:{x:0,y:0,width:300,height:200},author:"gm"} as never);
    await s.repository.representObject({objectId:osk,representationId:randomUUID() as never,kind:"character",label:"Osk Tamrel"});
    const built=await s.say(writer(begin({just_build:true})).provider,"Surprise me");
    expect((await s.cards()).filter(c=>c.representation?.label==="Osk Tamrel").map(c=>c.objectId)).toEqual([osk]);
    expect((await s.repository.loadEntity(s.world,osk))!.body).toBe("My own steward.");
    await undoTask(s.world,s.owner,built.task.id);
    expect((await s.cards()).map(c=>c.representation?.label)).toEqual(["Osk Tamrel"]);
  });

  it("offers more ideas unlike the first, and mixes what the GM names",async()=>{
    const s=await scene();
    await s.say(writer({...begin({size:"evening"}),what_i_heard:listens("none")}).provider,"A one-shot about a road");
    await s.say(writer().provider,"Just get me playing");
    const more=writer({chat:async use=>{await use("choose_idea",{do:"more",change:"Less talk of money"});}});
    await s.say(more.provider,"Something with less money in it");
    expect(more.turns[1]!.turn.ask).toContain("Less talk of money");
    expect(more.turns[1]!.turn.ask).toContain("Already offered");
    const open=(await s.open())!;
    expect(open.pitches).toHaveLength(6);
    const mix=writer({chat:async (use,turn)=>{expect(turn.brief).toContain(`2. ${open.pitches[1]!.title}`);await use("choose_idea",{do:"pick",ideas:[1,2],change:"Set it in spring"});}});
    await s.say(mix.provider,"Mix the first two but in spring");
    const build=writer(),built=await s.say(build.provider,"Build this story");
    expect(build.turns[0]!.turn.ask).toContain("Mixed with");
    expect(build.turns[0]!.turn.ask).toContain("Set it in spring");
    expect(built.body).toContain("is ready");
  });

  it("changes the plan when asked, moves the clock on the canvas with it, and can be undone",async()=>{
    const s=await scene();
    await s.say(writer(begin({just_build:true})).provider,"Surprise me");
    const change=await s.say(writer({chat:async use=>{await use("change_plan",{powers:[{name:"The Menders",done:1}],truth:"The steward’s sister won the lawsuit, and the company never told a soul about any of it, not even its own menders."});}}).provider,"The bridge is closed now");
    expect((await runningCampaign(db(),s.world))!.plan).toMatchObject({truth:expect.stringContaining("sister"),powers:[{done:1}]});
    expect((await s.story()).story.pressures[0]).toMatchObject({filled:1,next:"They hold the winter stores."});
    expect(await undoTask(s.world,s.owner,change.task.id)).toMatchObject({reload:true});
    expect((await runningCampaign(db(),s.world))!.plan!.powers[0]!.done).toBe(0);
    expect((await s.story()).story.pressures[0]!.filled).toBe(0);
  });

  it("keeps history where it is when the story is saved afterwards",async()=>{
    const s=await scene();
    await s.say(writer(begin({just_build:true})).provider,"Surprise me");
    const open=await readStory(db(),s.world,""),event=open.doc.story.scenes.find(x=>x.title==="The Long Lawsuit")!;
    expect(event.text).toContain("Left behind");
    const next={...open.doc,story:{...open.doc.story,pressures:[]}};
    await saveStory(db(),s.world,diff(open.doc,next,open.revisions,open.canvasRevision)!);
    expect((await s.story()).layout.at[event.id]).toEqual(open.doc.layout.at[event.id]);
  });
});
