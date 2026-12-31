import { useState } from 'react'
import { t } from '../../shared/i18n.ts'
import type { Msg } from '../../shared/i18n.ts'
import { REWRITE_IDS, REWRITE_LABELS } from '../../shared/types.ts'
import type { ErrKind, QaEntry, RewriteId, Source } from '../../shared/types.ts'
import { api, must } from './api.ts'

interface Props {
  entry: QaEntry
  /** A rewrite is a model call; the caller refreshes the quota counter. */
  onUsage: () => void
}

const WHY: Partial<Record<ErrKind, Msg>> & { network: Msg } = {
  network: 'is overloaded or unreachable',
  timeout: 'did not respond in time',
  quota: 'has used up today’s free quota'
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
      {done ? t('Copied') : t('Copy')}
    </button>
  )
}

export default function Answer({ entry, onUsage }: Props): React.JSX.Element {
  const [openSource, setOpenSource] = useState<string | null>(null)
  // Rewrites stack: each one rewords what is on screen now. The original is
  // never lost — "Original" brings it back.
  const [variant, setVariant] = useState<{ text: string; label: Msg } | null>(null)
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
            ? t('writing…')
            : r
              ? `${r.firstTokenMs !== null ? `${t('{s}s to first word', { s: (r.firstTokenMs / 1000).toFixed(1) })} · ` : ''}${(r.ms / 1000).toFixed(1)}s`
              : ''}
        </span>
      </header>

      {entry.error && <div className="banner err small">{entry.error}</div>}

      {r?.fallbackFrom && (
        <div className="banner info small">
          {t('{from} {why}. The fallback model {model} answered this one.', {
            from: r.fallbackFrom,
            why: t(WHY[r.fallbackReason ?? 'network'] ?? WHY.network),
            model: r.model
          })}
        </div>
      )}

      {r?.missing && (
        <div className="banner warn small">
          {t('Your documents do not have enough information for this.')}
          {r.missingNote && <div>{r.missingNote}</div>}
        </div>
      )}

      {(grounded || entry.state === 'streaming') && (
        <section className="slot">
          <div className="slot-head">
            <b>{t('Say this')}</b>
            <span className="muted small">
              {variant ? t('rewritten · {label}', { label: t(variant.label) }) : t('from your documents only')}
            </span>
            {variant && (
              <button className="mini" onClick={() => setVariant(null)}>
                {t('Original')}
              </button>
            )}
            <Copy text={grounded} />
          </div>
          <div className={`answer speak ${rewriting ? 'pending' : ''}`}>
            {grounded}
            {entry.state === 'streaming' && !r && <span className="caret" />}
          </div>
          {r && grounded && (
            <div className="rewrites" role="group" aria-label={t('Rewrite the answer')}>
              {REWRITE_IDS.map((id) => (
                <button
                  key={id}
                  className="chip"
                  disabled={rewriting !== null}
                  onClick={() => reword(id)}
                >
                  {rewriting === id ? t('Rewriting…') : t(REWRITE_LABELS[id])}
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
            <b>{t('More detail')}</b>
            <span className="muted small">{t('broader context')}</span>
            <Copy text={expanded} />
          </div>
          <div className="answer sub">{expanded}</div>
          {r?.usedGeneralKnowledge && (
            <div className="banner info small">
              {t('Includes the AI’s general knowledge, not from your documents.')}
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
              <b>{s.id}</b> {s.docName} · {t('part {n}', { n: s.ord + 1 })}
              <span className="snip">{s.snippet.replace(/\s+/g, ' ')}</span>
            </button>
          ))}
          {shown && <pre className="chunk">{shown.text}</pre>}
        </div>
      )}
    </article>
  )
}
