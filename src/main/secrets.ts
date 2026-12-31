import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { KeyStatus } from '../shared/types.ts'

// The key never touches the database, the renderer bundle, or a log line.
// safeStorage is DPAPI-backed on Windows, so the ciphertext is bound to this
// Windows user account.
const file = () => join(app.getPath('userData'), 'gemini.key')

export function setKey(plain: string): void {
  const trimmed = plain.trim()
  if (!trimmed) throw new Error('API key rỗng.')
  if (!safeStorage.isEncryptionAvailable())
    throw new Error(
      'Hệ điều hành chưa sẵn sàng mã hóa thông tin xác thực. Không lưu key ở dạng thô.'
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
