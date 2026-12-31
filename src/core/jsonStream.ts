/**
 * Pulls one string field out of JSON that is still arriving.
 *
 * The model streams a JSON object; we want the first answer on screen before
 * the closing brace exists. `JSON.parse` cannot help — the text is not valid
 * JSON yet — so this walks the raw buffer, finds the field, and decodes as far
 * as it can.
 *
 * It is deliberately strict about where it stops. A half-decoded escape or a
 * string whose end has not arrived yet must not leak a stray backslash onto
 * the screen, so the scanner only emits characters it has fully resolved.
 */

const ESCAPES: Record<string, string> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t'
}

export interface Partial {
  /** Everything decoded so far. '' when the field has not started. */
  text: string
  /** True once the closing quote has arrived — this value will not grow. */
  done: boolean
}

export function partialString(buffer: string, field: string): Partial {
  const key = `"${field}"`
  const at = buffer.indexOf(key)
  if (at === -1) return { text: '', done: false }

  // Walk past the key, its colon, and any whitespace, to the opening quote.
  let i = at + key.length
  while (i < buffer.length && /[\s:]/.test(buffer[i]!)) i++
  if (buffer[i] !== '"') return { text: '', done: false }
  i++

  let out = ''
  while (i < buffer.length) {
    const c = buffer[i]!

    if (c === '"') return { text: out, done: true }

    if (c !== '\\') {
      out += c
      i++
      continue
    }

    // An escape needs its following character, and \u needs four more. If they
    // have not arrived, stop here rather than guessing.
    const next = buffer[i + 1]
    if (next === undefined) break

    if (next === 'u') {
      const hex = buffer.slice(i + 2, i + 6)
      if (hex.length < 4 || !/^[0-9a-fA-F]{4}$/.test(hex)) break
      out += String.fromCharCode(parseInt(hex, 16))
      i += 6
      continue
    }

    const mapped = ESCAPES[next]
    if (mapped === undefined) break // not valid JSON; refuse to invent output
    out += mapped
    i += 2
  }

  return { text: out, done: false }
}
