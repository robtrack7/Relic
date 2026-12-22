// Each message is a quarter second of mono input at the AudioContext rate.
class RelicPCM extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Int16Array(4000)
    this.used = 0
    this.port.onmessage = () => {
      this.port.postMessage(this.buffer.slice(0,this.used))
      this.port.postMessage(null)
      this.closed = true
    }
  }
  process(inputs) {
    if (this.closed) return false
    const channel = inputs[0]?.[0]
    if (channel) for (const value of channel) {
      this.buffer[this.used++] = Math.max(-32768,Math.min(32767,value*32768))
      if(this.used === this.buffer.length) {
        this.port.postMessage(this.buffer)
        this.used = 0
      }
    }
    return true
  }
}
registerProcessor("relic-pcm",RelicPCM)
