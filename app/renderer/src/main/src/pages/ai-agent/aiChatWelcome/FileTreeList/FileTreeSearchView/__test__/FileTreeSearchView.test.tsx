import { create } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { previewOpenFilesStore } from '../../store/usePreviewOpenFiles'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FileTreeSearchScope } from '../constants'

const { invoke, emit, aiPaths, openedPaths, setSearchResponse, pendingSearches, setHoldSearch } = vi.hoisted(() => {
  const pathRelation = (pathA: string, pathB: string) => {
    const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
    const a = norm(pathA)
    const b = norm(pathB)
    if (a === b) return 0
    if (b.startsWith(`${a}/`)) return 1
    if (a.startsWith(`${b}/`)) return 2
    return 3
  }
  const defaultSearchResponse = {
    Resources: [
      {
        ResourceType: '',
        VerboseType: '',
        ResourceName: 'demo.txt',
        VerboseName: 'demo.txt [10B]',
        Size: 10,
        SizeVerbose: '10B',
        ModifiedTimestamp: 0,
        Path: 'ai-output/demo.txt',
        YakURLVerbose: '',
        Url: null,
        HaveChildrenNodes: false,
        Extra: [
          {
            Key: 'search_result',
            Value: JSON.stringify({
              match_count: 3,
              results: [
                {
                  line: 3,
                  text: 'hello world foo',
                  matches: [
                    { start_column: 1, end_column: 6 },
                    { start_column: 13, end_column: 16 },
                  ],
                },
                { line: 9, text: 'foo bar', matches: [{ start_column: 1, end_column: 4 }] },
              ],
            }),
          },
        ],
      },
    ],
  }
  let searchResponse: { Resources: unknown[] } = defaultSearchResponse
  let holdSearch = false
  const pendingSearches: Array<(value: { Resources: unknown[] }) => void> = []
  const setSearchResponse = (next: { Resources: unknown[] }) => {
    searchResponse = next
  }
  type InvokeParams =
    | { pathA?: string; pathB?: string }
    | {
        Method?: string
        Url?: { Schema?: string; Path?: string; Query?: { Key: string; Value: string }[] }
      }

  const invoke = vi.fn(async (channel: string, params?: InvokeParams) => {
    if (channel === 'fetch-path-contains-relation') {
      const relationParams = params as { pathA?: string; pathB?: string } | undefined
      return pathRelation(relationParams?.pathA || '', relationParams?.pathB || '')
    }
    if (holdSearch && channel === 'RequestYakURL') {
      return new Promise<{ Resources: unknown[] }>((resolve) => {
        pendingSearches.push(resolve)
      })
    }
    return searchResponse
  })
  Object.defineProperty(window, 'require', {
    configurable: true,
    value: () => ({ ipcRenderer: { invoke } }),
  })
  return {
    invoke,
    emit: vi.fn(),
    aiPaths: [{ path: 'ai-output', isFolder: true }],
    openedPaths: [{ path: 'opened-file.txt', isFolder: false }],
    pendingSearches,
    setHoldSearch: (next: boolean) => {
      holdSearch = next
    },
    setSearchResponse: (next?: { Resources: unknown[] }) => setSearchResponse(next ?? defaultSearchResponse),
  }
})

type RequestYakURLParams = {
  Method?: string
  Url?: { Schema?: string; Path?: string; Query?: { Key: string; Value: string }[] }
}

const getRequestYakURLParams = (calls: unknown[][]) =>
  calls.filter((call) => call[0] === 'RequestYakURL').map((call) => call[1] as RequestYakURLParams | undefined)

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string, options?: { count?: number }) => (options ? `${key}:${options.count}` : key),
  }),
}))
const pages = create(() => ({
  currentPageTabRouteKey: 'ai-agent',
  selectedPageId: 'ai-agent-first',
  getCurrentSelectPageId: () => pages.getState().selectedPageId,
  queryPagesDataById: (_route: string, pageId: string) =>
    pageId.startsWith('ai-agent-')
      ? {
          route: 'ai-agent',
          pageParamsInfo: {
            aiAgentPageInfo: { session: { SessionID: pageId === 'ai-agent-second' ? 'second' : 'first' } },
          },
        }
      : undefined,
}))
const firstStore = createStore(() => ({ grpcFolders: aiPaths }))
const secondStore = createStore(() => ({ grpcFolders: [{ path: 'second/report.md', isFolder: false }] }))

