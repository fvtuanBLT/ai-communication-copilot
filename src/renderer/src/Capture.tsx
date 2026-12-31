import { useCallback, useEffect, useRef, useState } from 'react'
import { IDLE_CAPTURE, PUSH } from '../../shared/types.ts'
import type { AudioDevice, CaptureState, Settings } from '../../shared/types.ts'
import { t } from '../../shared/i18n.ts'
import { KEYS, api, must } from './api.ts'
import { Capture as Engine, levelToPercent, listMicrophones, shouldAutoArm } from './audio/capture.ts'
import { startStt, stopStt } from './useRealtime.ts'

interface Props {
  settings: Settings
  onChange: (s: Settings) => void
  /** Lifted so the header can show the recording indicator wherever you scroll. */
  onCaptureState: (s: CaptureState) => void
  /** Handed up so the transcript can attribute segments to a speaker. */
  onEngine: (e: Engine) => void
}

export default function CapturePanel({
  settings,
  onChange,
  onCaptureState,
  onEngine
}: Props): React.JSX.Element {
  const [state, setState] = useState<CaptureState>(IDLE_CAPTURE)
  const [mics, setMics] = useState<AudioDevice[]>([])
  const [error, setError] = useState<string | null>(null)
  const engine = useRef<Engine | null>(null)
  const armed = useRef(false)

  if (!engine.current)
    engine.current = new Engine(
      (s) => {
        setState(s)
        onCaptureState(s)
      },
      // Straight through to the sidecar. Never buffered here: audio that
      // cannot be transcribed now is worthless later.
      (pcm) => api.sttFeed(pcm)
    )

  // Handed up in an effect, not during render. Calling a parent's setState
  // while rendering makes React re-render this component mid-commit, which
  // showed up as the capture starting twice and the first STT process's exit
  // tearing down the second one.
  useEffect(() => {
    if (engine.current) onEngine(engine.current)
  }, [onEngine])

  const stop = useCallback(() => {
    void engine.current?.stop()
    void stopStt().catch(() => {})
  }, [])

  const start = useCallback(async () => {
    setError(null)
    try {
      await engine.current!.start({
        system: settings.captureSystem,
        mic: settings.captureMic,
        micDeviceId: settings.micDeviceId
      })
      // Capture first: a sidecar with nothing to listen to just burns memory.
      await startStt()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [settings.captureSystem, settings.captureMic, settings.micDeviceId])

  useEffect(() => {
    void listMicrophones().then(setMics)
    const onDevices = () => void listMicrophones().then(setMics)
    navigator.mediaDevices.addEventListener('devicechange', onDevices)
    return () => navigator.mediaDevices.removeEventListener('devicechange', onDevices)
  }, [])

  // The global hotkey lives in the main process so it fires while a meeting
  // window has focus; this is where it lands.
  useEffect(() => {
    const off = api.on(PUSH.stopCapture, stop)
    return off
  }, [stop])

  // Auto-arm, once per launch. Consent gates it.
  useEffect(() => {
    if (armed.current || !shouldAutoArm(settings)) return
    armed.current = true
    void start()
  }, [settings, start])

  useEffect(() => () => void engine.current?.stop(), [])

  const set = (patch: Partial<Settings>) => void must(api.settingsSet(patch)).then(onChange)

  return (
    <div className="capture">
      <div className="row">
        <span className={`dot ${state.running ? 'live' : ''}`} />
        <strong>{state.running ? t('Listening') : t('Stopped')}</strong>
        {state.running ? (
          <button onClick={stop}>{t('Stop')}</button>
        ) : (
          <button className="primary" onClick={() => void start()}>
            {t('Start')}
          </button>
        )}
        <span className="muted small">{t('{key} stops instantly', { key: KEYS.stop })}</span>
      </div>

      <div className="row wrap">
        <label>
          <input
            type="checkbox"
            checked={settings.captureSystem}
            onChange={(e) => set({ captureSystem: e.target.checked })}
          />{' '}
          {t('System audio')}
        </label>
        <label>
          <input
            type="checkbox"
            checked={settings.captureMic}
            onChange={(e) => set({ captureMic: e.target.checked })}
          />{' '}
          {t('Microphone')}
        </label>
        <label>
          <input
            type="checkbox"
            checked={settings.autoArm}
            onChange={(e) => set({ autoArm: e.target.checked })}
          />{' '}
          {t('Listen when the app opens')}
        </label>
      </div>

      {settings.captureMic && (
        <select
          value={settings.micDeviceId}
          onChange={(e) => set({ micDeviceId: e.target.value })}
        >
          <option value="">{t('Default device')}</option>
          {mics.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      )}

      {state.sources.map((s) => (
        <div key={s.kind} className="meter-row">
          <span className="small">{s.label}</span>
          {s.error ? (
            <span className="err small">{s.error}</span>
          ) : (
            <div className="meter">
              <div className="fill" style={{ width: `${levelToPercent(s.level)}%` }} />
            </div>
          )}
        </div>
      ))}

      {(error || state.error) && <div className="banner err small">{error ?? state.error}</div>}

      {state.running && (
        <p className="muted small">
          {t(
            'Audio is transcribed on this computer and never saved. When a question is detected, its text, the recent transcript and matching document excerpts are sent to Gemini.'
          )}
        </p>
      )}
    </div>
  )
}

export function ConsentGate({ onAccept }: { onAccept: () => void }): React.JSX.Element {
  return (
    <div className="overlay">
      <div className="modal">
        <h2>{t('Before you turn on listening')}</h2>
        <p>
          {t(
            'The app listens to the sound playing on this computer, to the microphone you choose, or both, so it can suggest answers.'
          )}
        </p>
        <ul className="small">
          <li>{t('Audio is transcribed on this computer. No recording is saved.')}</li>
          <li>
            {t(
              'Text goes to Gemini to write an answer: the question, the recent transcript and matching excerpts from your documents.'
            )}
          </li>
          <li>{t('The app never makes a sound: no alerts, no chimes, no speech.')}</li>
          <li>
            {t(
              'A red dot and a timer are always visible while listening. {key} stops it instantly, even from another window.',
              { key: KEYS.stop }
            )}
          </li>
          <li>
            {t(
              'Recording other people may need their consent, depending on where you live and work. That decision is yours.'
            )}
          </li>
        </ul>
        <div className="row">
          <button className="primary" onClick={onAccept}>
            {t('I understand, turn on listening')}
          </button>
        </div>
      </div>
    </div>
  )
}
