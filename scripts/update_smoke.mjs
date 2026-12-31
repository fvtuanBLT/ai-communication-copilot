// Proves an installed older version updates itself from GitHub Releases and
// keeps the user's data. Windows, throwaway machine only: it kills the app by
// name. Usage: node scripts/update_smoke.mjs <installed exe> <expected version>
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { _electron } from 'playwright-core'

const [exe, expected] = process.argv.slice(2)
const env = { ...process.env, COPILOT_USER_DATA: mkdtempSync(join(tmpdir(), 'copilot-update-')) }
const launch = () => _electron.launch({ executablePath: exe, args: ['--lang=en-US'], env, timeout: 60_000 })
const versionOnDisk = () => {
  try {
    return execFileSync('powershell', ['-NoProfile', '-Command', '(Get-Item -LiteralPath $env:EXE).VersionInfo.ProductVersion'], {
      env: { ...process.env, EXE: exe },
      stdio: ['ignore', 'pipe', 'ignore']
    }).toString().trim()
  } catch {
    return '' // the installer is swapping the file
  }
}

let app = await launch()
let page = await app.firstWindow()
await page.waitForFunction(() => window.copilot)
await page.evaluate(() => window.copilot.settingsSet({ uiLanguage: 'en', autoArm: false }))
await page.reload()
const before = await app.evaluate(({ app }) => app.getVersion())
assert.notEqual(before, expected)
await page.getByRole('button', { name: 'I understand' }).click()
await page.getByRole('button', { name: 'Paste text' }).click()
await page.getByPlaceholder('Note name').fill('Kept across the update')
await page.getByPlaceholder('Paste the content here').fill('We ship every two weeks.')
await page.getByRole('button', { name: 'Add note' }).click()
await page.getByText('Parts: 1').waitFor()

const button = page.getByRole('button', { name: 'Restart to update' })
await button.waitFor({ timeout: 300_000 })
console.log(`ok  ${before} found and downloaded the update by itself`)
await button.click().catch(() => {}) // the window closes under the click

const deadline = Date.now() + 180_000
while (!versionOnDisk().startsWith(expected)) {
  assert.ok(Date.now() < deadline, `still ${versionOnDisk()} on disk`)
  await sleep(2000)
}
console.log(`ok  ${expected} installed`)

// The installer reopens the app; close that copy and look inside a fresh one.
await sleep(15_000)
execFileSync('taskkill', ['/F', '/T', '/IM', basename(exe)], { stdio: 'ignore' })
console.log('ok  the app came back after the update')
await sleep(2000)

app = await launch()
page = await app.firstWindow()
assert.equal(await app.evaluate(({ app }) => app.getVersion()), expected)
await page.getByText('Kept across the update').waitFor()
console.log('ok  the note survived')
await app.close()
