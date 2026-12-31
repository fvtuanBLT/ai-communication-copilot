import test from 'node:test'
import assert from 'node:assert/strict'
import { assertLive, levelToPercent, shouldAutoArm } from './capture.ts'

const base = { consentAccepted: true, autoArm: true, captureSystem: true, captureMic: false }

test('consent is a hard gate on auto-arm', () => {
  assert.equal(shouldAutoArm({ ...base, consentAccepted: false }), false)
  // Even with every other switch on, no consent means no capture.
  assert.equal(
    shouldAutoArm({ consentAccepted: false, autoArm: true, captureSystem: true, captureMic: true }),
    false
  )
})

test('auto-arm needs at least one source selected', () => {
  assert.equal(shouldAutoArm({ ...base, captureSystem: false, captureMic: false }), false)
  assert.equal(shouldAutoArm({ ...base, captureSystem: false, captureMic: true }), true)
})

test('auto-arm off means the app opens silent', () => {
  assert.equal(shouldAutoArm({ ...base, autoArm: false }), false)
  assert.equal(shouldAutoArm(base), true)
})

test('silence reads as an empty meter', () => {
  assert.equal(levelToPercent(0), 0)
  assert.equal(levelToPercent(-1), 0)
  assert.equal(levelToPercent(Number.NaN), 0)
})

test('quiet speech is visible on the meter instead of pinned at zero', () => {
  // Conversational RMS sits around 0.01-0.05. Linear scaling would render
  // that as 1-5% — a bar that looks broken while audio is clearly flowing.
  const quiet = levelToPercent(0.02)
  assert.ok(quiet > 20, `expected a visible bar for quiet speech, got ${quiet}%`)
  assert.ok(quiet < 60)
})

test('the meter rises with level and never exceeds full scale', () => {
  assert.ok(levelToPercent(0.5) > levelToPercent(0.02))
  assert.equal(levelToPercent(1), 100)
  assert.equal(levelToPercent(9), 100)
})

test('a track that arrives already ended is an error, not silence', () => {
  // What macOS does when the system-audio permission is missing.
  assert.throws(() => assertLive({ readyState: 'ended' }), /Privacy & Security/)
  assert.throws(() => assertLive(undefined), /no audio track/)
  assert.doesNotThrow(() => assertLive({ readyState: 'live' }))
})
