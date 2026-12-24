import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import CodingReviewPanel from '../CodingReviewPanel'
import { exportReview } from '../exportReview'
import type { ReviewFile } from '../model'

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('../exportReview', () => ({ exportReview: vi.fn() }))
vi.mock('react-virtuoso', () => import('./groupedVirtuoso'))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({
  YakitModal: ({ open, children, footer }: { open: boolean; children: ReactNode; footer: ReactNode }) =>
    open ? (
      <div role="dialog">
        {children}
        {footer}
      </div>
    ) : null,
}))

const file = { path: 'src/main.ts', before: '', after: 'const value = 1', version: 'file-1' }
const button = (name: string) => screen.getByRole('button', { name: 'CodingReview.' + name })
const typeSuggestion = (text: string) => {
  const input = screen.getByLabelText('CodingReview.suggestionContent')
  fireEvent.change(input, { target: { value: text } })
  return input
}
const article = (text: string) => within(screen.getByText(text, { selector: 'aside article p' }).closest('article')!)

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  localStorage.clear()
})

it('行建议可以编辑、解决和重新打开，预览与发送只包含已选且未解决的建议', async () => {
  const send = vi.fn().mockResolvedValue(undefined)
  render(<CodingReviewPanel files={[file]} comparisonVersion="v1" onClose={vi.fn()} onSend={send} />)
  fireEvent.click(screen.getByLabelText('CodingReview.addLine'))
  expect(button('save')).toBeDisabled()
  fireEvent.keyDown(typeSuggestion('first'), { key: 'Enter', ctrlKey: true })
  fireEvent.click(article('first').getByText('CodingReview.edit'))
  typeSuggestion('use a named constant')
  fireEvent.click(button('save'))
  expect(screen.queryByText('first')).not.toBeInTheDocument()
  const line = article('use a named constant')
  fireEvent.click(line.getByText('CodingReview.resolve'))
  expect(line.getByRole('checkbox')).toBeDisabled()
  expect(button('previewFeedback')).toBeDisabled()
  fireEvent.click(line.getByText('CodingReview.reopen'))
  expect(line.getByRole('checkbox')).toBeChecked()

  fireEvent.click(button('addOverall'))
  typeSuggestion('overall note')
  fireEvent.click(button('save'))
  fireEvent.click(article('overall note').getByRole('checkbox'))
  fireEvent.click(button('addFile'))
  typeSuggestion('resolved note')
  fireEvent.click(button('save'))
  fireEvent.click(article('resolved note').getByText('CodingReview.resolve'))

  vi.mocked(exportReview).mockResolvedValueOnce('/review.md').mockResolvedValueOnce('/review.json')
  fireEvent.click(button('export MD'))
  await screen.findByText('/review.md')
  const markdown = vi.mocked(exportReview).mock.calls[0][0]
  expect(markdown).toContain('[RESOLVED] resolved note')
  expect(markdown).toContain('overall note')
  fireEvent.click(button('export JSON'))
  await screen.findByText('/review.json')
  const exported = JSON.parse(vi.mocked(exportReview).mock.calls[1][0])
  expect(exported.comparisonVersion).toBe('v1')
  expect(exported.suggestions).toMatchObject([
    { scope: 'line', path: file.path, fileVersion: file.version, snippet: file.after, selected: true },
    { scope: 'overall', selected: false },
    { scope: 'file', resolved: true },
  ])
  fireEvent.click(button('previewFeedback'))
  const preview = screen.getByTestId('review-feedback')
  expect(preview).toHaveTextContent('src/main.ts · CodingReview.after L1')
  expect(preview.textContent).toContain('> ' + file.after)
  expect(preview).toHaveTextContent('use a named constant')
  expect(preview).not.toHaveTextContent(/overall note|resolved note/)
  fireEvent.click(button('back'))
  expect(send).not.toHaveBeenCalled()
  fireEvent.click(button('previewFeedback'))
  fireEvent.click(button('send'))
  expect(send).toHaveBeenCalledExactlyOnceWith([exported.suggestions[0].id])
})

it.each([
  ['移除', []],
  ['重命名', [{ ...file, path: 'src/renamed.ts', oldPath: file.path }]],
  ['同路径内容改变', [{ ...file, version: 'file-2', after: 'const value = 2' }]],
] as const)('编辑期间刷新后文件%s，保存原文并阻止发送，重新确认后转为整体建议', (_, files) => {
  const panel = (items: readonly ReviewFile[], version: string) => (
    <CodingReviewPanel files={[...items]} comparisonVersion={version} onClose={vi.fn()} />
  )
  const view = render(panel([file], 'v1'))
  fireEvent.click(button('addFile'))
  typeSuggestion('keep this comment')
  view.rerender(panel(files, 'v2'))
  fireEvent.click(button('save'))
  const comment = article('keep this comment')
  expect(comment.getByText('CodingReview.stale')).toBeVisible()
  expect(comment.getByRole('checkbox')).toBeDisabled()
  expect(screen.queryByText('keep this comment', { selector: 'main article p' })).toBeNull()
  expect(button('previewFeedback')).toBeDisabled()
  fireEvent.click(comment.getByText('CodingReview.reconfirm'))
  expect(comment.getByRole('checkbox', { name: 'CodingReview.overall' })).toBeChecked()
  fireEvent.click(button('previewFeedback'))
  const preview = screen.getByTestId('review-feedback')
  expect(preview).toHaveTextContent('keep this comment')
  expect(preview).not.toHaveTextContent(file.path)
  fireEvent.click(button('back'))
  fireEvent.click(comment.getByText('CodingReview.delete'))
  expect(screen.queryByText('keep this comment')).not.toBeInTheDocument()
})

it('先选行再刷新，旧代码片段不会被记到更新后的版本', () => {
  const { rerender } = render(<CodingReviewPanel files={[file]} onClose={vi.fn()} />)
  fireEvent.click(screen.getByLabelText('CodingReview.selectLine'))
  rerender(<CodingReviewPanel files={[{ ...file, after: 'other', version: 'file-2' }]} onClose={vi.fn()} />)
  fireEvent.click(button('addRange'))
  typeSuggestion('old selection')
  fireEvent.click(button('save'))
  expect(article('old selection').getByText('CodingReview.stale')).toBeVisible()
  expect(button('previewFeedback')).toBeDisabled()
})

it('有效的文件级建议在文件底部支持标记已解决和重新打开', () => {
  render(<CodingReviewPanel files={[file]} comparisonVersion="v1" onClose={vi.fn()} />)
  fireEvent.click(button('addFile'))
  typeSuggestion('file level note')
  fireEvent.click(button('save'))
  const inlineFileComment = within(
    screen.getByText('file level note', { selector: 'main article p' }).closest('article')!,
  )
  fireEvent.click(inlineFileComment.getByText('CodingReview.resolve'))
  expect(inlineFileComment.getByText('CodingReview.reopen')).toBeInTheDocument()
  expect(article('file level note').getByRole('checkbox')).toBeDisabled()
  fireEvent.click(inlineFileComment.getByText('CodingReview.reopen'))
  expect(inlineFileComment.getByText('CodingReview.resolve')).toBeInTheDocument()
  expect(article('file level note').getByRole('checkbox')).toBeChecked()
})
