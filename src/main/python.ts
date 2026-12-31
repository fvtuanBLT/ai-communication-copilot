import { posix, win32 } from 'node:path'

/** Where a venv keeps its interpreter. */
export const venvPython = (venv: string, platform: string): string =>
  platform === 'win32'
    ? win32.join(venv, 'Scripts', 'python.exe')
    : posix.join(venv, 'bin', 'python')

/**
 * Interpreters to try, in order. An app opened from the macOS Finder does not
 * inherit the shell's PATH, so Homebrew and python.org installs are invisible
 * by name; without the full paths only Apple's old system Python is found.
 */
export function pythonCandidates(platform: string, override?: string): string[] {
  if (override) return [override]
  if (platform === 'win32') return ['python', 'py']
  if (platform === 'darwin')
    return [
      '/opt/homebrew/bin/python3',
      '/usr/local/bin/python3',
      '/Library/Frameworks/Python.framework/Versions/Current/bin/python3',
      'python3'
    ]
  return ['python3']
}

/** "Python 3.12.4" -> true when 3.10 or newer. */
export function isSupportedPython(version: string): boolean {
  const m = /Python (\d+)\.(\d+)/.exec(version)
  if (!m) return false
  return Number(m[1]) > 3 || (Number(m[1]) === 3 && Number(m[2]) >= 10)
}
