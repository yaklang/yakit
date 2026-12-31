import { act, fireEvent, render, screen } from '@testing-library/react'
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { YakitRoute } from '@/enums/yakitRoute'
import type * as SplitViewModule from '@/pages/yakRunner/SplitView/SplitView'
import type { SplitViewProp } from '@/pages/yakRunner/SplitView/SplitViewType'
import { usePageInfo } from '@/store/pageInfo'
import type { PageNodeItemProps } from '@/store/pageInfo'
import emiter from '@/utils/eventBus/eventBus'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import type { AISession } from '../../type/aiChat'
import { AITabsEnum } from '../../defaultConstant'
import { removeFromCurrentWorkspace } from '../workspaceSelection'
import { setCurrentWorkspace } from '../currentWorkspace'
import { UNBOUND_WORKSPACE } from '../defaultWorkspace'
import AIWorkspace from '../AIWorkspace'
import { useRegisterCodingSidebar } from '../../coding/sidebar'
import AIAgentContext from '../../useContext/AIAgentContext'

const lifecycle = vi.hoisted(() => ({
  fileTreeMounts: 0,
  fileTreeUnmounts: 0,
  sessionSpaceMounts: 0,
  sessionSpaceUnmounts: 0,
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../aiChatWelcome/AIChatWelcomeSideSetting', () => ({
  SideSettingButton: () => <button type="button">pin</button>,
}))
vi.mock('@/pages/yakRunner/SplitView/SplitView', async (importOriginal) => {
  const { SplitView } = await importOriginal<typeof SplitViewModule>()
  return {
    SplitView: (props: SplitViewProp) => (
      <div data-testid="workspace-split" data-default-sizes={JSON.stringify(props.defaultSizes)}>
        <SplitView {...props} />
      </div>
    ),
  }
})
vi.mock('../../aiChatWelcome/FileTreeDrop/FileTreeDrop', () => ({
  default: ({ children }: { children: (value: { setDragSource: () => void }) => ReactNode }) =>
    children({ setDragSource: vi.fn() }),
}))
vi.mock('../../components/aiFileSystemList/FileTreeSystemListWrapper/FileTreeSystemListWrapper', () => ({
  default: function MockFileTreeSystemListWrapper({
    title,
    expanded = true,
    onExpandedChange,
    path,
    onRemoveRoot,
    onTitleSearch,
    addedFilePaths,
    onRemoveAddedFile,
    setSelected,
  }: {
    title: string
    expanded?: boolean
    onExpandedChange?: (expanded: boolean) => void
    path?: string[]
    onRemoveRoot?: (path: string, element: HTMLDivElement) => void
    onTitleSearch?: () => void
    addedFilePaths?: string[]
    onRemoveAddedFile?: (path: string) => void
    setSelected?: (node: { parent: null; name: string; path: string; isFolder: boolean; icon: string }) => void
  }) {
    useEffect(() => {
      lifecycle.fileTreeMounts += 1
      return () => {
        lifecycle.fileTreeUnmounts += 1
      }
    }, [])
    return (
      <div onContextMenu={(event) => onRemoveRoot?.('/tmp', event.currentTarget)}>
        {title}
        <button type="button" aria-expanded={expanded} onClick={() => onExpandedChange?.(!expanded)}>
          toggle-files
        </button>
        <div data-testid="roots">{path?.join(',')}</div>
        <div data-testid="added-files">{(addedFilePaths ?? []).join(',')}</div>
        <button
          type="button"
          onClick={() => setSelected?.({ parent: null, name: 'a.ts', path: '/tmp/a.ts', isFolder: false, icon: '' })}
        >
          open-file
        </button>
        {addedFilePaths?.[0] && (
          <button type="button" onClick={() => onRemoveAddedFile?.(addedFilePaths[0])}>
            remove-file
          </button>
        )}
        {onTitleSearch && (
          <button type="button" onClick={onTitleSearch}>
            title-search
          </button>
        )}
      </div>
    )
  },
}))
vi.mock('../../aiChatWelcome/FileTreeList/FileTreeSearchView/FileTreeSearchView', () => ({
  default: ({
    active,
    scopePreset,
    scopePathPreset,
  }: {
    active?: boolean
    scopePreset?: string
    scopePathPreset?: string
  }) => (
    <div
      data-testid="workspace-search"
      data-active={String(!!active)}
      data-scope={scopePreset ?? ''}
      data-path={scopePathPreset ?? ''}
    />
  ),
}))
vi.mock('../workspaceSelection', () => ({
  useWorkspaceDirectories: (snapshot?: string[]) => snapshot || ['/tmp'],
  addToCurrentWorkspace: vi.fn(),
  appendWorkspaceDirectories: (current: string[], incoming: string[]) => [
    ...current,
    ...incoming.filter((path) => !current.includes(path)),
  ],
  removeFromCurrentWorkspace: vi.fn(),
  setCurrentWorkspace: vi.fn(),
  setWorkspaceNames: vi.fn(),
  getCurrentWorkspace: () => undefined,
  subscribeCurrentWorkspace: () => () => {},
}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => ({}),
  useCurrentRawData: () => ({ draftMaterials: { files: [] } }),
}))
vi.mock('zustand', async (importOriginal) => {
  // zustand 导出庞大且此处整体 spread，模块类型无法用 import type 描述，显式豁免。
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  const actual = await importOriginal<typeof import('zustand')>()
  return {
    ...actual,
    useStore: (
      store: { getState?: () => unknown; subscribe?: (listener: () => void) => () => void },
      selector?: (state: unknown) => unknown,
    ) => {
      const [, setTick] = useState(0)
      useEffect(() => {
        if (typeof store?.subscribe !== 'function') return
        return store.subscribe(() => setTick((value) => value + 1))
      }, [store])
      const state = typeof store?.getState === 'function' ? store.getState() : new Map()
      return selector ? selector(state) : state
    },
  }
})
vi.mock('../SessionSpace/SessionSpace', () => ({
  default: function MockSessionSpace() {
    useEffect(() => {
      lifecycle.sessionSpaceMounts += 1
      return () => {
        lifecycle.sessionSpaceUnmounts += 1
      }
    }, [])
    return <div>Session</div>
  },
}))

