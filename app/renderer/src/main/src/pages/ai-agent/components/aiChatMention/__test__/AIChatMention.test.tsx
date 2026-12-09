import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type * as Ahooks from 'ahooks'
import type { ContextType } from 'react'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useKnowledgeBase } from '@/pages/KnowledgeBase/hooks/useKnowledgeBase'
import type { KnowledgeBaseItem } from '@/pages/KnowledgeBase/hooks/useKnowledgeBase'
import { HistoryAIReActChatContext } from '@/components/historyAIReActChat/context'
import en from '@/locales/en/aiAgent.json'
import zhTW from '@/locales/zh-TW/aiAgent.json'
import { AIChatMention } from '../AIChatMention'
import { selectBrowserInstance, useBrowserInstances } from '../../../browserInstances/browserInstanceStore'
import type { AIBrowserInstance } from '../../../browserInstances/browserInstanceStore'
import type { AIFocus, AIForge } from '../../../type/forge'
import type { AITool } from '../../../type/aiTool'
import { grpcQueryAIFocus, grpcQueryAIForge, grpcQueryKnowledgeBase } from '../../../grpc'
import { grpcGetAIToolList } from '../../../aiToolList/utils'
import { loadRecentMentionResources } from '../recentListOfMention/recentListOfMentionData'
import { yakitNotify } from '@/utils/notification'

vi.hoisted(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly onResize: ResizeObserverCallback) {}

      observe(target: Element) {
        this.onResize([{ target, contentRect: target.getBoundingClientRect() } as ResizeObserverEntry], this)
      }

      unobserve() {}
      disconnect() {}
    },
  )
})

vi.mock('ahooks', async (importOriginal) => ({
  ...(await importOriginal<typeof Ahooks>()),
  useInViewport: () => [true],
}))

