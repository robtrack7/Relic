import {randomUUID} from "node:crypto";
import type {Sql} from "postgres";
import {ratesFor, type Spend} from "./spend";

export const categories = ["total","assistant","recap","art","speech","transcript"] as const;
export type Capability = Exclude<(typeof categories)[number],"total">;
export type Limits = Partial<Record<(typeof categories)[number],number>>;
type Settings = {id:string; version:number; global:Limits; campaign:Limits; art:"off"|"selective"|"all"; days:number};
export class BudgetError extends Error { override name = "BudgetError"; }

export async function settings(sql:Sql, world:string, lock=false) {
  const [row]=await sql<Settings[]>`select w.id,w.version,w.limits as global,coalesce(s.limits,'{}') campaign,
    coalesce(s.art,'selective') art, coalesce(s.retention_days,30) days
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
export type Meter = (model:string,input:unknown,maxOutput:number)=>Promise<(usage:Spend)=>Promise<void>>;
export function meter(sql:Sql,world:string,capability:Capability,task=randomUUID() as string):Meter{
  return async(model,input,maxOutput)=>{
    const rates=ratesFor(model);
    if(!rates) throw new BudgetError("Configure LIBRARIAN_RATES for this model before using paid tools.");
    const bytes=Buffer.byteLength(JSON.stringify(input))+4096;
    const amount=Math.ceil(bytes*Math.max(rates.input,rates.cacheWrite,rates.cacheRead)+maxOutput*rates.output);
    const id=await reserve(sql,{world,task,capability,model,amount,rates});
    return usage=>reconcile(sql,id,Math.ceil(usage.input*rates.input+usage.cacheRead*rates.cacheRead+usage.cacheWrite*rates.cacheWrite+usage.output*rates.output));
  };
}
