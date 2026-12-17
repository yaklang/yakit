import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Ahooks from 'ahooks'
import type * as Store from '@/store'
import type * as EnvFile from '@/utils/envfile'
import type * as Notification from '@/utils/notification'
import type { ProjectDescription } from '../projectUtils'
import { failed } from '@/utils/notification'
import emiter from '@/utils/eventBus/eventBus'
// 先于被测模块注册 window.require('electron') stub（ProjectManage 模块顶层解构 ipcRenderer）
import { ipcRendererMock, resetIpcMocks } from '../../ai-re-act/hooks/__test__/setupElectron'

const mocks = vi.hoisted(() => ({
  openFileDialog: vi.fn(),
  startUpload: vi.fn(),
  delTemporaryProject: vi.fn(),
  exportingTemporaryProject: false,
  irify: false,
  community: true,
  enpriTrace: false,
  eeSystemConfig: [] as { configName: string; content?: string }[],
}))

// jsdom 中容器高度为 0，真实 useVirtualList 不渲染任何行；这里直接全量返回
vi.mock('ahooks', async (importOriginal) => {
  const actual = await importOriginal<typeof Ahooks>()
  return {
    ...actual,
    useVirtualList: <T,>(list: T[]) => [list.map((data, index) => ({ data, index })), vi.fn()],
  }
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))

vi.mock('@/utils/notification', async (importOriginal) => {
  const actual = await importOriginal<typeof Notification>()
  return { ...actual, failed: vi.fn(), info: vi.fn(), yakitFailed: vi.fn(), warn: vi.fn(), success: vi.fn() }
})

vi.mock('@/utils/envfile', async (importOriginal) => {
  const actual = await importOriginal<typeof EnvFile>()
  return {
    ...actual,
    isCommunityEdition: () => mocks.community,
    isEnpriTrace: () => mocks.enpriTrace,
    isIRify: () => mocks.irify,
  }
})

vi.mock('@/store', async (importOriginal) => {
  const actual = await importOriginal<typeof Store>()
  return {
    ...actual,
    useEeSystemConfig: () => ({ eeSystemConfig: mocks.eeSystemConfig }),
    useStore: () => ({ userInfo: { isLogin: false } }),
  }
})

vi.mock('@/store/temporaryProject', () => ({
  useTemporaryProjectStore: () => ({
    isExportTemporaryProjectFlag: mocks.exportingTemporaryProject,
    setIsExportTemporaryProjectFlag: vi.fn(),
    setTemporaryProjectId: vi.fn(),
    delTemporaryProject: mocks.delTemporaryProject,
  }),
}))

vi.mock('@/components/layout/utils', () => ({
  useUploadInfoByEnpriTrace: () => [{ startUpload: mocks.startUpload }],
}))

vi.mock('@/utils/fileSystemDialog', () => ({
  handleOpenFileSystemDialog: mocks.openFileDialog,
}))

const { default: ProjectManage, NewProjectAndFolder } = await import('../ProjectManage')

const makeProject = (overrides: Partial<ProjectDescription>): ProjectDescription => ({
  Id: 0,
  ProjectName: '',
  Description: '',
  DatabasePath: '',
  CreatedAt: 0,
  UpdateAt: 0,
  FolderId: 0,
  FolderName: '',
  ChildFolderId: 0,
  ChildFolderName: '',
  Type: '',
  FileSize: '',
  ExternalModule: '',
  ExternalProjectCode: '',
  OnlineSubTaskID: '',
  ...overrides,
})

/** 一级文件夹 A(Id=5)，二级文件夹 X(Id=12，挂在 A 下) */
const folderA = makeProject({ Id: 5, ProjectName: 'A', Type: 'file', FolderId: 0 })
const folderX = makeProject({ Id: 12, ProjectName: 'X', Type: 'file', FolderId: 5 })

interface GetProjectsRequest {
  Type?: string
  FolderId?: number
  ChildFolderId?: number
  Pagination?: { Page: number }
}

/** 列表数据：key 为 `${FolderId}/${ChildFolderId}`，根目录为 '/' */
let lists: Record<string, ProjectDescription[]> = {}

