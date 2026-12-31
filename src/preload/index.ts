import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC, PUSH } from '../shared/types.ts'

// Only the channels declared in shared/types reach the renderer. No generic
// invoke(), no node APIs, no fs.
const api = Object.fromEntries(
  Object.entries(IPC)
    .filter(([name]) => name !== 'sttFeed')
    .map(([name, channel]) => [
      name,
      (...args: unknown[]) => ipcRenderer.invoke(channel, ...args)
    ])
)

const pushChannels = new Set<string>(Object.values(PUSH))

contextBridge.exposeInMainWorld('copilot', {
  ...api,
  platform: process.platform,

  /**
   * Audio frames, ~10 per second per capture. `send`, not `invoke`: a reply
   * for every 100 ms chunk is pure overhead, and a dropped frame must never
   * block the next one.
   */
  sttFeed: (pcm: ArrayBuffer) => ipcRenderer.send(IPC.sttFeed, pcm),

  /**
   * Path of a dropped file. Electron 32 removed `File.path`; this is the
   * supported replacement and reveals nothing the user did not just drop.
   */
  pathForFile: (file: File) => webUtils.getPathForFile(file),

  /** Subscribe to a main -> renderer push. Returns an unsubscribe function. */
  on(channel: string, fn: (payload: unknown) => void): () => void {
    if (!pushChannels.has(channel)) throw new Error(`Unknown push channel: ${channel}`)
    const handler = (_e: unknown, payload: unknown): void => fn(payload)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }
})
