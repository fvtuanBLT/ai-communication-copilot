import { t } from '../shared/i18n.ts'
import { readFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type { Db } from './db.ts'
import { finishDocument, insertChunks, insertDocument } from './db.ts'

const TARGET = 1000
const OVERLAP = 150

/**
 * Last ~OVERLAP characters, snapped forward to a word boundary. Slicing blind
 * leaves chunks starting mid-word ("iêng tư."), which reads as corruption in
 * the sources panel and wastes a token on a fragment the model cannot use.
 */
function tail(s: string): string {
  const cut = s.slice(-OVERLAP)
  const space = cut.search(/\s/)
  return space === -1 ? cut : cut.slice(space + 1)
}

/**
 * Split on paragraph boundaries, packing up to ~TARGET chars, carrying OVERLAP
 * chars of tail into the next chunk so a sentence straddling a boundary is
 * still findable. A paragraph longer than TARGET is hard-split rather than
 * dropped.
 */
export function chunkText(raw: string): string[] {
  const text = raw.replace(/\r\n/g, '\n').trim()
  if (!text) return []

  const paras: string[] = []
  for (const p of text.split(/\n\s*\n/)) {
    const t = p.trim()
    if (!t) continue
    if (t.length <= TARGET) {
      paras.push(t)
      continue
    }
    for (let i = 0; i < t.length; i += TARGET) paras.push(t.slice(i, i + TARGET))
  }

  const chunks: string[] = []
  let buf = ''
  for (const p of paras) {
    if (buf && buf.length + p.length + 2 > TARGET) {
      chunks.push(buf)
      buf = tail(buf) + '\n\n' + p
    } else {
      buf = buf ? buf + '\n\n' + p : p
    }
  }
  if (buf.trim()) chunks.push(buf)
  return chunks
}

/** Heavy parsers load only when a file of that type actually shows up. */
export async function extractText(path: string): Promise<string> {
  const ext = extname(path).toLowerCase()
  if (ext === '.pdf') {
    const { extractText: pdfText, getDocumentProxy } = await import('unpdf')
    const buf = await readFile(path)
    const pdf = await getDocumentProxy(new Uint8Array(buf))
    const { text } = await pdfText(pdf, { mergePages: true })
    return text
  }
  if (ext === '.docx') {
    const mammoth = (await import('mammoth')).default
    const { value } = await mammoth.extractRawText({ path })
    return value
  }
  // .txt .md .csv and anything else plain
  return readFile(path, 'utf8')
}

async function store(
  db: Db,
  meta: { name: string; category: string; source: string | null },
  produce: () => Promise<string>
): Promise<number> {
  const id = insertDocument(db, meta)
  try {
    const text = await produce()
    const chunks = chunkText(text)
    if (!chunks.length) throw new Error(t('No text could be extracted from this document.'))
    insertChunks(db, id, chunks)
    finishDocument(db, id, { text })
  } catch (e) {
    finishDocument(db, id, { error: e instanceof Error ? e.message : String(e) })
  }
  return id
}

export function ingestFile(db: Db, path: string, category: string): Promise<number> {
  return store(db, { name: basename(path), category, source: path }, () => extractText(path))
}

export function ingestText(
  db: Db,
  name: string,
  text: string,
  category: string
): Promise<number> {
  return store(db, { name, category, source: null }, async () => text)
}
