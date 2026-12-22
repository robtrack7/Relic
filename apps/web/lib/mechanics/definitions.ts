import type {Sql} from "postgres";
import {roll} from "./dice";

export type Holder = {objectId:string}|{instanceId:string};
export type DefinitionFields={kind:"ability"|"equipment"|"spell";name:string;description:string;expression:string};
export type Definition=DefinitionFields & {id:string;version:number;holders:string[]};
export type Use={id:string;definition_id:string;quantity:number;spent:number;override_roll:string;version:number};
export type Command=
  | {action:"create";fields:DefinitionFields}
  | {action:"edit";id:string;version:number;fields:DefinitionFields}
  | {action:"link";id:string}
  | {action:"unlink"|"update";use:Use};

function formula(input:string){
  if(typeof input!=="string"||input.length>128)throw Error("Invalid roll");
  if(input.trim())roll(input,()=>0);
  return input.trim();
}
function valid(fields:DefinitionFields){
  if(!["ability","equipment","spell"].includes(fields.kind)||typeof fields.description!=="string"||
    fields.description.length>5000||typeof fields.name!=="string"||!fields.name.trim()||fields.name.length>120)throw Error("Invalid definition");
  return {...fields,name:fields.name.trim(),expression:formula(fields.expression)};
}
export async function readDefinitions(sql:Sql,world:string,holder?:Holder){
  const definitions=await sql<Definition[]>`
    select d.id,d.version,d.kind,d.name,d.description,d.expression,
      array(select coalesce(i.name,(select label from representations where object_id=o.id order by id limit 1),'Unnamed')
        from mechanic_uses u left join world_objects o on o.id=u.object_id and o.world_id=d.world_id
        left join session_instances i on i.id=u.instance_id and exists(select 1 from sessions s where s.id=i.session_id and s.world_id=d.world_id)
        where u.definition_id=d.id order by u.id) holders
    from mechanic_definitions d where d.world_id=${world} order by lower(d.name),d.id`;
  const uses=holder?await sql<Use[]>`select id,version,quantity,spent,override_roll,definition_id from mechanic_uses
    where world_id=${world} and ${"objectId" in holder?sql`object_id=${holder.objectId}`:sql`instance_id=${holder.instanceId}`}`:[];
  return {definitions:[...definitions],uses:[...uses]};
}

/** Caller owns the transaction and has checked the workspace grant. */
export async function changeDefinition(sql:Sql,world:string,holder:Holder|undefined,cmd:Command){
  const object=holder&&"objectId" in holder?holder.objectId:null;
  const instance=holder&&"instanceId" in holder?holder.instanceId:null;
  if(holder){
    const rows=object?await sql`select id from world_objects where id=${object} and world_id=${world} and lifecycle='active' for share`:
      await sql`select i.id from session_instances i join sessions s on s.id=i.session_id where i.id=${instance} and s.world_id=${world} and s.state='in_play' for share`;
    if(!rows.length)throw Error("Holder unavailable");
  }
  if(cmd.action==="edit"||cmd.action==="create"){
    const f=valid(cmd.fields);
    if(cmd.action==="edit"){
      const updated=await sql`update mechanic_definitions set name=${f.name},kind=${f.kind},description=${f.description},expression=${f.expression},version=version+1
        where id=${cmd.id} and world_id=${world} and version=${cmd.version} returning id`;
      if(!updated.length)throw Error("Review users again");
      return cmd.id;
    }
    const [row]=await sql`insert into mechanic_definitions(world_id,name,kind,description,expression)
      values(${world},${f.name},${f.kind},${f.description},${f.expression}) returning id`;
    if(!holder)return row!.id as string;
    cmd={action:"link",id:row!.id};
  }
  if(!holder)throw Error("Choose a holder");
  if(cmd.action==="link"){
    const changed=await sql`update mechanic_definitions set version=version+1 where world_id=${world} and id=${cmd.id} returning id`;
    if(!changed.length)throw Error("Definition unavailable");
    await sql`insert into mechanic_uses(world_id,definition_id,object_id,instance_id) values(${world},${cmd.id},${object},${instance})`;
    return cmd.id;
  }
  const u=cmd.use;
  const where=sql`world_id=${world} and id=${u.id} and version=${u.version} and ${object?sql`object_id=${object}`:sql`instance_id=${instance}`}`;
  if(cmd.action==="unlink"){
    const [removed]=await sql`delete from mechanic_uses where ${where} returning definition_id`;
    if(!removed)throw Error("Use changed");
    await sql`update mechanic_definitions set version=version+1 where id=${removed.definition_id} and world_id=${world}`;
    return removed.definition_id as string;
  }
  if(cmd.action!=="update"||![u.quantity,u.spent].every(n=>Number.isInteger(n)&&n>=0&&n<=99999))throw Error("Invalid use");
  const [saved]=await sql`update mechanic_uses set quantity=${u.quantity},spent=${u.spent},override_roll=${formula(u.override_roll)},version=version+1 where ${where} returning definition_id`;
  if(!saved)throw Error("Use changed");
  return saved.definition_id as string;
}
