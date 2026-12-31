import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { app, type WebContents } from 'electron'
import { join } from 'node:path'
import { PUSH } from '../shared/types.ts'
import type { SttEvent, SttStatus } from '../shared/types.ts'
import { t } from '../shared/i18n.ts'
import { isSupportedPython, pythonCandidates, venvPython } from './python.ts'

/**
 * Owns the Python speech-to-text sidecar: install, spawn, feed, kill.
 *
 * The sidecar is a separate process on purpose. It is CPU-heavy and it is the
 * component most likely to be swapped — `core/` never sees it, it only ever
 * receives transcript events.
 */

const VENV = (): string => join(app.getPath('userData'), 'stt-venv')
const VENV_PY = (): string => venvPython(VENV(), process.platform)

function serverScript(): string {
  // Packaged, the script sits beside the asar; in dev it is in the repo.
  const packaged = join(process.resourcesPath ?? '', 'stt', 'server.py')
  return app.isPackaged ? packaged : join(app.getAppPath(), 'stt', 'server.py')
}

export function sttInstalled(): boolean {
  return existsSync(VENV_PY())
}

function run(
  cmd: string,
  args: string[],
  onLine: (s: string) => void
): Promise<{ code: number; tail: string }> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { windowsHide: true })
    let tail = ''
    const take = (b: Buffer): void => {
      const s = b.toString()
      tail = (tail + s).slice(-4000)
      for (const line of s.split('\n')) if (line.trim()) onLine(line.trim())
    }
    p.stdout.on('data', take)
    p.stderr.on('data', take)
    p.on('error', (e) => resolve({ code: 1, tail: tail + '\n' + e.message }))
    p.on('close', (code) => resolve({ code: code ?? 1, tail }))
  })
}

/** Creates the venv and installs faster-whisper. Progress goes to the UI. */
export async function installStt(onProgress: (line: string) => void): Promise<void> {
  let python: string | null = null
  for (const candidate of pythonCandidates(process.platform, process.env.PYTHON)) {
    const probe = await run(candidate, ['--version'], () => {})
    if (probe.code === 0 && isSupportedPython(probe.tail)) {
      python = candidate
      break
    }
  }
  if (!python)
    throw new Error(
      process.platform === 'win32'
        ? t(
            'Python was not found. Install Python 3.10 or newer from python.org and tick "Add python.exe to PATH", then reopen the app.'
          )
        : t(
            'Python was not found. Install Python 3.10 or newer from python.org or with Homebrew, then reopen the app.'
          )
    )

  onProgress(t('Creating a private Python environment…'))
  const venv = await run(python, ['-m', 'venv', VENV()], onProgress)
  if (venv.code !== 0) throw new Error(t('Could not create the environment: {error}', { error: venv.tail.slice(-300) }))

  onProgress(t('Downloading speech recognition (a few hundred MB, this can take minutes)…'))
  const pip = await run(VENV_PY(), ['-m', 'pip', 'install', '-q', 'faster-whisper', 'numpy'], onProgress)
  if (pip.code !== 0) throw new Error(t('Library installation failed: {error}', { error: pip.tail.slice(-300) }))

  onProgress(t('Done. The first time you listen, a model of about 150 MB is downloaded.'))
}

const sidecarError = (e: { code?: string; message: string }): string =>
  e.code === 'load'
    ? t('Could not load the speech model: {error}', { error: e.message })
    : t('Speech recognition error: {error}', { error: e.message })

export class Stt {
  private proc: ChildProcessWithoutNullStreams | null = null
  private wc: WebContents | null = null
  private status: SttStatus = { state: 'stopped', model: '', error: null, fedSeconds: 0 }
  private fedBytes = 0
  private lastReport = 0

  getStatus(): SttStatus {
    return this.status
  }

  private push(ev: SttEvent): void {
    this.wc?.send(PUSH.stt, ev)
  }

  private setStatus(patch: Partial<SttStatus>): void {
    this.status = { ...this.status, ...patch }
    this.push({ type: 'status', status: this.status })
  }

  start(wc: WebContents, model: string, language: string): void {
    this.stop()
    this.wc = wc

    if (!sttInstalled()) {
      this.setStatus({ state: 'error', error: t('Speech recognition is not installed. Open Settings to install it.') })
      return
    }

    this.fedBytes = 0
    this.setStatus({ state: 'loading', model, error: null, fedSeconds: 0 })

    const p = spawn(VENV_PY(), ['-u', serverScript()], {
      windowsHide: true,
      env: { ...process.env, STT_MODEL: model, STT_LANGUAGE: language, PYTHONIOENCODING: 'utf-8' }
    })
    this.proc = p

    let buffered = ''
    p.stdout.on('data', (b: Buffer) => {
      buffered += b.toString('utf8')
      const lines = buffered.split('\n')
      buffered = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.trim()) continue
        try {
          const msg = JSON.parse(line) as SttEvent
          if (msg.type === 'ready') this.setStatus({ state: 'running', model: msg.model })
          else if (msg.type === 'error') this.setStatus({ state: 'error', error: sidecarError(msg) })
          else this.push(msg)
        } catch {
          // A non-JSON line is a library warning, not a transcript. Ignore it
          // rather than letting it kill the stream.
        }
      }
    })

    // stderr is library chatter (model download progress, warnings). Never
    // logged verbatim: it must not become a place audio content leaks to.
    p.stderr.on('data', () => {})

    p.on('error', (e) => this.setStatus({ state: 'error', error: e.message }))
    p.on('close', (code) => {
      // A restart kills the old process and spawns a new one immediately, but
      // the old process's 'close' arrives afterwards. Without this guard it
      // nulls out the LIVE process and reports it as stopped: audio silently
      // stops reaching the recogniser while the UI claims everything is fine.
      if (this.proc !== p) return

      this.proc = null
      if (this.status.state !== 'stopped')
        this.setStatus({
          state: code === 0 ? 'stopped' : 'error',
          error: code === 0 ? null : t('The recogniser stopped unexpectedly (code {code}).', { code: code ?? '?' })
        })
    })
  }

  /** Raw PCM in. Dropped silently when no sidecar is running — audio must
   *  never queue up waiting for a process that may never come back. */
  feed(pcm: Buffer): void {
    if (!this.proc?.stdin.writable) return
    this.proc.stdin.write(pcm)

    // How much audio actually reached the recogniser. Without this, "no
    // transcript" has two very different causes that look identical: audio
    // never arriving, versus arriving and not being recognised.
    this.fedBytes += pcm.length
    const now = Date.now()
    if (now - this.lastReport > 1000) {
      this.lastReport = now
      this.setStatus({ fedSeconds: Math.floor(this.fedBytes / 2 / 16000) })
    }
  }

  stop(): void {
    const p = this.proc
    this.proc = null
    if (p) {
      p.stdin.end()
      p.kill()
    }
    this.status = { ...this.status, state: 'stopped', error: null }
    this.push({ type: 'status', status: this.status })
  }
}
