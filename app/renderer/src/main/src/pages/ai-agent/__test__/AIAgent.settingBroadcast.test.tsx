import { ipcRendererMock } from '../../ai-re-act/hooks/__test__/setupElectron'
import type { ReactNode } from 'react'
import type * as AIAgentChatModule from '../aiAgentChat/AIAgentChat'
import type { AIAgentChatProps } from '../aiAgentChat/type'
import type { AIAgentChatLayoutProps } from '../aiAgentChat/AIAgentChatLayout/AIAgentChatLayout'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { yakitNotify } from '@/utils/notification'
import emiter from '@/utils/eventBus/eventBus'
import { persistAIAgentChatSetting, serializeAIAgentChatSetting } from '../utils/aiAgentChatSettingCache'
import { AIAgentSettingDefault, createWelcomeChat, defaultAIGlobalConfig } from '../defaultConstant'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'
import cloneDeep from 'lodash/cloneDeep'
import { AIAgent } from '../AIAgent'
import { getCurrentWorkspace, setCurrentWorkspace, setWorkspaceNames } from '../aiWorkspace/currentWorkspace'
import type { AISession, QueryAISessionResponse } from '../type/aiChat'
import { grpcQueryAISession } from '../grpc'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { YakitRoute } from '@/enums/yakitRoute'
import { YakitRouteToPageInfo } from '@/routes/newRoute'
import { globalSessionEngine } from '../../ai-re-act/hooks/ChatMultiSessionController'
import { setExperimentalCoding } from '../coding/experimentalCodingStore'
import { emptyCodingBinding } from '../coding/binding'

const ipc = vi.hoisted(() => ({
  useChatIPC: vi.fn(),
  onSend: vi.fn(),
  onStart: vi.fn(),
  renderRealChat: false,
  detachPendingChat: vi.fn(),
  cancelPendingChat: vi.fn(),
  onClose: vi.fn(),
  queryPagesDataById: vi.fn(),
  currentPageTabRouteKey: '',
  getCurrentPageTabRouteKey: () => 'ai-agent',
  updatePagesDataCacheById: vi.fn(),
  pages: new Map(),
  sessions: new Map(),
  showHistory: false,
  showModeControls: false,
  pendingChat: undefined as undefined | { status: string; streamToken: string },
  prepareWelcomeStore: false,
  chatMounted: vi.fn(),
  chatUnmounted: vi.fn(),
  setSettingForSessionBySession: new Map<
    string,
    (sessionId: string, action: (current: Record<string, unknown>) => Record<string, unknown>) => void
  >(),
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))

vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn(),
  setRemoteValue: vi.fn(),
}))

vi.mock('@/routes/newRoute', () => ({ YakitRouteToPageInfo: { 'ai-agent': { label: 'AIAgent' } } }))

vi.mock('../grpc', () => ({ grpcQueryAISession: vi.fn() }))

vi.mock('@/utils/notification', () => ({
  failed: vi.fn(),
  yakitNotify: vi.fn(),
}))

vi.mock('../browserInstances/browserInstanceStore', () => ({
  useBrowserInstances: () => ({
    instances: [],
    pending: [],
    selectedId: '',
    loading: false,
    error: '',
  }),
}))

vi.mock('../historyChat/HistoryChatList/hook/useSessionList', () => ({
  default: () => [{ sessions: [] }, { setSessions: vi.fn() }],
}))
vi.mock('../historyChat/HistoryChatList/HistoryChatList', () => ({
  default: () => null,
  DAY_MS: 86400000,
  getChatTimestamp: () => 0,
}))
vi.mock('../aiChatWelcome/AIChatWelcomeSideSetting', () => ({ SideSettingButton: () => null }))
vi.mock('../historyChat/utils', async () => ({
  ...(await import('../historyChat/deleteSource')),
  AISessionDeleteCancelledError: class extends Error {},
  handAIHistoryChatRemove: vi.fn(),
}))
vi.mock('../../ai-re-act/hooks/useGetChatDataStoreKey', () => ({
  default: () => 'ai',
  getImageStoreKeyByAISource: () => 'ai',
}))
vi.mock('@/components/yakitUI/YakitResizeBox/YakitResizeBox', () => ({
  YakitResizeBox: ({ firstNode, secondNode }: { firstNode: ReactNode; secondNode: ReactNode }) => (
    <>
      {firstNode}
      {secondNode}
    </>
  ),
}))

vi.mock('../aiBottomSideBar/AIBottomSideBar', () => ({
  AIBottomSideBar: () => null,
}))

vi.mock('../aiBottomDetails/AIBottomDetails', () => ({
  AIBottomDetails: () => null,
}))

vi.mock('../../yakRunner/SplitView/SplitView', () => ({
  SplitView: ({ elements }: { elements: { element: ReactNode }[] }) => (
    <>
      {elements.map((item, index) => (
        <div key={index}>{item.element}</div>
      ))}
    </>
  ),
}))

vi.mock('../aiAgentChat/AIAgentChat', async (importOriginal) => {
  const { AIAgentChat: RealChat } = await importOriginal<typeof AIAgentChatModule>()
  const { useContext, useEffect } = await import('react')
  const { CodingAgentControls } = await import('../coding/CodingAgentControls')
  const { default: AIAgentContext } = await import('../useContext/AIAgentContext')
  return {
    AIAgentChat: (props: AIAgentChatProps) => {
      const { store, dispatcher } = useContext(AIAgentContext)
      if (store.activeChat?.SessionID && dispatcher.setSettingForSession) {
        ipc.setSettingForSessionBySession.set(store.activeChat.SessionID, dispatcher.setSettingForSession as never)
      }
      if (ipc.prepareWelcomeStore && store.activeChat?.isDraftSession && store.activeChat.SessionID) {
        globalSessionEngine.ensureSession(store.activeChat.SessionID)
      }
      useEffect(() => {
        ipc.chatMounted()
        return () => ipc.chatUnmounted()
      }, [])
      useEffect(() => {
        if (
          !ipc.renderRealChat &&
          store.activeChat?.isDraftSession &&
          globalSessionEngine.sessionStores.getState().has(store.activeChat.SessionID)
        ) {
          globalSessionEngine.ensureSession(store.activeChat.SessionID).meta.pendingWelcomeInput = undefined
        }
      }, [store.activeChat?.SessionID])
      return (
        <div>
          {ipc.renderRealChat && <RealChat {...props} />}
          {ipc.showModeControls && <CodingAgentControls />}
          <button
            onClick={() => {
              dispatcher.setActiveChat((current) =>
                current
                  ? {
                      ...current,
                      StartParams: { ...current.StartParams, AICallTokenLimit: 600 },
                    }
                  : current,
              )
              dispatcher.setSetting((current) => ({ ...current, AICallTokenLimit: 600 }))
            }}
          >
            change-token-limit
          </button>
          <span data-testid="review-policy">{store.setting.ReviewPolicy}</span>
          <button onClick={() => dispatcher.setSetting((current) => ({ ...current, ReviewPolicy: 'yolo' }))}>
            change-review-policy
          </button>
          <button onClick={() => dispatcher.setSetting((current) => ({ ...current, AIReviewRiskControlScore: 0 }))}>
            clear-review-risk-score
          </button>
          <span data-testid="memory">{String(!!store.setting.DisableMemoryTriage)}</span>
          <span data-testid="goal">{store.setting.Strategy?.GoalMinIterations}</span>
          <span data-testid="enable-plan">{String(!!store.setting.EnablePlan)}</span>
          <span data-testid="setting">{JSON.stringify(store.setting)}</span>
          <span data-testid="active-chat">{JSON.stringify(store.activeChat)}</span>
          <span data-testid="active-title">{store.activeChat?.Title}</span>
          <span data-testid="active-session">
            {store.activeChat?.isDraftSession ? 'welcome' : store.activeChat?.SessionID}
          </span>
          <span data-testid="welcome-session">
            {store.activeChat?.isDraftSession ? store.activeChat.SessionID : ''}
          </span>
          <button onClick={() => dispatcher.setActiveChat({ SessionID: 'history' } as AISession)}>
            select-history
          </button>
          <button onClick={() => dispatcher.setActiveChat({ SessionID: 'created', isCreate: false } as AISession)}>
            select-created-history
          </button>
          <button onClick={() => dispatcher.setActiveChat(createWelcomeChat())}>back-to-welcome</button>
          <button onClick={() => dispatcher.setActiveChat(undefined)}>ignore-empty-session</button>
          <button onClick={() => dispatcher.setActiveChat(() => undefined)}>ignore-empty-session-updater</button>
          <button
            onClick={() =>
              dispatcher.setActiveChat({
                SessionID: 'created',
                Title: '你好',
                isDraftSession: false,
                isCreate: true,
              } as AISession)
            }
          >
            create-session
          </button>
          <button type="button" onClick={() => dispatcher.setSetting((s) => ({ ...s, EnablePlan: true }))}>
            turn-on-plan
          </button>
        </div>
      )
    },
  }
})

vi.mock('../../ai-re-act/hooks/useChatIPC', () => ({
  useChatIPC: (...args: unknown[]) => {
    ipc.useChatIPC(...args)
    return {
      pendingChat: ipc.pendingChat,
      onStart: ipc.onStart,
      onSend: ipc.onSend,
      onClose: ipc.onClose,
      onUpdatePageId: vi.fn(),
      detachPendingChat: ipc.detachPendingChat,
      cancelPendingChat: ipc.cancelPendingChat,
    }
  },
}))

vi.mock('@/store/pageInfo', () => ({
  usePageInfo: Object.assign((select: (state: typeof ipc) => unknown) => select(ipc), { getState: () => ipc }),
}))
vi.mock('../../ai-re-act/hooks/ChatMultiSessionController', async () => {
  const { createStore } = await import('zustand/vanilla')
  const { createChatStore } = await import('../../ai-re-act/hooks/chatStore')
  const { AIAgentSettingDefault } = await import('../defaultConstant')
  const sessionStores = createStore(() => new Map())
  return {
    globalSessionEngine: {
      sessionStores,
      canStartExecutingSession: vi.fn(() => true),
      isSessionClosing: () => false,
      getSessionExecute: () => false,
      registerDraftSession: vi.fn(),
      discardUnsentDraft: vi.fn(),
      updateSessionConfig: vi.fn(),
      flushDeferredSessionStores: vi.fn(),
      ensureSession: (id: string) => {
        if (!ipc.sessions.has(id)) {
          ipc.sessions.set(id, {
            store: createChatStore(),
            rawData: { sessionTitle: '' },
            meta: {},
            request: { ...AIAgentSettingDefault },
          })
          sessionStores.setState(new Map(sessionStores.getState()).set(id, ipc.sessions.get(id).store), true)
        }
        return ipc.sessions.get(id)
      },
    },
  }
})

vi.mock('../../KnowledgeBase/hooks/useKnowledgeBase', () => ({
  useKnowledgeBase: () => ({ initialize: vi.fn(), knowledgeBases: [] }),
}))
vi.mock('../aiAgentChat/AIAgentChatLayout/AIAgentChatLayout', () => ({
  AIAgentChatLayout: ({ mode, initialDraft, onTriageSubmit }: AIAgentChatLayoutProps) =>
    mode === 'welcome' ? (
      <button onClick={() => onTriageSubmit({ qs: initialDraft?.markdown ?? '首问' })}>
        {initialDraft ? 'retry-draft' : 'submit-welcome'}
      </button>
    ) : null,
}))
vi.mock('@/components/yakitUI/YakitHint/YakitHint', () => ({ YakitHint: () => null }))
vi.mock('../components/aiReActChatReview/AIReActChatReview', () => ({ AIReActChatReview: () => null }))
vi.mock('../components/aiMilkdownInput/utils', () => ({ aiInputWithParamsTemplate: vi.fn() }))
vi.mock('../aiToolList/utils', () => ({ grpcGetAIToolById: vi.fn() }))
vi.mock('@/pages/plugins/utils', () => ({ apiCancelDebugPlugin: vi.fn() }))
vi.mock('../aiModelList/utils', () => ({
  isForcedSetAIModal: vi.fn(),
  grpcGetAIGlobalConfig: vi.fn().mockResolvedValue({}),
  grpcSetAIGlobalConfig: vi.fn().mockResolvedValue(null),
}))
vi.mock('@/pages/yakRunner/utils', () => ({ isYaklangScriptDeliveryPath: vi.fn() }))
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({ YakitModalConfirm: vi.fn() }))
vi.mock('../../KnowledgeBase/hooks/useMultipleHoldGRPCStream', () => ({
  default: () => [[], { tokens: [] }],
}))

