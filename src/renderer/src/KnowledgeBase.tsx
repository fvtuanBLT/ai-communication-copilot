import { useCallback, useEffect, useState } from 'react'
import { CATEGORIES, CATEGORY_LABELS } from '../../shared/types.ts'
import type { Category, DocumentRow } from '../../shared/types.ts'
import { api, must } from './api.ts'

const ACCEPT = /\.(pdf|docx|txt|md|csv)$/i

function DocItem({
  doc,
  onChanged,
  onError
}: {
  doc: DocumentRow
  onChanged: () => void
  onError: (msg: string) => void
}): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(doc.name)

  const save = (patch: { name?: string; category?: string }): void => {
    void must(api.docsUpdate(doc.id, patch))
      .then(onChanged)
      .catch((e) => onError(String(e)))
  }

  const commit = (): void => {
    setEditing(false)
    if (name.trim() && name.trim() !== doc.name) save({ name: name.trim() })
    else setName(doc.name)
  }

  return (
    <li className={doc.status}>
      <div className="doc-main">
        {editing ? (
          <input
            className="rename"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit()
              if (e.key === 'Escape') {
                setName(doc.name)
                setEditing(false)
              }
            }}
          />
        ) : (
          <span
            className="name"
            title={`${doc.source ?? doc.name}\nBấm đúp để đổi tên`}
            onDoubleClick={() => setEditing(true)}
          >
            {doc.name}
          </span>
        )}
        <div className="doc-meta">
          <select
            className="cat"
            value={doc.category}
            title="Đổi danh mục"
            onChange={(e) => save({ category: e.target.value })}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <span className="muted small">
            {doc.status === 'ready'
              ? `${doc.chunks} đoạn`
              : doc.status === 'processing'
                ? 'đang xử lý…'
                : 'lỗi'}
          </span>
        </div>
        {doc.error && <span className="err small">{doc.error}</span>}
      </div>
      <button
        className="x"
        title="Xóa tài liệu"
        onClick={() => {
          if (!window.confirm(`Xóa "${doc.name}" khỏi kho tri thức?`)) return
          void must(api.docsDelete(doc.id))
            .then(onChanged)
            .catch((e) => onError(String(e)))
        }}
      >
        ×
      </button>
    </li>
  )
}

export default function KnowledgeBase(): React.JSX.Element {
  const [docs, setDocs] = useState<DocumentRow[]>([])
  const [category, setCategory] = useState<Category>('personal-profile')
  const [error, setError] = useState<string | null>(null)
  const [paste, setPaste] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [pasteName, setPasteName] = useState('')
  const [dragging, setDragging] = useState(false)

  const refresh = useCallback(async () => {
    try {
      setDocs(await must(api.docsList()))
    } catch (e) {
      setError(String(e))
    }
  }, [])

  useEffect(() => void refresh(), [refresh])

  // Documents land as 'processing' and flip to 'ready' once chunked; poll only
  // while something is actually in flight.
  useEffect(() => {
    if (!docs.some((d) => d.status === 'processing')) return
    const t = setInterval(() => void refresh(), 700)
    return () => clearInterval(t)
  }, [docs, refresh])

  const run = (p: Promise<unknown>): void => {
    setError(null)
    void p.then(refresh).catch((e) => setError(String(e)))
  }

  function drop(e: React.DragEvent): void {
    e.preventDefault()
    setDragging(false)
    const files = [...e.dataTransfer.files]
    const paths = files.filter((f) => ACCEPT.test(f.name)).map((f) => api.pathForFile(f))
    const skipped = files.length - paths.length
    if (paths.length) run(must(api.docsAddPaths(paths, category)))
    if (skipped) setError(`Bỏ qua ${skipped} file không hỗ trợ. Chỉ nhận PDF, DOCX, TXT, MD, CSV.`)
  }

  return (
    <aside
      className={dragging ? 'dropping' : ''}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)
      }}
      onDrop={drop}
    >
      <div className="pane-head">
        <h2>Kho tri thức</h2>
        <span className="muted">{docs.length}</span>
      </div>

      <label className="field">
        <span className="muted small">Nạp vào danh mục</span>
        <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </label>

      <div className="row">
        <button onClick={() => run(must(api.docsAddFiles(category)))}>Chọn file…</button>
        <button onClick={() => setPaste(!paste)}>{paste ? 'Đóng' : 'Dán text'}</button>
      </div>

      <p className="dropzone small">
        {dragging ? 'Thả file vào đây' : 'Hoặc kéo PDF, DOCX, TXT, MD, CSV vào khung này'}
      </p>

      {paste && (
        <div className="paste">
          <input
            placeholder="Tên ghi chú"
            value={pasteName}
            onChange={(e) => setPasteName(e.target.value)}
          />
          <textarea
            rows={6}
            placeholder="Dán nội dung vào đây…"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
          <button
            disabled={!pasteText.trim()}
            onClick={() =>
              run(
                must(api.docsAddText(pasteName.trim() || 'Ghi chú', pasteText, category)).then(() => {
                  setPaste(false)
                  setPasteText('')
                  setPasteName('')
                })
              )
            }
          >
            Nạp ghi chú
          </button>
        </div>
      )}

      {error && <div className="banner err small">{error}</div>}

      <ul className="docs">
        {docs.map((d) => (
          <DocItem key={`${d.id}:${d.name}`} doc={d} onChanged={() => void refresh()} onError={setError} />
        ))}
        {!docs.length && (
          <li className="muted empty">Chưa có tài liệu. Nạp CV, bảng giá hoặc ghi chú để AI trả lời đúng về bạn.</li>
        )}
      </ul>
    </aside>
  )
}
