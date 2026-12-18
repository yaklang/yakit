import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import CreateWorkspaceModal from '../CreateWorkspaceModal/CreateWorkspaceModal'

const mocks = vi.hoisted(() => {
  const invoke = vi.fn()
  Object.defineProperty(window, 'require', {
    configurable: true,
    value: () => ({ ipcRenderer: { invoke } }),
  })
  return { invoke, chooseFolders: vi.fn(), save: vi.fn(), close: vi.fn() }
})
vi.mock('@/utils/fileSystemDialog', () => ({ handleOpenFileSystemDialog: mocks.chooseFolders }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn(), yakitFailed: vi.fn() }))
vi.mock('@/pages/ai-agent/grpc', () => ({ grpcUpdateAIWorkSpace: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }),
  })
})
beforeEach(() => {
  vi.clearAllMocks()
  mocks.chooseFolders.mockReset().mockResolvedValue({ canceled: false, filePaths: [] })
  mocks.invoke.mockReset().mockResolvedValue(true)
  mocks.save.mockReset().mockResolvedValue(undefined)
})
afterEach(cleanup)

const open = (props: Partial<React.ComponentProps<typeof CreateWorkspaceModal>> = {}) =>
  render(<CreateWorkspaceModal open onCancel={mocks.close} onCreate={mocks.save} {...props} />)
const nameInput = () => screen.getByRole('textbox', { name: 'AIWorkspace.name' })
const row = (path: string) => within(screen.getByText(path).closest('[role="listitem"]')!)
const choose = async (...paths: string[]) => {
  mocks.chooseFolders.mockResolvedValueOnce({ canceled: false, filePaths: paths })
  fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectFolder' }))
  await waitFor(() =>
    expect(screen.getByRole('group', { name: 'AIWorkspace.sourceFolders' })).toHaveAttribute('aria-busy', 'false'),
  )
}
const dropData = (...paths: string[]) => ({
  dataTransfer: { types: ['Files'], files: paths.map((path) => Object.assign(new File([], 'folder'), { path })) },
})