const getRemoteValueMock = vi.mocked(getRemoteValue)
const setRemoteValueMock = vi.mocked(setRemoteValue)
const querySessionMock = vi.mocked(grpcQueryAISession)
const sessionResponse = (Data: AISession[]): QueryAISessionResponse => ({
  Data,
  Total: Data.length,
  Pagination: { Page: 1, Limit: 20, OrderBy: 'id', Order: 'desc' },
})
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

describe('AIAgent 配置广播', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAIGlobalConfigStore.setState({
      aiGlobalConfig: { ...defaultAIGlobalConfig },
      persistedAiGlobalConfig: { ...defaultAIGlobalConfig },
      configSavePending: false,
    })
    ipc.setSettingForSessionBySession.clear()
    ipc.currentPageTabRouteKey = ''
    ipc.showHistory = false
    ipc.showModeControls = false
    ipc.pendingChat = undefined
    setExperimentalCoding(false)
    ipc.prepareWelcomeStore = false
    ipc.renderRealChat = false
    ipc.pages.clear()
    ipc.sessions.clear()
    globalSessionEngine.sessionStores.setState(new Map(), true)
    ipc.updatePagesDataCacheById.mockReset().mockImplementation((route, node) => {
      const pageList = ipc.pages.get(route)?.pageList || []
      const otherPages = pageList.filter((item) => item.pageId !== node.pageId)
      ipc.pages.set(route, { pageList: [...otherPages, node] })
    })
    ipc.queryPagesDataById.mockReturnValue({ pageId: 'test', pageName: 'AI Agent', pageParamsInfo: {} })
    getRemoteValueMock.mockReset()
    setRemoteValueMock.mockReset()
    // 未关注初始化结果的用例保留查询中状态，避免隐式模拟会话已删除。
    querySessionMock.mockReset().mockImplementation(() => deferred<QueryAISessionResponse>().promise)
    getRemoteValueMock.mockResolvedValue(
      JSON.stringify({
        ReviewPolicy: 'yolo',
        DisableMemoryTriage: true,
        Strategy: { GoalMinIterations: 9, MaxSubAgents: 4 },
      }),
    )
    setRemoteValueMock.mockResolvedValue(undefined)
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as typeof ResizeObserver
    }
  })

  it('只有当前标签页上报可见会话，离开后清除可见状态', () => {
    const a = <AIAgent pageId="a" initialSession={{ SessionID: 'session-a' } as AISession} />
    const b = <AIAgent pageId="b" initialSession={{ SessionID: 'session-b' } as AISession} />
    const selected = () =>
      ipcRendererMock.invoke.mock.calls
        .filter(([method]) => method === 'set-os-notification-session')
        .map(([, id]) => id)
    ipc.currentPageTabRouteKey = 'a'
    const first = render(a)
    const second = render(b)
    expect(selected()).toEqual(['session-a'])
    ipc.currentPageTabRouteKey = 'b'
    first.rerender(<AIAgent pageId="a" />)
    second.rerender(<AIAgent pageId="b" />)
    expect(selected()).toEqual(['session-a', '', 'session-b'])
    first.unmount()
    expect(selected().at(-1)).toBe('session-b')
    second.unmount()
    expect(selected().at(-1)).toBe('')
  })

  it('会话审核编辑保存全局默认，欢迎页实时跟随而已有会话保持各自审核设置', async () => {
    let cache = JSON.stringify({ ...AIAgentSettingDefault, ReviewPolicy: 'manual', AIReviewRiskControlScore: 0.6 })
    getRemoteValueMock.mockImplementation(async () => cache)
    setRemoteValueMock.mockImplementation(async (key, value) => {
      if (key === RemoteAIAgentGV.AIAgentChatSetting) cache = String(value)
    })
    const sessions = ['review-a', 'review-b'].map((SessionID) => ({
      SessionID,
      Title: SessionID,
      StartParams: { ReviewPolicy: 'manual', AIReviewRiskControlScore: 0.6 },
    })) as AISession[]
    querySessionMock.mockImplementation(async ({ Filter }) =>
      sessionResponse(sessions.filter((session) => Filter?.SessionID?.includes(session.SessionID))),
    )
    sessions.forEach((session) =>
      globalSessionEngine.ensureSession(session.SessionID).store.setState({ execute: true }),
    )
    const a = within(render(<AIAgent pageId="review-a" initialSession={sessions[0]} />).container)
    const b = within(render(<AIAgent pageId="review-b" initialSession={sessions[1]} />).container)
    const drafts = ['welcome-a', 'welcome-b'].map((pageId) => within(render(<AIAgent pageId={pageId} />).container))
    await act(async () => {})
    fireEvent.click(a.getByText('change-review-policy'))
    fireEvent.click(a.getByText('clear-review-risk-score'))
    await waitFor(() => expect(JSON.parse(cache)).toMatchObject({ ReviewPolicy: 'yolo', AIReviewRiskControlScore: 0 }))
    expect(a.getByTestId('review-policy')).toHaveTextContent('yolo')
    expect(JSON.parse(a.getByTestId('setting').textContent!).AIReviewRiskControlScore).toBe(0)
    expect(b.getByTestId('review-policy')).toHaveTextContent('manual')
    expect(JSON.parse(b.getByTestId('setting').textContent!).AIReviewRiskControlScore).toBe(0.6)
    await waitFor(() => {
      for (const draft of drafts) {
        expect(draft.getByTestId('review-policy')).toHaveTextContent('yolo')
        expect(JSON.parse(draft.getByTestId('setting').textContent!).AIReviewRiskControlScore).toBe(0)
      }
    })
    const laterDraft = within(render(<AIAgent pageId="later-welcome" />).container)
    await waitFor(() => expect(laterDraft.getByTestId('review-policy')).toHaveTextContent('yolo'))
    expect(JSON.parse(laterDraft.getByTestId('setting').textContent!).AIReviewRiskControlScore).toBe(0)

    fireEvent.click(a.getByText('change-token-limit'))
    await waitFor(() => expect(JSON.parse(b.getByTestId('setting').textContent!).AICallTokenLimit).toBe(600))
    await act(async () => {
      await persistAIAgentChatSetting({ ReviewPolicy: 'ai', AIReviewRiskControlScore: 0.8 })
    })
    expect(a.getByTestId('review-policy')).toHaveTextContent('yolo')
    expect(JSON.parse(a.getByTestId('setting').textContent!).AIReviewRiskControlScore).toBe(0)
    expect(b.getByTestId('review-policy')).toHaveTextContent('manual')
    expect(JSON.parse(b.getByTestId('setting').textContent!).AIReviewRiskControlScore).toBe(0.6)
    for (const draft of [...drafts, laterDraft]) {
      expect(draft.getByTestId('review-policy')).toHaveTextContent('ai')
      expect(JSON.parse(draft.getByTestId('setting').textContent!).AIReviewRiskControlScore).toBe(0.8)
    }
    expect(JSON.parse(cache)).toMatchObject({
      ReviewPolicy: 'ai',
      AIReviewRiskControlScore: 0.8,
      AICallTokenLimit: 600,
    })
    const newestDraft = within(render(<AIAgent pageId="newest-welcome" />).container)
    await waitFor(() => expect(newestDraft.getByTestId('review-policy')).toHaveTextContent('ai'))
    expect(JSON.parse(newestDraft.getByTestId('setting').textContent!).AIReviewRiskControlScore).toBe(0.8)
    expect(ipc.onSend).not.toHaveBeenCalled()
  })

  it.each(['plan', 'shared'])('全局写入未完成时会话 %s 编辑保留全局共享字段', async (edit) => {
    let cache = JSON.stringify({ ...AIAgentSettingDefault, DisableMemoryTriage: false })
    getRemoteValueMock.mockImplementation(async () => cache)
    const pending = deferred<void>()
    setRemoteValueMock.mockImplementation(async (_key, value) => {
      await pending.promise
      cache = String(value)
    })
    render(<AIAgent pageId="concurrent-global" />)
    await act(async () => {})
    let globalWrite!: ReturnType<typeof persistAIAgentChatSetting>
    act(() => {
      globalWrite = persistAIAgentChatSetting({ DisableMemoryTriage: true })
    })
    await waitFor(() => expect(setRemoteValueMock).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByText(edit === 'plan' ? 'turn-on-plan' : 'change-token-limit'))
    await act(async () => {
      pending.resolve()
      await globalWrite
    })
    await waitFor(() => expect(screen.getByTestId('memory')).toHaveTextContent('true'))
    expect(setRemoteValueMock).toHaveBeenCalledTimes(edit === 'plan' ? 1 : 2)
    expect(JSON.parse(cache).DisableMemoryTriage).toBe(true)
    if (edit === 'plan') {
      expect(screen.getByTestId('enable-plan')).toHaveTextContent('true')
      expect(JSON.parse(cache)).not.toHaveProperty('EnablePlan')
    } else {
      expect(JSON.parse(cache).AICallTokenLimit).toBe(600)
      expect(JSON.parse(screen.getByTestId('setting').textContent!).AICallTokenLimit).toBe(600)
    }
  })

  it('共享保存失败仅应用到当前会话，并提示用户', async () => {
    const a = within(render(<AIAgent pageId="draft-a" />).container)
    const b = within(render(<AIAgent pageId="draft-b" />).container)
    await waitFor(() => expect(a.getByTestId('review-policy')).toHaveTextContent('yolo'))
    await waitFor(() => expect(b.getByTestId('review-policy')).toHaveTextContent('yolo'))
    const previous = JSON.parse(b.getByTestId('setting').textContent!).AICallTokenLimit
    setRemoteValueMock.mockRejectedValueOnce(new Error('SetKey failed'))
    fireEvent.click(a.getByText('change-token-limit'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'AIChatSetting.sharedSaveFailed'))
    expect(JSON.parse(a.getByTestId('setting').textContent!).AICallTokenLimit).toBe(600)
    expect(JSON.parse(b.getByTestId('setting').textContent!).AICallTokenLimit).toBe(previous)
  })

  it('运行中的页面忽略广播内审核字段，保留本会话策略', async () => {
    const session = { SessionID: 'review-session', Title: '审核策略' } as AISession
    querySessionMock.mockResolvedValue(
      sessionResponse([{ ...session, StartParams: { ReviewPolicy: 'yolo' } } as AISession]),
    )
    const { store } = globalSessionEngine.ensureSession(session.SessionID)
    store.setState({ execute: true })
    render(<AIAgent pageId="test" initialSession={session} />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    expect(ipc.onSend).not.toHaveBeenCalled()

    const broadcast = () =>
      emiter.emit('onAIAgentChatSettingChange', JSON.stringify({ ReviewPolicy: 'manual', AIReviewRiskControlScore: 0 }))
    act(broadcast)
    expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo')
    expect(JSON.parse(screen.getByTestId('setting').textContent!).AIReviewRiskControlScore).toBe(
      AIAgentSettingDefault.AIReviewRiskControlScore,
    )
    act(broadcast)
    expect(ipc.onSend).not.toHaveBeenCalled()
  })

  it('固定欢迎页保留被拒绝的草稿，交接首问后切换新 ID，进入正式会话后清除草稿 ID', () => {
    ipc.renderRealChat = true
    const pageId = YakitRoute.AI_Agent
    const params = { defualtAIMentionCommandParams: [] }
    const node = { pageId, pageName: 'AI Agent', pageParamsInfo: { aiAgentPageInfo: params } }
    ipc.pages.set(pageId, { pageList: [node] })
    ipc.queryPagesDataById.mockImplementation((route, id) =>
      ipc.pages.get(route)?.pageList.find((page) => page.pageId === id),
    )
    const pageInfo = () => ipc.queryPagesDataById(pageId, pageId).pageParamsInfo.aiAgentPageInfo
    const draft = createWelcomeChat()
    render(<AIAgent pageId={pageId} initialSession={draft} />)
    expect(pageInfo()).toEqual({ ...params, draftSessionId: draft.SessionID })
    vi.mocked(globalSessionEngine.canStartExecutingSession).mockReturnValueOnce(false)
    fireEvent.click(screen.getByText('submit-welcome'))
    expect(pageInfo().draftSessionId).toBe(draft.SessionID)
    fireEvent.click(screen.getByText('submit-welcome'))
    expect(globalSessionEngine.ensureSession(draft.SessionID).meta.pendingWelcomeInput?.qs).toBe('首问')
    const nextId = screen.getByTestId('welcome-session').textContent
    expect(nextId).not.toBe(draft.SessionID)
    expect(pageInfo().draftSessionId).toBe(nextId)
    expect(pageInfo().session).toBeUndefined()
    fireEvent.click(screen.getByText('select-history'))
    expect(pageInfo().session.SessionID).toBe('history')
    expect(pageInfo().draftSessionId).toBeUndefined()
  })

  it('草稿重置和切到历史时释放旧草稿，StrictMode 首次挂载不清理', () => {
    const draft = createWelcomeChat()
    render(<AIAgent pageId="welcome-tab" initialSession={draft} />, { reactStrictMode: true })

    expect(globalSessionEngine.registerDraftSession).toHaveBeenCalledWith(draft.SessionID, 'welcome-tab')
    expect(globalSessionEngine.discardUnsentDraft).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('back-to-welcome'))

    const nextId = screen.getByTestId('welcome-session').textContent
    expect(nextId).not.toBe(draft.SessionID)
    expect(globalSessionEngine.discardUnsentDraft).toHaveBeenCalledExactlyOnceWith(draft.SessionID, 'welcome-tab')
    expect(globalSessionEngine.registerDraftSession).toHaveBeenLastCalledWith(nextId, 'welcome-tab')
    fireEvent.click(screen.getByText('select-history'))
    expect(globalSessionEngine.discardUnsentDraft).toHaveBeenLastCalledWith(nextId, 'welcome-tab')
  })

  it.each([false, true])('新标签保留首问完整配置，消费后不读取缓存覆盖（StrictMode=%s）', async (reactStrictMode) => {
    const session = createWelcomeChat()
    const transferredSetting = {
      ...AIAgentSettingDefault,
      EnablePlan: true,
      SyncPerceptionTrigger: true,
      SingleModelMode: true,
      DisableMemoryTriage: true,
      Strategy: {
        ...AIAgentSettingDefault.Strategy,
        EnableGoalMode: true,
        EnableMultiAgent: true,
        GoalMinIterations: 7,
        MaxSubAgents: 5,
      },
    }
    const pendingCache = deferred<string>()
    getRemoteValueMock.mockReturnValue(pendingCache.promise)
    const { meta, request } = globalSessionEngine.ensureSession(session.SessionID)
    Object.assign(meta, {
      pendingWelcomeInput: { qs: 'hello' },
    })
    Object.assign(request, cloneDeep(transferredSetting))
    const view = render(<AIAgent pageId="submitted-tab" initialSession={session} />, { reactStrictMode })
    expect(meta.pendingWelcomeInput).toBeUndefined()
    expect(request).toEqual(transferredSetting)
    expect(JSON.parse(screen.getByTestId('setting').textContent!)).toEqual(transferredSetting)
    expect(getRemoteValueMock).not.toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentChatSetting)
    expect(querySessionMock).not.toHaveBeenCalled()
    expect(globalSessionEngine.sessionStores.getState().size).toBe(1)
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
    transferredSetting.Strategy.GoalMinIterations = 99
    await act(async () => {
      pendingCache.resolve(JSON.stringify({ ...AIAgentSettingDefault, EnablePlan: false }))
    })
    view.rerender(<AIAgent pageId="submitted-tab" initialSession={session} />)
    expect(screen.getByTestId('goal')).toHaveTextContent('7')
    expect(screen.getByTestId('enable-plan')).toHaveTextContent('true')
    expect(getRemoteValueMock).not.toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentChatSetting)
  })

  it.each(['恢复期间', '恢复后'])('首问被拒绝，%s修改全局审核，重试使用最新策略和零阈值', async (timing) => {
    ipc.renderRealChat = true
    const session = createWelcomeChat()
    const { meta, request } = globalSessionEngine.ensureSession(session.SessionID)
    const initialCache = JSON.stringify({ ReviewPolicy: 'yolo', AIReviewRiskControlScore: 0.8 })
    let cache = initialCache
    const readStarted = deferred<void>()
    const pendingRead = deferred<string>()
    let firstRead = true
    getRemoteValueMock.mockImplementation(async (key) => {
      if (key !== RemoteAIAgentGV.AIAgentChatSetting) return ''
      if (firstRead) {
        firstRead = false
        readStarted.resolve()
        if (timing === '恢复期间') return pendingRead.promise
      }
      return cache
    })
    setRemoteValueMock.mockImplementation(async (_key, value) => {
      cache = String(value)
    })
    meta.pendingWelcomeInput = { qs: '重试首问' }
    Object.assign(request, { ReviewPolicy: 'ai', AIReviewRiskControlScore: 0, EnablePlan: true })
    vi.mocked(globalSessionEngine.canStartExecutingSession).mockReturnValueOnce(false)
    render(<AIAgent pageId="recovered-draft" initialSession={session} />)
    await act(async () => {
      await readStarted.promise
    })
    expect(ipc.onStart).not.toHaveBeenCalled()
    if (timing === '恢复后') {
      expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo')
    } else {
      expect(screen.queryByRole('button', { name: 'retry-draft' })).toBeNull()
    }

    await act(async () => {
      await persistAIAgentChatSetting({ ReviewPolicy: 'ai', AIReviewRiskControlScore: 0 })
      pendingRead.resolve(initialCache)
    })
    fireEvent.click(await screen.findByRole('button', { name: 'retry-draft' }))
    expect(ipc.onStart).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        sessionId: session.SessionID,
        params: expect.objectContaining({
          Params: expect.objectContaining({
            UserQuery: '重试首问',
            ReviewPolicy: 'ai',
            AIReviewRiskControlScore: 0,
            EnablePlan: true,
          }),
        }),
      }),
    )
  })

  it('预建欢迎草稿读取全局审核，保留其他会话配置', async () => {
    const session = createWelcomeChat()
    const { request } = globalSessionEngine.ensureSession(session.SessionID)
    Object.assign(request, { ReviewPolicy: 'manual', AIReviewRiskControlScore: 0.4, AICallTokenLimit: 777 })
    render(<AIAgent pageId="seeded-welcome" initialSession={session} />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    expect(JSON.parse(screen.getByTestId('setting').textContent!).AICallTokenLimit).toBe(777)
  })

  it('预建草稿的延迟全局读取保留期间的审核编辑', async () => {
    const session = createWelcomeChat()
    globalSessionEngine.ensureSession(session.SessionID)
    const pending = deferred<string>()
    getRemoteValueMock.mockReturnValue(pending.promise)
    render(<AIAgent pageId="late-welcome" initialSession={session} />)
    fireEvent.click(screen.getByText('change-review-policy'))
    await act(async () => {
      pending.resolve(JSON.stringify({ ...AIAgentSettingDefault, ReviewPolicy: 'ai' }))
    })
    expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo')
  })

  it('预建草稿的延迟读取不会覆盖切换后的正式会话', async () => {
    const session = createWelcomeChat()
    globalSessionEngine.ensureSession(session.SessionID)
    const pending = deferred<string>()
    getRemoteValueMock.mockReturnValue(pending.promise)
    querySessionMock.mockResolvedValue(
      sessionResponse([{ SessionID: 'history', StartParams: { ReviewPolicy: 'manual' } } as AISession]),
    )
    render(<AIAgent pageId="navigated-welcome" initialSession={session} />)
    fireEvent.click(screen.getByText('select-history'))
    await waitFor(() => expect(screen.getByTestId('active-session')).toHaveTextContent('history'))
    await act(async () => {
      pending.resolve(JSON.stringify({ ...AIAgentSettingDefault, ReviewPolicy: 'yolo' }))
    })
    expect(screen.getByTestId('review-policy')).toHaveTextContent('manual')
  })
  it.each([false, true])(
    '项目草稿保留路由中的编程配置，仅继承全局审核偏好（StrictMode=%s）',
    async (reactStrictMode) => {
      ipc.prepareWelcomeStore = true
      const setting = {
        ...AIAgentSettingDefault,
        AgentMode: 'coding',
        CodingWorkspaceID: 'project',
        CodingWorkingDirectory: '/frontend',
        CodingSourceRoots: ['/frontend', '/backend'],
        CodingWorkspaceRoots: ['/frontend', '/backend'],
        CodingCreateWorktree: false,
      }
      const draft = { ...createWelcomeChat(), StartParams: setting }
      render(<AIAgent pageId="project-tab" initialSession={draft} />, { reactStrictMode })

      const expected = { ...setting, ReviewPolicy: 'yolo' }
      await waitFor(() => expect(JSON.parse(screen.getByTestId('setting').textContent!)).toEqual(expected))
      expect(globalSessionEngine.ensureSession(draft.SessionID).request).toEqual(expected)
      expect(getRemoteValueMock).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentChatSetting)
      expect(querySessionMock).not.toHaveBeenCalled()
      expect(screen.getByTestId('welcome-session')).toHaveTextContent(draft.SessionID)
    },
  )

  it.each([true, false])('恢复 Coding 会话时保留模式，草稿：%s', async (draft) => {
    const saved = {
      AgentMode: 'coding',
      CodingWorkspaceID: 'saved-project',
      CodingWorkingDirectory: '/saved',
    }
    const session = {
      ...createWelcomeChat(),
      SessionID: 'saved-coding',
      isDraftSession: draft,
      ...(draft ? { StartParams: saved } : {}),
    }
    querySessionMock.mockResolvedValue(sessionResponse([{ ...session, StartParams: saved }]))
    render(<AIAgent pageId="saved-tab" initialSession={session} />)
    await waitFor(() =>
      expect(JSON.parse(screen.getByTestId('setting').textContent!)).toMatchObject({
        AgentMode: 'coding',
        CodingWorkspaceID: 'saved-project',
      }),
    )
    expect(saved.AgentMode).toBe('coding')
  })

  it.each([false, true])('子组件创建默认会话后欢迎页仍读取缓存（StrictMode=%s）', async (reactStrictMode) => {
    ipc.prepareWelcomeStore = true
    const session = createWelcomeChat()
    render(<AIAgent pageId="welcome-tab" initialSession={session} />, { reactStrictMode })

    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))

    expect(getRemoteValueMock).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentChatSetting)
    expect(globalSessionEngine.ensureSession(session.SessionID).request.ReviewPolicy).toBe('yolo')
    expect(querySessionMock).not.toHaveBeenCalled()
  })

  it('正式会话忽略同 ID 的欢迎页待提交配置，仍查询恢复会话设置', async () => {
    const session = { ...createWelcomeChat(), isDraftSession: false }
    const { meta, request } = globalSessionEngine.ensureSession(session.SessionID)
    Object.assign(meta, {
      pendingWelcomeInput: { qs: 'hello' },
    })
    Object.assign(request, cloneDeep({ ...AIAgentSettingDefault, EnablePlan: true }))
    const pendingSession = deferred<QueryAISessionResponse>()
    querySessionMock.mockReturnValueOnce(pendingSession.promise)
    render(<AIAgent pageId="history-tab" initialSession={session} />)

    expect(JSON.parse(screen.getByTestId('setting').textContent!)).toEqual(AIAgentSettingDefault)
    expect(meta.pendingWelcomeInput).toEqual({ qs: 'hello' })
    expect(querySessionMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ Filter: { SessionID: [session.SessionID] } }),
    )
    await act(async () => {
      pendingSession.resolve(sessionResponse([{ ...session, StartParams: { ReviewPolicy: 'manual' } } as AISession]))
    })
    expect(screen.getByTestId('review-policy')).toHaveTextContent('manual')
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
  })

  it('欢迎页先分配独立 ID，普通渲染复用，新建或从历史返回时换新', async () => {
    const view = render(<AIAgent pageId="welcome-tab" />)
    const firstId = screen.getByTestId('welcome-session').textContent
    expect(firstId).toBeTruthy()
    expect(JSON.parse(screen.getByTestId('active-chat').textContent!)).toMatchObject({
      SessionID: firstId,
      isDraftSession: true,
    })
    expect(querySessionMock).not.toHaveBeenCalled()
    view.rerender(<AIAgent pageId="welcome-tab" />)
    expect(screen.getByTestId('welcome-session')).toHaveTextContent(firstId!)

    fireEvent.click(screen.getByRole('button', { name: 'back-to-welcome' }))
    const secondId = screen.getByTestId('welcome-session').textContent
    expect(secondId).toBeTruthy()
    expect(secondId).not.toBe(firstId)
    fireEvent.click(screen.getByRole('button', { name: 'select-history' }))
    expect(screen.getByTestId('welcome-session')).toBeEmptyDOMElement()
    fireEvent.click(screen.getByRole('button', { name: 'back-to-welcome' }))
    expect(screen.getByTestId('welcome-session').textContent).not.toBe(secondId)
  })

  it('重置固定欢迎页时清空聊天组件局部状态，菜单名称保持不变', async () => {
    const session = createWelcomeChat()
    const node = {
      pageId: YakitRoute.AI_Agent,
      pageName: YakitRouteToPageInfo[YakitRoute.AI_Agent].label,
      pageParamsInfo: {},
    }
    ipc.queryPagesDataById.mockReturnValue(node)
    render(<AIAgent pageId={YakitRoute.AI_Agent} initialSession={session} />)
    await act(async () => {})
    expect(ipc.chatMounted).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'back-to-welcome' }))
    expect(ipc.chatUnmounted).toHaveBeenCalledTimes(1)
    expect(ipc.chatMounted).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('welcome-session').textContent).not.toBe(session.SessionID)
    expect(ipc.updatePagesDataCacheById).toHaveBeenLastCalledWith(
      YakitRoute.AI_Agent,
      expect.objectContaining({ pageName: YakitRouteToPageInfo[YakitRoute.AI_Agent].label }),
    )
  })

  it('不同欢迎页 Tab 分配不同的会话 ID', () => {
    const view = render(
      <>
        <AIAgent pageId="first-welcome" />
        <AIAgent pageId="second-welcome" />
      </>,
    )
    const ids = screen.getAllByTestId('welcome-session').map((element) => element.textContent)
    expect(ids.every(Boolean)).toBe(true)
    expect(new Set(ids).size).toBe(2)
    view.unmount()
  })

  it.each(['ignore-empty-session', 'ignore-empty-session-updater'])(
    '%s 保留当前会话，不更新页面绑定或脱离 pending',
    async (action) => {
      const session = { ...createWelcomeChat(), isDraftSession: false }
      render(<AIAgent pageId="test" initialSession={session} />)
      await act(async () => {})
      ipc.updatePagesDataCacheById.mockClear()
      ipc.queryPagesDataById.mockClear()

      fireEvent.click(screen.getByRole('button', { name: action }))

      expect(JSON.parse(screen.getByTestId('active-chat').textContent!)).toEqual(session)
      expect(ipc.chatMounted).toHaveBeenCalledTimes(1)
      expect(ipc.chatUnmounted).not.toHaveBeenCalled()
      expect(ipc.queryPagesDataById).not.toHaveBeenCalled()
      expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
      expect(ipc.detachPendingChat).not.toHaveBeenCalled()
    },
  )

  it('按当前 SessionID 恢复设置和标题，保留输入参数且不写入全局设置', async () => {
    const session = { SessionID: 'selected-history', Title: '旧标题', isCreate: true } as AISession
    const StartParams = {
      ReviewPolicy: 'yolo',
      EnablePlan: true,
      SyncPerceptionTrigger: true,
      SingleModelMode: true,
      DisableMemoryTriage: true,
      Strategy: { EnableGoalMode: true, EnableMultiAgent: true, GoalMinIterations: 7 },
    }
    const restored = {
      ...session,
      Title: '查询标题',
      RelatedRuntimeIDs: ['run-1', 'run-2'],
      StartParams: {
        ...StartParams,
        CoordinatorId: 'coordinator',
        Sequence: 1,
        McpServers: [],
        UserQuery: '首问',
      },
    } as AISession
    querySessionMock.mockResolvedValue(
      sessionResponse([{ SessionID: 'unrelated', Title: '无关标题' } as AISession, restored]),
    )
    const inputParams = { defualtAIMentionCommandParams: [], forgeExec: { ruleContent: 'rule' } }
    const node = {
      pageId: 'history-tab',
      pageName: session.Title,
      pageParamsInfo: { aiAgentPageInfo: { ...inputParams, session } },
    }
    ipc.queryPagesDataById.mockReturnValue(node)
    ipc.pages.set(YakitRoute.AI_Agent, { pageList: [node] })
    const broadcast = vi.fn()
    emiter.on('onAIAgentChatSettingChange', broadcast)
    try {
      render(<AIAgent pageId="history-tab" initialSession={session} />)
      await waitFor(() => expect(screen.getByTestId('goal')).toHaveTextContent('7'))
      expect(JSON.parse(screen.getByTestId('active-chat').textContent!).RelatedRuntimeIDs).toEqual(
        restored.RelatedRuntimeIDs,
      )
      expect(screen.getByTestId('active-title')).toHaveTextContent('旧标题')
      expect(querySessionMock.mock.calls[0][0]).toEqual(
        expect.objectContaining({
          Filter: expect.objectContaining({ SessionID: ['selected-history'] }),
        }),
      )
      expect(JSON.parse(screen.getByTestId('setting').textContent!)).toEqual({
        ...AIAgentSettingDefault,
        ...StartParams,
        Strategy: { ...AIAgentSettingDefault.Strategy, ...StartParams.Strategy },
      })
      expect(ipc.updatePagesDataCacheById).toHaveBeenCalledExactlyOnceWith(YakitRoute.AI_Agent, {
        ...node,
        pageName: restored.Title,
        pageParamsInfo: { aiAgentPageInfo: { ...inputParams, session: restored } },
      })
      expect(ipc.detachPendingChat).not.toHaveBeenCalled()
      expect(getRemoteValueMock).not.toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentChatSetting)
      expect(setRemoteValueMock).not.toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentChatSetting, expect.anything())
      expect(broadcast).not.toHaveBeenCalled()
      expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
      fireEvent.click(screen.getByText('change-token-limit'))
      await waitFor(() => expect(globalSessionEngine.updateSessionConfig).toHaveBeenCalled())
      await waitFor(() =>
        expect(setRemoteValueMock).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentChatSetting, expect.any(String)),
      )
      expect(broadcast).toHaveBeenCalled()
    } finally {
      emiter.off('onAIAgentChatSettingChange', broadcast)
    }
  })

  it.each([
    { scenario: '省略运行 ID 时保留旧值', fields: {}, expected: ['old-run'] },
    { scenario: '明确返回空数组时清空旧值', fields: { RelatedRuntimeIDs: [] }, expected: [] },
  ])('恢复已有运行 ID 的会话：$scenario', async ({ fields, expected }) => {
    const session = { SessionID: 'history', RelatedRuntimeIDs: ['old-run'] } as AISession
    const StartParams = { AICallTokenLimit: 600 }
    querySessionMock.mockResolvedValueOnce(
      sessionResponse([{ SessionID: session.SessionID, StartParams, ...fields } as AISession]),
    )
    render(<AIAgent pageId="test" initialSession={session} />)

    // 同时检查响应带回的参数，避免在恢复完成前把初始旧值当作结果。
    await waitFor(() =>
      expect(JSON.parse(screen.getByTestId('active-chat').textContent!)).toMatchObject({
        StartParams,
        RelatedRuntimeIDs: expected,
      }),
    )
  })

  it('本页新建会话绑定 SessionID 后跳过查询，保留当前配置和首问标题', async () => {
    querySessionMock.mockResolvedValue(
      sessionResponse([
        { SessionID: 'created', Title: '<未命名>', StartParams: { ReviewPolicy: 'manual' } } as AISession,
      ]),
    )
    render(<AIAgent pageId="test" />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    const currentSetting = screen.getByTestId('setting').textContent
    await act(async () => fireEvent.click(screen.getByText('create-session')))
    expect(querySessionMock).not.toHaveBeenCalled()
    expect(screen.getByTestId('setting').textContent).toBe(currentSetting)
    expect(screen.getByTestId('active-title')).toHaveTextContent('你好')
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
    expect(setRemoteValueMock).not.toHaveBeenCalled()
    expect(ipc.updatePagesDataCacheById).toHaveBeenLastCalledWith(
      YakitRoute.AI_Agent,
      expect.objectContaining({ pageName: '你好' }),
    )
  })

  it.each([
    [60, 40],
    [0, 0],
  ])('从会话参数恢复前端单位 %s/%s KB', async (runtimeKB, tokenKB) => {
    const StartParams = {
      RuntimeContextSizeLimit: runtimeKB,
      TimelineContentSizeLimit: 10,
      AICallTokenLimit: tokenKB,
    }
    querySessionMock.mockResolvedValueOnce(sessionResponse([{ SessionID: 'history', StartParams } as AISession]))
    render(<AIAgent pageId="test" initialSession={{ SessionID: 'history' } as AISession} />)
    await act(async () => {})

    const setting = JSON.parse(screen.getByTestId('setting').textContent!)
    expect(setting).toMatchObject({ AICallTokenLimit: tokenKB })
    expect(setting).not.toHaveProperty('RuntimeContextSizeLimit')
    expect(setting).not.toHaveProperty('TimelineContentSizeLimit')
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it.each([false, true])('真实历史事件通过 AIAgent 合并同批参数并保留请求前端单位值，反向顺序：%s', async (reverse) => {
    const session = {
      SessionID: 'history',
      Title: 'original',
      StartParams: {
        AICallTokenLimit: 300,
        SyncPerceptionTrigger: true,
        EnablePlan: true,
        Strategy: { EnableGoalMode: true, MaxSubAgents: 4 },
      },
    } as AISession
    querySessionMock.mockResolvedValueOnce(sessionResponse([session]))
    render(<AIAgent pageId="test" initialSession={session} />)
    await waitFor(() => expect(querySessionMock).toHaveBeenCalledOnce())
    await act(async () => {})
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
    // 初始化恢复不写引擎；用户修改设置后进入正常配置同步路径。
    fireEvent.click(screen.getByText('turn-on-plan'))
    await waitFor(() => expect(globalSessionEngine.updateSessionConfig).toHaveBeenCalled())
    vi.mocked(globalSessionEngine.updateSessionConfig).mockClear()
    ipc.detachPendingChat.mockClear()
    ipc.updatePagesDataCacheById.mockClear()
    const updates = [
      { StartParams: { AICallTokenLimit: 600 } },
      { StartParams: { SyncPerceptionTrigger: false, Strategy: { MaxSubAgents: 0 } } },
    ]
    act(() => {
      for (const patch of reverse ? updates.reverse() : updates) {
        emiter.emit('sessionData', JSON.stringify({ type: 'updateSession', sessionId: 'history', updates: patch }))
      }
    })
    expect(JSON.parse(screen.getByTestId('active-chat').textContent!)).toEqual({
      ...session,
      StartParams: {
        ...session.StartParams,
        AICallTokenLimit: 600,
        SyncPerceptionTrigger: false,
        Strategy: { EnableGoalMode: true, MaxSubAgents: 0 },
      },
    })
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
    expect(ipc.detachPendingChat).not.toHaveBeenCalled()
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
    expect(session.StartParams?.AICallTokenLimit).toBe(300)
    expect(session.StartParams?.Strategy?.MaxSubAgents).toBe(4)
  })

  it.each([true, false])('历史会话在设置广播后仍使用原工作树，标签缓存有启动参数：%s', async (cached) => {
    const pending = deferred<QueryAISessionResponse>()
    const binding = {
      AgentMode: 'coding',
      CodingWorkspaceID: 'project',
      CodingWorktreeID: 'tree',
      CodingWorkingDirectory: '/tree',
      CodingWorkspaceRoots: ['/tree', '/web'],
      CodingSourceRoots: ['/api', '/web'],
    }
    const session = { SessionID: 'slow-coding', StartParams: cached ? binding : undefined } as AISession
    querySessionMock.mockReturnValueOnce(pending.promise)
    render(<AIAgent pageId="test" initialSession={session} />)
    if (cached) expect(JSON.parse(screen.getByTestId('setting').textContent!)).toMatchObject(binding)

    act(() => emiter.emit('onAIAgentChatSettingChange', JSON.stringify({ AICallTokenLimit: 700 })))
    await act(async () =>
      pending.resolve(
        sessionResponse([{ ...session, StartParams: { ...binding, AICallTokenLimit: 300 } } as AISession]),
      ),
    )
    expect(JSON.parse(screen.getByTestId('setting').textContent!)).toMatchObject({ ...binding, AICallTokenLimit: 700 })
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it('历史加载期间收到共享配置，仍恢复该会话自己的审核参数', async () => {
    const pending = deferred<QueryAISessionResponse>()
    const session = { SessionID: 'slow-review', Title: '历史' } as AISession
    querySessionMock.mockReturnValueOnce(pending.promise)
    render(<AIAgent pageId="test" initialSession={session} />)
    act(() => emiter.emit('onAIAgentChatSettingChange', JSON.stringify({ AICallTokenLimit: 700 })))
    await act(async () =>
      pending.resolve(
        sessionResponse([
          {
            ...session,
            StartParams: { ReviewPolicy: 'yolo', AIReviewRiskControlScore: 0, AICallTokenLimit: 300 },
          } as AISession,
        ]),
      ),
    )
    expect(JSON.parse(screen.getByTestId('setting').textContent!)).toMatchObject({
      ReviewPolicy: 'yolo',
      AIReviewRiskControlScore: 0,
      AICallTokenLimit: 700,
    })
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it.each(['user', 'broadcast', 'context'])(
    '查询期间配置被 %s 修改后，旧响应不再恢复配置但仍更新标题',
    async (source) => {
      const pending = deferred<QueryAISessionResponse>()
      const session = { SessionID: 'history', Title: '旧标题' } as AISession
      const node = { pageId: 'test', pageName: session.Title, pageParamsInfo: { aiAgentPageInfo: { session } } }
      ipc.pages.set(YakitRoute.AI_Agent, { pageList: [node] })
      ipc.queryPagesDataById.mockImplementation(() => ipc.pages.get(YakitRoute.AI_Agent).pageList[0])
      querySessionMock.mockReturnValueOnce(pending.promise)
      render(<AIAgent pageId="test" initialSession={session} />)

      act(() => {
        if (source === 'user') {
          fireEvent.click(screen.getByText('turn-on-plan'))
        } else if (source === 'context') {
          fireEvent.click(screen.getByText('change-token-limit'))
          expect(ipc.detachPendingChat).not.toHaveBeenCalled()
          expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
        } else {
          emiter.emit('onAIAgentChatSettingChange', JSON.stringify({ AICallTokenLimit: 700 }))
        }
      })
      const currentSetting = JSON.parse(screen.getByTestId('setting').textContent!)
      expect(currentSetting).toMatchObject(
        source === 'user'
          ? { EnablePlan: true }
          : source === 'context'
            ? { AICallTokenLimit: 600 }
            : { AICallTokenLimit: 700 },
      )
      expect(globalSessionEngine.updateSessionConfig).toHaveBeenCalledExactlyOnceWith('history', currentSetting)
      await act(async () => {})
      const persistedCount = setRemoteValueMock.mock.calls.length

      await act(async () =>
        pending.resolve(
          sessionResponse([
            {
              ...session,
              Title: '查询标题',
              RelatedRuntimeIDs: ['history-run'],
              StartParams: { EnablePlan: false, ReviewPolicy: 'manual' },
            } as AISession,
          ]),
        ),
      )

      expect(JSON.parse(screen.getByTestId('setting').textContent!)).toEqual(currentSetting)
      expect(JSON.parse(screen.getByTestId('active-chat').textContent!).RelatedRuntimeIDs).toEqual(['history-run'])
      expect(globalSessionEngine.updateSessionConfig).toHaveBeenCalledOnce()
      expect(setRemoteValueMock).toHaveBeenCalledTimes(persistedCount)
      expect(ipc.pages.get(YakitRoute.AI_Agent).pageList[0].pageName).toBe('查询标题')
    },
  )

  it('本页创建后切换历史、再打开已创建会话时均查询恢复', async () => {
    querySessionMock.mockResolvedValueOnce(
      sessionResponse([
        { SessionID: 'history', Title: '历史标题', StartParams: { ReviewPolicy: 'manual' } } as AISession,
      ]),
    )
    querySessionMock.mockResolvedValueOnce(
      sessionResponse([
        { SessionID: 'created', Title: '已生成标题', StartParams: { ReviewPolicy: 'yolo' } } as AISession,
      ]),
    )
    render(<AIAgent pageId="test" />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    await act(async () => fireEvent.click(screen.getByText('create-session')))
    expect(querySessionMock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('select-history'))
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('manual'))
    expect(querySessionMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ Filter: { SessionID: ['history'] } }),
    )

    fireEvent.click(screen.getByText('select-created-history'))
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    expect(querySessionMock).toHaveBeenCalledTimes(2)
    expect(querySessionMock).toHaveBeenLastCalledWith(expect.objectContaining({ Filter: { SessionID: ['created'] } }))
    expect(ipc.updatePagesDataCacheById).toHaveBeenLastCalledWith(
      YakitRoute.AI_Agent,
      expect.objectContaining({ pageName: '已生成标题' }),
    )
  })

  it('切到本页新建会话后忽略旧会话查询响应', async () => {
    const pending = deferred<QueryAISessionResponse>()
    querySessionMock.mockReturnValueOnce(pending.promise)
    render(<AIAgent pageId="test" initialSession={{ SessionID: 'original' } as AISession} />)
    const currentSetting = screen.getByTestId('setting').textContent
    await act(async () => fireEvent.click(screen.getByText('create-session')))
    ipc.updatePagesDataCacheById.mockClear()

    await act(async () =>
      pending.resolve(
        sessionResponse([
          { SessionID: 'original', Title: '旧会话标题', StartParams: { ReviewPolicy: 'manual' } } as AISession,
        ]),
      ),
    )

    expect(querySessionMock).toHaveBeenCalledOnce()
    expect(screen.getByTestId('active-session')).toHaveTextContent('created')
    expect(screen.getByTestId('setting').textContent).toBe(currentSetting)
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
  })

  it('初始化完成后，实时标题继续更新标签和缓存标题', async () => {
    const pending = deferred<QueryAISessionResponse>()
    const session = { SessionID: 'history', Title: '<未命名>' } as AISession
    const node = { pageId: 'test', pageName: session.Title, pageParamsInfo: { aiAgentPageInfo: { session } } }
    ipc.pages.set(YakitRoute.AI_Agent, { pageList: [node] })
    ipc.queryPagesDataById.mockImplementation(() => ipc.pages.get(YakitRoute.AI_Agent).pageList[0])
    ipc.updatePagesDataCacheById.mockImplementationOnce((route, value) => {
      ipc.pages.set(route, { pageList: [value] })
    })
    querySessionMock.mockReturnValueOnce(pending.promise)
    render(<AIAgent pageId="test" initialSession={session} />)
    await act(async () => pending.resolve(sessionResponse([session])))
    ipc.updatePagesDataCacheById.mockClear()
    const data = globalSessionEngine.ensureSession('history')
    act(() => {
      data.rawData.sessionTitle = '你好'
      data.store.setState({ sessionTitleUpdate: 1 })
    })
    expect(ipc.updatePagesDataCacheById).toHaveBeenLastCalledWith(
      YakitRoute.AI_Agent,
      expect.objectContaining({
        pageName: '你好',
        pageParamsInfo: { aiAgentPageInfo: { session: { ...session, Title: '你好' } } },
      }),
    )
  })

  it('查询前已存在实时标题时，仍以查询返回的标题为准', async () => {
    const session = { SessionID: 'history', Title: '旧标题' } as AISession
    const node = { pageId: 'test', pageName: session.Title, pageParamsInfo: { aiAgentPageInfo: { session } } }
    ipc.pages.set(YakitRoute.AI_Agent, { pageList: [node] })
    ipc.queryPagesDataById.mockImplementation(() => ipc.pages.get(YakitRoute.AI_Agent).pageList[0])
    globalSessionEngine.ensureSession('history').rawData.sessionTitle = '已有实时标题'
    querySessionMock.mockResolvedValueOnce(sessionResponse([{ ...session, Title: '查询标题' }]))

    render(<AIAgent pageId="test" initialSession={session} />)
    await act(async () => {})

    const current = ipc.pages.get(YakitRoute.AI_Agent).pageList[0]
    expect(current.pageName).toBe('查询标题')
    expect(current.pageParamsInfo.aiAgentPageInfo.session.Title).toBe('查询标题')
  })

  it('初始化旧响应晚于实时标题时不覆盖新标题，仍恢复配置', async () => {
    const pending = deferred<QueryAISessionResponse>()
    const session = { SessionID: 'history', Title: '<未命名>' } as AISession
    const node = { pageId: 'test', pageName: session.Title, pageParamsInfo: { aiAgentPageInfo: { session } } }
    ipc.pages.set(YakitRoute.AI_Agent, { pageList: [node] })
    ipc.queryPagesDataById.mockImplementation(() => ipc.pages.get(YakitRoute.AI_Agent).pageList[0])
    ipc.updatePagesDataCacheById.mockImplementation((route, value) => {
      ipc.pages.set(route, { pageList: [value] })
    })
    querySessionMock.mockReturnValueOnce(pending.promise)
    const onSessionData = vi.fn()
    emiter.on('sessionData', onSessionData)
    try {
      render(<AIAgent pageId="test" initialSession={session} />)
      const data = globalSessionEngine.ensureSession('history')
      act(() => {
        data.rawData.sessionTitle = '实时标题'
        data.store.setState({ sessionTitleUpdate: 1 })
      })
      expect(onSessionData).toHaveBeenCalledWith(
        JSON.stringify({ type: 'updateSession', sessionId: 'history', updates: { Title: '实时标题' } }),
      )

      await act(async () =>
        pending.resolve(sessionResponse([{ ...session, StartParams: { ReviewPolicy: 'manual' } } as AISession])),
      )

      const current = ipc.pages.get(YakitRoute.AI_Agent).pageList[0]
      expect(current.pageName).toBe('实时标题')
      expect(current.pageParamsInfo.aiAgentPageInfo.session.Title).toBe('实时标题')
      expect(screen.getByTestId('review-policy')).toHaveTextContent('manual')
    } finally {
      emiter.off('sessionData', onSessionData)
      ipc.updatePagesDataCacheById.mockReset()
    }
  })

  it.each([undefined, { Strategy: {} }])('会话参数缺省时补齐默认设置：%j', async (StartParams) => {
    querySessionMock.mockResolvedValueOnce(sessionResponse([{ SessionID: 'history', StartParams } as AISession]))
    render(<AIAgent pageId="test" initialSession={{ SessionID: 'history' } as AISession} />)
    await act(async () => {})
    expect(JSON.parse(screen.getByTestId('setting').textContent!)).toEqual(AIAgentSettingDefault)
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it.each(['empty', 'invalid', 'error'])('全局配置缓存 %s 时保留默认设置，仍可修改配置', async (result) => {
    getRemoteValueMock.mockImplementation((key) => {
      if (key !== RemoteAIAgentGV.AIAgentChatSetting) return Promise.resolve('false')
      if (result === 'error') return Promise.reject(new Error('cache unavailable'))
      return Promise.resolve(result === 'empty' ? '' : '{invalid')
    })
    render(<AIAgent pageId="test" />)
    await act(async () => {})
    expect(JSON.parse(screen.getByTestId('setting').textContent!)).toEqual(AIAgentSettingDefault)
    expect(querySessionMock).not.toHaveBeenCalled()
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
    expect(setRemoteValueMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('turn-on-plan'))
    await act(async () => {})
    expect(setRemoteValueMock).not.toHaveBeenCalled()
    expect(screen.getByTestId('enable-plan')).toHaveTextContent('true')
  })

  it('欢迎页慢读缓存期间编辑审核参数，迟到缓存保留本页修改', async () => {
    const pendingCache = deferred<string>()
    getRemoteValueMock.mockImplementation((key) =>
      key === RemoteAIAgentGV.AIAgentChatSetting ? pendingCache.promise : Promise.resolve('false'),
    )
    render(<AIAgent pageId="test" />)
    fireEvent.click(screen.getByText('change-review-policy'))
    fireEvent.click(screen.getByText('clear-review-risk-score'))
    await act(async () =>
      pendingCache.resolve(
        JSON.stringify({
          ...AIAgentSettingDefault,
          ReviewPolicy: 'manual',
          AIReviewRiskControlScore: 0.6,
        }),
      ),
    )
    expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo')
    expect(JSON.parse(screen.getByTestId('setting').textContent!).AIReviewRiskControlScore).toBe(0)
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it('全局缓存为空时从历史返回欢迎页，审核参数恢复新会话默认值', async () => {
    getRemoteValueMock.mockResolvedValue('')
    const session = {
      SessionID: 'history-review',
      Title: 'history',
      StartParams: { ReviewPolicy: 'yolo', AIReviewRiskControlScore: 0 },
    } as AISession
    querySessionMock.mockResolvedValue(sessionResponse([session]))
    render(<AIAgent pageId="test" initialSession={session} />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    fireEvent.click(screen.getByText('back-to-welcome'))
    await act(async () => {})
    const setting = JSON.parse(screen.getByTestId('setting').textContent!)
    expect(setting.ReviewPolicy).toBe(AIAgentSettingDefault.ReviewPolicy)
    expect(setting.AIReviewRiskControlScore).toBe(AIAgentSettingDefault.AIReviewRiskControlScore)
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it('热更新当前会话配置不改用户刚选的工作空间', async () => {
    setWorkspaceNames([
      { id: '1', name: 'space-a', directories: ['/a'] },
      { id: '2', name: 'space-b', directories: ['/b'] },
    ])
    setCurrentWorkspace({ id: '2', name: 'space-b', directories: ['/b'] })
    const session = { SessionID: 'history', Title: 'running', WorkSpaceId: 1 } as AISession
    querySessionMock.mockResolvedValueOnce(sessionResponse([session]))
    render(<AIAgent pageId="test" initialSession={session} />)
    await waitFor(() => expect(querySessionMock).toHaveBeenCalledOnce())
    fireEvent.click(screen.getByText('change-token-limit'))
    expect(getCurrentWorkspace()?.id).toBe('2')
  })

  it('欢迎页读取全局缓存且不查询会话', async () => {
    render(<AIAgent pageId="test" />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    expect(screen.getByTestId('goal')).toHaveTextContent('9')
    expect(getRemoteValueMock).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentChatSetting)
    expect(querySessionMock).not.toHaveBeenCalled()
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
    expect(setRemoteValueMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('change-token-limit'))
    await waitFor(() => expect(setRemoteValueMock).toHaveBeenCalled())
  })

  it('欢迎页缓存读取完成后应用初始化配置', async () => {
    const pendingCache = deferred<string>()
    getRemoteValueMock.mockReturnValue(pendingCache.promise)
    render(<AIAgent pageId="test" />)
    fireEvent.click(screen.getByText('turn-on-plan'))

    await act(async () => pendingCache.resolve(JSON.stringify({ ...AIAgentSettingDefault, EnablePlan: false })))

    expect(screen.getByTestId('enable-plan')).toHaveTextContent('false')
    expect(globalSessionEngine.updateSessionConfig).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ EnablePlan: true }),
    )
  })

  it.each([false, true])('空 SessionID 不查询或更新引擎，即使 isDraftSession=%s', async (isDraftSession) => {
    render(<AIAgent pageId="test" initialSession={{ ...createWelcomeChat(), SessionID: '', isDraftSession }} />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    fireEvent.click(screen.getByText('change-token-limit'))
    await waitFor(() => expect(setRemoteValueMock).toHaveBeenCalled())

    expect(querySessionMock).not.toHaveBeenCalled()
    expect(globalSessionEngine.sessionStores.getState().size).toBe(0)
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
  })

  it.each(['found', 'empty'])('切换会话后忽略旧会话查询响应：%s', async (result) => {
    const pending = deferred<QueryAISessionResponse>()
    querySessionMock.mockReturnValueOnce(pending.promise)
    querySessionMock.mockResolvedValueOnce(
      sessionResponse([
        { SessionID: 'history', Title: '当前标题', StartParams: { ReviewPolicy: 'manual' } } as AISession,
      ]),
    )
    render(<AIAgent pageId="test" initialSession={{ SessionID: 'original' } as AISession} />)
    fireEvent.click(screen.getByText('select-history'))
    await waitFor(() =>
      expect(ipc.updatePagesDataCacheById).toHaveBeenLastCalledWith(
        YakitRoute.AI_Agent,
        expect.objectContaining({ pageName: '当前标题' }),
      ),
    )
    ipc.updatePagesDataCacheById.mockClear()
    await act(async () =>
      pending.resolve(
        sessionResponse(
          result === 'empty'
            ? []
            : [{ SessionID: 'original', Title: '过期标题', StartParams: { ReviewPolicy: 'yolo' } } as AISession],
        ),
      ),
    )
    expect(screen.getByTestId('active-session')).toHaveTextContent('history')
    expect(screen.getByTestId('active-title')).toBeEmptyDOMElement()
    expect(screen.getByTestId('review-policy')).toHaveTextContent('manual')
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
  })

  it('卸载后忽略会话查询响应', async () => {
    const pending = deferred<QueryAISessionResponse>()
    querySessionMock.mockReturnValueOnce(pending.promise)
    const { unmount } = render(<AIAgent pageId="test" initialSession={{ SessionID: 'original' } as AISession} />)
    unmount()
    ipc.updatePagesDataCacheById.mockClear()
    setRemoteValueMock.mockClear()
    await act(async () =>
      pending.resolve(
        sessionResponse([
          { SessionID: 'original', Title: '卸载后标题', StartParams: { ReviewPolicy: 'yolo' } } as AISession,
        ]),
      ),
    )
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it('绑定会话后忽略迟到的全局设置缓存', async () => {
    const pending = deferred<string>()
    getRemoteValueMock.mockImplementation((key) =>
      key === RemoteAIAgentGV.AIAgentChatSetting ? pending.promise : Promise.resolve('false'),
    )
    querySessionMock.mockResolvedValueOnce(
      sessionResponse([
        {
          SessionID: 'history',
          Title: '历史标题',
          StartParams: { ReviewPolicy: 'manual', EnablePlan: true },
        } as AISession,
      ]),
    )
    render(<AIAgent pageId="test" />)
    fireEvent.click(screen.getByText('select-history'))
    await waitFor(() => expect(screen.getByTestId('enable-plan')).toHaveTextContent('true'))
    await act(async () => pending.resolve(JSON.stringify({ ReviewPolicy: 'yolo' })))
    expect(screen.getByTestId('review-policy')).toHaveTextContent('manual')
    expect(screen.getByTestId('enable-plan')).toHaveTextContent('true')
  })

  it.each(['empty', 'unmatched'])('查询确认会话不存在（%s）时仅清空本页会话并保留其他参数', async (result) => {
    querySessionMock.mockResolvedValueOnce(
      sessionResponse(result === 'empty' ? [] : [{ SessionID: 'unrelated', Title: '无关标题' } as AISession]),
    )
    const session = { SessionID: 'deleted', Title: '已删除会话' } as AISession
    const inputParams = { defualtAIMentionCommandParams: [], forgeExec: { ruleContent: '保留规则' } }
    const node = {
      pageId: 'test',
      pageName: session.Title,
      pageParamsInfo: { aiAgentPageInfo: { ...inputParams, session } },
    }
    const otherPage = {
      pageId: 'other',
      pageName: '其他会话',
      pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 'other' } } },
    }
    ipc.pages.set(YakitRoute.AI_Agent, { pageList: [node, otherPage] })
    ipc.queryPagesDataById.mockImplementation((route, id) =>
      ipc.pages.get(route)?.pageList.find((page) => page.pageId === id),
    )

    render(<AIAgent pageId="test" initialSession={session} />)
    await waitFor(() => expect(screen.getByTestId('active-session')).toHaveTextContent('welcome'))

    expect(querySessionMock).toHaveBeenCalledOnce()
    expect(ipc.updatePagesDataCacheById).toHaveBeenCalledExactlyOnceWith(YakitRoute.AI_Agent, {
      ...node,
      pageName: `${YakitRouteToPageInfo[YakitRoute.AI_Agent].label}-2`,
      pageParamsInfo: { aiAgentPageInfo: { ...inputParams, session: undefined } },
    })
    expect(ipc.pages.get(YakitRoute.AI_Agent).pageList.find((page) => page.pageId === 'other')).toEqual(otherPage)
    expect(ipc.detachPendingChat).toHaveBeenCalledOnce()
    expect(ipc.cancelPendingChat).not.toHaveBeenCalled()
    expect(ipc.onClose).not.toHaveBeenCalled()
  })

  it('查询失败时保留已有会话标题和页面数据', async () => {
    querySessionMock.mockRejectedValueOnce(new Error('query failed'))
    const session = { SessionID: 'original', Title: '已有标题' } as AISession
    const node = { pageId: 'test', pageName: session.Title, pageParamsInfo: { aiAgentPageInfo: { session } } }
    ipc.pages.set(YakitRoute.AI_Agent, { pageList: [node] })
    ipc.queryPagesDataById.mockReturnValue(node)
    render(<AIAgent pageId="test" initialSession={session} />)
    await act(async () => {})
    expect(querySessionMock).toHaveBeenCalledOnce()
    expect(screen.getByTestId('active-title')).toHaveTextContent('已有标题')
    expect(screen.getByTestId('active-session')).toHaveTextContent('original')
    expect(screen.getByTestId('review-policy')).toHaveTextContent(AIAgentSettingDefault.ReviewPolicy!)
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
    expect(ipc.pages.get(YakitRoute.AI_Agent).pageList).toEqual([node])
    expect(ipc.detachPendingChat).not.toHaveBeenCalled()
  })

  it('旧全局缓存中的上下文阈值不会传播到设置或持久化结果', async () => {
    getRemoteValueMock.mockResolvedValue(JSON.stringify({ RuntimeContextSizeLimit: 900, ReviewPolicy: 'yolo' }))
    render(<AIAgent pageId="legacy-settings" />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    expect(JSON.parse(screen.getByTestId('setting').textContent!)).not.toHaveProperty('RuntimeContextSizeLimit')
    fireEvent.click(screen.getByText('change-token-limit'))
    await waitFor(() => expect(setRemoteValueMock).toHaveBeenCalled())
    for (const [, config] of vi.mocked(globalSessionEngine.updateSessionConfig).mock.calls) {
      expect(config).not.toHaveProperty('RuntimeContextSizeLimit')
    }
    expect(setRemoteValueMock.mock.calls.at(-1)?.[1]).not.toContain('RuntimeContextSizeLimit')
  })

  it.each([120, 0, undefined])('旧会话的 %s 上下文阈值不会进入当前设置', async (limit) => {
    getRemoteValueMock.mockResolvedValue(JSON.stringify({ RuntimeContextSizeLimit: 900, ReviewPolicy: 'yolo' }))
    render(
      <AIAgent
        pageId="old"
        initialSession={{ SessionID: 'old', StartParams: { RuntimeContextSizeLimit: limit } } as AISession}
      />,
    )
    await waitFor(() => expect(querySessionMock).toHaveBeenCalledOnce())
    expect(getRemoteValueMock).not.toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentChatSetting)
    expect(JSON.parse(screen.getByTestId('setting').textContent!)).not.toHaveProperty('RuntimeContextSizeLimit')
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it('新 Tab 保留传入的历史会话和独立 pageId', async () => {
    render(<AIAgent pageId="history-tab" initialSession={{ SessionID: 'selected-history' } as AISession} />)
    await waitFor(() => expect(screen.getByTestId('active-session')).toHaveTextContent('selected-history'))
    expect(ipc.useChatIPC).toHaveBeenCalledWith(YakitRoute.AI_Agent, 'history-tab', true)
    expect(ipc.detachPendingChat).not.toHaveBeenCalled()
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
  })

  it('默认页挂载后保持欢迎页，不补同步随后传入的初始会话', async () => {
    const { rerender } = render(<AIAgent pageId="test" />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    expect(screen.getByTestId('active-session')).toHaveTextContent('welcome')

    rerender(<AIAgent pageId="test" initialSession={{ SessionID: 'restored' } as AISession} />)

    expect(screen.getByTestId('active-session')).toHaveTextContent('welcome')
    expect(ipc.detachPendingChat).not.toHaveBeenCalled()
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
  })

  it('回到欢迎页后，同一初始会话的重渲染和标题更新不会重新打开会话', async () => {
    const session = { SessionID: 'restored', Title: '原名称' } as AISession
    const { rerender } = render(<AIAgent pageId="test" initialSession={session} />)
    await waitFor(() => expect(querySessionMock).toHaveBeenCalledOnce())
    await act(async () => {
      fireEvent.click(screen.getByText('back-to-welcome'))
    })
    ipc.detachPendingChat.mockClear()
    ipc.updatePagesDataCacheById.mockClear()

    rerender(<AIAgent pageId="test" initialSession={session} />)
    rerender(<AIAgent pageId="test" initialSession={{ ...session, Title: '新名称' }} />)

    expect(screen.getByTestId('active-session')).toHaveTextContent('welcome')
    expect(ipc.detachPendingChat).not.toHaveBeenCalled()
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
  })

  it('重新打开的初始会话即使残留 isCreate 标记，也查询恢复', async () => {
    render(<AIAgent pageId="test" initialSession={{ SessionID: 'created', isCreate: true } as AISession} />)
    expect(screen.getByTestId('active-session')).toHaveTextContent('created')
    await waitFor(() => expect(querySessionMock).toHaveBeenCalledOnce())
    expect(ipc.detachPendingChat).not.toHaveBeenCalled()
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
  })

  it('已在当前页面选中会话时，迟到的初始缓存不会覆盖当前会话', async () => {
    const { rerender } = render(<AIAgent pageId="test" />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    fireEvent.click(screen.getByText('select-history'))
    ipc.detachPendingChat.mockClear()
    ipc.updatePagesDataCacheById.mockClear()

    rerender(<AIAgent pageId="test" initialSession={{ SessionID: 'restored' } as AISession} />)

    expect(screen.getByTestId('active-session')).toHaveTextContent('history')
    expect(ipc.detachPendingChat).not.toHaveBeenCalled()
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
  })

  it.each([
    ['旧标题', 1],
    ['新标题', 0],
    [undefined, 0],
  ] as const)('sessionTitleUpdate 在标签为 %s 时发送 %s 次历史标题更新', async (pageName, expectedUpdates) => {
    const session = { SessionID: 'history', Title: '旧标题' } as AISession
    if (pageName !== undefined) {
      ipc.pages.set(YakitRoute.AI_Agent, {
        pageList: [{ pageId: 'test', pageName, pageParamsInfo: { aiAgentPageInfo: { session } } }],
      })
    }
    const onSessionData = vi.fn()
    emiter.on('sessionData', onSessionData)
    try {
      const { unmount } = render(<AIAgent pageId="test" initialSession={session} />)
      await act(async () => {})
      const data = globalSessionEngine.ensureSession(session.SessionID)
      data.rawData.sessionTitle = '新标题'
      act(() => data.store.setState({ execute: true }))
      expect(onSessionData).not.toHaveBeenCalled()

      act(() => data.store.setState({ sessionTitleUpdate: 1 }))
      expect(onSessionData).toHaveBeenCalledTimes(expectedUpdates)
      if (expectedUpdates) {
        expect(onSessionData).toHaveBeenCalledWith(
          JSON.stringify({ type: 'updateSession', sessionId: 'history', updates: { Title: '新标题' } }),
        )
      }
      data.rawData.sessionTitle = '   '
      act(() => data.store.setState({ sessionTitleUpdate: 2 }))
      expect(onSessionData).toHaveBeenCalledTimes(expectedUpdates)
      unmount()
      data.rawData.sessionTitle = '卸载后标题'
      act(() => data.store.setState({ sessionTitleUpdate: 3 }))
      expect(onSessionData).toHaveBeenCalledTimes(expectedUpdates)
    } finally {
      emiter.off('sessionData', onSessionData)
    }
  })

  it('仅在 sessionTitleUpdate 变化时按 SessionID 更新标签名称和缓存标题', async () => {
    const session = { SessionID: 'selected-history', Title: '原名称' } as AISession
    const inputParams = { defualtAIMentionCommandParams: [], forgeExec: { ruleContent: 'rule' } }
    const node = {
      pageId: 'history-tab',
      pageName: session.Title,
      pageParamsInfo: { aiAgentPageInfo: { ...inputParams, session } },
    }
    ipc.pages.set(YakitRoute.AI_Agent, {
      pageList: [
        { ...node, pageId: 'other-tab', pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 'other' } } } },
        node,
      ],
    })
    render(<AIAgent pageId="history-tab" initialSession={session} />)
    await waitFor(() => expect(querySessionMock).toHaveBeenCalledOnce())
    const data = globalSessionEngine.ensureSession(session.SessionID)
    data.rawData.sessionTitle = '新名称'

    act(() => data.store.setState({ execute: true }))
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()

    act(() => data.store.setState({ sessionTitleUpdate: 1 }))
    expect(ipc.updatePagesDataCacheById).toHaveBeenCalledExactlyOnceWith(YakitRoute.AI_Agent, {
      ...node,
      pageName: '新名称',
      pageParamsInfo: { aiAgentPageInfo: { ...inputParams, session: { ...session, Title: '新名称' } } },
    })

    data.rawData.sessionTitle = '   '
    act(() => data.store.setState({ sessionTitleUpdate: 2 }))
    expect(ipc.updatePagesDataCacheById).toHaveBeenCalledTimes(1)
  })

  it('绑定会话后同步回放的标题在订阅建立时写入标签缓存', async () => {
    const node = { pageId: 'test', pageName: 'AI Agent', pageParamsInfo: {} }
    ipc.queryPagesDataById.mockReturnValue(node)
    ipc.updatePagesDataCacheById.mockImplementationOnce((route, boundNode) => {
      ipc.pages.set(route, { pageList: [boundNode] })
    })
    render(<AIAgent pageId="test" />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    const data = globalSessionEngine.ensureSession('history')
    ipc.detachPendingChat.mockImplementationOnce(() => {
      data.rawData.sessionTitle = '首个回放标题'
      data.store.setState({ sessionTitleUpdate: 1 })
    })

    fireEvent.click(screen.getByText('select-history'))

    expect(ipc.updatePagesDataCacheById).toHaveBeenCalledTimes(2)
    expect(ipc.updatePagesDataCacheById).toHaveBeenLastCalledWith(YakitRoute.AI_Agent, {
      ...node,
      pageName: '首个回放标题',
      pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 'history', Title: '首个回放标题' } } },
    })
  })

  it('挂载时同步已有标题，后续普通渲染和无关事件保留手动标题', async () => {
    const session = { SessionID: 'history', Title: '原名称' } as AISession
    const node = {
      pageId: 'history-tab',
      pageName: session.Title,
      pageParamsInfo: { aiAgentPageInfo: { session } },
    }
    ipc.pages.set(YakitRoute.AI_Agent, { pageList: [node] })
    const data = globalSessionEngine.ensureSession(session.SessionID)
    data.rawData.sessionTitle = '已有标题'
    data.store.setState({ sessionTitleUpdate: 1 })

    const { rerender } = render(<AIAgent pageId="history-tab" initialSession={session} />)
    await waitFor(() => expect(querySessionMock).toHaveBeenCalledOnce())
    expect(ipc.updatePagesDataCacheById).toHaveBeenCalledExactlyOnceWith(
      YakitRoute.AI_Agent,
      expect.objectContaining({ pageName: '已有标题' }),
    )

    node.pageName = '手动标题'
    rerender(<AIAgent pageId="history-tab" initialSession={{ ...session, Title: '手动标题' }} />)
    act(() => data.store.setState({ execute: true }))
    expect(ipc.updatePagesDataCacheById).toHaveBeenCalledTimes(1)
  })

  it('关页收尾后重建同一会话 store 时重新订阅标题，并释放旧订阅', async () => {
    const session = { SessionID: 'history', Title: '原名称' } as AISession
    const node = {
      pageId: 'history-tab',
      pageName: session.Title,
      pageParamsInfo: { aiAgentPageInfo: { session } },
    }
    ipc.pages.set(YakitRoute.AI_Agent, { pageList: [node] })
    const oldData = globalSessionEngine.ensureSession(session.SessionID)
    const { unmount } = render(<AIAgent pageId="history-tab" initialSession={session} />)
    await waitFor(() => expect(querySessionMock).toHaveBeenCalledOnce())
    ipc.updatePagesDataCacheById.mockClear()

    // 模拟后台收尾卸池；相同 SessionID 的页面仍挂载，不能重新创建占位 store。
    act(() => {
      ipc.sessions.delete(session.SessionID)
      globalSessionEngine.sessionStores.setState(new Map(), true)
      oldData.rawData.sessionTitle = '已销毁会话的标题'
      oldData.store.setState({ sessionTitleUpdate: 1 })
    })
    expect(ipc.sessions.has(session.SessionID)).toBe(false)
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()

    // 重新注册前已有回放标题，注册后再到达一个实时标题。
    const { createStore } = await import('zustand/vanilla')
    const newData = {
      store: createStore(() => ({ sessionTitleUpdate: 1, execute: false })) as typeof oldData.store,
      rawData: { sessionTitle: '重连回放标题' },
    }
    act(() => {
      ipc.sessions.set(session.SessionID, newData)
      globalSessionEngine.sessionStores.setState(new Map([[session.SessionID, newData.store]]), true)
    })
    expect(ipc.pages.get(YakitRoute.AI_Agent).pageList[0].pageName).toBe('重连回放标题')
    act(() => {
      newData.rawData.sessionTitle = '重连实时标题'
      newData.store.setState({ sessionTitleUpdate: 2 })
    })
    const updated = ipc.pages.get(YakitRoute.AI_Agent).pageList[0]
    expect(updated.pageName).toBe('重连实时标题')
    expect(updated.pageParamsInfo.aiAgentPageInfo.session.Title).toBe('重连实时标题')
    ipc.updatePagesDataCacheById.mockClear()

    act(() => {
      oldData.rawData.sessionTitle = '迟到的旧标题'
      oldData.store.setState({ sessionTitleUpdate: 2 })
      globalSessionEngine.ensureSession('unrelated')
    })
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()

    unmount()
    act(() => {
      newData.rawData.sessionTitle = '卸载后标题'
      newData.store.setState({ sessionTitleUpdate: 3 })
      globalSessionEngine.sessionStores.setState(new Map([[session.SessionID, oldData.store]]), true)
    })
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
  })

  it('切换会话和卸载时取消旧标题订阅', async () => {
    const sessions = ['original', 'history'].map((SessionID) => ({ SessionID, Title: SessionID }) as AISession)
    ipc.pages.set(YakitRoute.AI_Agent, {
      pageList: sessions.map((session) => ({
        pageId: session.SessionID,
        pageName: session.Title,
        pageParamsInfo: { aiAgentPageInfo: { session } },
      })),
    })
    const { unmount } = render(<AIAgent pageId="test" initialSession={sessions[0]} />)
    await waitFor(() => expect(querySessionMock).toHaveBeenCalledOnce())
    const original = globalSessionEngine.ensureSession('original')
    fireEvent.click(screen.getByText('select-history'))
    const history = globalSessionEngine.ensureSession('history')
    ipc.updatePagesDataCacheById.mockClear()

    original.rawData.sessionTitle = '旧会话更新'
    act(() => original.store.setState({ sessionTitleUpdate: 1 }))
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()

    history.rawData.sessionTitle = '当前会话更新'
    act(() => history.store.setState({ sessionTitleUpdate: 1 }))
    expect(ipc.updatePagesDataCacheById).toHaveBeenCalledExactlyOnceWith(
      YakitRoute.AI_Agent,
      expect.objectContaining({ pageId: 'history', pageName: '当前会话更新' }),
    )

    unmount()
    ipc.updatePagesDataCacheById.mockClear()
    history.rawData.sessionTitle = '卸载后更新'
    act(() => history.store.setState({ sessionTitleUpdate: 2 }))
    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
  })

  it('相同 SessionID 跳过标签缓存更新，仍更新当前会话并脱离 pending 视图', async () => {
    ipc.queryPagesDataById.mockReturnValue({
      pageId: 'test',
      pageName: '已更新的标题',
      pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 'history', Title: '已更新的标题' } } },
    })
    render(<AIAgent pageId="test" initialSession={{ SessionID: 'original' } as AISession} />)
    await waitFor(() => expect(querySessionMock).toHaveBeenCalledOnce())

    fireEvent.click(screen.getByText('select-history'))

    expect(ipc.updatePagesDataCacheById).not.toHaveBeenCalled()
    expect(screen.getByTestId('active-session')).toHaveTextContent('history')
    expect(ipc.detachPendingChat).toHaveBeenCalledOnce()
  })

  it('草稿建联后用同一 SessionID 更新标签缓存，重开时恢复正式会话', async () => {
    const draft = { ...createWelcomeChat(), SessionID: 'created' }
    const node = {
      pageId: 'test',
      pageName: 'AI Agent-2',
      pageParamsInfo: { aiAgentPageInfo: { session: draft } },
    }
    ipc.pages.set(YakitRoute.AI_Agent, { pageList: [node] })
    ipc.queryPagesDataById.mockReturnValue(node)
    const { unmount } = render(<AIAgent pageId="test" initialSession={draft} />)
    await act(async () => {})
    expect(screen.getByTestId('active-session')).toHaveTextContent('welcome')

    fireEvent.click(screen.getByRole('button', { name: 'create-session' }))
    expect(screen.getByTestId('active-session')).toHaveTextContent('created')
    const cached = ipc.pages.get(YakitRoute.AI_Agent)?.pageList[0]
    expect(cached).toMatchObject({
      pageName: '你好',
      pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 'created', isDraftSession: false } } },
    })

    unmount()
    const restored = JSON.parse(JSON.stringify(cached))
    ipc.queryPagesDataById.mockReturnValue(restored)
    render(<AIAgent pageId="test" initialSession={restored.pageParamsInfo.aiAgentPageInfo.session} />)
    expect(screen.getByTestId('active-session')).toHaveTextContent('created')
    expect(querySessionMock).toHaveBeenCalledWith(expect.objectContaining({ Filter: { SessionID: ['created'] } }))
  })

  it.each([false, true])('切换模式保留原请求和后台任务，pending：%s', async (pending) => {
    setExperimentalCoding(true)
    ipc.showModeControls = true
    if (pending) ipc.pendingChat = { status: 'connecting', streamToken: 'coding-stream' }
    const original = {
      ...AIAgentSettingDefault,
      AgentMode: 'coding',
      CodingWorkspaceID: 'project',
      CodingWorktreeID: 'worktree',
      CodingWorkingDirectory: '/trees/project',
      CodingSourceRoots: ['/source'],
      CodingWorkspaceRoots: ['/trees/project'],
    }
    const session = { ...createWelcomeChat(), SessionID: 'coding', isDraftSession: pending, StartParams: original }
    querySessionMock.mockResolvedValue(sessionResponse([session]))
    const data = globalSessionEngine.ensureSession('coding')
    data.request = cloneDeep(original)
    data.store.setState({ execute: true })
    render(<AIAgent pageId="test" initialSession={session} />)
    await waitFor(() => expect(JSON.parse(screen.getByTestId('setting').textContent!).AgentMode).toBe('coding'))
    vi.mocked(globalSessionEngine.updateSessionConfig).mockClear()
    const open = vi.fn()
    emiter.on('openPage', open)
    fireEvent.click(screen.getByRole('button', { name: 'Coding Agent' }))
    fireEvent.click(await screen.findByText('CodingAgent.securityDescription'))
    emiter.off('openPage', open)
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    const draft = JSON.parse(open.mock.calls[0][0]).params.aiAgentPageInfo.session
    expect(draft.SessionID).not.toBe('coding')
    expect(draft).toMatchObject({ isDraftSession: true, StartParams: emptyCodingBinding })
    expect(JSON.parse(screen.getByTestId('setting').textContent!)).toMatchObject(original)
    expect(JSON.parse(screen.getByTestId('active-chat').textContent!).SessionID).toBe('coding')
    expect(ipc.detachPendingChat).not.toHaveBeenCalled()
    expect(ipc.cancelPendingChat).not.toHaveBeenCalled()
    expect(ipc.onClose).not.toHaveBeenCalled()
    expect(data.store.getState().execute).toBe(true)
    expect(data.request).toEqual(original)
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalledWith('coding', expect.anything())
  })

  it('切历史和欢迎页只脱离 pending 视图，提交继续在后台运行', async () => {
    const inputParams = { defualtAIMentionCommandParams: [], forgeExec: { ruleContent: 'rule' } }
    ipc.queryPagesDataById.mockReturnValue({ pageId: 'test', pageParamsInfo: { aiAgentPageInfo: inputParams } })
    render(<AIAgent pageId="test" />)
    await waitFor(() => expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo'))
    expect(ipc.useChatIPC).toHaveBeenCalledWith(YakitRoute.AI_Agent, 'test', true)
    fireEvent.click(screen.getByText('select-history'))
    expect(screen.getByTestId('active-session')).toHaveTextContent('history')
    expect(ipc.detachPendingChat).toHaveBeenCalledTimes(1)
    expect(ipc.queryPagesDataById).toHaveBeenCalledWith(YakitRoute.AI_Agent, 'test')
    expect(ipc.updatePagesDataCacheById).toHaveBeenLastCalledWith(
      YakitRoute.AI_Agent,
      expect.objectContaining({
        pageId: 'test',
        pageParamsInfo: { aiAgentPageInfo: { ...inputParams, session: { SessionID: 'history' } } },
      }),
    )
    await act(async () => {
      fireEvent.click(screen.getByText('back-to-welcome'))
    })
    expect(screen.getByTestId('active-session')).toHaveTextContent('welcome')
    expect(ipc.detachPendingChat).toHaveBeenCalledTimes(2)
    expect(ipc.updatePagesDataCacheById).toHaveBeenLastCalledWith(
      YakitRoute.AI_Agent,
      expect.objectContaining({ pageParamsInfo: { aiAgentPageInfo: { ...inputParams, session: undefined } } }),
    )
    expect(ipc.cancelPendingChat).not.toHaveBeenCalled()
    expect(ipc.onClose).not.toHaveBeenCalled()
  })

  it.each([1, 3])('回到欢迎页时按当前 %s 个 AI Tab 重命名，只清空本页会话', async (tabCount) => {
    const session = { SessionID: 'history', Title: '会话标题' } as AISession
    const info = { session, forgeExec: { ruleContent: '保留规则' } }
    const node = { pageId: 'test', pageName: session.Title, pageParamsInfo: { aiAgentPageInfo: info } }
    const otherPages = Array.from({ length: tabCount - 1 }, (_, index) => ({
      pageId: `other-${index}`,
      pageName: `其他会话-${index}`,
      pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: `other-${index}` } } },
    }))
    ipc.pages.set(YakitRoute.AI_Agent, { pageList: [node, ...otherPages] })
    ipc.queryPagesDataById.mockImplementation((route, id) =>
      ipc.pages.get(route)?.pageList.find((page) => page.pageId === id),
    )
    render(<AIAgent pageId="test" initialSession={session} />)
    await act(async () => {})
    const onSessionData = vi.fn()
    emiter.on('sessionData', onSessionData)
    try {
      await act(async () => fireEvent.click(screen.getByText('back-to-welcome')))

      expect(ipc.updatePagesDataCacheById).toHaveBeenCalledExactlyOnceWith(YakitRoute.AI_Agent, {
        ...node,
        pageName: `${YakitRouteToPageInfo[YakitRoute.AI_Agent].label}-${tabCount}`,
        pageParamsInfo: { aiAgentPageInfo: { ...info, session: undefined } },
      })
      expect(screen.getByTestId('active-session')).toHaveTextContent('welcome')
      expect(ipc.pages.get(YakitRoute.AI_Agent).pageList.filter((page) => page.pageId !== 'test')).toEqual(otherPages)
      expect(onSessionData).not.toHaveBeenCalled()
    } finally {
      emiter.off('sessionData', onSessionData)
    }
  })

  it('加载缓存后收到设置广播，会合并已保存项并保留当前会话开关，接收方不重复写缓存', async () => {
    render(<AIAgent pageId="test" />)

    await waitFor(() => {
      expect(screen.getByTestId('review-policy')).toHaveTextContent('yolo')
    })
    expect(screen.getByTestId('memory')).toHaveTextContent('true')
    expect(screen.getByTestId('goal')).toHaveTextContent('9')
    expect(screen.getByTestId('enable-plan')).toHaveTextContent('false')

    fireEvent.click(screen.getByText('turn-on-plan'))
    await waitFor(() => {
      expect(screen.getByTestId('enable-plan')).toHaveTextContent('true')
    })
    await act(async () => {})
    setRemoteValueMock.mockClear()

    act(() => {
      emiter.emit(
        'onAIAgentChatSettingChange',
        serializeAIAgentChatSetting({
          ...AIAgentSettingDefault,
          ReviewPolicy: 'manual',
          DisableMemoryTriage: true,
          Strategy: { GoalMinIterations: 9, MaxSubAgents: 4 },
        }),
      )
    })

    await waitFor(() => {
      expect(screen.getByTestId('review-policy')).toHaveTextContent('manual')
    })
    expect(screen.getByTestId('enable-plan')).toHaveTextContent('true')
    expect(screen.getByTestId('memory')).toHaveTextContent('true')
    expect(screen.getByTestId('goal')).toHaveTextContent('9')

    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it('按 key 切换卸载会话 A、挂载会话 B 后，A 的旧设置回滚不会改写 B 的设置与请求缓存', async () => {
    const sessionA = {
      SessionID: 'session-a',
      Title: 'A',
      StartParams: { DisableCommandSecurityRules: false, DisableBuiltinSyntaxFlowRules: true },
    } as AISession
    const sessionB = {
      SessionID: 'history',
      Title: 'B',
      StartParams: { DisableCommandSecurityRules: true, DisableBuiltinSyntaxFlowRules: false },
    } as AISession
    querySessionMock.mockImplementation(async ({ Filter }) =>
      sessionResponse([sessionA, sessionB].filter((item) => Filter?.SessionID?.includes(item.SessionID))),
    )
    render(<AIAgent pageId="switch-rollback" initialSession={sessionA} />)
    await waitFor(() =>
      expect(JSON.parse(screen.getByTestId('setting').textContent!).DisableCommandSecurityRules).toBe(false),
    )
    const staleUpdateForA = ipc.setSettingForSessionBySession.get('session-a')!
    expect(staleUpdateForA).toBeTypeOf('function')

    fireEvent.click(screen.getByText('select-history'))
    await waitFor(() =>
      expect(JSON.parse(screen.getByTestId('setting').textContent!).DisableCommandSecurityRules).toBe(true),
    )
    expect(ipc.chatUnmounted).toHaveBeenCalledTimes(1)
    expect(ipc.chatMounted).toHaveBeenCalledTimes(2)
    vi.mocked(globalSessionEngine.updateSessionConfig).mockClear()

    act(() => {
      staleUpdateForA('session-a', (current) => ({
        ...current,
        DisableCommandSecurityRules: false,
        DisableBuiltinSyntaxFlowRules: true,
      }))
    })

    expect(JSON.parse(screen.getByTestId('setting').textContent!)).toMatchObject({
      DisableCommandSecurityRules: true,
      DisableBuiltinSyntaxFlowRules: false,
    })
    expect(JSON.parse(screen.getByTestId('active-chat').textContent!).StartParams).toMatchObject({
      DisableCommandSecurityRules: true,
      DisableBuiltinSyntaxFlowRules: false,
    })
    expect(globalSessionEngine.updateSessionConfig).not.toHaveBeenCalled()
    expect(globalSessionEngine.ensureSession('history').request).toMatchObject({
      DisableCommandSecurityRules: true,
      DisableBuiltinSyntaxFlowRules: false,
    })
  })

  it('打开历史会话回填 StartParams 时不覆盖全局 EnableFunctionCallMode', async () => {
    const historySession = {
      SessionID: 'history-call-mode',
      Title: '历史会话',
      StartParams: { EnableFunctionCallMode: true, AICallTokenLimit: 120 },
    } as AISession
    querySessionMock.mockResolvedValue(sessionResponse([historySession]))
    render(<AIAgent pageId="history-call-mode-tab" initialSession={historySession} />)

    await waitFor(() => expect(JSON.parse(screen.getByTestId('setting').textContent!).AICallTokenLimit).toBe(120))
    expect(JSON.parse(screen.getByTestId('setting').textContent!)).not.toHaveProperty('EnableFunctionCallMode')
  })
})
