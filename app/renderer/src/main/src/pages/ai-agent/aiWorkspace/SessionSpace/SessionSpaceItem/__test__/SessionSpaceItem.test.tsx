import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { VirtuosoMockContext } from 'react-virtuoso'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MessageCircleWarningOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { AINotifyType, type AIAgentGrpcApi } from '@/pages/ai-re-act/hooks/grpcApi'
import { yakitNotify } from '@/utils/notification'
import { grpcMoveAISessionWorkSpace } from '../../../../grpc'
import { alignCurrentWorkspace } from '../../../alignCurrentWorkspace'
import { useSessionWorkspaceModal } from '../../useSessionMenu'
import SessionSpaceItem from '../SessionSpaceItem'
import type { SessionSpaceView } from '../../type'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../../currentWorkspace', () => ({
  useCurrentWorkspace: () => ({ id: '11', name: '213' }),
  useWorkspaceNames: () => ({ '11': '213', '12': 'Bravo' }),
  useWorkspaceCatalog: () => [
    { id: '11', name: '213', directories: [] },
    { id: '12', name: 'Bravo', directories: ['/bravo'] },
  ],
  getWorkspaceCatalog: () => [{ id: '11' }, { id: '12' }],
}))
vi.mock('../../../../grpc', () => ({ grpcMoveAISessionWorkSpace: vi.fn() }))
vi.mock('../../../../hooks/useSidebarSession', () => ({ selectSidebarTab: () => ({ sessionId: 'session-1' }) }))
vi.mock('../../../alignCurrentWorkspace', () => ({ alignCurrentWorkspace: vi.fn() }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))

const item = {
  SessionID: 'session-1',
  Title: '活跃会话',
  kind: 'running',
  WorkSpaceId: 11,
  StartParams: { WorkSpaceId: 999 },
} as SessionSpaceView

const ActiveSession = ({ onClick }: { onClick?: () => void }) => {
  const { openWorkspaceDialog, workspaceModal } = useSessionWorkspaceModal()
  return (
    <VirtuosoMockContext.Provider value={{ viewportHeight: 264, itemHeight: 38 }}>
      <SessionSpaceItem item={item} onClick={onClick} onWorkspaceDialog={openWorkspaceDialog} />
      {workspaceModal}
    </VirtuosoMockContext.Provider>
  )
}

const openMenu = () => {
  fireEvent.contextMenu(screen.getByText('活跃会话'))
}

