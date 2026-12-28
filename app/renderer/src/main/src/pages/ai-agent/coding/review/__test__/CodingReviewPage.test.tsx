import { ipcRendererMock } from '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CodingReviewPage from '../CodingReviewPage'
import { emptyReviewDraft } from '../reviewState'
import type { ReviewSubmissionRequest } from '../api'

vi.mock('@/pages/ai-re-act/hooks/useStartAIChat', () => ({ useStartAIChat: () => vi.fn() }))
vi.mock('../prepareReviewSession', () => ({ prepareReviewSession: async () => true }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('../exportReview', () => ({ exportReview: vi.fn() }))
vi.mock('react-virtuoso', () => import('./groupedVirtuoso'))

const save = vi.fn()
const submit = vi.fn()
const load = vi.fn()
const saved = (revision: number, text: string) => ({
  Revision: revision,
  StateJSON: JSON.stringify({
    ...emptyReviewDraft(),
    suggestions: [{ scope: 'overall', id: 'one', text, selected: true, comparisonVersion: 'v1' }],
  }),
})

beforeEach(() => {
  vi.resetAllMocks()
  load.mockResolvedValue(saved(4, 'original'))
  save.mockImplementation(async ({ ExpectedRevision }) => ({ Revision: ExpectedRevision + 1 }))
  submit.mockImplementation(async ({ SubmissionID }) => ({ SubmissionID, Status: 'accepted' }))
  ipcRendererMock.invoke.mockImplementation(async (method, request) => {
    switch (method) {
      case 'GetAICodingReview':
        return { Range: 'branch', Version: 'v1', Files: [], ProjectDirs: ['/project'], Head: 'abc', IsGit: true }
      case 'GetAICodingReviewState':
        return load(request)
      case 'SaveAICodingReviewState':
        return save(request)
      case 'SubmitAICodingReview':
        return submit(request)
      default:
        throw new Error(method)
    }
  })
})
afterEach(() => {
  cleanup()
  localStorage.clear()
})

async function open(sessionID: string) {
  const onClose = vi.fn()
  const view = render(<CodingReviewPage sessionID={sessionID} onClose={onClose} />)
  await screen.findByText('original', { selector: 'article p' })
  return { ...view, onClose }
}

async function previewAndSend() {
  fireEvent.click(screen.getByText('CodingReview.previewFeedback'))
  const preview = within(await screen.findByRole('dialog'))
  fireEvent.click(preview.getByText('CodingReview.send'))
  return preview
}

function edit() {
  fireEvent.click(screen.getByText('CodingReview.edit'))
  fireEvent.change(screen.getByLabelText('CodingReview.suggestionContent'), { target: { value: 'edited' } })
  fireEvent.click(screen.getByText('CodingReview.save'))
}

it('先保存最新内容，提交保存回执中的版本，接收后返回会话并持久化取消勾选', async () => {
  const { onClose } = await open('flush')
  const pending = Promise.withResolvers<{ Revision: number }>()
  save.mockReturnValueOnce(pending.promise)
  edit()
  const preview = await previewAndSend()
  expect(preview.getByTestId('review-feedback')).toHaveTextContent('edited')
  expect(save.mock.calls[0][0].ExpectedRevision).toBe(4)
  expect(JSON.parse(save.mock.calls[0][0].StateJSON).suggestions[0]).toMatchObject({ text: 'edited', selected: true })
  expect(submit).not.toHaveBeenCalled()
  pending.resolve({ Revision: 9 })
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  expect(submit).toHaveBeenCalledExactlyOnceWith({
    Review: { SessionID: 'flush', ProjectIndex: 0, Range: 'branch', Commit: '' },
    Revision: 9,
    ComparisonVersion: 'v1',
    SubmissionID: expect.any(String),
    SuggestionIDs: ['one'],
  })
  expect(save.mock.calls[1][0].ExpectedRevision).toBe(9)
  expect(JSON.parse(save.mock.calls[1][0].StateJSON).suggestions[0]).toMatchObject({ selected: false, text: 'edited' })
})

it.each(['failed', 'outcome-unknown'])('%s 后重新打开评审，继续用原提交 ID 查询和重试', async (status) => {
  if (status === 'failed') submit.mockResolvedValueOnce({ Status: status, Message: 'offline' })
  else submit.mockRejectedValueOnce(new Error('timeout'))
  const first = await open(status)
  const preview = await previewAndSend()
  await preview.findByText('CodingReview.deliveryStatus.' + status)
  expect(first.onClose).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
  const request: ReviewSubmissionRequest = submit.mock.calls[0][0]
  first.unmount()
  const second = await open(status)
  expect(screen.getByRole('checkbox', { name: 'CodingReview.overall' })).toBeChecked()
  fireEvent.click(screen.getByText('CodingReview.checkDelivery'))
  await waitFor(() => expect(second.onClose).toHaveBeenCalledOnce())
  expect(submit.mock.calls).toEqual([[request], [request]])
})

it('保存冲突时不发送，确认重新加载后使用服务端草稿和新版本', async () => {
  const { onClose } = await open('conflict')
  save.mockRejectedValue(new Error('revision conflict'))
  edit()
  const preview = await previewAndSend()
  await preview.findByText('CodingReview.reloadDraft')
  expect(submit).not.toHaveBeenCalled()
  expect(onClose).not.toHaveBeenCalled()
  expect(screen.getByText('edited', { selector: 'article p' })).toBeVisible()
  load.mockResolvedValueOnce(saved(8, 'server copy'))
  fireEvent.click(preview.getByText('CodingReview.reloadDraft'))
  await screen.findByText('CodingReview.reloadConfirm')
  expect(load).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByText('YakitButton.ok'))
  await screen.findByText('server copy', { selector: 'article p' })
  expect(preview.queryByRole('alert')).toBeNull()
  expect(preview.getByTestId('review-feedback')).toHaveTextContent('server copy')
  expect(preview.getByTestId('review-feedback')).not.toHaveTextContent('edited')
  save.mockResolvedValue({ Revision: 9 })
  fireEvent.click(preview.getByText('CodingReview.send'))
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  expect(submit.mock.calls[0][0].Revision).toBe(8)
})

it('Revision 为 0 且仅有已读标记改动时，保存失败后点击重试应重试保存而不重载丢弃已读状态', async () => {
  load.mockResolvedValue({ Revision: 0, StateJSON: JSON.stringify(emptyReviewDraft()) })
  save.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ Revision: 1 })
  ipcRendererMock.invoke.mockImplementation(async (method, request) => {
    switch (method) {
      case 'GetAICodingReview':
        return {
          Range: 'branch',
          Version: 'v1',
          ProjectDirs: ['/project/'],
          Head: 'abc',
          IsGit: true,
          Files: [{ Path: 'src/a.ts', Status: 'M', Before: 'a\n', After: 'b\n', Version: 'f1' }],
        }
      case 'GetAICodingReviewState':
        return load(request)
      case 'SaveAICodingReviewState':
        return save(request)
      case 'SubmitAICodingReview':
        return submit(request)
      default:
        throw new Error(method)
    }
  })

  render(<CodingReviewPage sessionID="viewed-only-retry" onClose={vi.fn()} />)
  const viewedCheckbox = await screen.findByRole('checkbox', { name: 'CodingReview.viewed' })
  fireEvent.click(screen.getByRole('button', { name: /CodingReview\.suggestions/ }))
  fireEvent.click(viewedCheckbox)
  expect(viewedCheckbox).toBeChecked()

  const retryButton = await screen.findByRole('button', { name: 'CodingReview.retry' })
  expect(save).toHaveBeenCalledTimes(1)
  expect(load).toHaveBeenCalledTimes(1)

  fireEvent.click(retryButton)
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
  expect(load).toHaveBeenCalledTimes(1)
  expect(save.mock.calls[1][0].ExpectedRevision).toBe(0)
  expect(JSON.parse(save.mock.calls[1][0].StateJSON).viewedVersions).toEqual({ 'src/a.ts': 'f1' })
  expect(viewedCheckbox).toBeChecked()
  await screen.findByText('CodingReview.draftStatus.saved')
})

