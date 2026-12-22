// @vitest-environment node
import {randomUUID} from "node:crypto";
import sharp from "sharp";
import {afterAll,describe,expect,it,vi} from "vitest";
import {storeImage} from "@/lib/art/store";
import {artFields} from "@/lib/art/media";
import {answered,askable,DEPTHS,EMPTY_BRIEF,justSaid,left,lost,missing,ownWords,readBrief,reallySaid,rewritten,sayBrief,SLOTS,SLOT_IDS,understood,type Brief} from "@/lib/librarian/campaign/brief";
import {LISTENING,listeningSchema} from "@/lib/librarian/campaign/interview";
import {LOOKING,lookingSchema,meansAll,meansTheDesk} from "@/lib/librarian/campaign/sparks";
import {campaignTools,saysDontAsk,type Act} from "@/lib/librarian/campaign/run";
import {campaignOf,editStory,storyView} from "@/lib/librarian/campaign/store";
import {commonplaceName,IMAGES} from "@/lib/librarian/invention/habits";
import {undoTask} from "@/lib/librarian/tasks";
import {closeDb,db} from "@/lib/world/db";
import {asWorldObjectId} from "@/lib/world/model";
import {begin,listens,scene,writer,stepsOf} from "./campaign-support";
import {MEMORY_REPOSITORY} from "./support";
vi.setConfig({testTimeout:40_000});
afterAll(closeDb);

