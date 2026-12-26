/**
 * What the Librarian can do, and where (LBR-008).
 *
 * Every tool is an intent: "group these", "put this scene after that", "start
 * the fight". Relic owns geometry, checks and saving, so the model never sees
 * coordinates it must get right or a screenshot it must read.
 *
 * One list of tools exists. Each screen offers the part of it that belongs
 * there, so a tool that makes no sense on Stage is absent on Stage rather than
 * present with a warning not to use it.
 */
import type {Sql,TransactionSql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import type {Prep} from "@/lib/world/model";
import {handTools,type Hands} from "./hands";
import {storyTool} from "./story";
import {sketchTool} from "./sketch";
import {rollTool} from "./roll";
import {builderTool,type SharedReceipt} from "./builder";
import {preparationTool} from "./prepare";
import {launchTool} from "./launch";
import {artTools} from "./art";
import {sagaTool} from "./saga";
import {shapeTool} from "./story-shape";
import {boardTool} from "./board";
import {startAtTool,storyPrepTool} from "./story-prep";
import {stageTools} from "./stage";
import {placeTool} from "./place";
import {connectTool} from "./ties";
import {layStoryTool,planTool} from "./campaign/lay";
import {turnTool} from "./campaign/next";
import {fillTool} from "@/lib/prep/fill";
import type {LibrarianTool,Vantage} from "./model";
import {preparedHash} from "./reverse";

export type Screen="desk"|"prepare"|"stage"|"story"|"settlement";

/** Which screen the GM is on, read from where they are standing and the evening they named. */
export function screenOf(vantage:Pick<Vantage,"story">,prep:Prep|null):Screen{
  // A session is played from its scene's own board, with the same tools as on the Desk.
  if(vantage.story?.view==="story")return prep?.session.state==="in_play"?"stage":"story";
  if(vantage.story?.view==="settlement")return "settlement";
  if(prep?.session.state==="in_play")return "stage";
  return prep?"prepare":"desk";
}

/** A planned beat, with what undo needs to take it off the running order again. */
function undoable(tool:LibrarianTool,sql:Sql):LibrarianTool{
  if(tool.name!=="plan")return tool;
  return {...tool,run:async input=>{
    const outcome=await tool.run(input);
    if(outcome.effect?.kind!=="beats"||outcome.effect.beats.length!==1)return outcome;
    const {id,sessionId}=outcome.effect.beats[0]!;
    return {...outcome,reversal:{kind:"prepared",session:sessionId,started:false,scenes:[],beats:[id],hash:await preparedHash(sql as unknown as TransactionSql,[],[id])}};
  }};
}

/** Every tool, as it runs. Offering them to the model, and checking a proposal first, is the caller's job. */
export function allTools(hands:Hands,world:WorldId,sql:Sql,shared?:SharedReceipt[],tx?:TransactionSql):LibrarianTool[]{
  return [
    ...handTools(hands).map(tool=>undoable(tool,sql)),
    storyTool(world,tx),
    sketchTool(world,tx),
    shapeTool(world,hands,sql),
    rollTool(hands),
    builderTool(hands,world,sql,shared),
    preparationTool(hands,world,[],sql),
    storyPrepTool(hands,world,sql),
    startAtTool(hands,world,sql),
    launchTool(hands,world),
    placeTool(hands,world,sql),
    connectTool(hands,world),
    boardTool(hands,world),
    layStoryTool(world,sql),
    planTool(world,sql),
    turnTool(world,sql),
    fillTool(hands,world,sql),
    ...artTools(hands,world,sql),
    sagaTool(hands,world,sql,shared),
    ...stageTools(hands,world)
  ];
}

const pictures=["find_artwork","attach_artwork","make_artwork"];
const making=["capture","build_character","build_place","connect",...pictures];
const OFFERED:Record<Screen,readonly string[]>={
  desk:["place","arrange","clear","attend","deepen","assert","rewrite","make_board","change_plan","prepare_session","prepare_from_story","start_next_session_at","start_session","compose_story",...making],
  prepare:["place","arrange","clear","attend","deepen","assert","rewrite","plan","make_board","change_plan","prepare_session","prepare_from_story","start_next_session_at","start_session",...making],
  stage:["attend","place","note_play","capture","build_character","roll_dice","cue","next_scene","encounter",...pictures],
  story:["sketch_story","build_sketch","shape_story","compose_story","prepare_from_story","start_next_session_at","change_plan","build_character","build_place","connect",...pictures],
  settlement:["compose_story","find_artwork"]
};

/** Where a request may become a checklist. On Stage the GM needs one answer now, and Settlement is theirs to decide. */
export const takesJobs=(screen:Screen)=>screen==="desk"||screen==="prepare"||screen==="story";

/** The tools a screen offers. Searching and reading transcripts are offered everywhere by the turn itself, and notes and the voice everywhere but at the table. */
export function offered(screen:Screen,tools:readonly LibrarianTool[]):LibrarianTool[]{
  const names=new Set(OFFERED[screen]);
  return tools.filter(tool=>names.has(tool.name)||tool.name==="search_world"||tool.name==="search_transcripts"||(tool.name==="suggest_note"||tool.name==="set_voice")&&screen!=="stage");
}
