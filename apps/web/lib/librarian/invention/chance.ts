/** Chance that can be repeated: the same seed always deals the same hand. */
export type Chance=()=>number;

export function chance(seed:string):Chance{
  let h=2166136261;
  for(let i=0;i<seed.length;i++)h=Math.imul(h^seed.charCodeAt(i),16777619);
  return ()=>{
    h=h+0x6D2B79F5|0;
    let t=Math.imul(h^h>>>15,1|h);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
export const pick=<T>(from:readonly T[],roll:Chance):T=>from[Math.floor(roll()*from.length)]!;
/** Several different ones, in no order. */
export function deal<T>(from:readonly T[],many:number,roll:Chance):T[]{
  const left=[...from],dealt:T[]=[];
  while(left.length&&dealt.length<many)dealt.push(left.splice(Math.floor(roll()*left.length),1)[0]!);
  return dealt;
}
