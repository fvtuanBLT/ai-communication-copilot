import { useCallback, useEffect, useRef, useState } from 'react'
import { PUSH } from '../../shared/types.ts'
import type { LevelInfo, Settings, SttEvent, SttStatus, Turn } from '../../shared/types.ts'
import { api, must } from './api.ts'
import { detectQuestion } from '../../core/question.ts'
import type { Capture } from './audio/capture.ts'

const IDLE: SttStatus = { state: 'stopped', model: '', error: null, fedSeconds: 0 }

/**
 * Wait this long after a question before answering, in case the speaker adds a
 * qualifier. 900ms was chosen before anything could cancel work in flight;
 * now a newer question aborts the older request in `ipc.ts` and `askSeq` in
 * App.tsx discards its result, so the extra 650ms bought nothing but delay.
 */
const SETTLE_MS = 250

export interface Realtime {
  turns: Turn[]
  speaking: boolean
  status: SttStatus
  level: LevelInfo | null
  clear: () => void
}

export function useRealtime(
  settings: Settings | null,
  engine: Capture | null,
  onQuestion: (question: string) => void
): Realtime {
  const [turns, setTurns] = useState<Turn[]>([])
  const [speaking, setSpeaking] = useState(false)
  const [status, setStatus] = useState<SttStatus>(IDLE)
  const [level, setLevel] = useState<LevelInfo | null>(null)

  const nextId = useRef(1)
  const pending = useRef<number | null>(null)

  // Latest settings and callback held in refs, so the STT subscription is not
  // torn down and rebuilt on every keystroke in Settings.
  const cfg = useRef(settings)
  cfg.current = settings
  const ask = useRef(onQuestion)
  ask.current = onQuestion

  useEffect(() => {
    const handler = (ev: SttEvent): void => {
      if (ev.type === 'status') return setStatus(ev.status)
      if (ev.type === 'speech') return setSpeaking(ev.active)
      if (ev.type === 'level') return setLevel({ rms: ev.rms, noise: ev.noise, open: ev.open })
      if (ev.type === 'error') return setStatus((s) => ({ ...s, error: ev.message }))
      if (ev.type !== 'final') return

      const detection = detectQuestion(ev.text)
      const turn: Turn = {
        id: nextId.current++,
        speaker: engine?.attribute(ev.t0, ev.t1) ?? 'unknown',
        text: ev.text,
        t0: ev.t0,
        t1: ev.t1,
        at: Date.now(),
        question: detection.isQuestion
          ? { reason: detection.reason, confidence: detection.confidence }
          : null
      }
      setTurns((t) => [...t.slice(-199), turn])

      if (!detection.isQuestion || !cfg.current?.autoAnswer) return
      // Our own voice is not a question to answer. Only skipped when
      // attribution was confident; 'unknown' still gets answered.
      if (turn.speaker === 'mic') return

      // A newer question supersedes an older one that has not fired yet.
      if (pending.current !== null) window.clearTimeout(pending.current)
      pending.current = window.setTimeout(() => {
        pending.current = null
        // Just the question. The conversation around it travels separately
        // (App builds it), so retrieval is never fed the whole transcript.
        ask.current(turn.text)
      }, SETTLE_MS)
    }

    const off = api.on(PUSH.stt, handler as unknown as () => void)
    return () => {
      off()
      if (pending.current !== null) window.clearTimeout(pending.current)
    }
  }, [engine])

  const clear = useCallback(() => setTurns([]), [])

  return { turns, speaking, status, level, clear }
}

export const startStt = (): Promise<SttStatus> => must(api.sttStart())
export const stopStt = (): Promise<SttStatus> => must(api.sttStop())
