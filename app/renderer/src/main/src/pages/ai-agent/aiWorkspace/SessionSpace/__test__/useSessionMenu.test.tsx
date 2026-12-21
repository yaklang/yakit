import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { yakitNotify } from '@/utils/notification'
import { grpcMoveAISessionWorkSpace } from '../../../grpc'
import type { AISession } from '../../../type/aiChat'
import { getWorkspaceCatalog, setWorkspaceNames } from '../../currentWorkspace'
import { useSessionMenu, useSessionWorkspaceModal } from '../useSessionMenu'

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('../../../grpc', () => ({ grpcMoveAISessionWorkSpace: vi.fn() }))
vi.mock('../../../hooks/useSidebarSession', () => ({ selectSidebarTab: () => ({ sessionId: '' }) }))
vi.mock('../WorkspacePicker/WorkspacePicker', () => ({
  default: ({ onSelect, onCreate }: { onSelect: (id: number) => void; onCreate: () => void }) => (
    <>
      <button onClick={() => onSelect(2)}>select</button>
      <button onClick={onCreate}>create</button>
    </>
  ),
}))
vi.mock('../../AIWorkspaceHeader/CreateWorkspaceModal/CreateWorkspaceModal', () => ({
  default: ({ onCreate }: { onCreate: (value: { name: string; directories: string[] }) => void }) => (
    <button onClick={() => onCreate({ name: 'New', directories: ['/new'] })}>submit</button>
  ),
}))

const session = { SessionID: 'session', Source: 'ai', Title: 'Session', WorkSpaceId: 0 } as AISession
const actions = { edit: vi.fn(), confirmDelete: vi.fn(), openWorkspaceDialog: vi.fn() }

beforeEach(() => {
  vi.clearAllMocks()
  setWorkspaceNames([])
})

describe('useSessionMenu', () => {
  it.each([
    [{ ...session, Source: 'im' }, true],
    [{ ...session, Source: 'flow' }, true],
    [{ ...session, Source: undefined, StartParams: { Source: 'webFuzzer' } }, true],
    [{ ...session, isDraftSession: true }, true],
    [{ ...session, WorkSpaceId: 1, StartParams: { AgentMode: 'coding' } }, true],
    [{ ...session, WorkSpaceId: 1, StartParams: { AgentMode: 'coding', CodingWorktreeID: 'tree' } }, true],
    [session, false],
  ])('不支持的来源、Coding 会话、草稿或无工作区上下文时隐藏移动入口', (item, withWorkspace) => {
    const { result } = renderHook(() =>
      useSessionMenu(item as AISession, {
        ...actions,
        openWorkspaceDialog: withWorkspace ? actions.openWorkspaceDialog : undefined,
      }),
    )
    act(() => result.current.setOpen(true))
    expect(result.current.menu.data?.some((entry) => entry && 'key' in entry && entry.key === 'pick')).toBe(false)
  })

  it.each(['ai', ''])('工作区中的本地正式会话 %s 可以移动', (source) => {
    const { result } = renderHook(() => useSessionMenu({ ...session, Source: source } as AISession, actions))
    act(() => result.current.setOpen(true))
    expect(result.current.menu.data?.some((entry) => entry && 'key' in entry && entry.key === 'pick')).toBe(true)
  })

  it('关闭菜单时保留快照项直到退场动画结束', () => {
    const { result } = renderHook(() => useSessionMenu(session, actions))
    act(() => result.current.setOpen(true))
    expect(result.current.open).toBe(true)
    act(() => result.current.setOpen(false))
    expect(result.current.open).toBe(false)
    expect(result.current.menu.data?.some((entry) => entry && 'key' in entry && entry.key === 'pick')).toBe(true)
  })
})

const ModalHarness = () => {
  const { openWorkspaceDialog, workspaceModal } = useSessionWorkspaceModal()
  return (
    <>
      <button onClick={() => openWorkspaceDialog(session)}>open</button>
      {workspaceModal}
    </>
  )
}

describe('useSessionWorkspaceModal', () => {
  it('旧引擎不支持移动时显示降级提示', async () => {
    vi.mocked(grpcMoveAISessionWorkSpace).mockRejectedValueOnce(new Error('UNIMPLEMENTED'))
    render(<ModalHarness />)
    fireEvent.click(screen.getByText('open'))
    fireEvent.click(screen.getByText('select'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'SessionSpace.moveUnsupported'))
  })

  it('新建空间的响应先于目录推送时补写目录', async () => {
    vi.mocked(grpcMoveAISessionWorkSpace).mockResolvedValueOnce({ Id: 2, Name: 'New', Directories: ['/new'] })
    render(<ModalHarness />)
    fireEvent.click(screen.getByText('open'))
    fireEvent.click(screen.getByText('create'))
    fireEvent.click(screen.getByText('submit'))
    await waitFor(() => expect(getWorkspaceCatalog()).toEqual([{ id: '2', name: 'New', directories: ['/new'] }]))
    expect(grpcMoveAISessionWorkSpace).toHaveBeenCalledWith({
      SessionID: 'session',
      ExpectedWorkSpaceId: 0,
      NewWorkSpace: { Name: 'New', Directories: ['/new'] },
    })
  })
})
