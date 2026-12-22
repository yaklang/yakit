import type * as Ahooks from 'ahooks'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { scrollToIndex } from './groupedVirtuoso'
import CodingReviewPanel from '../CodingReviewPanel'

const viewport = vi.hoisted(() => ({ width: 1400 }))
vi.mock('ahooks', async (importOriginal) => ({
  ...(await importOriginal<typeof Ahooks>()),
  useSize: () => viewport,
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('../exportReview', () => ({ exportReview: vi.fn() }))
vi.mock('react-virtuoso', () => import('./groupedVirtuoso'))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({ YakitModal: () => null }))

const files = [{ path: 'main.go', before: 'before', after: 'after' }]
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  localStorage.clear()
})

it('收起变更文件不重建代码视图，展开后保留筛选内容', () => {
  viewport.width = 1400
  const onClose = vi.fn()
  render(<CodingReviewPanel files={files} onClose={onClose} />)
  const filter = screen.getByPlaceholderText('CodingReview.filterFiles')
  const diff = screen.getByTestId('document')
  fireEvent.change(filter, { target: { value: 'main' } })
  fireEvent.click(screen.getByLabelText('CodingReview.hideFiles'))
  expect(filter).not.toBeVisible()
  expect(diff).toBeVisible()
  fireEvent.click(screen.getByLabelText('CodingReview.showFiles'))
  expect(filter).toBeVisible()
  expect(filter).toHaveValue('main')
  fireEvent.keyDown(filter, { key: 'Escape' })
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.keyDown(diff, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledOnce()
})

it('目录统计随筛选变化，文件行保留完整路径并只显示非零增删数', () => {
  viewport.width = 1400
  const comparison = [
    { path: 'src/store/new.ts', before: '', after: 'one\ntwo' },
    { path: 'src/store/old.ts', before: 'old', after: '' },
  ]
  render(<CodingReviewPanel files={comparison} onClose={vi.fn()} />)
  const tree = screen.getByRole('complementary', { name: 'CodingReview.changedFiles' })
  const directory = tree.querySelector('summary')!
  expect(directory).toHaveAttribute('title', 'src/store')
  expect(directory.querySelector('small')).toHaveTextContent('2')
  const added = tree.querySelector('button[title="src/store/new.ts"]')!
  expect(added).toHaveAttribute('aria-current', 'true')
  expect(added).toHaveTextContent('+2')
  expect(added).not.toHaveTextContent('−0')
  const removed = tree.querySelector('button[title="src/store/old.ts"]')!
  expect(removed).toHaveTextContent('−1')
  expect(removed).not.toHaveTextContent('+0')
  fireEvent.click(removed)
  expect(removed).toHaveAttribute('aria-current', 'true')
  fireEvent.change(screen.getByPlaceholderText('CodingReview.filterFiles'), { target: { value: 'old' } })
  expect(directory.querySelector('small')).toHaveTextContent('1')
})

it('行号选区不触发重新定位，鼠标释放时经过相邻行不会改变 Shift 选区', () => {
  viewport.width = 1400
  render(<CodingReviewPanel files={[{ path: 'main.go', before: '', after: 'a\nb\nc' }]} onClose={vi.fn()} />)
  const diff = screen.getByTestId('document')
  const [first, second, third] = diff.querySelectorAll('button[aria-label="CodingReview.selectLine"]')
  fireEvent.mouseDown(second, { button: 0, buttons: 1 })
  expect(scrollToIndex).not.toHaveBeenCalled()
  fireEvent.mouseEnter(first, { buttons: 0 })
  fireEvent.mouseUp(first)
  fireEvent.mouseDown(third, { shiftKey: true, button: 0, buttons: 1 })
  fireEvent.mouseUp(third)
  expect(screen.getByText(/main.go .*L2–3$/)).toBeVisible()
  fireEvent.mouseDown(first, { button: 0, buttons: 1 })
  fireEvent.mouseEnter(second, { buttons: 1 })
  fireEvent.mouseUp(second)
  expect(screen.getByText(/main.go .*L1–2$/)).toBeVisible()
})

it('小窗口默认让出代码空间，文件和建议不同时挤占两侧', () => {
  viewport.width = 900
  render(<CodingReviewPanel files={files} onClose={vi.fn()} />)
  fireEvent.click(screen.getByLabelText('CodingReview.showFiles'))
  const suggestions = screen.getByRole('button', { name: /CodingReview.suggestions/ })
  fireEvent.click(suggestions)
  expect(screen.getByPlaceholderText('CodingReview.filterFiles')).not.toBeVisible()
  fireEvent.click(screen.getByLabelText('CodingReview.showFiles'))
  expect(suggestions).toHaveAttribute('aria-expanded', 'false')
  expect(screen.getByPlaceholderText('CodingReview.filterFiles')).toBeVisible()
})

it('评审打开后可直接搜索符号，Esc 先收起搜索再返回会话', () => {
  viewport.width = 1400
  const onClose = vi.fn()
  render(<CodingReviewPanel files={files} onClose={onClose} />)
  const panel = screen.getByTestId('coding-review-preview')
  expect(panel).toHaveFocus()
  fireEvent.keyDown(panel, { key: 'f', metaKey: true })
  const input = screen.getByLabelText('CodingReview.symbolQuery')
  expect(input).toHaveFocus()
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(onClose).not.toHaveBeenCalled()
  expect(panel).toHaveFocus()
  fireEvent.keyDown(panel, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledOnce()
})

it('全局换行与同步滚动跨文件、评审和分栏模式生效', () => {
  viewport.width = 1400
  const comparison = [...files, { path: 'lib.go', before: '', after: 'abc' }]
  const { unmount } = render(<CodingReviewPanel files={comparison} onClose={vi.fn()} />)
  const wrap = () => screen.getByRole('button', { name: 'CodingReview.wrap' })
  const sync = () => screen.getByRole('button', { name: 'CodingReview.syncScroll' })
  expect(wrap()).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(sync())
  expect(sync()).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(wrap())
  expect(sync()).toBeDisabled()
  fireEvent.click(document.querySelector('aside [title="lib.go"]')!)
  expect(wrap()).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByText('CodingReview.unified'))
  expect(screen.queryByText('CodingReview.syncScroll')).toBeNull()
  expect(wrap()).toHaveAttribute('aria-pressed', 'true')
  unmount()
  render(<CodingReviewPanel files={files} onClose={vi.fn()} />)
  expect(wrap()).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByText('CodingReview.split'))
  fireEvent.click(wrap())
  expect(sync()).toBeEnabled()
  expect(sync()).toHaveAttribute('aria-pressed', 'true')
})

