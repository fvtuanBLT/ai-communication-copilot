import test from 'node:test'
import assert from 'node:assert/strict'
import { conversationWindow, detectQuestion, looksLikeFollowUp } from './question.ts'
import type { Turn } from '../shared/types.ts'

const fires = (s: string): boolean => detectQuestion(s).isQuestion

test('real questions are caught, in both languages', () => {
  for (const q of [
    'Bạn có thể kể về một dự án gần đây không?',
    'Tại sao bạn muốn làm ở công ty chúng tôi',
    'Giá gói này bao nhiêu vậy',
    'Khi nào thì bàn giao được',
    'Anh làm được việc này chứ',
    'Tell me about yourself.',
    'What happens if the deadline changes',
    'Could you explain the pricing',
    'How do you handle disagreement in a team'
  ])
    assert.ok(fires(q), `missed: ${q}`)
})

test('ordinary statements do not spend a request', () => {
  // Every false positive here is a wasted Gemini call and a wrong suggestion
  // on screen in the middle of a call.
  for (const s of [
    'Tôi đã làm ở đó khoảng ba năm',
    'Chúng tôi sẽ gửi hợp đồng vào thứ hai',
    'Vâng, đúng rồi',
    'Okay, that makes sense',
    'I worked on the backend team for two years',
    'Cảm ơn bạn rất nhiều',
    'Để tôi chia sẻ màn hình'
  ])
    assert.equal(fires(s), false, `false positive: ${s}`)
})

test('fragments too short to be a question are ignored', () => {
  // VAD emits these constantly between sentences.
  for (const s of ['Dạ', 'Vâng ạ', 'Ừ', 'Okay', 'Hmm', '', '   ']) assert.equal(fires(s), false, s)
})

test('a question mark alone is enough', () => {
  const d = detectQuestion('Anh thấy phương án này ổn không?')
  assert.ok(d.isQuestion)
  assert.equal(d.confidence, 'high')
})

test('"bảo" is not mistaken for the question word "bao nhiêu"', () => {
  // The diacritic-folding collision that already bit retrieval once.
  assert.equal(fires('Chúng tôi rất bảo mật thông tin khách hàng'), false)
  assert.ok(fires('Cái này giá bao nhiêu'))
})

test('detection explains itself', () => {
  // The reason is shown in the UI; silent magic is not debuggable mid-call.
  assert.match(detectQuestion('Tại sao lại chọn cách đó').reason, /Question word/)
  assert.match(detectQuestion('Tell me about your experience').reason, /Asks for an explanation/)
})

test('short follow-ups are recognised as needing context', () => {
  assert.ok(looksLikeFollowUp('Tại sao?'))
  assert.ok(looksLikeFollowUp('And after that'))
  assert.equal(
    looksLikeFollowUp('Bạn có thể giải thích chi tiết hơn về kiến trúc hệ thống đó không'),
    false
  )
})

const turn = (id: number, speaker: Turn['speaker'], text: string): Turn => ({
  id, speaker, text, t0: 0, t1: 1, at: 0, question: null
})

test('the conversation window labels speakers and carries earlier suggestions', () => {
  const turns = [turn(1, 'system', 'Bạn dùng công nghệ gì?'), turn(2, 'mic', 'Chủ yếu là TypeScript.')]
  const w = conversationWindow(turns, [{ question: 'Bạn dùng công nghệ gì?', answer: 'Tôi dùng TypeScript.' }], 'Tại sao?')
  assert.match(w, /Họ: Bạn dùng công nghệ gì\?/)
  assert.match(w, /Tôi: Chủ yếu là TypeScript\./)
  assert.match(w, /\[Đã gợi ý\].*Tôi dùng TypeScript\./)
})

test('the conversation window does not repeat the question being asked', () => {
  const turns = [turn(1, 'system', 'Xin chào'), turn(2, 'system', 'Giá bao nhiêu?')]
  const w = conversationWindow(turns, [], 'Giá bao nhiêu?')
  assert.doesNotMatch(w, /Giá bao nhiêu/)
})

test('the conversation window keeps the newest turns when the budget runs out', () => {
  const turns = Array.from({ length: 8 }, (_, i) => turn(i, 'system', `câu số ${i} ${'x'.repeat(40)}`))
  const w = conversationWindow(turns, [], 'hỏi gì đó', 160)
  assert.ok(w.length <= 160, `over budget: ${w.length}`)
  assert.match(w, /câu số 7/)
  assert.doesNotMatch(w, /câu số 0/)
})

test('with no history the window is empty', () => {
  assert.equal(conversationWindow([], [], 'Giá bao nhiêu?'), '')
})

test('announcing your own next action is not a question', () => {
  // The request words are present, but nothing is being asked of the user.
  for (const s of [
    'Để tôi chia sẻ màn hình',
    'Để mình giải thích phần này trước',
    'Let me explain how that works',
    "I'll describe the architecture quickly"
  ])
    assert.equal(fires(s), false, `false positive: ${s}`)
})

test('a self-led opener still yields to a real question inside it', () => {
  assert.ok(fires('Để tôi hỏi lại, giá gói này bao nhiêu'))
})
