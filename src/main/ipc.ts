import { BrowserWindow, app, dialog, ipcMain } from 'electron'
import { setLang, t } from '../shared/i18n.ts'
import type { Lang } from '../shared/i18n.ts'
import { installUpdate, updateReady } from './updater.ts'
import { Stt, installStt, sttInstalled } from './stt.ts'
import { PUSH } from '../shared/types.ts'
import type { Db } from './db.ts'
import {
  countCall,
  deleteDocument,
  documentChunks,
  getSetting,
  listDocuments,
  localDay,
  setSetting,
  updateDocument,
  usageOn
} from './db.ts'
import { extname } from 'node:path'
import { setCompact } from './compact.ts'
import { ingestFile, ingestText } from './ingest.ts'
import { clearKey, getKey, keyStatus, setKey } from './secrets.ts'
import { GeminiProvider } from '../providers/gemini.ts'
import { LlmError } from '../providers/llm.ts'
import { ask, rewrite } from '../core/answer.ts'
import { DEFAULT_SETTINGS, IPC } from '../shared/types.ts'
import { ANSWER_SHAPES, CATEGORIES, REWRITE_IDS } from '../shared/types.ts'
import type { AppError, AskContext, Res, RewriteId, Settings, Usage } from '../shared/types.ts'

function toError(e: unknown): AppError {
  if (e instanceof LlmError) return e.info
  return { kind: 'internal', message: e instanceof Error ? e.message : String(e) }
}

/** Every handler returns Res<T>. A thrown exception must never kill main. */
function handle<T>(channel: string, fn: (...args: never[]) => Promise<T> | T): void {
  ipcMain.handle(channel, async (_e, ...args): Promise<Res<T>> => {
    try {
      return { ok: true, data: await fn(...(args as never[])) }
    } catch (e) {
      return { ok: false, error: toError(e) }
    }
  })
}

// The settings table stores strings; booleans must survive the round trip or
// every checkbox silently reads back as true.
const bool = (v: string | null, fallback: boolean): boolean => (v === null ? fallback : v === 'true')

/**
 * Follows the operating system until the user picks one. Installs from before
 * the app was bilingual were Vietnamese, and an update must not flip them.
 */
function uiLanguage(db: Db): Lang {
  const saved = getSetting(db, 'uiLanguage')
  if (saved === 'en' || saved === 'vi') return saved
  const lang = app.getLocale().startsWith('vi') || getSetting(db, 'consentAccepted') ? 'vi' : 'en'
  setSetting(db, 'uiLanguage', lang)
  return lang
}

function readSettings(db: Db): Settings {
  const lang = uiLanguage(db)
  return {
    uiLanguage: lang,
    model: getSetting(db, 'model') ?? DEFAULT_SETTINGS.model,
    fallbackModel: getSetting(db, 'fallbackModel') ?? DEFAULT_SETTINGS.fallbackModel,
    answerLanguage:
      (getSetting(db, 'answerLanguage') as Settings['answerLanguage']) ??
      DEFAULT_SETTINGS.answerLanguage,
    consentAccepted: bool(getSetting(db, 'consentAccepted'), DEFAULT_SETTINGS.consentAccepted),
    autoArm: bool(getSetting(db, 'autoArm'), DEFAULT_SETTINGS.autoArm),
    captureSystem: bool(getSetting(db, 'captureSystem'), DEFAULT_SETTINGS.captureSystem),
    captureMic: bool(getSetting(db, 'captureMic'), DEFAULT_SETTINGS.captureMic),
    micDeviceId: getSetting(db, 'micDeviceId') ?? DEFAULT_SETTINGS.micDeviceId,
    mode: getSetting(db, 'mode') ?? DEFAULT_SETTINGS.mode,
    sttModel: getSetting(db, 'sttModel') ?? DEFAULT_SETTINGS.sttModel,
    sttLanguage: getSetting(db, 'sttLanguage') ?? lang,
    autoAnswer: bool(getSetting(db, 'autoAnswer'), DEFAULT_SETTINGS.autoAnswer),
    answerShape: ((ANSWER_SHAPES as readonly string[]).includes(getSetting(db, 'answerShape') ?? '')
      ? getSetting(db, 'answerShape')
      : DEFAULT_SETTINGS.answerShape) as Settings['answerShape']
  }
}

function provider(): GeminiProvider {
  const key = getKey()
  if (!key) throw new LlmError({ kind: 'auth', message: t('No API key yet. Open Settings to add one.') })
  return new GeminiProvider(key)
}

const SUPPORTED = new Set(['.pdf', '.docx', '.txt', '.md', '.csv'])

