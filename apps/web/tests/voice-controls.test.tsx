import {act,cleanup,fireEvent,render,renderHook,screen,waitFor} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {useReplies,VoiceControls} from "@/components/desk/voice-controls";
import {savePlayPreference} from "@/components/desk/play-preferences";

const mic=vi.hoisted(()=>({release:vi.fn(),start:vi.fn()}));
vi.mock("@/lib/stage/microphone",()=>({
  microphone:async()=>{mic.start();return {stream:{},release:mic.release}},
  pcm:async(_:unknown,_seconds:number,emit:(blob:Blob)=>void)=>async()=>emit(new Blob([new Uint8Array(5000)]))
}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks()});
it("speaks only after the device opts in, cancels on Stage entry and needs a separate live opt-in",()=>{
  const synth={getVoices:()=>[{localService:true,lang:"en-US"}],speak:vi.fn(),cancel:vi.fn()};
  vi.stubGlobal("speechSynthesis",synth);
  vi.stubGlobal("SpeechSynthesisUtterance",class {constructor(public text:string){}});
  const store=new Map<string,string>();
  vi.stubGlobal("localStorage",{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)});
  const {result,rerender}=renderHook((stage:boolean)=>useReplies(stage),{initialProps:false});
  result.current.speak("Off by default");
  expect(synth.speak).not.toHaveBeenCalled();
  act(()=>savePlayPreference("relic.voice.replies","true"));
  result.current.speak("Preparing the next scene");
  expect(synth.speak).toHaveBeenCalledOnce();
  synth.cancel.mockClear();
  rerender(true);
  expect(synth.cancel).toHaveBeenCalled();
  result.current.speak("Delayed preparation reply");
  expect(synth.speak).toHaveBeenCalledOnce();
  act(()=>savePlayPreference("relic.voice.stageReplies","true"));
  result.current.speak("Scene two");
  expect(synth.speak).toHaveBeenLastCalledWith(expect.objectContaining({text:"Scene two"}));
});
it("only sends a consented hold on release, and cancels after blur",async()=>{
  const submit=vi.fn();
  const send=vi.fn(async()=>Response.json({text:"Develop this scene"}));
  vi.stubGlobal("fetch",send);
  const store=new Map([["relic.voice.shortcut","F8"]]);
  vi.stubGlobal("localStorage",{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)});
  render(<VoiceControls submit={submit} disabled={false}/>);
  fireEvent.keyDown(window,{key:"F8"});
  fireEvent.pointerDown(screen.getByRole("button",{name:"Voice commands"}),{button:0});
  expect(mic.start).not.toHaveBeenCalled();
  // The first press asks; consent is kept for this device.
  fireEvent.click(screen.getByRole("button",{name:"Voice commands"}));
  fireEvent.click(screen.getByRole("button",{name:"Allow on this device"}));
  expect(store.get("relic.voice.commands")).toBe("true");
  expect(screen.getByRole("button",{name:"Hold to talk"})).toBeTruthy();
  act(()=>savePlayPreference("relic.voice.shortcut","F9"));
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
