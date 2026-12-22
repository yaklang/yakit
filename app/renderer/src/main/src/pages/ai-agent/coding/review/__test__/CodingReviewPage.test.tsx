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
