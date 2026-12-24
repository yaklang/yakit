import { expect, it } from 'vitest'
import { reviewTree } from '../fileTree'
it('groups paths by directory without merging same names and sorts folders first', () => {
  const files = ['src/b.ts', 'test/b.ts', 'readme.md', 'src/a.ts'].map((path) => ({ path, before: '', after: 'x' }))
  const tree = reviewTree(files)
  expect(tree.map((x) => x.name)).toEqual(['src', 'test', 'readme.md'])
  expect(tree[0].children.map((x) => x.path)).toEqual(['src/a.ts', 'src/b.ts'])
  expect(tree[1].children[0].file).toBe(files[1])
  expect(tree.slice(0, 2).map((node) => node.fileCount)).toEqual([2, 1])
  expect(reviewTree([])).toEqual([])
})

it('compacts directory chains and keeps the full selection path', () => {
  const file = { path: 'common/ai/aid/loop/main.go', before: '', after: 'x' }
  const [node] = reviewTree([file])
  expect(node.name).toBe('common/ai/aid/loop')
  expect(node.children[0].path).toBe(file.path)
})

it('counts descendant files through compact paths and nested directories', () => {
  const files = ['a/b/c/d.ts', 'a/b/c/e.ts', 'a/b/f.ts'].map((path) => ({ path, before: '', after: 'x' }))
  const [node] = reviewTree(files)
  expect(node).toMatchObject({ name: 'a/b', fileCount: 3 })
  expect(node.children[0]).toMatchObject({ name: 'c', fileCount: 2 })
})
