import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { createStore } from 'zustand/vanilla'
import { create } from 'zustand'
import emiter from '@/utils/eventBus/eventBus'
import type * as SplitPanelsModule from '../FileTreeSplitPanels/FileTreeSplitPanels'
import { compileReactModule } from '@/utils/__test__/helpers/compileReactModule'

const context = vi.hoisted(() => ({
  sessionId: 'session-1',
  rawData: { draftMaterials: { files: [] as { path: string }[] } },
}))
const store = createStore(() => ({ grpcFolders: [] as string[], draftMaterialsUpdate: 0 }))
const secondStore = createStore(() => ({ grpcFolders: [], draftMaterialsUpdate: 0 }))
const secondRawData = { draftMaterials: { files: [{ path: 'second.txt' }] } }
const sessionStores = createStore(
  () =>
    new Map([
      ['session-1', { renderStore: store }],
      ['session-2', { renderStore: secondStore }],
    ]),
)
const pages = create(() => ({
  currentPageTabRouteKey: 'ai-agent-[a]-1',
  getCurrentPageTabRouteKey: () => pages.getState().currentPageTabRouteKey,
  getCurrentSelectPageId: vi.fn(() => ''),
  draftSessionId: '',
  queryPagesDataById: vi.fn((route: string, pageId: string) => {
    if (route !== 'ai-agent') return
    if (pageId === route) {
      return { route, pageParamsInfo: { aiAgentPageInfo: { draftSessionId: pages.getState().draftSessionId } } }
    }
    if (pageId.startsWith('ai-agent-')) {
      const session = { SessionID: pageId === 'ai-agent-[b]-2' ? 'session-2' : context.sessionId }
      return { route, pageParamsInfo: { aiAgentPageInfo: { session } } }
    }
  }),
}))
vi.mock('@/store/pageInfo', () => ({ usePageInfo: pages }))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: {
    sessionStores,
    ensureSession: (id: string) => ({
      store: sessionStores.getState().get(id),
      rawData: id === 'session-2' ? secondRawData : context.rawData,
    }),
  },
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('../../../components/aiFileSystemList/store/useCustomFolder', () => ({ useCustomFolder: () => [] }))
vi.mock('../../../components/aiFileSystemList/FileTreeSystemListWrapper/FileTreeSystemListWrapper', () => ({
  default: ({
    addedFilePaths,
    onRemoveAddedFile,
    path,
  }: {
    addedFilePaths: string[]
    onRemoveAddedFile: (path: string) => void
    path: string[]
  }) => (
    <div>
      <span data-testid="folder-paths">{JSON.stringify(path)}</span>
      <span data-testid="added-file-paths">{JSON.stringify(addedFilePaths)}</span>
      <button onClick={() => onRemoveAddedFile('first.txt')}>remove</button>
    </div>
  ),
}))
vi.mock('../../FileTreeDrop/FileTreeDrop', () => ({
  default: ({ children }: { children: (value: { setDragSource: () => void }) => ReactNode }) =>
    children({ setDragSource: vi.fn() }),
}))
vi.mock('@/utils/eventBus/eventBus', () => ({ default: { emit: vi.fn() } }))
vi.mock('@/pages/yakRunner/SplitView/SplitView', () => ({
  SplitView: ({ elements }: { elements: { element: ReactNode }[] }) => (
    <>
      {elements.map((item, index) => (
        <div key={index}>{item.element}</div>
      ))}
    </>
  ),
}))

const { default: FileTreeSplitPanels } = await compileReactModule<typeof SplitPanelsModule>(
  import.meta.url,
  '../FileTreeSplitPanels/FileTreeSplitPanels.tsx',
)

beforeEach(() => {
  context.sessionId = 'session-1'
  context.rawData = { draftMaterials: { files: [] } }
  store.setState({ grpcFolders: [], draftMaterialsUpdate: 0 })
  pages.setState({ currentPageTabRouteKey: 'ai-agent-[a]-1', draftSessionId: '' })
  pages.getState().getCurrentSelectPageId.mockReturnValue('')
  vi.mocked(emiter.emit).mockClear()
})
afterEach(cleanup)