const line=(text:string,from:"said"|"picked"|"guess"|"open"="said")=>({text,from});
describe("the story brief",()=>{
  it("knows the GM’s own words from the Librarian’s",()=>{
    const said="My players find a door that wasn’t there yesterday";
    expect(reallySaid("a door that wasn't there",said)).toBe(true);
    expect(reallySaid("a door to the past",said)).toBe(false);
    expect(reallySaid("oor that",said)).toBe(false);
    const brief=understood(EMPTY_BRIEF,[{about:"heart",text:"A new door appears overnight.",words:"door that wasn’t there yesterday"},{about:"against",text:"A cult made it.",words:"a cult made the door"},{about:"nothing",text:"x"}],{said});
    expect(brief.lines).toEqual({heart:line("A new door appears overnight."),against:line("A cult made it.","guess")});
  });
  it("believes a quote only when all of it is the GM’s and some of it is new",()=>{
    const old="A woman pays the forest. She has stopped",now="her sister was the last payment";
    expect([`${old}. ${now}`,now,old,`${now}. The forest is a god`].map(q=>justSaid(q,now,`${old}\n${now}`))).toEqual([true,true,false,false]);
  });
  it("notices when something the GM wrote was lost",()=>{
    const lines={against:line("She refuses to pay this year"),feel:line("Sad, but never hopeless")};
    expect(lost(lines,"the woman is trying to stop paying. her sister was the last payment. keep it sad but not hopeless")).toEqual(["the woman is trying to stop paying","her sister was the last payment"]);
    expect(lost({...lines,before:line("Her sister was the woman’s last payment")},"her sister was the last payment. keep it sad but not hopeless")).toEqual([]);
    expect(lost({},"make something out of all this\nI want a campaign")).toEqual([]);
  });
  it("lets only the GM change what the GM settled",()=>{
    const was:Brief={...EMPTY_BRIEF,lines:{feel:line("Light and funny")}};
    expect(understood(was,[{about:"feel",text:"Grim",words:"funny"}],{said:"Light and funny"}).lines.feel).toEqual(line("Light and funny"));
    expect(understood(was,[{about:"feel",text:"Grim",words:"make it grim"}],{said:"Light and funny",latest:"Actually, make it grim"}).lines.feel).toEqual(line("Grim"));
  });
  it("joins an answer to what was already said, and keeps what was left open",()=>{
    const heart=ownWords("heart"),feel=ownWords("feel"),where=ownWords("where"),was:Brief={...EMPTY_BRIEF,lines:{heart:line("A door appears overnight")}};
    const next=answered(was,[heart,feel,where],[{about:"heart",pick:"It builds to it"},{about:"feel",own:"like a bad dream"},{about:"where"}]);
    expect(next.lines.heart!.text).toBe("A door appears overnight. It builds to it. It’s the moment everything leads towards");
    expect(next.lines).toMatchObject({feel:line("like a bad dream"),where:{text:"",from:"open"}});
    expect(next.asked).toEqual(["heart","feel","where"]);
    expect(missing(next)).toContain("where");
    // Something that was never offered is not an answer.
    expect(answered(EMPTY_BRIEF,[feel],[{about:"feel",pick:"Rubbish"}]).lines.feel).toEqual({text:"",from:"open"});
  });
  it("asks what matters most first, and never more than was agreed",()=>{
    expect(askable({...EMPTY_BRIEF,asked:["heart"],lines:{focus:line("The mystery. Secrets that hold together","picked")}},"shape").slice(0,3)).toEqual(["hidden","before","against"]);
    for(const depth of ["quick","shape","world"] as const){
      expect(askable(EMPTY_BRIEF,depth).length).toBeGreaterThanOrEqual(DEPTHS[depth].asks);
      expect(left({...EMPTY_BRIEF,depth,asked:SLOT_IDS.slice(0,DEPTHS[depth].asks)})).toBe(0);
    }
    expect(askable({...EMPTY_BRIEF,lines:{feel:line("Grim")}},"world")).not.toContain("feel");
  });
  it("reads what was stored, changes by hand, and says who each line came from",()=>{
    expect(readBrief({lines:{feel:{text:"x",from:"nobody"},where:{text:"A town",from:"said"},odd:{text:"x",from:"said"}},asked:["odd","feel"],sparks:[null,{label:"Map",kind:"picture",text:"",map:true,landmarks:[{name:"The Old Ford",what:"North"}]}],kind:"spaceship"}))
      .toEqual({...EMPTY_BRIEF,lines:{where:line("A town")},asked:["feel"],sparks:[{label:"Map",kind:"picture",text:"",map:true,landmarks:[{name:"The Old Ford",what:"North"}]}]});
    expect(readBrief(null)).toEqual(EMPTY_BRIEF);
    const changed=rewritten({...EMPTY_BRIEF,lines:{where:line("A town","guess"),feel:line("Grim")}},{where:"A city",feel:"",odd:"x"});
    expect(changed.lines).toEqual({where:line("A city"),feel:{text:"",from:"open"}});
    const told=sayBrief({...changed,lines:{...changed.lines,against:line("The guild","guess")}});
    expect(told).toContain("Where it happens (the GM said): A city");
    expect(told).toContain("Who stands in the way (suggested, and the GM let it stand): The guild");
    expect(told).toContain("How it should feel (yours to decide)");
  });
  it("knows when the GM means what is in front of them",()=>{
    expect(["Make something of these","Build a story around this map","turn my notes into a campaign","use what’s on the desk","everything I’ve put here"].filter(t=>!meansTheDesk(t))).toEqual([]);
    expect(["A campaign about a mapmaker","Something with pirates","A one-shot"].filter(meansTheDesk)).toEqual([]);
    expect(["Make something of these","A campaign on this picture","A story from all my notes"].map(meansAll)).toEqual([true,false,true]);
  });
  it("is asked for without a single story image or name to copy",()=>{
    const all=[LISTENING,LOOKING,JSON.stringify([listeningSchema(SLOT_IDS,3),lookingSchema,SLOTS])].join("\n");
    expect([...IMAGES.flatMap(i=>all.match(i.is)??[]),...all.split(/[^\p{L}]+/u).filter(w=>/^\p{Lu}/u.test(w)&&commonplaceName(w))]).toEqual([]);
  });
});

