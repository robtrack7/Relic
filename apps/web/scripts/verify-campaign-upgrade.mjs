// Run from apps/web with node scripts/verify-campaign-upgrade.mjs.
// Only the local Supabase test server is used. Never copy a real campaign.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readdirSync,readFileSync} from "node:fs";
import postgres from "postgres";

const base="postgresql://postgres:postgres@127.0.0.1:54422/";
const name="relic_upgrade_test_"+randomUUID().replaceAll("-","");
const options={max:1,connect_timeout:5,onnotice:()=>{}};
const admin=postgres(base+"postgres",options);
const migrations=new URL("../../../supabase/migrations/",import.meta.url);
const files=readdirSync(migrations).filter(f=>f.endsWith(".sql")).sort();
const boundary=files.indexOf("20261213000000_workspace_usage.sql");
assert.ok(boundary>0);
const sql=postgres(base+name,options);
const migrate=async list=>{
  for(const file of list)await sql.begin(tx=>tx.unsafe(readFileSync(new URL(file,migrations),"utf8")));
};
const snapshot=async()=>{
  const result={};
  for(const table of ["worlds","world_access","world_objects","representations","compositions","sessions",
    "session_beats","session_beat_refs","session_captures","session_reviews","thread_plans"]){
    const rows=await sql`select jsonb_strip_nulls(to_jsonb(r)) as data from ${sql(table)} r order by 1`;
    assert.ok(rows.length,table);
    result[table]=rows.map(row=>row.data);
  }
  return result;
};
const tables=async()=>new Map((await sql`select relname,relrowsecurity from pg_class
  where relnamespace='public'::regnamespace and relkind='r'`).map(r=>[r.relname,r.relrowsecurity]));

let created=false;
try{
  await admin`create database ${admin(name)}`;
  created=true;
  await migrate(files.slice(0,boundary));
  const [world,other,object,prep,session,beat,capture,branch]=Array.from({length:8},()=>randomUUID());
  await sql`insert into worlds(id,name) values(${world},'Moonfall'),(${other},'Elsewhere')`;
  await sql`insert into world_access(world_id,owner_digest) values(${world},repeat('a',64)),(${other},repeat('a',64))`;
  await sql`insert into world_objects(id,world_id,creation_kind,creation_author,creation_recorded_at)
    values(${object},${world},'gm_capture','gm',now())`;
  await sql`insert into representations(id,object_id,kind,label) values(gen_random_uuid(),${object},'thread','The watch')`;
  await sql`insert into compositions(id,world_id,kind) values(${prep},${world},'prep')`;
  await sql`insert into sessions(id,world_id,composition_id,number,title,state,started_at,ended_at)
    values(${session},${world},${prep},1,'At the gates','played',now()-interval '1 hour',now())`;
  await sql`insert into session_beats(id,session_id,body,position,author,created_at)
    values(${beat},${session},'Meet the guard',1,'gm',now())`;
  await sql`insert into session_beat_refs(beat_id,object_id,seq) values(${beat},${object},1)`;
  await sql`insert into session_captures(id,session_id,kind,body,object_id,elapsed_ms,captured_at)
    values(${capture},${session},'fragment','The guard took a bribe',${object},3000,now())`;
  for(const revision of [1,2]){
    const entries=[{id:capture,subjectId:object,title:"The guard took a bribe",order:1,decision:revision===1?"pending":"accepted"}];
    await sql`insert into session_reviews(session_id,revision,entries) values(${session},${revision},${sql.json(entries)})`;
    const plan={question:"Who saw?",branches:[{id:branch,title:"Meet the guard",from:"now",carried:revision===2}]};
    await sql`insert into thread_plans(thread_id,revision,plan) values(${object},${revision},${sql.json(plan)})`;
  }
  const prior=await snapshot(),oldTables=await tables();
  await migrate(files.slice(boundary));
  assert.deepEqual(await snapshot(),prior);
  assert.equal((await sql`select * from ai_workspaces`).length,1);
  assert.equal((await sql`select story_source from session_beats where id=${beat}`)[0].story_source,null);
  const sources=await sql`select source,revision from current_story_sources where world_id=${world}`;
  assert.deepEqual([...sources],[{source:object+"/"+branch,revision:2}]);
  const added=[...await tables()].filter(([table])=>!oldTables.has(table));
  assert.ok(added.length>=15);
  for(const [table,enabled] of added)assert.equal(enabled,true,table);
  // Give the test role table access inside this throwaway database to exercise
  // the policies themselves, including the non-empty workspace table.
  await sql.begin(async tx=>{
    for(const [table] of added)await tx`grant select on ${tx(table)} to anon`;
    await tx`set local role anon`;
    for(const [table] of added){
      const [row]=await tx`select row_security_active(${table}::regclass) as active,count(*) as visible from ${tx(table)}`;
      assert.ok(row.active,table);
      assert.equal(Number(row.visible),0,table);
    }
  });
  console.log("Verified",boundary,"baseline migrations,",files.length-boundary,"upgrades,",Object.keys(prior).length,"legacy tables and",added.length,"RLS tables.");
}finally{
  await sql.end();
  try{if(created)await admin`drop database ${admin(name)}`;}
  finally{await admin.end();}
}