describe('工作区弹窗目录交互', () => {
  it.each([
    ['/work/app/', 'app'],
    ['C:\\work\\my.app\\', 'my.app'],
    ['/', '/'],
    [`/work/${'项目'.repeat(60)}`, '项目'.repeat(50)],
  ])('名称留空时按主目录 %s 命名', async (path, expected) => {
    open()
    await choose(path)
    expect(nameInput()).toHaveAttribute('placeholder', expected)
    expect(nameInput()).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ name: expected, directories: [path] }))
  })

  it('初始拖入路径会校验为本机目录并预填创建表单', async () => {
    mocks.invoke.mockImplementation(async (_channel, path) => path !== '/README.md')
    open({ initialDroppedPaths: ['/workspace', '/README.md'] })
    expect(await screen.findByText('/workspace')).toBeInTheDocument()
    expect(screen.queryByText('/README.md')).not.toBeInTheDocument()
    expect(screen.getByText('AIWorkspace.dropFoldersOnly')).toBeInTheDocument()
    expect(mocks.invoke).toHaveBeenCalledWith('fetch-file-is-dir-by-path', '/workspace')
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ name: 'workspace', directories: ['/workspace'] }))
  })

  it('未输入名称时切换和删除主目录会更新默认名称', async () => {
    open()
    await choose('/app', '/docs', '/assets')
    fireEvent.click(row('/docs').getByRole('button', { name: 'AIWorkspace.setPrimary' }))
    expect(nameInput()).toHaveAttribute('placeholder', 'docs')
    fireEvent.click(row('/docs').getByRole('button', { name: 'YakitButton.delete' }))
    expect(nameInput()).toHaveAttribute('placeholder', 'app')
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ name: 'app', directories: ['/app', '/assets'] }))
  })

  it.each([['/work/taken', ['taken'], 'AIWorkspace.nameDuplicated']])(
    '自动生成的名称也校验重名：%s',
    async (path, names, message) => {
      open({ names })
      await choose(path)
      fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(mocks.save).not.toHaveBeenCalled()
      fireEvent.change(nameInput(), { target: { value: ' My project ' } })
      fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
      await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ name: 'My project', directories: [path] }))
    },
  )

  it.each(['/work/default', '/work/ DEFAULT '])('自动命名允许 default 文件夹：%s', async (path) => {
    open()
    await choose(path)
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith({ name: path.split('/').pop()?.trim(), directories: [path] }),
    )
  })

  it('没有目录时名称必填，填写后允许创建空目录工作区', async () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    expect(await screen.findByText('AIWorkspace.nameRequired')).toBeInTheDocument()
    expect(mocks.save).not.toHaveBeenCalled()
    fireEvent.change(nameInput(), { target: { value: 'Empty workspace' } })
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ name: 'Empty workspace', directories: [] }))
  })

  it('拖入目录按顺序追加去重，过滤普通文件并阻止事件冒泡', async () => {
    mocks.invoke.mockImplementation(async (_channel, path) => path !== '/README.md')
    const parentDrop = vi.fn()
    render(
      <div onDrop={parentDrop}>
        <CreateWorkspaceModal open onCancel={mocks.close} onCreate={mocks.save} />
      </div>,
    )
    const zone = screen.getByRole('group', { name: 'AIWorkspace.sourceFolders' })
    fireEvent.drop(zone, dropData('/app', '/docs', '/app', '/README.md'))
    expect(await screen.findByText('/app')).toBeInTheDocument()
    expect(screen.getByText('/docs')).toBeInTheDocument()
    expect(screen.queryByText('/README.md')).not.toBeInTheDocument()
    expect(screen.getByText('AIWorkspace.dropFoldersOnly')).toBeInTheDocument()
    expect(parentDrop).not.toHaveBeenCalled()
    expect(mocks.invoke).toHaveBeenCalledTimes(3)
    expect(mocks.invoke).toHaveBeenCalledWith('fetch-file-is-dir-by-path', '/app')
    fireEvent.drop(zone, dropData('/docs', '/assets'))
    await screen.findByText('/assets')
    expect(screen.getAllByText('/docs')).toHaveLength(1)
    expect(screen.queryByText('AIWorkspace.dropFoldersOnly')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith({ name: 'app', directories: ['/app', '/docs', '/assets'] }),
    )
  })

  it('拖入校验未完成时保留名称编辑，禁用提交并拒绝重复拖入', async () => {
    let resolvePath: (value: boolean) => void = () => {}
    mocks.invoke.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePath = resolve
      }),
    )
    open({ workspace: { name: 'Original', directories: ['/existing'] } })
    const zone = screen.getByRole('group', { name: 'AIWorkspace.sourceFolders' })
    fireEvent.drop(zone, dropData('/incoming'))
    expect(zone).toHaveAttribute('aria-busy', 'true')
    expect(nameInput()).toBeEnabled()
    fireEvent.change(nameInput(), { target: { value: 'Renamed' } })
    expect(screen.getByRole('button', { name: 'YakitButton.save' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'AIWorkspace.selectFolder' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'YakitButton.delete' })).toBeDisabled()
    fireEvent.drop(zone, dropData('/ignored'))
    expect(mocks.invoke).toHaveBeenCalledTimes(1)
    await act(async () => resolvePath(true))
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith({ name: 'Renamed', directories: ['/existing', '/incoming'] }),
    )
  })

  it.each([true, false])('选择文件夹时名称不禁用或清空（取消：%s）', async (canceled) => {
    let resolveDialog: (value: { canceled: boolean; filePaths: string[] }) => void = () => {}
    mocks.chooseFolders.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDialog = resolve
      }),
    )
    open()
    fireEvent.change(nameInput(), { target: { value: 'My workspace' } })
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectFolder' }))

    expect(nameInput()).toBeEnabled()
    expect(nameInput()).toHaveValue('My workspace')
    expect(screen.getByRole('button', { name: 'AIWorkspace.create' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'AIWorkspace.selectFolder' })).toBeDisabled()
    await act(async () => resolveDialog({ canceled, filePaths: canceled ? [] : ['/app'] }))
    expect(nameInput()).toBeEnabled()
    expect(nameInput()).toHaveValue('My workspace')
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith({
        name: 'My workspace',
        directories: canceled ? [] : ['/app'],
      }),
    )
  })

  it('关闭后重新打开不接收旧的目录选择结果', async () => {
    let resolveDialog: (value: unknown) => void = () => {}
    mocks.chooseFolders.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDialog = resolve
      }),
    )
    const view = open()
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectFolder' }))
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.cancel' }))
    expect(mocks.close).toHaveBeenCalledOnce()
    view.rerender(<CreateWorkspaceModal open={false} onCancel={mocks.close} onCreate={mocks.save} />)
    view.rerender(<CreateWorkspaceModal open onCancel={mocks.close} onCreate={mocks.save} />)
    await act(async () => resolveDialog({ canceled: false, filePaths: ['/stale'] }))
    expect(screen.queryByText('/stale')).not.toBeInTheDocument()
    await choose('/new')
    expect(screen.getByText('/new')).toBeInTheDocument()
  })

  it('编辑可清空目录，取消后重新打开恢复原始数据', async () => {
    const workspace = { name: 'Original', directories: ['/app'] }
    const view = open({ workspace })
    fireEvent.change(nameInput(), { target: { value: 'Draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.delete' }))
    expect(workspace.directories).toEqual(['/app'])
    view.rerender(
      <CreateWorkspaceModal open={false} workspace={workspace} onCancel={mocks.close} onCreate={mocks.save} />,
    )
    view.rerender(<CreateWorkspaceModal open workspace={workspace} onCancel={mocks.close} onCreate={mocks.save} />)
    expect(nameInput()).toHaveValue('Original')
    expect(screen.getByText('/app')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ name: 'Original', directories: [] }))
  })

  it('读取或保存失败保留输入，可重试；保存期间不能重复提交或关闭', async () => {
    open({ workspace: { name: 'Original', directories: ['/app'] } })
    mocks.chooseFolders.mockRejectedValueOnce(new Error('Directory unavailable'))
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.selectFolder' }))
    expect(await screen.findByText('Error: Directory unavailable')).toBeInTheDocument()
    expect(screen.getByText('/app')).toBeInTheDocument()
    fireEvent.change(nameInput(), { target: { value: 'Renamed' } })
    mocks.save.mockRejectedValueOnce(new Error('Engine offline'))
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    expect(await screen.findByText('Error: Engine offline')).toBeInTheDocument()
    expect(nameInput()).toHaveValue('Renamed')
    expect(mocks.close).not.toHaveBeenCalled()
    let finishSave: () => void = () => {}
    mocks.save.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishSave = resolve
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.save' }))
    expect(screen.getByRole('button', { name: 'YakitButton.cancel' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /YakitButton.save/ }))
    expect(nameInput()).toBeDisabled()
    expect(mocks.save).toHaveBeenCalledTimes(2)
    await act(async () => finishSave())
    expect(mocks.close).toHaveBeenCalledOnce()
  })

  it('拖拽穿过子元素时保留高亮提示，离开后清除', () => {
    open()
    const zone = screen.getByRole('group', { name: 'AIWorkspace.sourceFolders' })
    const button = screen.getByRole('button', { name: 'AIWorkspace.selectFolder' })
    fireEvent.dragEnter(zone, dropData('/app'))
    expect(screen.getByText('AIWorkspace.dropFolders')).toBeInTheDocument()
    fireEvent.dragEnter(button, dropData('/app'))
    fireEvent.dragLeave(button)
    expect(screen.getByText('AIWorkspace.dropFolders')).toBeInTheDocument()
    fireEvent.dragLeave(zone)
    expect(screen.getByText('AIWorkspace.localFolderTip')).toBeInTheDocument()
  })
})
