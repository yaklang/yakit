import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MessageCircleWarningOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { AINotifyType, type AIAgentGrpcApi } from '@/pages/ai-re-act/hooks/grpcApi'
import SessionSpaceItem from '../SessionSpaceItem'
import type { SessionSpaceView } from '../../type'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../../currentWorkspace', () => ({
  useCurrentWorkspace: () => ({ id: '11', name: '213' }),
  useWorkspaceNames: () => ({ '11': '213' }),
}))

const item = {
  SessionID: 'session-1',
  Title: '活跃会话',
  kind: 'running',
  WorkSpaceId: 11,
  StartParams: { WorkSpaceId: 999 },
} as SessionSpaceView

const openMenu = () => {
  fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.more' }))
}

describe('SessionSpaceItem 更多菜单', () => {
  const onEdit = vi.fn()
  const onDelete = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    onDelete.mockResolvedValue(undefined)
  })

  const renderItem = () => render(<SessionSpaceItem item={item} onEdit={onEdit} onDelete={onDelete} />)

  it('轮次、执行时间和审阅文案随会话更新，额度通知不影响状态', () => {
    const { store } = globalSessionEngine.ensureSession('status-subtitle')
    const session = { ...item, SessionID: 'status-subtitle' }
    const { rerender } = render(<SessionSpaceItem item={session} />)
    act(() =>
      store.getState().updateState({
        execute: true,
        pendingReply: true,
        focusMode: '场景',
        notifyMessage: {
          type: AINotifyType.notify429TypeQuotaExceeded,
          content: '额度不足',
          label: { Zh: '', En: '' },
        },
        sessionSnapshot: { current_round: 3, execution: { execution_seconds: 92 } } as AIAgentGrpcApi.SessionSnapshot,
      }),
    )
    expect(screen.getByText('AIRunningStatus.round · 1m32s · 213')).toBeInTheDocument()
    act(() => store.getState().updateState({ currentReviewDetail: { token: 'r', renderNum: 0 } }))
    rerender(<SessionSpaceItem item={{ ...session, kind: 'review' }} />)
    expect(screen.getByText('SessionSpace.waitingReview · 213')).toBeInTheDocument()
  })

  it('按列表传入的 error 状态展示错误图标', () => {
    const { container, rerender } = render(<SessionSpaceItem item={{ ...item, kind: 'error' }} />)
    const expected = render(<MessageCircleWarningOutlined size={16} />).container.querySelector('svg')
    expect(container.querySelector('[aria-hidden="true"] svg')).toEqual(expected)
    rerender(<SessionSpaceItem item={{ ...item, kind: 'idle' }} />)
    expect(container.querySelector('[aria-hidden="true"] svg')).not.toEqual(expected)
  })

  it('编辑把当前会话交给父级', async () => {
    renderItem()
    openMenu()
    fireEvent.click(await screen.findByText('HistoryChatList.editTitle'))
    expect(onEdit).toHaveBeenCalledWith(item)
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('确认后删除，取消不删除', async () => {
    renderItem()
    openMenu()
    fireEvent.click(await screen.findByText('HistoryChatList.delete'))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.cancel' }))
    expect(onDelete).not.toHaveBeenCalled()

    openMenu()
    fireEvent.click(await screen.findByText('HistoryChatList.delete'))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(item))
  })

  it('删除失败后结束加载，由父级处理错误', async () => {
    onDelete.mockRejectedValueOnce(new Error('offline'))
    renderItem()
    openMenu()
    fireEvent.click(await screen.findByText('HistoryChatList.delete'))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    const button = screen.getByRole('button', { name: 'HistoryChatList.more' })
    await waitFor(() => expect(button).not.toHaveClass('ant-btn-loading'))
    expect(onDelete).toHaveBeenCalledOnce()
  })
})
