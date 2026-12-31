import { t } from '../shared/i18n.ts'
import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { KeyStatus } from '../shared/types.ts'

// The key never touches the database, the renderer bundle, or a log line.
// safeStorage uses DPAPI on Windows and the Keychain on macOS, so the ciphertext
// is bound to this user account.
const file = () => join(app.getPath('userData'), 'gemini.key')

export function setKey(plain: string): void {
  const trimmed = plain.trim()
  if (!trimmed) throw new Error(t('API key is empty.'))
  if (!safeStorage.isEncryptionAvailable())
    throw new Error(
      t(
        'The operating system cannot encrypt credentials right now. The key was not saved in plain text.'
      )
    )
  writeFileSync(file(), safeStorage.encryptString(trimmed), { mode: 0o600 })
}

export function getKey(): string | null {
  // Dev convenience only; .gitignore covers .env.
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY
  const f = file()
  if (!existsSync(f)) return null
  try {
    return safeStorage.decryptString(readFileSync(f))
  } catch {
    return null
  }
}

export function clearKey(): void {
  rmSync(file(), { force: true })
}

export function keyStatus(): KeyStatus {
  return { present: getKey() !== null, encrypted: safeStorage.isEncryptionAvailable() }
}
