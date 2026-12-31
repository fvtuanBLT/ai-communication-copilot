import { app, type WebContents } from 'electron'
import electronUpdater from 'electron-updater'
import { PUSH } from '../shared/types.ts'

const { autoUpdater } = electronUpdater

let ready: string | null = null

/**
 * Updates come from GitHub Releases. The new version downloads in the
 * background and installs when the user says so, or on the next quit. Nothing
 * here restarts the app by itself: it may be in the middle of someone's call.
 *
 * Windows only for now. macOS refuses to swap an app that is not signed with
 * an Apple Developer ID, so there it would fail every time.
 */
export function startUpdater(wc: () => WebContents | undefined): void {
  if (!app.isPackaged || process.platform !== 'win32') return
  autoUpdater.on('update-downloaded', (info) => {
    ready = info.version
    wc()?.send(PUSH.updateReady, ready)
  })
  // Offline or rate-limited: try again next launch, never bother the user.
  autoUpdater.on('error', (e) => console.warn('update check failed:', e.message))
  void autoUpdater.checkForUpdates().catch(() => {})
}

/** Version waiting to be installed, for a window that loaded after the event. */
export const updateReady = (): string | null => ready

export function installUpdate(): void {
  if (ready) autoUpdater.quitAndInstall(true, true)
}
