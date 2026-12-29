import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compileReactModule } from '@/utils/__test__/helpers/compileReactModule'
import type * as FileTreeSystemItemModule from '../FileTreeSystemIem'
import type { FileNodeProps } from '@/pages/yakRunner/FileTree/FileTreeType'
import emiter from '@/utils/eventBus/eventBus'
import { yakitNotify } from '@/utils/notification'
import { showByRightContext } from '@/components/yakitUI/YakitMenu/showByRightContext'
import { CodingDirectoryContext } from '@/pages/ai-agent/coding/directoryMenu'
import { onOpenLocalFileByPath } from '@/pages/notepadManage/notepadManage/utils'
import { setClipboardText } from '@/utils/clipboard'
import { YakitRoute } from '@/enums/yakitRoute'
import { usePageInfo } from '@/store/pageInfo'
import {
  getPathJoin,
  grpcFetchCreateFile,
  grpcFetchCreateFolder,
  grpcFetchRenameFileTree,
} from '@/pages/yakRunner/utils'

const queryPagesDataById = vi.hoisted(() => vi.fn())
vi.mock('@/store/pageInfo', async () => {
  const { create } = await import('zustand')
  return { usePageInfo: create(() => ({ currentPageTabRouteKey: '', queryPagesDataById })) }
})
vi.mock('@/pages/yakRunner/FileTree/icon', () => ({ KeyToIcon: { file: { iconPath: 'file.svg' } } }))
vi.mock('@/components/yakitUI/YakitMenu/showByRightContext', () => ({
  showByRightContext: vi.fn(),
}))
vi.mock('@/components/yakitUI/YakitInput/YakitInput', () => ({
  YakitInput: React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
    ({ value, onChange, onBlur }, ref) => <input ref={ref} value={value} onChange={onChange} onBlur={onBlur} />,
  ),
}))
vi.mock('@/components/TableVirtualResize/YakitProtoCheckbox/YakitProtoCheckbox', () => ({
  YakitProtoCheckbox: () => null,
}))
vi.mock('@/pages/notepadManage/notepadManage/utils', () => ({ onOpenLocalFileByPath: vi.fn() }))
vi.mock('@/utils/clipboard', () => ({ setClipboardText: vi.fn() }))
vi.mock('@/utils/eventBus/eventBus', () => ({ default: { emit: vi.fn() } }))
vi.mock('../../../../aiWorkspace/workspaceSelection', () => ({
  removeFromCurrentWorkspace: vi.fn(),
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }) }))
vi.mock('@/pages/yakRunner/utils', () => ({
  getPathJoin: vi.fn(async (parent: string, name: string) => `${parent}/${name}`),
  getPathParent: vi.fn(async () => '/root'),
  grpcFetchCreateFile: vi.fn(async () => [base]),
  grpcFetchCreateFolder: vi.fn(async () => [base]),
  grpcFetchRenameFileTree: vi.fn(async () => [base]),
}))

const { default: FileTreeSystemItem } = await compileReactModule<typeof FileTreeSystemItemModule>(
  import.meta.url,
  '../FileTreeSystemIem.tsx',
)
const base: FileNodeProps = {
  name: 'old.txt',
  path: '/root/old.txt',
  parent: '/root',
  isFolder: false,
  icon: 'file',
  depth: 1,
}

beforeEach(() => {
  vi.clearAllMocks()
  usePageInfo.setState({ currentPageTabRouteKey: YakitRoute.AI_Agent })
  queryPagesDataById.mockReset()
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.clearAllTimers()
  vi.useRealTimers()
})

const submit = async (name: string) => {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: name } })
  await act(async () => {
    fireEvent.blur(screen.getByRole('textbox'))
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300)
  })
}

const getLastMenuData = () => {
  const menu = vi.mocked(showByRightContext).mock.lastCall?.[0] as {
    data: Array<{ key?: string; type?: string }>
  }
  return menu.data
}

