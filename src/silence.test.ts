import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The app must never make a sound. It runs during interviews and client calls;
 * a notification beep at the wrong moment is heard by the other side and is
 * worse than any wrong answer it could give. It also closes a feedback path:
 * system-audio loopback would capture this app's own output back into the
 * transcript.
 *
 * This is a grep, not a proof — it cannot catch an audio file played by a
 * library. It does catch the ways a person would add sound by hand.
 */
const BANNED: { pattern: RegExp; what: string }[] = [
  { pattern: /\.connect\s*\(\s*[\w.]*\.destination\s*\)/, what: 'connecting to AudioContext.destination' },
  { pattern: /\bnew\s+Audio\s*\(/, what: 'new Audio()' },
  { pattern: /createOscillator\s*\(/, what: 'createOscillator()' },
  { pattern: /shell\.beep\s*\(/, what: 'shell.beep()' },
  { pattern: /speechSynthesis\b/, what: 'speechSynthesis' },
  { pattern: /<audio\b/i, what: 'an <audio> element' },
  { pattern: /\.play\s*\(\s*\)/, what: '.play()' }
]

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) sourceFiles(full, acc)
    else if (/\.(ts|tsx|js|html)$/.test(name) && !name.endsWith('.test.ts')) acc.push(full)
  }
  return acc
}

test('nothing in the app can emit audio', () => {
  const offences: string[] = []
  for (const file of sourceFiles(join(import.meta.dirname))) {
    const text = readFileSync(file, 'utf8')
    text.split('\n').forEach((line, i) => {
      if (line.trimStart().startsWith('//') || line.trimStart().startsWith('*')) return
      for (const { pattern, what } of BANNED)
        if (pattern.test(line)) offences.push(`${file}:${i + 1} — ${what}`)
    })
  }
  assert.deepEqual(offences, [], `the app must stay silent:\n${offences.join('\n')}`)
})

test('system audio capture excludes this app\'s own output', () => {
  const src = readFileSync(join(import.meta.dirname, 'renderer/src/audio/capture.ts'), 'utf8')
  // Without this, loopback records whatever this app plays — a feedback path
  // straight back into the transcript.
  assert.match(src, /restrictOwnAudio:\s*true/)
})
