"use server";

import {cookies} from "next/headers";
import type {Sql} from "postgres";
import {currentWorld,OWNER_COOKIE} from "@/lib/world/store";
import {ownerDigest} from "@/lib/world/world-access";
import {db} from "@/lib/world/db";
import {changeDefinition,readDefinitions,type Command,type Holder} from "@/lib/mechanics/definitions";
import {DiceError} from "@/lib/mechanics/dice";

export async function sharedMechanics(world:string,holder?:Holder,command?:Command){
  const owner=ownerDigest((await cookies()).get(OWNER_COOKIE)?.value);
  if(!owner||await currentWorld()!==world)return {error:"Open the current workspace again."} as const;
  try{
    return await db().begin("isolation level repeatable read",async tx=>{
      if(!(await tx`select 1 from world_access where world_id=${world} and owner_digest=${owner} for share`).length)throw Error();
      const sql=tx as unknown as Sql;
      if(command)await changeDefinition(sql,world,holder,command);
      return {data:await readDefinitions(sql,world,holder)};
    });
  }catch(error){
    return {error:error instanceof DiceError?error.message:"Could not load or save these mechanics. Refresh to check for changes."};
  }
}
