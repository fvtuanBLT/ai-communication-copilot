import type {
  AnswerResult,
  AskContext,
  RewriteId,
  Usage,
  DocumentRow,
  KeyStatus,
  Res,
  Settings,
  SttStatus
} from '../../shared/types.ts'

type Call<A extends unknown[], T> = (...args: A) => Promise<Res<T>>

interface Bridge {
  docsList: Call<[], DocumentRow[]>
  docsAddFiles: Call<[string], number[]>
  docsAddText: Call<[string, string, string], number>
  docsDelete: Call<[number], boolean>
  docsUpdate: Call<[number, { name?: string; category?: string }], boolean>
  docsAddPaths: Call<[string[], string], number[]>
  docsChunks: Call<[number], { ord: number; text: string }[]>
  ask: Call<[string, number, AskContext], AnswerResult>
  rewrite: Call<[string, RewriteId], string>
  windowCompact: Call<[boolean], boolean>
  settingsGet: Call<[], Settings>
  settingsSet: Call<[Partial<Settings>], Settings>
  keyStatus: Call<[], KeyStatus>
  keySet: Call<[string], KeyStatus>
  keyClear: Call<[], KeyStatus>
  keyTest: Call<[], { ok: boolean; count: number }>
  modelsList: Call<[], string[]>
  sttInstalled: Call<[], boolean>
  sttInstall: Call<[], boolean>
  sttStart: Call<[], SttStatus>
  sttStop: Call<[], SttStatus>
  usage: Call<[], Usage>
  updateReady: Call<[], string | null>
  updateInstall: Call<[], boolean>
  platform: string
  sttFeed: (pcm: ArrayBuffer) => void
  pathForFile: (file: File) => string
  on: (channel: string, fn: (payload: never) => void) => () => void
}

declare global {
  interface Window {
    copilot: Bridge
  }
}

export const api = window.copilot

/** Shortcut labels as they are printed on this machine's keyboard. */
const mac = window.copilot.platform === 'darwin'
export const KEYS = {
  stop: mac ? '⌘⇧K' : 'Ctrl+Shift+K',
  compact: mac ? '⌘⌥C' : 'Ctrl+Alt+C',
  send: mac ? '⌘Enter' : 'Ctrl+Enter'
}

/** Unwraps Res<T>, turning the error branch into a throw the UI can catch once. */
export async function must<T>(p: Promise<Res<T>>): Promise<T> {
  const r = await p
  if (!r.ok) throw new Error(r.error.message)
  return r.data
}
