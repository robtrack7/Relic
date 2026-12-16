import {cleanup,fireEvent,render,renderHook,screen,waitFor} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {useReplies,VoiceControls} from "@/components/desk/voice-controls";

const mic=vi.hoisted(()=>({release:vi.fn(),start:vi.fn()}));
vi.mock("@/lib/stage/microphone",()=>({
  microphone:async()=>{mic.start();return {stream:{},release:mic.release}},
  pcm:async(_:unknown,_seconds:number,emit:(blob:Blob)=>void)=>async()=>emit(new Blob([new Uint8Array(5000)]))
}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks()});
it("cancels queued speech on Stage entry and waits for an explicit live opt-in",()=>{
  const synth={getVoices:()=>[{localService:true,lang:"en-US"}],speak:vi.fn(),cancel:vi.fn()};
  vi.stubGlobal("speechSynthesis",synth);
  vi.stubGlobal("SpeechSynthesisUtterance",class {constructor(public text:string){}});
  const {result,rerender}=renderHook((stage:boolean)=>useReplies(stage),{initialProps:false});
  const reply=result.current.speak;
  reply("Preparing the next scene");
  expect(synth.speak).toHaveBeenCalledOnce();
  synth.cancel.mockClear();
  rerender(true);
  expect(synth.cancel).toHaveBeenCalledOnce();
  reply("Delayed preparation reply");
  expect(synth.speak).toHaveBeenCalledOnce();
  render(result.current.controls);
  fireEvent.click(screen.getByRole("checkbox",{name:"Speak during Stage"}));
  reply("Scene two");
  expect(synth.speak).toHaveBeenLastCalledWith(expect.objectContaining({text:"Scene two"}));
});
it("only sends a consented hold on release, and cancels after blur",async()=>{
  const submit=vi.fn();
  const send=vi.fn(async()=>Response.json({text:"Develop this scene"}));
  vi.stubGlobal("fetch",send);
  vi.stubGlobal("localStorage",{getItem:()=>"F8",setItem:vi.fn()});
  render(<VoiceControls submit={submit} disabled={false}/>);
  fireEvent.keyDown(window,{key:"F8"});
  expect(mic.start).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByRole("combobox"),{target:{value:"F9"}});
  fireEvent.keyDown(window,{key:"F8"});
  fireEvent.keyDown(window,{key:"F9",altKey:true});
  expect(mic.start).not.toHaveBeenCalled();
  fireEvent.keyDown(window,{key:"F9"});
  await screen.findByText(/Listening ·/);
  fireEvent.blur(window);
  fireEvent.keyUp(window,{key:"F9"});
  expect(send).not.toHaveBeenCalled();
  expect(mic.release).toHaveBeenCalledOnce();
  fireEvent.keyDown(window,{key:"F9"});
  await screen.findByText(/Listening ·/);
  fireEvent.keyDown(window,{key:"F9",repeat:true});
  expect(send).not.toHaveBeenCalled();
  fireEvent.keyUp(window,{key:"F9"});
  await waitFor(()=>expect(submit).toHaveBeenCalledWith("Develop this scene"));
  expect(send).toHaveBeenCalledOnce();
  expect(mic.release).toHaveBeenCalledTimes(2);
});
