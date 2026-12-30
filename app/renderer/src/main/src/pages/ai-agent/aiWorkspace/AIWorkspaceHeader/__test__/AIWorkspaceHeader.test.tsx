import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import AIWorkspaceHeader from '../AIWorkspaceHeader'
import { alignCurrentWorkspace } from '../../alignCurrentWorkspace'
import { resetWorkspaceCatalogLoadState, useEnsureWorkspaceCatalog } from '../../loadWorkspaceCatalog'
import { getCurrentWorkspace, getWorkspaceNames, setCurrentWorkspace, setWorkspaceNames } from '../../currentWorkspace'
import emiter from '@/utils/eventBus/eventBus'
import type * as Ahooks from 'ahooks'

const guideState = vi.hoisted(() => ({ visible: false, cache: new Map<string, unknown>() }))
const guideCache = vi.hoisted(() => ({
  get: vi.fn(async (key: string) => guideState.cache.get(key)),
  set: vi.fn((key: string, value: unknown) => {
    guideState.cache.set(key, value)
  }),
}))

vi.mock('ahooks', async (importOriginal) => ({
  ...(await importOriginal<typeof Ahooks>()),
  useInViewport: () => [guideState.visible],
}))

const mocks = vi.hoisted(() => ({
  onNewChat: vi.fn(),
  onOpenFileFolder: vi.fn(),
  queryAIWorkSpace: vi.fn(),
  createAIWorkSpace: vi.fn(),
  updateAIWorkSpace: vi.fn(),
  deleteAIWorkSpace: vi.fn(),
  workspaceHasRunningSession: vi.fn(async (_workSpaceId: number) => false),
  confirm: vi.fn(),
  openFileSystemDialog: vi.fn(),
  getRemoteValue: vi.fn(async (_key: string) => ''),
  setRemoteValue: vi.fn(async (_key: string, _value: string) => undefined),
  notify: vi.fn(),
  closeDeletedSessionTabs: vi.fn(),
  deleteSessions: vi.fn().mockResolvedValue(undefined),
  listWorkspaceSessionIds: vi.fn(async (_workSpaceId: number) => [] as string[]),
  countUnboundSessions: vi.fn(async (): Promise<number | undefined> => 0),
  clearImage: vi.fn(),
  workspaceSessionIds: { 'session-a': 1, 'session-b': 2 } as Record<string, number>,
  activeCounts: {} as Record<string, number>,
  openChatInNewTab: false as boolean | undefined,
  setting: { AgentMode: 'security' },
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string, params?: { count?: number }) => (params?.count != null ? `${key}:${params.count}` : key),
  }),
}))
vi.mock('../../../aiChatWelcome/AIChatWelcomeSideSetting', () => ({
  SideSettingButton: () => <button type="button">pin</button>,
}))
vi.mock('../../../historyChat/HistoryChat', () => ({
  onNewChat: (...args: unknown[]) => mocks.onNewChat(...args),
}))
vi.mock('../../../historyChat/utils', () => ({
  closeDeletedSessionTabs: (...args: unknown[]) => mocks.closeDeletedSessionTabs(...args),
}))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: { deleteSessions: (...args: unknown[]) => mocks.deleteSessions(...args) },
}))
vi.mock('../../../components/aiMilkdownInput/aiCustomFile/hooks/useDeleteAIImageByNode', () => ({
  handleClearAIImage: (...args: unknown[]) => mocks.clearImage(...args),
}))
vi.mock('../../../sessionWorkSpaceIndex', () => ({
  sessionWorkSpaceIndex: { getState: () => ({ ids: mocks.workspaceSessionIds }) },
}))
vi.mock('../../../components/aiFileSystemList/utils', () => ({
  onOpenFileFolder: (...args: unknown[]) => mocks.onOpenFileFolder(...args),
  onFileNotify: vi.fn(async () => {}),
  mergeOnePath: async (origin: { path: string }[], incoming: { path: string }) => {
    if (!incoming.path || origin.some((item) => item.path === incoming.path)) return origin
    return [...origin, { path: incoming.path, isFolder: true }]
  },
}))
vi.mock('@/utils/kv', () => ({
  getLocalValue: guideCache.get,
  setLocalValue: guideCache.set,
  getRemoteValue: (key: string) => mocks.getRemoteValue(key),
  setRemoteValue: (key: string, value: string) => mocks.setRemoteValue(key, value),
}))
vi.mock('@/utils/fileSystemDialog', () => ({
  handleOpenFileSystemDialog: (...args: unknown[]) => mocks.openFileSystemDialog(...args),
}))
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  YakitModalConfirm: (props: { onOk?: () => void }) => {
    mocks.confirm(props)
    return { destroy: vi.fn() }
  },
}))
vi.mock('@/utils/notification', () => ({
  yakitNotify: (...args: unknown[]) => mocks.notify(...args),
}))
vi.mock('../../SessionSpace/sessionActivity', () => ({
  useActiveSessionCountByWorkspace: () => mocks.activeCounts,
}))
vi.mock('@/pages/ai-agent/grpc', () => ({
  grpcQueryAIWorkSpace: (...args: unknown[]) => mocks.queryAIWorkSpace(...args),
  grpcCreateAIWorkSpace: (...args: unknown[]) => mocks.createAIWorkSpace(...args),
  grpcUpdateAIWorkSpace: (...args: unknown[]) => mocks.updateAIWorkSpace(...args),
  grpcDeleteAIWorkSpace: (...args: unknown[]) => mocks.deleteAIWorkSpace(...args),
  grpcListWorkspaceSessionIds: (workSpaceId: number) => mocks.listWorkspaceSessionIds(workSpaceId),
  grpcCountUnboundWorkspaceSessions: () => mocks.countUnboundSessions(),
  grpcWorkspaceHasRunningSession: (workSpaceId: number) => mocks.workspaceHasRunningSession(workSpaceId),
}))
vi.mock('../../../useContext/useStore', () => ({
  default: () => ({ openChatInNewTab: mocks.openChatInNewTab, pageId: 'page-1', setting: mocks.setting }),
}))

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
})