describe('SessionSpaceItem 更多菜单', () => {
  const onEdit = vi.fn()
  const onDelete = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    onDelete.mockResolvedValue(undefined)
  })

  const renderItem = () =>
    render(<SessionSpaceItem item={item} onEdit={onEdit} onDelete={onDelete} onWorkspaceDialog={vi.fn()} />)

  it.each([
    ['Bravo', 12],
    ['SessionSpace.moveToUnbound', 0],
  ] as const)('右键移动活跃会话到 %s，排除原工作区并同步当前侧栏', async (label, id) => {
    const onClick = vi.fn()
    vi.mocked(grpcMoveAISessionWorkSpace).mockResolvedValueOnce({ Id: id, Name: id ? label : '', Directories: [] })
    render(<ActiveSession onClick={onClick} />)
    fireEvent.contextMenu(screen.getByText('活跃会话'))
    fireEvent.click(await screen.findByText('SessionSpace.moveToWorkspace'))
    const target = await screen.findByText(label)
    expect(screen.getByRole('combobox', { name: 'SessionSpace.searchWorkspace' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: '213' })).toBeNull()
    expect(screen.getByText('SessionSpace.createWorkspace')).toBeInTheDocument()
    fireEvent.click(target)
    expect(grpcMoveAISessionWorkSpace).toHaveBeenCalledWith({
      SessionID: 'session-1',
      ExpectedWorkSpaceId: 11,
      WorkSpaceId: id,
    })
    await waitFor(() => expect(alignCurrentWorkspace).toHaveBeenCalledWith(id))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('移动失败时保留原工作区并提示错误', async () => {
    vi.mocked(grpcMoveAISessionWorkSpace).mockRejectedValueOnce(new Error('binding changed'))
    render(<ActiveSession />)
    openMenu()
    fireEvent.click(await screen.findByText('SessionSpace.moveToWorkspace'))
    fireEvent.click(await screen.findByText('Bravo'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'SessionSpace.moveFailed'))
    expect(alignCurrentWorkspace).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('轮次、执行时间和审阅文案随会话更新，额度通知不影响状态', () => {
    const { store } = globalSessionEngine.ensureSession('status-subtitle')
    const session = { ...item, SessionID: 'status-subtitle' }
    const { rerender } = render(<SessionSpaceItem item={session} onWorkspaceDialog={vi.fn()} />)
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
    rerender(<SessionSpaceItem item={{ ...session, kind: 'review' }} onWorkspaceDialog={vi.fn()} />)
    expect(screen.getByText('SessionSpace.waitingReview · 213')).toBeInTheDocument()
  })

  it('按列表传入的 error 状态展示错误图标', () => {
    const { container, rerender } = render(
      <SessionSpaceItem item={{ ...item, kind: 'error' }} onWorkspaceDialog={vi.fn()} />,
    )
    const expected = render(<MessageCircleWarningOutlined size={16} />).container.querySelector('svg')
    expect(container.querySelector('[aria-hidden="true"] svg')).toEqual(expected)
    rerender(<SessionSpaceItem item={{ ...item, kind: 'idle' }} onWorkspaceDialog={vi.fn()} />)
    expect(container.querySelector('[aria-hidden="true"] svg')).not.toEqual(expected)
  })

  it('操作按钮使用当前会话，且不会打开会话', () => {
    const onClick = vi.fn()
    const onWorkspaceDialog = vi.fn()
    render(
      <SessionSpaceItem
        item={item}
        onClick={onClick}
        onEdit={onEdit}
        onDelete={onDelete}
        onWorkspaceDialog={onWorkspaceDialog}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.editTitle', hidden: true }))
    expect(onEdit).toHaveBeenCalledWith(item)
    fireEvent.click(screen.getByRole('button', { name: 'SessionSpace.moveToWorkspace', hidden: true }))
    expect(onWorkspaceDialog).toHaveBeenCalledWith(item)
    expect(onDelete).not.toHaveBeenCalled()
    expect(onClick).not.toHaveBeenCalled()
  })

  it('不支持移动的会话不展示工作区按钮', () => {
    render(<SessionSpaceItem item={{ ...item, Source: 'im' }} onWorkspaceDialog={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'SessionSpace.moveToWorkspace', hidden: true })).not.toBeInTheDocument()
  })

  it.each(['HistoryChatList.editTitle', 'SessionSpace.moveToWorkspace', 'HistoryChatList.delete'])(
    '操作按钮 %s 悬浮显示提示而不是原生 title',
    async (label) => {
      renderItem()
      const button = screen.getByRole('button', { name: label, hidden: true })
      expect(button).not.toHaveAttribute('title')
      fireEvent.mouseEnter(button)
      expect(await screen.findByRole('tooltip')).toHaveTextContent(label)
    },
  )

  it('确认后删除，取消不删除', async () => {
    renderItem()
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.delete', hidden: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.cancel' }))
    expect(onDelete).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.delete', hidden: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(item))
  })

  it('删除失败后结束加载，由父级处理错误', async () => {
    onDelete.mockRejectedValueOnce(new Error('offline'))
    renderItem()
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.delete', hidden: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    const button = screen.getByRole('button', { name: 'HistoryChatList.delete', hidden: true })
    await waitFor(() => expect(button).not.toHaveClass('yakit-btn-loading'))
    expect(onDelete).toHaveBeenCalledOnce()
  })
})
