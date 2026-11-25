import { describe, expect, it } from 'vitest'
import { syntaxLines } from '../intentflow/syntax'

describe('full-file syntax tokens', () => {
  it('preserves Go raw strings and multiline comments across lines', () => {
    const code = 'package p\nvar x = `hello\nworld`\n/* comment\ncontinued */'
    const lines = syntaxLines(code, 'a.go')
    expect(lines[2].some((s) => s.cls === 'tok-string')).toBe(true)
    expect(lines[4].some((s) => s.cls === 'tok-comment')).toBe(true)
  })
  it('keeps unicode/entity offsets and treats source HTML as text', () => {
    const code = `const x = '<script>苹果 & pear</script>'`
    const spans = syntaxLines(code, 'a.ts')[0]
    expect(
      spans
        .filter((s) => s.cls === 'tok-string')
        .map((s) => code.slice(s.start, s.end))
        .join(''),
    ).toContain('<script>苹果 & pear</script>')
  })
  it.each(['ts', 'tsx', 'js', 'go', 'rs', 'py', 'json', 'yaml', 'css', 'sh'])(
    'supports %s and safely clips spans to each line',
    (ext) => {
      const code = '/* hello */\nconst x = "text"\n42'
      syntaxLines(code, `a.${ext}`).forEach((spans, line) =>
        spans.forEach((s) => {
          expect(s.start).toBeGreaterThanOrEqual(0)
          expect(s.end).toBeLessThanOrEqual(code.split('\n')[line].length)
        }),
      )
    },
  )
  it('renders unknown formats as plain text', () => expect(syntaxLines('hello', 'a.unknown')).toEqual([]))
})