it('项目目录路径以分隔符结尾时，仍正确展示去尾斜杠后的目录名称', async () => {
  ipcRendererMock.invoke.mockImplementation(async (method, request) => {
    switch (method) {
      case 'GetAICodingReview':
        return {
          Range: 'branch',
          Version: 'v1',
          Files: [],
          ProjectDirs: ['/workspace/demo/'],
          Head: 'abc',
          IsGit: true,
        }
      case 'GetAICodingReviewState':
        return load(request)
      case 'SaveAICodingReviewState':
        return save(request)
      case 'SubmitAICodingReview':
        return submit(request)
      default:
        throw new Error(method)
    }
  })

  render(<CodingReviewPage sessionID="trailing-slash" sourceDirs={['C:\\work\\my-app\\']} onClose={vi.fn()} />)
  await screen.findByText('original', { selector: 'article p' })
  expect(screen.getByText('my-app')).toBeInTheDocument()
})

it('outcome-unknown 旧回执确认已被接收但当前草稿已改动时，留在评审页提示并可继续发送新建议', async () => {
  submit.mockRejectedValueOnce(new Error('timeout'))
  const { onClose } = await open('unknown-then-edit')
  const firstPreview = await previewAndSend()
  await firstPreview.findByText('CodingReview.deliveryStatus.outcome-unknown')
  fireEvent.click(firstPreview.getByText('CodingReview.back'))

  fireEvent.click(screen.getByRole('button', { name: 'CodingReview.addOverall' }))
  fireEvent.change(screen.getByLabelText('CodingReview.suggestionContent'), { target: { value: 'second' } })
  fireEvent.click(screen.getByRole('button', { name: 'CodingReview.save' }))

  submit.mockResolvedValueOnce({ SubmissionID: submit.mock.calls[0][0].SubmissionID, Status: 'accepted' })
  const secondPreview = await previewAndSend()
  await secondPreview.findByText('CodingReview.previousSubmissionConfirmed')
  expect(onClose).not.toHaveBeenCalled()
  expect(submit).toHaveBeenCalledTimes(2)
  expect(submit.mock.calls[1][0]).toEqual(submit.mock.calls[0][0])

  const secondArticle = within(screen.getByText('second', { selector: 'aside article p' }).closest('article')!)
  const firstArticle = within(screen.getByText('original', { selector: 'aside article p' }).closest('article')!)
  await waitFor(() => expect(firstArticle.getByRole('checkbox')).not.toBeChecked())
  expect(secondArticle.getByRole('checkbox')).toBeChecked()

  submit.mockImplementationOnce(async ({ SubmissionID }) => ({ SubmissionID, Status: 'accepted' }))
  const sendButton = secondPreview.getByRole('button', { name: 'CodingReview.send' })
  await waitFor(() => expect(sendButton).not.toHaveClass('yakit-btn-loading'))
  fireEvent.click(sendButton)
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  expect(submit).toHaveBeenCalledTimes(3)
  expect(submit.mock.calls[2][0].SuggestionIDs).not.toEqual(['one'])
})

it('首次草稿加载失败后重新打开评审页时自动重试拉取', async () => {
  const pending = Promise.withResolvers<ReturnType<typeof saved>>()
  load.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(saved(2, 'recovered'))
  const first = render(<CodingReviewPage sessionID="retry-after-remount" onClose={vi.fn()} />)
  // 等首次挂载完成再模拟请求失败，避免挂载时的重试逻辑提前消费第二次响应。
  await waitFor(() => expect(load).toHaveBeenCalledOnce())
  pending.reject(new Error('network error'))
  await screen.findByText('Error: network error')
  first.unmount()

  render(<CodingReviewPage sessionID="retry-after-remount" onClose={vi.fn()} />)
  await screen.findByText('recovered', { selector: 'article p' })
  expect(load).toHaveBeenCalledTimes(2)
})
