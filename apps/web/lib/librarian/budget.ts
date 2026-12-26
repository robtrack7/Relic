import {randomUUID} from "node:crypto";
import type {Sql} from "postgres";
import {ratesFor, type Rates, type Spend} from "./spend";

export const categories = ["total","assistant","recap","art","speech","transcript"] as const;
export type Capability = Exclude<(typeof categories)[number],"total">;
export type Limits = Partial<Record<(typeof categories)[number],number>>;
type Settings = {id:string; version:number; global:Limits; campaign:Limits; art:"off"|"selective"|"all"; days:number; acceptInk:boolean; /** The world's picture style as saved. Read it with styleOf. */picture:unknown};
export class BudgetError extends Error { override name = "BudgetError"; }

export async function settings(sql:Sql, world:string, lock=false) {
  const [row]=await sql<Settings[]>`select w.id,w.version,w.limits as global,coalesce(s.limits,'{}') campaign,
    coalesce(s.art,'selective') art, coalesce(s.retention_days,30) days, coalesce(s.accept_ink,true) "acceptInk", s.picture
    from world_access a join ai_workspaces w using(owner_digest)
    left join ai_world_settings s on a.world_id=s.world_id
    where a.world_id=${world} ${lock? sql`for update of w`:sql``}`;
  return row;
}
export async function ledger(sql:Sql, id:string) {
  return sql<{world:string; capability:Capability; held:string; used:string}[]>`
    select world_id as world, capability, sum(case when cost is null then reserved else 0 end) held,
    sum(coalesce(cost,0)) used from ai_usage where workspace_id=${id}
    and created_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'
    group by world_id,capability`;
}
export function totals(rows:Awaited<ReturnType<typeof ledger>>,world?:string,key:Capability|"total"="total"){
  return rows.filter(r=>(!world||world===r.world)&&(key==="total"||r.capability===key))
    .reduce((a,r)=>({used:a.used+Number(r.used),held:a.held+Number(r.held)}),{used:0,held:0});
}
export type Charge = {world:string; task:string; capability:Capability; model:string; amount:number; rates:object; id?:string};
// All amounts are integer microdollars. A NULL final cost remains reserved, including after uncertain provider failures.
export async function reserve(sql:Sql,c:Charge){
  if(!Number.isSafeInteger(c.amount)||c.amount<0) throw new BudgetError("Missing or invalid provider rate.");
  const id=c.id??randomUUID();
  await sql.begin(async tx=>{
    const account=await settings(tx as unknown as Sql,c.world,true);
    if(!account) throw new BudgetError("Use a private workspace for paid requests.");
    const rows=await ledger(tx as unknown as Sql,account.id);
    for(const [world,limits] of [[undefined,account.global],[c.world,account.campaign]] as const){
      for(const key of ["total",c.capability] as const){
        const {used,held}=totals(rows,world,key);
        if(limits[key]!==undefined && used+held+c.amount>limits[key]!) throw new BudgetError("Spending limit reached. Check AI settings.");
      }
    }
    const inserted=await tx`insert into ai_usage(id,workspace_id,world_id,task_id,capability,model,rates,reserved)
      values(${id},${account.id},${c.world},${c.task},${c.capability},${c.model},${tx.json(c.rates as never)},${c.amount})
      on conflict do nothing returning id`;
    if(!inserted.length) throw new BudgetError("This operation already has a charge. Check its status before retrying.");
  });
  return id;
}
export async function reconcile(sql:Sql,id:string,cost:number){
  if(!Number.isSafeInteger(cost)||cost<0) throw new BudgetError("Invalid usage.");
  await sql`update ai_usage set cost=${cost} where id=${id} and cost is null`;
}
// USD per million tokens is also microdollars per token. Accumulate all
// buckets as integer millionths of a microdollar, then round up exactly once.
function units(value:number){
  if(!Number.isSafeInteger(value)||value<0)throw new BudgetError("Invalid billing quantity.");
  return BigInt(value);
}
function ceiling(numerator:bigint,divisor:bigint){
  const amount=Number((numerator+divisor-1n)/divisor);
  if(!Number.isSafeInteger(amount))throw new BudgetError("Charge exceeds accounting range.");
  return amount;
}
export function audioCharge(milliseconds:number,perMinute:number){
  return ceiling(units(milliseconds)*units(perMinute),60000n);
}
export function tokenCharge(usage:Pick<Spend,keyof Rates>,rates:Rates){
  let sum=0n;
  for(const key of ["input","output","cacheRead","cacheWrite"] as const){
    const rate=String(rates[key]);
    if(!/^\d+(\.\d{1,6})?$/.test(rate))throw new BudgetError("Invalid token rate. Use up to six decimal places.");
    const [whole,fraction=""]=rate.split(".");
    sum+=units(usage[key])*BigInt(whole+fraction.padEnd(6,"0"));
  }
  return ceiling(sum,1000000n);
}
export function parseLimit(raw:string){
  if(!/^\d{1,6}(\.\d{1,2})?$/.test(raw))return null;
  const [dollars,cents=""]=raw.split(".");
  return Number(dollars+cents.padEnd(6,"0"));
}
export function dollars(micros:number){
  const amount=units(micros);
  return "$"+String(amount/1000000n)+"."+String(amount%1000000n).padStart(6,"0").replace(/^(\d{2,}?)0+$/,"$1");
}

/** Held back for each picture the model looks at: more than any size Relic sends should cost. */
const PICTURE_TOKENS=8000;
/** The most a request could come to, before it is sent. A picture is billed by its size on screen, not by how long it is written out. */
export function weigh(input:unknown){
  let pictures=0;
  const text=JSON.stringify(input,(_,v)=>{
    const picture=typeof v==="string"?v.startsWith("data:image/"):v?.type==="base64"&&typeof v.data==="string";
    if(picture)pictures++;
    return picture?"":v;
  });
  return Buffer.byteLength(text)+pictures*PICTURE_TOKENS+4096;
}
export type Meter = (model:string,input:unknown,maxOutput:number)=>Promise<(usage:Spend)=>Promise<void>>;
export function meter(sql:Sql,world:string,capability:Capability,task=randomUUID() as string):Meter{
  return async(model,input,maxOutput)=>{
    const rates=ratesFor(model);
    if(!rates) throw new BudgetError("Configure LIBRARIAN_RATES for this model before using paid tools.");
    const bytes=weigh(input);
    const highest=Math.max(rates.input,rates.cacheWrite,rates.cacheRead);
    const amount=tokenCharge({input:bytes,cacheRead:0,cacheWrite:0,output:maxOutput},{...rates,input:highest});
    const id=await reserve(sql,{world,task,capability,model,amount,rates:{...rates,version:1}});
    return usage=>reconcile(sql,id,tokenCharge(usage,rates));
  };
}
