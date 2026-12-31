import test from 'node:test'
import assert from 'node:assert/strict'
import { setLang } from '../shared/i18n.ts'
import { DatabaseSync } from 'node:sqlite'
import { applySchema, finishDocument, insertChunks, insertDocument } from '../main/db.ts'
import { chunkText } from '../main/ingest.ts'
import type { GenerateRequest, LlmProvider } from '../providers/llm.ts'
import { LlmError } from '../providers/llm.ts'
import { DEFAULT_SETTINGS } from '../shared/types.ts'
import type { Settings } from '../shared/types.ts'
import { ask, benched, rewrite } from './answer.ts'
import { search } from './retrieval.ts'

// These tests assert the Vietnamese messages.
setLang('vi')

const SETTINGS: Settings = {
  ...DEFAULT_SETTINGS,
  model: 'test-model',
  answerLanguage: 'auto'
}

/** Records what the provider was handed, replies with whatever it was given. */
class Stub implements LlmProvider {
  seen: GenerateRequest | null = null
  calls = 0
  reply: unknown
  /** Set when the caller asked for streaming, so tests can assert on it. */
  streamed = false
  constructor(reply: unknown) {
    this.reply = reply
  }
  listModels(): Promise<string[]> {
    return Promise.resolve(['test-model'])
  }
  generate(req: GenerateRequest): Promise<string> {
    this.calls++
    this.seen = req
    return Promise.resolve(JSON.stringify(this.reply))
  }

  /** Emits the JSON in small pieces, the way the real stream arrives. */
  generateStream(req: GenerateRequest, onDelta: (c: string) => void): Promise<string> {
    this.calls++
    this.seen = req
    this.streamed = true
    const full = JSON.stringify(this.reply)
    for (let i = 0; i < full.length; i += 7) onDelta(full.slice(i, i + 7))
    return Promise.resolve(full)
  }
}

function dbWith(text: string): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  applySchema(db)
  const id = insertDocument(db, { name: 'kb.md', category: 'custom', source: null })
  insertChunks(db, id, chunkText(text))
  finishDocument(db, id, { text })
  return db
}

test('with no document hit the model still answers, from general knowledge', async () => {
  const db = dbWith('Chính sách bảo hành sản phẩm.')
  const llm = new Stub({
    grounded: 'REST là kiểu kiến trúc API dùng HTTP.',
    expanded: 'REST dùng HTTP làm giao thức, mỗi tài nguyên có một URL.',
    keyPoints: [],
    usedSourceIds: [],
    missing: false,
    expandedUsedGeneralKnowledge: true,
    expandedNote: 'Định nghĩa REST là kiến thức chung.'
  })

  const r = await ask(db, llm, 'REST API là gì', SETTINGS)

  assert.equal(llm.calls, 1, 'an empty knowledge base must not silence the assistant')
  assert.equal(r.answer, 'REST là kiểu kiến trúc API dùng HTTP.')
  assert.equal(r.usedGeneralKnowledge, true)
  assert.equal(r.generalNote, 'Định nghĩa REST là kiến thức chung.')
  assert.deepEqual(r.sources, [])
})

test('an answer with no cited source is marked general knowledge even if the model says otherwise', async () => {
  const db = dbWith('Chính sách bảo hành sản phẩm.')
  // The model claims it stayed on documents while citing none. It cannot have.
  const llm = new Stub({
    grounded: 'Giá là 5 triệu.',
    expanded: '',
    keyPoints: [],
    usedSourceIds: [],
    missing: false,
    expandedUsedGeneralKnowledge: false
  })

  const r = await ask(db, llm, 'giá bao nhiêu', SETTINGS)

  assert.equal(r.usedGeneralKnowledge, true, 'uncited content must never read as document-backed')
})

