import type {Hands} from "./hands";
import type {LibrarianTool} from "./model";
import type {WorldId} from "@/lib/world/model";

export function launchTool(hands:Hands,world:WorldId):LibrarianTool{
  return {
    name:"start_session",writes:true,note:()=>"Checking the session for Stage",
    description:"Only when the GM explicitly asks to begin play. Supply the exact ready session title. Never call for preparation alone. A proposal requires the GM to click Start Stage. This never records audio.",
    schema:{type:"object",properties:{title:{type:"string"}},required:["title"],additionalProperties:false},
    async run(input){
      const repo=hands.repository;
      const session=(await repo.openWorld(world)).sessions.find(s=>s.sessionId===input.launchId);
      if(!session||session.state!=="ready"||session.title!==input.title||typeof input.launchVersion!=="number")
        return {told:"The session changed or is no longer ready. Check Prepare."};
      const result=await repo.moveSession({sessionId:session.sessionId,move:"start",observedVersion:input.launchVersion});
      if(result.state!=="ok"||result.data.state!=="in_play")return {told:"Could not start Stage. Check whether another session is live or preparation changed."};
      return {told:"Started "+session.title+". Recording is off.",effect:{kind:"session",live:true,sessionId:session.sessionId,version:result.data.version}};
    }
  };
}

export function explicitStart(goal:string,title:string){
  const request=goal.trim().replace(/[.!]$/,"").toLowerCase();
  const target=title.trim().toLowerCase();
  return ["start ","launch ","begin ","start session ","start playing "].some(prefix=>request===prefix+target||request==="please "+prefix+target);
}