describe('FileTreeSystemItem（启用 React Compiler）', () => {
  it.each(['file', 'folder'])('未添加的 %s 可直接发送到对话，不触发树节点选择', (type) => {
    const onSelect = vi.fn()
    const data = { ...base, isFolder: type === 'folder', depth: 2 }
    render(
      <div onClick={onSelect}>
        <FileTreeSystemItem watchToken="watch" isOpen data={data} setSelected={vi.fn()} addedFilePaths={[]} />
      </div>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'FileTreeSystemItem.sendToChat' }))
    expect(onSelect).not.toHaveBeenCalled()
    expect(emiter.emit).toHaveBeenCalledTimes(1)
    expect(emiter.emit).toHaveBeenCalledWith(
      'setAIInputByType',
      JSON.stringify({
        type: 'mention',
        params: { mentionId: data.path, mentionType: type, mentionName: data.path },
      }),
    )
  })

  it('非工作区文件树和正在重命名的节点不展示快捷发送按钮', () => {
    const { rerender } = render(<FileTreeSystemItem watchToken="watch" data={base} setSelected={vi.fn()} />)
    expect(screen.queryByTitle('FileTreeSystemItem.sendToChat')).toBeNull()
    rerender(<FileTreeSystemItem watchToken="watch" isOpen data={{ ...base, isRename: true }} setSelected={vi.fn()} />)
    expect(screen.queryByTitle('FileTreeSystemItem.sendToChat')).toBeNull()
  })

  it('已添加项展示双勾和 hover 取消入口，取消不触发树节点选择', () => {
    const onRemoveAddedFile = vi.fn()
    const onSelect = vi.fn()
    const { rerender } = render(
      <div onClick={onSelect}>
        <FileTreeSystemItem
          watchToken="watch"
          isOpen
          data={base}
          setSelected={vi.fn()}
          addedFilePaths={[base.path]}
          onRemoveAddedFile={onRemoveAddedFile}
        />
      </div>,
    )
    expect(screen.getByTestId('added-file-check')).toBeInTheDocument()
    expect(screen.queryByTitle('FileTreeSystemItem.sendToChat')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.cancel' }))
    expect(onRemoveAddedFile).toHaveBeenCalledWith(base.path)
    expect(onSelect).not.toHaveBeenCalled()
    rerender(<FileTreeSystemItem watchToken="watch" isOpen data={base} setSelected={vi.fn()} addedFilePaths={[]} />)
    expect(screen.queryByRole('button', { name: 'YakitButton.cancel' })).toBeNull()
    expect(screen.getByTitle('FileTreeSystemItem.sendToChat')).toBeInTheDocument()
  })
  it('我打开的文件根文件夹展示搜索按钮并可回调路径', () => {
    const onRootSearch = vi.fn()
    render(
      <FileTreeSystemItem
        watchToken="watch"
        isOpen
        data={{ ...base, name: 'qweq', path: '/tmp/qweq', parent: null, isFolder: true, depth: 1 }}
        setSelected={vi.fn()}
        onRootSearch={onRootSearch}
      />,
    )
    fireEvent.click(screen.getByTestId('file-tree-root-search'))
    expect(onRootSearch).toHaveBeenCalledWith('/tmp/qweq')
  })

  it('已添加根文件夹的取消按钮位于搜索之后，x 放在按钮 icon 中', () => {
    render(
      <FileTreeSystemItem
        watchToken="watch"
        isOpen
        data={{ ...base, isFolder: true }}
        setSelected={vi.fn()}
        onRootSearch={vi.fn()}
        addedFilePaths={[base.path]}
      />,
    )
    const cancel = screen.getByRole('button', { name: 'YakitButton.cancel' })
    const search = screen.getByTestId('file-tree-root-search')
    expect(search.compareDocumentPosition(cancel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(cancel.querySelector('.yakit-btn-icon svg')).not.toBeNull()
  })

  it('非根或非打开列表不展示根搜索按钮', () => {
    const onRootSearch = vi.fn()
    const { rerender } = render(
      <FileTreeSystemItem
        watchToken="watch"
        isOpen
        data={{ ...base, isFolder: true, depth: 2 }}
        setSelected={vi.fn()}
        onRootSearch={onRootSearch}
      />,
    )
    expect(screen.queryByTestId('file-tree-root-search')).not.toBeInTheDocument()
    rerender(
      <FileTreeSystemItem
        watchToken="watch"
        data={{ ...base, isFolder: true, depth: 1 }}
        setSelected={vi.fn()}
        onRootSearch={onRootSearch}
      />,
    )
    expect(screen.queryByTestId('file-tree-root-search')).not.toBeInTheDocument()
  })

  it('收到新的重命名请求时重置输入，普通重渲染保留正在编辑的内容', () => {
    const props = { watchToken: 'watch', setSelected: vi.fn() }
    const { rerender } = render(<FileTreeSystemItem {...props} data={base} />)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    const data = { ...base, isRename: true }
    rerender(<FileTreeSystemItem {...props} data={data} />)
    expect(screen.getByRole('textbox')).toHaveValue('old.txt')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'draft.txt' } })
    rerender(<FileTreeSystemItem {...props} data={{ ...data }} />)
    expect(screen.getByRole('textbox')).toHaveValue('draft.txt')
    rerender(<FileTreeSystemItem {...props} data={{ ...data, name: 'another.txt' }} />)
    expect(screen.getByRole('textbox')).toHaveValue('another.txt')
  })

  it.each([true, false])('创建成功时广播新增事件并清空输入（文件夹 %s）', async (isFolder) => {
    render(
      <FileTreeSystemItem
        watchToken="watch"
        data={{ ...base, name: '', isCreate: true, isFolder }}
        setSelected={vi.fn()}
      />,
    )
    await submit('new')
    const name = isFolder ? 'new' : 'new.yak'
    expect(isFolder ? grpcFetchCreateFolder : grpcFetchCreateFile).toHaveBeenCalled()
    expect(emiter.emit).toHaveBeenCalledWith(
      'onRefreshYakRunnerFileTree',
      expect.stringContaining(`"Path":"/root/${name}"`),
    )
    expect(yakitNotify).toHaveBeenCalledWith('success', 'YakitNotification.createSuccess')
    expect(screen.getByRole('textbox')).toHaveValue('')
  })

  it.each(['join', 'empty', 'reject'])('创建失败提示错误、清空输入且不广播新增事件（%s）', async (failure) => {
    if (failure === 'join') vi.mocked(getPathJoin).mockResolvedValueOnce('')
    if (failure === 'empty') vi.mocked(grpcFetchCreateFile).mockResolvedValueOnce([])
    if (failure === 'reject') vi.mocked(grpcFetchCreateFile).mockRejectedValueOnce(new Error('创建失败'))
    render(<FileTreeSystemItem watchToken="watch" data={{ ...base, name: '', isCreate: true }} setSelected={vi.fn()} />)
    await submit('new')
    expect(yakitNotify).toHaveBeenCalledWith('error', expect.any(String))
    expect(emiter.emit).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('textbox')).toHaveValue('')
  })

  it('重命名文件夹时同步选中子文件的路径并结束编辑', async () => {
    const setSelected = vi.fn()
    render(
      <FileTreeSystemItem
        watchToken="watch"
        data={{ ...base, name: 'old', path: '/root/old', isFolder: true, isRename: true }}
        selected={{ ...base, path: '/root/old/child.txt', name: 'child.txt' }}
        setSelected={setSelected}
      />,
    )
    await submit('new')
    expect(grpcFetchRenameFileTree).toHaveBeenCalledWith('/root/old', 'new', '/root')
    expect(setSelected).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/root/new/child.txt', name: 'child.txt' }),
    )
    expect(emiter.emit).toHaveBeenCalledWith('onRefreshYakRunnerFileTree', expect.stringContaining('"Op":"rename"'))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it.each(['same', 'join', 'empty', 'reject'])('重命名失败回滚节点并结束编辑（%s）', async (failure) => {
    if (failure === 'join') vi.mocked(getPathJoin).mockResolvedValueOnce('')
    if (failure === 'empty') vi.mocked(grpcFetchRenameFileTree).mockResolvedValueOnce([])
    if (failure === 'reject') vi.mocked(grpcFetchRenameFileTree).mockRejectedValueOnce(new Error('重命名失败'))
    const setSelected = vi.fn()
    render(
      <FileTreeSystemItem
        watchToken="watch"
        data={{ ...base, isRename: true }}
        selected={base}
        setSelected={setSelected}
      />,
    )
    await submit(failure === 'same' ? base.name : 'new.txt')
    expect(emiter.emit).toHaveBeenCalledWith(
      'onRefreshYakRunnerFileTree',
      expect.stringContaining('"Op":"renameRollback"'),
    )
    expect(yakitNotify).toHaveBeenCalledWith('error', expect.any(String))
    expect(setSelected).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  describe('右键菜单', () => {
    it('右键应调用 showByRightContext，并带上节点菜单与回调', () => {
      const treeMenuData = vi.fn(() => [{ key: 'custom', label: '自定义' }])
      const handleTreeDropdown = vi.fn()
      render(
        <FileTreeSystemItem
          watchToken="watch"
          data={base}
          setSelected={vi.fn()}
          treeMenuData={treeMenuData}
          handleTreeDropdown={handleTreeDropdown}
        />,
      )

      fireEvent.contextMenu(screen.getByText('old.txt'))

      expect(treeMenuData).toHaveBeenCalledWith(base)
      expect(showByRightContext).toHaveBeenCalledWith(
        expect.objectContaining({
          width: 180,
          data: [{ key: 'custom', label: '自定义' }],
          onClick: expect.any(Function),
        }),
      )

      const menuProps = vi.mocked(showByRightContext).mock.calls[0][0] as unknown as {
        onClick: (info: { key: string }) => void
      }
      menuProps.onClick({ key: 'custom' })
      expect(handleTreeDropdown).toHaveBeenCalledWith(base, 'custom')
    })

    it.each([base, { ...base, name: 'folder', path: '/root/folder', isFolder: true, parent: null }])(
      '唯一根节点 $name 显示移除菜单并传递路径',
      (node) => {
        const onRemoveRoot = vi.fn()
        render(
          <FileTreeSystemItem
            watchToken="watch"
            data={node}
            isOpen
            setSelected={vi.fn()}
            onRemoveRoot={onRemoveRoot}
            removeRootLabel="从工作空间移除"
          />,
        )

        fireEvent.contextMenu(screen.getByText(node.name))
        const menuProps = vi.mocked(showByRightContext).mock.calls.at(-1)?.[0] as unknown as {
          data: { key?: string; isHide?: boolean; label?: React.ReactNode }[]
          onClick: (info: { key: string }) => void
        }
        const removeItem = menuProps.data.find((item) => item.key === 'closeFolder')
        expect(removeItem?.isHide).not.toBe(true)
        expect((removeItem?.label as React.ReactElement<{ children: string }>).props.children).toBe('从工作空间移除')
        menuProps.onClick({ key: 'closeFolder' })
        expect(onRemoveRoot).toHaveBeenCalledWith(node.path)
      },
    )

    it('未传自定义菜单时右键应使用默认菜单项并分发内置动作', () => {
      render(<FileTreeSystemItem watchToken="watch" data={base} setSelected={vi.fn()} />)

      fireEvent.contextMenu(screen.getByText('old.txt'))

      expect(showByRightContext).toHaveBeenCalledTimes(1)
      const menuProps = vi.mocked(showByRightContext).mock.calls[0][0] as unknown as {
        data: Array<{ key?: string }>
        onClick: (info: { key: string }) => void
      }
      expect(menuProps.data.map((item) => item.key).filter(Boolean)).toEqual(
        expect.arrayContaining(['sendToChat', 'path', 'openFolder']),
      )

      menuProps.onClick({ key: 'path' })
      expect(setClipboardText).toHaveBeenCalledWith(base.path)
    })

    it.each([
      [YakitRoute.AI_Agent, true],
      ['ai-session-page', true],
      [YakitRoute.HTTPHacker, false],
      [YakitRoute.AI_REPOSITORY, false],
    ])('页面 %s 的发送到对话菜单和快捷按钮可见性为 %s', (routeKey, visible) => {
      usePageInfo.setState({ currentPageTabRouteKey: routeKey })
      queryPagesDataById.mockImplementation((route, pageId) =>
        route === YakitRoute.AI_Agent && pageId === 'ai-session-page' ? { pageId } : undefined,
      )
      render(<FileTreeSystemItem watchToken="watch" isOpen data={base} setSelected={vi.fn()} />)

      fireEvent.contextMenu(screen.getByText('old.txt'))

      const data = getLastMenuData()
      expect(data.some((item) => item?.key === 'sendToChat')).toBe(visible)
      expect(!!screen.queryByTitle('FileTreeSystemItem.sendToChat')).toBe(visible)
      expect(data[0]?.type).not.toBe('divider')
    })

    it('页面切换后再次打开右键菜单读取当前页面，不保留旧的发送入口', () => {
      render(<FileTreeSystemItem watchToken="watch" isOpen data={{ ...base, depth: 2 }} setSelected={vi.fn()} />)
      const item = screen.getByText('old.txt')
      fireEvent.contextMenu(item)
      expect(getLastMenuData().some((entry) => entry.key === 'sendToChat')).toBe(true)

      act(() => usePageInfo.setState({ currentPageTabRouteKey: YakitRoute.HTTPHacker }))
      expect(screen.queryByTitle('FileTreeSystemItem.sendToChat')).toBeNull()
      fireEvent.contextMenu(item)
      const menu = getLastMenuData()
      expect(menu?.some((entry) => entry?.key === 'sendToChat')).toBe(false)
      expect(menu?.[0]?.key).toBe('path')

      act(() => usePageInfo.setState({ currentPageTabRouteKey: YakitRoute.AI_Agent }))
      expect(screen.getByTitle('FileTreeSystemItem.sendToChat')).toBeInTheDocument()
      fireEvent.contextMenu(item)
      expect(getLastMenuData().some((entry) => entry.key === 'sendToChat')).toBe(true)
    })

    it('isShowRightMenu=false 时右键不应弹出菜单', () => {
      render(<FileTreeSystemItem watchToken="watch" data={base} setSelected={vi.fn()} isShowRightMenu={false} />)

      fireEvent.contextMenu(screen.getByText('old.txt'))

      expect(showByRightContext).not.toHaveBeenCalled()
    })
  })

  describe('CodingDirectoryContext 目录标签与右键菜单', () => {
    const createDirectoryContext = (
      overrides?: Partial<NonNullable<React.ContextType<typeof CodingDirectoryContext>>>,
    ) => ({
      item: vi.fn((path?: string) => ({
        key: 'open-directory',
        label: 'CodingAgent.directory.openWith',
        children: [{ key: 'open-directory:0:vscode', label: 'VS Code', title: path }],
      })),
      open: vi.fn((key: string) => key.startsWith('open-directory:')),
      paths: ['/trees/worktree', '/src/repo'],
      find: vi.fn((path: string) =>
        path === '/trees/worktree'
          ? { path: '/trees/worktree', name: 'repo', kind: 'worktree' as const, tag: '工作树' }
          : undefined,
      ),
      pathLabel: vi.fn(),
      ...overrides,
    })

    it('根目录展示 CodingDirectoryContext 别称和标签，非根目录不展示标签', () => {
      const directories = createDirectoryContext()
      const rootFolder: FileNodeProps = {
        name: 'worktree',
        path: '/trees/worktree',
        parent: null,
        isFolder: true,
        icon: 'folder',
        depth: 1,
      }
      const { rerender } = render(
        <CodingDirectoryContext.Provider value={directories}>
          <FileTreeSystemItem watchToken="watch" isOpen data={rootFolder} setSelected={vi.fn()} />
        </CodingDirectoryContext.Provider>,
      )

      const nameEl = screen.getByText('repo')
      expect(nameEl).toHaveAttribute('title', '/trees/worktree')
      const tagEl = screen.getByText('工作树')
      expect(tagEl).toHaveAttribute('data-kind', 'worktree')
      expect(tagEl).toHaveAttribute('title', '/trees/worktree')

      rerender(
        <CodingDirectoryContext.Provider value={directories}>
          <FileTreeSystemItem watchToken="watch" isOpen data={{ ...rootFolder, depth: 2 }} setSelected={vi.fn()} />
        </CodingDirectoryContext.Provider>,
      )
      expect(screen.getByText('worktree')).toBeInTheDocument()
      expect(screen.queryByText('工作树')).not.toBeInTheDocument()
    })

    it('快照模式下隐藏移除入口，并在文件夹右键菜单的 openFolder 前插入外部打开子菜单并派发 open', () => {
      const directories = createDirectoryContext()
      const folderNode: FileNodeProps = {
        name: 'worktree',
        path: '/trees/worktree',
        parent: null,
        isFolder: true,
        icon: 'folder',
        depth: 1,
      }
      render(
        <CodingDirectoryContext.Provider value={directories}>
          <FileTreeSystemItem watchToken="watch" isOpen data={folderNode} setSelected={vi.fn()} />
        </CodingDirectoryContext.Provider>,
      )

      fireEvent.contextMenu(screen.getByText('repo'))
      expect(directories.item).toHaveBeenCalledWith('/trees/worktree')
      const menuProps = vi.mocked(showByRightContext).mock.lastCall?.[0] as unknown as {
        data: Array<{ key?: string }>
        onClick: (info: { key: string }) => void
      }
      const keys = menuProps.data.map((entry) => entry.key).filter(Boolean)
      expect(keys).not.toContain('closeFolder')
      expect(keys.indexOf('open-directory')).toBeGreaterThanOrEqual(0)
      expect(keys.indexOf('open-directory')).toBe(keys.indexOf('openFolder') - 1)

      menuProps.onClick({ key: 'open-directory:0:vscode' })
      expect(directories.open).toHaveBeenCalledWith('open-directory:0:vscode', '/trees/worktree')
      expect(onOpenLocalFileByPath).not.toHaveBeenCalled()

      menuProps.onClick({ key: 'openFolder' })
      expect(directories.open).toHaveBeenCalledWith('openFolder', '/trees/worktree')
      expect(onOpenLocalFileByPath).toHaveBeenCalledWith('/trees/worktree')
    })

    it('非快照模式保留 closeFolder，文件节点不插入外部打开目录菜单', () => {
      const directories = createDirectoryContext({ paths: undefined })
      render(
        <CodingDirectoryContext.Provider value={directories}>
          <FileTreeSystemItem watchToken="watch" isOpen data={base} setSelected={vi.fn()} />
        </CodingDirectoryContext.Provider>,
      )

      fireEvent.contextMenu(screen.getByText('old.txt'))
      expect(directories.item).not.toHaveBeenCalled()
      const keys = getLastMenuData()
        .map((entry) => entry.key)
        .filter(Boolean)
      expect(keys).toContain('closeFolder')
      expect(keys).not.toContain('open-directory')
    })
  })
})
