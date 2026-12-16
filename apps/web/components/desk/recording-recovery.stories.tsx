import type {Meta,StoryObj} from "@storybook/nextjs-vite";
import {expect,within} from "storybook/test";
import {clearLocalAudioChunks,interruptedSegments,loadLocalAudioChunks,saveLocalAudioChunk} from "@/lib/stage/audio-recorder";
import {expireAudio,manifest,saveClip,upload} from "@/lib/stage/segments";
import {wav} from "@/lib/stage/microphone";
import {LocalRecordings} from "./local-recordings";
import "../../app/globals.css";

const meta={title:"Stage/Recording recovery",component:LocalRecordings,args:{sessionId:"synthetic-"+crypto.randomUUID()}} satisfies Meta<typeof LocalRecordings>;
export default meta;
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
    await expect(await ui.findByText(/1 pending/)).toBeVisible();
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
    await expect(await ui.findByText(/1 pending/)).toBeVisible();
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
    await expect(await ui.findByText(/Transcribed through 1s · 0 pending/)).toBeVisible();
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
