import {randomUUID} from "node:crypto";
import {DiceError,roll,rollReceipt} from "@/lib/mechanics/dice";
import {asCaptureId} from "@/lib/world/model";
import type {Hands} from "./hands";
import type {LibrarianTool} from "./model";

export function rollTool(hands:Hands):LibrarianTool{
  return {
    name:"roll_dice",writes:true,note:()=>"Checking the live roll",
    description:"Roll once during Stage on an explicit GM request. Supply a dice expression like d20 + 4 or 2d20kh1. Report the saved total. Never apply damage or spend resources.",
    schema:{type:"object",properties:{expression:{type:"string"}},required:["expression"],additionalProperties:false},
    async run(input){
      const prep=hands.prep;
      if(!prep||prep.session.state!=="in_play"||prep.stage.sceneId!==input.sceneId)
        return {told:"The live scene changed. Ask the GM before rolling again."};
      if(typeof input.expression!=="string")return {told:"A dice expression is required."};
      try{
        const result=roll(input.expression,Math.random,"Librarian");
        const saved=await hands.repository.capture({sessionId:prep.session.id,sceneId:prep.stage.sceneId,
          captureId:asCaptureId(randomUUID()),kind:"roll",body:rollReceipt(result)});
        if(saved.state!=="ok")return {told:"The roll could not be recorded."};
        return {told:saved.data.body,effect:{kind:"roll",capture:saved.data}};
      }catch(error){
        if(error instanceof DiceError)return {told:error.message};
        throw error;
      }
    }
  };
}