const i18n = vi.hoisted(() => ({ language: 'en' }))
const session = vi.hoisted(() => ({ id: 'session-test' }))
const openDialog = vi.hoisted(() => vi.fn())
const workspaceDirectories = vi.hoisted(() => vi.fn((): { path: string; isFolder: boolean }[] => []))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string) =>
      key === 'AIMentionTabs.allKnowledgeBase'
        ? (i18n.language === 'zh-TW' ? zhTW : en).AIMentionTabs.allKnowledgeBase
        : key,
    i18n,
  }),
}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentSessionId', () => ({ default: () => session.id }))
vi.mock('@/pages/KnowledgeBase/utils', () => ({
  targetIcon: (index: number) => () => <span data-testid={`knowledge-icon-${index}`} />,
}))
vi.mock('../../../browserInstances/BrowserInstancesPanel', () => ({
  BrowserInstanceCard: ({ instance }: { instance: AIBrowserInstance }) => <span>{instance.name}</span>,
}))
vi.mock('../../../browserInstances/browserInstanceStore', () => ({
  useBrowserInstances: vi.fn(),
  browserInstanceMentionName: (instance: AIBrowserInstance) => instance.name,
  selectBrowserInstance: vi.fn(),
}))
vi.mock('@/utils/fileSystemDialog', () => ({ handleOpenFileSystemDialog: openDialog }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('../../../aiWorkspace/workspaceSelection', () => ({
  useWorkspaceDirectories: () => workspaceDirectories(),
}))
vi.mock('../../aiFileSystemList/FileTreeSystemList/FileTreeSystemList', () => ({
  default: ({ path, searchQuery }: { path: string; searchQuery?: string }) => (
    <div role="tree" aria-label={path} data-search-query={searchQuery} />
  ),
}))
vi.mock('../../../grpc', () => ({
  grpcQueryAIForge: vi.fn(),
  grpcQueryKnowledgeBase: vi.fn(),
  grpcQueryAIFocus: vi.fn(),
}))
vi.mock('../../../aiToolList/utils', () => ({ grpcGetAIToolList: vi.fn() }))
vi.mock('../recentListOfMention/recentListOfMentionData', () => ({
  loadRecentMentionResources: vi.fn(),
}))
vi.mock('@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu', () => ({
  YakitDropdownMenu: ({
    menu,
    children,
  }: {
    menu: { onClick: (item: { key: string }) => void }
    children: React.ReactNode
  }) => (
    <>
      {children}
      <button onClick={() => menu.onClick({ key: 'added' })}>test-added-filter</button>
    </>
  ),
}))

const skill = (id: number, name: string): AIForge =>
  ({ Id: id, ForgeName: name, Description: `About ${name}` }) as AIForge

const browser = (id: string, name: string, online: boolean): AIBrowserInstance => ({
  id,
  name,
  online,
  running: online,
  installationId: id,
  client: 'Chrome',
  clientVersion: '',
  origin: '',
  createdAt: 0,
  lastSeenAt: 0,
})

const emptyBrowserState: ReturnType<typeof useBrowserInstances> = {
  instances: [],
  history: [],
  pending: [],
  selectedId: '',
  loading: false,
  error: '',
  historyError: '',
  autoApprovalErrors: {},
}

beforeEach(() => {
  session.id = 'session-test'
  i18n.language = 'en'
  vi.clearAllMocks()
  useKnowledgeBase.setState({ knowledgeBases: [] })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('container') ? 480 : 0
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('container') ? 289 : 0
  })
  vi.mocked(useBrowserInstances).mockReturnValue(emptyBrowserState)
  workspaceDirectories.mockReturnValue([])
  openDialog.mockReset()
  openDialog.mockResolvedValue({ canceled: true, filePaths: [] })
  vi.mocked(loadRecentMentionResources).mockResolvedValue({
    attachments: [],
    files: [],
    knowledgeBases: [],
    tools: [],
    browsers: [],
    browserIDs: [],
    scenarios: [],
    skills: [skill(1, 'recent-summary'), skill(2, 'recent-translate')],
  })
  vi.mocked(grpcQueryAIForge).mockImplementation(async ({ Pagination, Filter }) => ({
    Data: Filter?.Keyword ? [skill(4, Filter?.Keyword)] : [skill(3, 'catalog-summary')],
    Pagination,
    Total: 1,
  }))
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

afterAll(() => vi.unstubAllGlobals())

describe('AIChatMention', () => {
  it('keeps the recent tab after failure and retries to show resources', async () => {
    vi.mocked(loadRecentMentionResources).mockRejectedValueOnce(new Error('Engine unavailable'))
    render(<AIChatMention onSelect={vi.fn()} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Engine unavailable')
    expect(screen.getByRole('button', { name: 'AIMentionTabs.recent' })).toHaveAttribute(
      'data-mention-tab-active',
      'true',
    )
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.retry' }))
    expect(await screen.findByText('recent-summary')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(loadRecentMentionResources).toHaveBeenCalledTimes(2)
  })

  it('keeps the recent tab while retrying and hides it only after successful empty results', async () => {
    const empty = { ...(await loadRecentMentionResources('session-test')), skills: [] }
    let resolveRetry!: (value: typeof empty) => void
    vi.mocked(loadRecentMentionResources)
      .mockRejectedValueOnce('Request timed out')
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRetry = resolve
          }),
      )
    render(<AIChatMention onSelect={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Request timed out')
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.retry' }))
    expect(screen.getByRole('button', { name: 'AIMentionTabs.recent' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await act(async () => resolveRetry(empty))
    expect(await screen.findByText('catalog-summary')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIMentionTabs.recent' })).not.toBeInTheDocument()
  })

  it('ignores a previous session failure after loading the current session', async () => {
    let rejectPrevious!: (reason: Error) => void
    vi.mocked(loadRecentMentionResources).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectPrevious = reject
        }),
    )
    const { rerender } = render(<AIChatMention onSelect={vi.fn()} />)
    session.id = 'session-next'
    rerender(<AIChatMention onSelect={vi.fn()} />)
    expect(await screen.findByText('recent-summary')).toBeInTheDocument()
    await act(async () => rejectPrevious(new Error('Previous session failed')))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('recent-summary')).toBeInTheDocument()
    expect(loadRecentMentionResources).toHaveBeenLastCalledWith('session-next')
  })

  it('hides the scene tab when the sidebar already has a fixed scene', () => {
    const sidebarContext = {
      focusModeLoop: 'http_flow_analyze',
    } as NonNullable<ContextType<typeof HistoryAIReActChatContext>>
    render(
      <HistoryAIReActChatContext.Provider value={sidebarContext}>
        <AIChatMention onSelect={vi.fn()} />
      </HistoryAIReActChatContext.Provider>,
    )

    expect(screen.queryByRole('button', { name: 'AiAgengt.focusMode' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AIMentionTabs.skill' })).toBeInTheDocument()
  })

  it('shows the file-system tab with the current workspace directories', async () => {
    workspaceDirectories.mockReturnValue([{ path: '/workspace/code', isFolder: true }])
    const sidebarContext = {} as NonNullable<ContextType<typeof HistoryAIReActChatContext>>
    render(
      <HistoryAIReActChatContext.Provider value={sidebarContext}>
        <AIChatMention onSelect={vi.fn()} />
      </HistoryAIReActChatContext.Provider>,
    )

    expect(screen.getByRole('button', { name: 'AIMentionTabs.fileSystem' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AIMentionTabs.skill' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.fileSystem' }))
    expect(await screen.findByRole('tree', { name: '/workspace/code' })).toBeInTheDocument()
  })

  it('知识库会话的文件系统不展示当前工作空间目录', () => {
    workspaceDirectories.mockReturnValue([{ path: '/workspace/code', isFolder: true }])
    const sidebarContext = {
      source: 'knowledgeBase',
    } as NonNullable<ContextType<typeof HistoryAIReActChatContext>>
    render(
      <HistoryAIReActChatContext.Provider value={sidebarContext}>
        <AIChatMention onSelect={vi.fn()} />
      </HistoryAIReActChatContext.Provider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.fileSystem' }))
    expect(screen.queryByRole('tree', { name: '/workspace/code' })).not.toBeInTheDocument()
    expect(screen.queryByText('AIMentionTabs.loadedFiles')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^YakitButton.openFile/ })).toBeInTheDocument()
  })

  it('updates tool labels in recent results and the tool catalog when the language changes', async () => {
    const tool = {
      ID: 1,
      Name: 'query-tool',
      VerboseName: 'Legacy name',
      VerboseNameI18n: { Zh: '查询工具', En: 'Query Tool' },
    } as AITool
    const recent = await loadRecentMentionResources('session-test')
    vi.mocked(loadRecentMentionResources).mockResolvedValueOnce({ ...recent, tools: [tool] })
    vi.mocked(grpcGetAIToolList).mockImplementation(async ({ Pagination }) => ({ Tools: [tool], Pagination, Total: 1 }))
    const onSelect = vi.fn()
    const { rerender } = render(<AIChatMention onSelect={onSelect} />)

    expect(await screen.findByRole('option', { name: 'Query Tool' })).toBeInTheDocument()
    i18n.language = 'zh-TW'
    rerender(<AIChatMention onSelect={onSelect} />)
    expect(screen.getByRole('option', { name: '查询工具' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.tool' }))
    expect(await screen.findByRole('option', { name: '查询工具' })).toBeInTheDocument()
    i18n.language = 'en'
    rerender(<AIChatMention onSelect={onSelect} />)
    fireEvent.click(await screen.findByRole('option', { name: 'Query Tool' }))
    expect(grpcGetAIToolList).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith('tool', expect.objectContaining({ originalName: 'query-tool' }))
  })

  it('keeps the filesystem tab visible without opened paths and hides browser without online instances', async () => {
    const offline = browser('offline', 'Offline browser', false)
    const online = browser('online', 'Online browser', true)
    vi.mocked(useBrowserInstances).mockReturnValue({ ...emptyBrowserState, instances: [offline] })
    const onSelect = vi.fn()
    const { rerender } = render(<AIChatMention onSelect={onSelect} />)

    await screen.findByText('recent-summary')
    expect(screen.getByRole('button', { name: 'AIMentionTabs.fileSystem' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIMentionTabs.browser' })).not.toBeInTheDocument()

    vi.mocked(useBrowserInstances).mockReturnValue({ ...emptyBrowserState, instances: [online, offline] })
    rerender(<AIChatMention onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.browser' }))
    expect(screen.getByRole('option', { name: 'Online browser' })).toBeInTheDocument()

    vi.mocked(useBrowserInstances).mockReturnValue({ ...emptyBrowserState, instances: [offline] })
    rerender(<AIChatMention onSelect={onSelect} />)
    expect(screen.queryByRole('button', { name: 'AIMentionTabs.browser' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIAddMaterialsPopover.goToAdd' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AIMentionTabs.recent' })).toHaveAttribute(
      'data-mention-tab-active',
      'true',
    )
  })

  it('searches visible browser names and page URLs without matching a hidden origin', () => {
    vi.mocked(useBrowserInstances).mockReturnValue({
      ...emptyBrowserState,
      instances: [
        { ...browser('browser-b', '浏览器 B', true), origin: 'chrome-extension://abc' },
        {
          ...browser('browser-c', '浏览器 C', true),
          tab: { id: 1, title: '文档', url: 'https://docs.test/guide' },
        },
      ],
    })
    render(<AIChatMention onSelect={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.browser' }))
    const search = screen.getByRole('textbox')

    fireEvent.change(search, { target: { value: 'A' } })
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('AIMentionTabs.searchEmpty')
    expect(screen.getByRole('button', { name: 'AIMentionTabs.browser' })).toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'B' } })
    expect(screen.getByRole('option', { name: '浏览器 B' })).toBeInTheDocument()
    fireEvent.change(search, { target: { value: 'guide' } })
    expect(screen.getByRole('option', { name: '浏览器 C' })).toBeInTheDocument()
  })

  it('moves the browser selection in both directions while the popup search has focus', () => {
    vi.mocked(useBrowserInstances).mockReturnValue({
      ...emptyBrowserState,
      instances: [browser('first', 'First browser', true), browser('second', 'Second browser', true)],
    })
    const editor = document.createElement('div')
    const onSelect = vi.fn()
    render(<AIChatMention onSelect={onSelect} keyboardTarget={() => editor} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.browser' }))
    const search = screen.getByRole('textbox')
    act(() => search.focus())
    const first = screen.getByRole('option', { name: 'First browser' })
    const second = screen.getByRole('option', { name: 'Second browser' })
    expect(first).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(search, { key: 'ArrowDown', keyCode: 40 })
    expect(second).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(search, { key: 'ArrowUp', keyCode: 38 })
    expect(first).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(search, { key: 'Enter', keyCode: 13 })
    expect(onSelect).toHaveBeenCalledWith('browser', expect.objectContaining({ id: 'first' }))
  })

  it('shows recent browser references and online browser choices with keyboard selection', async () => {
    const browsers = [
      browser('browser-1', 'First browser', true),
      browser('browser-2', 'Second browser', true),
      browser('browser-3', 'Offline browser', false),
    ]
    vi.mocked(useBrowserInstances).mockReturnValue({ ...emptyBrowserState, instances: browsers })
    const recent = await loadRecentMentionResources('session-test')
    vi.mocked(loadRecentMentionResources).mockResolvedValueOnce({
      ...recent,
      browserIDs: ['browser-2'],
    })
    const editor = document.createElement('div')
    const onSelect = vi.fn()
    render(<AIChatMention onSelect={onSelect} keyboardTarget={() => editor} />)
    expect(await screen.findByRole('option', { name: 'Second browser' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'First browser' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.browser' }))
    expect(screen.getByRole('option', { name: 'First browser' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('option', { name: 'Offline browser' })).not.toBeInTheDocument()
    fireEvent.keyDown(editor, { key: 'ArrowDown', keyCode: 40 })
    expect(screen.getByRole('option', { name: 'Second browser' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })
    expect(selectBrowserInstance).toHaveBeenCalledWith('browser-2')
    expect(onSelect).toHaveBeenCalledWith('browser', expect.objectContaining({ id: 'browser-2' }))
  })

  it('keeps local search until the editor keyword or popup visibility changes', () => {
    const onSelect = vi.fn()
    const { rerender } = render(<AIChatMention onSelect={onSelect} filterKeyword="editor" />)
    const search = screen.getByRole('textbox')
    expect(search).toHaveValue('editor')

    fireEvent.change(search, { target: { value: 'local' } })
    rerender(<AIChatMention onSelect={onSelect} filterKeyword="editor" />)
    expect(search).toHaveValue('local')

    rerender(<AIChatMention onSelect={onSelect} filterKeyword="next" />)
    expect(search).toHaveValue('next')

    fireEvent.change(search, { target: { value: 'local again' } })
    rerender(<AIChatMention onSelect={onSelect} filterKeyword="next" visible={false} />)
    expect(search).toHaveValue('next')
    rerender(<AIChatMention onSelect={onSelect} filterKeyword="next" />)
    expect(search).toHaveValue('next')

    rerender(<AIChatMention onSelect={onSelect} />)
    expect(search).toHaveValue('')
  })

  it('keeps the file tree and searches already opened paths by filename', () => {
    workspaceDirectories.mockReturnValue([
      { path: '/notes/archive/readme.txt', isFolder: false },
      { path: '/docs/notes.md', isFolder: false },
    ])
    render(<AIChatMention onSelect={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.fileSystem' }))
    expect(screen.getAllByRole('tree')).toHaveLength(2)
    expect(screen.getByText('AIMentionTabs.loadedFiles')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'NOTES' } })
    expect(screen.getByRole('tree')).toHaveAccessibleName('/docs/notes.md')
    expect(screen.getByText('AIMentionTabs.loadedFiles')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'missing' } })
    expect(screen.queryByRole('tree')).not.toBeInTheDocument()
    expect(screen.queryByText('AIMentionTabs.loadedFiles')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('AIMentionTabs.searchEmpty')
    expect(screen.getByRole('button', { name: 'AIMentionTabs.fileSystem' })).toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } })
    expect(screen.getAllByRole('tree')).toHaveLength(2)
    expect(screen.getByText('AIMentionTabs.loadedFiles')).toBeInTheDocument()
  })

  it.each([
    {
      isFolder: false,
      path: '/tmp/notes.txt',
      button: 'YakitButton.openFile',
      property: 'openFile',
    },
    {
      isFolder: true,
      path: '/tmp/code',
      button: 'YakitButton.openFolder',
      property: 'openDirectory',
    },
  ])('opens a local $property from the filesystem tab', async ({ isFolder, path, button, property }) => {
    const onSelect = vi.fn()
    openDialog.mockResolvedValueOnce({ canceled: false, filePaths: [path] })
    render(<AIChatMention onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.fileSystem' }))
    expect(screen.queryByText('AIMentionTabs.loadedFiles')).not.toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${button}`) }))
    })
    expect(openDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        title: button,
        properties: [property, 'multiSelections'],
      }),
    )
    expect(onSelect).toHaveBeenCalledWith(
      isFolder ? 'folder' : 'file',
      expect.objectContaining({ id: path, name: path }),
    )
  })

  it('adds a local batch to the input in one selection', async () => {
    const onSelect = vi.fn()
    const onSelectMany = vi.fn()
    const filePaths = ['/tmp/a.txt', '/tmp/b.txt']
    openDialog.mockResolvedValueOnce({ canceled: false, filePaths })
    render(<AIChatMention onSelect={onSelect} onSelectMany={onSelectMany} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.fileSystem' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^YakitButton.openFile/ }))
    })
    expect(onSelect).not.toHaveBeenCalled()
    expect(onSelectMany.mock.calls[0][0].map((item: { type?: string; value?: { name?: string } }) => item)).toEqual([
      expect.objectContaining({
        type: 'file',
        value: expect.objectContaining({ id: '/tmp/a.txt', name: '/tmp/a.txt' }),
      }),
      expect.objectContaining({
        type: 'file',
        value: expect.objectContaining({ id: '/tmp/b.txt', name: '/tmp/b.txt' }),
      }),
    ])
  })

  it('rejects more than 10 local paths without adding history', async () => {
    const filePaths = Array.from({ length: 11 }, (_, index) => `/tmp/file-${index}.txt`)
    openDialog.mockResolvedValueOnce({ canceled: false, filePaths })
    render(<AIChatMention onSelect={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.fileSystem' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^YakitButton.openFile/ }))
    })
    expect(yakitNotify).toHaveBeenCalledWith('warning', 'AIAddMaterialsPopover.attachmentLimitExceeded')
  })

  it('notifies when the local file dialog fails', async () => {
    openDialog.mockRejectedValueOnce(new Error('picker closed'))
    render(<AIChatMention onSelect={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.fileSystem' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^YakitButton.openFile/ }))
    })
    expect(yakitNotify).toHaveBeenCalledWith('error', 'AIAddMaterialsPopover.attachmentFailed')
  })

  it('passes the existing scene search to the workspace file tree when switching tabs', async () => {
    workspaceDirectories.mockReturnValue([{ path: '/workspace/code', isFolder: true }])
    vi.mocked(grpcQueryAIFocus).mockResolvedValue({ Data: [] })
    render(<AIChatMention onSelect={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'AiAgengt.focusMode' }))
    const search = screen.getByRole('textbox')
    fireEvent.change(search, { target: { value: 'S' } })
    fireEvent.click(await screen.findByRole('button', { name: 'AIMentionTabs.fileSystem' }))
    expect(search).toHaveValue('S')
    expect(await screen.findByRole('tree', { name: '/workspace/code' })).toHaveAttribute('data-search-query', 's')
  })

  it('opens the first visible tab when the welcome composer hides recently added', async () => {
    render(<AIChatMention onSelect={vi.fn()} filterMode={['recent']} />)

    expect(screen.queryByRole('button', { name: 'AIMentionTabs.recent' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AIMentionTabs.skill' })).toHaveAttribute(
      'data-mention-tab-active',
      'true',
    )
    expect(await screen.findByText('catalog-summary')).toBeInTheDocument()
    expect(loadRecentMentionResources).not.toHaveBeenCalled()
  })

  it('hides recently added when there are no displayable records and opens the skills tab', async () => {
    const recent = await loadRecentMentionResources('session-test')
    vi.mocked(loadRecentMentionResources).mockResolvedValueOnce({
      ...recent,
      skills: [],
      browserIDs: ['missing-browser'],
    })

    render(<AIChatMention onSelect={vi.fn()} />)

    expect(await screen.findByText('catalog-summary')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIMentionTabs.recent' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AIMentionTabs.skill' })).toHaveAttribute(
      'data-mention-tab-active',
      'true',
    )
  })

  it('moves the active scene row with arrow keys and selects it with Enter', async () => {
    vi.mocked(grpcQueryAIFocus).mockResolvedValue({
      Data: [
        { Name: 'summarize', Description: 'Summarize the text' } as AIFocus,
        { Name: 'translate', Description: 'Translate the text' } as AIFocus,
      ],
    })
    const editor = document.createElement('div')
    const onSelect = vi.fn()
    render(<AIChatMention onSelect={onSelect} keyboardTarget={() => editor} />)
    fireEvent.click(screen.getByRole('button', { name: 'AiAgengt.focusMode' }))
    const first = await screen.findByRole('option', { name: 'summarize' })
    const second = screen.getByRole('option', { name: 'translate' })
    expect(first).toHaveAttribute('aria-selected', 'true')

    fireEvent.keyDown(editor, { key: 'ArrowDown', keyCode: 40 })
    expect(second).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(editor, { key: 'ArrowUp', keyCode: 38 })
    expect(first).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })
    expect(onSelect).toHaveBeenCalledWith('focusMode', { id: 'summarize', name: 'summarize' })
  })

  it('searches recent results locally and switches tabs and rows with the editor keyboard', async () => {
    const editor = document.createElement('div')
    const onSelect = vi.fn()
    await act(async () => {
      render(<AIChatMention keyboardTarget={() => editor} onSelect={onSelect} />)
    })
    const first = await screen.findByRole('option', { name: /^recent-summary\b/ })
    const second = screen.getByRole('option', { name: /^recent-translate\b/ })
    const recentList = screen.getByRole('listbox')
    expect(within(recentList).getByText('recent-summary')).toBeInTheDocument()
    expect(loadRecentMentionResources).toHaveBeenCalledExactlyOnceWith('session-test')

    expect(first).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(editor, { key: 'ArrowDown', keyCode: 40 })
    expect(second).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })
    expect(onSelect).toHaveBeenCalledWith('forge', expect.objectContaining({ name: 'recent-translate' }))

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'summary' } })
    expect(within(recentList).getByText('recent-summary')).toBeInTheDocument()
    expect(within(recentList).queryByText('recent-translate')).toBeNull()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'no-matches' } })
    expect(screen.getByRole('button', { name: 'AIMentionTabs.recent' })).toBeInTheDocument()
    expect(within(recentList).getByText('AIMentionTabs.searchEmpty')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'summary' } })
    expect(loadRecentMentionResources).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(editor, { key: 'ArrowRight', keyCode: 39 })
    expect(screen.getByRole('button', { name: 'AIMentionTabs.skill' })).toHaveAttribute(
      'data-mention-tab-active',
      'true',
    )
    fireEvent.keyDown(editor, { key: 'ArrowLeft', keyCode: 37 })
    expect(screen.getByRole('button', { name: 'AIMentionTabs.recent' })).toHaveAttribute(
      'data-mention-tab-active',
      'true',
    )
  })

  it('ctrl 或 shift 点击多选，回车一次性提交，普通点击仍立即提交', async () => {
    const editor = document.createElement('div')
    const onSelect = vi.fn()
    const onSelectMany = vi.fn()
    await act(async () => {
      render(<AIChatMention keyboardTarget={() => editor} onSelect={onSelect} onSelectMany={onSelectMany} />)
    })
    const first = await screen.findByRole('option', { name: /^recent-summary\b/ })
    const second = screen.getByRole('option', { name: /^recent-translate\b/ })

    fireEvent.click(second)
    expect(onSelect).toHaveBeenCalledWith('forge', expect.objectContaining({ name: 'recent-translate' }))
    expect(onSelectMany).not.toHaveBeenCalled()

    fireEvent.click(first, { ctrlKey: true })
    fireEvent.click(second, { ctrlKey: true })
    fireEvent.click(second, { ctrlKey: true })
    fireEvent.click(first, { ctrlKey: true })
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })
    expect(onSelect).toHaveBeenLastCalledWith('forge', expect.objectContaining({ name: 'recent-summary' }))
    expect(onSelectMany).not.toHaveBeenCalled()

    await act(() => new Promise((resolve) => setTimeout(resolve, 250)))
    fireEvent.click(second, { shiftKey: true })
    expect(first).toHaveAttribute('aria-selected', 'true')
    expect(second).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(onSelectMany.mock.calls[0][0].map((item: { value?: { name?: string } }) => item.value?.name)).toEqual([
      'recent-summary',
      'recent-translate',
    ])
  })

  it('Ctrl+Enter 把当前高亮项加入多选，回车再一次性提交', async () => {
    const editor = document.createElement('div')
    const onSelect = vi.fn()
    const onSelectMany = vi.fn()
    await act(async () => {
      render(<AIChatMention keyboardTarget={() => editor} onSelect={onSelect} onSelectMany={onSelectMany} />)
    })
    const first = await screen.findByRole('option', { name: /^recent-summary\b/ })
    const second = screen.getByRole('option', { name: /^recent-translate\b/ })

    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13, ctrlKey: true })
    fireEvent.keyDown(editor, { key: 'ArrowDown', keyCode: 40 })
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13, ctrlKey: true })

    expect(onSelect).not.toHaveBeenCalled()
    expect(first).toHaveAttribute('aria-selected', 'true')
    expect(second).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })
    expect(onSelectMany.mock.calls[0][0].map((item: { value?: { name?: string } }) => item.value?.name)).toEqual([
      'recent-summary',
      'recent-translate',
    ])
  })

  it('Ctrl 的 mousedown 多选，随后的 click 被捕获吞掉且不会反选', async () => {
    const editor = document.createElement('div')
    const onSelect = vi.fn()
    const onSelectMany = vi.fn()
    await act(async () => {
      render(<AIChatMention keyboardTarget={() => editor} onSelect={onSelect} onSelectMany={onSelectMany} />)
    })
    const first = await screen.findByRole('option', { name: /^recent-summary\b/ })
    const second = screen.getByRole('option', { name: /^recent-translate\b/ })

    const toggle = (option: HTMLElement) => {
      fireEvent.mouseDown(option, { ctrlKey: true })
      fireEvent.mouseUp(option, { ctrlKey: true })
      fireEvent.click(option, { ctrlKey: true })
    }
    toggle(first)
    toggle(second)

    expect(onSelect).not.toHaveBeenCalled()
    expect(first).toHaveAttribute('aria-selected', 'true')
    expect(second).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })
    expect(onSelectMany.mock.calls[0][0].map((item: { value?: { name?: string } }) => item.value?.name)).toEqual([
      'recent-summary',
      'recent-translate',
    ])
  })

  it('Ctrl 按下后在弹层外松开，下一次普通点击仍会提交', async () => {
    const onSelect = vi.fn()
    await act(async () => {
      render(<AIChatMention onSelect={onSelect} onSelectMany={vi.fn()} />)
    })
    const first = await screen.findByRole('option', { name: /^recent-summary\b/ })
    const second = screen.getByRole('option', { name: /^recent-translate\b/ })

    fireEvent.mouseDown(first, { ctrlKey: true })
    fireEvent.mouseDown(second)
    fireEvent.click(second)
    expect(onSelect).toHaveBeenCalledWith('forge', expect.objectContaining({ name: 'recent-translate' }))
  })

  it('切到工具并多选后，输入框回车只提交工具，不把回车留给发送', async () => {
    vi.mocked(grpcQueryAIForge).mockImplementation(async ({ Pagination }) => ({
      Data: [skill(11, 'skill-a'), skill(12, 'skill-b')],
      Pagination,
      Total: 2,
    }))
    vi.mocked(grpcGetAIToolList).mockImplementation(async ({ Pagination }) => ({
      Tools: [
        { ID: 21, Name: 'tool-a', VerboseName: 'Tool A' },
        { ID: 22, Name: 'tool-b', VerboseName: 'Tool B' },
      ] as AITool[],
      Pagination,
      Total: 2,
    }))
    const editor = document.createElement('div')
    const onSelectMany = vi.fn()
    await act(async () => {
      render(<AIChatMention keyboardTarget={() => editor} onSelect={vi.fn()} onSelectMany={onSelectMany} />)
    })

    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.skill' }))
    const skillA = await screen.findByRole('option', { name: /skill-a/ })
    const skillB = screen.getByRole('option', { name: /skill-b/ })
    fireEvent.click(skillA, { ctrlKey: true })
    fireEvent.click(skillB, { ctrlKey: true })

    const toolTab = screen.getByRole('button', { name: 'AIMentionTabs.tool' })
    act(() => toolTab.focus())
    fireEvent.click(toolTab)
    const toolA = await screen.findByRole('option', { name: /Tool A/ })
    const toolB = screen.getByRole('option', { name: /Tool B/ })
    fireEvent.click(toolA, { ctrlKey: true })
    fireEvent.click(toolB, { ctrlKey: true })

    expect(fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })).toBe(false)
    expect(onSelectMany).toHaveBeenCalledTimes(1)
    expect(
      onSelectMany.mock.calls[0][0].map((item: { type?: string; value?: { name?: string } }) => item.type),
    ).toEqual(['tool', 'tool'])
    expect(onSelectMany.mock.calls[0][0].map((item: { value?: { name?: string } }) => item.value?.name)).toEqual([
      'Tool A',
      'Tool B',
    ])
  })

  it('moves focus from the clicked scene tab when switching tabs with the keyboard', () => {
    vi.mocked(useBrowserInstances).mockReturnValue({
      ...emptyBrowserState,
      instances: [browser('online', 'Online browser', true)],
    })
    render(<AIChatMention onSelect={vi.fn()} />)
    const sceneTab = screen.getByRole('button', { name: 'AiAgengt.focusMode' })
    const browserTab = screen.getByRole('button', { name: 'AIMentionTabs.browser' })

    act(() => sceneTab.focus())
    fireEvent.click(sceneTab)
    fireEvent.keyDown(sceneTab, { key: 'ArrowLeft', keyCode: 37 })

    expect(sceneTab).not.toHaveAttribute('data-mention-tab-active')
    expect(browserTab).toHaveAttribute('data-mention-tab-active', 'true')
    expect(browserTab).toHaveFocus()

    const search = screen.getByRole('textbox')
    act(() => search.focus())
    fireEvent.keyDown(search, { key: 'ArrowRight', keyCode: 39 })
    expect(sceneTab).toHaveAttribute('data-mention-tab-active', 'true')
    expect(search).toHaveFocus()
  })

  it('switches tabs immediately on the first arrow press and debounces repeated presses', async () => {
    vi.useFakeTimers()
    try {
      const editor = document.createElement('div')
      render(<AIChatMention keyboardTarget={() => editor} onSelect={vi.fn()} />)
      await act(async () => {})
      const skillTab = screen.getByRole('button', { name: 'AIMentionTabs.skill' })
      const knowledgeTab = screen.getByRole('button', { name: 'AIMentionTabs.knowledgeBase' })

      fireEvent.keyDown(editor, { key: 'ArrowRight', keyCode: 39 })
      expect(skillTab).toHaveAttribute('data-mention-tab-active', 'true')
      expect(fireEvent.keyDown(editor, { key: 'ArrowRight', keyCode: 39 })).toBe(false)
      fireEvent.keyDown(editor, { key: 'ArrowRight', keyCode: 39 })

      await act(() => vi.advanceTimersByTimeAsync(99))
      expect(skillTab).toHaveAttribute('data-mention-tab-active', 'true')
      await act(() => vi.advanceTimersByTimeAsync(1))
      expect(knowledgeTab).toHaveAttribute('data-mention-tab-active', 'true')
    } finally {
      vi.useRealTimers()
    }
  })

  it('groups recent attachments and filesystem references before skills', async () => {
    const recent = await loadRecentMentionResources('session-test')
    const attachment = { path: '/docs/notes.pdf', isFolder: false }
    vi.mocked(loadRecentMentionResources).mockResolvedValueOnce({
      ...recent,
      attachments: [attachment],
      files: [attachment, { path: '/docs/reports', isFolder: true }],
    })
    const onSelect = vi.fn()
    render(<AIChatMention onSelect={onSelect} />)
    expect(screen.queryByRole('button', { name: 'AIAddMaterialsPopover.attachments' })).toBeNull()
    await screen.findByText('AIMentionTabs.files (2)')
    const options = within(screen.getByRole('listbox')).getAllByRole('option')
    expect(options.map((option) => option.querySelector('[title]')?.textContent)).toEqual([
      'notes.pdf',
      'reports',
      'recent-summary',
      'recent-translate',
    ])
    fireEvent.click(options[1])
    expect(onSelect).toHaveBeenCalledWith('folder', expect.objectContaining({ name: '/docs/reports' }))
  })

  it('shows five recent items per group and expands only the group requested', async () => {
    const recent = await loadRecentMentionResources('session-test')
    vi.mocked(loadRecentMentionResources).mockResolvedValueOnce({
      ...recent,
      files: Array.from({ length: 6 }, (_, index) => ({ path: `/docs/report-${index + 1}.txt`, isFolder: false })),
      skills: Array.from({ length: 5 }, (_, index) => skill(index + 1, `recent-skill-${index + 1}`)),
      scenarios: Array.from({ length: 6 }, (_, index) => ({ Name: `recent-scenario-${index + 1}` }) as AIFocus),
    })
    const onSelect = vi.fn()
    render(<AIChatMention onSelect={onSelect} />)
    const files = within((await screen.findByText('AIMentionTabs.files (6)')).closest('section')!)
    const skills = within(screen.getByText('AIMentionTabs.skill (5)').closest('section')!)
    const scenarios = within(screen.getByText('AiAgengt.focusMode (6)').closest('section')!)

    expect(files.getAllByRole('option')).toHaveLength(5)
    expect(scenarios.getAllByRole('option')).toHaveLength(5)
    expect(skills.queryByRole('button', { name: 'AIMentionTabs.viewMore' })).not.toBeInTheDocument()

    fireEvent.click(files.getByRole('button', { name: 'AIMentionTabs.viewMore' }))
    expect(files.getAllByRole('option')).toHaveLength(6)
    expect(files.queryByRole('button', { name: 'AIMentionTabs.viewMore' })).not.toBeInTheDocument()
    expect(scenarios.getAllByRole('option')).toHaveLength(5)
    fireEvent.click(files.getByRole('option', { name: 'report-6.txt' }))
    expect(onSelect).toHaveBeenCalledWith('file', expect.objectContaining({ name: '/docs/report-6.txt' }))

    fireEvent.click(scenarios.getByRole('button', { name: 'AIMentionTabs.viewMore' }))
    expect(scenarios.getAllByRole('option')).toHaveLength(6)
  })

  it('paginates tools in the shared list and preserves keyboard selection across pages', async () => {
    let finishPage!: () => void
    const nextPage = new Promise<void>((resolve) => {
      finishPage = resolve
    })
    vi.mocked(grpcGetAIToolList).mockImplementation(async ({ Pagination }) => {
      if (Pagination.Page === 2) await nextPage
      const Tools = Array.from({ length: Pagination.Page === 1 ? 20 : 1 }, (_, index) => {
        const id = (Pagination.Page - 1) * 20 + index + 1
        return { ID: id, Name: `tool-${id}`, VerboseName: `Tool ${id}` } as AITool
      })
      return { Tools, Pagination, Total: 21 }
    })
    const editor = document.createElement('div')
    const onSelect = vi.fn()
    render(<AIChatMention onSelect={onSelect} keyboardTarget={() => editor} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.tool' }))

    const first = await screen.findByRole('option', { name: 'Tool 1' })
    expect(first).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(editor, { key: 'ArrowDown', keyCode: 40 })
    expect(screen.getByRole('option', { name: 'Tool 2' })).toHaveAttribute('aria-selected', 'true')

    const scroller = first.closest<HTMLElement>('.container')!
    fireEvent.scroll(scroller, { target: { scrollTop: 290 } })
    expect(await within(scroller).findByRole('img', { name: 'loading' })).toBeInTheDocument()
    await act(async () => finishPage())
    expect(await screen.findByRole('option', { name: 'Tool 21' })).toBeInTheDocument()
    expect(within(scroller).getByText('YakitEmpty.noMoreData')).toBeInTheDocument()
    expect(vi.mocked(grpcGetAIToolList).mock.calls.map(([request]) => request.Pagination.Page)).toEqual([1, 2])

    fireEvent.scroll(scroller, { target: { scrollTop: 0 } })
    expect(await screen.findByRole('option', { name: 'Tool 2' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(editor, { key: 'ArrowUp', keyCode: 38 })
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })
    expect(onSelect).toHaveBeenCalledWith(
      'tool',
      expect.objectContaining({ id: '1', name: 'Tool 1', originalName: 'tool-1' }),
    )
  })

  it.each(['all', 'added'] as const)(
    'keeps forgeType when selecting a yak template from the %s skill filter',
    async (filter) => {
      vi.mocked(grpcQueryAIForge).mockImplementation(async ({ Pagination }) => ({
        Data: [
          { Id: 11, ForgeName: 'skill-a', ForgeVerboseName: 'Skill A', ForgeType: 'skillmd', Description: 'skill' },
          { Id: 12, ForgeName: 'forge-a', ForgeVerboseName: 'Forge A', ForgeType: 'yak', Description: 'template' },
        ],
        Pagination,
        Total: 2,
      }))
      const editor = document.createElement('div')
      const onSelect = vi.fn()
      await act(async () => {
        render(
          <AIChatMention
            keyboardTarget={() => editor}
            onSelect={onSelect}
            materials={[{ mentionType: 'forge', mentionId: '12', mentionName: 'Forge A', name: 'forge-a' }]}
          />,
        )
      })
      fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.skill' }))
      expect(await screen.findByRole('option', { name: /Forge A/ })).toBeInTheDocument()
      if (filter === 'added') {
        fireEvent.click(screen.getByRole('button', { name: 'test-added-filter' }))
        expect(screen.queryByRole('option', { name: /Skill A/ })).not.toBeInTheDocument()
      }
      fireEvent.click(await screen.findByRole('option', { name: /Forge A/ }))
      fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })
      expect(onSelect).toHaveBeenCalledWith('forge', expect.objectContaining({ id: '12', forgeType: 'yak' }))
    },
  )

  it('sends catalog keywords to the backend and filters already-added rows locally', async () => {
    render(
      <AIChatMention
        onSelect={vi.fn()}
        materials={[{ mentionType: 'forge', mentionId: '7', mentionName: 'draft-outline', name: 'draft-outline' }]}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.skill' }))
    await screen.findByText('catalog-summary')

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'documents' } })
    await waitFor(() =>
      expect(grpcQueryAIForge).toHaveBeenLastCalledWith(
        expect.objectContaining({
          Filter: { Keyword: 'documents' },
        }),
      ),
    )
    expect(await screen.findByText('documents')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'test-added-filter' }))
    const remoteCalls = vi.mocked(grpcQueryAIForge).mock.calls.length
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'outline' } })
    expect(await screen.findByText('draft-outline')).toBeInTheDocument()
    await act(() => new Promise((resolve) => setTimeout(resolve, 250)))
    expect(grpcQueryAIForge).toHaveBeenCalledTimes(remoteCalls)
  })

  it.each([
    ['en', '@All Knowledge Bases'],
    ['zh-TW', '@所有知識庫'],
  ])('keeps the localized all-knowledge-bases name when selecting in %s', async (language, label) => {
    i18n.language = language
    const editor = document.createElement('div')
    const onSelect = vi.fn()
    render(<AIChatMention onSelect={onSelect} keyboardTarget={() => editor} />)
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.knowledgeBase' }))

    const option = await screen.findByRole('option', { name: label })
    expect(option).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(option)
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })

    expect(onSelect.mock.calls).toEqual([
      ['knowledgeBase', expect.objectContaining({ id: '@所有知识库', name: label })],
      ['knowledgeBase', expect.objectContaining({ id: '@所有知识库', name: label })],
    ])
  })

  it('searches cached knowledge bases by name and keeps added knowledge bases separate', async () => {
    const candidates = ['FORGE_VECTOR_INDEX', 'AI_TOOL_VECTOR_INDEX'].map(
      (name, index) =>
        ({ ID: String(index + 1), KnowledgeBaseName: name, Description: 'default description' }) as KnowledgeBaseItem,
    )
    useKnowledgeBase.setState({ knowledgeBases: candidates })
    render(
      <AIChatMention
        onSelect={vi.fn()}
        materials={[{ mentionType: 'knowledgeBase', mentionId: '3', mentionName: 'Local reference' }]}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'AIMentionTabs.knowledgeBase' }))
    expect(await screen.findByText('FORGE_VECTOR_INDEX')).toBeInTheDocument()
    expect(screen.getByText('AI_TOOL_VECTOR_INDEX')).toBeInTheDocument()

    const search = screen.getByRole('textbox')
    fireEvent.change(search, { target: { value: 'p' } })
    expect(await screen.findByText(en.AIMentionTabs.allKnowledgeBase)).toBeInTheDocument()
    expect(screen.queryByText('FORGE_VECTOR_INDEX')).not.toBeInTheDocument()
    expect(screen.queryByText('AI_TOOL_VECTOR_INDEX')).not.toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'tool' } })
    const toolIndex = await screen.findByRole('option', { name: /AI_TOOL_VECTOR_INDEX/ })
    expect(within(toolIndex).getByTestId('knowledge-icon-1')).toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'forge' } })
    expect(await screen.findByText('FORGE_VECTOR_INDEX')).toBeInTheDocument()
    expect(screen.queryByText('AI_TOOL_VECTOR_INDEX')).not.toBeInTheDocument()

    act(() => {
      useKnowledgeBase.setState({
        knowledgeBases: [{ ...candidates[0], KnowledgeBaseName: 'FORGE_DOCS' }, candidates[1]],
      })
    })
    expect(await screen.findByText('FORGE_DOCS')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'test-added-filter' }))
    fireEvent.change(search, { target: { value: 'local' } })
    expect(await screen.findByText('Local reference')).toBeInTheDocument()
    expect(screen.queryByText('FORGE_DOCS')).not.toBeInTheDocument()
    expect(grpcQueryKnowledgeBase).not.toHaveBeenCalled()
  })
})