it('单击按文件分组展示跨文件引用，点击引用才跳转，手动搜索不覆盖符号', () => {
  viewport.width = 1400
  const comparison = [
    { path: 'alpha.go', before: 'oldName()', after: 'myName()' },
    { path: 'beta.go', before: 'myName()\nmyName(old)', after: 'myName()\nmyName(new)\nMyName()\nmyNameSuffix' },
  ]
  render(<CodingReviewPanel files={comparison} onClose={vi.fn()} />)
  const panel = () => screen.getByRole('region', { name: 'CodingReview.symbols' })
  const diff = screen.getByTestId('document')
  expect(panel()).toHaveTextContent('CodingReview.referenceHint')
  fireEvent.click(diff.querySelector('[data-symbol="myName"]')!)
  expect(panel().querySelectorAll('summary')).toHaveLength(2)
  expect(panel().querySelectorAll('mark')).toHaveLength(4)
  expect(document.querySelector('aside [aria-current]')).toHaveAttribute('title', 'alpha.go')
  expect(scrollToIndex).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTitle('myName(old)'))
  expect(document.querySelector('aside [aria-current]')).toHaveAttribute('title', 'beta.go')
  const jump = scrollToIndex.mock.lastCall![0]
  expect(jump.align).toBe('center')
  expect(diff.querySelector(`[data-index="${jump.index}"]`)).toHaveTextContent('myName(old)')
  fireEvent.click(screen.getByTitle('CodingReview.caseSensitive'))
  fireEvent.click(screen.getByTitle('CodingReview.wholeWord'))
  expect(panel().querySelectorAll('mark')).toHaveLength(6)
  fireEvent.keyDown(diff, { key: 'f', ctrlKey: true })
  const input = screen.getByLabelText('CodingReview.symbolQuery')
  fireEvent.change(input, { target: { value: 'oldName' } })
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(panel().querySelectorAll('mark')).toHaveLength(6)
  fireEvent.click(diff.querySelector('[data-symbol="myName"]')!)
  expect(panel()).toHaveTextContent('CodingReview.referenceHint')
})

