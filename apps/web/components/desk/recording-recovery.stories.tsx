import type {Meta,StoryObj} from "@storybook/nextjs-vite";
import {expect,within,waitFor} from "storybook/test";
import {clearLocalAudioChunks,interruptedSegments,loadLocalAudioChunks,saveLocalAudioChunk} from "@/lib/stage/audio-recorder";
import {expireAudio,manifest,saveClip,upload} from "@/lib/stage/segments";
import {microphone,pcm,wav} from "@/lib/stage/microphone";
import {LocalRecordings} from "./local-recordings";
import "../../app/globals.css";

const meta={title:"Stage/Recording recovery",component:LocalRecordings,args:{sessionId:"synthetic-"+crypto.randomUUID()}} satisfies Meta<typeof LocalRecordings>;
export default meta;
export const CommandIsolation:StoryObj<typeof meta>={
  play:async()=>{
    // Keep the oscillator away from the speakers and the physical microphone.
    const source=new AudioContext();
    const output=source.createMediaStreamDestination();
    const tone=source.createOscillator();
    tone.connect(output);
    tone.start();
    const devices=navigator.mediaDevices;
    const original=Object.getOwnPropertyDescriptor(devices,"getUserMedia");
    const events:boolean[]=[];
    const observe=(event:Event)=>events.push((event as CustomEvent<boolean>).detail);
    const cleanup:Array<()=>void|Promise<void>>=[];
    const clips:Blob[]=[],commands:Blob[]=[],offsets:number[]=[];
    const hasSound=async(blob:Blob)=>new Int16Array(await blob.slice(44).arrayBuffer()).some(n=>Math.abs(n)>100);
    try{
      Object.defineProperty(devices,"getUserMedia",{configurable:true,value:async()=>output.stream});
      window.addEventListener("relic:command",observe);
      await source.resume();
      const session=await microphone("session",()=>{throw Error("Lost session")});
      cleanup.push(session.release);
      cleanup.push(await pcm(session.stream,0.25,(clip,offset)=>{clips.push(clip);offsets.push(offset)}));
      const until=async(n:number)=>waitFor(()=>expect(clips.length).toBeGreaterThanOrEqual(n),{timeout:3000});
      await until(2);
      await expect(await hasSound(clips.at(-1)!)).toBe(true);
      const command=await microphone("command",()=>{throw Error("Lost command")});
      cleanup.push(command.release);
      cleanup.push(await pcm(command.stream,0.25,clip=>commands.push(clip)));
      await until(clips.length+3);
      await expect(await hasSound(clips.at(-1)!)).toBe(false);
      await expect(await hasSound(commands.at(-1)!)).toBe(true);
      await cleanup.pop()!();
      command.release();
      await until(clips.length+2);
      await expect(await hasSound(clips.at(-1)!)).toBe(true);
      await expect(events).toEqual([true,false]);
      await expect(offsets).toEqual(clips.map((_,i)=>i*250));
      await expect(clips.every(clip=>clip.size===8044)).toBe(true);
    }finally{
      if(original)Object.defineProperty(devices,"getUserMedia",original);
      else Reflect.deleteProperty(devices,"getUserMedia");
      window.removeEventListener("relic:command",observe);
      for(const release of cleanup.reverse())await release();
      tone.stop();
      await source.close();
    }
    await expect(output.stream.getTracks().every(track=>track.readyState==="ended")).toBe(true);
  }
};
export const BudgetStop:StoryObj<typeof meta>={
  async beforeEach({args}){
    const key=args.sessionId+"/pending";
    await manifest(key,()=>{},true);
    await saveClip(key,wav(new Int16Array(16000)),0);
    return ()=>clearLocalAudioChunks(key);
  },
  play:async({canvasElement,args})=>{
    const ui=within(canvasElement);
    await ui.findByText("Local recordings (1)");
    await ui.getByText("Local recordings (1)").click();
    await expect(await ui.findByText(/1 clips? still to send/)).toBeVisible();
    const key=args.sessionId+"/pending",signal=new AbortController().signal;
    const urls:string[]=[];
    const send:typeof fetch=async url=>{
      urls.push(String(url));
      return urls.length===1?Response.json({message:"Spending limit reached"},{status:409}):Response.json({days:30});
    };
    await expect(upload(key,signal,()=>{},send)).rejects.toThrow("Spending limit reached");
    await saveClip(key,wav(new Int16Array(16000)),1000);
    await manifest(key,row=>{row.sealed=true;row.cloud=false});
    await upload(key,signal,()=>{},send);
    await expect(urls).toHaveLength(1);
    await expect((await manifest(key))?.clips.map(c=>c.done)).toEqual([false,false]);
    await manifest(key,row=>{row.cloud=true});
    await upload(key,signal,()=>{},send);
    await expect(urls).toHaveLength(3);
    await expect(urls[0]).toEqual(urls[1]);
    await expect(urls[2]).toContain("offset=1000");
    await expect((await manifest(key))?.expires).toBeGreaterThan(Date.now());
    await expect(await ui.findByText(/Transcribed through 2s/)).toBeVisible();
  }
};
export const InterruptedCharge:StoryObj<typeof meta>={
  async beforeEach({args}){
    const key=args.sessionId+"/interrupted";
    await manifest(key,()=>{},true);
    await saveClip(key,wav(new Int16Array(16000)),0);
    await manifest(key,row=>{row.sealed=true});
    return ()=>clearLocalAudioChunks(key);
  },
  play:async({canvasElement,args})=>{
    const key=args.sessionId+"/interrupted";
    const ui=within(canvasElement);
    (await ui.findByText("Local recordings (1)")).click();
    await expect(await ui.findByText(/1 clips? still to send/)).toBeVisible();
    const signal=new AbortController().signal;
    const original=(await manifest(key))!.clips[0]!.id;
    const attempts:string[]=[];
    const send:typeof fetch=async url=>{
      const id=new URL(String(url),location.href).searchParams.get("id")!;
      attempts.push(id);
      return id===original?Response.json({confirmRetry:true,message:"Check usage"},{status:409}):Response.json({days:30});
    };
    await expect(upload(key,signal,()=>{},send)).rejects.toThrow("Check usage");
    await expect(upload(key,signal,()=>{},send,()=>false)).rejects.toThrow("Check usage");
    await expect(attempts).toEqual([original,original]);
    await expect((await manifest(key))?.expires).toBeUndefined();
    await upload(key,signal,()=>{},send,offset=>offset===0);
    await expect(attempts).toHaveLength(4);
    await expect(attempts[2]).toBe(original);
    await expect(attempts[3]).not.toBe(original);
    await expect(await ui.findByText(/Transcribed through 1s · All sent/)).toBeVisible();
  }
};
export const Retention:StoryObj<typeof meta>={
  play:async({args})=>{
    const keys=["complete","preserved","partial"].map(s=>args.sessionId+"/"+s);
    try{
      for(const key of keys){
        const blob=wav(new Int16Array(16000));
        await saveLocalAudioChunk(key,0,blob);
        await manifest(key,()=>{},true);
        await saveClip(key,blob,0);
        await manifest(key,row=>{
          row.clips[0]!.done=key!==keys[2];
          row.sealed=true;
          row.preserve=key===keys[1];
          row.expires=Date.now()-1000;
        });
      }
      await expireAudio(new Set(keys));
      await expect((await interruptedSegments(args.sessionId)).sort()).toEqual(keys.slice(1).sort());
      for(const key of keys)await expect(await loadLocalAudioChunks(key)).toHaveLength(key===keys[0]?0:1);
    }finally{await Promise.all(keys.map(clearLocalAudioChunks));}
  }
};