const selectFolders = async (paths: string[]) => {
  mocks.openFileSystemDialog.mockResolvedValueOnce({ canceled: false, filePaths: paths })
  fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectFolder' }))
  expect(await screen.findByText(paths[0])).toBeInTheDocument()
}

beforeEach(() => {
  vi.clearAllMocks()
  guideState.visible = false
  guideState.cache.clear()
  resetWorkspaceCatalogLoadState()
  mocks.setting = { AgentMode: 'security' }
  mocks.openChatInNewTab = false
  mocks.activeCounts = {}
  mocks.workspaceHasRunningSession.mockResolvedValue(false)
  mocks.listWorkspaceSessionIds.mockResolvedValue([])
  mocks.countUnboundSessions.mockResolvedValue(0)
  mocks.workspaceSessionIds = { 'session-a': 1, 'session-b': 2 }
  mocks.deleteSessions.mockResolvedValue(undefined)
  mocks.getRemoteValue.mockResolvedValue('')
  setWorkspaceNames([])
  alignCurrentWorkspace(undefined)
  setCurrentWorkspace(undefined)
  mocks.setRemoteValue.mockClear()
  mocks.queryAIWorkSpace.mockResolvedValue({
    Pagination: { Page: 1, Limit: 100, OrderBy: 'created_at', Order: 'desc' },
    Total: 2,
    Data: [
      { Id: 1, Name: '红队演练 · redhaze', Directories: ['/a', '/b'] },
      { Id: 2, Name: 'Yak 联调开发', Directories: ['/a', '/b', '/c'] },
    ],
  })
  mocks.createAIWorkSpace.mockResolvedValue({
    TableName: 'ai_workspaces_v1',
    Operation: 'create',
    EffectRows: 1,
    CreateID: 9,
  })
  mocks.updateAIWorkSpace.mockResolvedValue({
    TableName: 'ai_workspaces_v1',
    Operation: 'update',
    EffectRows: 1,
  })
  mocks.deleteAIWorkSpace.mockResolvedValue({
    TableName: 'ai_workspaces_v1',
    Operation: 'delete',
    EffectRows: 1,
  })
})

