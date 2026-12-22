type Consumer = "command" | "session";
type Lease = { stream: MediaStream; release(): void };
let pending: Promise<MediaStream> | undefined;
const active = new Map<Consumer,Lease>();
const waiting = new Set<Consumer>();
function muteSession(muted:boolean) {
  for(const track of active.get("session")?.stream.getTracks() ?? []) track.enabled=!muted;
  window.dispatchEvent(new CustomEvent("relic:command",{detail:muted}));
}
export function commandActive(){return active.has("command")}
export async function microphone(kind: Consumer, interrupted:()=>void): Promise<Lease> {
  if(active.has(kind)||waiting.has(kind)) throw new Error("Microphone already in use.");
  waiting.add(kind);
  let source: MediaStream;
  try { source=await (pending??=navigator.mediaDevices.getUserMedia({audio:true})); }
  catch(error){pending=undefined;throw error}
  finally{waiting.delete(kind)}
  const stream=source.clone();
  function release(){
    if(active.get(kind)?.stream!==stream)return;
    active.delete(kind);
    for(const track of stream.getTracks())track.stop();
    if(kind==="command")muteSession(false);
    if(!active.size&&!waiting.size){
      pending=undefined;
      for(const track of source.getTracks())track.stop();
    }
  }
  const lease={stream,release};
  active.set(kind,lease);
  for(const track of stream.getTracks())track.addEventListener("ended",()=>{release();interrupted()},{once:true});
  if(commandActive()) muteSession(true);
  return lease;
}

export function wav(samples:Int16Array){
  const header=new DataView(new ArrayBuffer(44));
  const label=(at:number,value:string)=>[...value].forEach((c,i)=>header.setUint8(at+i,c.charCodeAt(0)));
  label(0,"RIFF");header.setUint32(4,36+samples.byteLength,true);label(8,"WAVEfmt ");
  header.setUint32(16,16,true);header.setUint16(20,1,true);header.setUint16(22,1,true);
  header.setUint32(24,16000,true);header.setUint32(28,32000,true);
  header.setUint16(32,2,true);header.setUint16(34,16,true);
  label(36,"data");header.setUint32(40,samples.byteLength,true);
  return new Blob([header.buffer,samples.slice().buffer],{type:"audio/wav"});
}

export async function pcm(stream:MediaStream, seconds:number, emit:(blob:Blob,offset:number)=>void){
  const context=new AudioContext({sampleRate:16000});
  try{
    // A suspended context can wait indefinitely for a new user gesture.
    // Release it so Stage can still start its independent local recorder.
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      await Promise.race([
        Promise.all([context.resume(),context.audioWorklet.addModule("/relic-pcm.js")]),
        new Promise<never>((_,reject)=>{
          timer=setTimeout(()=>reject(new Error("Audio capture could not start.")),5000);
        })
      ]);
    }finally{clearTimeout(timer)}
    const node=new AudioWorkletNode(context,"relic-pcm");
    const input=context.createMediaStreamSource(stream);
    let count=0,offset=0;
    const buffer=new Int16Array(seconds*16000);
    function flush(){
      if(count)emit(wav(buffer.subarray(0,count)),offset/16);
      offset+=count;count=0;
    }
    let end!:()=>void;
    const done=new Promise<void>(resolve=>{end=resolve});
    node.port.onmessage=({data}:{data:Int16Array|null})=>{
      if(!data){flush();end();return}
      buffer.set(data,count);count+=data.length;
      if(count===buffer.length)flush();
    };
    input.connect(node).connect(context.destination);
    return async()=>{
      input.disconnect();node.port.postMessage("finish");
      try{await Promise.race([done,new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error("Audio capture interrupted.")),2000))])}
      finally{node.port.close();node.disconnect();await context.close()}
    };
  }catch(error){await context.close();throw error}
}