test('a question needing an owned fact is still flagged missing', async () => {
  const db = dbWith('Hướng dẫn sử dụng sản phẩm.')
  const llm = new Stub({
    grounded: 'Để tôi kiểm tra lại bảng giá rồi gửi bạn sau.',
    expanded: 'Tôi có thể nói về cấu trúc gói, nhưng con số thì cần kiểm lại.',
    keyPoints: [],
    usedSourceIds: [],
    missing: true,
    missingNote: 'Chưa có bảng giá trong tài liệu.',
    expandedUsedGeneralKnowledge: false
  })

  const r = await ask(db, llm, 'giá gói Premium', SETTINGS)

  assert.equal(r.missing, true)
  assert.equal(r.missingNote, 'Chưa có bảng giá trong tài liệu.')
})

test('retrieved chunks reach the prompt, labelled S1..Sn', async () => {
  const db = dbWith('Gói Premium gồm hỗ trợ 24/7 và báo cáo hàng tháng.')
  const llm = new Stub({
    grounded: 'Có hỗ trợ 24/7.',
    expanded: 'Gói này gồm hỗ trợ 24/7 và báo cáo hàng tháng.',
    keyPoints: [],
    usedSourceIds: ['S1'],
    missing: false,
    expandedUsedGeneralKnowledge: false
  })

  const r = await ask(db, llm, 'gói Premium có gì', SETTINGS)

  assert.equal(llm.calls, 1)
  assert.match(llm.seen!.user, /\[S1\]/)
  assert.match(llm.seen!.user, /hỗ trợ 24\/7/)
  assert.equal(llm.seen!.model, 'test-model')
  assert.equal(r.usedSourceIds[0], 'S1')
  assert.equal(r.missing, false)
})

test('citations pointing at sources that were never retrieved are dropped', async () => {
  const db = dbWith('Điều khoản thanh toán trong 30 ngày.')
  const llm = new Stub({
    grounded: 'Thanh toán trong 30 ngày.',
    expanded: 'Điều khoản 30 ngày là thông lệ phổ biến.',
    keyPoints: [],
    usedSourceIds: ['S1', 'S9', 'nonsense'],
    missing: false,
    expandedUsedGeneralKnowledge: true
  })

  const r = await ask(db, llm, 'điều khoản thanh toán', SETTINGS)

  assert.deepEqual(r.usedSourceIds, ['S1'], 'a citation pointing at nothing must not survive')
})

test('a malformed model reply fails loudly instead of rendering as an answer', async () => {
  const db = dbWith('Bảng giá dịch vụ.')
  const llm: LlmProvider = {
    listModels: () => Promise.resolve([]),
    generate: () => Promise.resolve('not json at all'),
    generateStream: (_r, onDelta) => {
      onDelta('not json at all')
      return Promise.resolve('not json at all')
    }
  }

  await assert.rejects(() => ask(db, llm, 'bảng giá', SETTINGS), /JSON không hợp lệ/)
})

test('an unset model is refused before any network call', async () => {
  const db = dbWith('Nội dung bất kỳ.')
  const llm = new Stub({ grounded: 'x', expanded: '' })

  await assert.rejects(
    () => ask(db, llm, 'nội dung', { ...SETTINGS, model: '' }),
    (e: unknown) => e instanceof LlmError && e.info.kind === 'config'
  )
  assert.equal(llm.calls, 0)
})

test('the prompt pins the answer language when the user forces one', async () => {
  const db = dbWith('Quy trình hoàn tiền.')
  const llm = new Stub({ grounded: 'x', expanded: '', keyPoints: [], usedSourceIds: [], missing: false })

  await ask(db, llm, 'hoàn tiền thế nào', { ...SETTINGS, answerLanguage: 'en' })

  assert.match(llm.seen!.user, /ANSWER LANGUAGE: English/)
})

