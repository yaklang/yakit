import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { yakitNotify } from '@/utils/notification'
import { grpcMoveAISessionWorkSpace } from '../../../../grpc'
import { alignCurrentWorkspace } from '../../../alignCurrentWorkspace'
import SessionSpaceItem from '../SessionSpaceItem'
import type { SessionSpaceView } from '../../type'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../../currentWorkspace', () => ({
  useCurrentWorkspace: () => ({ id: '11', name: '213' }),
  useWorkspaceNames: () => ({ '11': '213', '12': 'Bravo' }),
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

  const renderItem = () =>
    render(<SessionSpaceItem item={item} onEdit={onEdit} onDelete={onDelete} onWorkspaceDialog={vi.fn()} />)

  it.each([
    ['Bravo', 12],
    ['AIWorkspace.unboundName', 0],
  ] as const)('右键移动活跃会话到 %s，排除原工作区并同步当前侧栏', async (label, id) => {
    const onClick = vi.fn()
    vi.mocked(grpcMoveAISessionWorkSpace).mockResolvedValueOnce({ Id: id, Name: id ? label : '', Directories: [] })
    render(<SessionSpaceItem item={item} onClick={onClick} onWorkspaceDialog={vi.fn()} />)
    fireEvent.contextMenu(screen.getByText('活跃会话'))
    fireEvent.mouseOver(await screen.findByText('SessionSpace.moveToWorkspace'))
    const target = await screen.findByText(label)
    expect(screen.queryByRole('menuitem', { name: '213' })).toBeNull()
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
    renderItem()
    openMenu()
    fireEvent.mouseOver(await screen.findByText('SessionSpace.moveToWorkspace'))
    fireEvent.click(await screen.findByText('Bravo'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'SessionSpace.moveFailed'))
    expect(alignCurrentWorkspace).not.toHaveBeenCalled()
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
