import { describe, expect, it } from 'vitest'
import { lineAnchor, reviewFeedback, reviewRows, reviewSplitRows } from '../model'
import type { ReviewFile } from '../model'
import { fileStamp } from '../reviewState'

const file: ReviewFile = {
  path: 'src/name.ts',
  before: 'start\nold\nend\n',
  after: 'start\nnew one\nnew two\nend\n',
}

const labels = { line: '代码', file: '文件', overall: '整体', before: '旧版', after: '新版' }

describe('review locations and next-turn feedback', () => {
  it('retains the Git patch coordinates for repeated lines, empty sides and a changed final newline', () => {
    const rows = reviewRows({
      path: 'repeated.txt',
      before: 'repeat\nrepeat\nend\n',
      after: 'repeat\ninsert\nend',
      hunks: [
        { BeforeOffset: 0, BeforeCount: 1, AfterOffset: 0, AfterCount: 0 },
        { BeforeOffset: 2, BeforeCount: 0, AfterOffset: 1, AfterCount: 1 },
        { BeforeOffset: 2, BeforeCount: 1, AfterOffset: 2, AfterCount: 1 },
      ],
    })
    expect(rows).toEqual([
      { kind: 'removed', text: 'repeat', before: 1 },
      { kind: 'context', text: 'repeat', before: 2, after: 1 },
      { kind: 'added', text: 'insert', after: 2 },
      { kind: 'removed', text: 'end', before: 3 },
      { kind: 'added', text: 'end', after: 3 },
    ])
  })

  it('keeps original line coordinates and aligns unchanged lines after an unequal replacement', () => {
    const rows = reviewRows(file)
    expect(rows.find((row) => row.kind === 'removed')).toMatchObject({ before: 2, after: undefined, text: 'old' })
    const pairs = reviewSplitRows(rows)
    expect(pairs[1]).toMatchObject({ before: { text: 'old' }, after: { text: 'new one' } })
    expect(pairs[2].before).toBeUndefined()
    expect(pairs[2].after).toMatchObject({ text: 'new two', after: 3 })
    expect(pairs[3]).toMatchObject({ before: { before: 3, text: 'end' }, after: { after: 4, text: 'end' } })
  })

  it('anchors reverse range selection to the selected revision rather than the other side', () => {
    expect(lineAnchor(file, 'after', 3, 2)).toEqual({
      scope: 'line',
      path: file.path,
      fileVersion: fileStamp(file),
      side: 'after',
      start: 2,
      end: 3,
      snippet: 'new one\nnew two',
    })
    expect(lineAnchor(file, 'before', 2, 2).snippet).toBe('old')
  })

  it('combines all three scopes and excludes deselected suggestions from the next turn', () => {
    const result = reviewFeedback(
      [
        { ...lineAnchor(file, 'before', 2, 2), id: 'line', text: 'Keep compatibility', selected: true },
        { scope: 'file', path: 'src/test.ts', id: 'file', text: 'Add boundary cases', selected: true },
        { scope: 'overall', id: 'overall', text: 'Preserve the public API', selected: true },
        { scope: 'overall', id: 'excluded', text: 'Do not send this draft', selected: false },
      ],
      labels,
    )
    expect(result).toContain('1. 代码 · src/name.ts · 旧版 L2\n\n> old\n\nKeep compatibility')
    expect(result).toContain('2. 文件 · src/test.ts')
    expect(result).toContain('3. 整体')
    expect(result).not.toContain('Do not send this draft')
  })

  it('handles an added file and a removed file without inventing opposite-side line numbers', () => {
    expect(reviewRows({ path: 'empty', before: '', after: '' })).toEqual([])
    expect(reviewRows({ path: 'added', before: '', after: 'hello\n' })).toEqual([
      { kind: 'added', before: undefined, after: 1, text: 'hello' },
    ])
    expect(reviewSplitRows(reviewRows({ path: 'removed', before: 'hello\n', after: '' }))).toEqual([
      { before: { kind: 'removed', before: 1, after: undefined, text: 'hello' }, after: undefined },
    ])
  })
})

it('does not insert a phantom empty row after adding the first line to a new file', () => {
  const rows = reviewRows({
    path: 'new.go',
    before: '',
    after: 'package main\n',
    hunks: [{ BeforeOffset: 0, BeforeCount: 0, AfterOffset: 0, AfterCount: 1 }],
  })
  expect(rows).toEqual([{ kind: 'added', text: 'package main', after: 1 }])
})

it('returns no rows for notice files and falls back to diffLines when hunks are out of bounds or misaligned', () => {
  expect(
    reviewRows({
      path: 'bin.dat',
      notice: 'binary-file',
      before: 'a\n',
      after: 'b\n',
      hunks: [{ BeforeOffset: 0, BeforeCount: 5, AfterOffset: 0, AfterCount: 5 }],
    }),
  ).toEqual([])

  for (const invalidHunks of [
    [{ BeforeOffset: 0, BeforeCount: 5, AfterOffset: 0, AfterCount: 1 }],
    [{ BeforeOffset: 0, BeforeCount: 1, AfterOffset: 10, AfterCount: 1 }],
    [{ BeforeOffset: -1, BeforeCount: 1, AfterOffset: 0, AfterCount: 1 }],
    [{ BeforeOffset: 0, BeforeCount: 0, AfterOffset: 1, AfterCount: 0 }],
  ]) {
    const rows = reviewRows({
      path: 'fallback.ts',
      before: 'old\n',
      after: 'new\n',
      hunks: invalidHunks,
    })
    expect(rows.every((row) => typeof row.text === 'string')).toBe(true)
    expect(rows).toEqual([
      { kind: 'removed', before: 1, after: undefined, text: 'old' },
      { kind: 'added', before: undefined, after: 1, text: 'new' },
    ])
  }
})
