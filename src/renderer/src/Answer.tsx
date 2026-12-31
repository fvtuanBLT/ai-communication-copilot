import { useState } from 'react'
import { REWRITE_IDS, REWRITE_LABELS } from '../../shared/types.ts'
import type { ErrKind, QaEntry, RewriteId, Source } from '../../shared/types.ts'
import { api, must } from './api.ts'

interface Props {
  entry: QaEntry
  /** A rewrite is a model call; the caller refreshes the quota counter. */
  onUsage: () => void
}

const WHY: Partial<Record<ErrKind, string>> & { network: string } = {
  network: 'đang quá tải hoặc mất kết nối',
  timeout: 'không phản hồi kịp',
  quota: 'đã hết hạn mức miễn phí hôm nay'
}

function Copy({ text }: { text: string }): React.JSX.Element {
  const [done, setDone] = useState(false)
  return (
    <button
      className="mini"
      disabled={!text}
      onClick={() => {
        void navigator.clipboard.writeText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1200)
      }}
    >
      {done ? 'Đã chép' : 'Chép'}
    </button>
  )
}

export default function Answer({ entry, onUsage }: Props): React.JSX.Element {
  const [openSource, setOpenSource] = useState<string | null>(null)
  // Rewrites stack: each one rewords what is on screen now. The original is
  // never lost — "Bản gốc" brings it back.
  const [variant, setVariant] = useState<{ text: string; label: string } | null>(null)
  const [rewriting, setRewriting] = useState<RewriteId | null>(null)
  const [rwError, setRwError] = useState<string | null>(null)
  const r = entry.result

  // While streaming, show the partially decoded text; once the result lands,
  // show the validated version.
  const original = r ? r.answer : entry.grounded
  const grounded = variant?.text ?? original

  function reword(id: RewriteId): void {
    setRewriting(id)
    setRwError(null)
    void must(api.rewrite(grounded, id))
      .then((text) => setVariant({ text, label: REWRITE_LABELS[id] }))
      .catch((e) => setRwError(e instanceof Error ? e.message : String(e)))
      .finally(() => {
        setRewriting(null)
        onUsage()
      })
  }
  const expanded = r ? r.expanded : entry.expanded
  const shown: Source | undefined = r?.sources.find((s) => s.id === openSource)

  return (
    <article className={`qa ${entry.state}`}>
      <header className="qa-head">
        <span className="q">{entry.question}</span>
        <span className="muted small">
          {entry.state === 'streaming'
            ? 'đang soạn…'
            : r
              ? `${r.firstTokenMs !== null ? `${(r.firstTokenMs / 1000).toFixed(1)}s đầu · ` : ''}${(r.ms / 1000).toFixed(1)}s`
              : ''}
        </span>
      </header>

      {entry.error && <div className="banner err small">{entry.error}</div>}

      {r?.fallbackFrom && (
        <div className="banner info small">
          {r.fallbackFrom} {WHY[r.fallbackReason ?? 'network'] ?? WHY.network}. Câu này do model dự phòng{' '}
          {r.model} trả lời.
        </div>
      )}

      {r?.missing && (
        <div className="banner warn small">
          Chưa tìm thấy đủ thông tin trong tài liệu của bạn.
          {r.missingNote && <div>{r.missingNote}</div>}
        </div>
      )}

      {(grounded || entry.state === 'streaming') && (
        <section className="slot">
          <div className="slot-head">
            <b>Nói ngay</b>
            <span className="muted small">
              {variant ? `bản viết lại · ${variant.label}` : 'chỉ từ tài liệu của bạn'}
            </span>
            {variant && (
              <button className="mini" onClick={() => setVariant(null)}>
                Bản gốc
              </button>
            )}
            <Copy text={grounded} />
          </div>
          <div className={`answer speak ${rewriting ? 'pending' : ''}`}>
            {grounded}
            {entry.state === 'streaming' && !r && <span className="caret" />}
          </div>
          {r && grounded && (
            <div className="rewrites" role="group" aria-label="Viết lại câu trả lời">
              {REWRITE_IDS.map((id) => (
                <button
                  key={id}
                  className="chip"
                  disabled={rewriting !== null}
                  onClick={() => reword(id)}
                >
                  {rewriting === id ? 'Đang viết…' : REWRITE_LABELS[id]}
                </button>
              ))}
            </div>
          )}
          {rwError && <div className="banner err small">{rwError}</div>}
          {r && r.keyPoints.length > 0 && (
            <ul className="points">
              {r.keyPoints.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {expanded && (
        <section className="slot wide">
          <div className="slot-head">
            <b>Mở rộng</b>
            <span className="muted small">rộng hơn về chủ đề</span>
            <Copy text={expanded} />
          </div>
          <div className="answer sub">{expanded}</div>
          {r?.usedGeneralKnowledge && (
            <div className="banner info small">
              Có dùng kiến thức chung của AI, không lấy từ tài liệu của bạn.
              {r.generalNote && <div>{r.generalNote}</div>}
            </div>
          )}
        </section>
      )}

      {r && r.sources.length > 0 && (
        <div className="sources">
          {r.sources.map((s) => (
            <button
              key={s.id}
              className={`src ${r.usedSourceIds.includes(s.id) ? 'used' : ''}`}
              onClick={() => setOpenSource(openSource === s.id ? null : s.id)}
            >
              <b>{s.id}</b> {s.docName} · đoạn {s.ord + 1}
              <span className="snip">{s.snippet.replace(/\s+/g, ' ')}</span>
            </button>
          ))}
          {shown && <pre className="chunk">{shown.text}</pre>}
        </div>
      )}
    </article>
  )
}
