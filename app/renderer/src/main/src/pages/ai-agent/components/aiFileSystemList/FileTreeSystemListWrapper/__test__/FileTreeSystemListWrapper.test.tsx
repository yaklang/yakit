import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useEffect } from 'react'
import type { FileTreeSystemListProps, HistoryItem } from '../../type'
import { compileReactModule } from '@/utils/__test__/helpers/compileReactModule'
import FileTreeDrop from '../../../../aiChatWelcome/FileTreeDrop/FileTreeDrop'
import type * as FileTreeSystemListWrapperModule from '../FileTreeSystemListWrapper'

const { default: FileTreeSystemListWrapper } = await compileReactModule<typeof FileTreeSystemListWrapperModule>(
  import.meta.url,
  '../FileTreeSystemListWrapper.tsx',
)

const { treeProps, mergePaths, addToWorkspace, addPaths } = vi.hoisted(() => ({
  treeProps: new Map<string, FileTreeSystemListProps>(),
  mergePaths: vi.fn(),
  addToWorkspace: vi.fn(),
  addPaths: vi.fn(),
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('../../utils', () => ({
  checkPathIncludeRelation: vi.fn(),
  mergePathArray: mergePaths,
}))
vi.mock('../../../../aiWorkspace/workspaceSelection', () => ({
  addToCurrentWorkspace: (...args: unknown[]) => addToWorkspace(...args),
  addPathsToCurrentWorkspace: addPaths,
}))
vi.mock('../../../../aiChatWelcome/utils', () => ({ fetchIsFolderByPath: async () => true }))
vi.mock('../../FileTreeSystemList/FileTreeSystemList', () => ({
  default: function MockFileTreeSystemList(props: FileTreeSystemListProps) {
    useEffect(() => {
      treeProps.set(props.path, props)
      return () => {
        treeProps.delete(props.path)
      }
    }, [props.path])
    return (
      <div data-testid={props.path} data-selected={props.selected?.path}>
        {props.path}
      </div>
    )
  },
}))

beforeEach(() => {
  vi.clearAllMocks()
  treeProps.clear()
  mergePaths.mockReset().mockImplementation(async (_current: HistoryItem[], incoming: HistoryItem[]) => incoming)
})

const paths: HistoryItem[] = [
  { path: 'artifacts', isFolder: true },
  { path: 'report.txt', isFolder: false },
]

describe('FileTreeSystemListWrapper（启用 React Compiler）', () => {
  it('合并路径未完成时展示 loading', async () => {
    let resolveMerge: (value: HistoryItem[]) => void = () => undefined
    mergePaths.mockImplementationOnce(
      () =>
        new Promise<HistoryItem[]>((resolve) => {
          resolveMerge = resolve
        }),
    )
    render(<FileTreeSystemListWrapper title="AI Artifacts" path={paths} setSelected={vi.fn()} />)
    expect(document.querySelector('.ant-spin-spinning')).toBeInTheDocument()
    resolveMerge(paths)
    await screen.findByTestId('report.txt')
    await waitFor(() => expect(document.querySelector('.ant-spin-spinning')).not.toBeInTheDocument())
  })

  it('路径不变时同步选中文件的变化', async () => {
    const props = { title: '文件列表', path: paths, setSelected: vi.fn() }
    const { rerender } = render(<FileTreeSystemListWrapper {...props} />)
    const tree = await screen.findByTestId('report.txt')
    expect(tree).not.toHaveAttribute('data-selected')
    const selected = { parent: null, name: 'report.txt', path: 'report.txt', isFolder: false, icon: '', depth: 0 }
    rerender(<FileTreeSystemListWrapper {...props} selected={selected} />)
    expect(tree).toHaveAttribute('data-selected', 'report.txt')
    rerender(<FileTreeSystemListWrapper {...props} />)
    expect(tree).not.toHaveAttribute('data-selected')
  })

  it('统计原始 path 中的文件，包含被目录合并或重复的文件条目', async () => {
    mergePaths.mockResolvedValueOnce(paths)
    render(
      <FileTreeSystemListWrapper
        variant="sidebar"
        title="AI Artifacts"
        path={[...paths, { path: 'artifacts/nested.txt', isFolder: false }, paths[1]]}
        setSelected={vi.fn()}
      />,
    )
    const title = screen.getByText('AI Artifacts').parentElement!
    await screen.findByTestId('report.txt')
    expect(within(title).getByText('3')).toBeInTheDocument()
    expect(screen.queryByTestId('artifacts/nested.txt')).not.toBeInTheDocument()
  })

  it('path 变化但合并后的 uniquePaths 不变时仍更新计数', async () => {
    mergePaths.mockResolvedValue(paths)
    const props = { variant: 'sidebar' as const, title: 'AI Artifacts', setSelected: vi.fn() }
    const { rerender } = render(<FileTreeSystemListWrapper {...props} path={paths} />)
    await screen.findByTestId('report.txt')
    const title = screen.getByText('AI Artifacts').parentElement!
    expect(within(title).getByText('1')).toBeInTheDocument()

    rerender(
      <FileTreeSystemListWrapper {...props} path={[...paths, { path: 'artifacts/nested.txt', isFolder: false }]} />,
    )
    expect(within(title).getByText('2')).toBeInTheDocument()
    expect(screen.queryByTestId('artifacts/nested.txt')).not.toBeInTheDocument()
  })

  it('切换路径时只按新列表合并，不保留上一份根路径', async () => {
    const props = { title: '文件列表', setSelected: vi.fn() }
    const previous = [{ path: 'Memfit AI.exe', isFolder: false }]
    const { rerender } = render(<FileTreeSystemListWrapper {...props} path={previous} />)
    await screen.findByTestId('Memfit AI.exe')

    rerender(<FileTreeSystemListWrapper {...props} path={paths} />)
    await screen.findByTestId('report.txt')
    expect(screen.queryByTestId('Memfit AI.exe')).not.toBeInTheDocument()
    expect(mergePaths).toHaveBeenLastCalledWith([], paths)
  })

  it('新增和移除独立文件后更新计数，仅剩目录或清空列表时归零', async () => {
    const props = { variant: 'sidebar' as const, title: 'AI Artifacts', setSelected: vi.fn() }
    const { rerender } = render(<FileTreeSystemListWrapper {...props} path={paths} />)
    await screen.findByTestId('report.txt')
    const title = screen.getByText('AI Artifacts').parentElement!
    expect(within(title).getByText('1')).toBeInTheDocument()
    rerender(<FileTreeSystemListWrapper {...props} path={[...paths, { path: 'new.txt', isFolder: false }]} />)
    await screen.findByTestId('new.txt')
    expect(within(title).getByText('2')).toBeInTheDocument()
    rerender(<FileTreeSystemListWrapper {...props} path={[paths[1]]} />)
    await waitFor(() => expect(screen.queryByTestId('artifacts')).not.toBeInTheDocument())
    expect(within(title).getByText('1')).toBeInTheDocument()
    rerender(<FileTreeSystemListWrapper {...props} path={[paths[0]]} />)
    await screen.findByTestId('artifacts')
    expect(within(title).getByText('0')).toBeInTheDocument()
    rerender(<FileTreeSystemListWrapper {...props} path={[]} />)
    await waitFor(() => expect(screen.queryByTestId('artifacts')).not.toBeInTheDocument())
    await waitFor(() => expect(within(title).getByText('0')).toBeInTheDocument())
  })

  it('折叠侧栏产物列表时卸载树并保留文件数，展开后重新渲染', async () => {
    render(<FileTreeSystemListWrapper variant="sidebar" title="AI Artifacts" path={paths} setSelected={vi.fn()} />)
    await screen.findByTestId('artifacts')
    fireEvent.click(screen.getByText('AI Artifacts'))
    expect(screen.queryByTestId('artifacts')).not.toBeInTheDocument()
    expect(treeProps.size).toBe(0)
    expect(within(screen.getByText('AI Artifacts').parentElement!).getByText('1')).toBeInTheDocument()
    fireEvent.click(screen.getByText('AI Artifacts'))
    expect(await screen.findByTestId('artifacts')).toBeVisible()
  })

  it('普通列表不统计数量，折叠时卸载树', async () => {
    const { container } = render(<FileTreeSystemListWrapper title="文件列表" path={paths} setSelected={vi.fn()} />)
    await screen.findByTestId('artifacts')
    expect(container.querySelector('.ant-tag')).toBeNull()
    fireEvent.click(screen.getByText('文件列表'))
    expect(screen.queryByTestId('artifacts')).not.toBeInTheDocument()
    expect(treeProps.size).toBe(0)
  })

  it('受控折叠由工作空间决定，点击标题通知父组件展开', async () => {
    const props = { title: '文件系统', path: paths, setSelected: vi.fn(), onExpandedChange: vi.fn() }
    const { rerender } = render(<FileTreeSystemListWrapper {...props} expanded={false} />)
    await waitFor(() => expect(document.querySelector('.ant-spin-spinning')).toBeNull())
    fireEvent.click(screen.getByText('文件系统'))
    expect(props.onExpandedChange).toHaveBeenCalledExactlyOnceWith(true)
    expect(screen.queryByTestId('artifacts')).toBeNull()
    rerender(<FileTreeSystemListWrapper {...props} expanded />)
    expect(await screen.findByTestId('artifacts')).toBeVisible()
  })

  it('工作空间文件系统在标题右侧显示根目录数量', async () => {
    render(<FileTreeSystemListWrapper variant="sidebar" isOpen title="文件系统" path={paths} setSelected={vi.fn()} />)
    await screen.findByTestId('artifacts')
    const title = screen.getByText('文件系统').parentElement!
    expect(within(title).getByText('1')).toBeInTheDocument()
    fireEvent.click(screen.getByText('文件系统'))
    expect(screen.queryByTestId('artifacts')).not.toBeInTheDocument()
    expect(within(title).getByText('1')).toBeInTheDocument()
  })

  it('工作空间没有任何路径时显示拖入文件夹的空状态并可选择文件夹', () => {
    const onOpenFolder = vi.fn()
    render(
      <FileTreeSystemListWrapper
        variant="sidebar"
        isOpen
        title="文件系统"
        path={[]}
        setSelected={vi.fn()}
        onOpenFolder={onOpenFolder}
      />,
    )

    const title = screen.getByText('文件系统')
    expect(within(title.parentElement!).getByText('0')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'YakitButton.openFolder' })).not.toBeInTheDocument()
    expect(screen.getByText('AIWorkspace.emptyPathDropHint')).toBeInTheDocument()
    fireEvent.click(title)
    expect(screen.queryByText('AIWorkspace.emptyPathDropHint')).not.toBeInTheDocument()
    expect(within(title.parentElement!).getByText('0')).toBeInTheDocument()
    fireEvent.click(title)
    fireEvent.click(screen.getByText('AIWorkspace.uploadFolderHint'))
    expect(onOpenFolder).toHaveBeenCalledOnce()
  })

  it('拖到空文件系统的上传提示时直接添加到当前工作区，不打开选择窗口', async () => {
    render(
      <FileTreeDrop>
        {() => <FileTreeSystemListWrapper variant="sidebar" isOpen title="文件系统" path={[]} setSelected={vi.fn()} />}
      </FileTreeDrop>,
    )
    fireEvent.drop(screen.getByText('AIWorkspace.emptyPathDropHint'), {
      dataTransfer: {
        getData: () => '',
        files: [Object.assign(new File([], 'project'), { path: '/project' })],
      },
    })
    await waitFor(() => expect(addPaths).toHaveBeenCalledWith([{ path: '/project', isFolder: true }]))
    expect(addToWorkspace).not.toHaveBeenCalled()
  })

  it('切换 showFileCount 对应模式时隐藏文件计数，工作空间改显根目录数', async () => {
    const props = { title: '文件列表', setSelected: vi.fn() }
    const { container, rerender } = render(<FileTreeSystemListWrapper {...props} path={paths} />)
    await screen.findByTestId('report.txt')
    expect(container.querySelector('.ant-tag')).toBeNull()

    rerender(<FileTreeSystemListWrapper {...props} variant="sidebar" path={paths} />)
    const title = screen.getByText('文件列表').parentElement!
    expect(within(title).getByText('1')).toBeInTheDocument()

    const updatedPaths = [...paths, { path: 'new.txt', isFolder: false }]
    rerender(<FileTreeSystemListWrapper {...props} variant="sidebar" isOpen path={updatedPaths} />)
    await screen.findByTestId('new.txt')
    expect(within(screen.getByText('文件列表').parentElement!).getByText('1')).toBeInTheDocument()

    rerender(<FileTreeSystemListWrapper {...props} variant="sidebar" path={updatedPaths} />)
    expect(within(title).getByText('2')).toBeInTheDocument()
  })

  it('打开操作只添加文件夹，showTitleActions 可以隐藏标题操作', async () => {
    const props = {
      variant: 'sidebar' as const,
      isOpen: true,
      title: '我打开的文件',
      path: paths,
      setSelected: vi.fn(),
    }
    const { rerender } = render(<FileTreeSystemListWrapper {...props} />)
    await screen.findByTestId('report.txt')
    expect(screen.queryByRole('button', { name: 'YakitButton.openFile' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.openFolder' }))
    expect(addToWorkspace).toHaveBeenLastCalledWith(true)
    rerender(<FileTreeSystemListWrapper {...props} showTitleActions={false} />)
    expect(screen.queryByRole('button', { name: 'YakitButton.openFolder' })).not.toBeInTheDocument()
  })

  it('onTitleSearch 展示标题搜索按钮并可点击', async () => {
    const onTitleSearch = vi.fn()
    render(
      <FileTreeSystemListWrapper
        variant="sidebar"
        isOpen
        title="我打开的文件"
        path={paths}
        setSelected={vi.fn()}
        onTitleSearch={onTitleSearch}
      />,
    )
    await screen.findByTestId('report.txt')
    fireEvent.click(screen.getByTestId('file-tree-title-search'))
    expect(onTitleSearch).toHaveBeenCalledTimes(1)
  })
})