describe('文件资料回显（启用 React Compiler）', () => {
  it('基础 AI 路由优先读取当前选中的子页签', () => {
    pages.getState().getCurrentSelectPageId.mockReturnValue('ai-agent-[b]-2')
    pages.setState({ currentPageTabRouteKey: 'ai-agent' })
    render(<FileTreeSplitPanels setSelected={vi.fn()} />)
    expect(screen.getByTestId('added-file-paths')).toHaveTextContent('["second.txt"]')
    expect(pages.getState().getCurrentSelectPageId).toHaveBeenCalledWith('ai-agent')
    expect(pages.getState().queryPagesDataById).toHaveBeenCalledWith('ai-agent', 'ai-agent-[b]-2')
  })
  it('活动会话更新产物目录后显示文件分区', () => {
    render(<FileTreeSplitPanels setSelected={vi.fn()} />)
    act(() => store.setState({ grpcFolders: ['/session-1/artifacts'] }))
    expect(
      screen.getAllByTestId('folder-paths').some((item) => item.textContent?.includes('/session-1/artifacts')),
    ).toBe(true)
    act(() => pages.setState({ currentPageTabRouteKey: 'ai-agent-[b]-2' }))
    expect(
      screen.getAllByTestId('folder-paths').some((item) => item.textContent?.includes('/session-1/artifacts')),
    ).toBe(false)
  })
  it('资料计数更新后重新计算路径，包括原数组中的添加和移除', () => {
    render(<FileTreeSplitPanels setSelected={vi.fn()} />)
    expect(screen.getByTestId('added-file-paths')).toHaveTextContent('[]')

    act(() => {
      context.rawData.draftMaterials.files.push({ path: 'first.txt' })
      store.setState({ draftMaterialsUpdate: 1 })
    })
    expect(screen.getByTestId('added-file-paths')).toHaveTextContent('["first.txt"]')

    act(() => {
      context.rawData.draftMaterials.files.splice(0)
      store.setState({ draftMaterialsUpdate: 2 })
    })
    expect(screen.getByTestId('added-file-paths')).toHaveTextContent('[]')
  })

  it('切换会话时，即使计数相同也读取新会话的路径', () => {
    context.rawData.draftMaterials.files.push({ path: 'first.txt' })
    render(<FileTreeSplitPanels setSelected={vi.fn()} />)
    expect(screen.getByTestId('added-file-paths')).toHaveTextContent('["first.txt"]')

    act(() => pages.setState({ currentPageTabRouteKey: 'ai-agent-[b]-2' }))

    expect(screen.getByTestId('added-file-paths')).toHaveTextContent('["second.txt"]')
  })

  it('非 AI 页面清空素材路径，即使上一会话仍有素材', () => {
    context.rawData.draftMaterials.files.push({ path: 'first.txt' })
    render(<FileTreeSplitPanels setSelected={vi.fn()} />)
    expect(screen.getByTestId('added-file-paths')).toHaveTextContent('["first.txt"]')
    act(() => pages.setState({ currentPageTabRouteKey: 'plugin-store' }))
    expect(screen.getByTestId('added-file-paths')).toHaveTextContent('[]')
  })

  it('AI 页签缺少会话 ID 时返回空素材', () => {
    context.sessionId = ''
    context.rawData.draftMaterials.files.push({ path: 'old.txt' })
    render(<FileTreeSplitPanels setSelected={vi.fn()} />)
    expect(screen.getByTestId('added-file-paths')).toHaveTextContent('[]')
  })

  it('固定页按当前草稿显示和移除附件，切换新草稿后清空旧标记', () => {
    context.rawData.draftMaterials.files.push({ path: 'first.txt' })
    pages.setState({ currentPageTabRouteKey: 'ai-agent', draftSessionId: 'session-1' })
    render(<FileTreeSplitPanels setSelected={vi.fn()} />)
    expect(screen.getByTestId('added-file-paths')).toHaveTextContent('["first.txt"]')
    fireEvent.click(screen.getByRole('button', { name: 'remove' }))
    expect(emiter.emit).toHaveBeenCalledWith(
      'removeAIFileMaterial',
      JSON.stringify({ sessionId: 'session-1', path: 'first.txt' }),
    )
    act(() => pages.setState({ draftSessionId: 'new-draft' }))
    expect(screen.getByTestId('added-file-paths')).toHaveTextContent('[]')
  })

  it('移除素材时发送当前页签会话 ID', () => {
    render(<FileTreeSplitPanels setSelected={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'remove' }))
    expect(emiter.emit).toHaveBeenCalledWith(
      'removeAIFileMaterial',
      JSON.stringify({ sessionId: 'session-1', path: 'first.txt' }),
    )
    expect(pages.getState().queryPagesDataById).toHaveBeenCalledWith('ai-agent', 'ai-agent-[a]-1')
  })
})
