// Runs on the audio thread. Downmixes to mono and converts to the 16-bit PCM
// the STT sidecar reads. No resampling here — the AudioContext is created at
// 16 kHz so the browser's own resampler does that job properly.
//
// Blocks arrive every 128 samples (8 ms). Posting each one would be 125
// messages a second per source; batching to 100 ms cuts that to 10.

const BATCH = 1600 // 100 ms at 16 kHz

class PcmWorklet extends AudioWorkletProcessor {
  constructor() {
    super()
    this.acc = new Int16Array(BATCH)
    this.n = 0
  }

  process(inputs) {
    const chans = inputs[0]
    if (!chans || !chans.length || !chans[0]) return true

    const len = chans[0].length
    for (let i = 0; i < len; i++) {
      let s = 0
      for (let c = 0; c < chans.length; c++) s += chans[c][i]
      s /= chans.length
      this.acc[this.n++] = Math.max(-32768, Math.min(32767, Math.round(s * 32767)))

      if (this.n === BATCH) {
        const out = this.acc
        this.port.postMessage(out.buffer, [out.buffer])
        this.acc = new Int16Array(BATCH)
        this.n = 0
      }
    }
    return true
  }
}

registerProcessor('pcm', PcmWorklet)
