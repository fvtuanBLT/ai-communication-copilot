import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

// Some editor-integrated terminals (VS Code, Claude Code) export
// ELECTRON_RUN_AS_NODE=1, which makes electron.exe boot as plain Node — `app`
// comes back undefined and the window never opens. Clearing it here means the
// electron process electron-vite spawns inherits a clean env.
delete process.env.ELECTRON_RUN_AS_NODE

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin()] },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: {
    root: 'src/renderer',
    build: {
      // Emit assets as real files instead of inlining them. The audio worklet
      // is small enough that Vite would otherwise turn it into a data: URL,
      // which the page's `script-src 'self'` policy refuses to load — capture
      // then fails at the moment you press Start with "Unable to load a
      // worklet's module". A file served from our own origin is allowed.
      assetsInlineLimit: 0,
      rollupOptions: { input: resolve('src/renderer/index.html') }
    },
    plugins: [react()]
  }
})
