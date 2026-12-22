"use server";

import type {Sql} from "postgres";
import {currentWorld} from "@/lib/world/store";
import {db} from "@/lib/world/db";
import {changeTemplate,readTemplates,TemplateError,type TemplateCommand} from "@/lib/mechanics/template-store";
import type {MechanicTemplateRecord} from "@/lib/mechanics/modules";

/** `currentWorld` only resolves a world this browser may open, so it is the ownership check here, as it is for Boards. */
export async function mechanicTemplates(world:string,command?:TemplateCommand):Promise<{data:readonly MechanicTemplateRecord[]}|{error:string}>{
  if(await currentWorld()!==world)return {error:"Open the current workspace again."};
  try{
    return await db().begin(async tx=>{
      const sql=tx as unknown as Sql;
      if(command)await changeTemplate(sql,world,command);
      return {data:await readTemplates(sql,world)};
    });
  }catch(error){
    return {error:error instanceof TemplateError?error.message:"Could not load or save these templates. Check your connection and try again."};
  }
}
