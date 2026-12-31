import { BrowserWindow, app, session, shell } from 'electron'
import { join } from 'node:path'
import { openDb } from './db.ts'
import { registerIpc } from './ipc.ts'
import { startUpdater } from './updater.ts'
import { registerAudio, registerStopHotkey, unregisterStopHotkey } from './audio.ts'
import { registerCompactHotkey, unregisterCompactHotkey } from './compact.ts'

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 940,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#11131a',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.once('ready-to-show', () => win.show())

  // Nothing in this app should navigate away or spawn a second window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

// Pinned, because getName() otherwise follows package.json "name" in dev and
// electron-builder's productName once packaged. Two names mean two userData
// folders, and the documents, settings and API key appear to vanish the first
// time the app is installed properly.
app.setName('ai-communication-copilot')

// Automated checks run against a throwaway profile, never the user's documents.
if (process.env.COPILOT_USER_DATA) app.setPath('userData', process.env.COPILOT_USER_DATA)

// Two copies would fight over the same database and audio device, and the
// second one used to die without a word. Now it hands over to the first.
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })
  void app.whenReady().then(start)
}

function start(): void {
  registerIpc(openDb(join(app.getPath('userData'), 'kb.db')))
  registerAudio(session.defaultSession)
  if (!registerStopHotkey()) console.warn('Stop hotkey already taken by another app')
  if (!registerCompactHotkey()) console.warn('Compact hotkey already taken by another app')
  createWindow()
  startUpdater(() => BrowserWindow.getAllWindows()[0]?.webContents)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}

app.on('will-quit', () => {
  unregisterStopHotkey()
  unregisterCompactHotkey()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
