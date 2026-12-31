import { t } from '../shared/i18n.ts'
import { DatabaseSync } from 'node:sqlite'

// Every statement in this app lives in this file. node:sqlite is still flagged
// experimental upstream; keeping the SQL in one place means swapping the driver
// later is a one-file change.

export type Db = DatabaseSync

const SCHEMA = `
CREATE TABLE IF NOT EXISTS documents (
  id         INTEGER PRIMARY KEY,
  name       TEXT    NOT NULL,
  category   TEXT    NOT NULL,
  source     TEXT,
  status     TEXT    NOT NULL,
  error      TEXT,
  text       TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- No separate chunks table: FTS5 stores the text itself. That costs a little
-- disk and saves a join plus the trigger set an external-content table needs.
-- remove_diacritics 2 is what lets "bao gia" find "Báo giá".
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
  text,
  doc_id UNINDEXED,
  ord    UNINDEXED,
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`

export function applySchema(db: Db): void {
  db.exec(SCHEMA)
}

export function openDb(file: string): Db {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  applySchema(db)
  return db
}

/* ---------- documents ---------- */

export function listDocuments(db: Db): unknown[] {
  return db
    .prepare(
      `SELECT d.id, d.name, d.category, d.source, d.status, d.error,
              d.created_at, d.updated_at,
              (SELECT COUNT(*) FROM chunks_fts WHERE doc_id = d.id) AS chunks
         FROM documents d
        ORDER BY d.updated_at DESC`
    )
    .all()
}

export function insertDocument(
  db: Db,
  doc: { name: string; category: string; source: string | null }
): number {
  const now = Date.now()
  const r = db
    .prepare(
      `INSERT INTO documents (name, category, source, status, created_at, updated_at)
       VALUES (?, ?, ?, 'processing', ?, ?)`
    )
    .run(doc.name, doc.category, doc.source, now, now)
  return Number(r.lastInsertRowid)
}

export function finishDocument(
  db: Db,
  id: number,
  result: { text: string } | { error: string }
): void {
  if ('error' in result) {
    db.prepare(`UPDATE documents SET status='error', error=?, updated_at=? WHERE id=?`).run(
      result.error,
      Date.now(),
      id
    )
  } else {
    db.prepare(
      `UPDATE documents SET status='ready', error=NULL, text=?, updated_at=? WHERE id=?`
    ).run(result.text, Date.now(), id)
  }
}

export function insertChunks(db: Db, docId: number, chunks: string[]): void {
  const stmt = db.prepare(`INSERT INTO chunks_fts (text, doc_id, ord) VALUES (?, ?, ?)`)
  db.exec('BEGIN')
  try {
    chunks.forEach((text, i) => stmt.run(text, docId, i))
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function deleteDocument(db: Db, id: number): void {
  db.exec('BEGIN')
  try {
    db.prepare(`DELETE FROM chunks_fts WHERE doc_id = ?`).run(id)
    db.prepare(`DELETE FROM documents WHERE id = ?`).run(id)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

/** Rename and/or recategorise. The text and its index are untouched. */
export function updateDocument(
  db: Db,
  id: number,
  patch: { name?: string; category?: string }
): void {
  const name = patch.name?.trim()
  if (patch.name !== undefined && !name) throw new Error(t('The document name cannot be empty.'))
  db.prepare(
    `UPDATE documents
        SET name = COALESCE(?, name),
            category = COALESCE(?, category),
            updated_at = ?
      WHERE id = ?`
  ).run(name ?? null, patch.category ?? null, Date.now(), id)
}

export function documentChunks(db: Db, docId: number): unknown[] {
  return db
    .prepare(`SELECT ord, text FROM chunks_fts WHERE doc_id = ? ORDER BY ord`)
    .all(docId)
}

/* ---------- settings ---------- */

export function getSetting(db: Db, key: string): string | null {
  const row = db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as
    | { value: string }
    | undefined
  return row?.value ?? null
}

export function setSetting(db: Db, key: string, value: string): void {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value)
}

/* ---------- usage ---------- */

/** Local calendar day, YYYY-MM-DD — the free tier resets daily, so do we. */
export const localDay = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Model calls made on `day`. Kept in settings so a restart does not zero it. */
export function usageOn(db: Db, day = localDay()): number {
  return Number(getSetting(db, `usage:${day}`) ?? 0)
}

export function countCall(db: Db, day = localDay()): number {
  const n = usageOn(db, day) + 1
  setSetting(db, `usage:${day}`, String(n))
  return n
}
