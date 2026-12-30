import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { VirtuosoMockContext } from 'react-virtuoso'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import HistoryChatList from '../HistoryChatList'
import styles from '../HistoryChatList.module.scss'
import type { AISession } from '../../../type/aiChat'
import { getCurrentWorkspace, setWorkspaceNames } from '../../../aiWorkspace/currentWorkspace'
import { useSessionWorkspaceModal } from '../../../aiWorkspace/SessionSpace/useSessionMenu'
import { AISessionDeleteCancelledError } from '../../utils'
import { YakitRoute } from '@/enums/yakitRoute'
import emiter from '@/utils/eventBus/eventBus'
import type { EditChatNameModalProps } from '../../../aiAgentType'
import type * as UtilModals from '../../../UtilModals'

const mocks = vi.hoisted(() => ({
  setActiveChat: vi.fn(),
  setSetting: vi.fn(),
  ensureSession: vi.fn(),
  setSessions: vi.fn(),
  removeSession: vi.fn(),
  updateTitle: vi.fn(),
  moveWorkspace: vi.fn(),
  notify: vi.fn(),
  newChat: vi.fn(),
  updatePagesDataCacheById: vi.fn(),
  pages: new Map(),
  getCurrentPageTabRouteKey: () => 'active-ai',
  realEditModal: false,
}))
const ctx = vi.hoisted(() => ({ activeChat: undefined as AISession | undefined }))
vi.mock('../HistoryChatList.module.scss', () => ({
  default: { 'history-item-active': 'history-item-active' },
}))
vi.mock('../../../useContext/useStore', () => ({
  default: () => ({ setting: { Source: 'ai' }, activeChat: ctx.activeChat }),
}))
vi.mock('../../../useContext/useDispatcher', () => ({ default: () => mocks }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('../../../defaultConstant', () => ({ YakitAIAgentPageID: 'ai-agent' }))
vi.mock('../../../UtilModals', async (importOriginal) => {
  const actual = await importOriginal<typeof UtilModals>()
  return {
    EditChatNameModal: (props: EditChatNameModalProps) => {
      if (mocks.realEditModal) return <actual.EditChatNameModal {...props} />
      const { visible, info, onCallback } = props
      return visible ? (
        <button onClick={() => onCallback(true, { ...info, Title: 'Renamed' })}>Save title</button>
      ) : null
    },
  }
})
vi.mock('../../../grpc', () => ({
  grpcUpdateAISessionTitle: mocks.updateTitle,
  grpcMoveAISessionWorkSpace: mocks.moveWorkspace,
}))
vi.mock('@/store/pageInfo', () => {
  const useMockPageInfo = <T,>(selector: (state: ReturnType<typeof pageInfo.getState>) => T) =>
    useStore(pageInfo, selector)
  return { usePageInfo: Object.assign(useMockPageInfo, { getState: () => ({ ...mocks, ...pageInfo.getState() }) }) }
})
vi.mock('../../HistoryChat', () => ({ onNewChat: mocks.newChat }))
vi.mock('../../utils', () => ({
  handAIHistoryChatRemove: mocks.removeSession,
  AISessionDeleteCancelledError: class extends Error {},
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: mocks.notify }))
vi.mock('@/components/yakitUI/YakitSolidLoading/YakitSolidLoading', () => ({
  YakitSolidLoading: () => <span role="status">session running</span>,
}))
vi.mock('@/pages/ai-re-act/hooks/useGetChatDataStoreKey', () => ({
  default: () => 'aiChatDataStore',
  AI_AGENT_HISTORY_AI_SOURCES: ['ai', 'im', ''],
}))
vi.mock('@/pages/ai-re-act/hooks/grpcApi', () => ({
  AITaskStatus: { inProgress: 'inProgress' },
  AISourceEnum: { aiAgent: 'ai', im: 'im', other: '' },
}))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: {
    ensureSession: mocks.ensureSession,
    get sessionStores() {
      return sessionStores
    },
    getSessionExecute: () => false,
  },
}))

const makeSessionState = () => {
  const store = createStore(() => ({ currentChatStatus: { status: 'idle' }, sessionTitleUpdate: 0 }))
  const subscribe = store.subscribe
  const unsubscribers: ReturnType<typeof vi.fn>[] = []
  store.subscribe = vi.fn((listener) => {
    const unsubscribe = vi.fn(subscribe(listener))
    unsubscribers.push(unsubscribe)
    return unsubscribe
  })
  return { store, unsubscribers }
}
const sessionStates = new Map<string, ReturnType<typeof makeSessionState>>()

const sessionStores = createStore(() => new Map<string, ReturnType<typeof makeSessionState>['store']>())
const publishSessionStores = () => {
  sessionStores.setState(new Map([...sessionStates].map(([id, state]) => [id, state.store])), true)
}

