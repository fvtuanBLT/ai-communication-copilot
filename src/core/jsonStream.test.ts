import test from 'node:test'
import assert from 'node:assert/strict'
import { partialString } from './jsonStream.ts'

const grow = (full: string): string[] =>
  Array.from({ length: full.length + 1 }, (_, i) => full.slice(0, i))

test('text appears while the JSON is still open', () => {
  const b = '{"grounded":"Tôi có ba năm kinh ngh'
  assert.deepEqual(partialString(b, 'grounded'), {
    text: 'Tôi có ba năm kinh ngh',
    done: false
  })
})

test('the closing quote marks the value final', () => {
  const b = '{"grounded":"Xong rồi.","expanded":"'
  assert.deepEqual(partialString(b, 'grounded'), { text: 'Xong rồi.', done: true })
})

test('a field that has not arrived yields nothing, not a guess', () => {
  for (const b of ['', '{', '{"groun', '{"grounded"', '{"grounded":', '{"grounded": ']) {
    assert.deepEqual(partialString(b, 'grounded'), { text: '', done: false }, b)
  }
})

test('the second field is found after the first', () => {
  const b = '{"grounded":"Một.","expanded":"Hai và'
  assert.equal(partialString(b, 'expanded').text, 'Hai và')
  assert.equal(partialString(b, 'grounded').done, true)
})

test('escapes decode rather than reaching the screen raw', () => {
  const b = '{"grounded":"Anh ấy nói \\"ổn\\" rồi.\\nDòng hai.\\tTab."}'
  assert.equal(partialString(b, 'grounded').text, 'Anh ấy nói "ổn" rồi.\nDòng hai.\tTab.')
})

test('a half-arrived escape is withheld instead of leaking a backslash', () => {
  // The dangerous case: emitting now would put a stray \ in front of the user.
  assert.deepEqual(partialString('{"grounded":"Giá là 5\\', 'grounded'), {
    text: 'Giá là 5',
    done: false
  })
  assert.equal(partialString('{"grounded":"xin ch\\u00e', 'grounded').text, 'xin ch')
})

test('a complete \\u escape decodes', () => {
  assert.equal(partialString('{"grounded":"xin ch\\u00e0o"}', 'grounded').text, 'xin chào')
})

test('growing the buffer one character at a time never goes backwards', () => {
  const full = '{"grounded":"Câu \\"trích\\" và\\nxuống dòng","expanded":"Sau"}'
  let last = ''
  for (const prefix of grow(full)) {
    const { text } = partialString(prefix, 'grounded')
    assert.ok(
      text.startsWith(last) || last.startsWith(text),
      `output jumped: "${last}" -> "${text}"`
    )
    if (text.length > last.length) last = text
    assert.ok(!text.endsWith('\\'), `leaked a dangling escape at: ${prefix}`)
  }
  assert.equal(partialString(full, 'grounded').text, 'Câu "trích" và\nxuống dòng')
})

test('the final buffer agrees with JSON.parse', () => {
  const obj = {
    grounded: 'Có dấu: ăn, ổn, "trích dẫn", xuống\ndòng',
    expanded: 'Phần hai'
  }
  const s = JSON.stringify(obj)
  assert.equal(partialString(s, 'grounded').text, obj.grounded)
  assert.equal(partialString(s, 'expanded').text, obj.expanded)
})

test('an invalid escape stops output instead of inventing characters', () => {
  assert.equal(partialString('{"grounded":"bad \\x escape"}', 'grounded').text, 'bad ')
})
