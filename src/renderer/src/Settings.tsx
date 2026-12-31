import { version } from '../../../package.json'
import { useEffect, useState } from 'react'
import { PUSH, STT_MODELS } from '../../shared/types.ts'
import type { KeyStatus, Settings } from '../../shared/types.ts'
import { t } from '../../shared/i18n.ts'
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
      setNote(t('Speech recognition installed.'))
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    } finally {
      setInstalling(false)
    }
  }

  async function wrap(fn: () => Promise<void>): Promise<void> {
    setBusy(true)
    setNote(null)
    try {
      await fn()
    } catch (e) {
      setNote(t('Failed: {error}', { error: e instanceof Error ? e.message : String(e) }))
    } finally {
      setBusy(false)
    }
  }

  const save = () =>
    wrap(async () => {
      setStatus(await must(api.keySet(key)))
      setKey('')
      setNote(t('Key saved and encrypted.'))
    })

  const test = () =>
    wrap(async () => {
      const list = await must(api.modelsList())
      setModels(list)
      setNote(t('Connected. {n} models available.', { n: list.length }))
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
    wrap(async () => {
      setStatus(await must(api.keyClear()))
      setModels([])
      setNote(t('Key deleted from this computer.'))
    })

  const pick = (model: string) =>
    must(api.settingsSet({ model })).then(onChange)

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="pane-head">
          <h2>
            {t('Settings')} <span className="small">{version}</span>
          </h2>
          <button onClick={onClose}>{t('Close')}</button>
        </div>

        <h3>{t('App language')}</h3>
        <select
          value={settings.uiLanguage}
          onChange={(e) =>
            void must(
              api.settingsSet({ uiLanguage: e.target.value as Settings['uiLanguage'] })
            ).then(onChange)
          }
        >
          <option value="en">English</option>
          <option value="vi">Tiếng Việt</option>
        </select>

        <h3>Gemini API key</h3>
        <p className="muted small">
          {t(
            'The key is encrypted by the operating system. It is never written to the database, the logs or the interface bundle. Get one at aistudio.google.com.'
          )}
        </p>
        <p className="muted small">
          {t(
            'On the free tier, Google may use what you send to improve its products. The question, the recent transcript and the matching excerpts leave this computer. Your original files and the audio do not.'
          )}
        </p>

        <div className="row">
          <input
            type="password"
            placeholder={status?.present ? t('•••••••• (key saved)') : t('Paste API key')}
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button onClick={() => void save()} disabled={!key.trim() || busy}>
            {t('Save')}
          </button>
        </div>
        <div className="row">
          <button onClick={() => void test()} disabled={busy}>
            {t('Test connection')}
          </button>
          <button onClick={() => void clear()} disabled={busy || !status?.present}>
            {t('Delete key')}
          </button>
        </div>
        {status && !status.encrypted && (
          <div className="banner err">
            {t('The operating system cannot encrypt right now, so the key will not be saved.')}
          </div>
        )}

        <h3>{t('Model')}</h3>
        {models.length > 0 ? (
          <select value={settings.model} onChange={(e) => void pick(e.target.value)}>
            <option value="">{t('— choose a model —')}</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : (
          <div className="row">
            <input
              placeholder={t('Enter a model ID')}
              defaultValue={settings.model}
              onBlur={(e) => void pick(e.target.value.trim())}
            />
          </div>
        )}
        <p className="muted small">
          {t(
            'Test the connection to list the models your account can use.'
          )}
        </p>

        <h3>{t('Fallback model')}</h3>
        {models.length > 0 ? (
          <select
            value={settings.fallbackModel}
            onChange={(e) => void must(api.settingsSet({ fallbackModel: e.target.value })).then(onChange)}
          >
            <option value="">{t('— none —')}</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : (
          <input
            placeholder={t('Enter a fallback model ID (leave empty for none)')}
            defaultValue={settings.fallbackModel}
            onBlur={(e) =>
              void must(api.settingsSet({ fallbackModel: e.target.value.trim() })).then(onChange)
            }
          />
        )}
        <p className="muted small">
          {t(
            'Used when the main model is overloaded, unreachable, stalled or out of free quota. The answer always says which model wrote it. A wrong key never triggers it, and the app never moves to a paid plan by itself.'
          )}
        </p>

        <h3>{t('Speech recognition')}</h3>
        {sttReady === false && (
          <>
            <p className="muted small">
              {t(
            'Runs entirely on this computer. Needs Python 3.10 or newer. The first install downloads about 300 MB.'
          )}
        </p>
            <button onClick={() => void install()} disabled={installing}>
              {installing ? t('Installing…') : t('Install speech recognition')}
            </button>
          </>
        )}
        {sttReady === true && <p className="muted small">{t('Installed and ready.')}</p>}
        {log.length > 0 && <div className="install">{log.join('\n')}</div>}

        <div className="row">
          <label className="small">{t('Model')}</label>
          <select
            value={settings.sttModel}
            onChange={(e) => void must(api.settingsSet({ sttModel: e.target.value })).then(onChange)}
          >
            {STT_MODELS.map((m) => (
              <option key={m} value={m}>
                {m}
                {m === 'base' ? ` — ${t('fast, recommended')}` : ''}
                {m === 'small' ? ` — ${t('more accurate, needs a faster computer')}` : ''}
                {m === 'tiny' ? ` — ${t('fastest, least accurate')}` : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="row">
          <label className="small">{t('Spoken language')}</label>
          <select
            value={settings.sttLanguage}
            onChange={(e) =>
              void must(api.settingsSet({ sttLanguage: e.target.value })).then(onChange)
            }
          >
            <option value="vi">Tiếng Việt</option>
            <option value="en">English</option>
            <option value="">{t('Detect automatically (slower)')}</option>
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
          {t('Answer automatically when a question is detected')}
        </label>

        <h3>{t('Answer language')}</h3>
        <select
          value={settings.answerLanguage}
          onChange={(e) =>
            void must(
              api.settingsSet({ answerLanguage: e.target.value as Settings['answerLanguage'] })
            ).then(onChange)
          }
        >
          <option value="auto">{t('Same as the question')}</option>
          <option value="vi">Tiếng Việt</option>
          <option value="en">English</option>
        </select>

        {note && <div className="banner">{note}</div>}
      </div>
    </div>
  )
}
