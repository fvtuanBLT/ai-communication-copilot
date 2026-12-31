import { t } from '../../../shared/i18n.ts'
import type { AudioDevice, AudioSourceKind, CaptureState, SourceState } from '../../../shared/types.ts'

export interface CaptureRequest {
  system: boolean
  mic: boolean
  micDeviceId: string
}

/** 16 kHz mono is what the STT sidecar reads. Creating the AudioContext at
 *  that rate makes the browser resample properly instead of us hand-rolling it. */
export const STT_RATE = 16000

interface LevelSample {
  t: number
  system: number
  mic: number
}

interface Live {
  kind: AudioSourceKind
  label: string
  stream: MediaStream
  analyser: AnalyserNode
  buf: Float32Array<ArrayBuffer>
  level: number
  error: string | null
}

/**
 * System audio is already a clean digital mix, so the voice-call DSP Chromium
 * turns on by default only damages it — measured on this machine, autoGainControl
 * pulled a 0.0800 test tone down to 0.0799 and forced the track to mono. Off.
 */
const SYSTEM_AUDIO: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  // Belt and braces for the silence rule: even if something in this app ever
  // did make a sound, loopback would not capture it back and feed it round.
  restrictOwnAudio: true
} as MediaTrackConstraints

/**
 * A microphone is acoustic and genuinely benefits from the same DSP, so it is
 * left at Chromium's defaults — echo cancellation included.
 *
 * That has a consequence worth knowing before debugging this: echo cancellation
 * removes whatever THIS MACHINE is playing from the microphone signal. Testing
 * the microphone by playing a recording through the speakers therefore produces
 * silence and looks like a broken pipeline. It is not — it is the feature
 * working. Test the microphone by speaking, or with a sound this computer is
 * not rendering, such as a phone on speakerphone.
 *
 * In a real call this is what you want: the far end arrives clean on the system
 * channel, and its echo is stripped from the microphone channel instead of
 * being transcribed twice.
 */
const micAudio = (deviceId: string): MediaTrackConstraints =>
  deviceId ? { deviceId: { exact: deviceId } } : {}

/**
 * Without the system-audio permission macOS still hands over a track, already
 * `ended`, and reports no error anywhere. Unchecked, the app would say it is
 * listening while hearing nothing.
 */
export function assertLive(
  track: Pick<MediaStreamTrack, 'readyState'> | undefined
): asserts track {
  if (!track) throw new Error(t('the source returned no audio track'))
  if (track.readyState === 'ended')
    throw new Error(
      t(
        'no audio is coming through. On macOS, allow this app under System Settings → Privacy & Security → Screen & System Audio Recording, then reopen it'
      )
    )
}

export async function listMicrophones(): Promise<AudioDevice[]> {
  const all = await navigator.mediaDevices.enumerateDevices()
  return all
    .filter((d) => d.kind === 'audioinput')
    .map((d) => ({ id: d.deviceId, label: d.label || t('Unnamed device') }))
}

/** 0..1 RMS mapped onto a meter. Linear RMS looks dead for speech, which sits
 *  far below full scale; the cube root opens up the quiet end. */
export function levelToPercent(rms: number): number {
  if (!(rms > 0)) return 0
  return Math.min(100, Math.round(Math.cbrt(Math.min(rms, 1)) * 100))
}

export function shouldAutoArm(s: {
  consentAccepted: boolean
  autoArm: boolean
  captureSystem: boolean
  captureMic: boolean
}): boolean {
  // Consent is a hard gate: no consent, no capture, whatever else is set.
  return s.consentAccepted && s.autoArm && (s.captureSystem || s.captureMic)
}

export class Capture {
  private ctx: AudioContext | null = null
  private live: Live[] = []
  private timer: number | null = null
  private worklet: AudioWorkletNode | null = null
  private startedAt: number | null = null

  // Plain field: Node's strip-only TypeScript rejects parameter properties,
  // and the pure helpers in this file are covered by `npm run check`.
  private onState: (s: CaptureState) => void
  private onPcm: ((pcm: ArrayBuffer) => void) | null
  /** Per-source levels over time, so a transcript segment can be attributed
   *  back to whoever was loudest while it was spoken. */
  private levels: LevelSample[] = []

  constructor(onState: (s: CaptureState) => void, onPcm?: (pcm: ArrayBuffer) => void) {
    this.onState = onState
    this.onPcm = onPcm ?? null
  }

  /**
   * Who was talking between t0 and t1, in seconds since capture started.
   * Returns null unless one source clearly dominated — guessing at speaker
   * identity from a quiet signal is worse than admitting we do not know.
   */
  attribute(t0: number, t1: number): AudioSourceKind | null {
    const start = this.startedAt
    if (start === null) return null
    const from = start + t0 * 1000
    const to = start + t1 * 1000
    let sys = 0
    let mic = 0
    let n = 0
    for (const s of this.levels) {
      if (s.t < from || s.t > to) continue
      sys += s.system
      mic += s.mic
      n++
    }
    if (!n) return null
    sys /= n
    mic /= n
    const loud = Math.max(sys, mic)
    if (loud < 0.004) return null
    const ratio = loud / (Math.min(sys, mic) + 1e-6)
    if (ratio < 2.5) return null
    return sys > mic ? 'system' : 'mic'
  }

