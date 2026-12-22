/**
 * The Librarian at the table: quick, short and in the GM's hands. Moving on to
 * the next scene and running a fight are things the GM already does on Stage;
 * these let them ask for it in a sentence instead.
 */
import {randomUUID} from "node:crypto";
import {asCaptureId,asEncounterId,asParticipantId,asWorldObjectId,type WorldId} from "@/lib/world/model";
import {record} from "./context";
import type {Hands} from "./hands";
import type {LibrarianTool,ToolOutcome} from "./model";

const live=(hands:Hands)=>hands.prep?.session.state==="in_play"?hands.prep:null;
const same=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();

export function stageTools(hands:Hands,_world:WorldId):LibrarianTool[]{
  return [{
    name:"note_play",writes:true,note:()=>"Writing it down",
    description:"On Stage, write down something that just happened, in the GM's own words, in tonight's captured notes. The GM sorts these out after the session. Not for new people or places.",
    schema:{type:"object",additionalProperties:false,properties:{text:{type:"string",maxLength:1000}},required:["text"]},
    async run(input):Promise<ToolOutcome>{
      const prep=live(hands);
      if(!prep)return {told:"That needs a session in play."};
      const body=typeof input.text==="string"?input.text.trim().slice(0,1000):"";
      if(!body)return {told:"Say what to write down."};
      const captureId=asCaptureId(randomUUID()),objectId=asWorldObjectId(randomUUID());
      const saved=await hands.repository.capture({sessionId:prep.session.id,sceneId:prep.stage.sceneId,captureId,objectId,kind:"fragment",body,author:"librarian"});
      if(saved.state!=="ok")return {told:"Couldn’t write that down."};
      return {told:`Noted: ${body}`,effect:{kind:"roll",capture:saved.data},reversal:{kind:"noted",capture:captureId,object:objectId}};
    }
  },{
    name:"next_scene",writes:true,note:()=>"Moving on",
    description:"On Stage, move to the next prepared scene, or to one named by exact title. Use when the GM says to move on.",
    schema:{type:"object",additionalProperties:false,properties:{scene:{type:"string",maxLength:180,description:"Exact title; omit for the next one"}}},
    async run(input):Promise<ToolOutcome>{
      const prep=live(hands);
      if(!prep)return {told:"That needs a session in play."};
      const scenes=[...prep.scenes];
      const at=scenes.findIndex(s=>s.id===prep.stage.sceneId);
      const target=typeof input.scene==="string"&&input.scene.trim()?scenes.find(s=>same(s.title,input.scene as string)):scenes[at+1];
      if(!target)return {told:typeof input.scene==="string"&&input.scene.trim()?`No prepared scene is called “${input.scene}”.`:"That was the last prepared scene."};
      const moved=await hands.repository.setStagePosition({sessionId:prep.session.id,sceneId:target.id,beatId:null});
      if(moved.state!=="ok")return {told:"Couldn’t move on. Try again on Stage."};
      return {told:`Now on “${target.title}”.`,effect:{kind:"stage"}};
    }
  },{
    name:"encounter",writes:true,note:input=>input.action==="start"?"Starting the encounter":input.action==="end"?"Ending the encounter":"Running the encounter",
    description:"On Stage: start an encounter with cited participants (initiative and hit points when known), advance to the next turn, set a participant's hit points or initiative, or end it. Never decides outcomes; the GM does.",
    schema:{type:"object",additionalProperties:false,properties:{
      action:{type:"string",enum:["start","next","set","end"]},
      participants:{type:"array",maxItems:20,items:{type:"object",additionalProperties:false,properties:{
        record:{type:"integer",description:"Citation number"},initiative:{type:"integer"},hp:{type:"integer",minimum:0},max_hp:{type:"integer",minimum:1}},required:["record"]}},
      who:{type:"integer",description:"For set: citation number of the participant"},
      hp:{type:"integer",minimum:0,description:"For set: what they have left"},max_hp:{type:"integer",minimum:1,description:"For set: what they have when unhurt, when the GM says"},initiative:{type:"integer"}
    },required:["action"]},
    async run(input):Promise<ToolOutcome>{
      const prep=live(hands);
      if(!prep)return {told:"That needs a session in play."};
      const running=prep.stage.encounter;
      if(input.action==="start"){
        if(running)return {told:"An encounter is already running. Advance it or end it first."};
        const rows=Array.isArray(input.participants)?input.participants as Record<string,unknown>[]:[];
        const refs=rows.map(r=>typeof r.record==="number"?hands.catalogue.resolve(r.record):undefined);
        if(!rows.length||refs.some(r=>!r))return {told:"Cite everyone taking part. Search first."};
        const cannot=refs.find(r=>r!.kind!=="character");
        if(cannot)return {told:`${cannot.label} can’t take part in a fight. Cite people and creatures only; build anyone who isn’t here yet with build_character first.`};
        const started=await hands.repository.startEncounter({sessionId:prep.session.id,encounterId:asEncounterId(randomUUID()),sceneId:prep.stage.sceneId,tracking:"essentials",
          participants:rows.map((r,i)=>{
            const max=typeof r.max_hp==="number"?r.max_hp:typeof r.hp==="number"?r.hp:null;
            return {participantId:asParticipantId(randomUUID()),subject:{kind:"object" as const,objectId:refs[i]!.objectId},
              initiative:typeof r.initiative==="number"?r.initiative:null,hp:max?{current:typeof r.hp==="number"?r.hp:max,max}:null};
          })});
        if(started.state!=="ok")return {told:"Couldn’t start the encounter."};
        return {told:`Started the encounter with ${refs.map(r=>r!.label).join(", ")}.`,effect:{kind:"stage"}};
      }
      if(!running)return {told:"No encounter is running."};
      if(input.action==="next"){
        const next=await hands.repository.advanceEncounter({encounterId:running.id,observedVersion:running.version});
        if(next.state!=="ok")return {told:"The encounter changed meanwhile. Look at Stage and ask again."};
        const turn=next.data.participants.find(p=>p.id===next.data.current);
        const name=turn?(turn.subject.kind==="object"?turn.subject.object.label:turn.subject.instance.name):"nobody";
        return {told:`Round ${next.data.round}: ${name}’s turn.`,effect:{kind:"stage"}};
      }
      if(input.action==="set"){
        const ref=typeof input.who==="number"?hands.catalogue.resolve(input.who):undefined;
        const p=ref&&running.participants.find(x=>x.subject.kind==="object"&&x.subject.object.objectId===ref.objectId);
        if(!p)return {told:"They aren’t in this encounter."};
        const most=typeof input.max_hp==="number"?input.max_hp:p.hp?.max??input.hp;
        const hp=typeof input.hp==="number"?{current:input.hp,max:Math.max(most as number,input.hp)}:undefined;
        const set=await hands.repository.setParticipant({participantId:p.id,...(hp?{hp}:{}),...(typeof input.initiative==="number"?{initiative:input.initiative}:{})});
        if(set.state!=="ok")return {told:"Couldn’t change that."};
        return {told:`${ref!.label}: ${hp?`${hp.current}/${hp.max} hit points`:""}${typeof input.initiative==="number"?` initiative ${input.initiative}`:""}.`,effect:{kind:"stage"}};
      }
      if(input.action==="end"){
        const ended=await hands.repository.endEncounter({encounterId:running.id});
        if(ended.state!=="ok")return {told:"Couldn’t end the encounter."};
        return {told:"Ended the encounter.",effect:{kind:"stage"}};
      }
      return {told:"Choose start, next, set or end."};
    }
  },{
    name:"cue",writes:false,note:()=>"Bringing it up",
    description:"On Stage, put a cited record in front of the GM straight away, with what matters about it right now. Use for “who is…”, “show me…”, “what does … want”.",
    schema:{type:"object",additionalProperties:false,properties:{record:{type:"integer",description:"Citation number"}},required:["record"]},
    async run(input):Promise<ToolOutcome>{
      const ref=typeof input.record==="number"?hands.catalogue.resolve(input.record):undefined;
      if(!ref)return {told:"Search first, then cue what you found."};
      const view=await hands.repository.openComposition(hands.compositionId);
      const card=view?.cards.find(c=>c.objectId===ref.objectId);
      const entity=await hands.repository.loadEntity((view?.worldId??"") as WorldId,ref.objectId);
      const about=entity?record(entity,hands.catalogue.cite):"";
      return {told:`${ref.label}${about?"\n"+about:": nothing more is recorded."}`,...(card?{effect:{kind:"attend",cardIds:[card.cardId]}}:{})};
    }
  }];
}