describe.skipIf(MEMORY_REPOSITORY)("the interview",()=>{
  const wish="My players find out the kindly ferryman sold their village",told="the kindly ferryman sold their village";
  it("asks about a clear idea in a few rounds, reads the story back, and builds from it",async()=>{
    const s=await scene(),first=writer({...begin(),what_i_heard:listens("turn",told)});
    const opened=await s.say(first.provider,wish);
    // The quickest model, and no ideas of its own.
    expect(stepsOf(first.turns)).toEqual(["chat","what_i_heard"]);
    expect(first.turns[1]!.turn.pace?.model).toBe("gpt-5.6-luna");
    expect(opened.body).toBe("A road nobody has paid for.");
    let open=(await s.open())!;
    expect(open.asked.map(q=>q.about)).toEqual(["size","depth","heart"]);
    expect(open.brief).toMatchObject({kind:"turn",lines:{heart:{from:"said"}}});

    const answers=[{about:"size",own:"maybe 5 sessions"},{about:"depth",pick:DEPTHS.shape.label},{about:"heart",pick:"Second way heart"}];
    const words=open.asked.map((q,i)=>`${q.ask} ${answers[i]!.pick??answers[i]!.own}`).join("\n"),second=writer();
    await s.say(second.provider,words,{answers});
    expect(stepsOf(second.turns)).toEqual(["what_i_heard"]);
    expect(second.turns[0]!.turn.ask).toContain("Second way heart. It goes differently.");
    open=(await s.open())!;
    // What they want done well is asked early, in the same words every time.
    expect(open).toMatchObject({size:"short",stage:"asking",asked:[ownWords("focus"),{about:"against"},{about:"doing"}],brief:{depth:"shape",asked:["heart"]}});
    expect(open.wish).toContain("maybe 5 sessions");
    expect(storyView(open)).toMatchObject({left:3,questions:open.asked});

    // Typed instead of tapped, with one tap already made.
    const tap={about:"focus",pick:"The people"},third=writer({what_i_heard:async(use,turn,tools)=>{await listens()(async(name,input)=>use(name,{...input,heard:[{about:"against",text:"The ferryman’s creditor.",words:"the man he owed"}]}),turn,tools);}});
    await s.say(third.provider,`${ownWords("focus").ask} The people\nIt was the man he owed who wanted it`,{answers:[tap]});
    expect(stepsOf(third.turns)).toEqual(["what_i_heard"]);
    open=(await s.open())!;
    expect(open.brief.lines).toMatchObject({focus:{from:"picked"},against:{text:"The ferryman’s creditor.",from:"said"}});
    // Each was put to them once.
    expect(open.brief.asked).toEqual(["heart","focus","against","doing"]);
    expect(open.asked.some(q=>["focus","against","doing"].includes(q.about))).toBe(false);

    const enough=writer();
    const heard=await s.say(enough.provider,"That’s enough");
    expect(heard.body).toContain("Here’s the story I heard");
    open=(await s.open())!;
    expect(missing(open.brief)).toEqual([]);
    expect(open.brief.lines).toMatchObject({against:{from:"said"},stakes:{from:"guess"}});
    expect(await s.cards()).toHaveLength(0);

    // Changed by hand, and by telling the Librarian. Neither makes anything.
    expect((await editStory(db(),s.world,open.id,{lines:{feel:"Like a wedding with a knife in it"}}))!.lines.find(l=>l.id==="feel")).toMatchObject({from:"said"});
    const change=writer({chat:async use=>{await use("tell_the_story",{do:"take"});},what_i_heard:async use=>{await use("what_i_heard",{kind:"turn",reply:"ok",heard:[{about:"where",text:"Two towns on one river.",words:"two towns"},{about:"feel",text:"Cheerful"}]});}});
    await s.say(change.provider,"Put it across two towns");
    open=(await s.open())!;
    expect(open).toMatchObject({stage:"heard",brief:{lines:{where:{text:"Two towns on one river.",from:"said"},feel:{text:"Like a wedding with a knife in it"}}}});

    // A model that stops with something still missing is asked afresh, once, for that alone.
    const lazy=writer({chat:async use=>{await use("tell_the_story",{do:"take"});},what_i_heard:async use=>{await use("what_i_heard",{kind:"turn",reply:"ok",heard:[]});}});
    await s.say(lazy.provider,"the miller owns every boat");
    expect(lazy.turns.map(t=>t.step)).toEqual(["chat","what_i_heard","what_i_heard"]);
    expect(lazy.turns[2]!.turn.ask).toContain("They wrote “the miller owns every boat”");
    // A correction is asked for again until it shows in a line that quotes them.
    const told2:string[]=[],deaf=writer({chat:async use=>{await use("tell_the_story",{do:"take"});},what_i_heard:async use=>{
      told2.push(await use("what_i_heard",{kind:"turn",reply:"ok",heard:[]}));
      told2.push(await use("what_i_heard",{heard:[{about:"before",text:"Her brother drowned at the old weir.",words:"her brother drowned at the weir"}]}));
    }});
    expect((await s.say(deaf.provider,"you missed that her brother drowned at the weir")).body).toContain("Here’s the story with that in it.");
    expect(told2[0]).toContain("her brother drowned at the weir");
    expect(told2[1]).toContain("That is everything");
    expect((await s.open())!.brief.lines.before).toMatchObject({from:"said",text:"Her brother drowned at the old weir."});

    const build=writer(),built=await s.say(build.provider,"Build this story");
    expect(stepsOf(build.turns).slice(0,2)).toEqual(["world_behind_it","way_in"]);
    // Written by the usual model, from everything they said.
    for(const {turn} of build.turns.slice(0,2)){
      expect(turn.pace?.model).toBeUndefined();
      for(const part of [wish,"Like a wedding with a knife in it","Two towns on one river.","The ferryman’s creditor."])expect(turn.ask).toContain(part);
    }
    expect(built.body).toContain("is ready");
    // Kept with every later request, and there again after an undo.
    const later=writer();
    await s.say(later.provider,"Who is at the gate?");
    expect(later.turns[0]!.turn.brief).toContain("Like a wedding with a knife in it");
    await undoTask(s.world,s.owner,built.task.id);
    expect(await s.open()).toMatchObject({stage:"heard",brief:{lines:{feel:{from:"said"}}}});
  });

  it("never skips the questions on the Librarian’s word alone",async()=>{
    expect(["Surprise me","just build it","A heist, and no questions please","don’t ask, make a one-shot"].map(saysDontAsk)).toEqual([true,true,true,true]);
    expect(["make something out of all this","I want a campaign about bridges","The queen has a question for the players"].map(saysDontAsk)).toEqual([false,false,false]);
    const s=await scene();
    await s.say(writer(begin({just_build:true})).provider,"make something out of all this");
    expect((await s.open())!.stage).toBe("asking");
  });
  it("takes what the GM said before word for word, and never as the Librarian retells it",async()=>{
    const wishes=async(earlier:unknown)=>{
      let act:Act|null=null;
      await campaignTools(null,{ask:"Make that a campaign",before:["A city where the bells are rented"]},a=>{act=a;})[0]!.run({just_build:false,earlier},"1");
      return (act as unknown as {wish:string}).wish;
    };
    expect(await wishes(true)).toBe("Make that a campaign\nSaid earlier: A city where the bells are rented");
    expect(await wishes("Herders rule because they move the animals")).toBe("Make that a campaign");
  });
  it("says how to go on once a map to build on is being painted",async()=>{
    const s=await scene(),painter={ready:true,name:"openai",model:"test",async *converse(){
      yield {type:"acted",note:"Painting the valley.",effect:{kind:"art",objectId:asWorldObjectId(randomUUID())}};
      yield {type:"done",body:"Painting the valley."};
    }} as unknown as Parameters<typeof s.say>[0];
    expect((await s.say(painter,"Paint a map of a valley, then I want a story on it")).body).toContain("build a story on this");
    expect((await s.say(painter,"Paint a map of a valley")).body).toBe("Painting the valley.");
  });
  it("asks in Relic’s own words when the Librarian falters",async()=>{
    const s=await scene();
    await s.say(writer({...begin({size:"evening"}),what_i_heard:listens("turn",told)}).provider,"One evening. "+wish);
    const before=(await s.open())!;
    expect(before.asked.map(q=>q.about)).toEqual(["depth","heart","against"]);
    await s.say(writer({},"what_i_heard").provider,`${DEPTHS.shape.label}`);
    const open=(await s.open())!;
    expect(open.asked[0]).toEqual(ownWords("focus"));
    expect(open.asked).toHaveLength(3);
    // Useless questions are replaced as well.
    const poor=writer({what_i_heard:async use=>{for(let i=0;i<3;i++)await use("what_i_heard",{kind:"turn",heard:[],reply:"",questions:[{about:"doing",ask:"What now?",options:[{label:"Yes",means:""}]}]});}});
    await s.say(poor.provider,"The people");
    expect((await s.open())!.asked.every(q=>q.options.length>2)).toBe(true);
  });

  it("starts a different campaign when they drop this one, and stays put when they only ask something",async()=>{
    const s=await scene();
    await s.say(writer({...begin(),what_i_heard:listens("turn",told)}).provider,wish);
    const was=(await s.open())!;
    await s.say(writer({chat:async()=>{}}).provider,"What do you mean by that?");
    expect((await s.open())!.id).toBe(was.id);
    await s.say(writer({chat:async use=>{await use("tell_the_story",{do:"new"});},what_i_heard:listens("someone")}).provider,"Forget it, I want a queen who can’t lie");
    const now=(await s.open())!;
    expect(now.id).not.toBe(was.id);
    expect(now.wish).toBe("Forget it, I want a queen who can’t lie");
    expect((await campaignOf(db(),s.world,{id:was.id}))!.stage).toBe("dropped");
  });

  it("looks at the pictures and maps on the table once, and builds the story on them",async()=>{
    const s=await scene(),{compositionId}=await s.repository.openDesk(s.world),picture=await sharp({create:{width:64,height:48,channels:3,background:"#a86"}}).png().toBuffer();
    const put=async(body:string,x:number)=>{const card=randomUUID(),object=randomUUID();await s.repository.captureCard({compositionId,cardId:card as never,objectId:asWorldObjectId(object),body,layout:{x,y:0,width:280,height:200},author:"gm"} as never);return {card,object};};
    const image=async(name:string)=>`![${name}](${artFields(await storeImage(db(),s.world,picture,name,"upload")).image})`;
    const map=await put(await image("coast map"),0);
    await put("She never came back from the third bridge.",300);
    const gone=await put(`![lost](/api/art?id=${randomUUID()})`,600),web=await put("![far](https://example.com/a.png)",900);
    await put("![sneaky](/../.env.local)",1200);

    const model=writer({...begin(),what_i_heard:listens("many","third bridge"),what_i_see:async use=>{await use("what_i_see",{pictures:[{picture:1,seen:"A coast with three bridges.",map:true,landmarks:[{name:"Third Bridge",what:"Farthest north"}]}]});}});
    const opened=await s.say(model.provider,"Turn these into something");
    expect(stepsOf(model.turns)).toEqual(["chat","what_i_see","what_i_heard"]);
    const [look,listen]=model.turns.slice(1).map(t=>t.turn);
    // Only the one that is really this world's own was sent.
    expect(look!.pictures).toHaveLength(1);
    expect((await sharp(Buffer.from(look!.pictures![0]!.data,"base64")).metadata()).format).toBe("webp");
    expect(listen!.pictures).toBeUndefined();
    expect(listen!.ask).toContain("- Third Bridge: Farthest north");
    expect(listen!.ask).toContain("She never came back from the third bridge.");
    expect(opened.body).toContain("I couldn’t look at “lost”: it is no longer here.");
    expect(opened.body).toContain("another website");
    let open=(await s.open())!;
    expect(open.brief.lines.heart!.from).toBe("said");
    expect(open.brief.sparks.map(x=>x.label)).toEqual(["coast map","She never came back from the third bridge.","lost","far","sneaky"]);

    // Left out by hand, and never used again.
    for(const {object} of [gone,web])await editStory(db(),s.world,open.id,{without:object});
    await s.say(writer().provider,"That’s enough");
    open=(await s.open())!;
    expect(open.brief.sparks).toHaveLength(3);
    const build=writer();
    await s.say(build.provider,"Build this story");
    expect(build.turns[0]!.turn.ask).toContain("The map is this story’s ground");
    expect(build.turns.some(t=>t.turn.pictures)).toBe(false);

    // What they picked out is all that is meant.
    const again=writer({...begin(),what_i_heard:listens("map","coast map")});
    await s.say(again.provider,"A new campaign on this",{selected:[map.card]});
    expect((await s.open())!.brief.sparks.map(x=>x.label)).toEqual(["coast map"]);
    // A world already being played is not swept up unasked.
    await s.say(writer({chat:async use=>{await use("tell_the_story",{do:"new"});},what_i_heard:listens("someone")}).provider,"No, a queen who can’t lie");
    expect((await s.open())!).toMatchObject({wish:"No, a queen who can’t lie",brief:{sparks:[]}});
  });
});
