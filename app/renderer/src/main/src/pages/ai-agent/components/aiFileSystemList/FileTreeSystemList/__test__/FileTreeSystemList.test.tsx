import type * as Ahooks from 'ahooks'
import type * as Antd from 'antd'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useState, type ComponentProps, type Key } from 'react'
import type { FileNodeProps } from '@/pages/yakRunner/FileTree/FileTreeType'
import FileTreeSystemList from '../FileTreeSystemList'

type MeasuredSize = { width: number; height: number }
type DirectoryTreeCapture = {
  height?: number
  treeData?: FileNodeProps[]
  selectedKeys?: Key[]
}

const { fetchTree, measuredSize, directoryTreeProps } = vi.hoisted(() => {
  Object.defineProperty(window, 'require', {
    configurable: true,
    value: () => ({ ipcRenderer: { invoke: vi.fn() } }),
  })
  const measuredSize: { current: MeasuredSize | undefined } = {
    current: { width: 240, height: 320 },
  }
  const directoryTreeProps: { current: DirectoryTreeCapture | null } = {
    current: null,
  }
  return {
    fetchTree: vi.fn(),
    measuredSize,
    directoryTreeProps,
  }
})

vi.mock('@/pages/yakRunner/utils', () => ({
  getNameByPath: async (path: string) => path.split('/').pop(),
  getPathParent: async (path: string) => path.slice(0, path.lastIndexOf('/')),
  grpcFetchFileTree: fetchTree,
}))
vi.mock('@/utils/duplex/duplex', () => ({ sendDuplexConn: vi.fn() }))
vi.mock('@/utils/eventBus/eventBus', () => ({ default: { on: vi.fn(), off: vi.fn() } }))
vi.mock('@/pages/ai-agent/aiChatWelcome/hooks/useAIChatDrop', () => ({ TREE_DRAG_KEY: 'tree' }))
vi.mock('../../FileTreeSystemItem/FileTreeSystemIem', () => ({
  default: ({ data, onRemoveRoot }: { data: FileNodeProps; onRemoveRoot?: (path: string) => void }) => (
    <span onContextMenu={() => onRemoveRoot?.(data.path)}>{data.name}</span>
  ),
}))
vi.mock('ahooks', async (importOriginal) => {
  const actual = await importOriginal<typeof Ahooks>()
  return {
    ...actual,
    useSize: () => measuredSize.current,
  }
})
vi.mock('antd', async (importOriginal) => {
  const antd = await importOriginal<typeof Antd>()
  const OriginalDirectoryTree = antd.Tree.DirectoryTree
  type DirectoryTreeProps = ComponentProps<typeof OriginalDirectoryTree>
  const DirectoryTree = (props: DirectoryTreeProps) => {
    directoryTreeProps.current = {
      height: typeof props.height === 'number' ? props.height : undefined,
      treeData: props.treeData as FileNodeProps[] | undefined,
      selectedKeys: props.selectedKeys as Key[] | undefined,
    }
    return <OriginalDirectoryTree {...props} />
  }
  const Tree = Object.assign((...args: Parameters<typeof antd.Tree>) => antd.Tree(...args), antd.Tree, {
    DirectoryTree,
  })
  return { ...antd, Tree }
})

const FileTree = ({ searchQuery }: { searchQuery?: string }) => {
  const [selected, setSelected] = useState<FileNodeProps>()
  return (
    <FileTreeSystemList
      path="opened"
      isFolder
      isOpen
      searchQuery={searchQuery}
      selected={selected}
      setSelected={setSelected}
    />
  )
}

/** 经函数读取，避免 `current = null` 后控制流收窄导致 `?.height` 变成 never */
const getDirectoryTreeHeight = (): number | undefined => directoryTreeProps.current?.height

const resetDirectoryTreeCapture = () => {
  directoryTreeProps.current = null
}

const findClickableRoot = () =>
  waitFor(() => {
    const root = screen.getByText('opened')
    expect(getComputedStyle(root).pointerEvents).not.toBe('none')
    return root
  })

it('移除唯一根目录时透传路径和文件树外层元素', async () => {
  fetchTree.mockResolvedValue([])
  const onRemoveRoot = vi.fn()
  const { container } = render(
    <FileTreeSystemList path="opened" isFolder isOpen setSelected={vi.fn()} onRemoveRoot={onRemoveRoot} />,
  )
  fireEvent.contextMenu(await screen.findByText('opened'))
  expect(onRemoveRoot).toHaveBeenCalledWith('opened', container.firstElementChild)
  expect(onRemoveRoot.mock.calls[0][1]).toBe(container.firstElementChild)
})