const sessions = Array.from({ length: 1960 }, (_, index) => ({
  SessionID: `session-${index}`,
  Title: `Session ${index}`,
  Source: 'ai',
  UpdatedAt: Math.floor(Date.now() / 1000) - index * 3600,
})) as AISession[]
const pageInfo = createStore(() => ({
  currentPageTabRouteKey: 'tab-0',
  queryPagesDataById: (route: YakitRoute, pageId: string) =>
    mocks.pages.get(route)?.pageList.find((page: { pageId: string }) => page.pageId === pageId),
}))
const WorkspaceHistory = ({ search, data }: { search: string; data: AISession[] }) => {
  const { openWorkspaceDialog, workspaceModal } = useSessionWorkspaceModal()
  return (
    <>
      <HistoryChatList
        search={search}
        sessionList={data}
        aiSource={['ai']}
        setSessions={mocks.setSessions}
        embedded
        onWorkspaceDialog={openWorkspaceDialog}
      />
      {workspaceModal}
    </>
  )
}
const view = (search = '', data = sessions) => (
  <VirtuosoMockContext.Provider value={{ viewportHeight: 480, itemHeight: 32 }}>
    <WorkspaceHistory search={search} data={data} />
  </VirtuosoMockContext.Provider>
)

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
})
beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(emiter, 'emit')
  mocks.realEditModal = false
  mocks.pages.set(YakitRoute.AI_Agent, {
    pageList: sessions.slice(0, 2).map((session, index) => ({
      pageId: `tab-${index}`,
      pageName: session.Title,
      pageParamsInfo: { aiAgentPageInfo: { session } },
    })),
  })
  ctx.activeChat = undefined
  pageInfo.setState({ currentPageTabRouteKey: 'tab-0' })
  sessionStates.clear()
  mocks.removeSession.mockResolvedValue(undefined)
  mocks.updateTitle.mockResolvedValue(undefined)
  mocks.ensureSession.mockImplementation((id: string) => {
    if (!sessionStates.has(id)) sessionStates.set(id, makeSessionState())
    return sessionStates.get(id)
  })
  publishSessionStores()
})
afterEach(() => {
  cleanup()
  setWorkspaceNames([])
  vi.restoreAllMocks()
})

const rowFor = (title: string) => screen.getByText(title).parentElement!.parentElement!
const extraFor = (title: string) => rowFor(title).lastElementChild as HTMLElement
const actionFor = (title: string, name: string) => {
  fireEvent.mouseEnter(rowFor(title))
  return within(rowFor(title)).getByRole('button', { name })
}
const openEditDialog = (title: string) => fireEvent.click(actionFor(title, 'HistoryChatList.editTitle'))
const openDeleteConfirm = (title: string) => fireEvent.click(actionFor(title, 'HistoryChatList.delete'))