const listResponse = (Projects: ProjectDescription[]) => ({
  Pagination: { Page: 1, Limit: 20 },
  Projects,
  Total: Projects.length,
  TotalPage: 1,
  ProjectToTal: Projects.length,
})

const mockInvoke = () => {
  ipcRendererMock.invoke.mockImplementation(async (channel: string, req?: GetProjectsRequest) => {
    switch (channel) {
      case 'GetProjects':
        // 弹窗级联选项：Type=file
        if (req?.Type === 'file') return listResponse(req.FolderId ? [] : [folderA])
        return listResponse(lists[`${req?.FolderId ?? ''}/${req?.ChildFolderId ?? ''}`] ?? [])
      case 'NewProject':
        return { Id: '99', ProjectName: 'P1' }
      default:
        return undefined
    }
  })
}

/** 主列表的 GetProjects 请求（排除弹窗级联的 Type=file 请求） */
const listRequests = () =>
  ipcRendererMock.invoke.mock.calls
    .filter(([channel, req]) => channel === 'GetProjects' && (req as GetProjectsRequest).Type !== 'file')
    .map(([, req]) => req as GetProjectsRequest)

const renderPage = () => render(<ProjectManage engineMode="local" onEngineModeChange={vi.fn()} onFinish={vi.fn()} />)

/** 等待出现一次新的主列表请求并返回它 */
const waitNextListRequest = async (countBefore: number) => {
  await waitFor(() => expect(listRequests().length).toBeGreaterThan(countBefore), { timeout: 2000 })
  return listRequests()[listRequests().length - 1]
}

/** 列表外层 YakitSpin 加载中会带 pointer-events: none，列表内的点击直接派发 */
const enterFolder = async (name: string) => {
  const row = await waitFor(() => {
    const el = document.querySelector<HTMLElement>(`[data-testid="project-open"][data-project-name="${name}"]`)
    expect(el).not.toBeNull()
    return el as HTMLElement
  })
  const countBefore = listRequests().length
  fireEvent.click(row)
  // openFile 延迟 300ms 才刷新列表，等这次请求发出再继续
  await waitNextListRequest(countBefore)
}

/** 顶部入口是 div，不是按钮；空状态入口是 YakitButton */
const clickTopEntry = async (user: ReturnType<typeof userEvent.setup>, key: string) => {
  const entry = screen.getAllByText(key).find((node) => !node.closest('button'))
  expect(entry).toBeDefined()
  await user.click(entry as HTMLElement)
}

const getBreadcrumb = () => screen.getByText('ProjectManage.localFiles').parentElement as HTMLElement

const getCascaderText = (dialog: HTMLElement) => dialog.querySelector('.ant-select-selection-item')?.textContent ?? ''

