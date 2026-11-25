import { expect, it } from 'vitest'
import { reviewTree } from '../fileTree'
it('groups paths by directory without merging same names and sorts folders first', () => {
  const files = ['src/b.ts', 'test/b.ts', 'readme.md', 'src/a.ts'].map((path) => ({ path, before: '', after: 'x' }))
  const tree = reviewTree(files)
  expect(tree.map((x) => x.name)).toEqual(['src', 'test', 'readme.md'])
  expect(tree[0].children.map((x) => x.path)).toEqual(['src/a.ts', 'src/b.ts'])
  expect(tree[1].children[0].file).toBe(files[1])
  expect(reviewTree([])).toEqual([])
})
