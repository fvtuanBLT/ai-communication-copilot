import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import {
  applySchema,
  countCall,
  deleteDocument,
  finishDocument,
  insertChunks,
  insertDocument,
  localDay,
  updateDocument,
  usageOn
} from '../main/db.ts'
import { chunkText } from '../main/ingest.ts'
import { buildMatchQuery, search } from './retrieval.ts'

function seed(docs: { name: string; text: string }[]): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  applySchema(db)
  for (const d of docs) {
    const id = insertDocument(db, { name: d.name, category: 'custom', source: null })
    insertChunks(db, id, chunkText(d.text))
    finishDocument(db, id, { text: d.text })
  }
  return db
}

test('buildMatchQuery strips FTS5 operators that would otherwise throw', () => {
  // Every one of these is live FTS5 syntax; none may survive into MATCH.
  for (const raw of ['what\'s the "premium" rate?', 'a OR b NEAR c', 'x* AND y:z', '^start -neg']) {
    const q = buildMatchQuery(raw)
    assert.ok(q, `expected a query for: ${raw}`)
    assert.ok(!/[*:^()-]/.test(q!.replace(/"/g, '')), `operator leaked: ${q}`)
  }
})

test('buildMatchQuery returns null when there is nothing to search for', () => {
  for (const raw of ['', '   ', '???', 'a b']) assert.equal(buildMatchQuery(raw), null)
})

test('a query with special characters searches instead of throwing', () => {
  const db = seed([{ name: 'doc', text: 'Gói Premium dành cho khách hàng doanh nghiệp.' }])
  // Would be an FTS5 syntax error if the input were passed through raw.
  assert.doesNotThrow(() => search(db, 'what is the "Premium" (tier) rate* ?'))
})

test('unaccented typing finds accented Vietnamese text', () => {
  const db = seed([
    { name: 'spec', text: 'Bảo mật API key: không hard-code key trong mã nguồn.' },
    { name: 'other', text: 'Shipping happens on Fridays.' }
  ])
  const hits = search(db, 'bao mat api key')
  assert.equal(hits.length, 1)
  assert.match(hits[0]!.text, /Bảo mật/)
  assert.equal(hits[0]!.id, 'S1')
})

test('sources are ranked, labelled S1..Sn, and carry their document name', () => {
  const db = seed([
    { name: 'pricing.md', text: 'Bảng giá gói Premium và điều khoản thanh toán.' },
    { name: 'faq.md', text: 'Khách hỏi về bảng giá thì gửi gói Premium kèm điều khoản.' }
  ])
  const hits = search(db, 'bảng giá premium')
  assert.ok(hits.length >= 2)
  assert.deepEqual(
    hits.map((h) => h.id),
    hits.map((_, i) => `S${i + 1}`)
  )
  assert.ok(hits.every((h) => h.docName.endsWith('.md')))
  // bm25 is negative; better matches sort first.
  assert.ok(hits[0]!.score <= hits[1]!.score)
})

test('a chunk matching one word out of three is not offered as a source', () => {
  const db = seed([
    { name: 'pricing.md', text: 'Bảng giá gói Premium và điều khoản thanh toán.' },
    // Shares exactly one query term. Handing this to the model invites an
    // answer grounded in a document that says nothing relevant.
    { name: 'notes.md', text: 'Premium.' }
  ])
  const hits = search(db, 'bảng giá premium')
  assert.deepEqual(
    hits.map((h) => h.docName),
    ['pricing.md']
  )
})

test('a chunk containing every query word outranks one repeating a single word', () => {
  const db = seed([
    { name: 'spam.md', text: `API ${'API '.repeat(40)}API.` },
    { name: 'real.md', text: 'Bảo mật API key: không hard-code key trong mã nguồn.' }
  ])
  const hits = search(db, 'bảo mật api key')
  assert.equal(hits[0]!.docName, 'real.md', 'term coverage must beat term frequency')
})

test('deleting a document removes its chunks from the index', () => {
  const db = seed([{ name: 'doc', text: 'Điều khoản hoàn tiền trong 30 ngày.' }])
  assert.equal(search(db, 'hoàn tiền').length, 1)
  deleteDocument(db, 1)
  assert.equal(search(db, 'hoàn tiền').length, 0)
})

test('an errored document is never retrieved', () => {
  const db = new DatabaseSync(':memory:')
  applySchema(db)
  const id = insertDocument(db, { name: 'broken.pdf', category: 'custom', source: null })
  insertChunks(db, id, ['nội dung bảng giá'])
  finishDocument(db, id, { error: 'không đọc được' })
  assert.equal(search(db, 'bảng giá').length, 0)
})

test('chunkText keeps all content and overlaps across boundaries', () => {
  const paras = Array.from({ length: 40 }, (_, i) => `Đoạn số ${i} ${'x'.repeat(60)}`)
  const chunks = chunkText(paras.join('\n\n'))
  assert.ok(chunks.length > 1, 'should split')
  const joined = chunks.join('\n')
  for (const p of paras) assert.ok(joined.includes(p), `lost content: ${p.slice(0, 20)}`)
  assert.ok(
    chunks.slice(1).every((c) => c.length > 150),
    'later chunks should carry overlap'
  )
})

test('chunkText hard-splits a paragraph longer than the target', () => {
  const chunks = chunkText('y'.repeat(3500))
  assert.ok(chunks.length >= 3)
  assert.ok(chunks.every((c) => c.length <= 1300))
})

test('chunkText on empty or whitespace input yields nothing', () => {
  assert.deepEqual(chunkText(''), [])
  assert.deepEqual(chunkText('   \n\n  '), [])
})

test('renaming or recategorising a document keeps it searchable', () => {
  const db = seed([{ name: 'a.md', text: 'Chính sách hoàn tiền trong 14 ngày.' }])
  const id = Number((db.prepare('SELECT id FROM documents').get() as { id: number }).id)
  updateDocument(db, id, { name: 'Hoàn tiền', category: 'pricing-terms' })
  const hit = search(db, 'chính sách hoàn tiền')
  assert.equal(hit[0]?.docName, 'Hoàn tiền')
  assert.equal(hit[0]?.category, 'pricing-terms')
  assert.throws(() => updateDocument(db, id, { name: '   ' }), /không được để trống/)
})

test('the call counter survives across reads and resets per day', () => {
  const db = new DatabaseSync(':memory:')
  applySchema(db)
  countCall(db, '2026-11-17')
  countCall(db, '2026-11-17')
  assert.equal(usageOn(db, '2026-11-17'), 2)
  assert.equal(usageOn(db, '2026-11-18'), 0, 'a new day starts at zero')
  assert.match(localDay(new Date(2026, 0, 5)), /^2026-01-05$/)
})