test('the streamed text is decoded as it arrives, not only at the end', async () => {
  const db = dbWith('Quy trình bàn giao gồm ba bước.')
  const llm = new Stub({
    grounded: 'Bàn giao gồm ba bước.',
    expanded: 'Ba bước đó là chuẩn bị, kiểm thử và nghiệm thu.',
    keyPoints: [],
    usedSourceIds: ['S1'],
    missing: false,
    expandedUsedGeneralKnowledge: false
  })

  const seen: string[] = []
  const r = await ask(db, llm, 'quy trình bàn giao', SETTINGS, undefined, (p) => {
    if (p.grounded) seen.push(p.grounded)
  })

  assert.ok(llm.streamed, 'the streaming path must be used when progress is wanted')
  assert.ok(seen.length > 1, 'the answer should arrive in pieces, not one lump')
  // Each update extends the previous one; the text must never jump backwards.
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i]!.startsWith(seen[i - 1]!))
  assert.equal(seen.at(-1), 'Bàn giao gồm ba bước.')
  assert.equal(r.answer, 'Bàn giao gồm ba bước.')
  assert.ok(r.firstTokenMs !== null, 'time to first word must be recorded')
})

test('a fabricated citation is dropped, and that drags the expanded answer with it', async () => {
  const db = dbWith('Chính sách đổi trả trong 7 ngày.')
  // The model cites nothing real, yet claims the expanded answer is document
  // backed. Uncited content cannot be, so it must be labelled regardless.
  const llm = new Stub({
    grounded: 'Đổi trả trong 7 ngày.',
    expanded: 'Thông thường các đơn vị khác cho 30 ngày.',
    keyPoints: [],
    usedSourceIds: ['S7'],
    missing: false,
    expandedUsedGeneralKnowledge: false
  })

  const r = await ask(db, llm, 'chính sách đổi trả', SETTINGS)

  assert.deepEqual(r.usedSourceIds, [])
  assert.equal(r.usedGeneralKnowledge, true)
})

test('both answers survive sanitising with their own text intact', async () => {
  const db = dbWith('Gói Standard có 3 tài khoản.')
  const llm = new Stub({
    grounded: '  Gói Standard có 3 tài khoản.  ',
    expanded: '  Số tài khoản thường quyết định cách tính giá theo đầu người.  ',
    keyPoints: ['3 tài khoản'],
    usedSourceIds: ['S1'],
    missing: false,
    expandedUsedGeneralKnowledge: true,
    expandedNote: 'Cách tính giá theo đầu người là kiến thức chung.'
  })

  const r = await ask(db, llm, 'gói Standard có mấy tài khoản', SETTINGS)

  assert.equal(r.answer, 'Gói Standard có 3 tài khoản.')
  assert.equal(r.expanded, 'Số tài khoản thường quyết định cách tính giá theo đầu người.')
  assert.notEqual(r.answer, r.expanded, 'the two answers must stay separate')
  assert.equal(r.generalNote, 'Cách tính giá theo đầu người là kiến thức chung.')
})

test('retrieval sees the question and the hint, never the conversation', async () => {
  const db = dbWith('Bảo hành sản phẩm là 12 tháng.')
  const other = 'Thời tiết hôm nay đẹp, chúng ta đi ăn trưa ở quán phở.'
  const id = insertDocument(db, { name: 'chat.md', category: 'custom', source: null })
  insertChunks(db, id, chunkText(other))
  finishDocument(db, id, { text: other })
  // Proves the second document is findable, so its absence below means something.
  assert.equal(search(db, 'thời tiết quán phở').length, 1)
  const llm = new Stub({ grounded: 'x', expanded: '', keyPoints: [], usedSourceIds: [], missing: false })

  const r = await ask(db, llm, 'Tại sao vậy?', SETTINGS, undefined, undefined, {
    conversation: 'Họ: thời tiết hôm nay đẹp, đi ăn trưa ở quán phở không',
    retrievalHint: 'bảo hành sản phẩm bao lâu'
  })

  assert.ok(r.sources.length, 'the hint must reach retrieval')
  assert.ok(r.sources.every((s) => /Bảo hành/.test(s.text)), 'small talk in the conversation leaked into retrieval')
  assert.match(llm.seen!.user, /CONVERSATION SO FAR[\s\S]*quán phở[\s\S]*END CONVERSATION/)
})

