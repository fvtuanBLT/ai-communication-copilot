import { t } from '../shared/i18n.ts'
import { GoogleGenAI } from '@google/genai'
import type { GenerateRequest, LlmProvider } from './llm.ts'
import { LlmError } from './llm.ts'
import type { ErrKind } from '../shared/types.ts'

const TIMEOUT_MS = 30_000
/**
 * No bytes for this long means the model has stalled, not that it is thinking.
 * Measured 2026-11-17: Flash-Lite first word at ~1.6s, Flash historically
 * 2.1-4.0s, while a stalled gemini-3.8-flash sent nothing for 45s. Waiting the
 * full 30s for a dead request is what made the first answer take 38s.
 */
const STALL_MS = 8_000
// 3 tries at 700/1400/2800ms ≈ 5s of backoff. Enough to ride out a brief
// overload; past that, in a live conversation the user needs the failure
// surfaced, not a longer wait.
const RETRIES = 3
const BACKOFF_MS = 700

function statusOf(e: unknown): number {
  const s = (e as { status?: unknown })?.status
  return typeof s === 'number' ? s : 0
}

export function classify(e: unknown): { kind: ErrKind; message: string; retryable: boolean } {
  const raw = e instanceof Error ? e.message : String(e)
  const status = statusOf(e)

  if (e instanceof DOMException && e.name === 'TimeoutError')
    return { kind: 'timeout', message: t('Gemini did not respond within 30 seconds.'), retryable: false }
  if (e instanceof DOMException && e.name === 'AbortError')
    return { kind: 'timeout', message: t('Request cancelled.'), retryable: false }

  if (status === 401 || status === 403 || /API[_ ]?key|UNAUTHENTICATED|PERMISSION_DENIED/i.test(raw))
    return { kind: 'auth', message: t('The API key is invalid or has no permission.'), retryable: false }

  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    // Per-day exhaustion will not clear by retrying; per-minute throttling will.
    const daily = /per ?day|daily|PerDay/i.test(raw)
    return {
      kind: 'quota',
      message: daily
        ? t(
            'Today’s free Gemini quota is used up. It resets at midnight Pacific Time. Listening and transcription keep working; only new answers have to wait.'
          )
        : t('Rate limited. Wait about a minute and ask again.'),
      retryable: !daily
    }
  }

  if (status === 404 || /not found|NOT_FOUND/i.test(raw))
    return { kind: 'config', message: t('This model cannot be used: {raw}', { raw }), retryable: false }

  // 503 is Google's "model is overloaded", not a fault on this side. It is the
  // most common transient failure on the free tier and it clears on its own.
  if (status === 503 || /UNAVAILABLE|overloaded/i.test(raw))
    return {
      kind: 'network',
      message:
        t(
          'The model is overloaded on Google’s side (503). Retries did not help. Ask again in a few seconds, or pick another model in Settings.'
        ),
      retryable: true
    }

  if (status >= 500)
    return { kind: 'network', message: t('Gemini server error ({status}).', { status }), retryable: true }

  // "Incomplete JSON segment at the end" is the SDK finding the HTTP stream
  // cut mid-message — seen live on 2026-11-17. A dropped connection, not a bad
  // answer, so it is retried and may hand over to the fallback.
  if (/fetch failed|ENOTFOUND|ECONNRESET|ETIMEDOUT|network|Incomplete JSON segment|terminated/i.test(raw))
    return { kind: 'network', message: t('Cannot reach Gemini. Check the network.'), retryable: true }

  return { kind: 'internal', message: raw, retryable: false }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** `gemini-3.8-flash` -> 3.08, `gemini-2.5-flash` -> 2.05. 0 when unversioned. */
export function modelVersion(id: string): number {
  const m = /(\d+)\.(\d+)/.exec(id)
  return m ? Number(m[1]) + Number(m[2]) / 100 : 0
}

/**
 * Newest first. ListModels still returns models that are closed to new accounts
 * — asking for one comes back 404 "no longer available to new users" — and the
 * API gives no flag to filter them. Alphabetical order put 2.5 above 3.8 and
 * picked a dead model by default; version order puts the live ones on top.
 */
