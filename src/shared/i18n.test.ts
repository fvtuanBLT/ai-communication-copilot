import test from 'node:test'
import assert from 'node:assert/strict'
import { TRANSLATIONS, setLang, t } from './i18n.ts'

const holes = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort()

test('every translation keeps the same placeholders as the English text', () => {
  for (const [en, vi] of Object.entries(TRANSLATIONS)) {
    assert.ok(vi.trim(), `empty translation for "${en}"`)
    assert.deepEqual(holes(vi), holes(en), `placeholders differ for "${en}"`)
  }
})

test('t() fills placeholders in both languages', () => {
  setLang('vi')
  assert.equal(t('Parts: {n}', { n: 3 }), 'Số đoạn: 3')
  setLang('en')
  assert.equal(t('Parts: {n}', { n: 3 }), 'Parts: 3')
})

test('a value containing $& is inserted literally', () => {
  assert.equal(t('Failed: {error}', { error: '$& $1' }), 'Failed: $& $1')
})
