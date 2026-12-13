// @vitest-environment node
import {randomUUID,randomBytes} from "node:crypto";
import {afterAll,it,expect} from "vitest";
import {db,closeDb} from "@/lib/world/db";
import {createWorld,recoverWorkspace,replaceRecoveryKey} from "@/lib/world/world-access";
import {settings,ledger,reserve,reconcile,totals} from "@/lib/librarian/budget";
import {MEMORY_REPOSITORY} from "./support";
afterAll(closeDb);
it.skipIf(MEMORY_REPOSITORY)("serializes global and campaign reservations and preserves the meter on recovery",async()=>{
 const sql=db(), key=()=>randomBytes(32).toString("hex"), token=key(), recovery=key();
 const a=await createWorld(sql,token,"North"), b=await createWorld(sql,token,"South");
 const account=(await settings(sql,a))!;
 await sql`update ai_workspaces set limits='{"total":100}' where id=${account.id}`;
 const spend=(world:string)=>reserve(sql,{world,task:randomUUID(),model:"mock",capability:"art",amount:80,rates:{}});
 const attempts=await Promise.allSettled([spend(a),spend(b)]);
 const ok=attempts.filter(x=>x.status==="fulfilled");
 expect(ok).toHaveLength(1);
 expect(totals(await ledger(sql,account.id))).toEqual({held:80,used:0});
 await reconcile(sql,ok[0]!.value,10);
 await reconcile(sql,ok[0]!.value,1);
 await replaceRecoveryKey(sql,token,recovery);
 await recoverWorkspace(sql,recovery,key());
 expect((await settings(sql,b))!.id).toBe(account.id);
 await sql`insert into ai_world_settings(world_id,limits) values(${b},'{"art":0}')`;
 await expect(spend(b)).rejects.toThrow(/limit/);
 await spend(a);
 expect(totals(await ledger(sql,account.id))).toEqual({held:80,used:10});
});
