import { useCallback, useEffect, useRef, useState } from 'react'
import { IDLE_CAPTURE, PUSH } from '../../shared/types.ts'
import type { AudioDevice, CaptureState, Settings } from '../../shared/types.ts'
import { api, must } from './api.ts'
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
        <strong>{state.running ? 'Đang nghe' : 'Đã dừng'}</strong>
        {state.running ? (
          <button onClick={stop}>Dừng</button>
        ) : (
          <button className="primary" onClick={() => void start()}>
            Bắt đầu
          </button>
        )}
        <span className="muted small">Ctrl+Shift+K để dừng ngay</span>
      </div>

      <div className="row wrap">
        <label>
          <input
            type="checkbox"
            checked={settings.captureSystem}
            onChange={(e) => set({ captureSystem: e.target.checked })}
          />{' '}
          Âm thanh hệ thống
        </label>
        <label>
          <input
            type="checkbox"
            checked={settings.captureMic}
            onChange={(e) => set({ captureMic: e.target.checked })}
          />{' '}
          Microphone
        </label>
        <label>
          <input
            type="checkbox"
            checked={settings.autoArm}
            onChange={(e) => set({ autoArm: e.target.checked })}
          />{' '}
          Tự nghe khi mở app
        </label>
      </div>

      {settings.captureMic && (
        <select
          value={settings.micDeviceId}
          onChange={(e) => set({ micDeviceId: e.target.value })}
        >
          <option value="">Thiết bị mặc định</option>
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
          Đang thu để chuẩn bị cho nhận dạng giọng nói. Chưa có đoạn âm thanh nào được lưu
          xuống đĩa và chưa có gì được gửi đi đâu.
        </p>
      )}
    </div>
  )
}

export function ConsentGate({ onAccept }: { onAccept: () => void }): React.JSX.Element {
  return (
    <div className="overlay">
      <div className="modal">
        <h2>Trước khi bật thu âm</h2>
        <p>
          Ứng dụng sẽ nghe âm thanh phát ra từ máy này và/hoặc microphone bạn chọn, để
          chuẩn bị gợi ý câu trả lời. <b>Chỉ cần bạn đồng ý</b> — ứng dụng không hỏi
          và không chờ ai khác.
        </p>
        <ul className="small">
          <li>Âm thanh được xử lý ngay trên máy. Chưa có đoạn ghi nào được lưu xuống đĩa.</li>
          <li>
            Ứng dụng <b>không bao giờ phát ra tiếng</b> — không thông báo, không chuông,
            không đọc thành tiếng. Phía bên kia không nghe thấy gì từ nó.
          </li>
          <li>Trạng thái thu âm luôn hiện trên thanh tiêu đề, kèm thời gian đã thu.</li>
          <li>
            Luôn có chấm đỏ khi đang nghe, và <b>Ctrl+Shift+K</b> dừng ngay lập tức kể cả khi
            bạn đang ở cửa sổ khác.
          </li>
          <li>
            Ghi âm người khác có thể cần sự đồng ý của họ, tùy nơi bạn ở và quy định nơi bạn
            làm việc. Đó là quyết định của bạn, không phải của ứng dụng.
          </li>
        </ul>
        <div className="row">
          <button className="primary" onClick={onAccept}>
            Tôi hiểu, bật thu âm
          </button>
        </div>
      </div>
    </div>
  )
}