describe('我打开的文件：文件夹展开', () => {
  it('打开文件树时已有搜索词，后台加载完成后直接显示匹配文件', async () => {
    fetchTree.mockResolvedValue([
      { path: 'opened/query_flows.yak', name: 'query_flows.yak', parent: 'opened', isFolder: false },
      { path: 'opened/hello.md', name: 'hello.md', parent: 'opened', isFolder: false },
    ])

    render(<FileTree searchQuery="s" />)

    expect(await screen.findByText('query_flows.yak')).toBeVisible()
    expect(screen.queryByText('hello.md')).not.toBeInTheDocument()
  })

  it('展开根目录及子目录后显示异步加载的子文件', async () => {
    const user = userEvent.setup()
    fetchTree.mockImplementation(async (path: string) => {
      if (path === 'opened') {
        return [{ path: 'opened/nested', name: 'nested', parent: 'opened', isFolder: true }]
      }
      return [{ path: 'opened/nested/file.txt', name: 'file.txt', parent: path, isFolder: false }]
    })
    render(<FileTree />)
    await user.click(await findClickableRoot())
    await waitFor(() => expect(screen.getByText('nested').closest('.ant-tree-treenode-motion')).toBeNull())
    await user.click(screen.getByText('nested'))
    await waitFor(() =>
      expect(screen.getByText('nested').closest('[role="treeitem"]')).toHaveAttribute('aria-expanded', 'true'),
    )
    await waitFor(() => expect(screen.getByText('file.txt')).toBeVisible())
    expect(fetchTree).toHaveBeenCalledWith('opened/nested')
  })

  it('目录节点 treeData 为 selectable: false，文件节点不强制设置', async () => {
    fetchTree.mockImplementation(async (path: string) => {
      if (path === 'opened') {
        return [
          { path: 'opened/nested', name: 'nested', parent: 'opened', isFolder: true },
          { path: 'opened/a.txt', name: 'a.txt', parent: 'opened', isFolder: false },
        ]
      }
      return []
    })
    const user = userEvent.setup()
    render(<FileTree />)
    const root = await findClickableRoot()
    expect(directoryTreeProps.current?.treeData?.[0]).toMatchObject({
      path: 'opened',
      selectable: false,
    })
    await user.click(root)
    await waitFor(() => expect(screen.getByText('a.txt')).toBeVisible())
    const children = directoryTreeProps.current?.treeData?.[0]?.children ?? []
    expect(children.find((c) => c.path === 'opened/nested')).toMatchObject({ selectable: false })
    expect(children.find((c) => c.path === 'opened/a.txt')?.selectable).toBeUndefined()
  })

  it('按文件名筛选已加载的子节点，并在清空搜索后恢复文件树', async () => {
    fetchTree.mockImplementation(async (path: string) => {
      if (path === 'opened') {
        return [{ path: 'opened/nested', name: 'nested', parent: path, isFolder: true }]
      }
      return [
        { path: 'opened/nested/Query_flows.yak', name: 'Query_flows.yak', parent: path, isFolder: false },
        { path: 'opened/nested/hello.md', name: 'hello.md', parent: path, isFolder: false },
      ]
    })
    const user = userEvent.setup()
    const { rerender } = render(<FileTree />)
    await user.click(await findClickableRoot())
    await waitFor(() => expect(screen.getByText('nested').closest('.ant-tree-treenode-motion')).toBeNull())
    await user.click(screen.getByText('nested'))
    expect(await screen.findByText('hello.md')).toBeVisible()
    await user.click(screen.getByText('nested'))
    await waitFor(() => expect(screen.queryByText('hello.md')).not.toBeInTheDocument())
    fetchTree.mockClear()

    rerender(<FileTree searchQuery="query" />)
    expect(await screen.findByText('Query_flows.yak')).toBeVisible()
    expect(screen.getByText('opened')).toBeVisible()
    expect(screen.getByText('nested')).toBeVisible()
    expect(screen.queryByText('hello.md')).not.toBeInTheDocument()
    expect(fetchTree).not.toHaveBeenCalled()

    rerender(<FileTree />)
    await waitFor(() => expect(screen.queryByText('Query_flows.yak')).not.toBeInTheDocument())
    await user.click(screen.getByText('nested'))
    expect(await screen.findByText('hello.md')).toBeVisible()
  })
})

describe('fillHeight 虚拟滚动', () => {
  it('开启 fillHeight 时把测量高度传给 DirectoryTree', async () => {
    measuredSize.current = { width: 240, height: 320 }
    resetDirectoryTreeCapture()
    fetchTree.mockResolvedValue([])

    render(<FileTreeSystemList path="opened" isFolder fillHeight selected={undefined} setSelected={vi.fn()} />)
    await screen.findByText('opened')

    expect(getDirectoryTreeHeight()).toBe(320)
  })

  it('未开启 fillHeight 时 DirectoryTree 不设置 height', async () => {
    measuredSize.current = { width: 240, height: 320 }
    resetDirectoryTreeCapture()
    fetchTree.mockResolvedValue([])

    render(<FileTreeSystemList path="opened" isFolder fillHeight={false} selected={undefined} setSelected={vi.fn()} />)
    await screen.findByText('opened')

    expect(getDirectoryTreeHeight()).toBeUndefined()
  })

  it('开启 fillHeight 但尚未测到高度时 DirectoryTree 不设置 height', async () => {
    measuredSize.current = undefined
    resetDirectoryTreeCapture()
    fetchTree.mockResolvedValue([])

    render(<FileTreeSystemList path="opened" isFolder fillHeight selected={undefined} setSelected={vi.fn()} />)
    await screen.findByText('opened')

    expect(getDirectoryTreeHeight()).toBeUndefined()
  })
})