it('已打开的不同评审同步换行偏好，折叠文件不隐藏全局开关', () => {
  viewport.width = 1400
  const first = render(<CodingReviewPanel files={files} onClose={vi.fn()} />)
  render(<CodingReviewPanel files={files} onClose={vi.fn()} />)
  fireEvent.click(first.container.querySelector('main [title="main.go"]')!)
  const toggles = screen.getAllByRole('button', { name: 'CodingReview.wrap' })
  expect(toggles).toHaveLength(2)
  fireEvent.click(toggles[0])
  expect(toggles[1]).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getAllByTestId('document')).toHaveLength(2)
  expect(first.container.querySelector('[data-review-file] button')).toHaveAttribute('aria-expanded', 'false')
})

it('一键收起和展开所有目录，筛选时临时展开，右侧保持文件树顺序', () => {
  viewport.width = 1400
  const comparison = ['z.go', 'src/b.go', 'src/lib/a.go', 'docs/readme.md'].map((path) => ({
    path,
    before: '',
    after: path,
  }))
  render(<CodingReviewPanel files={comparison} onClose={vi.fn()} />)
  const tree = screen.getByRole('complementary', { name: 'CodingReview.changedFiles' })
  const diff = screen.getByTestId('document')
  expect([...diff.querySelectorAll<HTMLElement>('[data-review-file]')].map((el) => el.dataset.reviewFile)).toEqual([
    'docs/readme.md',
    'src/lib/a.go',
    'src/b.go',
    'z.go',
  ])
  fireEvent.click(screen.getByLabelText('CodingReview.collapseFolders'))
  expect(tree.querySelectorAll('details[open]')).toHaveLength(0)
  expect(diff.querySelectorAll('[data-review-file]')).toHaveLength(4)
  fireEvent.scroll(diff, { target: { scrollTop: 3 } })
  expect(tree.querySelector('[aria-current]')).toHaveAttribute('title', 'src/lib/a.go')
  fireEvent.click(diff.querySelector('[title="src/lib/a.go"]')!)
  expect(tree.querySelectorAll('details[open]')).toHaveLength(0)
  const input = screen.getByPlaceholderText('CodingReview.filterFiles')
  fireEvent.change(input, { target: { value: 'a.go' } })
  expect(tree.querySelector('button[title="src/lib/a.go"]')).toBeVisible()
  fireEvent.change(input, { target: { value: '' } })
  expect(tree.querySelectorAll('details[open]')).toHaveLength(0)
  fireEvent.click(screen.getByLabelText('CodingReview.expandFolders'))
  expect(tree.querySelectorAll('details[open]')).toHaveLength(3)
  fireEvent.click(tree.querySelector('[title="src/lib/a.go"]')!)
  expect(scrollToIndex).toHaveBeenLastCalledWith({ index: 3, align: 'start' })
  expect(diff.querySelector('[title="src/lib/a.go"]')).toHaveAttribute('aria-expanded', 'true')
  expect(diff).toBe(screen.getByTestId('document'))
})

it('跨文件时选区不能串行，文件建议和行建议都绑定所在文件', () => {
  viewport.width = 1400
  const comparison = ['a.go', 'b.go'].map((path) => ({ path, before: '', after: 'one\ntwo' }))
  render(<CodingReviewPanel files={comparison} onClose={vi.fn()} />)
  const lines = screen.getAllByLabelText('CodingReview.selectLine')
  fireEvent.mouseDown(lines[0], { button: 0, buttons: 1 })
  fireEvent.mouseEnter(lines[3], { buttons: 1 })
  fireEvent.mouseUp(lines[3])
  expect(screen.getByText(/a.go .*L1$/)).toBeVisible()
  fireEvent.mouseDown(lines[3], { shiftKey: true, button: 0, buttons: 1 })
  fireEvent.mouseUp(lines[3])
  expect(screen.getByText(/b.go .*L2$/)).toBeVisible()
  fireEvent.click(screen.getAllByLabelText('CodingReview.addLine')[2])
  expect(screen.getByText(/b.go .*L1$/)).toBeVisible()
  fireEvent.click(screen.getAllByText('CodingReview.addFile')[1])
  expect(screen.getByText('CodingReview.file · b.go')).toBeVisible()
})
