import { BrowserWindow, globalShortcut, type Session } from 'electron'
import { PUSH } from '../shared/types.ts'

export const STOP_HOTKEY = 'CommandOrControl+Shift+K'

/**
 * System audio, verified on Windows with Electron 44.8.0 (macOS 14.2+ is
 * documented by Electron, not yet verified on a real Mac): the handler can grant
 * `{ audio: 'loopback' }` on its own. No desktopCapturer call, no screen
 * enumeration, no video track — the renderer asks for `video: false` and gets
 * a 48 kHz "System audio" track with deviceId "loopback".
 *
 * There is no API that reads audio from a phone. A phone call is captured by
 * putting the phone on speaker next to the laptop and using the microphone
 * source; nothing here needs to know that is what is happening.
 */
export function registerAudio(ses: Session): void {
  ses.setDisplayMediaRequestHandler((_request, callback) => callback({ audio: 'loopback' }), {
    useSystemPicker: false
  })
}

/**
 * A stop that works while another app has focus — the whole point, since the
 * user is in a meeting window when they need it.
 */
export function registerStopHotkey(): boolean {
  if (globalShortcut.isRegistered(STOP_HOTKEY)) return true
  return globalShortcut.register(STOP_HOTKEY, () => {
    for (const w of BrowserWindow.getAllWindows()) {
      w.webContents.send(PUSH.stopCapture)
      // Surface the window so the stopped state is visible, not just assumed.
      if (w.isMinimized()) w.restore()
      w.show()
    }
  })
}

export function unregisterStopHotkey(): void {
  globalShortcut.unregister(STOP_HOTKEY)
}
