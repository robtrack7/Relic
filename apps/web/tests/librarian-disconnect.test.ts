// @vitest-environment node
import {expect,it,vi} from "vitest";
import {PATCH,POST} from "@/app/api/librarian/route";

const stubs=vi.hoisted(()=>({cancel:vi.fn(async()=>true),turn:vi.fn()}));
vi.mock("next/headers",()=>({cookies:async()=>({get:()=>({value:"test"})})}));
vi.mock("@/lib/world/world-access",()=>({ownerOf:async()=>"owner"}));
vi.mock("@/lib/world/store",()=>({currentWorld:async()=>"world",deskRepository:()=>({}),OWNER_COOKIE:"test"}));
vi.mock("@/lib/world/db",()=>({db:()=>({})}));
vi.mock("@/lib/narrative/review-store",()=>({readReviews:async()=>[]}));
vi.mock("@/lib/librarian/store",()=>({librarian:()=>({})}));
vi.mock("@/lib/librarian/chats",()=>({openChat:async()=>({id:"chat"}),readChat:async()=>null}));
vi.mock("@/lib/librarian/turn",()=>({runTurn:stubs.turn}));
vi.mock("@/lib/librarian/tasks",()=>({beginTask:async()=>true,cancelTask:stubs.cancel}));

function send(taskId:string){
  return POST(new Request("http://localhost/api/librarian",{method:"POST",
    headers:{host:"localhost",origin:"http://localhost"},
    body:JSON.stringify({taskId,compositionId:crypto.randomUUID(),sessionId:null,ask:"Write an arc"})}));
}

it("propagates stream cancellation while the provider is waiting",async()=>{
  const id=crypto.randomUUID();
  let stopped=false;
  stubs.turn.mockImplementationOnce(async function*({task}){
    await new Promise<void>(resolve=>task.signal.addEventListener("abort",()=>{stopped=true;resolve()}));
  });
  const response=await send(id);
  expect(response.status).toBe(200);
  await response.body!.cancel();
  expect(stopped).toBe(true);
  expect(stubs.cancel).toHaveBeenCalledWith("world","owner",id);
});

it("closes the server task when conversation setup throws",async()=>{
  const id=crypto.randomUUID();
  stubs.turn.mockRejectedValueOnce(new Error("setup failed"));
  await expect(send(id)).rejects.toThrow("setup failed");
  expect(stubs.cancel).toHaveBeenCalledWith("world","owner",id);
});

it("lets a job carry on when the page goes, and stops it when told to",async()=>{
  const id=crypto.randomUUID();
  let signal:AbortSignal|undefined,carriedOn=false,release=()=>{};
  const held=new Promise<void>(resolve=>{release=resolve});
  stubs.cancel.mockClear();
  stubs.turn.mockImplementationOnce(async function*({task}){
    signal=task.signal;
    yield {type:"job",job:{task:id,goal:"",running:true,items:[]}};
    await held;
    carriedOn=true;
    await new Promise<void>(resolve=>task.signal.aborted?resolve():task.signal.addEventListener("abort",()=>resolve()));
  });
  const reader=(await send(id)).body!.getReader();
  await reader.read();
  await reader.cancel();
  release();
  await vi.waitFor(()=>expect(carriedOn).toBe(true));
  expect(signal!.aborted).toBe(false);
  expect(stubs.cancel).not.toHaveBeenCalled();
  const response=await PATCH(new Request("http://localhost/api/librarian",{method:"PATCH",
    headers:{host:"localhost",origin:"http://localhost"},body:JSON.stringify({action:"cancel",id})}));
  expect(await response.json()).toEqual({cancelled:true});
  expect(signal!.aborted).toBe(true);
});