const showSession = (pageId: string, sessionId: string) => {
  usePageInfo.getState().addPagesDataCache(YakitRoute.AI_Agent, {
    id: pageId,
    pageId,
    routeKey: YakitRoute.AI_Agent,
    pageName: pageId,
    pageGroupId: '0',
    sortFieId: 1,
    pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: sessionId } as AISession } },
  } as PageNodeItemProps)
}

const bindWorkspace = () => setCurrentWorkspace({ id: '11', name: 'Yak 联调开发', directories: ['/tmp'] })

beforeEach(() => {
  lifecycle.fileTreeMounts = 0
  lifecycle.fileTreeUnmounts = 0
  lifecycle.sessionSpaceMounts = 0
  lifecycle.sessionSpaceUnmounts = 0
  vi.mocked(removeFromCurrentWorkspace).mockReset()
  usePageInfo.getState().clearAllData()
  usePageInfo.getState().setCurrentPageTabRouteKey(YakitRoute.AI_Agent)
  showSession('page-a', 'session-1')
  usePageInfo.getState().setCurrentSelectPageId(YakitRoute.AI_Agent, 'page-a')
  setCurrentWorkspace(UNBOUND_WORKSPACE)
})

afterEach(() => {
  vi.unstubAllGlobals()
  usePageInfo.getState().clearAllData()
  setCurrentWorkspace(undefined)
  globalSessionEngine.updateDraftMaterials('session-1', 'files', [])
  globalSessionEngine.updateDraftMaterials('session-2', 'files', [])
})

