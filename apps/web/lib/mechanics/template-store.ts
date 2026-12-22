import type {Sql} from "postgres";
import {validMechanicsProfile,type MechanicsProfile} from "@/lib/world/entity-document";
import type {MechanicTemplateRecord} from "./modules";

export class TemplateError extends Error {}
export type TemplateCommand=
  |{type:"save";id:string;version:number|null;name:string;profile:MechanicsProfile}
  |{type:"remove";id:string;version:number};

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TEMPLATES=100;

export async function readTemplates(sql:Sql,world:string):Promise<readonly MechanicTemplateRecord[]>{
  const rows=await sql`select id,name,version,profile from mechanic_templates where world_id=${world} order by lower(name),id`;
  return rows.map(row=>({id:row.id as string,name:row.name as string,version:Number(row.version),profile:row.profile as MechanicsProfile}));
}

/** Templates are copied onto a sheet when used, so neither command ever reaches a Character. */
export async function changeTemplate(sql:Sql,world:string,command:TemplateCommand):Promise<void>{
  if(!UUID.test(command.id))throw new TemplateError("This template could not be read.");
  if(command.type==="remove"){
    const gone=await sql`delete from mechanic_templates where id=${command.id} and world_id=${world} and version=${command.version} returning id`;
    if(!gone.length)throw new TemplateError("This template changed somewhere else. Open it again before you delete it.");
    return;
  }
  const name=typeof command.name==="string"?command.name.trim():"";
  if(!name||name.length>120)throw new TemplateError("Give the template a name of up to 120 characters.");
  if(!validMechanicsProfile(command.profile))throw new TemplateError("This layout is too large or has a value Relic can't read.");
  const profile=JSON.stringify(command.profile);
  if(command.version===null){
    const [{n}]=await sql`select count(*)::int n from mechanic_templates where world_id=${world}` as unknown as [{n:number}];
    if(n>=MAX_TEMPLATES)throw new TemplateError("A world holds up to 100 templates. Delete one you no longer use.");
    await sql`insert into mechanic_templates(id,world_id,name,profile) values(${command.id},${world},${name},${profile}::text::jsonb)`;
    return;
  }
  const saved=await sql`update mechanic_templates set name=${name},profile=${profile}::text::jsonb,version=version+1,updated_at=now()
    where id=${command.id} and world_id=${world} and version=${command.version} returning id`;
  if(!saved.length)throw new TemplateError("This template changed somewhere else. Open it again to see the latest version.");
}
