/** The run sheet as it is kept with its session, and the players' characters. */
import {randomUUID} from "node:crypto";
import type {Sql,TransactionSql} from "postgres";
import type {DeskRepository} from "@/lib/world/repository";
import {asWorldObjectId,type WorldId} from "@/lib/world/model";
import {EMPTY_SHEET,readSheetValue,type Sheet} from "./sheet";

export async function readSheet(sql:Sql|TransactionSql,world:WorldId,session:string):Promise<Sheet|null>{
  const [row]=await sql<{sheet:unknown}[]>`select run_sheet as sheet from sessions where id=${session} and world_id=${world}`;
  return readSheetValue(row?.sheet);
}
/** The GM's own changes to the words. Everything else on the page stays as it is. */
export async function rewordSheet(sql:Sql,world:WorldId,session:string,change:Partial<Pick<Sheet,"recap"|"opening">>):Promise<Sheet|null>{
  return sql.begin(async tx=>{
    const [row]=await tx<{sheet:unknown}[]>`select run_sheet as sheet from sessions where id=${session} and world_id=${world} for update`;
    if(!row)return null;
    const next=readSheetValue({...(readSheetValue(row.sheet)??EMPTY_SHEET),...change})!;
    await tx`update sessions set run_sheet=${tx.json(next as never)} where id=${session}`;
    return next;
  });
}

/** Says who plays a character. One already in the world by that name is used, or a new one is made. Answers what went wrong, or nothing. */
export async function addPlayer(sql:Sql,repository:DeskRepository,world:WorldId,name:string,player:string):Promise<string|null>{
  const [there]=await sql<{id:string}[]>`select o.id from world_objects o join representations r on r.object_id=o.id where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' and r.kind='character' and lower(trim(r.label))=lower(${name}) order by o.created_at limit 1`;
  const objectId=asWorldObjectId(there?.id??randomUUID());
  if(!there&&(await repository.createEntity({worldId:world,objectId,kind:"character",label:name})).state!=="ok")return "Couldn’t add that character.";
  const now=(await repository.loadEntity(world,objectId))?.representation;
  if(!now)return "Couldn’t add that character.";
  const saved=await repository.saveEntityIdentity({worldId:world,objectId,observedVersion:now.version,label:now.label,fields:{player}});
  return saved.state==="ok"?null:"That character changed just now. Try again.";
}
