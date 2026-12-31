import { useCallback, useEffect, useRef, useState } from 'react'
import { ANSWER_SHAPES, IDLE_CAPTURE, MAX_QA_ENTRIES, PUSH, SHAPE_LABELS } from '../../shared/types.ts'
import type { AnswerShape, AskContext, CaptureState, QaEntry, Settings, Turn } from '../../shared/types.ts'
import { api, must } from './api.ts'
import Settings_ from './Settings.tsx'
import CapturePanel, { ConsentGate } from './Capture.tsx'
import Answer from './Answer.tsx'
import Transcript from './Transcript.tsx'
import KnowledgeBase from './KnowledgeBase.tsx'
import { useRealtime } from './useRealtime.ts'
import { MODES } from '../../core/modes.ts'
import { conversationWindow, looksLikeFollowUp } from '../../core/question.ts'
import type { Capture as Engine } from './audio/capture.ts'

/**
 * What the model should know about the conversation when `q` is asked. The
 * window goes to the model; retrieval only gets the previous question, and only
 * for a bare follow-up ("Tại sao?") that cannot be searched on its own.
 */
function contextFor(q: string, turns: Turn[], entries: QaEntry[]): AskContext {
  const past = entries
    .filter((e) => e.state === 'done' && e.result)
    .map((e) => ({ question: e.question, answer: e.result!.answer }))
  return {
    conversation: conversationWindow(turns, past, q),
    retrievalHint: looksLikeFollowUp(q) ? (past[0]?.question ?? '') : ''
  }
}

