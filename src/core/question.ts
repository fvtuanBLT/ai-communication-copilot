import { t } from '../shared/i18n.ts'
import type { Turn } from '../shared/types.ts'

/**
 * Decides whether a finished transcript segment is something the user is
 * expected to answer.
 *
 * This is the valve on the whole app. Every true here costs a Gemini request,
 * and a free-tier day is spent in minutes if small talk triggers it. It is
 * deliberately conservative: a missed question costs one click on "Hỏi", a
 * false positive costs quota and puts a wrong suggestion on screen mid-call.
 */

const VI_WH = [
  'gì', 'sao', 'nào', 'đâu', 'ai', 'bao nhiêu', 'bao giờ', 'khi nào', 'thế nào',
  'tại sao', 'vì sao', 'làm sao', 'bằng cách nào', 'ra sao', 'mấy'
]

const EN_WH = ['what', 'why', 'how', 'when', 'where', 'who', 'which', 'whose']

const EN_AUX = [
  'can', 'could', 'would', 'will', 'do', 'does', 'did', 'is', 'are', 'was',
  'were', 'have', 'has', 'should', 'may', 'might'
]

/** Imperatives that are questions in disguise. "Tell me about yourself." */
const REQUESTS = [
  'tell me', 'walk me through', 'give me an example', 'explain', 'describe',
  'talk about', 'walk us through', 'let me know', 'i would like to know',
  'cho tôi biết', 'cho mình biết', 'giải thích', 'mô tả', 'kể', 'nói về',
  'cho ví dụ', 'ví dụ', 'bạn có thể', 'anh có thể', 'chị có thể', 'em có thể',
  'trình bày', 'chia sẻ', 'báo giá', 'cho xin'
]

/** Openers where the speaker is announcing their own next action. */
const SELF_LED = [
  'để tôi', 'để mình', 'để em', 'để anh', 'để chị', 'tôi sẽ', 'mình sẽ', 'em sẽ',
  'let me', 'i will', "i'll", 'i am going to', 'i can', 'allow me'
]

/** Vietnamese yes/no particles. "Bạn làm được không?" */
const VI_TAIL = ['không', 'chứ', 'chưa', 'hả', 'nhỉ', 'à', 'ạ', 'đúng không', 'phải không']

const fold = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')

export interface Detection {
  isQuestion: boolean
  /** Why it fired, shown in the UI so the behaviour is never a black box. */
  reason: string
  confidence: 'high' | 'medium'
}

const NO: Detection = { isQuestion: false, reason: '', confidence: 'medium' }

export function detectQuestion(raw: string): Detection {
  const text = raw.trim()
  if (!text) return NO

  // Too short to be a real question. "Vâng?" is a noise artefact far more
  // often than it is a request for an answer.
  const words = text.split(/\s+/)
  if (words.length < 3) return NO

  const flat = fold(text)
  const stripped = flat.replace(/[.!?,…]+$/g, '').trim()
  const last = stripped.split(/\s+/).slice(-2).join(' ')

  if (text.includes('?'))
    return { isQuestion: true, reason: t('Direct question'), confidence: 'high' }

  for (const w of VI_WH)
    if (new RegExp(`(^|\\s)${fold(w)}(\\s|$)`).test(stripped))
      return { isQuestion: true, reason: t('Question word: "{w}"', { w }), confidence: 'high' }

  for (const tail of VI_TAIL)
    if (last.endsWith(fold(tail)))
      return { isQuestion: true, reason: t('Ends like a question: "{w}"', { w: tail }), confidence: 'high' }

  const first = stripped.split(/\s+/)[0] ?? ''
  if (EN_WH.includes(first))
    return { isQuestion: true, reason: t('English question: "{w}"', { w: first }), confidence: 'high' }
  if (EN_AUX.includes(first))
    return { isQuestion: true, reason: t('Yes/no question: "{w}"', { w: first }), confidence: 'high' }

  // "Để tôi chia sẻ màn hình" / "Let me explain" announce what the speaker is
  // about to do. The request words are there, but nothing is being asked of
  // the user, so the REQUESTS rule must not fire on them.
  if (SELF_LED.some((p) => stripped.startsWith(fold(p)))) return NO

  // Word boundaries, never includes(). Substring matching makes "kể" (folded
  // to "ke") fire on the English word "makes" — the same trap that silently
  // broke retrieval ranking.
  for (const r of REQUESTS)
    if (new RegExp(`(^|\\s)${fold(r)}(\\s|$)`).test(stripped))
      return { isQuestion: true, reason: t('Asks for an explanation: "{w}"', { w: r }), confidence: 'medium' }

  return NO
}

/** An earlier suggestion, as the conversation window needs it. */
export interface PastAnswer {
  question: string
  answer: string
}

const WHO: Record<Turn['speaker'], string> = { system: 'Họ', mic: 'Tôi', unknown: '?' }

/**
 * The rolling window the model reads to understand what is being asked: the
 * latest transcript turns and the last few suggestions, newest kept first when
 * the budget runs out. It goes to the model only, never into retrieval — that
 * is what used to let a follow-up drag every earlier topic into the search.
 *
 * ponytail: hard character cap, no summarisation. Add a running summary when
 * calls run long enough that the cut drops context a question still needs.
 */
export function conversationWindow(
  turns: Turn[],
  past: PastAnswer[],
  current: string,
  maxChars = 1500
): string {
  // The question itself is sent separately; repeating it here is noise.
  const recent = turns.at(-1)?.text.trim() === current.trim() ? turns.slice(0, -1) : turns
  const lines: string[] = []
  let budget = maxChars

  const take = (line: string): boolean => {
    if (line.length > budget) return false
    budget -= line.length + 1
    lines.push(line)
    return true
  }

  // Suggestions first: they are what a follow-up most often refers to.
  for (const p of past.slice(0, 3)) {
    if (!p.answer.trim()) continue
    if (!take(`[Đã gợi ý] Hỏi: ${p.question.trim()} → Trả lời: ${p.answer.trim()}`)) break
  }
  const said: string[] = []
  for (const t of [...recent].reverse().slice(0, 8)) {
    const line = `${WHO[t.speaker]}: ${t.text.trim()}`
    if (line.length > budget) break
    budget -= line.length + 1
    said.unshift(line)
  }
  return [...said, ...lines].join('\n')
}

/** True when a question is short enough that it only makes sense as a follow-up. */
export function looksLikeFollowUp(text: string): boolean {
  const n = text.trim().split(/\s+/).length
  return n <= 6
}
