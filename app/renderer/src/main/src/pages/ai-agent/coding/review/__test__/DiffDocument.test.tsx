import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DiffDocument } from '../DiffDocument'
import { scrollToIndex } from './groupedVirtuoso'

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('react-virtuoso', () => import('./groupedVirtuoso'))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})
const lines = Array.from({ length: 60 }, (_, i) => 'original ' + i)
const file = {
  path: 'index.ts',
  before: lines.join('\n'),
  after: lines.map((text, i) => (i === 12 || i === 46 ? 'replacement' : text)).join('\n'),
}
const props = {
  files: [file],
  folds: {},
  viewed: [],
  contexts: {},
  onVisibleFile: vi.fn(),
  onCollapseContexts: vi.fn(),
  controls: null,
  renderHeader: (item: typeof file) => <h2>{item.path}</h2>,
  renderFileComments: () => null,
  onExpand: vi.fn(),
  layout: 'split',
  wrap: true,
  sync: false,
  annotationLines: new Map(),
  viewedHunks: [],
  renderCode: (_file: typeof file, text: string) => <code>{text}</code>,
  gutter: () => null,
  onViewHunk: vi.fn(),
  renderAnnotations: () => null,
  onAdd: vi.fn(),
}

it('navigates successive changes even when overscan still reports the first row', () => {
  render(<DiffDocument {...props} />)
  const next = screen.getByTitle('CodingReview.nextChange')
  fireEvent.click(next)
  const first = scrollToIndex.mock.lastCall![0].index
  fireEvent.click(next)
  expect(scrollToIndex.mock.lastCall![0].index).toBeGreaterThan(first)
  fireEvent.keyDown(next, { altKey: true, key: 'ArrowUp' })
  expect(scrollToIndex.mock.lastCall![0].index).toBe(first)
  fireEvent.click(screen.getAllByTitle('CodingReview.expandUp')[0])
  expect(props.onExpand.mock.lastCall![1].size).toBe(5)
  fireEvent.click(screen.getAllByText('CodingReview.expandContext')[0])
  expect(props.onExpand.mock.lastCall![1].size).toBe(9)
})

it('reveals a symbol reference in folded context without scrolling to the top when cleared', () => {
  const { rerender } = render(<DiffDocument {...props} />)
  expect(screen.queryByText('original 30')).toBeNull()
  rerender(<DiffDocument {...props} focus={{ path: file.path, side: 'after', line: 31 }} />)
  expect(screen.getAllByText('original 30').length).toBeGreaterThan(0)
  expect(scrollToIndex.mock.lastCall![0]).toMatchObject({ align: 'center' })
  scrollToIndex.mockClear()
  rerender(<DiffDocument {...props} />)
  expect(scrollToIndex).not.toHaveBeenCalled()
})

it('mounts the horizontal scroll rails after the parent is ready on an unwrapped first render', () => {
  const { container, rerender } = render(<DiffDocument {...props} wrap={false} />)
  const root = container.querySelector<HTMLElement>('[tabindex="0"]')!
  expect(root.style.getPropertyValue('--diff-after')).toBe('0px')
  expect(root.style.getPropertyValue('--diff-before')).toBe('0px')
  rerender(<DiffDocument {...props} />)
  expect(root.style.getPropertyValue('--diff-after')).toBe('')
})

it('navigates changes across files in both directions and skips folded files', () => {
  const second = { path: 'next.ts', before: '', after: 'second file' }
  const files = [file, second]
  const { rerender } = render(<DiffDocument {...props} files={files} />)
  const next = screen.getByTitle('CodingReview.nextChange')
  fireEvent.click(next)
  fireEvent.click(next)
  const lastInFirst = scrollToIndex.mock.lastCall![0].index
  fireEvent.click(next)
  expect(scrollToIndex.mock.lastCall![0].index).toBeGreaterThan(lastInFirst)
  expect(props.onVisibleFile).toHaveBeenLastCalledWith(second.path)
  fireEvent.click(screen.getByTitle('CodingReview.previousChange'))
  expect(scrollToIndex.mock.lastCall![0].index).toBe(lastInFirst)
  rerender(<DiffDocument {...props} files={files} viewed={[file.path]} />)
  expect(screen.queryByText('replacement')).toBeNull()
  expect(screen.getByText('second file')).toBeVisible()
  fireEvent.click(next)
  expect(props.onVisibleFile).toHaveBeenLastCalledWith(second.path)
})

it('targets only the requested file when the same line is folded in both files', () => {
  const second = { ...file, path: 'other.ts' }
  render(<DiffDocument {...props} files={[file, second]} focus={{ path: second.path, side: 'after', line: 31 }} />)
  expect(screen.getByText(file.path).parentElement).not.toHaveTextContent('original 30')
  expect(screen.getByText(second.path).parentElement).toHaveTextContent('original 30')
  expect(props.onVisibleFile).toHaveBeenLastCalledWith(second.path)
})

it('keeps the first visible line when switching layouts changes earlier file heights', () => {
  const files = [
    { path: 'before.ts', before: 'const a = 1', after: 'const a = 2' },
    { path: 'after.ts', before: '', after: 'one\ntwo\nthree' },
  ]
  const { rerender } = render(<DiffDocument {...props} files={files} />)
  const diff = screen.getByTestId('document')
  const rowIndex = () => Number(screen.getByText('two').closest('[data-index]')?.getAttribute('data-index'))
  const splitIndex = rowIndex()
  fireEvent.scroll(diff, { target: { scrollTop: splitIndex } })
  expect(props.onVisibleFile).toHaveBeenLastCalledWith('after.ts')
  rerender(<DiffDocument {...props} files={files} layout="unified" />)
  expect(rowIndex()).toBeGreaterThan(splitIndex)
  expect(scrollToIndex).toHaveBeenLastCalledWith({ index: rowIndex(), align: 'start' })
})