test('the system prompt forbids taking owned facts from the conversation', async () => {
  const db = dbWith('Nội dung.')
  const llm = new Stub({ grounded: 'x', expanded: '', keyPoints: [], usedSourceIds: [], missing: false })
  await ask(db, llm, 'nội dung là gì', SETTINGS)
  assert.match(llm.seen!.system, /never a source of owned facts/)
  assert.doesNotMatch(llm.seen!.user, /CONVERSATION SO FAR/, 'no window, no block')
})

test('the chosen answer shape reaches the prompt', async () => {
  const db = dbWith('Nội dung.')
  const llm = new Stub({ grounded: 'x', expanded: '', keyPoints: [], usedSourceIds: [], missing: false })
  await ask(db, llm, 'nội dung là gì', { ...SETTINGS, answerShape: 'short' })
  assert.match(llm.seen!.user, /SHAPE: Short/)
  await ask(db, llm, 'nội dung là gì', { ...SETTINGS, answerShape: 'natural' })
  assert.doesNotMatch(llm.seen!.user, /SHAPE:/)
})

test('a rewrite carries the original text and the instruction', async () => {
  const llm = new Stub({ text: 'Bảo hành 12 tháng.' })
  const out = await rewrite(llm, ['test-model'], 'Sản phẩm này được bảo hành trong vòng 12 tháng.', 'shorter')
  assert.equal(out, 'Bảo hành 12 tháng.')
  assert.match(llm.seen!.user, /INSTRUCTION: Make it noticeably shorter/)
  assert.match(llm.seen!.user, /trong vòng 12 tháng/)
  assert.match(llm.seen!.system, /never WHAT is said/)
})

test('a rewrite that invents a number is refused', async () => {
  const llm = new Stub({ text: 'Bảo hành 24 tháng, giảm 10%.' })
  await assert.rejects(
    () => rewrite(llm, ['test-model'], 'Bảo hành 12 tháng.', 'formal'),
    /số liệu không có trong bản gốc \(24, 10\)/
  )
})

test('a rewrite with a broken or empty reply fails loudly', async () => {
  const broken: LlmProvider = {
    listModels: () => Promise.resolve([]),
    generate: () => Promise.resolve('nope'),
    generateStream: () => Promise.resolve('nope')
  }
  await assert.rejects(() => rewrite(broken, ['m'], 'Xin chào.', 'softer'), /JSON không hợp lệ/)
  await assert.rejects(() => rewrite(new Stub({ text: '  ' }), ['m'], 'Xin chào.', 'softer'), /trống/)
  await assert.rejects(() => rewrite(new Stub({ text: 'x' }), ['m'], '   ', 'softer'), /Không có gì/)
})

/** Fails with `kind` on the listed models, answers normally on the rest. */
class Flaky extends Stub {
  failOn: Set<string>
  kind: 'network' | 'timeout' | 'quota' | 'auth'
  models: string[] = []
  constructor(reply: unknown, failOn: string[], kind: Flaky['kind'] = 'network') {
    super(reply)
    // Each scenario starts with no model benched by an earlier test.
    benched.clear()
    this.failOn = new Set(failOn)
    this.kind = kind
  }
  override generate(req: GenerateRequest): Promise<string> {
    this.models.push(req.model)
    if (this.failOn.has(req.model)) return Promise.reject(new LlmError({ kind: this.kind, message: 'x' }))
    return super.generate(req)
  }
  override generateStream(req: GenerateRequest, onDelta: (c: string) => void): Promise<string> {
    this.models.push(req.model)
    if (this.failOn.has(req.model)) {
      onDelta('{"grounded":"half-written by the failing mo')
      return Promise.reject(new LlmError({ kind: this.kind, message: 'x' }))
    }
    return super.generateStream(req, onDelta)
  }
}

const OK = { grounded: 'Có.', expanded: '', keyPoints: [], usedSourceIds: [], missing: false }

test('an overloaded model hands over to the fallback, and the answer says so', async () => {
  const db = dbWith('Nội dung.')
  const llm = new Flaky(OK, ['test-model'])
  const seen: string[] = []
  const r = await ask(db, llm, 'nội dung là gì', { ...SETTINGS, fallbackModel: 'lite' }, undefined, (p) =>
    seen.push(p.grounded)
  )
  assert.deepEqual(llm.models, ['test-model', 'lite'])
  assert.equal(r.model, 'lite')
  assert.equal(r.fallbackFrom, 'test-model')
  assert.equal(r.answer, 'Có.')
  assert.ok(seen.at(-1) === 'Có.', 'the fallback must repaint from scratch, not append to the failed text')
})

