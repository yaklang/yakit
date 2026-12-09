import { act, fireEvent, render, screen } from '@testing-library/react'
import { useEffect, useState, type ReactNode } from 'react'
import { createStore } from 'zustand/vanilla'
import { describe, expect, it, vi } from 'vitest'
import AIWorkspace from '../AIWorkspace'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'

const { preview } = vi.hoisted(() => ({ preview: vi.fn() }))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../aiChatWelcome/AIChatWelcomeSideSetting', () => ({
  SideSettingButton: () => <button type="button">pin</button>,
}))
vi.mock('@/pages/yakRunner/SplitView/SplitView', () => ({
  SplitView: ({
    elements,
    defaultSizes,
  }: {
    elements: { element: ReactNode }[]
    defaultSizes?: (number | undefined)[]
  }) => (
    <div data-testid="workspace-split" data-default-sizes={JSON.stringify(defaultSizes)}>
      {elements.map((item, index) => (
        <div key={index}>{item.element}</div>
      ))}
    </div>
  ),
}))
vi.mock('../../aiChatWelcome/FileTreeDrop/FileTreeDrop', () => ({
  default: ({ children }: { children: (value: { setDragSource: () => void }) => ReactNode }) =>
    children({ setDragSource: vi.fn() }),
}))
vi.mock('../../components/aiFileSystemList/FileTreeSystemListWrapper/FileTreeSystemListWrapper', () => ({
  default: ({
    title,
    onTitleSearch,
    addedFilePaths,
    setSelected,
  }: {
    title: string
    onTitleSearch?: () => void
    addedFilePaths?: string[]
    setSelected?: (node: { parent: null; name: string; path: string; isFolder: boolean; icon: string }) => void
  }) => (
    <div>
      {title}
      <div data-testid="added-files">{(addedFilePaths ?? []).join(',')}</div>
      <button
        type="button"
        onClick={() => setSelected?.({ parent: null, name: 'a.ts', path: '/tmp/a.ts', isFolder: false, icon: '' })}
      >
        open-file
      </button>
      {onTitleSearch && (
        <button type="button" onClick={onTitleSearch}>
          title-search
        </button>
      )}
    </div>
  ),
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
  useWorkspaceDirectories: () => [],
  addToCurrentWorkspace: vi.fn(),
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
const emptyRenderStore = createStore(() => ({ draftMaterialsUpdate: 0, grpcFolders: [] as { path: string }[] }))
vi.mock('../../hooks/useSidebarSession', () => ({
  useSidebarSession: () => {
    const sessionId = 'session-1'
    const sessionStore = globalSessionEngine.sessionStores.getState().get(sessionId)
    return {
      currentTab: { routeKey: 'ai-agent', pageId: 'ai-agent', sessionId },
      pageId: 'ai-agent',
      sessionId,
      sessionStore,
      renderStore: sessionStore?.renderStore ?? emptyRenderStore,
    }
  },
}))
vi.mock('../../aiChatWelcome/FileTreeList/sidebarFilePreview', () => ({
  openSidebarFilePreview: (...args: unknown[]) => preview(...args),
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
  default: () => <div>Session</div>,
}))

describe('AIWorkspace', () => {
  it('上半区直接渲染用户打开的文件夹，下半区为会话', () => {
    render(<AIWorkspace />)
    expect(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' })).toBeInTheDocument()
    expect(screen.getByText('FileTreeSystem.fileSystem')).toBeInTheDocument()
    expect(screen.getByText('Session')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-split')).toHaveAttribute('data-default-sizes', JSON.stringify([1, 3]))
  })

  it('标题搜索把整个侧栏翻到内容搜索，关闭后回到工作空间', () => {
    render(<AIWorkspace />)
    fireEvent.click(screen.getByRole('button', { name: 'title-search' }))
    expect(screen.getByTestId('ai-workspace-view-track')).toHaveAttribute('data-show-second', 'true')
    expect(screen.getByTestId('workspace-search')).toHaveAttribute('data-active', 'true')
    expect(screen.getByTestId('workspace-search')).toHaveAttribute('data-scope', 'all')
    expect(screen.queryByRole('button', { name: 'AIWorkspace.selectPlaceholder' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.close' }))
    expect(screen.getByTestId('ai-workspace-view-track')).toHaveAttribute('data-show-second', 'false')
    expect(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' })).toBeInTheDocument()
  })

  it('点击文件走侧栏预览入口', () => {
    render(<AIWorkspace />)
    fireEvent.click(screen.getByRole('button', { name: 'open-file' }))
    expect(preview).toHaveBeenCalledWith('/tmp/a.ts')
  })

  it('draftMaterialsUpdate 变化后刷新已添加文件', () => {
    globalSessionEngine.updateDraftMaterials('session-1', 'files', [{ path: 'a.txt', isFolder: false }])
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