export default function App(): React.JSX.Element {
  const [question, setQuestion] = useState('')
  const questionRef = useRef('')
  questionRef.current = question
  const askSeq = useRef(0)
  const entryId = useRef(0)
  const [entries, setEntries] = useState<QaEntry[]>([])
  const entriesRef = useRef<QaEntry[]>([])
  entriesRef.current = entries
  const [busy, setBusy] = useState(false)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [capture, setCapture] = useState<CaptureState>(IDLE_CAPTURE)
  const [engine, setEngine] = useState<Engine | null>(null)
  const [elapsed, setElapsed] = useState('')
  const [usage, setUsage] = useState(0)
  const [compact, setCompact] = useState(false)

  const refreshUsage = useCallback(() => {
    // Free tier is a daily allowance; the count is the difference between
    // "it stopped working" and "I used it up".
    void must(api.usage())
      .then((u) => setUsage(u.calls))
      .catch(() => {})
  }, [])

  const realtime = useRealtime(settings, engine, (q) => {
    setQuestion(q)
    void run(q)
  })
  const turnsRef = useRef<Turn[]>([])
  turnsRef.current = realtime.turns

  // Partial text from the model, decoded out of the half-written JSON in main.
  useEffect(() => {
    return api.on(PUSH.answer, ((p: { id: number; grounded: string; expanded: string }) =>
      setEntries((list) =>
        list.map((e) =>
          e.id === p.id && e.state === 'streaming'
            ? { ...e, grounded: p.grounded, expanded: p.expanded }
            : e
        )
      )) as never)
  }, [])

  // Main owns the window; the hotkey can flip compact without the renderer
  // asking, so the layout follows whatever main reports.
  useEffect(() => api.on(PUSH.compact, ((on: boolean) => setCompact(on)) as never), [])

  useEffect(() => {
    void must(api.settingsGet()).then(setSettings).catch(() => {})
    refreshUsage()
  }, [refreshUsage])

  useEffect(() => {
    if (!capture.running || !capture.startedAt) return setElapsed('')
    const started = capture.startedAt
    const tick = (): void => {
      const s = Math.floor((Date.now() - started) / 1000)
      setElapsed(`${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`)
    }
    tick()
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [capture.running, capture.startedAt])

  const run = useCallback(async (override?: string): Promise<void> => {
    const q = (override ?? questionRef.current).trim()
    if (!q) return

    // A newer question deliberately aborts the one in flight. Only the latest
    // call may touch the UI, or the superseded request's "Yêu cầu đã bị hủy"
    // lands on top of the answer the newer one just produced.
    const seq = ++askSeq.current
    const id = ++entryId.current
    // Built before the new entry is added, so the window holds what came before.
    const ctx = contextFor(q, turnsRef.current, entriesRef.current)

    setEntries((list) =>
      [
        {
          id,
          question: q,
          at: Date.now(),
          state: 'streaming' as const,
          grounded: '',
          expanded: '',
          result: null,
          error: null
        },
        ...list
      ].slice(0, MAX_QA_ENTRIES)
    )
    setBusy(true)

    const patch = (fn: (e: QaEntry) => QaEntry): void =>
      setEntries((list) => list.map((e) => (e.id === id ? fn(e) : e)))

    try {
      const answer = await must(api.ask(q, id, ctx))
      if (seq !== askSeq.current) return
      patch((e) => ({ ...e, state: 'done', result: answer }))
    } catch (e) {
      if (seq !== askSeq.current) return
      patch((x) => ({
        ...x,
        state: 'error',
        error: e instanceof Error ? e.message : String(e)
      }))
    } finally {
      if (seq === askSeq.current) setBusy(false)
      refreshUsage()
    }
  }, [refreshUsage])

  const toggleCompact = (): void => {
    void must(api.windowCompact(!compact)).then(setCompact).catch(() => {})
  }

  const setShape = (shape: AnswerShape): void => {
    void must(api.settingsSet({ answerShape: shape })).then(setSettings)
  }

  return (
    <div className={`app ${compact ? 'compact' : ''}`}>
      <header>
        {/* Always on screen, whatever is scrolled, compact or not. You should
            never have to hunt for whether this thing is listening. */}
        <span className={`rec ${capture.running ? 'live' : ''}`}>
          <span className={`dot ${capture.running ? 'live' : ''}`} />
          {capture.running ? `Đang nghe ${elapsed}` : 'Không thu âm'}
        </span>

        <strong className="brand">AI Communication Copilot</strong>

        <select
          className="mode full-only"
          value={settings?.mode ?? 'general'}
          onChange={(e) =>
            void must(api.settingsSet({ mode: e.target.value })).then(setSettings)
          }
          title="Chế độ giao tiếp"
        >
          {MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>

        <div className="seg full-only" role="radiogroup" aria-label="Kiểu trả lời">
          {ANSWER_SHAPES.map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={(settings?.answerShape ?? 'natural') === s}
              className={(settings?.answerShape ?? 'natural') === s ? 'on' : ''}
              onClick={() => setShape(s)}
            >
              {SHAPE_LABELS[s]}
            </button>
          ))}
        </div>

        <span className="spacer" />
        <span className="muted small full-only" title="Model đang dùng">
          {settings?.model || 'chưa chọn model'}
        </span>
        <button
          onClick={toggleCompact}
          title="Cửa sổ nhỏ nổi trên cuộc gọi (Ctrl+Alt+C)"
        >
          {compact ? 'Mở rộng' : 'Thu gọn'}
        </button>
        <button className="full-only" onClick={() => setShowSettings(true)}>
          Settings
        </button>
      </header>

      <main>
        <KnowledgeBase />

        <section>
          {settings && (
            <CapturePanel
              settings={settings}
              onChange={setSettings}
              onCaptureState={setCapture}
              onEngine={setEngine}
            />
          )}

          <Transcript
            turns={realtime.turns}
            speaking={realtime.speaking}
            status={realtime.status}
            level={realtime.level}
            onAsk={(t) => {
              setQuestion(t)
              void run(t)
            }}
          />

          <div className="ask">
            <textarea
              rows={3}
              placeholder="Họ vừa hỏi gì? (Ctrl+Enter để gửi)"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void run()
              }}
            />
            <button className="primary" onClick={() => void run()} disabled={busy}>
              {busy ? 'Đang nghĩ…' : 'Hỏi'}
            </button>
          </div>

          {entries.length > 0 && (
            <div className="qa-head-row">
              <h2>Câu trả lời</h2>
              <span className="muted small">{usage} lượt gọi API hôm nay</span>
              <button className="mini" onClick={() => setEntries([])}>
                Xóa hết
              </button>
            </div>
          )}

          {/* Newest first: during a call you must never have to scroll to find
              what was just said. */}
          <div className="qa-list">
            {entries.map((e) => (
              <Answer key={e.id} entry={e} onUsage={refreshUsage} />
            ))}
            {compact && !entries.length && (
              <p className="muted small empty">Gợi ý sẽ hiện ở đây khi có người đặt câu hỏi.</p>
            )}
          </div>
        </section>
      </main>

      {showSettings && settings && (
        <Settings_
          settings={settings}
          onChange={setSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      {settings && !settings.consentAccepted && (
        <ConsentGate
          onAccept={() => void must(api.settingsSet({ consentAccepted: true })).then(setSettings)}
        />
      )}
    </div>
  )
}
