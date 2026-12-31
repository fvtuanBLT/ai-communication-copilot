// Opens the real app and uses it: window, database, language switch, single
// instance. Usage: npm run build && npm run smoke [-- path/to/packaged/app]
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'

const packaged = process.argv[2]
const executablePath = packaged ?? createRequire(import.meta.url)('electron')
const args = [...(packaged ? [] : ['.']), '--lang=en-US']
const profile = mkdtempSync(join(tmpdir(), 'copilot-smoke-'))
const env = { ...process.env, COPILOT_USER_DATA: profile }
delete env.ELECTRON_RUN_AS_NODE

const app = await _electron.launch({ executablePath, args, env, timeout: 60_000 })
try {
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)

  // Pin the language: the default follows the machine.
  await page.waitForFunction(() => window.copilot)
  await page.evaluate(() => window.copilot.settingsSet({ uiLanguage: 'en', autoArm: false }))
  await page.reload()

  await page.getByText('Before you turn on listening').waitFor()
  console.log('ok  window opens, consent screen comes first')

  await page.getByRole('button', { name: 'I understand' }).click()
  await page.getByRole('button', { name: 'Paste text' }).click()
  await page.getByPlaceholder('Note name').fill('Sample notes')
  await page.getByPlaceholder('Paste the content here').fill('We ship every two weeks.')
  await page.getByRole('button', { name: 'Add note' }).click()
  await page.getByText('Parts: 1').waitFor()
  console.log('ok  a note is stored and indexed')

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.locator('.modal select').first().selectOption('vi')
  await page.getByRole('heading', { name: 'Cài đặt' }).waitFor()
  await page.locator('.modal select').first().selectOption('en')
  await page.getByRole('button', { name: 'Close' }).click()
  console.log('ok  language switches live')

  await page.getByRole('button', { name: 'Compact' }).click()
  await page.getByRole('button', { name: 'Expand' }).waitFor()
  const floating = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].isAlwaysOnTop()
  )
  assert.equal(floating, true)
  await page.getByRole('button', { name: 'Expand' }).click()
  console.log('ok  compact window stays on top')

  const code = await new Promise((resolve, reject) => {
    const second = spawn(executablePath, args, { env, stdio: 'ignore' })
    const timer = setTimeout(() => {
      second.kill()
      reject(new Error('a second copy kept running'))
    }, 20_000)
    second.on('exit', (c) => {
      clearTimeout(timer)
      resolve(c)
    })
  })
  assert.equal(code, 0)
  console.log('ok  a second copy hands over and exits')

  assert.deepEqual(errors, [])
  if (process.env.SMOKE_SHOT) await page.screenshot({ path: process.env.SMOKE_SHOT })
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
