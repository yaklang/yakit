import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  beginWorkspaceCatalogLoad,
  publishWorkspaceCatalog,
  refreshSessionWorkspace,
  refreshWorkspaceCatalog,
  resetWorkspaceCatalogLoadState,
  useActiveSessionWorkspace,
} from '../loadWorkspaceCatalog'
import { alignCurrentWorkspace, markWorkspaceSelected } from '../alignCurrentWorkspace'
import { getCurrentWorkspace, setCurrentWorkspace, setWorkspaceNames } from '../currentWorkspace'
import emiter from '@/utils/eventBus/eventBus'
import { sessionWorkSpaceIndex } from '../../sessionWorkSpaceIndex'

const mocks = vi.hoisted(() => ({
  activeId: 'active',
  queryWorkspace: vi.fn(),
  querySession: vi.fn(),
}))
vi.mock('@/pages/ai-agent/grpc', () => ({
  grpcQueryAIWorkSpace: (...args: unknown[]) => mocks.queryWorkspace(...args),
  grpcQueryAISession: (...args: unknown[]) => mocks.querySession(...args),
}))
vi.mock('@/utils/kv', () => ({ getRemoteValue: vi.fn(async () => ''), setRemoteValue: vi.fn() }))
vi.mock('../../hooks/useSidebarSession', () => ({ selectSidebarTab: () => ({ sessionId: mocks.activeId }) }))

beforeEach(() => {
  vi.clearAllMocks()
  resetWorkspaceCatalogLoadState()
  sessionWorkSpaceIndex.setState({ ids: {} })
  mocks.activeId = 'active'
  setWorkspaceNames([])
  alignCurrentWorkspace(0)
  setCurrentWorkspace({ id: '0', name: '', directories: [] })
  mocks.queryWorkspace.mockResolvedValue({ Total: 1, Data: [{ Id: 2, Name: 'project', Directories: ['/z', '/a'] }] })
  mocks.querySession.mockResolvedValue({ Data: [{ SessionID: 'active', WorkSpaceId: 2 }] })
})

describe('useActiveSessionWorkspace', () => {
  const alpha = { id: '1', name: 'Alpha', directories: ['/a'] }
  const bravo = { id: '2', name: 'Bravo', directories: ['/b'] }

  beforeEach(() => {
    setWorkspaceNames([alpha, bravo])
    setCurrentWorkspace(alpha)
  })

  it('切回后台已迁移的会话时重新读取归属，同一标签重新渲染不覆盖手选工作区', async () => {
    sessionWorkSpaceIndex.setState({ ids: { active: 1 } })
    const { rerender } = renderHook((id?: string) => useActiveSessionWorkspace(id))
    expect(mocks.querySession).not.toHaveBeenCalled()
    rerender('active')
    await waitFor(() => expect(getCurrentWorkspace()).toEqual(bravo))
    setCurrentWorkspace(alpha)
    rerender('active')
    expect(getCurrentWorkspace()).toEqual(alpha)
    expect(mocks.querySession).toHaveBeenCalledTimes(1)
  })

  it('已有最新归属时立即对齐，切走后迟到的查询不能覆盖新标签', async () => {
    let resolveSession: (value: unknown) => void = () => {}
    mocks.querySession.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSession = resolve
      }),
    )
    sessionWorkSpaceIndex.setState({ ids: { active: 2 } })
    const { rerender } = renderHook((id?: string) => useActiveSessionWorkspace(id), { initialProps: 'active' })
    expect(getCurrentWorkspace()).toEqual(bravo)
    rerender(undefined)
    setCurrentWorkspace(alpha)
    await act(async () => resolveSession({ Data: [{ SessionID: 'active', WorkSpaceId: 0 }] }))
    expect(getCurrentWorkspace()).toEqual(alpha)
  })

  it('切到未绑定会话清空目录，查询期间手选的工作区优先', async () => {
    sessionWorkSpaceIndex.setState({ ids: { active: 0 } })
    renderHook(() => useActiveSessionWorkspace('active'))
    expect(getCurrentWorkspace()).toMatchObject({ id: '0', directories: [] })
    markWorkspaceSelected()
    setCurrentWorkspace(alpha)
    await act(async () => {})
    expect(getCurrentWorkspace()).toEqual(alpha)
  })

  it('冷启动的目录默认值不覆盖稍后返回的会话归属，缺少目标时重新加载目录', async () => {
    let resolveSession: (value: unknown) => void = () => {}
    mocks.querySession.mockReturnValueOnce(new Promise((resolve) => (resolveSession = resolve)))
    setWorkspaceNames([])
    setCurrentWorkspace(undefined)
    sessionWorkSpaceIndex.setState({ ids: { active: 1 } })
    renderHook(() => useActiveSessionWorkspace('active'))
    await act(async () => {
      await publishWorkspaceCatalog([{ ...alpha, folderCount: 1 }], beginWorkspaceCatalogLoad())
    })
    expect(getCurrentWorkspace()?.id).toBe('1')
    await act(async () => resolveSession({ Data: [{ SessionID: 'active', WorkSpaceId: 2 }] }))
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/z', '/a'] }))
    expect(mocks.queryWorkspace).toHaveBeenCalledTimes(1)
  })

  it('查询或目录刷新期间手选空间会取消挂起的对齐', async () => {
    let resolveCatalog: (value: unknown) => void = () => {}
    mocks.queryWorkspace.mockReturnValueOnce(new Promise((resolve) => (resolveCatalog = resolve)))
    setWorkspaceNames([alpha])
    renderHook(() => useActiveSessionWorkspace('active'))
    await waitFor(() => expect(mocks.queryWorkspace).toHaveBeenCalledOnce())
    markWorkspaceSelected()
    setCurrentWorkspace(alpha)
    await act(async () => resolveCatalog({ Total: 1, Data: [{ Id: 2, Name: 'project', Directories: ['/z'] }] }))
    await act(async () =>
      publishWorkspaceCatalog(
        [
          { ...bravo, folderCount: 1 },
          { ...alpha, folderCount: 1 },
        ],
        beginWorkspaceCatalogLoad(),
      ),
    )
    expect(getCurrentWorkspace()).toEqual(alpha)
  })
})

