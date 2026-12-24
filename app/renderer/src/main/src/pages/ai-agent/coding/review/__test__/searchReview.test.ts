import { expect, it } from 'vitest'
import { searchReviewFiles } from '../symbolSearch'
it('searches changed comparison files with source sides, paths and unchanged context', () => {
  const files = [
    { path: 'a.ts', before: 'old name\ncontext name', after: 'new name\ncontext name' },
    { path: 'b.ts', before: '', after: 'name' },
  ]
  const hits = searchReviewFiles(files, 'name', { caseSensitive: true, wholeWord: true })
  expect(hits.map((h) => [h.path, h.side, h.line])).toEqual([
    ['a.ts', 'before', 1],
    ['a.ts', 'after', 1],
    ['a.ts', 'after', 2],
    ['b.ts', 'after', 1],
  ])
  expect(searchReviewFiles(files, '', { caseSensitive: false, wholeWord: false })).toEqual([])
})
