import type { Db } from '../main/db.ts'
import type { Category, Source } from '../shared/types.ts'

// Trimmed for latency. Time to the first word scales with how much the model
// has to read before it can start writing, and the first word is what the user
// is waiting on mid-conversation. Coverage re-ranking already puts the best
// chunks first, so the tail was mostly paying for itself in delay.
const MAX_CHUNKS = 5
const MAX_CHARS = 3500
/** Keep hits scoring at least this fraction of the best hit. */
const RELEVANCE_RATIO = 0.45
/** Pull extra rows from FTS5 so the coverage re-rank has something to work with. */
const CANDIDATE_FACTOR = 4

/**
 * Hoisted out of a question, these match nearly every chunk and drown the
 * signal terms. Measured, not guessed: without this list, "bảo mật api key"
 * ranked a paragraph about sending audio above the section actually titled
 * "BẢO MẬT API KEY", because the filler words outnumbered the real ones.
 * Diacritics are stripped here to match what the tokenizer does.
 */
const STOPWORDS = new Set(
  `của là như có không được và với cho từ thì mà này nào đó để ra lên xuống trong ngoài
   trên dưới khi nếu bởi vì nên hay hoặc cũng vẫn còn chỉ mới đã sẽ đang bị bao
   nhiêu thế những các một hai gì sao đâu ai tôi bạn chúng mình họ nó anh em
   làm cần phải nữa hơn rất quá lại về theo tại ấy kia đây cách
   a an and are as at be but by do does for from has have how in is it its of on or
   that the this to was what when where which who why will with you your me my we our`
    .split(/\s+/)
    .filter(Boolean)
)

/**
 * Turn free text into a safe FTS5 MATCH expression.
 *
 * Raw user input cannot go near MATCH: ", *, :, ^, -, (, ) and the bare words
 * AND / OR / NOT / NEAR are all FTS5 syntax, so an innocent question like
 * `what's the "premium" rate?` throws a syntax error instead of searching.
 * Splitting on anything that is not a letter or digit strips every operator,
 * then each term is quoted as a literal. Diacritics stay in — the tokenizer
 * folds both sides of the comparison.
 */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
}

/** Content words of a question, in the folded form the index stores. */
export function queryTerms(raw: string): string[] {
  const all = raw
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1)
  if (!all.length) return []
  // Stopwords are matched on the ACCENTED token. Folding first would eat
  // "bảo" as the filler "bao (nhiêu)" and lose the subject of the question.
  const kept = all.filter((t) => !STOPWORDS.has(t))
  // A question made entirely of filler still deserves a search over nothing.
  return [...new Set((kept.length ? kept : all).map(fold))]
}

export function buildMatchQuery(raw: string): string | null {
  const terms = queryTerms(raw)
  return terms.length ? terms.map((t) => `"${t}"`).join(' OR ') : null
}

interface Row {
  text: string
  doc_id: number
  ord: number
  score: number
  snippet: string
  name: string
  category: string
}

export function search(
  db: Db,
  question: string,
  limit = MAX_CHUNKS,
  priority: readonly string[] = []
): Source[] {
  const terms = queryTerms(question)
  const match = buildMatchQuery(question)
  if (!match) return []

  const rows = db
    .prepare(
      `SELECT f.text,
              f.doc_id,
              f.ord,
              bm25(chunks_fts) AS score,
              snippet(chunks_fts, 0, '«', '»', '…', 14) AS snippet,
              d.name,
              d.category
         FROM chunks_fts f
         JOIN documents d ON d.id = f.doc_id
        WHERE chunks_fts MATCH ?
          AND d.status = 'ready'
        ORDER BY score
        LIMIT ?`
    )
    .all(match, limit * CANDIDATE_FACTOR) as unknown as Row[]

  // bm25 scores each term independently, so a chunk saying "API" ten times
  // outranks one that actually contains every word of the question. Rank by how
  // many DISTINCT query terms a chunk covers first, bm25 only to break ties.
  // Token-set membership, not substring: `includes('mat')` also fires on "mắt"
  // and "mặt", `includes('api')` on "rapid". That inflated every chunk to full
  // coverage, the ranks all tied, and this re-rank silently did nothing.
  const scored = rows.map((r) => {
    const hay = new Set(fold(r.text).split(/[^\p{L}\p{N}]+/u))
    return { r, cover: terms.filter((t) => hay.has(t)).length }
  })
  // A mode nudges its own categories up, but only as a tie-break within the
  // same coverage tier — never enough to promote an irrelevant chunk.
  const pri = new Set(priority)
  scored.sort(
    (a, b) =>
      b.cover - a.cover ||
      Number(pri.has(b.r.category)) - Number(pri.has(a.r.category)) ||
      a.r.score - b.r.score
  )

  // ponytail: coverage floor is a heuristic, not a relevance model. Revisit if
  // embeddings ever land — but prefer "not found" over a confident wrong chunk.
  const bestCover = scored[0]?.cover ?? 0
  const minCover = Math.max(terms.length >= 3 ? 2 : 1, Math.ceil(bestCover * 0.6))
  const floor = (scored[0]?.r.score ?? 0) * RELEVANCE_RATIO

  const out: Source[] = []
  let budget = MAX_CHARS
  for (const { r, cover } of scored) {
    if (out.length >= limit) break
    if (cover < minCover) break
    if (r.score > floor) break
    if (budget - r.text.length < 0 && out.length) break
    budget -= r.text.length
    out.push({
      id: `S${out.length + 1}`,
      docId: Number(r.doc_id),
      docName: r.name,
      category: r.category as Category,
      ord: Number(r.ord),
      text: r.text,
      snippet: r.snippet,
      score: r.score
    })
  }
  return out
}