  get running(): boolean {
    return this.live.length > 0
  }

  async start(req: CaptureRequest): Promise<void> {
    await this.stop()
    if (!req.system && !req.mic) throw new Error(t('No audio source selected.'))

    const ctx = new AudioContext({ sampleRate: STT_RATE })
    this.ctx = ctx
    this.levels = []
    await ctx.audioWorklet.addModule(new URL('./pcm-worklet.js', import.meta.url))
    const opened: Live[] = []
    const failures: string[] = []

    if (req.system) {
      try {
        opened.push(
          this.attach(
            ctx,
            'system',
            await navigator.mediaDevices.getDisplayMedia({ video: false, audio: SYSTEM_AUDIO })
          )
        )
      } catch (e) {
        failures.push(`${t('System audio')}: ${describe(e)}`)
      }
    }

    if (req.mic) {
      try {
        opened.push(
          this.attach(
            ctx,
            'mic',
            await navigator.mediaDevices.getUserMedia({ audio: micAudio(req.micDeviceId) })
          )
        )
      } catch (e) {
        failures.push(`Microphone: ${describe(e)}`)
      }
    }

    if (!opened.length) {
      await this.stop()
      throw new Error(failures.join(' · ') || t('Could not open any audio source.'))
    }

    this.live = opened
    this.startedAt = Date.now()

    // One worklet fed by every source. Running a separate STT process per
    // source would double the CPU cost, and this machine does not have it.
    if (this.onPcm) {
      const node = new AudioWorkletNode(ctx, 'pcm', { numberOfInputs: 1, numberOfOutputs: 0 })
      node.port.onmessage = (e) => this.onPcm?.(e.data as ArrayBuffer)
      for (const s of opened) ctx.createMediaStreamSource(s.stream).connect(node)
      this.worklet = node
    }

    this.timer = window.setInterval(() => this.tick(), 100)
    this.emit(failures.length ? failures.join(' · ') : null)
  }

  private attach(ctx: AudioContext, kind: AudioSourceKind, stream: MediaStream): Live {
    const track = stream.getAudioTracks()[0]
    assertLive(track)

    const analyser = ctx.createAnalyser()
    analyser.fftSize = 1024
    // SILENT BY CONTRACT: the graph ends at the analyser. Nothing in this app
    // may ever connect to ctx.destination — a beep during an interview is
    // worse than any bug this app could have. `npm run check` greps for it.
    ctx.createMediaStreamSource(stream).connect(analyser)

    const entry: Live = {
      kind,
      label: kind === 'system' ? t('System audio') : track.label || t('Microphone'),
      stream,
      analyser,
      buf: new Float32Array(new ArrayBuffer(analyser.fftSize * 4)),
      level: 0,
      error: null
    }

    // Unplugging a mic, or the OS reclaiming the loopback, ends the track
    // silently. Without this the meter just freezes and looks like it is
    // still listening.
    track.addEventListener('ended', () => {
      entry.error = t('Device disconnected.')
      entry.level = 0
      this.emit(null)
    })

    return entry
  }

  private tick(): void {
    for (const s of this.live) {
      if (s.error) continue
      s.analyser.getFloatTimeDomainData(s.buf)
      let sum = 0
      for (const v of s.buf) sum += v * v
      const rms = Math.sqrt(sum / s.buf.length)
      // Fast attack so speech registers immediately, slow release so the bar
      // does not strobe between syllables.
      s.level = rms > s.level ? rms : s.level * 0.8 + rms * 0.2
    }

    this.levels.push({
      t: Date.now(),
      system: this.live.find((s) => s.kind === 'system')?.level ?? 0,
      mic: this.live.find((s) => s.kind === 'mic')?.level ?? 0
    })
    // ~10 minutes at 100 ms. Attribution only ever looks a few seconds back.
    if (this.levels.length > 6000) this.levels.splice(0, this.levels.length - 6000)

    this.emit(null)
  }

  async stop(): Promise<void> {
    if (this.timer !== null) window.clearInterval(this.timer)
    this.timer = null
    if (this.worklet) {
      this.worklet.port.onmessage = null
      this.worklet.disconnect()
      this.worklet = null
    }
    for (const s of this.live) s.stream.getTracks().forEach((t) => t.stop())
    this.live = []
    this.startedAt = null
    if (this.ctx) {
      await this.ctx.close().catch(() => {})
      this.ctx = null
    }
    this.emit(null)
  }

  private emit(error: string | null): void {
    const sources: SourceState[] = this.live.map((s) => ({
      kind: s.kind,
      label: s.label,
      level: s.level,
      error: s.error
    }))
    this.onState({
      running: this.live.length > 0,
      startedAt: this.startedAt,
      sources,
      error
    })
  }
}

function describe(e: unknown): string {
  if (!(e instanceof Error)) return String(e)
  if (e.name === 'NotAllowedError') return t('permission denied')
  if (e.name === 'NotFoundError') return t('device not found')
  if (e.name === 'NotReadableError') return t('device is in use by another app')
  return e.message
}
