export type Asset={id:string;description:string;origin:"upload"|"generated"};
export function artFields(asset:Asset,x=50,y=35){
  if(!Number.isFinite(x)||!Number.isFinite(y)||Math.min(x,y)<0||Math.max(x,y)>100)throw Error("Invalid focal point");
  return {image:"/api/art?id="+asset.id,imageAlt:asset.description,imagePosition:x+"% "+y+"%"};
}
export function thumbnail(src:string){
  return /^\/api\/art\?id=[\da-f-]{36}$/.test(src)?src+"&size=card":src;
}
