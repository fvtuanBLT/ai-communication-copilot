import { BrowserWindow, globalShortcut, screen, type Rectangle } from 'electron'
import { PUSH } from '../shared/types.ts'

/**
 * Not Ctrl+Shift+K — that is the emergency stop, and the two must never be
 * confused mid-call. Ctrl+Alt+C is free in Zoom, Meet, Teams and browsers.
 */
export const COMPACT_HOTKEY = 'CommandOrControl+Alt+C'

const SIZE = { width: 460, height: 380 }
const MARGIN = 16

const saved = new WeakMap<BrowserWindow, Rectangle>()

/**
 * Compact Mode: a small window floating above the meeting app, showing only
 * the latest line, the detected question and the suggestion. Same window, same
 * renderer — capture keeps running, nothing is torn down.
 *
 * Deliberately NOT setContentProtection: this app does not hide itself from
 * screen sharing. Being visible on a shared screen is the user's call to avoid,
 * not something to engineer around.
 */
export function setCompact(win: BrowserWindow, on: boolean): boolean {
  if (on === saved.has(win)) return on
  if (on) {
    saved.set(win, win.getBounds())
    const area = screen.getDisplayMatching(win.getBounds()).workArea
    win.setMinimumSize(320, 220)
    win.setBounds({
      x: area.x + area.width - SIZE.width - MARGIN,
      y: area.y + area.height - SIZE.height - MARGIN,
      ...SIZE
    })
    // 'floating' stays above normal windows, including a maximised meeting.
    win.setAlwaysOnTop(true, 'floating')
    // macOS gives a full-screen meeting its own Space; without this the window
    // stays behind on the desktop.
    if (process.platform === 'darwin')
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  } else {
    win.setAlwaysOnTop(false)
    if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(false)
    win.setMinimumSize(940, 0)
    const prev = saved.get(win)
    saved.delete(win)
    if (prev) win.setBounds(prev)
  }
  win.webContents.send(PUSH.compact, on)
  return on
}

export const isCompact = (win: BrowserWindow): boolean => saved.has(win)

export function registerCompactHotkey(): boolean {
  if (globalShortcut.isRegistered(COMPACT_HOTKEY)) return true
  return globalShortcut.register(COMPACT_HOTKEY, () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (!win) return
    setCompact(win, !isCompact(win))
    if (win.isMinimized()) win.restore()
    win.showInactive()
  })
}

export function unregisterCompactHotkey(): void {
  globalShortcut.unregister(COMPACT_HOTKEY)
}
