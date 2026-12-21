import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DiffDocument } from '../DiffDocument'
import type { DiffSection } from '../sections'

const scrollToIndex = vi.hoisted(() => vi.fn())
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('react-virtuoso', async () => {
  const { useImperativeHandle } = await import('react')
  return {
    Virtuoso: ({ ref, data, itemContent }) => {
      useImperativeHandle(ref, () => ({ scrollToIndex }))
      return (
        <>
          {data.map((item: DiffSection, i: number) => (
            <div key={item.key}>{itemContent(i, item)}</div>
          ))}
        </>
      )
    },
  }
})
afterEach(() => {
  cleanup()
  localStorage.removeItem('coding-review.sync-horizontal')
})
const lines = Array.from({ length: 60 }, (_, i) => 'original ' + i)
const file = {
  path: 'index.ts',
  before: lines.join('\n'),
  after: lines.map((text, i) => (i === 12 || i === 46 ? 'replacement' : text)).join('\n'),
}
const props = {
  file,
  expanded: new Set<number>(),
  onExpand: vi.fn(),
  layout: 'split',
  annotationLines: [],
  viewedHunks: [],
  renderCode: (text: string) => <code>{text}</code>,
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
  expect(props.onExpand.mock.lastCall![0].size).toBe(5)
  fireEvent.click(screen.getAllByText('CodingReview.expandContext')[0])
  expect(props.onExpand.mock.lastCall![0].size).toBe(9)
})

it('persists split sync preference and disables it when wrapping lines', () => {
  const { unmount } = render(<DiffDocument {...props} />)
  const sync = () => screen.getByLabelText<HTMLInputElement>('CodingReview.syncScroll')
  expect(sync().checked).toBe(false)
  expect(sync().disabled).toBe(true)
  fireEvent.click(screen.getByLabelText('CodingReview.wrap'))
  fireEvent.click(sync())
  expect(sync().checked).toBe(true)
  unmount()
  render(<DiffDocument {...props} />)
  expect(sync().checked).toBe(true)
  expect(sync().disabled).toBe(true)
})
