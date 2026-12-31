import test from 'node:test'
import assert from 'node:assert/strict'
import { isSupportedPython, pythonCandidates, venvPython } from './python.ts'

test('the venv interpreter path follows the platform', () => {
  assert.equal(venvPython('C:\\data\\venv', 'win32'), 'C:\\data\\venv\\Scripts\\python.exe')
  assert.equal(venvPython('/data/venv', 'darwin'), '/data/venv/bin/python')
})

test('macOS tries full paths before the bare name', () => {
  const list = pythonCandidates('darwin')
  assert.equal(list[0], '/opt/homebrew/bin/python3')
  assert.equal(list.at(-1), 'python3')
  assert.deepEqual(pythonCandidates('darwin', '/custom/python'), ['/custom/python'])
})

test('Python older than 3.10 is rejected', () => {
  assert.equal(isSupportedPython('Python 3.9.6'), false)
  assert.equal(isSupportedPython('Python 3.10.0'), true)
  assert.equal(isSupportedPython('Python 3.13.1'), true)
  assert.equal(isSupportedPython('command not found'), false)
})