export function byVersionDesc(a: string, b: string): number {
  return modelVersion(b) - modelVersion(a) || a.localeCompare(b)
}

export class GeminiProvider implements LlmProvider {
  private ai: GoogleGenAI

  constructor(apiKey: string) {
    this.ai = new GoogleGenAI({ apiKey })
  }

  async listModels(): Promise<string[]> {
    try {
      const out: string[] = []
      for await (const m of await this.ai.models.list()) {
        const actions = (m as { supportedActions?: string[] }).supportedActions
        if (actions && !actions.includes('generateContent')) continue
        if (m.name) out.push(m.name.replace(/^models\//, ''))
      }
      return out.sort(byVersionDesc)
    } catch (e) {
      const c = classify(e)
      throw new LlmError({ kind: c.kind, message: c.message })
    }
  }

  generate(req: GenerateRequest): Promise<string> {
    return this.run(req, null)
  }

  generateStream(req: GenerateRequest, onDelta: (chunk: string) => void): Promise<string> {
    return this.run(req, onDelta)
  }

  private async run(req: GenerateRequest, onDelta: ((c: string) => void) | null): Promise<string> {
    let last: { kind: ErrKind; message: string } | null = null

    const retries = req.retries ?? RETRIES
    for (let attempt = 0; attempt <= retries; attempt++) {
      const total = AbortSignal.timeout(TIMEOUT_MS)
      // Re-armed on every chunk, so a slow but live stream is never cut.
      const stall = new AbortController()
      let timer = setTimeout(() => stall.abort(), STALL_MS)
      const alive = (): void => {
        clearTimeout(timer)
        timer = setTimeout(() => stall.abort(), STALL_MS)
      }
      const signal = AbortSignal.any(
        [req.signal, total, stall.signal].filter((s): s is AbortSignal => !!s)
      )
      const config = {
        systemInstruction: req.system,
        responseMimeType: 'application/json',
        responseSchema: req.schema as never,
        temperature: 0.4,
        // No thinkingConfig, on purpose. `thinkingBudget: 0` once cut first-word
        // time from 4.0s to 2.1s, but re-measured 2026-11-17 it made every
        // model on this account (3.5 / 3.7 / 3.8 Flash) hang until the timeout,
        // even for "say hello"; `thinkingLevel: 'low'` hung the same way and
        // 'minimal' is rejected outright. Without it the same requests answered
        // in ~2s. Re-measure before adding it back.
        abortSignal: signal
      }

      try {
        if (!onDelta) {
          const res = await this.ai.models.generateContent({
            model: req.model,
            contents: req.user,
            config
          })
          const text = res.text
          if (!text) throw new Error(t('Gemini returned an empty response.'))
          return text
        }

        const stream = await this.ai.models.generateContentStream({
          model: req.model,
          contents: req.user,
          config
        })

        let full = ''
        for await (const chunk of stream) {
          alive()
          const piece = chunk.text
          if (!piece) continue
          full += piece
          onDelta(piece)
        }
        if (!full) throw new Error(t('Gemini returned an empty response.'))
        return full
      } catch (e) {
        // A cancel from the caller is intent, not failure — never retry it.
        if (req.signal?.aborted) throw new LlmError({ kind: 'timeout', message: t('Request cancelled.') })
        // The SDK reports its own timeout as a plain AbortError, which used to
        // read as "cancelled" and was never surfaced as a timeout. Not retried:
        // four 30s waits mid-call is two minutes of nothing. The caller's
        // fallback model is the better second attempt.
        const c =
          total.aborted || stall.signal.aborted
            ? {
                kind: 'timeout' as const,
                message: total.aborted
                  ? t('Gemini did not respond within 30 seconds.')
                  : t('Gemini sent nothing for {s} seconds. The model is stalled.', { s: STALL_MS / 1000 }),
                retryable: false
              }
            : classify(e)
        last = { kind: c.kind, message: c.message }
        if (!c.retryable || attempt === retries) break
        await sleep(BACKOFF_MS * 2 ** attempt)
      } finally {
        clearTimeout(timer)
      }
    }
    throw new LlmError(last ?? { kind: 'internal', message: t('Unknown error.') })
  }
}
