import type { LevelInfo, SttStatus, Turn } from '../../shared/types.ts'

interface Props {
  turns: Turn[]
  speaking: boolean
  status: SttStatus
  level: LevelInfo | null
  onAsk: (text: string) => void
}

const WHO: Record<string, string> = { system: 'Họ', mic: 'Tôi', unknown: '…' }

export default function Transcript({ turns, speaking, status, level, onAsk }: Props): React.JSX.Element {
  return (
    <div className="transcript">
      <div className="pane-head">
        <h2>Hội thoại</h2>
        <span className="muted small">
          {status.state === 'running'
            ? speaking
              ? `đang nghe… · ${status.fedSeconds}s âm thanh`
              : `sẵn sàng · ${status.model} · ${status.fedSeconds}s âm thanh`
            : status.state === 'loading'
              ? 'đang nạp model…'
              : status.state === 'error'
                ? 'lỗi'
                : 'tắt'}
        </span>
      </div>

      {status.error && <div className="banner err small">{status.error}</div>}

      {/* What the voice detector sees, so "it does not hear me" is a number
          you can read instead of a guess. Green means it is over the bar. */}
      {status.state === 'running' && level && (
        <div className="vad small">
          <span className={level.rms >= level.open ? 'ok' : 'muted'}>
            mức {level.rms.toFixed(3)}
          </span>
          <span className="muted">cần vượt {level.open.toFixed(3)}</span>
          <span className="muted">ồn nền {level.noise.toFixed(3)}</span>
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
            <span className="who">{WHO[t.speaker]}</span>
            <span className="text">{t.text}</span>
            {t.question && <span className="tag">{t.question.reason}</span>}
            <button className="mini" onClick={() => onAsk(t.text)} title="Trả lời câu này">
              Trả lời
            </button>
          </div>
        ))}
        {!turns.length && (
          <p className="muted small empty">
            Chưa nghe được gì. Bật thu âm rồi nói, hoặc mở một cuộc họp.
          </p>
        )}
      </div>
    </div>
  )
}
