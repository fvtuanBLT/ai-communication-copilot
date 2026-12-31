import { t } from '../shared/i18n.ts'
import type { Db } from '../main/db.ts'
import type { LlmProvider } from '../providers/llm.ts'
import { LlmError } from '../providers/llm.ts'
import type { AnswerResult, AskContext, ErrKind, RewriteId, Settings } from '../shared/types.ts'
import { search } from './retrieval.ts'
import {
  RESPONSE_SCHEMA,
  REWRITE_SCHEMA,
  REWRITE_SYSTEM,
  buildRewritePrompt,
  buildUserPrompt,
  systemFor
} from './prompt.ts'
import { getMode } from './modes.ts'
import { partialString } from './jsonStream.ts'

interface Raw {
  grounded?: unknown
  keyPoints?: unknown
  usedSourceIds?: unknown
  missing?: unknown
  missingNote?: unknown
  expanded?: unknown
  expandedUsedGeneralKnowledge?: unknown
  expandedNote?: unknown
}

const strArray = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/**
 * Failures a different model can plausibly fix: overload, network, a stall,
 * and the primary's own free-tier quota — on the free tier each model has its
 * own allowance, so another free model is a real answer to "this one is used
 * up". Auth and bad config are the user's to fix, not to route around. The
 * switch is always labelled in the UI and only ever goes to the model the user
 * chose as fallback; nothing here can move to a paid tier.
 */
const SWITCHABLE: ReadonlySet<ErrKind> = new Set(['network', 'timeout', 'quota'])

/** With a fallback waiting, one quick retry of the primary, not three. */
const PRIMARY_RETRIES_WITH_FALLBACK = 1

interface Routed<T> {
  value: T
  model: string
  fallbackFrom: string | null
  fallbackReason: ErrKind | null
}

/**
 * A primary that just stalled, overloaded or ran out stays benched for a
 * while, so the next question goes straight to the fallback instead of
 * re-paying the 8s stall. Measured 2026-11-17: without this, every question
 * after the first waited out a hung gemini-3.8-flash (9.4s to first word);
 * the fallback alone answers in ~1.6s.
 *
 * ponytail: one fixed cooldown for every failure kind, in memory. A daily
 * quota really lasts until the reset; a restart or the cooldown simply tries
 * the primary again, which costs one failed call.
 */
const BENCH_MS = 5 * 60_000
export const benched = new Map<string, { until: number; reason: ErrKind }>()

/**
 * Runs `call` on the primary model, then once on the fallback if the primary
 * failed in a way another model can fix. A cancel is never retried.
 */
async function withFallback<T>(
  models: readonly string[],
  signal: AbortSignal | undefined,
  call: (model: string, retries: number | undefined) => Promise<T>
): Promise<Routed<T>> {
  const [primary, fallback] = models
  const hasFallback = !!fallback && fallback !== primary
  const viaFallback = async (reason: ErrKind): Promise<Routed<T>> => ({
    value: await call(fallback!, undefined),
    model: fallback!,
    fallbackFrom: primary!,
    fallbackReason: reason
  })

  const bench = benched.get(primary!)
  if (hasFallback && bench && bench.until > Date.now()) return viaFallback(bench.reason)

  try {
    const value = await call(primary!, hasFallback ? PRIMARY_RETRIES_WITH_FALLBACK : undefined)
    benched.delete(primary!)
    return { value, model: primary!, fallbackFrom: null, fallbackReason: null }
  } catch (e) {
    if (!hasFallback || signal?.aborted || !(e instanceof LlmError) || !SWITCHABLE.has(e.info.kind))
      throw e
    benched.set(primary!, { until: Date.now() + BENCH_MS, reason: e.info.kind })
    return viaFallback(e.info.kind)
  }
}

/** Text emitted while the model is still writing. */
export interface Progress {
  grounded: string
  expanded: string
}