describe('workspace change invalidation', () => {
  it('提升当前会话后重新读取归属，并保持后端的目录顺序', async () => {
    const update = vi.fn()
    emiter.on('sessionData', update)
    try {
      await refreshSessionWorkspace('active')
      expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/z', '/a'] })
      expect(JSON.parse(update.mock.calls[0][0])).toMatchObject({
        type: 'updateSession',
        sessionId: 'active',
        updates: { WorkSpaceId: 2 },
      })
    } finally {
      emiter.off('sessionData', update)
    }
  })

  it('清空目录仍保留归属，解绑才切回未绑定入口', async () => {
    mocks.queryWorkspace.mockResolvedValue({ Total: 1, Data: [{ Id: 2, Name: 'project', Directories: [] }] })
    await refreshSessionWorkspace('active')
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: [] })
    mocks.querySession.mockResolvedValue({ Data: [{ SessionID: 'active', WorkSpaceId: 0 }] })
    await refreshSessionWorkspace('active')
    expect(getCurrentWorkspace()).toMatchObject({ id: '0', directories: [] })
  })

  it('后台会话提升不切换用户正在查看的空间', async () => {
    mocks.activeId = 'other'
    await refreshSessionWorkspace('active')
    expect(getCurrentWorkspace()?.id).toBe('0')
  })

  it('请求失败保留原状态，下一条通知能够重试', async () => {
    mocks.querySession.mockRejectedValueOnce(new Error('offline'))
    await expect(refreshSessionWorkspace('active')).rejects.toThrow('offline')
    expect(getCurrentWorkspace()?.id).toBe('0')
    await refreshSessionWorkspace('active')
    expect(getCurrentWorkspace()?.id).toBe('2')
  })

  it('变更通知刷新后，较早的页面目录响应不能覆盖新目录', async () => {
    const earlier = beginWorkspaceCatalogLoad()
    await refreshSessionWorkspace('active')
    await publishWorkspaceCatalog([{ id: '2', name: 'project', directories: ['/old'], folderCount: 1 }], earlier)
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/z', '/a'] })
  })

  it('变更通知的旧目录响应保留较新的目录，同时同步会话归属', async () => {
    let resolveCatalog: (value: unknown) => void = () => {}
    mocks.queryWorkspace.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCatalog = resolve
      }),
    )
    const refresh = refreshSessionWorkspace('active')
    await publishWorkspaceCatalog(
      [
        { id: '0', name: '', directories: [], folderCount: 0 },
        { id: '2', name: 'project', directories: ['/new'], folderCount: 1 },
      ],
      beginWorkspaceCatalogLoad(),
    )
    resolveCatalog({ Total: 1, Data: [{ Id: 2, Name: 'project', Directories: ['/old'] }] })
    await refresh
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/new'] })
  })
})

describe('duplex workspace invalidation', () => {
  it('没有当前聊天也刷新目录并通知会话列表重查', async () => {
    mocks.activeId = ''
    const update = vi.fn()
    emiter.on('sessionData', update)
    try {
      await refreshWorkspaceCatalog()
      expect(mocks.queryWorkspace).toHaveBeenCalledTimes(1)
      expect(mocks.querySession).not.toHaveBeenCalled()
      expect(update).toHaveBeenCalledWith(JSON.stringify({ type: 'refresh' }))
    } finally {
      emiter.off('sessionData', update)
    }
  })

  it('有当前聊天时同步持久化绑定', async () => {
    await refreshWorkspaceCatalog()
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/z', '/a'] })
  })

  it('目录变化不将用户选择的其他工作区切回当前聊天的旧绑定', async () => {
    sessionWorkSpaceIndex.setState({ ids: { active: 2 } })
    setCurrentWorkspace({ id: '3', name: 'chosen', directories: ['/chosen'] })
    mocks.queryWorkspace.mockResolvedValue({
      Total: 2,
      Data: [
        { Id: 2, Name: 'project', Directories: ['/updated'] },
        { Id: 3, Name: 'chosen', Directories: ['/chosen'] },
      ],
    })
    await refreshWorkspaceCatalog()
    expect(getCurrentWorkspace()).toMatchObject({ id: '3', directories: ['/chosen'] })
  })

  it('查询中的新通知保留最后一次刷新，最终目录不会丢失', async () => {
    let resolveFirst: (value: unknown) => void = () => {}
    mocks.queryWorkspace.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve
      }),
    )
    const first = refreshWorkspaceCatalog()
    const second = refreshWorkspaceCatalog()
    expect(second).toBe(first)
    mocks.queryWorkspace.mockResolvedValue({ Total: 1, Data: [{ Id: 2, Name: 'project', Directories: ['/latest'] }] })
    resolveFirst({ Total: 1, Data: [{ Id: 2, Name: 'project', Directories: ['/old'] }] })
    await second
    expect(mocks.queryWorkspace).toHaveBeenCalledTimes(2)
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/latest'] })
  })
})