describe('AIWorkspaceHeader', () => {
  it('添加入口隐藏时不读取引导缓存，首次可见后展示并独立记录完成状态', async () => {
    guideState.cache.set('ai-run-mode-guide-seen', true)
    const view = render(<AIWorkspaceHeader />)
    expect(guideCache.get).not.toHaveBeenCalled()
    expect(screen.queryByText('AIWorkspace.addGuideContent')).not.toBeInTheDocument()

    guideState.visible = true
    view.rerender(<AIWorkspaceHeader />)
    expect(await screen.findByText('AIWorkspace.addGuideTitle')).toBeInTheDocument()
    expect(screen.getByText('AIWorkspace.addGuideContent')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.iKnow' }))
    expect(guideCache.set).toHaveBeenCalledExactlyOnceWith('ai-workspace-add-guide-seen', true)
    expect(screen.queryByText('AIWorkspace.addGuideContent')).not.toBeInTheDocument()
    expect(guideState.cache.get('ai-run-mode-guide-seen')).toBe(true)

    view.unmount()
    render(<AIWorkspaceHeader />)
    await waitFor(() => expect(guideCache.get).toHaveBeenCalledTimes(2))
    expect(screen.queryByText('AIWorkspace.addGuideContent')).not.toBeInTheDocument()
    expect(guideCache.set).toHaveBeenCalledTimes(1)
  })

  it.each([true, 'true'])('已有完成标记 %s 时不重复展示添加入口引导', async (seen) => {
    guideState.visible = true
    guideState.cache.set('ai-workspace-add-guide-seen', seen)
    await act(async () => {
      render(<AIWorkspaceHeader />)
    })
    expect(guideCache.get).toHaveBeenCalledWith('ai-workspace-add-guide-seen')
    expect(screen.queryByText('AIWorkspace.addGuideContent')).not.toBeInTheDocument()
    expect(guideCache.set).not.toHaveBeenCalled()
  })

  it('无名称时展示占位文案、添加和固定', () => {
    render(<AIWorkspaceHeader />)
    expect(screen.getByRole('button', { name: 'AIWorkspace.unboundName' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AIWorkspace.add' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pin' })).toBeInTheDocument()
  })

  it('有名称时展示当前工作空间', () => {
    render(<AIWorkspaceHeader name="Yak 联调开发" />)
    expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument()
  })

  it('名单未到时 alignCurrentWorkspace(2)，首次加载后选中空间 2', async () => {
    let resolveQuery: (value: unknown) => void = () => {}
    mocks.queryAIWorkSpace.mockReturnValue(
      new Promise((resolve) => {
        resolveQuery = resolve
      }),
    )
    render(<AIWorkspaceHeader />)
    alignCurrentWorkspace(2)
    expect(getWorkspaceNames()).toEqual({})
    expect(getCurrentWorkspace()).toBeUndefined()

    resolveQuery({
      Total: 2,
      Data: [
        { Id: 1, Name: '红队演练 · redhaze', Directories: ['/a', '/b'] },
        { Id: 2, Name: 'Yak 联调开发', Directories: ['/a', '/b', '/c'] },
      ],
    })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument())
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/a', '/b', '/c'] })
    expect(getWorkspaceNames()['2']).toBe('Yak 联调开发')
  })

  it('偏好尚未返回时只打开菜单，不会改成默认空间', async () => {
    let resolvePreferred: (value: string) => void = () => {}
    mocks.getRemoteValue.mockReturnValue(
      new Promise((resolve) => {
        resolvePreferred = resolve
      }),
    )
    mocks.queryAIWorkSpace.mockResolvedValue({
      Pagination: { Page: 1, Limit: 100, OrderBy: 'created_at', Order: 'desc' },
      Total: 2,
      Data: [
        { Id: 1, Name: 'default', Directories: ['/a'] },
        { Id: 2, Name: 'Yak 联调开发', Directories: ['/b'] },
      ],
    })
    render(<AIWorkspaceHeader />)
    await waitFor(() => expect(getWorkspaceNames()['2']).toBe('Yak 联调开发'))
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    resolvePreferred('2')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument())
    expect(mocks.queryAIWorkSpace).toHaveBeenCalledTimes(2)
    expect(mocks.getRemoteValue).toHaveBeenCalledTimes(1)
    expect(getCurrentWorkspace()).toMatchObject({ id: '2' })
    expect(mocks.setRemoteValue).not.toHaveBeenCalledWith('ai-agent-selected-workspace', '1')
  })

  it('过期的首次名单不会把刚创建的空间切回默认空间', async () => {
    let resolveFirst: (value: unknown) => void = () => {}
    mocks.queryAIWorkSpace.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve
        }),
    )
    mocks.getRemoteValue.mockResolvedValue('')
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'AIWorkspace.name' }), {
      target: { value: '新空间' },
    })
    await selectFolders(['/c'])
    mocks.queryAIWorkSpace.mockResolvedValue({
      Total: 2,
      Data: [
        { Id: 1, Name: 'default', Directories: ['/a'] },
        { Id: 9, Name: '新空间', Directories: ['/c'] },
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '9' }))
    resolveFirst({
      Total: 1,
      Data: [{ Id: 1, Name: 'default', Directories: ['/a'] }],
    })
    await waitFor(() => expect(getWorkspaceNames()['9']).toBe('新空间'))
    expect(getCurrentWorkspace()).toMatchObject({ id: '9' })
    expect(mocks.setRemoteValue).toHaveBeenLastCalledWith('ai-agent-selected-workspace', '9')
  })

  it('聊天页较早的目录响应不会撤销侧栏刚创建的空间', async () => {
    let resolveChat: (value: unknown) => void = () => {}
    mocks.queryAIWorkSpace.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveChat = resolve
        }),
    )
    mocks.getRemoteValue.mockResolvedValue('')
    const chat = renderHook(() => useEnsureWorkspaceCatalog())
    mocks.queryAIWorkSpace.mockResolvedValue({
      Total: 1,
      Data: [{ Id: 1, Name: 'default', Directories: ['/a'] }],
    })
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'AIWorkspace.name' }), {
      target: { value: '新空间' },
    })
    await selectFolders(['/c'])
    mocks.queryAIWorkSpace.mockResolvedValue({
      Total: 2,
      Data: [
        { Id: 1, Name: 'default', Directories: ['/a'] },
        { Id: 9, Name: '新空间', Directories: ['/c'] },
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '9' }))
    expect(mocks.setRemoteValue).toHaveBeenLastCalledWith('ai-agent-selected-workspace', '9')
    await act(async () => {
      resolveChat({
        Total: 1,
        Data: [{ Id: 1, Name: 'default', Directories: ['/a'] }],
      })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(getWorkspaceNames()['9']).toBe('新空间')
    expect(getCurrentWorkspace()).toMatchObject({ id: '9' })
    expect(mocks.setRemoteValue).toHaveBeenLastCalledWith('ai-agent-selected-workspace', '9')
    chat.unmount()
  })

  it('侧栏较早的目录响应不会覆盖聊天页已经发布的目录', async () => {
    let resolveSidebar: (value: unknown) => void = () => {}
    mocks.queryAIWorkSpace.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSidebar = resolve
      }),
    )
    mocks.getRemoteValue.mockResolvedValue('9')
    render(<AIWorkspaceHeader />)
    mocks.queryAIWorkSpace.mockResolvedValue({
      Total: 1,
      Data: [{ Id: 9, Name: '新空间', Directories: ['/new'] }],
    })
    renderHook(() => useEnsureWorkspaceCatalog())
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '9', directories: ['/new'] }))
    await act(async () => {
      resolveSidebar({ Total: 0, Data: [] })
      await Promise.resolve()
    })
    expect(getWorkspaceNames()['9']).toBe('新空间')
    expect(getCurrentWorkspace()).toMatchObject({ id: '9', directories: ['/new'] })
  })

  it('偏好读取失败时不把未绑定入口写回，再次加载仍能恢复保存值', async () => {
    mocks.getRemoteValue.mockRejectedValueOnce(new Error('kv down'))
    mocks.queryAIWorkSpace.mockResolvedValue({
      Total: 2,
      Data: [
        { Id: 1, Name: 'default', Directories: ['/a'] },
        { Id: 9, Name: '新空间', Directories: ['/c'] },
      ],
    })
    render(<AIWorkspaceHeader />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'AIWorkspace.unboundName' })).toBeInTheDocument())
    expect(getCurrentWorkspace()).toMatchObject({ id: '0' })
    expect(mocks.setRemoteValue).not.toHaveBeenCalled()
    mocks.getRemoteValue.mockResolvedValue('9')
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '9' }))
    expect(mocks.setRemoteValue).not.toHaveBeenCalledWith('ai-agent-selected-workspace', '0')
  })

  it('读失败后打开其他空间会话，再打开菜单仍保持该空间', async () => {
    mocks.getRemoteValue.mockRejectedValue(new Error('kv down'))
    mocks.queryAIWorkSpace.mockResolvedValue({
      Total: 2,
      Data: [
        { Id: 1, Name: 'default', Directories: ['/a'] },
        { Id: 2, Name: 'Yak 联调开发', Directories: ['/b'] },
      ],
    })
    render(<AIWorkspaceHeader />)
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '0' }))
    alignCurrentWorkspace(2)
    expect(getCurrentWorkspace()).toMatchObject({ id: '2' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Yak 联调开发' }))
    await waitFor(() => expect(mocks.queryAIWorkSpace.mock.calls.length).toBeGreaterThanOrEqual(2))
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/b'] })
    expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument()
    expect(mocks.setRemoteValue).not.toHaveBeenCalledWith('ai-agent-selected-workspace', '1')
  })

  it('读取未返回时手动选择空间，再次打开菜单仍保留该选择', async () => {
    let resolvePreferred: (value: string) => void = () => {}
    mocks.getRemoteValue.mockReturnValue(
      new Promise((resolve) => {
        resolvePreferred = resolve
      }),
    )
    const onSelect = vi.fn()
    render(<AIWorkspaceHeader onSelect={onSelect} />)
    await waitFor(() => expect(getWorkspaceNames()['1']).toBe('红队演练 · redhaze'))
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    fireEvent.keyDown(await screen.findByRole('option', { name: /红队演练 · redhaze/ }), { key: 'Enter' })
    expect(getCurrentWorkspace()).toMatchObject({ id: '1' })
    fireEvent.click(screen.getByRole('button', { name: '红队演练 · redhaze' }))
    await waitFor(() => expect(mocks.queryAIWorkSpace.mock.calls.length).toBeGreaterThanOrEqual(2))
    resolvePreferred('2')
    await waitFor(() => expect(screen.getByRole('button', { name: '红队演练 · redhaze' })).toBeInTheDocument())
    expect(getCurrentWorkspace()).toMatchObject({ id: '1' })
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }))
  })

  it('名单已到仍在等偏好时，打开会话后不再切回保存的空间', async () => {
    let resolvePreferred: (value: string) => void = () => {}
    mocks.getRemoteValue.mockReturnValue(
      new Promise((resolve) => {
        resolvePreferred = resolve
      }),
    )
    render(<AIWorkspaceHeader />)
    await waitFor(() => expect(getWorkspaceNames()['2']).toBe('Yak 联调开发'))
    expect(getCurrentWorkspace()).toBeUndefined()
    alignCurrentWorkspace(2)
    expect(getCurrentWorkspace()).toMatchObject({ id: '2' })
    resolvePreferred('1')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument())
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/a', '/b', '/c'] })
    expect(screen.queryByRole('button', { name: '红队演练 · redhaze' })).not.toBeInTheDocument()
  })

  it('点击选择器打开工作空间下拉并可切换、新建', async () => {
    const onSelect = vi.fn()
    const onCreateWorkspace = vi.fn()
    render(<AIWorkspaceHeader onSelect={onSelect} onCreateWorkspace={onCreateWorkspace} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    expect(await screen.findByText('AIWorkspace.switchWorkspace')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /红队演练 · redhaze/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Yak 联调开发/ })).toBeInTheDocument()
    expect(await screen.findByText('AIWorkspace.sessionCount:0')).toBeInTheDocument()
    expect(screen.queryByText('AIWorkspace.folderCount:0')).not.toBeInTheDocument()
    expect(screen.getByText('AIWorkspace.folderCount:2')).toBeInTheDocument()
    expect(screen.getByText('AIWorkspace.folderCount:3')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('option', { name: /Yak 联调开发/ }), { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: '2', name: 'Yak 联调开发', folderCount: 3 }))
    expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Yak 联调开发' }))
    fireEvent.click(await screen.findByRole('button', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'AIWorkspace.name' }), {
      target: { value: '新空间' },
    })
    await selectFolders(['C:/work', 'D:/docs'])
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() =>
      expect(mocks.createAIWorkSpace).toHaveBeenCalledWith({
        Name: '新空间',
        Directories: ['C:/work', 'D:/docs'],
      }),
    )
    expect(onCreateWorkspace).toHaveBeenCalledWith('新空间')
  })

  it('未绑定工作区显示会话数而不是文件夹数', async () => {
    mocks.countUnboundSessions.mockResolvedValue(6)
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const unbound = await screen.findByRole('option', { name: /^AIWorkspace.unboundName/ })
    expect(await screen.findByText('AIWorkspace.sessionCount:6')).toBeInTheDocument()
    expect(within(unbound).queryByText(/AIWorkspace.folderCount/)).not.toBeInTheDocument()
  })

  it('旧引擎不展示未绑定会话数', async () => {
    mocks.countUnboundSessions.mockResolvedValue(undefined)
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const unbound = await screen.findByRole('option', { name: /^AIWorkspace.unboundName/ })
    expect(within(unbound).queryByText(/AIWorkspace.sessionCount/)).not.toBeInTheDocument()
    expect(within(unbound).queryByText(/AIWorkspace.folderCount/)).not.toBeInTheDocument()
  })

  it('外部更新当前空间目录后选择面板 folderCount 同步', async () => {
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    fireEvent.keyDown(await screen.findByRole('option', { name: /红队演练 · redhaze/ }), { key: 'Enter' })
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '1', directories: ['/a', '/b'] }))

    fireEvent.click(screen.getByRole('button', { name: '红队演练 · redhaze' }))
    expect(await screen.findByText('AIWorkspace.folderCount:2')).toBeInTheDocument()

    act(() => {
      setCurrentWorkspace({ id: '1', name: '红队演练 · redhaze', directories: ['/a', '/b', '/c', '/d'] })
    })
    await waitFor(() => expect(screen.getByText('AIWorkspace.folderCount:4')).toBeInTheDocument())
    expect(getWorkspaceNames()['1']).toBe('红队演练 · redhaze')
    expect(getCurrentWorkspace()).toMatchObject({ id: '1', directories: ['/a', '/b', '/c', '/d'] })
  })

  it('创建时多目录可设为主要，追加目录保留主目录，提交使用界面顺序', async () => {
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'AIWorkspace.name' }), {
      target: { value: '主目录测试' },
    })
    expect(screen.queryByText('AIWorkspace.primary')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIWorkspace.setPrimary' })).not.toBeInTheDocument()

    await selectFolders(['/repo/app'])
    expect(screen.queryByText('AIWorkspace.primary')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIWorkspace.setPrimary' })).not.toBeInTheDocument()

    await selectFolders(['/repo/docs', '/repo/assets'])
    const row = (path: string) => within(screen.getByText(path).closest('[role="listitem"]')!)
    expect(row('/repo/app').getByText('AIWorkspace.primary')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'AIWorkspace.setPrimary' })).toHaveLength(2)
    fireEvent.click(row('/repo/docs').getByRole('button', { name: 'AIWorkspace.setPrimary' }))
    expect(screen.getAllByText(/^\/repo\//).map((item) => item.textContent)).toEqual([
      '/repo/docs',
      '/repo/app',
      '/repo/assets',
    ])
    expect(row('/repo/docs').getByText('AIWorkspace.primary')).toBeInTheDocument()
    expect(row('/repo/app').getByRole('button', { name: 'AIWorkspace.setPrimary' })).toBeInTheDocument()

    fireEvent.click(row('/repo/app').getByRole('button', { name: 'YakitButton.delete' }))
    await selectFolders(['/repo/docs', '/repo/new'])
    expect(await screen.findByText('/repo/new')).toBeInTheDocument()
    expect(screen.getAllByText('AIWorkspace.primary')).toHaveLength(1)
    expect(row('/repo/docs').getByText('AIWorkspace.primary')).toBeInTheDocument()
    expect(mocks.createAIWorkSpace).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() =>
      expect(mocks.createAIWorkSpace).toHaveBeenCalledWith({
        Name: '主目录测试',
        Directories: ['/repo/docs', '/repo/assets', '/repo/new'],
      }),
    )
  })

  it('创建时移除主目录自动递补，剩一个或清空目录时隐藏主要标记和按钮', async () => {
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'AIWorkspace.name' }), {
      target: { value: '移除目录测试' },
    })
    await selectFolders(['/repo/app', '/repo/docs', '/repo/assets'])
    const row = (path: string) => within(screen.getByText(path).closest('[role="listitem"]')!)
    fireEvent.click(row('/repo/app').getByRole('button', { name: 'YakitButton.delete' }))
    expect(row('/repo/docs').getByText('AIWorkspace.primary')).toBeInTheDocument()
    expect(row('/repo/assets').getByRole('button', { name: 'AIWorkspace.setPrimary' })).toBeInTheDocument()

    fireEvent.click(row('/repo/docs').getByRole('button', { name: 'YakitButton.delete' }))
    expect(screen.getByText('/repo/assets')).toBeInTheDocument()
    expect(screen.queryByText('AIWorkspace.primary')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIWorkspace.setPrimary' })).not.toBeInTheDocument()

    fireEvent.click(row('/repo/assets').getByRole('button', { name: 'YakitButton.delete' }))
    expect(screen.queryByText(/^\/repo\//)).not.toBeInTheDocument()
    expect(screen.queryByText('AIWorkspace.primary')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIWorkspace.setPrimary' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() => expect(mocks.createAIWorkSpace).toHaveBeenCalledWith({ Name: '移除目录测试', Directories: [] }))
  })

  it('编程模式只显示统一工作区选择器、添加和固定，新建会话保留编程模式', async () => {
    mocks.setting = { AgentMode: 'coding' }
    render(<AIWorkspaceHeader />)
    expect(screen.getAllByRole('button')).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'pin' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    fireEvent.click(await screen.findByRole('option', { name: /Yak 联调开发/ }))
    expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'HistoryChat.newChat' }))
    expect(mocks.onNewChat).toHaveBeenCalledWith(true, 'page-1', mocks.setting)
  })

  it('编程模式通过工作区选择器编辑项目，保存失败后可原样重试', async () => {
    mocks.setting = { AgentMode: 'coding' }
    mocks.updateAIWorkSpace.mockRejectedValueOnce(new Error('Engine unavailable'))
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /Yak 联调开发/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.editWorkspace' }))
    const input = await screen.findByRole('textbox', { name: 'AIWorkspace.name' })
    fireEvent.change(input, { target: { value: 'Yak 项目' } })
    const save = screen.getByRole('button', { name: 'YakitButton.save' })
    fireEvent.click(save)
    expect(await screen.findByText('Error: Engine unavailable')).toBeInTheDocument()
    expect(input).toHaveValue('Yak 项目')
    fireEvent.click(save)
    await waitFor(() => expect(mocks.updateAIWorkSpace).toHaveBeenCalledTimes(2))
    expect(mocks.updateAIWorkSpace).toHaveBeenLastCalledWith({
      Id: 2,
      Name: 'Yak 项目',
      Directories: ['/a', '/b', '/c'],
    })
  })

  it('工作区在 Provider 外时新建会话打开新 Tab', async () => {
    mocks.openChatInNewTab = undefined
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'HistoryChat.newChat' }))
    expect(mocks.onNewChat).toHaveBeenCalledWith(true, 'page-1')
  })

  it('加号菜单可新建空间、会话和文件夹', async () => {
    const onCreateWorkspace = vi.fn()
    render(<AIWorkspaceHeader onCreateWorkspace={onCreateWorkspace} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    expect(await screen.findByRole('menuitem', { name: 'AIWorkspace.addWorkspace' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'HistoryChat.newChat' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'AIWorkspace.addFolder' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'AIWorkspace.addFile' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('menuitem', { name: 'HistoryChat.newChat' }))
    expect(mocks.onNewChat).toHaveBeenCalledWith(false, 'page-1')

    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    fireEvent.click(await screen.findByRole('option', { name: /红队演练 · redhaze/ }))

    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    mocks.openFileSystemDialog.mockResolvedValueOnce({ canceled: false, filePaths: ['/new-folder'] })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AIWorkspace.addFolder' }))
    await waitFor(() =>
      expect(mocks.updateAIWorkSpace).toHaveBeenCalledWith({
        Id: 1,
        Name: '红队演练 · redhaze',
        Directories: ['/a', '/b', '/new-folder'],
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'AIWorkspace.name' }), {
      target: { value: '某项目代码审计' },
    })
    expect(screen.getByRole('group', { name: 'AIWorkspace.sourceFolders' })).toBeInTheDocument()
    expect(screen.getByText('AIWorkspace.localFolderTip')).toBeInTheDocument()
    await selectFolders(['C:/audit'])
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() =>
      expect(mocks.createAIWorkSpace).toHaveBeenCalledWith({
        Name: '某项目代码审计',
        Directories: ['C:/audit'],
      }),
    )
    expect(onCreateWorkspace).toHaveBeenCalledWith('某项目代码审计')
  })

  it('编辑工作空间回填名称和目录，支持修改主目录、增删目录并保存', async () => {
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.editWorkspace' }))

    const nameInput = await screen.findByRole('textbox', { name: 'AIWorkspace.name' })
    expect(nameInput).toHaveValue('红队演练 · redhaze')
    expect(screen.getByText('AIWorkspace.editWorkspace')).toBeInTheDocument()
    expect(screen.getByText('/a')).toBeInTheDocument()
    expect(screen.getByText('/b')).toBeInTheDocument()
    const row = (path: string) => within(screen.getByText(path).closest('[role="listitem"]')!)
    fireEvent.click(row('/b').getByRole('button', { name: 'AIWorkspace.setPrimary' }))
    fireEvent.click(row('/a').getByRole('button', { name: 'YakitButton.delete' }))
    await selectFolders(['/c'])
    fireEvent.change(nameInput, { target: { value: '红队演练' } })
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    await waitFor(() =>
      expect(mocks.updateAIWorkSpace).toHaveBeenCalledWith({
        Id: 1,
        Name: '红队演练',
        Directories: ['/b', '/c'],
      }),
    )
  })

  it('创建和编辑时名称与已有工作空间重复会提示且不提交', async () => {
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    fireEvent.click(await screen.findByRole('button', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'AIWorkspace.name' }), {
      target: { value: ' Yak 联调开发 ' },
    })
    await selectFolders(['C:/dup'])
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    expect(await screen.findByText('AIWorkspace.nameDuplicated')).toBeInTheDocument()
    expect(mocks.createAIWorkSpace).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.editWorkspace' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'AIWorkspace.name' }), {
      target: { value: 'Yak 联调开发' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    expect(await screen.findByText('AIWorkspace.nameDuplicated')).toBeInTheDocument()
    expect(mocks.updateAIWorkSpace).not.toHaveBeenCalled()
  })

  it.each(['default', 'Default', ' DEFAULT '])('允许创建普通工作空间 %s', async (name) => {
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    fireEvent.click(await screen.findByRole('button', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'AIWorkspace.name' }), {
      target: { value: name },
    })
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() => expect(mocks.createAIWorkSpace).toHaveBeenCalledWith({ Name: name.trim(), Directories: [] }))
  })

  it.each(['default', 'Default', ' DEFAULT '])('允许将工作空间重命名为 %s', async (name) => {
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.editWorkspace' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'AIWorkspace.name' }), {
      target: { value: name },
    })
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    await waitFor(() =>
      expect(mocks.updateAIWorkSpace).toHaveBeenCalledWith(expect.objectContaining({ Name: name.trim() })),
    )
  })

  it('新建和编辑名称最长 100 个字符', async () => {
    const overLimit = 'a'.repeat(101)
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    fireEvent.click(await screen.findByRole('button', { name: 'AIWorkspace.addWorkspace' }))
    const createInput = await screen.findByRole('textbox', { name: 'AIWorkspace.name' })
    expect(createInput).toHaveAttribute('maxlength', '100')
    fireEvent.change(createInput, { target: { value: overLimit } })
    await selectFolders(['C:/limit'])
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    expect(await screen.findByText('AIWorkspace.nameMaxLength')).toBeInTheDocument()
    expect(mocks.createAIWorkSpace).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.editWorkspace' }))
    const editInput = await screen.findByRole('textbox', { name: 'AIWorkspace.name' })
    expect(editInput).toHaveAttribute('maxlength', '100')
    fireEvent.change(editInput, { target: { value: overLimit } })
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    expect(await screen.findByText('AIWorkspace.nameMaxLength')).toBeInTheDocument()
    expect(mocks.updateAIWorkSpace).not.toHaveBeenCalled()
  })

  it('删除确认文案中名称超过 20 个字符时截断为省略号', async () => {
    const longName = 'a'.repeat(21)
    mocks.queryAIWorkSpace.mockResolvedValue({
      Pagination: { Page: 1, Limit: 100, OrderBy: 'created_at', Order: 'desc' },
      Total: 1,
      Data: [{ Id: 1, Name: longName, Directories: ['/a'] }],
    })
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: new RegExp(longName.slice(0, 8)) })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))
    const confirm = mocks.confirm.mock.calls[0][0] as {
      content: (modalT: (key: string, params?: { name: string }) => string) => string
    }
    expect(confirm.content((_key, params) => params?.name ?? '')).toBe(`${'a'.repeat(20)}...`)
  })

  it('删除工作空间前先确认，确认后按 Id 调用删除接口', async () => {
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))

    const confirm = mocks.confirm.mock.calls[0][0] as { onOk: () => void }
    expect(confirm).toBeTruthy()
    const emit = vi.spyOn(emiter, 'emit')
    confirm.onOk()
    await waitFor(() => expect(mocks.deleteAIWorkSpace).toHaveBeenCalledWith({ Id: [1] }))
    expect(emit).toHaveBeenCalledWith('sessionData', JSON.stringify({ type: 'refresh' }))
    expect(mocks.deleteSessions).not.toHaveBeenCalled()
    expect(mocks.closeDeletedSessionTabs).toHaveBeenCalledWith({ Filter: { WorkSpaceId: [1] } })
  })

  it('删除前先取回关联会话，成功后按这些 ID 清理图片', async () => {
    const order: string[] = []
    mocks.listWorkspaceSessionIds.mockImplementation(async () => {
      order.push('query')
      return ['remote-session']
    })
    mocks.deleteAIWorkSpace.mockImplementation(async () => {
      order.push('delete')
      return { EffectRows: 1, CreateID: 0 }
    })
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))
    const confirm = mocks.confirm.mock.calls[0][0] as { onOk: () => void }
    confirm.onOk()
    await waitFor(() => expect(mocks.clearImage).toHaveBeenCalled())
    expect(order).toEqual(['query', 'delete'])
    expect(mocks.clearImage).toHaveBeenCalledWith(
      {
        chatDataStoreKey: 'aiChatDataStore',
        sessionID: ['remote-session'],
      },
      expect.objectContaining({ onError: expect.any(Function) }),
    )
    expect(mocks.clearImage.mock.calls[0][0].sessionID).not.toContain('session-a')
    expect(mocks.deleteSessions).toHaveBeenCalledWith({
      sessionIds: ['remote-session'],
      source: [],
    })
    const onError = mocks.clearImage.mock.calls[0][1].onError as (error?: string) => void
    onError('disk full')
    expect(mocks.notify).toHaveBeenCalledWith('error', 'AIWorkspace.imageClearFailed')
  })

  it('没有关联会话时不清理图片目录', async () => {
    mocks.workspaceSessionIds = {}
    mocks.listWorkspaceSessionIds.mockResolvedValue([])
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))
    const confirm = mocks.confirm.mock.calls[0][0] as { onOk: () => void }
    confirm.onOk()
    await waitFor(() => expect(mocks.deleteAIWorkSpace).toHaveBeenCalledWith({ Id: [1] }))
    expect(mocks.clearImage).not.toHaveBeenCalled()
    expect(mocks.deleteSessions).not.toHaveBeenCalled()
  })

  it('关联会话查询失败时不删除工作空间', async () => {
    mocks.listWorkspaceSessionIds.mockRejectedValueOnce(new Error('offline'))
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))
    const confirm = mocks.confirm.mock.calls[0][0] as { onOk: () => void }
    confirm.onOk()
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'AIWorkspace.deleteSessionListFailed'))
    expect(mocks.deleteAIWorkSpace).not.toHaveBeenCalled()
    expect(mocks.clearImage).not.toHaveBeenCalled()
  })

  it('无绑定会话时删除工作空间不清理会话引擎', async () => {
    mocks.workspaceSessionIds = {}
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))
    const confirm = mocks.confirm.mock.calls[0][0] as { onOk: () => void }
    confirm.onOk()
    await waitFor(() => expect(mocks.deleteAIWorkSpace).toHaveBeenCalledWith({ Id: [1] }))
    expect(mocks.deleteSessions).not.toHaveBeenCalled()
    expect(mocks.closeDeletedSessionTabs).toHaveBeenCalledWith({ Filter: { WorkSpaceId: [1] } })
  })

  it('清理绑定会话失败时提示错误', async () => {
    mocks.listWorkspaceSessionIds.mockResolvedValue(['session-a'])
    mocks.deleteSessions.mockRejectedValueOnce(new Error('idb failed'))
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))
    const confirm = mocks.confirm.mock.calls[0][0] as { onOk: () => void }
    confirm.onOk()
    await waitFor(() => expect(mocks.deleteSessions).toHaveBeenCalled())
    expect(mocks.notify).toHaveBeenCalledWith('error', 'AIWorkspace.updateFailed')
  })

  it('工作空间有正在运行的会话时不删除', async () => {
    mocks.activeCounts = { '1': 1 }
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(mocks.deleteAIWorkSpace).not.toHaveBeenCalled()
    expect(mocks.notify).toHaveBeenCalledWith('warning', 'AIWorkspace.deleteBlockedByRunning')
  })

  it('确认时引擎仍有运行中的会话则不删除', async () => {
    mocks.workspaceHasRunningSession.mockResolvedValueOnce(true)
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))
    const confirm = mocks.confirm.mock.calls[0][0] as { onOk: () => void }
    confirm.onOk()
    await waitFor(() => expect(mocks.workspaceHasRunningSession).toHaveBeenCalledWith(1))
    expect(mocks.deleteAIWorkSpace).not.toHaveBeenCalled()
    expect(mocks.notify).toHaveBeenCalledWith('warning', 'AIWorkspace.deleteBlockedByRunning')
  })

  it('确认时无法查询运行状态则不删除', async () => {
    mocks.workspaceHasRunningSession.mockRejectedValueOnce(new Error('offline'))
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))
    const confirm = mocks.confirm.mock.calls[0][0] as { onOk: () => void }
    confirm.onOk()
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'AIWorkspace.deleteCheckFailed'))
    expect(mocks.deleteAIWorkSpace).not.toHaveBeenCalled()
  })

  it('查询失败时保留上一次工作空间列表', async () => {
    render(<AIWorkspaceHeader />)
    await waitFor(() => expect(getWorkspaceNames()['1']).toBe('红队演练 · redhaze'))
    mocks.queryAIWorkSpace.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    expect(await screen.findByRole('option', { name: /红队演练 · redhaze/ })).toBeInTheDocument()
    await waitFor(() => expect(mocks.queryAIWorkSpace).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('option', { name: /Yak 联调开发/ })).toBeInTheDocument()
    expect(getWorkspaceNames()['2']).toBe('Yak 联调开发')
  })

  it('按 Total 翻页，已选空间只在后续页时仍保持选中', async () => {
    mocks.getRemoteValue.mockResolvedValue('3')
    const newer = Array.from({ length: 100 }, (_, index) => ({
      Id: index + 10,
      Name: `space-${index + 10}`,
      Directories: ['/a'],
    }))
    mocks.queryAIWorkSpace.mockImplementation(async (request: { Pagination: { Page: number } }) => {
      if (request.Pagination.Page === 1) {
        return { Pagination: request.Pagination, Total: '101', Data: newer }
      }
      return {
        Pagination: request.Pagination,
        Total: '101',
        Data: [{ Id: 3, Name: 'default', Directories: ['/memfit'] }],
      }
    })
    render(<AIWorkspaceHeader />)
    expect(await screen.findByRole('button', { name: 'default' })).toBeInTheDocument()
    expect(getCurrentWorkspace()?.id).toBe('3')
    expect(mocks.queryAIWorkSpace).toHaveBeenCalledTimes(2)
    expect(mocks.queryAIWorkSpace.mock.calls[1][0]).toMatchObject({
      Pagination: { Page: 2, Limit: 100, OrderBy: 'created_at', Order: 'desc' },
    })
    expect(getWorkspaceNames()['3']).toBe('default')
  })

  it('后续页查询失败时不改已选工作空间', async () => {
    mocks.getRemoteValue.mockResolvedValue('3')
    mocks.queryAIWorkSpace.mockResolvedValue({
      Pagination: { Page: 1, Limit: 100, OrderBy: 'created_at', Order: 'desc' },
      Total: 1,
      Data: [{ Id: 3, Name: 'default', Directories: ['/memfit'] }],
    })
    render(<AIWorkspaceHeader />)
    expect(await screen.findByRole('button', { name: 'default' })).toBeInTheDocument()
    const newer = Array.from({ length: 100 }, (_, index) => ({
      Id: index + 10,
      Name: `space-${index + 10}`,
      Directories: ['/a'],
    }))
    mocks.queryAIWorkSpace.mockImplementation(async (request: { Pagination: { Page: number } }) => {
      if (request.Pagination.Page === 1) {
        return { Pagination: request.Pagination, Total: 101, Data: newer }
      }
      throw new Error('offline')
    })
    fireEvent.click(screen.getByRole('button', { name: 'default' }))
    await waitFor(() => expect(mocks.queryAIWorkSpace).toHaveBeenCalledTimes(3))
    expect(getCurrentWorkspace()?.id).toBe('3')
    expect(getWorkspaceNames()['3']).toBe('default')
    expect(screen.getByRole('option', { name: /^default/ })).toBeInTheDocument()
  })

  it.each(['AIWorkspace.editWorkspace', 'AIWorkspace.deleteWorkspace'])(
    '工作区操作 %s 悬浮时显示提示',
    async (label) => {
      render(<AIWorkspaceHeader />)
      await waitFor(() => expect(getCurrentWorkspace()?.id).toBe('0'))
      fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
      const option = await screen.findByRole('option', { name: /红队演练/ })
      const button = within(option).getByRole('button', { name: label })
      expect(button).not.toHaveAttribute('title')
      fireEvent.mouseEnter(button)
      await waitFor(() => {
        expect(screen.getAllByRole('tooltip').some((tooltip) => tooltip.textContent === label)).toBe(true)
      })
    },
  )

  it('初次进入未绑定入口，遗留的 default 工作区保留重命名和删除入口', async () => {
    mocks.queryAIWorkSpace.mockResolvedValue({ Total: 1, Data: [{ Id: 3, Name: 'default', Directories: [] }] })
    render(<AIWorkspaceHeader />)
    await waitFor(() => expect(getCurrentWorkspace()?.id).toBe('0'))
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.unboundName' }))
    const option = await screen.findByRole('option', { name: /^default/ })
    expect(within(option).getByRole('button', { name: 'AIWorkspace.editWorkspace' })).toBeInTheDocument()
    expect(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' })).toBeInTheDocument()
    const unbound = screen.getByRole('option', { name: /^AIWorkspace.unboundName/ })
    expect(within(unbound).queryByRole('button', { name: 'AIWorkspace.deleteWorkspace' })).not.toBeInTheDocument()
  })

  it('再次进入时选中已保存的工作空间，删除后选中下一个', async () => {
    mocks.getRemoteValue.mockResolvedValue('1')
    render(<AIWorkspaceHeader />)
    expect(await screen.findByRole('button', { name: '红队演练 · redhaze' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '红队演练 · redhaze' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))
    const confirm = mocks.confirm.mock.calls.at(-1)?.[0] as { onOk: () => void }
    confirm.onOk()
    await waitFor(() => expect(mocks.setRemoteValue).toHaveBeenCalledWith('ai-agent-selected-workspace', '2'))
    expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument()
  })
})