describe('ProjectManage 新建/导入后的目录跳转与当前文件夹回显', () => {
  beforeEach(() => {
    resetIpcMocks()
    mocks.irify = false
    mocks.community = true
    mocks.enpriTrace = false
    mocks.eeSystemConfig = []
    mocks.startUpload.mockReset()
    mocks.exportingTemporaryProject = false
    mocks.delTemporaryProject.mockReset().mockResolvedValue(true)
    lists = { '/': [folderA], '5/': [], '5/12': [] }
    mockInvoke()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    )
    vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: () => {}, removeListener: () => {} }))
  })

  it.each([false, true])('IRify 等临时项目删除完成再查询列表（导出中：%s）', async (exporting) => {
    mocks.irify = true
    mocks.community = false
    mocks.exportingTemporaryProject = exporting
    let finishDelete!: (deleted: boolean) => void
    const deletion = new Promise<boolean>((resolve) => {
      finishDelete = resolve
    })
    mocks.delTemporaryProject.mockReturnValueOnce(deletion)

    render(
      <ProjectManage
        engineMode="local"
        onEngineModeChange={vi.fn()}
        onFinish={vi.fn()}
        projectListRefreshTrigger={1}
      />,
    )
    if (exporting) {
      expect(mocks.delTemporaryProject).not.toHaveBeenCalled()
      expect(listRequests()).toHaveLength(0)
      mocks.exportingTemporaryProject = false
      act(() => emiter.emit('onGetProjectInfo'))
    }
    expect(mocks.delTemporaryProject).toHaveBeenCalledTimes(1)
    act(() => emiter.emit('onRefreshProjectList'))
    expect(listRequests()).toHaveLength(0)

    await act(async () => finishDelete(true))
    expect(listRequests()).toHaveLength(1)
    expect(listRequests()[0]).toMatchObject({ FrontendType: 'ssa_project', Pagination: { Page: 1 } })
    await act(async () => emiter.emit('onRefreshProjectList'))
    expect(listRequests()).toHaveLength(2)
  })

  it('顶部新建项目：在二级文件夹内打开时回显 A / X，按最后一级预置 ids，提交后停留在 A > X', async () => {
    lists['5/'] = [folderX]
    const user = userEvent.setup()
    renderPage()
    await enterFolder('A')
    await enterFolder('X')

    await clickTopEntry(user, 'ProjectManage.newProject')
    const dialog = await screen.findByRole('dialog')
    expect(getCascaderText(dialog)).toMatch(/A\s*\/\s*X/)

    await user.type(within(dialog).getByPlaceholderText('NewProjectAndFolder.unnamed'), 'P1')
    const countBefore = listRequests().length
    await user.click(within(dialog).getByRole('button', { name: 'NewProjectAndFolder.create' }))

    await waitFor(() =>
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
        'NewProject',
        expect.objectContaining({ ProjectName: 'P1', FolderId: 5, ChildFolderId: 12 }),
      ),
    )
    const next = await waitNextListRequest(countBefore)
    expect(next).toMatchObject({ FolderId: 5, ChildFolderId: 12, Pagination: { Page: 1 } })
    expect(within(getBreadcrumb()).getByText('A')).toBeInTheDocument()
    expect(within(getBreadcrumb()).getByText('X')).toBeInTheDocument()
  })

  it('顶部新建项目：在一级文件夹内打开时回显 A，预置 FolderId=5、ChildFolderId=0', async () => {
    const user = userEvent.setup()
    renderPage()
    await enterFolder('A')

    await clickTopEntry(user, 'ProjectManage.newProject')
    const dialog = await screen.findByRole('dialog')
    expect(getCascaderText(dialog)).toBe('A')

    await user.type(within(dialog).getByPlaceholderText('NewProjectAndFolder.unnamed'), 'P1')
    await user.click(within(dialog).getByRole('button', { name: 'NewProjectAndFolder.create' }))

    await waitFor(() =>
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
        'NewProject',
        expect.objectContaining({ ProjectName: 'P1', FolderId: 5, ChildFolderId: 0 }),
      ),
    )
  })

  it('导入项目支持点击选择文件，拖入新文件后使用新路径导入', async () => {
    const user = userEvent.setup()
    renderPage()
    await clickTopEntry(user, 'YakitButton.import')
    const dialog = within(await screen.findByRole('dialog'))
    const input = dialog.getByPlaceholderText('NewProjectAndFolder.inputAbsolute')
    await user.type(dialog.getByPlaceholderText('NewProjectAndFolder.inputProjectNameImport'), 'P2')
    mocks.openFileDialog.mockResolvedValueOnce({ canceled: false, filePaths: ['/tmp/a.yakitproject'] })
    await user.click(dialog.getByText('NewProjectAndFolder.uploadFile'))
    expect(mocks.openFileDialog).not.toHaveBeenCalled()
    await user.click(dialog.getByText('YakitDraggerContent.click_here'))
    expect(mocks.openFileDialog).toHaveBeenCalledWith(expect.objectContaining({ properties: ['openFile'] }))
    await waitFor(() => expect(input).toHaveValue('/tmp/a.yakitproject'))

    const path = '/tmp/b.yakitproject'
    const dataTransfer = { types: ['Files'], files: [{ path }] }
    const hint = dialog.getByText('YakitDraggerContent.drag_file_tip')
    expect(fireEvent.dragOver(hint, { dataTransfer })).toBe(false)
    vi.useFakeTimers()
    try {
      fireEvent.drop(hint, { dataTransfer })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000)
      })
    } finally {
      vi.useRealTimers()
    }
    expect(input).toHaveValue(path)
    await user.click(dialog.getByRole('button', { name: 'YakitButton.import' }))
    await waitFor(() =>
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
        'ImportProject',
        expect.objectContaining({ ProjectFilePath: path, LocalProjectName: 'P2' }),
        expect.any(String),
      ),
    )
  })

  it('路径框聚焦时拖入新文件并立即点击导入，失焦不会回填旧路径', async () => {
    const user = userEvent.setup()
    renderPage()
    await clickTopEntry(user, 'YakitButton.import')
    const dialog = within(await screen.findByRole('dialog'))
    await user.type(dialog.getByPlaceholderText('NewProjectAndFolder.inputProjectNameImport'), 'P2')
    const input = dialog.getByPlaceholderText('NewProjectAndFolder.inputAbsolute')
    await user.click(input)
    fireEvent.change(input, { target: { value: '/tmp/a.yakitproject' } })
    const submit = dialog.getByRole('button', { name: 'YakitButton.import' })
    const path = '/tmp/b.yakitproject'
    const dataTransfer = { types: ['Files'], files: [{ path }] }
    expect(fireEvent.dragOver(input, { dataTransfer })).toBe(false)
    fireEvent.drop(input, { dataTransfer })
    expect(input).toHaveFocus()
    expect(input).toHaveValue(path)
    // 同步模拟点击按钮时先失焦、再提交，避免防抖定时器在两步之间执行。
    act(() => submit.focus())
    expect(submit).toHaveFocus()
    fireEvent.click(submit)
    await waitFor(() =>
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
        'ImportProject',
        expect.objectContaining({ ProjectFilePath: path, LocalProjectName: 'P2' }),
        expect.any(String),
      ),
    )
  })

  it('顶部导入：在二级文件夹内打开时回显 A / X，导入带上 ids，导入结束后跳到 A > X', async () => {
    lists['5/'] = [folderX]
    const user = userEvent.setup()
    renderPage()
    await enterFolder('A')
    await enterFolder('X')

    await clickTopEntry(user, 'YakitButton.import')
    const dialog = await screen.findByRole('dialog')
    expect(getCascaderText(dialog)).toMatch(/A\s*\/\s*X/)

    await user.type(within(dialog).getByPlaceholderText('NewProjectAndFolder.inputAbsolute'), '/tmp/p.yakitproject')
    await user.type(within(dialog).getByPlaceholderText('NewProjectAndFolder.inputProjectNameImport'), 'P1')
    await user.click(within(dialog).getByRole('button', { name: 'YakitButton.import' }))

    await waitFor(() =>
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
        'IsProjectNameValid',
        expect.objectContaining({ ProjectName: 'P1', FolderId: 5, ChildFolderId: 12 }),
      ),
    )
    await waitFor(() =>
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
        'ImportProject',
        expect.objectContaining({ ProjectFilePath: '/tmp/p.yakitproject', FolderId: 5, ChildFolderId: 12 }),
        expect.any(String),
      ),
    )

    // 模拟导入流结束：TransferProject 注册的 `${token}-end` 回调 → onModalSubmit('isImport', { folders })
    const endCall = [...ipcRendererMock.on.mock.calls].reverse().find(([channel]) => String(channel).endsWith('-end'))
    expect(endCall).toBeDefined()
    const onTransferEnd = endCall?.[1] as (e: unknown) => void
    const countBefore = listRequests().length
    act(() => onTransferEnd({}))

    const next = await waitNextListRequest(countBefore)
    expect(next).toMatchObject({ FolderId: 5, ChildFolderId: 12, Pagination: { Page: 1 } })
    expect(within(getBreadcrumb()).getByText('X')).toBeInTheDocument()
  })

  it('空文件夹里的新建项目入口（parentNode）：不显示所属文件夹，folders=undefined，提交后留在 A 并回到第 1 页', async () => {
    const user = userEvent.setup()
    renderPage()
    await enterFolder('A')

    fireEvent.click(await screen.findByRole('button', { name: 'ProjectManage.newProject' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText('NewProjectAndFolder.belongToFolder :')).toBeNull()

    await user.type(within(dialog).getByPlaceholderText('NewProjectAndFolder.unnamed'), 'P1')
    const countBefore = listRequests().length
    await user.click(within(dialog).getByRole('button', { name: 'NewProjectAndFolder.create' }))

    await waitFor(() =>
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
        'NewProject',
        expect.objectContaining({ ProjectName: 'P1', FolderId: 5, ChildFolderId: 0 }),
      ),
    )
    const next = await waitNextListRequest(countBefore)
    expect(next).toMatchObject({ FolderId: 5, Pagination: { Page: 1 } })
    expect(next.ChildFolderId).toBeUndefined()
    expect(within(getBreadcrumb()).getByText('A')).toBeInTheDocument()
  })

  it('在 A 内从顶部入口清空回显的所属文件夹：folders=[]，提交后回到根目录并清空面包屑', async () => {
    const user = userEvent.setup()
    renderPage()
    await enterFolder('A')

    await clickTopEntry(user, 'ProjectManage.newProject')
    const dialog = await screen.findByRole('dialog')
    const clear = dialog.querySelector('.ant-select-clear')
    expect(clear).not.toBeNull()
    fireEvent.mouseDown(clear as Element)
    await waitFor(() => expect(getCascaderText(dialog)).toBe(''))

    await user.type(within(dialog).getByPlaceholderText('NewProjectAndFolder.unnamed'), 'P1')
    const countBefore = listRequests().length
    await user.click(within(dialog).getByRole('button', { name: 'NewProjectAndFolder.create' }))

    await waitFor(() =>
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
        'NewProject',
        expect.objectContaining({ ProjectName: 'P1', FolderId: 0, ChildFolderId: 0 }),
      ),
    )
    const next = await waitNextListRequest(countBefore)
    expect(next.FolderId).toBeUndefined()
    expect(next.ChildFolderId).toBeUndefined()
    await waitFor(() => expect(screen.queryByText('ProjectManage.localFiles')).toBeNull())
  })

  it('根目录顶部入口在级联中选择 A：folders=[A]，提交后跳入 A 并显示面包屑', async () => {
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(listRequests().length).toBeGreaterThan(0))

    await clickTopEntry(user, 'ProjectManage.newProject')
    const dialog = await screen.findByRole('dialog')
    fireEvent.mouseDown(dialog.querySelector('.ant-select-selector') as Element)
    const optionA = await waitFor(() => {
      const el = Array.from(document.querySelectorAll<HTMLElement>('.ant-cascader-menu-item')).find(
        (node) => node.textContent === 'A',
      )
      expect(el).toBeDefined()
      return el as HTMLElement
    })
    fireEvent.click(optionA)
    await waitFor(() => expect(getCascaderText(dialog)).toBe('A'))

    await user.type(within(dialog).getByPlaceholderText('NewProjectAndFolder.unnamed'), 'P1')
    const countBefore = listRequests().length
    await user.click(within(dialog).getByRole('button', { name: 'NewProjectAndFolder.create' }))

    await waitFor(() =>
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
        'NewProject',
        expect.objectContaining({ ProjectName: 'P1', FolderId: 5, ChildFolderId: 0 }),
      ),
    )
    const next = await waitNextListRequest(countBefore)
    expect(next).toMatchObject({ FolderId: 5, Pagination: { Page: 1 } })
    expect(next.ChildFolderId).toBeUndefined()
    await waitFor(() => expect(within(getBreadcrumb()).getByText('A')).toBeInTheDocument())
  })
})

