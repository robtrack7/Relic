import type {Sql} from "postgres";
import sharp from "sharp";
import type {Asset} from "./media";

export async function storeImage(sql:Sql,world:string,bytes:Buffer,description:string,origin:Asset["origin"],prompt?:string){
  if(!description.trim()||description.length>500||bytes.length>12*1024*1024)throw Error("Check the image and description.");
  const photo=sharp(bytes,{limitInputPixels:36000000,failOn:"warning"});
  const info=await photo.metadata();
  if(!["png","jpeg","webp"].includes(info.format??"")||(info.pages??1)!==1)throw Error("Use a still PNG, JPEG or WebP image.");
  // Normalise orientation, strip metadata and keep the full frame for every crop.
  const full=await photo.rotate().resize(2048,2048,{fit:"inside",withoutEnlargement:true}).webp({quality:90}).toBuffer();
  const small=await sharp(full).resize(512,512,{fit:"inside",withoutEnlargement:true}).webp({quality:82}).toBuffer();
  const [row]=await sql<Asset[]>`insert into world_art(world_id,origin,description,prompt,image,thumbnail,expires_at)
    values(${world},${origin},${description.trim()},${prompt??null},${full},${small},case when ${origin}='generated' then now()+interval '30 days' end)
    returning id,description,origin`;
  return row!;
}
export async function listArt(sql:Sql,world:string,query=""){
  return sql<Asset[]>`select id,origin,description from world_art where world_id=${world}
    and position(lower(${query.slice(0,200)}) in lower(description))>0 order by created_at desc limit 40`;
}
/** Where a picture came from, and the words it was painted from. */
export async function aboutArt(sql:Sql,world:string,id:string){
  const [row]=await sql<{origin:Asset["origin"];prompt:string|null}[]>`select origin,prompt from world_art where id=${id} and world_id=${world}`;
  return row;
}
export async function getArt(sql:Sql,world:string,id:string,small=false){
  const [row]=await sql<{bytes:Buffer}[]>`select ${small?sql`thumbnail`:sql`image`} as bytes from world_art where id=${id} and world_id=${world}`;
  return row?.bytes;
}