test('an auth failure is shown, never routed around', async () => {
  const db = dbWith('Nội dung.')
  const llm = new Flaky(OK, ['test-model'], 'auth')
  await assert.rejects(() => ask(db, llm, 'nội dung là gì', { ...SETTINGS, fallbackModel: 'lite' }))
  assert.deepEqual(llm.models, ['test-model'], 'a bad key is the same key on every model')
})

test("the primary's used-up free quota hands over, and says why", async () => {
  const db = dbWith('Nội dung.')
  const llm = new Flaky(OK, ['test-model'], 'quota')
  const r = await ask(db, llm, 'nội dung là gì', { ...SETTINGS, fallbackModel: 'lite' })
  assert.equal(r.model, 'lite')
  assert.equal(r.fallbackReason, 'quota')
})

test('with a fallback waiting the primary is retried once, not three times', async () => {
  const db = dbWith('Nội dung.')
  const seen: (number | undefined)[] = []
  const llm = new Flaky(OK, ['test-model'])
  const orig = llm.generateStream.bind(llm)
  llm.generateStream = (req, cb) => {
    seen.push(req.retries)
    return orig(req, cb)
  }
  await ask(db, llm, 'nội dung là gì', { ...SETTINGS, fallbackModel: 'lite' }, undefined, () => {})
  assert.deepEqual(seen, [1, undefined], 'primary: 1 quick retry; fallback: provider default')
})

test('without a fallback the original failure surfaces unchanged', async () => {
  const db = dbWith('Nội dung.')
  const llm = new Flaky(OK, ['test-model'], 'timeout')
  await assert.rejects(
    () => ask(db, llm, 'nội dung là gì', SETTINGS),
    (e: unknown) => e instanceof LlmError && e.info.kind === 'timeout'
  )
})

test('a rewrite also falls back when its model is overloaded', async () => {
  const llm = new Flaky({ text: 'Xin chào anh.' }, ['main'])
  assert.equal(await rewrite(llm, ['main', 'lite'], 'Chào anh.', 'formal'), 'Xin chào anh.')
  assert.deepEqual(llm.models, ['main', 'lite'])
})

test('a primary that just failed is benched: the next question goes straight to the fallback', async () => {
  benched.clear()
  const db = dbWith('Nội dung.')
  const llm = new Flaky(OK, ['main'], 'timeout')
  const s = { ...SETTINGS, model: 'main', fallbackModel: 'lite' }

  await ask(db, llm, 'nội dung là gì', s)
  const r = await ask(db, llm, 'nội dung là gì', s)

  assert.deepEqual(llm.models, ['main', 'lite', 'lite'], 'the stalled model must not be re-paid on every question')
  assert.equal(r.fallbackFrom, 'main')
  assert.equal(r.fallbackReason, 'timeout', 'a benched answer still says why')
})

test('a benched primary comes back once its cooldown has passed', async () => {
  benched.clear()
  benched.set('main', { until: Date.now() - 1, reason: 'network' })
  const db = dbWith('Nội dung.')
  const llm = new Flaky(OK, [])
  const r = await ask(db, llm, 'nội dung là gì', { ...SETTINGS, model: 'main', fallbackModel: 'lite' })
  assert.equal(r.model, 'main')
  assert.equal(benched.has('main'), false, 'a success clears the bench')
})

test('without a fallback the bench is ignored and the primary is always tried', async () => {
  benched.clear()
  benched.set('main', { until: Date.now() + 60_000, reason: 'network' })
  const llm = new Flaky(OK, [])
  const r = await ask(dbWith('Nội dung.'), llm, 'nội dung là gì', { ...SETTINGS, model: 'main' })
  assert.equal(r.model, 'main')
  benched.clear()
})
