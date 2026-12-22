import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createStore } from 'zustand/vanilla'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CodingReviewPage from '../CodingReviewPage'
import type { CodingReviewPanelProps } from '../CodingReviewPanel'
import { createReviewSubmission } from '../submission'
import { emptyReviewDraft } from '../reviewState'

const store = createStore(() => ({ execute: false, initLoading: false, grpcLoadMoreLoading: false }))
const start = vi.fn()
const submit = vi.fn()
const save = vi.fn()
const canStart = vi.fn()
const closing = vi.fn()
const closed = vi.fn()
vi.mock('@/pages/ai-re-act/hooks/useStartAIChat', () => ({ useStartAIChat: () => start }))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: {
    getSession: () => ({ store }),
    isSessionClosing: () => closing(),
    whenSessionClosed: () => closed(),
    canStartExecutingSession: () => canStart(),
    getSessionExecute: () => store.getState().execute,
    isSessionReady: () => store.getState().execute,
  },
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('../useReviewComparison', () => ({
  useReviewComparison: () => ({ data: { Range: 'branch', Version: 'v1' } }),
}))
vi.mock('../api', () => ({
  comparisonFiles: () => [],
  getReviewState: async () => ({
    Revision: 4,
    StateJSON: JSON.stringify({
      ...emptyReviewDraft(),
      suggestions: [{ id: 'one', scope: 'overall', selected: true }],
    }),
  }),
  saveReviewState: (...args: unknown[]) => save(...args),
  submitReview: (...args: unknown[]) => submit(...args),
}))
vi.mock('../CodingReviewPanel', () => ({
  default: ({ draftToolbar, onSend, onDraftChange }: CodingReviewPanelProps) => (
    <>
      {draftToolbar}
      <button onClick={() => onSend?.(['one'])}>send</button>
      <button onClick={() => onDraftChange?.((draft) => ({ ...draft, suggestions: [] }))}>edit</button>
    </>
  ),
}))

beforeEach(() => {
  vi.resetAllMocks()
  store.setState({ execute: false, initLoading: false, grpcLoadMoreLoading: false })
  canStart.mockReturnValue(true)
  start.mockImplementation((_, accepted) => {
    store.setState({ execute: true, initLoading: true })
    accepted()
    return true
  })
  submit.mockImplementation(async ({ SubmissionID }) => ({ SubmissionID, Status: 'accepted' }))
  save.mockResolvedValue({ Revision: 5 })
})
afterEach(() => {
  cleanup()
  localStorage.clear()
})

async function openReview(sessionID: string) {
  const onClose = vi.fn()
  const view = render(<CodingReviewPage sessionID={sessionID} onClose={onClose} />)
  const send = await screen.findByText('send')
  return { ...view, send, onClose }
}

it('恢复原会话，历史回放结束后只重试一次原提交，成功后取消勾选', async () => {
  const review = { SessionID: 'old', ProjectIndex: 0, Range: 'branch', Commit: '' } as const
  const request = createReviewSubmission(review, 4, 'v1', ['one'])
  localStorage.setItem(
    'coding-review-submission:' + JSON.stringify(review),
    JSON.stringify({
      request,
      result: { Status: 'failed', Message: 'wait running aireact session timeout: old' },
    }),
  )
  const { send, onClose } = await openReview('old')
  expect(screen.getByText('CodingReview.sessionDisconnected')).toBeVisible()
  expect(screen.queryByText(/aireact/)).toBeNull()
  fireEvent.click(screen.getByText('CodingReview.checkDelivery'))
  fireEvent.click(send)
  await waitFor(() => expect(start).toHaveBeenCalledOnce())
  expect(start.mock.calls[0][0]).toEqual({ target: { kind: 'resume', sessionId: 'old' }, qs: '' })
  expect(submit).not.toHaveBeenCalled()
  await act(async () => store.setState({ initLoading: false, grpcLoadMoreLoading: true }))
  expect(submit).not.toHaveBeenCalled()
  await act(async () => store.setState({ grpcLoadMoreLoading: false }))
  expect(onClose).toHaveBeenCalledOnce()
  expect(submit).toHaveBeenCalledExactlyOnceWith(request)
  expect(save.mock.calls[0][2].suggestions[0].selected).toBe(false)
})

it('运行中直接复用原连接，接受排队回执', async () => {
  store.setState({ execute: true })
  submit.mockResolvedValue({ Status: 'queued' })
  const { send, onClose } = await openReview('running')
  fireEvent.click(send)
  await screen.findByText('CodingReview.deliveryStatus.queued')
  expect(onClose).toHaveBeenCalledOnce()
  expect(start).not.toHaveBeenCalled()
  expect(submit).toHaveBeenCalledOnce()
})

it('关闭评审后即使会话恢复也不会发送', async () => {
  const { send, unmount } = await openReview('abort')
  fireEvent.click(send)
  await waitFor(() => expect(start).toHaveBeenCalledOnce())
  unmount()
  await act(async () => store.setState({ initLoading: false }))
  expect(submit).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})

it('恢复过程中发生编辑，保留新内容并要求重新预览', async () => {
  const { send } = await openReview('edit')
  fireEvent.click(send)
  await waitFor(() => expect(start).toHaveBeenCalledOnce())
  fireEvent.click(screen.getByText('edit'))
  await act(async () => store.setState({ initLoading: false }))
  expect(screen.getByRole('alert')).toHaveTextContent('CodingReview.draftChanged')
  expect(submit).not.toHaveBeenCalled()
})

it('等待原连接关闭，恢复被拒绝时不提交、不改动建议', async () => {
  closing.mockReturnValueOnce(true)
  start.mockReturnValue(false)
  const { send } = await openReview('rejected')
  fireEvent.click(send)
  await screen.findByText('CodingReview.connectionFailed')
  expect(closed).toHaveBeenCalledOnce()
  expect(start).toHaveBeenCalledOnce()
  expect(submit).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})

it.each(['failed', 'outcome-unknown'])('发送状态为 %s 时留在评审页并保留勾选', async (Status) => {
  store.setState({ execute: true })
  submit.mockResolvedValue({ Status })
  const { send, onClose } = await openReview(Status)
  fireEvent.click(send)
  await screen.findByText('CodingReview.deliveryStatus.' + Status)
  expect(onClose).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})
