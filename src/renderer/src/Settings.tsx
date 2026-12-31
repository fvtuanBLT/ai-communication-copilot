import { useEffect, useState } from 'react'
import { PUSH, STT_MODELS } from '../../shared/types.ts'
import type { KeyStatus, Settings } from '../../shared/types.ts'
import { api, must } from './api.ts'

interface Props {
  settings: Settings
  onChange: (s: Settings) => void
  onClose: () => void
}

export default function SettingsModal({ settings, onChange, onClose }: Props): React.JSX.Element {
  const [key, setKey] = useState('')
  const [status, setStatus] = useState<KeyStatus | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sttReady, setSttReady] = useState<boolean | null>(null)
  const [installing, setInstalling] = useState(false)
  const [log, setLog] = useState<string[]>([])

  useEffect(() => {
    void must(api.keyStatus()).then(setStatus).catch(() => {})
    void must(api.sttInstalled()).then(setSttReady).catch(() => setSttReady(false))
    // Install output is streamed, not buffered: a multi-minute download with a
    // frozen dialog looks identical to a hang.
    return api.on(PUSH.sttInstall, ((line: string) =>
      setLog((l) => [...l.slice(-40), line])) as never)
  }, [])

  async function install(): Promise<void> {
    setInstalling(true)
    setLog([])
    try {
      await must(api.sttInstall())
      setSttReady(await must(api.sttInstalled()))
      setNote('Cài xong nhận dạng giọng nói.')
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    } finally {
      setInstalling(false)
    }
  }

  async function wrap(label: string, fn: () => Promise<void>): Promise<void> {
    setBusy(true)
    setNote(null)
    try {
      await fn()
    } catch (e) {
      setNote(`${label} thất bại: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const save = () =>
    wrap('Lưu key', async () => {
      setStatus(await must(api.keySet(key)))
      setKey('')
      setNote('Đã lưu key (mã hóa bằng DPAPI của Windows).')
    })

  const test = () =>
    wrap('Test connection', async () => {
      const list = await must(api.modelsList())
      setModels(list)
      setNote(`Kết nối OK — ${list.length} model khả dụng.`)
      // The list arrives newest-first. Prefer a plain Flash: the -lite,
      // -image, -tts and -thinking variants are a different tradeoff and
      // should be a deliberate choice, not a default.
      if (!settings.model && list.length)
        await pick(
          list.find((m) => /flash/i.test(m) && !/lite|image|tts|audio|embedding|thinking/i.test(m)) ??
            list.find((m) => /flash/i.test(m)) ??
            list[0]!
        )
      // Flash-Lite runs on separate capacity: measured 2026-11-17, it answered
      // in ~2s while every Flash model was returning 503. Suggested, not forced.
      if (!settings.fallbackModel) {
        const lite = list.find((m) => /flash-lite/i.test(m) && !/image|tts|audio|preview/i.test(m))
        if (lite) await must(api.settingsSet({ fallbackModel: lite })).then(onChange)
      }
    })

  const clear = () =>
    wrap('Xóa key', async () => {
      setStatus(await must(api.keyClear()))
      setModels([])
      setNote('Đã xóa key khỏi máy.')
    })

  const pick = (model: string) =>
    must(api.settingsSet({ model })).then(onChange)

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="pane-head">
          <h2>Settings</h2>
          <button onClick={onClose}>Đóng</button>
        </div>

        <h3>Gemini API key</h3>
        <p className="muted small">
          Key được mã hóa bằng kho xác thực của Windows, không ghi vào database, không ghi
          vào log, không đi vào bundle giao diện. Lấy key tại aistudio.google.com.
        </p>
        <p className="muted small">
          Lưu ý: với tier miễn phí, nội dung bạn gửi có thể được Google dùng để cải thiện
          sản phẩm của họ. Chỉ snippet được truy xuất và câu hỏi mới rời khỏi máy — tài
          liệu gốc thì không.
        </p>

        <div className="row">
          <input
            type="password"
            placeholder={status?.present ? '•••••••• (đã có key)' : 'Dán API key'}
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button onClick={() => void save()} disabled={!key.trim() || busy}>
            Lưu
          </button>
        </div>
        <div className="row">
          <button onClick={() => void test()} disabled={busy}>
            Test connection
          </button>
          <button onClick={() => void clear()} disabled={busy || !status?.present}>
            Xóa key
          </button>
        </div>
        {status && !status.encrypted && (
          <div className="banner err">
            Hệ điều hành chưa cho phép mã hóa — key sẽ không được lưu.
          </div>
        )}

        <h3>Model</h3>
        {models.length > 0 ? (
          <select value={settings.model} onChange={(e) => void pick(e.target.value)}>
            <option value="">— chọn model —</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : (
          <div className="row">
            <input
              placeholder="Nhập model ID thủ công"
              defaultValue={settings.model}
              onBlur={(e) => void pick(e.target.value.trim())}
            />
          </div>
        )}
        <p className="muted small">
          Bấm Test connection để lấy danh sách model tài khoản bạn dùng được. Không model
          ID nào được hard-code trong mã nguồn.
        </p>

        <h3>Model dự phòng</h3>
        {models.length > 0 ? (
          <select
            value={settings.fallbackModel}
            onChange={(e) => void must(api.settingsSet({ fallbackModel: e.target.value })).then(onChange)}
          >
            <option value="">— không dùng —</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : (
          <input
            placeholder="Nhập model ID dự phòng (để trống nếu không dùng)"
            defaultValue={settings.fallbackModel}
            onBlur={(e) =>
              void must(api.settingsSet({ fallbackModel: e.target.value.trim() })).then(onChange)
            }
          />
        )}
        <p className="muted small">
          Khi model chính quá tải, mất mạng hoặc không trả lời trong 30 giây, app thử lại một lần
          bằng model này và ghi rõ model nào đã trả lời. Hết hạn mức hoặc sai key thì không chuyển.
          Không bao giờ tự chuyển sang gói trả phí.
        </p>

        <h3>Nhận dạng giọng nói</h3>
        {sttReady === false && (
          <>
            <p className="muted small">
              Chạy hoàn toàn trên máy bạn. Âm thanh không gửi đi đâu cả. Cần Python 3.10+
              đã cài sẵn. Lần cài đầu tải khoảng 300 MB thư viện.
            </p>
            <button onClick={() => void install()} disabled={installing}>
              {installing ? 'Đang cài…' : 'Cài đặt nhận dạng giọng nói'}
            </button>
          </>
        )}
        {sttReady === true && <p className="muted small">Đã cài. Sẵn sàng dùng.</p>}
        {log.length > 0 && <div className="install">{log.join('\n')}</div>}

        <div className="row">
          <label className="small">Model</label>
          <select
            value={settings.sttModel}
            onChange={(e) => void must(api.settingsSet({ sttModel: e.target.value })).then(onChange)}
          >
            {STT_MODELS.map((m) => (
              <option key={m} value={m}>
                {m}
                {m === 'base' ? ' — nhanh, nên dùng trên máy này' : ''}
                {m === 'small' ? ' — chính xác hơn nhưng không kịp realtime' : ''}
                {m === 'tiny' ? ' — nhanh nhất, kém chính xác' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="row">
          <label className="small">Tiếng nói</label>
          <select
            value={settings.sttLanguage}
            onChange={(e) =>
              void must(api.settingsSet({ sttLanguage: e.target.value })).then(onChange)
            }
          >
            <option value="vi">Tiếng Việt</option>
            <option value="en">English</option>
            <option value="">Tự nhận (chậm hơn)</option>
          </select>
        </div>
        <label className="small">
          <input
            type="checkbox"
            checked={settings.autoAnswer}
            onChange={(e) =>
              void must(api.settingsSet({ autoAnswer: e.target.checked })).then(onChange)
            }
          />{' '}
          Tự trả lời khi phát hiện câu hỏi
        </label>

        <h3>Ngôn ngữ trả lời</h3>
        <select
          value={settings.answerLanguage}
          onChange={(e) =>
            void must(
              api.settingsSet({ answerLanguage: e.target.value as Settings['answerLanguage'] })
            ).then(onChange)
          }
        >
          <option value="auto">Theo ngôn ngữ câu hỏi</option>
          <option value="vi">Tiếng Việt</option>
          <option value="en">English</option>
        </select>

        {note && <div className="banner">{note}</div>}
      </div>
    </div>
  )
}