export async function ask(
  db: Db,
  llm: LlmProvider,
  question: string,
  settings: Settings,
  signal?: AbortSignal,
  onProgress?: (p: Progress) => void,
  ctx: AskContext = {}
): Promise<AnswerResult> {
  const started = Date.now()
  let firstTokenAt: number | null = null

  const q = question.trim()
  if (!q) throw new LlmError({ kind: 'config', message: t('No question entered.') })
  if (!settings.model)
    throw new LlmError({ kind: 'config', message: t('No model selected in Settings.') })

  // An empty result is not a dead end. The model still answers from general
  // knowledge — flagged — and only reports `missing` when the question actually
  // needed a fact that belongs to the user.
  const mode = getMode(settings.mode)
  // Retrieval sees the question, plus — for a bare follow-up — the question it
  // refers to. Never the whole conversation: that pulled every earlier topic
  // into the search and crowded out what was actually being asked.
  const query = ctx.retrievalHint?.trim() ? `${q} ${ctx.retrievalHint.trim()}` : q
  const sources = search(db, query, undefined, mode.priority)

  const req = {
    system: systemFor(mode),
    user: buildUserPrompt(q, sources, {
      language: settings.answerLanguage,
      shape: settings.answerShape,
      conversation: ctx.conversation
    }),
    schema: RESPONSE_SCHEMA,
    signal
  }

  const generate = async (model: string, retries: number | undefined): Promise<string> => {
    // Measured from the original start, so a fallback's latency includes the
    // time lost on the model that failed.
    firstTokenAt = null
    if (!onProgress) {
      const out = await llm.generate({ ...req, model, retries })
      firstTokenAt = Date.now()
      return out
    }
    // Fresh per attempt, so a fallback never paints over a half-written answer
    // from the model that failed.
    let buffer = ''
    return llm.generateStream({ ...req, model, retries }, (chunk) => {
      if (firstTokenAt === null) firstTokenAt = Date.now()
      buffer += chunk
      // Decoded straight out of the half-finished JSON, so the answer the user
      // has to say is readable before the second one has been written.
      onProgress({
        grounded: partialString(buffer, 'grounded').text,
        expanded: partialString(buffer, 'expanded').text
      })
    })
  }

  const used = await withFallback([settings.model, settings.fallbackModel], signal, generate)
  const text = used.value

  let raw: Raw
  try {
    raw = JSON.parse(text) as Raw
  } catch {
    throw new LlmError({ kind: 'internal', message: t('Gemini returned invalid JSON.') })
  }

  const known = new Set(sources.map((s) => s.id))
  // Drop ids the model invented — a citation pointing at nothing is worse than
  // no citation.
  const cited = strArray(raw.usedSourceIds).filter((id) => known.has(id))

  return {
    answer: str(raw.grounded),
    expanded: str(raw.expanded),
    keyPoints: strArray(raw.keyPoints),
    usedSourceIds: cited,
    missing: raw.missing === true,
    missingNote: str(raw.missingNote) || null,
    // Nothing cited means the expanded answer cannot have come from the
    // documents — mark it regardless of what the model claimed about itself.
    usedGeneralKnowledge: raw.expandedUsedGeneralKnowledge === true || !cited.length,
    generalNote: str(raw.expandedNote) || null,
    sources,
    model: used.model,
    fallbackFrom: used.fallbackFrom,
    fallbackReason: used.fallbackReason,
    mode: mode.id,
    ms: Date.now() - started,
    firstTokenMs: firstTokenAt === null ? null : firstTokenAt - started
  }
}

/** Digits as they appear, so "24/7" or "1.500" survive a reword unchanged. */
const numbers = (s: string): string[] => s.match(/\d+(?:[.,]\d+)*/g) ?? []

/**
 * Rewords a suggestion. Rewrites change wording, never facts — and the one
 * kind of fact a reword can silently invent is a number, so any number not in
 * the original is treated as a fabrication and the rewrite is refused.
 */
export async function rewrite(
  llm: LlmProvider,
  models: readonly string[],
  text: string,
  id: RewriteId,
  signal?: AbortSignal
): Promise<string> {
  const original = text.trim()
  if (!original) throw new LlmError({ kind: 'config', message: t('Nothing to rewrite.') })
  if (!models[0]) throw new LlmError({ kind: 'config', message: t('No model selected in Settings.') })

  const { value: raw } = await withFallback(models, signal, (model, retries) =>
    llm.generate({
      model,
      retries,
      system: REWRITE_SYSTEM,
      user: buildRewritePrompt(original, id),
      schema: REWRITE_SCHEMA,
      signal
    })
  )

  let out: string
  try {
    out = str((JSON.parse(raw) as { text?: unknown }).text)
  } catch {
    throw new LlmError({ kind: 'internal', message: t('Gemini returned invalid JSON.') })
  }
  if (!out) throw new LlmError({ kind: 'internal', message: t('The rewrite came back empty.') })

  const allowed = new Set(numbers(original))
  const invented = numbers(out).filter((n) => !allowed.has(n))
  if (invented.length)
    throw new LlmError({
      kind: 'internal',
      message: t('Rewrite blocked: it contains figures that are not in the original ({list}).', {
        list: invented.join(', ')
      })
    })
  return out
}