export function registerIpc(db: Db): void {
  // One in-flight answer at a time: a newer question supersedes the old one.
  let inFlight: AbortController | null = null
  const stt = new Stt()
  // Persisted per local day, so "N calls today" means today, not "since the
  // app last opened". lastError is session-only on purpose.
  let lastError: string | null = null
  setLang(uiLanguage(db))
  const usage = (): Usage => ({ calls: usageOn(db), day: localDay(), lastError })

  handle(IPC.docsList, () => listDocuments(db))

  handle(IPC.docsAddFiles, async (category: string) => {
    const r = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: t('Documents'), extensions: ['pdf', 'docx', 'txt', 'md', 'csv'] }]
    })
    if (r.canceled) return []
    return Promise.all(r.filePaths.map((p) => ingestFile(db, p, category)))
  })

  handle(IPC.docsAddText, (name: string, text: string, category: string) =>
    ingestText(db, name, text, category)
  )

  handle(IPC.docsDelete, (id: number) => {
    deleteDocument(db, id)
    return true
  })

  handle(IPC.docsUpdate, (id: number, patch: { name?: string; category?: string }) => {
    if (patch.category !== undefined && !(CATEGORIES as readonly string[]).includes(patch.category))
      throw new Error(t('Invalid category: {value}', { value: patch.category }))
    updateDocument(db, id, { name: patch.name, category: patch.category })
    return true
  })

  // Drag-drop hands over paths; anything not a supported document is skipped,
  // not fed to a parser that will choke on it.
  handle(IPC.docsAddPaths, (paths: string[], category: string) =>
    Promise.all(
      paths
        .filter((p) => SUPPORTED.has(extname(p).toLowerCase()))
        .map((p) => ingestFile(db, p, category))
    )
  )

  handle(IPC.docsChunks, (id: number) => documentChunks(db, id))

  handle(IPC.ask, async (question: string, entryId: number, ctx: AskContext = {}) => {
    inFlight?.abort()
    const ctl = new AbortController()
    inFlight = ctl
    countCall(db)
    const wc = BrowserWindow.getAllWindows()[0]?.webContents
    try {
      const r = await ask(db, provider(), question, readSettings(db), ctl.signal, (p) => {
        // Superseded questions must stop painting the screen immediately, not
        // when their request finally unwinds.
        if (ctl.signal.aborted) return
        wc?.send(PUSH.answer, { id: entryId, ...p })
      }, ctx)
      lastError = null
      return r
    } catch (e) {
      lastError = toError(e).message
      throw e
    } finally {
      if (inFlight === ctl) inFlight = null
    }
  })

  // Independent of `inFlight`: rewording an answer must not cancel the next
  // question being answered, and vice versa.
  handle(IPC.rewrite, async (text: string, id: RewriteId) => {
    if (!(REWRITE_IDS as readonly string[]).includes(id)) throw new Error(t('Invalid command: {value}', { value: id }))
    countCall(db)
    try {
      const s = readSettings(db)
      const out = await rewrite(provider(), [s.model, s.fallbackModel], text, id)
      lastError = null
      return out
    } catch (e) {
      lastError = toError(e).message
      throw e
    }
  })

  handle(IPC.usage, () => usage())

  handle(IPC.windowCompact, (on: boolean) => {
    const win = BrowserWindow.getAllWindows()[0]
    if (!win) throw new Error(t('No window is open.'))
    return setCompact(win, Boolean(on))
  })

  handle(IPC.sttInstalled, () => sttInstalled())

  handle(IPC.sttInstall, async (_unused: never) => {
    const wc = BrowserWindow.getAllWindows()[0]?.webContents
    await installStt((line) => wc?.send(PUSH.sttInstall, line))
    return true
  })

  handle(IPC.sttStart, (_unused: never) => {
    const wc = BrowserWindow.getAllWindows()[0]?.webContents
    if (!wc) throw new Error(t('No window is open.'))
    const s = readSettings(db)
    stt.start(wc, s.sttModel, s.sttLanguage)
    return stt.getStatus()
  })

  handle(IPC.sttStop, () => {
    stt.stop()
    return stt.getStatus()
  })

  ipcMain.on(IPC.sttFeed, (_e, chunk: ArrayBuffer) => stt.feed(Buffer.from(chunk)))

  handle(IPC.settingsGet, () => readSettings(db))

  handle(IPC.settingsSet, (patch: Partial<Settings>) => {
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) setSetting(db, k, String(v))
    const next = readSettings(db)
    setLang(next.uiLanguage)
    return next
  })

  handle(IPC.updateReady, () => updateReady())
  handle(IPC.updateInstall, () => {
    // Never pull the app away mid-call. The button is disabled too; this is
    // the check that counts.
    if (['running', 'loading'].includes(stt.getStatus().state))
      throw new Error(t('Stop listening before updating'))
    installUpdate()
    return true
  })

  handle(IPC.keyStatus, () => keyStatus())
  handle(IPC.keySet, (key: string) => {
    setKey(key)
    return keyStatus()
  })
  handle(IPC.keyClear, () => {
    clearKey()
    return keyStatus()
  })
  handle(IPC.keyTest, async () => {
    const models = await provider().listModels()
    return { ok: true, count: models.length }
  })
  handle(IPC.modelsList, () => provider().listModels())
}
