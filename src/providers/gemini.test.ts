import test from 'node:test'
import assert from 'node:assert/strict'
import { byVersionDesc, classify, modelVersion } from './gemini.ts'

test('model ordering puts the newest version first, not the alphabetical one', () => {
  // The exact failure seen in the app: alphabetical order selected
  // gemini-2.5-flash, which answers 404 "no longer available to new users".
  const listed = ['gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-2.5-pro', 'gemini-3.6-flash']
  assert.equal(listed.slice().sort(byVersionDesc)[0], 'gemini-3.8-flash')
})

test('double-digit minor versions sort above single-digit ones', () => {
  // Plain numeric parsing would rank 3.9 above 3.10; the /100 scaling must not
  // reintroduce that.
  assert.ok(modelVersion('gemini-3.10-flash') > modelVersion('gemini-3.9-flash'))
})

test('unversioned aliases sort last instead of hijacking the default', () => {
  const sorted = ['gemini-flash-latest', 'gemini-3.8-flash'].sort(byVersionDesc)
  assert.equal(sorted[0], 'gemini-3.8-flash')
})

test('a stream cut mid-message is a network failure, so it retries and can fail over', () => {
  // The exact message seen live when Google dropped a streaming answer.
  const c = classify(new Error('Incomplete JSON segment at the end'))
  assert.equal(c.kind, 'network')
  assert.equal(c.retryable, true)
})

test('a timeout is reported as a timeout, and never retried in place', () => {
  const c = classify(new DOMException('The operation timed out.', 'TimeoutError'))
  assert.equal(c.kind, 'timeout')
  assert.equal(c.retryable, false)
})