describe('HistoryChatList viewport rendering', () => {
  const workspaces = Array.from({ length: 128 }, (_, i) => ({
    id: String(i + 1),
    name: `Project ${i + 1}`,
    directories: ['/code', `/folder-${i + 1}`],
  }))

  it('长标题保留完整提示，行内直接提供编辑、添加到工作区和删除操作', async () => {
    const title = 'Long session title '.repeat(20).trim()
    render(view('', [{ ...sessions[1], Title: title }]))
    const label = await screen.findByText(title)
    expect(label).toHaveAttribute('title', title)
    expect(label).toHaveClass('yakit-content-single-ellipsis')
    fireEvent.mouseEnter(rowFor(title))
    expect(
      within(rowFor(title))
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['HistoryChatList.editTitle', 'SessionSpace.addToWorkspace', 'HistoryChatList.delete'])
    fireEvent.click(actionFor(title, 'SessionSpace.addToWorkspace'))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
  })

  it.each(['HistoryChatList.editTitle', 'SessionSpace.addToWorkspace', 'HistoryChatList.delete'])(
    '操作按钮 %s 悬浮时显示提示',
    async (label) => {
      render(view('', [sessions[1]]))
      await screen.findByText('Session 1')
      const button = actionFor('Session 1', label)
      expect(button).not.toHaveAttribute('title')
      fireEvent.mouseEnter(button)
      expect(await screen.findByRole('tooltip')).toHaveTextContent(label)
    },
  )

  it('业务页内嵌历史不提供工作区移动入口', async () => {
    render(
      <VirtuosoMockContext.Provider value={{ viewportHeight: 480, itemHeight: 32 }}>
        <HistoryChatList search="" sessionList={[sessions[1]]} aiSource={['ai']} embedded />
      </VirtuosoMockContext.Provider>,
    )
    fireEvent.contextMenu(await screen.findByText('Session 1'))
    expect(await screen.findByText('HistoryChatList.editTitle')).toBeInTheDocument()
    expect(screen.queryByText('SessionSpace.addToWorkspace')).toBeNull()
  })

  it.each([1, 6, 7])('有 %i 个可选工作区时，移动菜单始终打开搜索弹窗并排除当前工作区', async (count) => {
    setWorkspaceNames(workspaces.slice(0, count + 1))
    render(view('', [{ ...sessions[1], WorkSpaceId: 1 }]))
    fireEvent.contextMenu(await screen.findByText('Session 1'))
    fireEvent.click(await screen.findByText('SessionSpace.moveToWorkspace'))
    const search = await screen.findByRole('combobox', { name: 'SessionSpace.searchWorkspace' })
    expect(screen.queryByText('Project 1')).toBeNull()
    expect(screen.getByText('SessionSpace.moveToUnbound')).toBeInTheDocument()
    fireEvent.change(search, { target: { value: `Project ${count + 1}` } })
    expect(await screen.findByRole('option', { selected: true })).toHaveTextContent(`Project ${count + 1}`)
    expect(mocks.moveWorkspace).not.toHaveBeenCalled()
  })

  it('没有工作区时仍打开搜索弹窗，可新建但不能解绑', async () => {
    setWorkspaceNames([])
    render(view('', [sessions[1]]))
    fireEvent.contextMenu(await screen.findByText('Session 1'))
    fireEvent.click(await screen.findByText('SessionSpace.addToWorkspace'))
    const search = await screen.findByRole('combobox', { name: 'SessionSpace.searchWorkspace' })
    expect(screen.getByText('SessionSpace.noAvailableWorkspace')).toBeInTheDocument()
    expect(screen.queryByText('SessionSpace.moveToUnbound')).toBeNull()
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(mocks.moveWorkspace).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('SessionSpace.createWorkspace'))
    expect(await screen.findByRole('textbox', { name: 'AIWorkspace.name' })).toHaveValue('')
  })

  it('大量工作区可以按目录搜索，回车只在输入法选词结束后执行移动', async () => {
    setWorkspaceNames(workspaces)
    mocks.moveWorkspace.mockResolvedValueOnce({ Id: 128, Name: 'Project 128', Directories: [] })
    render(view('', [sessions[1]]))
    fireEvent.contextMenu(await screen.findByText('Session 1'))
    fireEvent.click(await screen.findByText('SessionSpace.addToWorkspace'))
    const search = await screen.findByRole('combobox', { name: 'SessionSpace.searchWorkspace' })
    expect(screen.queryByText('SessionSpace.moveToUnbound')).toBeNull()
    expect(screen.getAllByRole('option').length).toBeLessThan(workspaces.length)
    fireEvent.change(search, { target: { value: ' FOLDER-128 ' } })
    expect(await screen.findByText('Project 128')).toBeInTheDocument()
    expect(screen.getByText('/folder-128')).toBeInTheDocument()
    fireEvent.keyDown(search, { key: 'Enter', isComposing: true })
    expect(mocks.moveWorkspace).not.toHaveBeenCalled()
    fireEvent.keyDown(search, { key: 'Enter' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mocks.moveWorkspace).toHaveBeenCalledOnce()
    expect(mocks.moveWorkspace).toHaveBeenCalledWith({
      SessionID: 'session-1',
      ExpectedWorkSpaceId: 0,
      WorkSpaceId: 128,
    })
  })

  it('搜索排除原工作区，空结果时回车不解绑，固定操作仍可用', async () => {
    setWorkspaceNames(workspaces)
    mocks.moveWorkspace.mockResolvedValueOnce({ Id: 0, Name: '', Directories: [] })
    render(view('', [{ ...sessions[1], WorkSpaceId: 128 }]))
    await screen.findByText('Session 1')
    fireEvent.click(actionFor('Session 1', 'SessionSpace.moveToWorkspace'))
    const search = await screen.findByRole('combobox', { name: 'SessionSpace.searchWorkspace' })
    fireEvent.change(search, { target: { value: 'Project 128' } })
    expect(await screen.findByText('SessionSpace.noMatchingWorkspace')).toBeInTheDocument()
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(mocks.moveWorkspace).not.toHaveBeenCalled()
    expect(screen.getByText('SessionSpace.createWorkspace')).toBeInTheDocument()
    fireEvent.click(screen.getByText('SessionSpace.moveToUnbound'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mocks.moveWorkspace).toHaveBeenCalledWith({
      SessionID: 'session-1',
      ExpectedWorkSpaceId: 128,
      WorkSpaceId: 0,
    })
  })

  it('目录重排不改变高亮目标，目标被删除后回车不移动其他工作区', async () => {
    setWorkspaceNames(workspaces)
    render(view('', [sessions[1]]))
    fireEvent.contextMenu(await screen.findByText('Session 1'))
    fireEvent.click(await screen.findByText('SessionSpace.addToWorkspace'))
    const search = await screen.findByRole('combobox', { name: 'SessionSpace.searchWorkspace' })
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Project 2')
    act(() => setWorkspaceNames([{ id: '129', name: 'New' }, ...workspaces]))
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Project 2')
    act(() => setWorkspaceNames(workspaces.slice(2)))
    expect(screen.queryByRole('option', { selected: true })).toBeNull()
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(mocks.moveWorkspace).not.toHaveBeenCalled()
    fireEvent.keyDown(search, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('会话被其他客户端移动后关闭过期选择器，不覆盖新归属', async () => {
    setWorkspaceNames(workspaces)
    mocks.moveWorkspace.mockRejectedValueOnce(new Error('session workspace binding changed; reload before retrying'))
    render(view('', [sessions[1]]))
    fireEvent.contextMenu(await screen.findByText('Session 1'))
    fireEvent.click(await screen.findByText('SessionSpace.addToWorkspace'))
    fireEvent.click(await screen.findByText('Project 1'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mocks.notify).toHaveBeenCalledWith('error', 'SessionSpace.workspaceChanged')
    expect(emiter.emit).toHaveBeenCalledWith('sessionData', JSON.stringify({ type: 'refresh' }))
    expect(getCurrentWorkspace()).toBeUndefined()
  })

  it('无匹配结果时将搜索词带入新建表单，取消不改变归属', async () => {
    setWorkspaceNames(workspaces.slice(0, 7))
    render(view('', [sessions[1]]))
    fireEvent.contextMenu(await screen.findByText('Session 1'))
    fireEvent.click(await screen.findByText('SessionSpace.addToWorkspace'))
    const search = await screen.findByRole('combobox', { name: 'SessionSpace.searchWorkspace' })
    fireEvent.change(search, { target: { value: '  项目文档  ' } })
    fireEvent.click(screen.getByText('SessionSpace.createWorkspace'))
    expect(await screen.findByRole('textbox', { name: 'AIWorkspace.name' })).toHaveValue('项目文档')
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mocks.moveWorkspace).not.toHaveBeenCalled()
  })

  it('右键把未绑定的历史会话加入已有工作区，不切走当前会话', async () => {
    setWorkspaceNames([{ id: '7', name: 'Alpha' }])
    mocks.moveWorkspace.mockResolvedValueOnce({ Id: 7, Name: 'Alpha', Directories: [] })
    render(view('', sessions.slice(0, 2)))
    fireEvent.contextMenu(await screen.findByText('Session 1'))
    fireEvent.click(await screen.findByText('SessionSpace.addToWorkspace'))
    const target = await screen.findByText('Alpha')
    expect(screen.queryByText('SessionSpace.moveToUnbound')).toBeNull()
    expect(screen.getByText('SessionSpace.createWorkspace')).toBeInTheDocument()
    fireEvent.click(target)
    expect(mocks.moveWorkspace).toHaveBeenCalledWith({ SessionID: 'session-1', ExpectedWorkSpaceId: 0, WorkSpaceId: 7 })
    await waitFor(() =>
      expect(emiter.emit).toHaveBeenCalledWith(
        'sessionData',
        JSON.stringify({ type: 'updateSession', sessionId: 'session-1', updates: { WorkSpaceId: 7 } }),
      ),
    )
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
    expect(getCurrentWorkspace()).toBeUndefined()
  })

  it('会话行消失后保留新建工作区表单，提交时仍移动打开菜单的会话', async () => {
    const source = { ...sessions[1], WorkSpaceId: 7 }
    const { rerender } = render(view('', [sessions[0], source]))
    fireEvent.contextMenu(await screen.findByText('Session 1'))
    fireEvent.click(await screen.findByText('SessionSpace.moveToWorkspace'))
    fireEvent.click(await screen.findByText('SessionSpace.createWorkspace'))
    const input = await screen.findByRole('textbox', { name: 'AIWorkspace.name' })
    fireEvent.change(input, { target: { value: 'New space' } })
    rerender(view('', [sessions[0]]))
    await waitFor(() => expect(screen.queryByText('Session 1')).toBeNull())
    expect(input).toHaveValue('New space')
    mocks.moveWorkspace.mockResolvedValueOnce({ Id: 8, Name: 'New space', Directories: [] })
    fireEvent.click(screen.getByRole('button', { name: 'AIWorkspace.create' }))
    expect(mocks.moveWorkspace).toHaveBeenCalledWith({
      SessionID: 'session-1',
      ExpectedWorkSpaceId: 7,
      NewWorkSpace: { Name: 'New space', Directories: [] },
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(getCurrentWorkspace()).toBeUndefined()
  })

  it('固定侧栏跟随当前页签高亮会话，切到非会话页时清空高亮', async () => {
    render(
      <VirtuosoMockContext.Provider value={{ viewportHeight: 480, itemHeight: 32 }}>
        <HistoryChatList search="" sessionList={sessions.slice(0, 2)} aiSource={['ai']} openChatInNewTab />
      </VirtuosoMockContext.Provider>,
    )
    await screen.findByText('Session 0')
    expect(rowFor('Session 0')).toHaveClass(styles['history-item-active'])
    act(() => pageInfo.setState({ currentPageTabRouteKey: 'tab-1' }))
    expect(rowFor('Session 0')).not.toHaveClass(styles['history-item-active'])
    expect(rowFor('Session 1')).toHaveClass(styles['history-item-active'])
    act(() => pageInfo.setState({ currentPageTabRouteKey: 'plugin-store' }))
    expect(rowFor('Session 1')).not.toHaveClass(styles['history-item-active'])
  })

  it('嵌入历史根据自身会话高亮，即使活动页签指向另一会话', async () => {
    ctx.activeChat = sessions[1]
    render(view('', sessions.slice(0, 2)))
    await screen.findByText('Session 1')
    expect(rowFor('Session 1')).toHaveClass(styles['history-item-active'])
    expect(rowFor('Session 0')).not.toHaveClass(styles['history-item-active'])
  })

  it('嵌入历史在 activeChat 为空时回退到当前页签会话高亮', async () => {
    ctx.activeChat = undefined
    render(view('', sessions.slice(0, 2)))
    await screen.findByText('Session 0')
    expect(rowFor('Session 0')).toHaveClass(styles['history-item-active'])
    expect(rowFor('Session 1')).not.toHaveClass(styles['history-item-active'])
  })

  it('多开 AI Tab 时，编辑弹窗和遮罩挂载到 body 并可保存', async () => {
    mocks.realEditModal = true
    const { container } = render(
      <>
        <div id="main-operator-page-body-hidden-ai" style={{ display: 'none' }}>
          <div id="ai-agent" />
        </div>
        <div id="main-operator-page-body-active-ai">
          <div id="ai-agent">
            <VirtuosoMockContext.Provider value={{ viewportHeight: 480, itemHeight: 32 }}>
              <HistoryChatList
                search=""
                sessionList={sessions.slice(0, 1)}
                aiSource={['ai']}
                setSessions={mocks.setSessions}
              />
            </VirtuosoMockContext.Provider>
          </div>
        </div>
      </>,
    )
    await screen.findByText('Session 0')
    openEditDialog('Session 0')

    const input = await screen.findByRole('textbox')
    await waitFor(() => expect(input).toBeVisible())
    expect(container).not.toContainElement(input)
    const mask = document.body.querySelector<HTMLElement>('.ant-modal-mask')
    expect(mask).toBeInTheDocument()
    expect(container).not.toContainElement(mask)
    expect(input).toHaveValue('Session 0')
    fireEvent.change(input, { target: { value: '修改后的标题' } })
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() =>
      expect(mocks.updateTitle).toHaveBeenCalledExactlyOnceWith({
        SessionID: sessions[0].SessionID,
        Title: '修改后的标题',
      }),
    )
    expect(mocks.updatePagesDataCacheById).toHaveBeenCalledWith(
      YakitRoute.AI_Agent,
      expect.objectContaining({ pageName: '修改后的标题' }),
    )
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
  })

  it('bounds mounted rows and session subscriptions for 1960 sessions', async () => {
    render(view())
    expect(await screen.findByText('Session 0')).toBeInTheDocument()
    expect(screen.queryByText('Session 1959')).not.toBeInTheDocument()
    expect(screen.getAllByText(/^Session \d+$/).length).toBeLessThan(40)
    expect(mocks.ensureSession).not.toHaveBeenCalled()
    expect(sessionStates.size).toBe(0)
    expect(screen.getByText('HistoryChatList.justNow')).toBeInTheDocument()
  })

  it('searches all history, including a session outside the initial viewport, and selects the correct row', async () => {
    const { rerender } = render(view())
    await screen.findByText('Session 0')
    rerender(view('Session 1959'))
    fireEvent.click(await screen.findByText('Session 1959'))
    expect(mocks.setActiveChat).toHaveBeenCalledWith(sessions[1959])
    expect(screen.queryByText('Session 0')).not.toBeInTheDocument()
    rerender(view())
    await waitFor(() => expect(screen.getByText('Session 0')).toBeInTheDocument())
  })

  it('handles empty history and a search with no matches without allocating session state', () => {
    const { rerender } = render(view('', []))
    expect(screen.queryByText(/^Session \d+$/)).not.toBeInTheDocument()
    expect(mocks.ensureSession).not.toHaveBeenCalled()
    rerender(view('no such session'))
    expect(screen.queryByText(/^Session \d+$/)).not.toBeInTheDocument()
    expect(mocks.ensureSession).not.toHaveBeenCalled()
  })

  it('starts observing a store registered after the row mounts and releases it on removal', async () => {
    render(view('', sessions.slice(0, 1)))
    await screen.findByText('Session 0')
    expect(within(rowFor('Session 0')).queryByRole('status')).not.toBeInTheDocument()
    const first = makeSessionState()
    first.store.setState({ currentChatStatus: { status: 'inProgress' } })
    act(() => {
      sessionStates.set('session-0', first)
      publishSessionStores()
    })
    expect(within(rowFor('Session 0')).getByRole('status')).toBeInTheDocument()
    act(() => {
      sessionStates.clear()
      publishSessionStores()
    })
    expect(within(rowFor('Session 0')).queryByRole('status')).not.toBeInTheDocument()
    expect(first.unsubscribers.every((fn) => fn.mock.calls.length === 1)).toBe(true)
    const restored = makeSessionState()
    act(() => {
      sessionStates.set('session-0', restored)
      publishSessionStores()
    })
    act(() => restored.store.setState({ currentChatStatus: { status: 'inProgress' } }))
    expect(within(rowFor('Session 0')).getByRole('status')).toBeInTheDocument()
  })

  it('releases subscriptions when a row leaves the filtered viewport and keeps session stores isolated', async () => {
    const data = sessions.slice(0, 2)
    for (const item of data) sessionStates.set(item.SessionID, makeSessionState())
    publishSessionStores()
    const { rerender, unmount } = render(view('', data))
    await screen.findByText('Session 0')
    const first = sessionStates.get(data[0].SessionID)!
    const second = sessionStates.get(data[1].SessionID)!
    expect(first.store).not.toBe(second.store)
    const originalSubscriptions = [...first.unsubscribers]
    expect(originalSubscriptions.length).toBeGreaterThan(0)
    act(() => first.store.setState({ currentChatStatus: { status: 'inProgress' } }))
    expect(within(rowFor('Session 0')).getByRole('status')).toBeInTheDocument()
    expect(within(rowFor('Session 1')).queryByRole('status')).not.toBeInTheDocument()
    expect(second.store.getState().currentChatStatus.status).toBe('idle')
    rerender(view('Session 1', data))
    await waitFor(() => expect(screen.queryByText('Session 0')).not.toBeInTheDocument())
    expect(originalSubscriptions.every((unsubscribe) => unsubscribe.mock.calls.length === 1)).toBe(true)
    rerender(view('', data))
    await screen.findByText('Session 0')
    expect(sessionStates.get(data[0].SessionID)).toBe(first)
    expect(first.store.getState().currentChatStatus.status).toBe('inProgress')
    expect(within(rowFor('Session 0')).getByRole('status')).toBeInTheDocument()
    act(() => first.store.setState({ currentChatStatus: { status: 'idle' } }))
    expect(within(rowFor('Session 0')).queryByRole('status')).not.toBeInTheDocument()
    unmount()
    expect([...sessionStates.values()].flatMap((s) => s.unsubscribers).every((fn) => fn.mock.calls.length === 1)).toBe(
      true,
    )
  })

  it('keeps a pending rename attached to its original session after reordering and filtering', async () => {
    const data = sessions.slice(0, 2)
    const inputParams = { defualtAIMentionCommandParams: [], forgeExec: { ruleContent: 'rule' } }
    Object.assign(mocks.pages.get(YakitRoute.AI_Agent)!.pageList[0].pageParamsInfo.aiAgentPageInfo, inputParams)
    const { rerender } = render(view('', data))
    await screen.findByText('Session 0')
    openEditDialog('Session 0')
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
    rerender(view('Session 1', [...data].reverse()))
    fireEvent.click(await screen.findByRole('button', { name: 'Save title' }))
    await waitFor(() =>
      expect(mocks.updateTitle).toHaveBeenCalledWith({ SessionID: data[0].SessionID, Title: 'Renamed' }),
    )
    const update = mocks.setSessions.mock.calls[0][0]
    expect(update(data)).toEqual([{ ...data[0], Title: 'Renamed' }, data[1]])
    expect(mocks.updatePagesDataCacheById).toHaveBeenCalledExactlyOnceWith(
      YakitRoute.AI_Agent,
      expect.objectContaining({
        pageId: 'tab-0',
        pageName: 'Renamed',
        pageParamsInfo: { aiAgentPageInfo: { ...inputParams, session: { ...data[0], Title: 'Renamed' } } },
      }),
    )
    expect(emiter.emit).toHaveBeenCalledWith(
      'sessionData',
      JSON.stringify({ type: 'updateSession', sessionId: data[0].SessionID, updates: { Title: 'Renamed' } }),
    )
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
  })

  it('未打开 Tab 的会话重命名成功后仍广播标题给最近会话列表', async () => {
    mocks.pages.clear()
    render(view('', sessions.slice(0, 1)))
    openEditDialog('Session 0')
    fireEvent.click(await screen.findByRole('button', { name: 'Save title' }))
    await waitFor(() =>
      expect(mocks.updateTitle).toHaveBeenCalledWith({ SessionID: sessions[0].SessionID, Title: 'Renamed' }),
    )
    expect(mocks.updatePagesDataCacheById).not.toHaveBeenCalled()
    expect(emiter.emit).toHaveBeenCalledWith(
      'sessionData',
      JSON.stringify({ type: 'updateSession', sessionId: sessions[0].SessionID, updates: { Title: 'Renamed' } }),
    )
  })

  it('keeps the page title unchanged when manual rename fails', async () => {
    mocks.updateTitle.mockRejectedValue(new Error('offline'))
    render(view('', sessions.slice(0, 1)))
    openEditDialog('Session 0')
    fireEvent.click(await screen.findByRole('button', { name: 'Save title' }))
    await waitFor(() => expect(mocks.notify).toHaveBeenCalled())
    expect(mocks.updatePagesDataCacheById).not.toHaveBeenCalled()
    expect(mocks.setSessions).not.toHaveBeenCalled()
    expect(emiter.emit).not.toHaveBeenCalledWith('sessionData', expect.stringContaining('"type":"updateSession"'))
  })

  it('keeps delete actions visible when moving from the row into its confirmation popup', async () => {
    render(view('', sessions.slice(0, 2)))
    await screen.findByText('Session 0')
    const row = rowFor('Session 0')
    const actions = extraFor('Session 0')
    expect(actions.style.display).toBe('')
    fireEvent.mouseEnter(row)
    openDeleteConfirm('Session 0')
    const popup = await screen.findByText('HistoryChatList.deleteConfirm')
    fireEvent.mouseLeave(row)
    fireEvent.mouseEnter(popup)
    expect(actions).toHaveStyle({ display: 'flex' })
    expect(extraFor('Session 1').style.display).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.cancel' }))
    await waitFor(() => expect(actions.style.display).toBe(''))
    expect(mocks.removeSession).not.toHaveBeenCalled()
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
  })

  it.each(['resolved', 'rejected'] as const)(
    'keeps delete actions visible while pending and releases them when %s',
    async (outcome) => {
      let finishDelete!: () => void
      mocks.removeSession.mockReturnValueOnce(
        new Promise<void>((resolve, reject) => {
          finishDelete = () => (outcome === 'resolved' ? resolve() : reject(new Error('offline')))
        }),
      )
      render(view('', sessions.slice(0, 2)))
      await screen.findByText('Session 0')
      const button = actionFor('Session 0', 'HistoryChatList.delete')
      const actions = extraFor('Session 0')
      openDeleteConfirm('Session 0')
      fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
      fireEvent.mouseLeave(rowFor('Session 0'))
      expect(button).toHaveClass('yakit-btn-loading')
      expect(actions).toHaveStyle({ display: 'flex' })
      await act(async () => finishDelete())
      await waitFor(() => expect(button).not.toHaveClass('yakit-btn-loading'))
      expect(actions.style.display).toBe('')
      expect(mocks.setActiveChat).not.toHaveBeenCalled()
    },
  )

  it('requires confirmation and deletes only the selected session after reordering', async () => {
    const data = sessions.slice(0, 2)
    const { rerender } = render(view('', data))
    await screen.findByText('Session 0')
    rerender(view('', [...data].reverse()))
    openDeleteConfirm('Session 0')
    expect(mocks.removeSession).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.cancel' }))
    expect(mocks.removeSession).not.toHaveBeenCalled()
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
    openDeleteConfirm('Session 0')
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(mocks.setSessions).toHaveBeenCalledWith([data[1]]))
    expect(mocks.removeSession).toHaveBeenCalledExactlyOnceWith({
      grpcDeleteAISessionParams: { Filter: { SessionID: [data[0].SessionID], Source: ['ai'] } },
      handleClearAIImageParams: { chatDataStoreKey: 'aiChatDataStore', sessionID: [data[0].SessionID] },
      deleteSessionsParams: { sessionIds: [data[0].SessionID], source: [] },
    })
    expect(emiter.emit).toHaveBeenCalledWith('sessionData', JSON.stringify({ type: 'refresh' }))
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
  })

  it('删除一条时按全量列表去掉该会话，不用当前子集覆盖', async () => {
    const visible = sessions.slice(0, 1)
    const other = { ...sessions[2], SessionID: 'other-workspace', Title: '其它空间' }
    const full = [visible[0], other]
    render(
      <VirtuosoMockContext.Provider value={{ viewportHeight: 480, itemHeight: 32 }}>
        <HistoryChatList
          search=""
          sessionList={visible}
          aiSource={['ai']}
          getSessions={() => full}
          setSessions={mocks.setSessions}
          embedded
        />
      </VirtuosoMockContext.Provider>,
    )
    openDeleteConfirm('Session 0')
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(mocks.setSessions).toHaveBeenCalledWith([other]))
  })

  it.each([
    ['cancelled', 1],
    ['failed', 1],
    ['cancelled', 2],
    ['failed', 2],
  ] as const)(
    'preserves history when deletion is %s with %i sessions without an unhandled rejection',
    async (reason, count) => {
      const data = sessions.slice(0, count)
      mocks.removeSession.mockRejectedValueOnce(
        reason === 'cancelled' ? new AISessionDeleteCancelledError() : new Error('offline'),
      )
      render(view('', data))
      await screen.findByText('Session 0')
      openDeleteConfirm('Session 0')
      fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
      await waitFor(() => expect(mocks.setSessions).toHaveBeenCalledWith(data))
      expect(screen.getByText('Session 0')).toBeInTheDocument()
      if (count > 1) expect(screen.getByText('Session 1')).toBeInTheDocument()
      expect(mocks.setActiveChat).not.toHaveBeenCalled()
      expect(mocks.newChat).not.toHaveBeenCalled()
      expect(emiter.emit).not.toHaveBeenCalledWith('sessionData', JSON.stringify({ type: 'refresh' }))
      if (reason === 'cancelled') expect(mocks.notify).not.toHaveBeenCalled()
      else expect(mocks.notify).toHaveBeenCalledWith('error', 'HistoryChatList.deleteFailed')
    },
  )

  it('opens a new chat only after the last session has actually been deleted', async () => {
    let finishDelete!: () => void
    mocks.removeSession.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishDelete = resolve
      }),
    )
    render(view('', sessions.slice(0, 1)))
    await screen.findByText('Session 0')
    openDeleteConfirm('Session 0')
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    expect(mocks.newChat).not.toHaveBeenCalled()
    expect(mocks.setSessions).not.toHaveBeenCalled()
    await act(async () => finishDelete())
    await waitFor(() => expect(mocks.setSessions).toHaveBeenCalledWith([]))
    expect(emiter.emit).toHaveBeenCalledWith('sessionData', JSON.stringify({ type: 'refresh' }))
    expect(mocks.newChat).toHaveBeenCalledTimes(1)
    expect(mocks.setActiveChat).toHaveBeenCalledExactlyOnceWith(undefined)
  })

  it('删除当前打开的会话后回欢迎页：直接清空 activeChat（嵌入页 NEW_CHAT 无 pageId）', async () => {
    const data = sessions.slice(0, 2)
    ctx.activeChat = data[0]
    render(view('', data))
    await screen.findByText('Session 0')
    openDeleteConfirm('Session 0')
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(mocks.setSessions).toHaveBeenCalledWith([data[1]]))
    expect(emiter.emit).toHaveBeenCalledWith('sessionData', JSON.stringify({ type: 'refresh' }))
    expect(mocks.newChat).toHaveBeenCalledExactlyOnceWith(false, undefined)
    expect(mocks.setActiveChat).toHaveBeenCalledExactlyOnceWith(undefined)
  })

  it('renders untrusted long titles as text and separates session keys from date group keys', async () => {
    const errors = vi.spyOn(console, 'error')
    const title = '<img src=x onerror=alert(1)><script>alert(1)</script>' + '历史'.repeat(4096)
    const data = [{ ...sessions[0], SessionID: 'group:justNow', Title: title }, sessions[1]]
    const { container, rerender } = render(view('', data))
    expect(await screen.findByText(title)).toHaveAttribute('title', title)
    expect(container.querySelector('img, script, iframe')).toBeNull()
    rerender(view('', [...data].reverse()))
    fireEvent.click(screen.getByText(title))
    expect(mocks.setActiveChat).toHaveBeenCalledWith(data[0])
    expect(errors.mock.calls.some((args) => args.some((value) => String(value).includes('same key')))).toBe(false)
  })

  it('选中历史会话时从 StartParams 恢复 SingleModelMode', async () => {
    const data = [
      {
        ...sessions[0],
        SessionID: 'sess-single-model',
        Title: 'Single Model Session',
        StartParams: { SingleModelMode: true, EnablePlan: false },
      },
    ] as AISession[]
    render(view('', data))
    fireEvent.click(await screen.findByText('Single Model Session'))
    expect(mocks.setActiveChat).toHaveBeenCalledWith(data[0])
    expect(mocks.setSetting).toHaveBeenCalled()
    const updater = mocks.setSetting.mock.calls[0][0] as (old: Record<string, unknown>) => Record<string, unknown>
    expect(updater({ SingleModelMode: false, EnablePlan: true })).toMatchObject({
      SingleModelMode: true,
      EnablePlan: false,
    })
  })

  it('多个工作空间默认折叠，第一次点击展开；只有一个时默认展开', async () => {
    const grouped = [
      {
        SessionID: 'ws-a',
        Title: '空间甲会话',
        Source: 'ai',
        UpdatedAt: 1,
        WorkSpaceId: 1,
        StartParams: { WorkSpaceId: 999 },
      },
      {
        SessionID: 'ws-b',
        Title: '空间乙会话',
        Source: 'ai',
        UpdatedAt: 1,
        WorkSpaceId: 2,
        StartParams: { WorkSpaceId: 999 },
      },
    ] as AISession[]
    const { rerender } = render(
      <VirtuosoMockContext.Provider value={{ viewportHeight: 480, itemHeight: 32 }}>
        <HistoryChatList
          search=""
          sessionList={grouped}
          aiSource={['ai']}
          embedded
          groupBy="workspace"
          workspaceNames={{ '1': '空间甲', '2': '空间乙' }}
        />
      </VirtuosoMockContext.Provider>,
    )
    expect(await screen.findByText('空间甲')).toBeInTheDocument()
    expect(screen.queryByText('空间甲会话')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('空间甲'))
    expect(await screen.findByText('空间甲会话')).toBeInTheDocument()

    rerender(
      <VirtuosoMockContext.Provider value={{ viewportHeight: 480, itemHeight: 32 }}>
        <HistoryChatList
          search=""
          sessionList={[grouped[0]]}
          aiSource={['ai']}
          embedded
          groupBy="workspace"
          workspaceNames={{ '1': '空间甲' }}
        />
      </VirtuosoMockContext.Provider>,
    )
    expect(await screen.findByText('空间甲会话')).toBeInTheDocument()
  })

  it('搜索时展开多工作空间命中分组，不因默认折叠隐藏会话', async () => {
    const grouped = [
      {
        SessionID: 'ws-a',
        Title: '空间甲命中',
        Source: 'ai',
        UpdatedAt: 1,
        WorkSpaceId: 1,
        StartParams: { WorkSpaceId: 999 },
      },
      {
        SessionID: 'ws-b',
        Title: '空间乙命中',
        Source: 'ai',
        UpdatedAt: 1,
        WorkSpaceId: 2,
        StartParams: { WorkSpaceId: 999 },
      },
      {
        SessionID: 'ws-c',
        Title: '其它会话',
        Source: 'ai',
        UpdatedAt: 1,
        WorkSpaceId: 3,
        StartParams: { WorkSpaceId: 999 },
      },
    ] as AISession[]
    render(
      <VirtuosoMockContext.Provider value={{ viewportHeight: 480, itemHeight: 32 }}>
        <HistoryChatList
          search="命中"
          sessionList={grouped}
          aiSource={['ai']}
          embedded
          groupBy="workspace"
          workspaceNames={{ '1': '空间甲', '2': '空间乙', '3': '空间丙' }}
        />
      </VirtuosoMockContext.Provider>,
    )
    expect(await screen.findByText('空间甲命中')).toBeInTheDocument()
    expect(screen.getByText('空间乙命中')).toBeInTheDocument()
    expect(screen.queryByText('其它会话')).not.toBeInTheDocument()
  })
})