describe('NewProjectAndFolder 临时项目另存', () => {
  beforeEach(() => {
    resetIpcMocks()
    mocks.irify = false
    mocks.community = true
    mocks.enpriTrace = false
    mocks.eeSystemConfig = []
    vi.mocked(failed).mockClear()
    mockInvoke()
    vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: () => {}, removeListener: () => {} }))
  })

  const renderSaveAs = () => {
    const onModalSubmit = vi.fn()
    render(
      <NewProjectAndFolder
        visible
        isNew={false}
        isSaveAs
        setVisible={vi.fn()}
        loading={false}
        setLoading={vi.fn()}
        onModalSubmit={onModalSubmit}
      />,
    )
    return onModalSubmit
  }

  it('展示另存标题、顶部说明和两个保存按钮，不展示 mysql 地址', async () => {
    mocks.irify = true
    renderSaveAs()
    expect(await screen.findByText('NewProjectAndFolder.saveTemporaryProjectTitle')).toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('NewProjectAndFolder.saveAndEnterHint')
    expect(alert).toHaveTextContent('NewProjectAndFolder.saveOnlyHint')
    expect(alert.querySelector('.ant-alert-icon')).toBeNull()
    expect(alert.querySelector('.ant-alert-close-icon')).toBeNull()
    expect(screen.getByRole('button', { name: 'NewProjectAndFolder.saveOnly' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'NewProjectAndFolder.saveAndEnter' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('NewProjectAndFolder.unnamed')).toBeInTheDocument()
    expect(screen.getByText('NewProjectAndFolder.belongToFolder :')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('NewProjectAndFolder.inputDescription')).toBeInTheDocument()
    expect(screen.queryByText(/NewProjectAndFolder.mysqlAddress/)).not.toBeInTheDocument()
  })

  it('另存中隐藏关闭按钮，点击遮罩或取消均不关闭弹窗', async () => {
    const setVisible = vi.fn()
    render(
      <NewProjectAndFolder
        visible
        isNew={false}
        isSaveAs
        setVisible={setVisible}
        loading
        setLoading={vi.fn()}
        onModalSubmit={vi.fn()}
      />,
    )
    const dialog = await screen.findByRole('dialog')
    const header = within(dialog).getByText('NewProjectAndFolder.saveTemporaryProjectTitle').parentElement!
    expect(within(header).queryByRole('button')).not.toBeInTheDocument()
    fireEvent.click(dialog.closest('.ant-modal-wrap')!)
    const form = dialog.querySelector('form')!
    fireEvent.click(within(form).getByRole('button', { name: /YakitButton.cancel/ }))
    expect(setVisible).not.toHaveBeenCalled()
  })

  it('名称为空时不提交，填写后只回调另存数据', async () => {
    const user = userEvent.setup()
    const onModalSubmit = renderSaveAs()
    await screen.findByText('NewProjectAndFolder.saveTemporaryProjectTitle')

    await user.click(screen.getByRole('button', { name: 'NewProjectAndFolder.saveOnly' }))
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(onModalSubmit).not.toHaveBeenCalled()
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('NewProject', expect.anything())

    await user.type(screen.getByPlaceholderText('NewProjectAndFolder.unnamed'), 'P1')
    await user.type(screen.getByPlaceholderText('NewProjectAndFolder.inputDescription'), 'note')
    await user.click(screen.getByRole('button', { name: 'NewProjectAndFolder.saveOnly' }))

    await waitFor(() =>
      expect(onModalSubmit).toHaveBeenCalledWith(
        'saveTemporaryOnly',
        expect.objectContaining({ ProjectName: 'P1', Description: 'note', folders: [] }),
      ),
    )
    await user.click(screen.getByRole('button', { name: 'NewProjectAndFolder.saveAndEnter' }))
    await waitFor(() =>
      expect(onModalSubmit).toHaveBeenCalledWith(
        'saveTemporaryAndEnter',
        expect.objectContaining({ ProjectName: 'P1', Description: 'note', folders: [] }),
      ),
    )
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('NewProject', expect.anything())
  })

  it('关闭后再打开不保留企业版备注', async () => {
    const user = userEvent.setup()
    mocks.community = false
    const props = {
      visible: true,
      isNew: false as const,
      isSaveAs: true,
      setVisible: vi.fn(),
      loading: false,
      setLoading: vi.fn(),
      onModalSubmit: vi.fn(),
    }
    const { rerender } = render(<NewProjectAndFolder {...props} />)
    await screen.findByText('NewProjectAndFolder.saveTemporaryProjectTitle')
    const addButtons = screen.getAllByRole('button', { name: 'YakitButton.add' })
    await user.click(addButtons[addButtons.length - 1])
    expect(await screen.findByText('NewProjectAndFolder.remark 0')).toBeInTheDocument()

    rerender(<NewProjectAndFolder {...props} visible={false} />)
    await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument())
    rerender(<NewProjectAndFolder {...props} visible />)
    await screen.findByRole('dialog')
    expect(screen.queryByText('NewProjectAndFolder.remark 0')).not.toBeInTheDocument()
  })

  it('企业版备注按 JSON 提交', async () => {
    const user = userEvent.setup()
    mocks.community = false
    const onModalSubmit = renderSaveAs()
    await screen.findByText('NewProjectAndFolder.saveTemporaryProjectTitle')
    const addButtons = screen.getAllByRole('button', { name: 'YakitButton.add' })
    await user.click(addButtons[addButtons.length - 1])
    await user.type(await screen.findByPlaceholderText('SetVariableProjectItem.remarkName'), 'k')
    await user.type(screen.getByPlaceholderText('SetVariableProjectItem.remarkContent'), 'v')
    await user.type(screen.getByPlaceholderText('NewProjectAndFolder.unnamed'), 'P1')
    await user.click(screen.getByRole('button', { name: 'NewProjectAndFolder.saveOnly' }))

    await waitFor(() => expect(onModalSubmit).toHaveBeenCalled())
    const payload = onModalSubmit.mock.calls[0][1]
    expect(onModalSubmit).toHaveBeenCalledWith('saveTemporaryOnly', expect.objectContaining({ ProjectName: 'P1' }))
    expect(JSON.parse(payload.Description)).toEqual([expect.objectContaining({ Key: 'k', Value: 'v' })])
  })

  it('选择所属文件夹后提交带上 FolderId 和 ChildFolderId', async () => {
    const user = userEvent.setup()
    const onModalSubmit = renderSaveAs()
    const dialog = await screen.findByRole('dialog')
    fireEvent.mouseDown(dialog.querySelector('.ant-select-selector') as Element)
    const optionA = await waitFor(() => {
      const el = Array.from(document.querySelectorAll<HTMLElement>('.ant-cascader-menu-item')).find(
        (node) => node.textContent === 'A',
      )
      expect(el).toBeDefined()
      return el as HTMLElement
    })
    fireEvent.click(optionA)
    await waitFor(() => expect(dialog.querySelector('.ant-select-selection-item')?.textContent).toBe('A'))

    await user.type(within(dialog).getByPlaceholderText('NewProjectAndFolder.unnamed'), 'P1')
    await user.click(within(dialog).getByRole('button', { name: 'NewProjectAndFolder.saveOnly' }))

    await waitFor(() =>
      expect(onModalSubmit).toHaveBeenCalledWith(
        'saveTemporaryOnly',
        expect.objectContaining({
          ProjectName: 'P1',
          FolderId: 5,
          ChildFolderId: 0,
          folders: [expect.objectContaining({ Id: 5, ProjectName: 'A' })],
        }),
      ),
    )
  })

  it('企业版外部编号为空或名称超长时不提交', async () => {
    const user = userEvent.setup()
    mocks.enpriTrace = true
    mocks.eeSystemConfig = [
      {
        configName: 'projectConfig',
        content: JSON.stringify([
          { key: 'ExternalProjectCode', name: 'code' },
          { key: 'ExternalModule', name: 'module' },
        ]),
      },
    ]
    const onModalSubmit = vi.fn()
    render(
      <NewProjectAndFolder
        visible
        isNew
        setVisible={vi.fn()}
        loading={false}
        setLoading={vi.fn()}
        onModalSubmit={onModalSubmit}
      />,
    )
    const dialog = await screen.findByRole('dialog')
    const name = within(dialog).getByPlaceholderText('NewProjectAndFolder.unnamed')
    await user.type(name, 'P1')
    await user.click(within(dialog).getByRole('button', { name: 'NewProjectAndFolder.create' }))
    expect(onModalSubmit).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()

    await user.type(within(dialog).getByPlaceholderText('NewProjectAndFolder.externalProjectCodePlaceholder'), 'c')
    await user.type(within(dialog).getByPlaceholderText('NewProjectAndFolder.externalModulePlaceholder'), 'm')
    fireEvent.change(name, { target: { value: 'a'.repeat(101) } })
    await user.click(within(dialog).getByRole('button', { name: 'NewProjectAndFolder.create' }))
    expect(failed).toHaveBeenCalledWith('NewProjectAndFolder.nameTooLong')
    expect(onModalSubmit).not.toHaveBeenCalled()
  })
})
