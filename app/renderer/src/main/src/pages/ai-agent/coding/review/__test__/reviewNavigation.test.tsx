import { describe, expect, it, vi } from 'vitest'
vi.mock('../CodingReviewPreview.module.scss', () => ({
  default: { 'tok-string': 'tok-string', inlineAdded: 'inlineAdded', symbolMatch: 'symbolMatch' },
}))
import { fireEvent, render } from '@testing-library/react'
import { inlineDiff, inlineMarks } from '../intentflow/inlineDiff'
import { reviewRows, reviewSplitRows } from '../model'
import { searchFileSymbols, symbolRanges } from '../symbolSearch'
import { ReviewCode } from '../ReviewCode'

const exact = { caseSensitive: true, wholeWord: true }
const pieces = (text: string, ranges: { start: number; end: number }[]) =>
  ranges.map(({ start, end }) => text.slice(start, end))

describe('word-level diff emphasis', () => {
  it('emphasizes apple and pear without emphasizing I like', () => {
    const marks = inlineDiff('I like apple', 'I like pear')
    expect(pieces('I like apple', marks.before)).toEqual(['apple'])
    expect(pieces('I like pear', marks.after)).toEqual(['pear'])
  })
  it('pairs content rather than row offsets when another line is inserted ahead of replacements', () => {
    const rows = reviewRows({
      path: 'config',
      before: 'title: "Old value"\nlevel: high',
      after: 'mode: "code"\ntitle: "New value"\nlevel: low',
    })
    const pairs = reviewSplitRows(rows)
    expect(pairs.map(({ before, after }) => [before?.before, after?.after])).toEqual([
      [undefined, 1],
      [1, 2],
      [2, 3],
    ])
    const marks = inlineMarks(pairs)
    expect(pieces('title: "Old value"', marks.before.get(1)!)).toEqual(['Old'])
    expect(pieces('title: "New value"', marks.after.get(2)!)).toEqual(['New'])
    expect(marks.after.has(1)).toBe(false)
  })
  it('handles multiple changes, Unicode and whitespace without marking unchanged text', () => {
    const before = '标题: 苹果, count: 1'
    const after = '标题: 梨子, count: 2'
    const marks = inlineDiff(before, after)
    expect(pieces(before, marks.before)).toEqual(['苹果', '1'])
    expect(pieces(after, marks.after)).toEqual(['梨子', '2'])
    expect(inlineDiff('a  b', 'a b')).toEqual({ before: [], after: [] })
  })
  it('bounds token LCS for very long lines and long identifiers', () => {
    for (const length of [400, 10000]) {
      const prefix = 'a'.repeat(length)
      const before = `${prefix}OldName()`
      const after = `${prefix}NewName()`
      expect(pieces(before, inlineDiff(before, after).before)).toEqual(['Old'])
      expect(pieces(after, inlineDiff(before, after).after)).toEqual(['New'])
    }
  })
  it('keeps every line when a large block falls back to position pairing', () => {
    const rows = reviewRows({
      path: 'large',
      before: Array.from({ length: 201 }, (_, i) => `old${i}`).join('\n'),
      after: Array.from({ length: 202 }, (_, i) => `new${i}`).join('\n'),
    })
    const pairs = reviewSplitRows(rows)
    expect(pairs.filter((p) => p.before)).toHaveLength(201)
    expect(pairs.filter((p) => p.after)).toHaveLength(202)
  })
})

describe('current-file symbol references', () => {
  it('includes removed and added versions and lists unchanged context only once', () => {
    const rows = reviewRows({ path: 'x', before: 'const apple = 1\nuse(apple)', after: 'const apple = 2\nuse(apple)' })
    expect(searchFileSymbols(rows, 'apple', exact).map(({ side, line }) => [side, line])).toEqual([
      ['before', 1],
      ['after', 1],
      ['after', 2],
    ])
  })
  it('matches identifier boundaries, case and literal characters', () => {
    const text = 'name Name username $name name_ name.name'
    expect(pieces(text, symbolRanges(text, 'name', exact))).toEqual(['name', 'name', 'name'])
    expect(pieces(text, symbolRanges(text, 'name', { ...exact, caseSensitive: false }))).toEqual([
      'name',
      'Name',
      'name',
      'name',
    ])
    expect(symbolRanges(text, 'name', { ...exact, wholeWord: false })).toHaveLength(6)
    expect(symbolRanges('name.name', 'name.name', exact)).toEqual([{ start: 0, end: 9 }])
    expect(symbolRanges('anything', '  ', exact)).toEqual([])
  })
  it('keeps Unicode source offsets and ignores adjacent Unicode identifier characters', () => {
    const text = 'İ Foo 变量变量 变量 𐐀变量'
    expect(symbolRanges(text, 'foo', { ...exact, caseSensitive: false })).toEqual([{ start: 2, end: 5 }])
    expect(pieces(text, symbolRanges(text, '变量', exact))).toEqual(['变量'])
  })
  it('keeps word emphasis visible beneath search highlighting and renders source as text', () => {
    const { container } = render(
      <ReviewCode
        text={'I like pear <script>'}
        side="after"
        line={1}
        changes={[{ start: 7, end: 11 }]}
        tokens={[{ start: 0, end: 19, cls: 'tok-string' }]}
        query="pear"
        matchOptions={exact}
        focused={false}
        onPickSymbol={() => {}}
      />,
    )
    const word = container.querySelector('[data-inline-change="after"][data-symbol-match="true"]')
    expect(word?.textContent).toBe('pear')
    expect(word?.className).toContain('tok-string')
    expect(container.querySelector('script')).toBeNull()
    expect(container.textContent).toContain('<script>')
  })
})

it('picks the complete identifier across inline changes and ignores punctuation, numbers and selection drags', () => {
  const pick = vi.fn()
  const { container, unmount } = render(
    <ReviewCode
      text="get项目ID(123)"
      side="after"
      line={1}
      changes={[{ start: 3, end: 5 }]}
      tokens={[{ start: 0, end: 2, cls: 'tok-string' }]}
      query=""
      matchOptions={{ caseSensitive: true, wholeWord: true }}
      focused={false}
      onPickSymbol={pick}
    />,
  )
  const part = container.querySelector('[data-inline-change]')!
  fireEvent.click(part)
  expect(pick).toHaveBeenCalledWith('get项目ID')
  fireEvent.click(container.querySelector('code')!.lastElementChild!)
  fireEvent.click(part, { detail: 2 })
  const selection = window.getSelection()!
  selection.selectAllChildren(part)
  fireEvent.click(part)
  selection.removeAllRanges()
  expect(pick).toHaveBeenCalledOnce()
  unmount()
})