const sessionStores = createStore(
  () =>
    new Map([
      ['first', { renderStore: firstStore }],
      ['second', { renderStore: secondStore }],
    ]),
)
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: {
    sessionStores,
  },
}))
vi.mock('@/store/pageInfo', () => ({ usePageInfo: pages }))
vi.mock('@/utils/eventBus/eventBus', () => ({ default: { emit } }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/i18n/i18n', () => ({
  default: {
    getFixedT: () => (key: string, options?: { count?: number }) => (options ? `${key}:${options.count}` : key),
  },
}))
vi.mock('../../../../aiWorkspace/workspaceSelection', () => ({
  useWorkspaceDirectories: () => openedPaths,
}))

vi.mock('@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu', () => ({
  YakitDropdownMenu: ({
    menu,
    children,
  }: {
    menu: {
      data?: { key: string; label: string; children?: { key: string; label: string }[] }[]
      onClick?: (info: { key: string }) => void
    }
    children?: React.ReactNode
  }) => (
    <div data-testid="file-tree-search-scope-dropdown">
      {children}
      <ul data-testid="file-tree-search-scope-menu">
        {(menu.data || []).map((item) => (
          <li key={item.key}>
            <button type="button" onClick={() => menu.onClick?.({ key: item.key })}>
              {item.label}
            </button>
            {item.children?.length ? (
              <ul data-testid={`file-tree-search-scope-submenu-${item.key}`}>
                {item.children.map((child) => (
                  <li key={child.key}>
                    <button type="button" onClick={() => menu.onClick?.({ key: child.key })}>
                      {child.label}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  ),
}))

/** 避开 YakitCombinationSearch 非法 calc 在 jsdom 下抛错；只保留搜索栏交互契约 */
vi.mock('@/components/YakitCombinationSearch/YakitCombinationSearch', () => ({
  YakitCombinationSearch: (props: {
    valueBeforeOption?: string | number
    addonBeforeOption?: { label: string; value: string | number }[]
    onSelectBeforeOption?: (value: string) => void
    inputSearchModuleTypeProps?: {
      value?: string
      onChange?: (e: { target: { value: string } }) => void
      onSearch?: (value: string) => void
    }
  }) => {
    const options = props.addonBeforeOption || []
    const selected = options.find((item) => String(item.value) === String(props.valueBeforeOption))?.label || ''
    const keyword = props.inputSearchModuleTypeProps?.value ?? ''
    return (
      <div data-testid="file-tree-search-combination-mock">
        <select
          data-testid="file-tree-search-type"
          title={selected}
          value={props.valueBeforeOption}
          onChange={(e) => props.onSelectBeforeOption?.(e.target.value)}
        >
          {options.map((item) => (
            <option key={String(item.value)} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={keyword}
          onChange={(e) => props.inputSearchModuleTypeProps?.onChange?.({ target: { value: e.target.value } })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              props.inputSearchModuleTypeProps?.onSearch?.((e.currentTarget as HTMLInputElement).value)
            }
          }}
        />
      </div>
    )
  },
}))

const searchByEnter = (keyword: string) => {
  const input = screen.getByRole('searchbox')
  fireEvent.change(input, { target: { value: keyword } })
  fireEvent.keyDown(input, { key: 'Enter' })
}

const selectScope = (label: string) => {
  fireEvent.click(within(screen.getByTestId('file-tree-search-scope-menu')).getByText(label))
}

const { default: FileTreeSearchView } = await import('../FileTreeSearchView')
const { RunnerFileTreeSearchView: YakRunnerSearch } =
  await import('@/pages/yakRunner/RunnerFileTree/RunnerFileTreeSearchView')
const { RunnerFileTreeSearchView: IRifySearch } =
  await import('@/pages/irifyAiCodeAudit/RunnerFileTree/RunnerFileTreeSearchView')
const { registerWelcomeFilePreview } = await import('../../sidebarFilePreview')

beforeEach(() => {
  registerWelcomeFilePreview(vi.fn())()
  pages.setState({ currentPageTabRouteKey: 'ai-agent', selectedPageId: 'ai-agent-first' })
  previewOpenFilesStore.clearAll()
  vi.clearAllMocks()
  setSearchResponse()
  setHoldSearch(false)
  pendingSearches.splice(0)
  aiPaths.splice(0, aiPaths.length, { path: 'ai-output', isFolder: true })
  openedPaths.splice(0, openedPaths.length, { path: 'opened-file.txt', isFolder: false })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('FileTreeSearchView', () => {
  it.each([
    ['YakRunner', YakRunnerSearch],
    ['IRify', IRifySearch],
  ] as const)('%s 搜索期间切换一级页签会保留原请求', async (_name, SearchView) => {
    render(<SearchView active roots={[{ path: 'project' }]} />)
    setHoldSearch(true)
    searchByEnter('Report')
    await waitFor(() => expect(pendingSearches).toHaveLength(1))
    act(() => pages.setState({ currentPageTabRouteKey: 'plugin-store' }))
    await act(async () => pendingSearches[0]({ Resources: [] }))
    expect(invoke.mock.calls.filter(([channel]) => channel === 'cancel-RequestYakURL')).toHaveLength(0)
    expect(getRequestYakURLParams(invoke.mock.calls)).toHaveLength(1)
  })

  it('空页提交搜索后，新会话的文件延迟到达时只重搜已提交的关键词', async () => {
    openedPaths.splice(0)
    pages.setState({ currentPageTabRouteKey: 'plugin-store' })
    const { grpcFolders } = secondStore.getState()
    secondStore.setState({ grpcFolders: [] })
    try {
      render(<FileTreeSearchView />)
      searchByEnter('Report')
      await screen.findByTestId('file-tree-search-view-result-total')
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Draft' } })
      act(() => pages.setState({ currentPageTabRouteKey: 'ai-agent-second' }))
      expect(getRequestYakURLParams(invoke.mock.calls)).toHaveLength(0)
      act(() => secondStore.setState({ grpcFolders }))
      await screen.findByTestId('file-tree-search-result-item')
      const requests = getRequestYakURLParams(invoke.mock.calls)
      expect(requests.map((request) => request?.Url?.Path)).toEqual(['second/report.md'])
      expect(requests[0]?.Url?.Query).toContainEqual({ Key: 'keyword', Value: 'Report' })
      expect(screen.getByRole('searchbox')).toHaveValue('Draft')
    } finally {
      secondStore.setState({ grpcFolders })
    }
  })

  it.each([
    ['切换一级页签', { currentPageTabRouteKey: 'ai-agent-second' }],
    ['切换基础 AI 页签的子页', { selectedPageId: 'ai-agent-second' }],
  ] as const)('%s时即使搜索路径相同也取消旧请求，忽略其迟到的空结果', async (_name, nextPage) => {
    render(<FileTreeSearchView />)
    selectScope('opened-file.txt')
    setHoldSearch(true)
    searchByEnter('Report')
    await waitFor(() => expect(pendingSearches).toHaveLength(1))
    setHoldSearch(false)
    act(() => pages.setState(nextPage))
    await screen.findByTestId('file-tree-search-result-item')
    expect(invoke.mock.calls.filter(([channel]) => channel === 'cancel-RequestYakURL')).toHaveLength(1)
    expect(getRequestYakURLParams(invoke.mock.calls).map((request) => request?.Url?.Path)).toEqual([
      'opened-file.txt',
      'opened-file.txt',
    ])
    await act(async () => pendingSearches[0]({ Resources: [] }))
    expect(screen.getByTestId('file-tree-search-result-item')).toBeInTheDocument()
  })

  it('只输入关键词而未提交时，切换会话不会发起搜索', async () => {
    render(<FileTreeSearchView />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Draft' } })
    await act(async () => pages.setState({ currentPageTabRouteKey: 'ai-agent-second' }))
    expect(getRequestYakURLParams(invoke.mock.calls)).toHaveLength(0)
  })

  it('公共侧栏搜索当前页签的文件，切换会话后自动搜索新会话', async () => {
    openedPaths.splice(0)
    render(<FileTreeSearchView />)
    searchByEnter('Report')
    await waitFor(() =>
      expect(getRequestYakURLParams(invoke.mock.calls).map((request) => request?.Url?.Path)).toEqual(['ai-output']),
    )
    await screen.findByTestId('file-tree-search-result-item')
    invoke.mockClear()
    setSearchResponse({
      Resources: [
        {
          Path: 'second/report.md',
          ResourceName: 'report.md',
          Extra: [
            {
              Key: 'search_result',
              Value: JSON.stringify({
                match_count: 1,
                results: [
                  { line: 1, text: 'Report from second session', matches: [{ start_column: 1, end_column: 7 }] },
                ],
              }),
            },
          ],
        },
      ],
    })
    act(() => pages.setState({ currentPageTabRouteKey: 'ai-agent-second' }))
    await waitFor(() =>
      expect(getRequestYakURLParams(invoke.mock.calls).map((request) => request?.Url?.Path)).toEqual([
        'second/report.md',
      ]),
    )
    await screen.findByText('from second session', { exact: false })
    expect(screen.queryByText('demo.txt')).not.toBeInTheDocument()
  })

  it('基础 AI 页签的子页切换更新当前打开文件的搜索路径', async () => {
    openedPaths.splice(0)
    previewOpenFilesStore.setPreviewOpenFiles('ai-agent-first', [{ path: 'first/open.md', name: 'open.md' }])
    previewOpenFilesStore.setPreviewOpenFiles('ai-agent-second', [{ path: 'second/open.md', name: 'open.md' }])
    render(<FileTreeSearchView />)
    selectScope('FileTreeSearch.currentOpen')
    searchByEnter('Report')
    await waitFor(() =>
      expect(getRequestYakURLParams(invoke.mock.calls).map((request) => request?.Url?.Path)).toEqual(['first/open.md']),
    )
    invoke.mockClear()
    act(() => pages.setState({ selectedPageId: 'ai-agent-second' }))
    await waitFor(() =>
      expect(getRequestYakURLParams(invoke.mock.calls).map((request) => request?.Url?.Path)).toEqual([
        'second/open.md',
      ]),
    )
  })
  it('非 AI 页点击搜索结果先选择固定 AI 欢迎页', async () => {
    pages.setState({ currentPageTabRouteKey: 'plugin-store' })
    render(<FileTreeSearchView />)
    searchByEnter('hello')
    const item = await screen.findByTestId('file-tree-search-result-item')
    fireEvent.click(item.querySelector('[data-testid="file-tree-search-result-line"]')!)
    expect(emit).toHaveBeenCalledWith('switchMenuItem', JSON.stringify({ route: 'ai-agent' }))
    expect(emit.mock.calls.some(([event]) => event === 'switchAIActTab')).toBe(false)
  })
  it('跨页打开搜索命中后，欢迎页的自动重搜保留高亮，再次提交搜索才清除', async () => {
    pages.setState({ currentPageTabRouteKey: 'plugin-store' })
    render(<FileTreeSearchView active />)
    selectScope('opened-file.txt')
    searchByEnter('hello')
    const item = await screen.findByTestId('file-tree-search-result-item')
    emit.mockClear()
    fireEvent.click(within(item).getAllByTestId('file-tree-search-result-line')[0])
    expect(emit).toHaveBeenCalledWith('switchMenuItem', JSON.stringify({ route: 'ai-agent' }))

    setHoldSearch(true)
    act(() => pages.setState({ currentPageTabRouteKey: 'ai-agent', selectedPageId: 'ai-agent' }))
    await waitFor(() => expect(pendingSearches).toHaveLength(1))
    const open = vi.fn()
    const unregister = registerWelcomeFilePreview(open)
    try {
      expect(JSON.parse(open.mock.calls[0][0])).toMatchObject({
        value: 'ai-output/demo.txt',
        highlights: expect.arrayContaining([expect.objectContaining({ startLineNumber: 3 })]),
      })
      await act(async () => pendingSearches[0]({ Resources: [] }))
      expect(screen.getByTestId('file-tree-search-view-result-total')).toHaveTextContent('0')
      expect(emit).not.toHaveBeenCalledWith('clearAIFilePreviewSearchHighlights')

      setHoldSearch(false)
      searchByEnter('hello')
      await screen.findByTestId('file-tree-search-result-item')
      expect(emit).toHaveBeenCalledWith('clearAIFilePreviewSearchHighlights')
    } finally {
      unregister()
    }
  })
  it('展示组合搜索，左侧可选关键字 / 正则', () => {
    render(<FileTreeSearchView />)
    expect(screen.getByTestId('file-tree-search-view')).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toBeInTheDocument()

    const typeSelect = screen.getByTestId('file-tree-search-type')
    expect(typeSelect).toHaveAttribute('title', 'FileTreeSearch.keyword')
    expect(typeSelect.querySelectorAll('option')).toHaveLength(2)
    expect(typeSelect).toHaveTextContent('FileTreeSearch.keyword')
    expect(typeSelect).toHaveTextContent('FileTreeSearch.regexp')

    fireEvent.change(typeSelect, { target: { value: 'regexp' } })
    expect(typeSelect).toHaveAttribute('title', 'FileTreeSearch.regexp')
  })

  it('搜索栏下方可选择全部和工作区文件夹', () => {
    render(<FileTreeSearchView />)
    const trigger = screen.getByTestId('file-tree-search-scope')
    expect(trigger).toHaveAttribute('title', 'FileTreeSearch.all')

    const menu = screen.getByTestId('file-tree-search-scope-menu')
    expect(within(menu).getByText('FileTreeSearch.all')).toBeInTheDocument()
    expect(within(menu).getByText('opened-file.txt')).toBeInTheDocument()
    expect(within(menu).queryByText('FileTreeSystem.aiArtifacts')).not.toBeInTheDocument()
    expect(within(menu).queryByText('FileTreeSystem.myOpenedFiles')).not.toBeInTheDocument()

    selectScope('opened-file.txt')
    expect(trigger).toHaveAttribute('title', 'opened-file.txt')
  })

  it('初始未搜索时不展示空态插画，结果区留白', () => {
    render(<FileTreeSearchView />)
    expect(screen.queryByText('FileTreeSearch.emptyHint')).not.toBeInTheDocument()
    expect(screen.queryByText('FileTreeSearch.emptyNoResult')).not.toBeInTheDocument()
    expect(screen.getByTestId('file-tree-search-results')).toBeInTheDocument()
    expect(screen.queryByTestId('file-tree-search-view-result-total')).not.toBeInTheDocument()
  })

  it('搜索后按文件展示命中行并高亮命中片段，点击命中行打开文件预览', async () => {
    const setSelected = vi.fn()
    render(<FileTreeSearchView setSelected={setSelected} />)

    searchByEnter('hello')

    const item = await screen.findByTestId('file-tree-search-result-item')
    expect(item).toBeInTheDocument()
    expect(screen.getByText('demo.txt')).toBeInTheDocument()
    expect(screen.getByTestId('file-tree-search-result-count')).toHaveTextContent('3')
    expect(screen.getByTestId('file-tree-search-view-result-total')).toHaveTextContent('3')
    expect(screen.getByText('9')).toBeInTheDocument()
    // 3 处命中分别高亮：line3 的 hello/foo 与 line9 的 foo（用 testid，避免 CI 下 scss stub 无 class）
    expect(item.querySelectorAll('[data-testid="file-tree-search-result-hit"]')).toHaveLength(3)

    fireEvent.click(screen.getByTestId('file-tree-search-result-toggle'))
    expect(screen.queryByTestId('file-tree-search-result-line')).not.toBeInTheDocument()
    fireEvent.click(screen.getByTestId('file-tree-search-result-toggle'))
    expect(screen.getAllByTestId('file-tree-search-result-line').length).toBeGreaterThan(0)

    // 范围=全部时，AI 文件夹与用户文件夹根路径各发起一次 op=search
    await waitFor(() => {
      const paramsList = getRequestYakURLParams(invoke.mock.calls)
      expect(paramsList).toHaveLength(2)
      expect(paramsList[0]).toEqual(
        expect.objectContaining({
          Method: 'GET',
          Url: expect.objectContaining({
            Schema: 'file',
            Query: expect.arrayContaining([
              { Key: 'op', Value: 'search' },
              { Key: 'keyword', Value: 'hello' },
              { Key: 'global', Value: 'true' },
            ]),
          }),
        }),
      )
    })

    fireEvent.click(item.querySelector('[data-testid="file-tree-search-result-line"]')!)
    expect(emit).toHaveBeenCalledWith(
      'switchAIActTab',
      JSON.stringify({
        key: 'file-preview',
        value: 'ai-output/demo.txt',
        highlights: [
          { startLineNumber: 3, startColumn: 1, endLineNumber: 3, endColumn: 6 },
          { startLineNumber: 3, startColumn: 13, endLineNumber: 3, endColumn: 16 },
          { startLineNumber: 9, startColumn: 1, endLineNumber: 9, endColumn: 4 },
        ],
      }),
    )
    expect(emit).toHaveBeenCalledWith(
      'revealAIFilePreviewSearchHit',
      JSON.stringify({ path: 'ai-output/demo.txt', lineNumber: 3, column: 1 }),
    )
    expect(setSelected).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'ai-output/demo.txt', name: 'demo.txt', isFolder: false }),
    )
  })

  it('选择用户文件夹范围后仅搜索用户文件夹路径', async () => {
    render(<FileTreeSearchView />)

    selectScope('opened-file.txt')
    searchByEnter('foo')

    await waitFor(() => {
      const paramsList = getRequestYakURLParams(invoke.mock.calls)
      expect(paramsList).toHaveLength(1)
      expect(paramsList[0]?.Url?.Path).toBe('opened-file.txt')
    })
  })

  it('单个工作区文件夹与全部同一级、无二级菜单', () => {
    render(<FileTreeSearchView />)
    const menu = screen.getByTestId('file-tree-search-scope-menu')
    expect(within(menu).getByText('opened-file.txt')).toBeInTheDocument()
    expect(screen.queryByTestId('file-tree-search-scope-submenu-user')).not.toBeInTheDocument()
  })

  it('多个工作区文件夹与全部同一级，点子项只搜该路径', async () => {
    openedPaths.splice(
      0,
      openedPaths.length,
      { path: 'a/foo.txt', isFolder: false },
      { path: 'b/bar.txt', isFolder: false },
    )
    render(<FileTreeSearchView />)

    const menu = screen.getByTestId('file-tree-search-scope-menu')
    expect(within(menu).getByText('foo.txt')).toBeInTheDocument()
    expect(within(menu).getByText('bar.txt')).toBeInTheDocument()
    expect(screen.queryByTestId('file-tree-search-scope-submenu-user')).not.toBeInTheDocument()

    fireEvent.click(within(menu).getByText('foo.txt'))
    expect(screen.getByTestId('file-tree-search-scope')).toHaveAttribute('title', 'foo.txt')

    searchByEnter('foo')
    await waitFor(() => {
      const paramsList = getRequestYakURLParams(invoke.mock.calls)
      expect(paramsList).toHaveLength(1)
      expect(paramsList[0]?.Url?.Path).toBe('a/foo.txt')
    })
  })

  it('preset 进入时按新范围搜索，不受面板关闭前工具栏所选范围影响', async () => {
    const { rerender } = render(<FileTreeSearchView active={false} />)
    expect(screen.getByTestId('file-tree-search-scope')).toHaveAttribute('title', 'FileTreeSearch.all')

    // 关闭后再以工作区文件夹单路径 preset 进入
    rerender(
      <FileTreeSearchView active scopePreset={FileTreeSearchScope.UserFolder} scopePathPreset="opened-file.txt" />,
    )
    await waitFor(() =>
      expect(screen.getByTestId('file-tree-search-scope')).toHaveAttribute('title', 'opened-file.txt'),
    )

    searchByEnter('foo')
    await waitFor(() => {
      const paramsList = getRequestYakURLParams(invoke.mock.calls)
      expect(paramsList).toHaveLength(1)
      expect(paramsList[0]?.Url?.Path).toBe('opened-file.txt')
    })
  })

  it('有结果后工具栏切范围自动按新范围重搜', async () => {
    render(<FileTreeSearchView />)
    searchByEnter('hello')
    await waitFor(() => expect(getRequestYakURLParams(invoke.mock.calls)).toHaveLength(2))
    await waitFor(() => expect(screen.getAllByTestId('file-tree-search-result-item')).toHaveLength(1))

    const callsAfterFirst = getRequestYakURLParams(invoke.mock.calls).length
    emit.mockClear()
    selectScope('opened-file.txt')
    expect(emit).toHaveBeenCalledWith('clearAIFilePreviewSearchHighlights')
    expect(screen.getByTestId('file-tree-search-scope')).toHaveAttribute('title', 'opened-file.txt')

    await waitFor(() => {
      const paramsList = getRequestYakURLParams(invoke.mock.calls)
      expect(paramsList.length).toBe(callsAfterFirst + 1)
      expect(paramsList[paramsList.length - 1]?.Url?.Path).toBe('opened-file.txt')
    })
  })

  it('AI 文件夹和当前打开列出相同文件时，切换范围只重搜打开的文件', async () => {
    const root = '/aispace/session-1'
    const files = ['a.md', 'b.md'].map((name) => ({ name, path: `${root}/${name}` }))
    openedPaths.splice(0)
    aiPaths.splice(0, aiPaths.length, ...files.map(({ path }) => ({ path, isFolder: false })))
    previewOpenFilesStore.setPreviewOpenFiles('ai-agent-first', files)
    setSearchResponse({
      Resources: [
        {
          ResourceName: 'closed.md',
          Path: `${root}/closed.md`,
          Extra: [{ Key: 'search_result', Value: JSON.stringify({ match_count: 1, results: [] }) }],
        },
      ],
    })
    render(<FileTreeSearchView />)
    searchByEnter('hello')
    expect(await screen.findByText('closed.md')).toBeInTheDocument()
    expect(getRequestYakURLParams(invoke.mock.calls).map((request) => request?.Url?.Path)).toEqual([root])

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'draft' } })
    setSearchResponse({ Resources: [] })
    selectScope('FileTreeSearch.currentOpen')
    await waitFor(() => expect(screen.getByTestId('file-tree-search-view-result-total')).toHaveTextContent(/^0$/))
    expect(screen.queryByText('closed.md')).not.toBeInTheDocument()
    const requests = getRequestYakURLParams(invoke.mock.calls).slice(1)
    expect(requests.map((request) => request?.Url?.Path)).toEqual(files.map(({ path }) => path))
    for (const request of requests) {
      expect(request?.Url?.Query).toContainEqual({ Key: 'keyword', Value: 'hello' })
    }
  })

  it('正则模式下请求携带 regex=true', async () => {
    render(<FileTreeSearchView />)

    fireEvent.change(screen.getByTestId('file-tree-search-type'), { target: { value: 'regexp' } })
    expect(emit).toHaveBeenCalledWith('clearAIFilePreviewSearchHighlights')
    searchByEnter('foo.*bar')

    await waitFor(() => {
      const params = getRequestYakURLParams(invoke.mock.calls)[0]
      expect(params?.Url?.Query).toEqual(expect.arrayContaining([{ Key: 'regex', Value: 'true' }]))
    })
  })

  it('搜索结果为空时展示无结果空态', async () => {
    setSearchResponse({ Resources: [] })
    render(<FileTreeSearchView />)

    searchByEnter('nothing')

    await waitFor(() => expect(screen.getByText('FileTreeSearch.emptyNoResult')).toBeInTheDocument())
    expect(screen.getByTestId('file-tree-search-view-result-total')).toHaveTextContent('0')
    expect(emit).toHaveBeenCalledWith('clearAIFilePreviewSearchHighlights')
  })

  it('关闭搜索面板时清空预览高亮', () => {
    const { rerender } = render(<FileTreeSearchView active />)
    emit.mockClear()
    rerender(<FileTreeSearchView active={false} />)
    expect(emit).toHaveBeenCalledWith('clearAIFilePreviewSearchHighlights')
  })

  it('关闭搜索面板后再打开：关键字与结果已清空', async () => {
    const { rerender } = render(<FileTreeSearchView active />)
    searchByEnter('hello')
    await waitFor(() => expect(screen.getByTestId('file-tree-search-view-result-total')).toBeInTheDocument())
    expect(screen.getByRole('searchbox')).toHaveValue('hello')
    expect(screen.getByTestId('file-tree-search-result-item')).toBeInTheDocument()

    rerender(<FileTreeSearchView active={false} />)
    rerender(<FileTreeSearchView active />)

    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(screen.queryByTestId('file-tree-search-view-result-total')).not.toBeInTheDocument()
    expect(screen.queryByTestId('file-tree-search-result-item')).not.toBeInTheDocument()
  })

  it('加载中隐藏命中总数 Tag，结束后再显示', async () => {
    setHoldSearch(true)
    setSearchResponse({
      Resources: [
        {
          ResourceName: 'demo.txt',
          Path: 'ai-output/demo.txt',
          Extra: [
            {
              Key: 'search_result',
              Value: JSON.stringify({
                match_count: 2,
                results: [{ line: 1, text: 'hello', matches: [{ start_column: 1, end_column: 6 }] }],
              }),
            },
          ],
        },
      ],
    })

    render(<FileTreeSearchView />)
    selectScope('opened-file.txt')
    searchByEnter('hello')

    await waitFor(() => expect(screen.getByTestId('file-tree-search-loading')).toBeInTheDocument())
    expect(screen.queryByTestId('file-tree-search-view-result-total')).not.toBeInTheDocument()
    expect(pendingSearches).toHaveLength(1)

    const resolveSearch = pendingSearches[0]
    setHoldSearch(false)
    await act(async () => {
      resolveSearch?.({
        Resources: [
          {
            ResourceName: 'demo.txt',
            Path: 'ai-output/demo.txt',
            Extra: [
              {
                Key: 'search_result',
                Value: JSON.stringify({
                  match_count: 2,
                  results: [{ line: 1, text: 'hello', matches: [{ start_column: 1, end_column: 6 }] }],
                }),
              },
            ],
          },
        ],
      })
    })

    await waitFor(() => {
      expect(screen.queryByTestId('file-tree-search-loading')).not.toBeInTheDocument()
      expect(screen.getByTestId('file-tree-search-view-result-total')).toHaveTextContent('2')
    })
  })

  it('ai/用户文件夹无结果时展示范围下拉，选全部后切范围并重搜', async () => {
    setSearchResponse({ Resources: [] })
    render(<FileTreeSearchView />)

    selectScope('opened-file.txt')
    await waitFor(() =>
      expect(screen.getByTestId('file-tree-search-scope')).toHaveAttribute('title', 'opened-file.txt'),
    )
    searchByEnter('nothing')

    const emptyScope = await screen.findByTestId('file-tree-search-empty-scope')
    expect(screen.getByTestId('file-tree-search-all')).toBeInTheDocument()
    expect(screen.queryByText('FileTreeSearch.emptyNoResult')).not.toBeInTheDocument()
    expect(within(emptyScope).getByText('FileTreeSearch.all')).toBeInTheDocument()
    expect(within(emptyScope).getByText('opened-file.txt')).toBeInTheDocument()
    expect(within(emptyScope).queryByText('FileTreeSystem.myOpenedFiles')).not.toBeInTheDocument()
    expect(within(emptyScope).queryByText('FileTreeSystem.aiArtifacts')).not.toBeInTheDocument()

    const callsBefore = getRequestYakURLParams(invoke.mock.calls).length
    fireEvent.click(within(emptyScope).getByText('FileTreeSearch.all'))

    await waitFor(() => {
      expect(screen.getByTestId('file-tree-search-scope')).toHaveAttribute('title', 'FileTreeSearch.all')
      const paramsList = getRequestYakURLParams(invoke.mock.calls)
      expect(paramsList.length).toBe(callsBefore + 2)
      expect(paramsList.slice(-2).map((params) => params?.Url?.Path)).toEqual(
        expect.arrayContaining(['ai-output', 'opened-file.txt']),
      )
    })
  })

  it('同一文件在多个根路径重复命中时只展示一次', async () => {
    render(<FileTreeSearchView />)

    searchByEnter('hello')

    await waitFor(() => expect(getRequestYakURLParams(invoke.mock.calls)).toHaveLength(2))
    await waitFor(() => expect(screen.getAllByTestId('file-tree-search-result-item')).toHaveLength(1))
  })

  it('当前范围无可搜索路径时不发起请求', async () => {
    aiPaths.splice(0)
    openedPaths.splice(0)
    render(<FileTreeSearchView />)

    searchByEnter('hello')

    await waitFor(() => expect(screen.queryByTestId('file-tree-search-loading')).not.toBeInTheDocument())
    expect(getRequestYakURLParams(invoke.mock.calls)).toHaveLength(0)
    expect(screen.queryByText('FileTreeSearch.emptyHint')).not.toBeInTheDocument()
  })

  it('未指定文件夹路径时默认范围为全部', async () => {
    openedPaths.splice(0)
    const { rerender } = render(<FileTreeSearchView active={false} />)
    rerender(<FileTreeSearchView active scopePreset={FileTreeSearchScope.UserFolder} />)
    expect(screen.getByTestId('file-tree-search-scope')).toHaveAttribute('title', 'FileTreeSearch.all')

    searchByEnter('nothing')
    expect(getRequestYakURLParams(invoke.mock.calls)).toHaveLength(0)
  })
})