describe('AIWorkspace', () => {
  it('独立侧栏随当前页签切换编程项目，安全页保留工作区，卸载后清除项目', () => {
    const CodingPage = () => {
      const { store, dispatcher } = useContext(AIAgentContext)
      useRegisterCodingSidebar(
        'page-b',
        {
          ...store,
          activeChat: { SessionID: 'session-2' } as AISession,
          setting: {
            ...store.setting,
            AgentMode: 'coding',
            CodingWorkspaceID: '11',
            CodingWorktreeID: 'checkout',
            CodingSourceRoots: ['/front', '/back'],
            CodingWorkspaceRoots: ['/checkout', '/back'],
          },
        },
        dispatcher,
      )
      return null
    }
    showSession('page-b', 'session-2')
    bindWorkspace()
    const page = render(<CodingPage />)
    render(<AIWorkspace />)
    expect(screen.getByText('Session')).toBeInTheDocument()
    act(() => usePageInfo.getState().setCurrentSelectPageId(YakitRoute.AI_Agent, 'page-b'))
    expect(screen.getByTestId('roots')).toHaveTextContent('/checkout,/front,/back')
    expect(screen.getByTestId('workspace-split')).toBeInTheDocument()
    act(() => usePageInfo.getState().setCurrentSelectPageId(YakitRoute.AI_Agent, 'page-a'))
    expect(screen.getByTestId('workspace-split')).toBeInTheDocument()
    act(() => usePageInfo.getState().setCurrentSelectPageId(YakitRoute.AI_Agent, 'page-b'))
    page.unmount()
    expect(screen.getByText('Session')).toBeInTheDocument()
    expect(screen.getByTestId('roots')).toHaveTextContent('/tmp')
    expect(lifecycle).toEqual({
      fileTreeMounts: 1,
      fileTreeUnmounts: 0,
      sessionSpaceMounts: 1,
      sessionSpaceUnmounts: 0,
    })
  })

  it('未绑定工作区展示新建入口和会话，不展示文件系统', () => {
    render(<AIWorkspace />)
    expect(screen.getByRole('button', { name: 'AIWorkspace.unboundName' })).toBeInTheDocument()
    expect(screen.getByText('AIWorkspace.unboundCreateHint')).toBeInTheDocument()
    expect(screen.getByText('AIWorkspace.unboundDropHint')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AIWorkspace.addWorkspace' })).toBeInTheDocument()
    expect(screen.queryByText('FileTreeSystem.fileSystem')).not.toBeInTheDocument()
    expect(screen.queryByTestId('workspace-split')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIWorkspace.collapseSessions' })).toBeNull()
    expect(screen.getByText('Session')).toBeInTheDocument()
  })

  it.each(['AIWorkspace.unboundDropHint', 'AIWorkspace.unboundCreateHint'])('点击 %s 打开创建表单', async (name) => {
    render(<AIWorkspace />)
    fireEvent.click(screen.getByText(name))
    expect(await screen.findByRole('button', { name: 'AIWorkspace.create' })).toBeInTheDocument()
  })

  it('拖入文件夹后打开创建表单并预填目录', async () => {
    const invoke = vi.fn().mockResolvedValue(true)
    const originalRequire = Object.getOwnPropertyDescriptor(window, 'require')
    Object.defineProperty(window, 'require', {
      configurable: true,
      value: () => ({ ipcRenderer: { invoke } }),
    })
    try {
      render(<AIWorkspace />)
      const zone = screen.getByRole('button', { name: 'AIWorkspace.addWorkspace' })
      fireEvent.dragEnter(zone, { dataTransfer: { types: ['Files'] } })
      expect(zone).toHaveAttribute('data-dragging', 'true')
      fireEvent.drop(zone, {
        dataTransfer: {
          types: ['Files'],
          files: [Object.assign(new File([], 'workspace'), { path: '/workspace' })],
        },
      })
      expect(zone).toHaveAttribute('data-dragging', 'false')
      expect(await screen.findByText('/workspace')).toBeInTheDocument()
      expect(invoke).toHaveBeenCalledWith('fetch-file-is-dir-by-path', '/workspace')
    } finally {
      if (originalRequire) Object.defineProperty(window, 'require', originalRequire)
      else Reflect.deleteProperty(window, 'require')
    }
  })

  it('绑定工作区上半区渲染文件系统，下半区为会话', () => {
    bindWorkspace()
    render(<AIWorkspace />)
    expect(screen.getByText('FileTreeSystem.fileSystem')).toBeInTheDocument()
    expect(screen.getByText('Session')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-split')).toHaveAttribute('data-default-sizes', JSON.stringify([0.7, 1.3]))
  })

  it('收起文件系统时会话上移，切换收起会话时文件系统自动展开', () => {
    bindWorkspace()
    render(<AIWorkspace />)
    const files = screen.getByRole('button', { name: 'toggle-files' })
    const session = screen.getByText('Session')
    const collapseSessions = screen.getByRole('button', { name: 'AIWorkspace.collapseSessions' })
    fireEvent.click(files)
    expect(files).toHaveAttribute('aria-expanded', 'false')
    expect(collapseSessions.style.top).toBe('44px')
    expect(session.parentElement!.style.height).toBe('calc(100% - 44px)')
    fireEvent.click(collapseSessions)
    expect(files).toHaveAttribute('aria-expanded', 'true')
    expect(session).not.toBeVisible()
    fireEvent.click(files)
    expect(session).toBeVisible()
    expect(screen.getByText('Session')).toBe(session)
  })

  it('收起会话后文件系统保持可见，展开复用原会话面板', () => {
    bindWorkspace()
    render(<AIWorkspace />)
    const session = screen.getByText('Session')
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.collapseSessions' }))
    expect(session).not.toBeVisible()
    expect(screen.getByText('FileTreeSystem.fileSystem')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.expandSessions' }))
    expect(screen.getByText('Session')).toBe(session)
    expect(session).toBeVisible()
  })

  it.each(['不支持动画', '偏好减少动态效果'])('%s 时直接移除目录', (scenario) => {
    bindWorkspace()
    render(<AIWorkspace />)
    const root = screen.getByText('FileTreeSystem.fileSystem')
    const animate = vi.fn()
    const reduced = scenario === '偏好减少动态效果'
    Object.defineProperty(root, 'animate', { value: reduced ? animate : undefined })
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: reduced && query === '(prefers-reduced-motion: reduce)',
    }))
    fireEvent.contextMenu(root)
    expect(animate).not.toHaveBeenCalled()
    expect(removeFromCurrentWorkspace).toHaveBeenCalledWith('/tmp')
  })

  it.each(['完成', '取消'])('动画%s 后移除成功时不恢复目录', async (state) => {
    bindWorkspace()
    render(<AIWorkspace />)
    const root = screen.getByText('FileTreeSystem.fileSystem')
    const cancel = vi.fn()
    const finished = state === '完成' ? Promise.resolve() : Promise.reject(new DOMException('cancelled', 'AbortError'))
    root.animate = vi.fn().mockReturnValue({ finished, cancel })
    vi.mocked(removeFromCurrentWorkspace).mockImplementationOnce(async () => {
      setCurrentWorkspace({ id: '11', name: 'Yak', directories: [] })
    })
    await act(async () => {
      fireEvent.contextMenu(root)
    })
    expect(removeFromCurrentWorkspace).toHaveBeenCalledWith('/tmp')
    expect(cancel).not.toHaveBeenCalled()
  })

  it('动画期间切换工作空间时恢复显示且不移除同名目录', async () => {
    bindWorkspace()
    render(<AIWorkspace />)
    const root = screen.getByText('FileTreeSystem.fileSystem')
    const cancel = vi.fn()
    let finish!: () => void
    const finished = new Promise<void>((resolve) => {
      finish = resolve
    })
    root.animate = vi.fn().mockReturnValue({ finished, cancel })
    fireEvent.contextMenu(root)
    await act(async () => {
      setCurrentWorkspace({ id: '22', name: 'Other', directories: ['/tmp'] })
      finish()
    })
    expect(removeFromCurrentWorkspace).not.toHaveBeenCalled()
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('最后一个目录淡出后再移除，写入未生效时恢复显示', async () => {
    bindWorkspace()
    render(<AIWorkspace />)
    const root = screen.getByText('FileTreeSystem.fileSystem')
    const cancel = vi.fn()
    root.animate = vi.fn().mockReturnValue({ finished: Promise.resolve(), cancel })
    fireEvent.contextMenu(root)
    expect(root.animate).toHaveBeenCalledOnce()
    expect(removeFromCurrentWorkspace).not.toHaveBeenCalled()
    await act(async () => {})
    expect(removeFromCurrentWorkspace).toHaveBeenCalledWith('/tmp')
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('无路径时为文件系统标题和上传区预留 164px，添加首个路径后上下比例为 0.7:1.3', () => {
    setCurrentWorkspace({ id: '11', name: 'Yak', directories: [] })
    render(<AIWorkspace />)
    expect(screen.getByTestId('workspace-split')).toHaveAttribute(
      'data-default-sizes',
      JSON.stringify([164, undefined]),
    )
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.collapseSessions' }))
    act(() => bindWorkspace())
    expect(screen.getByTestId('workspace-split')).toHaveAttribute('data-default-sizes', JSON.stringify([0.7, 1.3]))
    expect(screen.getByText('Session')).not.toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.expandSessions' }))
    expect(screen.getByText('Session')).toBeVisible()
  })

  it('标题搜索把整个侧栏翻到内容搜索，关闭后回到工作空间', () => {
    bindWorkspace()
    render(<AIWorkspace />)
    fireEvent.click(screen.getByRole('button', { name: 'title-search' }))
    expect(screen.getByTestId('ai-workspace-view-track')).toHaveAttribute('data-show-second', 'true')
    expect(screen.getByTestId('workspace-search')).toHaveAttribute('data-active', 'true')
    expect(screen.getByTestId('workspace-search')).toHaveAttribute('data-scope', 'all')
    expect(screen.queryByRole('button', { name: 'title-search' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.close' }))
    expect(screen.getByTestId('ai-workspace-view-track')).toHaveAttribute('data-show-second', 'false')
    expect(screen.getByRole('button', { name: 'title-search' })).toBeInTheDocument()
  })

  it('当前页点击文件直接打开预览，非 AI 页先切回 AI 页', () => {
    bindWorkspace()
    render(<AIWorkspace />)
    const emit = vi.spyOn(emiter, 'emit')
    fireEvent.click(screen.getByRole('button', { name: 'open-file' }))
    expect(emit).toHaveBeenCalledWith(
      'switchAIActTab',
      JSON.stringify({ key: AITabsEnum.File_Preview, value: '/tmp/a.ts' }),
    )

    emit.mockClear()
    act(() => usePageInfo.getState().setCurrentPageTabRouteKey(YakitRoute.AI_REPOSITORY))
    fireEvent.click(screen.getByRole('button', { name: 'open-file' }))
    expect(emit).toHaveBeenCalledWith('switchMenuItem', JSON.stringify({ route: YakitRoute.AI_Agent }))
    expect(emit.mock.calls.some(([event]) => event === 'switchAIActTab')).toBe(false)
    emit.mockRestore()
  })

  it('切换页签后展示该页签的草稿附件，移除时带上当前会话', () => {
    globalSessionEngine.updateDraftMaterials('session-1', 'files', [{ path: 'a.txt', isFolder: false }])
    globalSessionEngine.updateDraftMaterials('session-2', 'files', [{ path: 'b.txt', isFolder: false }])
    showSession('page-b', 'session-2')
    bindWorkspace()
    render(<AIWorkspace />)
    expect(screen.getByTestId('added-files')).toHaveTextContent('a.txt')

    act(() => usePageInfo.getState().setCurrentSelectPageId(YakitRoute.AI_Agent, 'page-b'))
    expect(screen.getByTestId('added-files')).toHaveTextContent('b.txt')
    const emit = vi.spyOn(emiter, 'emit')
    fireEvent.click(screen.getByRole('button', { name: 'remove-file' }))
    expect(emit).toHaveBeenCalledWith('removeAIFileMaterial', JSON.stringify({ sessionId: 'session-2', path: 'b.txt' }))
    emit.mockRestore()
  })

  it('draftMaterialsUpdate 变化后刷新已添加文件', () => {
    globalSessionEngine.updateDraftMaterials('session-1', 'files', [{ path: 'a.txt', isFolder: false }])
    bindWorkspace()
    render(<AIWorkspace />)
    expect(screen.getByTestId('added-files')).toHaveTextContent('a.txt')
    act(() => {
      globalSessionEngine.updateDraftMaterials('session-1', 'files', [{ path: 'b.txt', isFolder: false }])
    })
    expect(screen.getByTestId('added-files')).toHaveTextContent('b.txt')
    act(() => {
      globalSessionEngine.updateDraftMaterials('session-1', 'files', [])
    })
  })
})
