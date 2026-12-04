import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import AIWorkspaceHeader from '../AIWorkspaceHeader'
import { setCurrentWorkspace } from '../../workspaceSelection'

const mocks = vi.hoisted(() => ({
  onNewChat: vi.fn(),
  onOpenFileFolder: vi.fn(),
  queryAIWorkSpace: vi.fn(),
  createAIWorkSpace: vi.fn(),
  updateAIWorkSpace: vi.fn(),
  deleteAIWorkSpace: vi.fn(),
  confirm: vi.fn(),
  openFileSystemDialog: vi.fn(),
  getRemoteValue: vi.fn(async (_key: string) => ''),
  setRemoteValue: vi.fn(async (_key: string, _value: string) => undefined),
  notify: vi.fn(),
  activeCounts: {} as Record<string, number>,
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../../aiChatWelcome/AIChatWelcomeSideSetting', () => ({
  SideSettingButton: () => <button type="button">pin</button>,
}))
vi.mock('../../../historyChat/HistoryChat', () => ({
  onNewChat: (...args: unknown[]) => mocks.onNewChat(...args),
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
}))
vi.mock('../../../useContext/useStore', () => ({
  default: () => ({ openChatInNewTab: false, pageId: 'page-1' }),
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
  mocks.activeCounts = {}
  setCurrentWorkspace(undefined)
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
  it('无名称时展示占位文案、添加和固定', () => {
    render(<AIWorkspaceHeader />)
    expect(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AIWorkspace.add' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pin' })).toBeInTheDocument()
  })

  it('有名称时展示当前工作空间', () => {
    render(<AIWorkspaceHeader name="Yak 联调开发" />)
    expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument()
  })

  it('点击选择器打开工作空间下拉并可切换、新建', async () => {
    const onSelect = vi.fn()
    const onCreateWorkspace = vi.fn()
    render(<AIWorkspaceHeader onSelect={onSelect} onCreateWorkspace={onCreateWorkspace} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' }))
    expect(await screen.findByText('AIWorkspace.switchWorkspace')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /红队演练 · redhaze/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Yak 联调开发/ })).toBeInTheDocument()
    expect(screen.getAllByText('AIWorkspace.folderCount')).toHaveLength(2)
    fireEvent.click(screen.getByRole('option', { name: /Yak 联调开发/ }))
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: '2', name: 'Yak 联调开发', folderCount: 3 }))
    expect(screen.getByRole('button', { name: 'Yak 联调开发' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Yak 联调开发' }))
    fireEvent.click(await screen.findByRole('button', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByPlaceholderText('AIWorkspace.namePlaceholder'), {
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

  it('加号菜单可新建空间、会话、文件夹和文件', async () => {
    const onCreateWorkspace = vi.fn()
    render(<AIWorkspaceHeader onCreateWorkspace={onCreateWorkspace} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    expect(await screen.findByRole('menuitem', { name: 'AIWorkspace.addWorkspace' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'HistoryChat.newChat' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'AIWorkspace.addFolder' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'AIWorkspace.addFile' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('menuitem', { name: 'HistoryChat.newChat' }))
    expect(mocks.onNewChat).toHaveBeenCalledWith(false, 'page-1')

    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' }))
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
    mocks.openFileSystemDialog.mockResolvedValueOnce({ canceled: false, filePaths: ['/new-file'] })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AIWorkspace.addFile' }))
    await waitFor(() =>
      expect(mocks.updateAIWorkSpace).toHaveBeenCalledWith({
        Id: 1,
        Name: '红队演练 · redhaze',
        Directories: ['/a', '/b', '/new-folder', '/new-file'],
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.add' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByPlaceholderText('AIWorkspace.namePlaceholder'), {
      target: { value: '某项目代码审计' },
    })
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

  it('编辑工作空间会带上原有名称和文件夹并调用更新接口', async () => {
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.editWorkspace' }))

    const nameInput = await screen.findByPlaceholderText('AIWorkspace.namePlaceholder')
    expect(nameInput).toHaveValue('红队演练 · redhaze')
    expect(screen.queryByText('AIWorkspace.directory')).not.toBeInTheDocument()
    expect(screen.queryByText('/a')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIWorkspace.selectFolder' })).not.toBeInTheDocument()

    fireEvent.change(nameInput, { target: { value: '红队演练' } })
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    await waitFor(() =>
      expect(mocks.updateAIWorkSpace).toHaveBeenCalledWith({
        Id: 1,
        Name: '红队演练',
        Directories: ['/a', '/b'],
      }),
    )
  })

  it('创建和编辑时名称与已有工作空间重复会提示且不提交', async () => {
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' }))
    fireEvent.click(await screen.findByRole('button', { name: 'AIWorkspace.addWorkspace' }))
    fireEvent.change(await screen.findByPlaceholderText('AIWorkspace.namePlaceholder'), {
      target: { value: ' Yak 联调开发 ' },
    })
    await selectFolders(['C:/dup'])
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    expect(await screen.findByText('AIWorkspace.nameDuplicated')).toBeInTheDocument()
    expect(mocks.createAIWorkSpace).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.editWorkspace' }))
    fireEvent.change(await screen.findByPlaceholderText('AIWorkspace.namePlaceholder'), {
      target: { value: 'Yak 联调开发' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    expect(await screen.findByText('AIWorkspace.nameDuplicated')).toBeInTheDocument()
    expect(mocks.updateAIWorkSpace).not.toHaveBeenCalled()
  })

  it('删除工作空间前先确认，确认后按 Id 调用删除接口', async () => {
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))

    const confirm = mocks.confirm.mock.calls[0][0] as { onOk: () => void }
    expect(confirm).toBeTruthy()
    confirm.onOk()
    await waitFor(() => expect(mocks.deleteAIWorkSpace).toHaveBeenCalledWith({ Id: [1] }))
  })

  it('工作空间有正在运行的会话时不删除', async () => {
    mocks.activeCounts = { '1': 1 }
    render(<AIWorkspaceHeader />)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' }))
    const option = await screen.findByRole('option', { name: /红队演练/ })
    fireEvent.click(within(option).getByRole('button', { name: 'AIWorkspace.deleteWorkspace' }))
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(mocks.deleteAIWorkSpace).not.toHaveBeenCalled()
    expect(mocks.notify).toHaveBeenCalledWith('warning', 'AIWorkspace.deleteBlockedByRunning')
  })

  it('没有已保存的工作空间时选中并记住 default', async () => {
    mocks.queryAIWorkSpace.mockResolvedValue({
      Pagination: { Page: 1, Limit: 100, OrderBy: 'created_at', Order: 'desc' },
      Total: 2,
      Data: [
        { Id: 1, Name: '红队演练 · redhaze', Directories: ['/a'] },
        { Id: 3, Name: 'default', Directories: ['/memfit'] },
      ],
    })
    render(<AIWorkspaceHeader />)
    expect(await screen.findByRole('button', { name: 'AIWorkspace.defaultName' })).toBeInTheDocument()
    await waitFor(() => expect(mocks.setRemoteValue).toHaveBeenCalledWith('ai-agent-selected-workspace', '3'))
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.defaultName' }))
    const option = await screen.findByRole('option', { name: /^AIWorkspace.defaultName/ })
    expect(within(option).queryByRole('button', { name: 'AIWorkspace.editWorkspace' })).not.toBeInTheDocument()
    expect(within(option).queryByRole('button', { name: 'AIWorkspace.deleteWorkspace' })).not.toBeInTheDocument()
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
