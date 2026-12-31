import { t as tr } from '../../shared/i18n.ts'
import type { LevelInfo, SttStatus, Turn } from '../../shared/types.ts'

interface Props {
  turns: Turn[]
  speaking: boolean
  status: SttStatus
  level: LevelInfo | null
  onAsk: (text: string) => void
}

const who = (s: Turn['speaker']): string =>
  s === 'system' ? tr('Them') : s === 'mic' ? tr('Me') : '…'

export default function Transcript({ turns, speaking, status, level, onAsk }: Props): React.JSX.Element {
  return (
    <div className="transcript">
      <div className="pane-head">
        <h2>{tr('Conversation')}</h2>
        <span className="muted small">
          {status.state === 'running'
            ? speaking
              ? tr('hearing speech… · {n}s of audio', { n: status.fedSeconds })
              : tr('ready · {model} · {n}s of audio', { model: status.model, n: status.fedSeconds })
            : status.state === 'loading'
              ? tr('loading model…')
              : status.state === 'error'
                ? tr('error')
                : tr('off')}
        </span>
      </div>

      {status.error && <div className="banner err small">{status.error}</div>}

      {/* What the voice detector sees, so "it does not hear me" is a number
          you can read instead of a guess. Green means it is over the bar. */}
      {status.state === 'running' && level && (
        <div className="vad small">
          <span className={level.rms >= level.open ? 'ok' : 'muted'}>
            {tr('level {n}', { n: level.rms.toFixed(3) })}
          </span>
          <span className="muted">{tr('needs {n}', { n: level.open.toFixed(3) })}</span>
          <span className="muted">{tr('background {n}', { n: level.noise.toFixed(3) })}</span>
          <div className="vadbar">
            <div className="vadfill" style={{ width: `${Math.min(100, (level.rms / Math.max(level.open * 2, 1e-6)) * 100)}%` }} />
            <div className="vadmark" style={{ left: '50%' }} />
          </div>
        </div>
      )}

      <div className="turns">
        {turns.map((t) => (
          <div key={t.id} className={`turn ${t.speaker} ${t.question ? 'q' : ''}`}>
            {/* Speaker is a guess from which source was louder, so it is only
                ever shown when one clearly dominated — otherwise "…". */}
            <span className="who">{who(t.speaker)}</span>
            <span className="text">{t.text}</span>
            {t.question && <span className="tag">{t.question.reason}</span>}
            <button className="mini" onClick={() => onAsk(t.text)} title={tr('Answer this line')}>
              {tr('Answer')}
            </button>
          </div>
        ))}
        {!turns.length && (
          <p className="muted small empty">
            {tr('Nothing heard yet. Start listening and speak, or join a call.')}
          </p>
        )}
      </div>
    </div>
  )
}
