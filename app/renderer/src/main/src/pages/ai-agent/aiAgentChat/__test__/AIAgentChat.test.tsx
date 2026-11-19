import '../../../ai-re-act/hooks/__test__/setupElectron'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
// 真实启动 Hook 的导入链会在加载期探测 canvas。
vi.mock('lottie-web', () => ({ default: vi.fn() }))
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import cloneDeep from 'lodash/cloneDeep'
import type { AIChatSubmitParams } from '../type'
import type { AIChatInputDraft } from '../../template/type'
import { AIAgentChat } from '../AIAgentChat'
import emiter from '@/utils/eventBus/eventBus'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { ReActChatEventEnum } from '../../defaultConstant'
import { onReStart } from '../../utils'
import { StrictMode } from 'react'
import { AIAgentSettingDefault, defaultAIGlobalConfig } from '../../defaultConstant'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'
import type { AIGlobalConfig } from '../../aiModelList/utils'
import type * as StartAIChatModule from '@/pages/ai-re-act/hooks/useStartAIChat'
import type * as AiAgentUtilsModule from '../../utils'
import { syncAIAgentPageInfo } from '../../utils/syncAIAgentPageInfo'
import { setConfirmedEnableFunctionCallModeForTest } from '../../utils/aiAgentChatSettingCache'
import { usePageInfo, type PageNodeItemProps } from '@/store/pageInfo'

const mocks = vi.hoisted(() => ({
  activeChat: undefined as { SessionID: string; isDraftSession?: boolean } | undefined,
  startChat: vi.fn(),
  onSubmitResult: vi.fn(),
  cancelPendingChat: vi.fn(),
  onClose: vi.fn(),
  setActiveChat: vi.fn(),
  setSetting: vi.fn(),
  getSetting: vi.fn(),
  openChatInNewTab: false,
  inViewPort: true,
  onStart: vi.fn(),
  useRealStart: false,
  getAIGlobalConfig: vi.fn(),
}))
vi.mock('../../useContext/useStore', () => ({
  default: () => ({
    activeChat: mocks.activeChat,
    openChatInNewTab: mocks.openChatInNewTab,
    pageId: 'test-tab',
    pendingChat: { status: 'connecting' },
  }),
}))
vi.mock('../../useContext/useDispatcher', () => ({ default: () => ({ ...mocks }) }))
vi.mock('ahooks', async () => ({ ...(await vi.importActual('ahooks')), useInViewport: () => [mocks.inViewPort] }))
vi.mock('@/pages/ai-re-act/hooks/useStartAIChat', async () => {
  const actual = await vi.importActual<typeof StartAIChatModule>('@/pages/ai-re-act/hooks/useStartAIChat')
  return {
    useStartAIChat: (params?: Parameters<typeof actual.useStartAIChat>[0]) =>
      mocks.useRealStart ? actual.useStartAIChat(params) : mocks.startChat,
  }
})
vi.mock('@/pages/ai-re-act/hooks/useCurrentSessionId', () => ({ default: () => mocks.activeChat?.SessionID || '' }))
vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', () => {
  return {
    useCurrentStore: () => globalSessionEngine.ensureSession(mocks.activeChat?.SessionID || '').store.renderStore,
    useCurrentMeta: () => globalSessionEngine.ensureSession(mocks.activeChat?.SessionID || '').meta,
  }
})
vi.mock('@/utils/kv', () => ({ getRemoteValue: vi.fn().mockResolvedValue('false'), setRemoteValue: vi.fn() }))
vi.mock('@/pages/KnowledgeBase/hooks/useMultipleHoldGRPCStream', () => ({ default: () => [[], { tokens: [] }] }))
vi.mock('@/pages/KnowledgeBase/hooks/useKnowledgeBase', () => ({ useKnowledgeBase: () => ({ clearAll: vi.fn() }) }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('../../aiModelList/utils', () => ({
  isForcedSetAIModal: vi.fn(),
  grpcGetAIGlobalConfig: (...args: unknown[]) => mocks.getAIGlobalConfig(...args),
  grpcSetAIGlobalConfig: vi.fn(),
}))
vi.mock('../../utils', async () => {
  const actual = await vi.importActual<typeof AiAgentUtilsModule>('../../utils')
  return {
    ...actual,
    onReStart: vi.fn(),
    createActiveChatSessionId: () => 'client-session',
  }
})
vi.mock('../../utils/syncAIAgentPageInfo', () => ({ syncAIAgentPageInfo: vi.fn() }))
vi.mock('../../grpc', () => ({ grpcGetAIForge: vi.fn() }))
vi.mock('../../aiToolList/utils', () => ({ grpcGetAIToolById: vi.fn() }))
vi.mock('@/pages/plugins/utils', () => ({ apiCancelDebugPlugin: vi.fn() }))
vi.mock('../../components/aiMilkdownInput/utils', () => ({ aiInputWithParamsTemplate: vi.fn() }))
vi.mock('@/pages/ai-agent/components/aiReActChatReview/AIReActChatReview', () => ({ AIReActChatReview: () => null }))
vi.mock('@/components/yakitUI/YakitHint/YakitHint', () => ({ YakitHint: () => null }))
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({ YakitModalConfirm: () => null }))
vi.mock('../AIAgentChatLayout/AIAgentChatLayout', () => ({
  // 故意不挂载聊天组件、不赋值 aiReActChatRef，验证首问不依赖聊天页挂载。
  AIAgentChatLayout: ({
    mode,
    onTriageSubmit,
    initialDraft,
  }: {
    mode: string
    onTriageSubmit: (value: AIChatSubmitParams, draft?: AIChatInputDraft) => boolean
    initialDraft?: AIChatInputDraft
  }) => (
    <div>
      <span data-testid="mode">{mode}</span>
      <button
        onClick={() =>
          onTriageSubmit(
            { qs: 'first question', sessionId: 'image-draft' },
            {
              markdown: 'first question',
              selectedMaterials: [],
              hiddenInlineKeys: [],
              selectedResourceIds: { http: ['7'], risk: ['8'] },
            },
          )
        }
      >
        submit
      </button>
      <button onClick={() => mocks.onSubmitResult(onTriageSubmit({ qs: 'first question' }))}>submit-text</button>
      {initialDraft && (
        <button onClick={() => onTriageSubmit({ qs: initialDraft.markdown, focusMode: initialDraft.focusMode })}>
          retry-draft
        </button>
      )}
    </div>
  ),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.startChat.mockReturnValue(true)
  mocks.activeChat = undefined
  mocks.openChatInNewTab = false
  mocks.inViewPort = true
  mocks.useRealStart = false
  mocks.onStart.mockReset()
  mocks.getAIGlobalConfig.mockReset()
  mocks.getSetting.mockReturnValue(AIAgentSettingDefault)
  globalSessionEngine.sessionStores.setState(new Map(), true)
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('welcome submission', () => {
  it.each([false, true])('项目草稿首问在已绑定的标签内启动，接纳结果为 %s 时不清空项目配置', (accepted) => {
    mocks.openChatInNewTab = true
    mocks.activeChat = { SessionID: 'project-draft', isDraftSession: true }
    mocks.startChat.mockReturnValueOnce(accepted)
    const queryPage = vi.spyOn(usePageInfo.getState(), 'queryPagesDataById').mockReturnValue({
      pageParamsInfo: { aiAgentPageInfo: { session: mocks.activeChat } },
    } as PageNodeItemProps)
    const opened = vi.fn()
    emiter.on('openPage', opened)
    try {
      render(<AIAgentChat />)
      fireEvent.click(screen.getByRole('button', { name: 'submit-text' }))
      expect(mocks.startChat).toHaveBeenCalledExactlyOnceWith(
        { qs: 'first question', target: { kind: 'new', sessionId: 'project-draft' } },
        expect.any(Function),
        expect.any(Function),
      )
      expect(mocks.onSubmitResult).toHaveBeenCalledWith(accepted)
      expect(opened).not.toHaveBeenCalled()
      expect(mocks.setActiveChat).not.toHaveBeenCalled()
      expect(mocks.setSetting).not.toHaveBeenCalled()
      expect(screen.getByTestId('mode')).toHaveTextContent(accepted ? 're-act' : 'welcome')
    } finally {
      queryPage.mockRestore()
      emiter.off('openPage', opened)
    }
  })

  it.each([false, true])('欢迎页传递启动接纳结果 %s，仅接纳时切换模式', (accepted) => {
    mocks.startChat.mockReturnValueOnce(accepted)
    render(<AIAgentChat />)

    fireEvent.click(screen.getByRole('button', { name: 'submit-text' }))

    expect(mocks.onSubmitResult).toHaveBeenCalledExactlyOnceWith(accepted)
    expect(screen.getByTestId('mode')).toHaveTextContent(accepted ? 're-act' : 'welcome')
  })

  it('固定欢迎页隐藏时仍响应仅发给自己的重置事件', () => {
    mocks.inViewPort = false
    mocks.openChatInNewTab = true
    mocks.activeChat = { SessionID: 'welcome-session', isDraftSession: true }
    render(<AIAgentChat />)
    act(() => emiter.emit('onReActChatEvent', JSON.stringify({ type: ReActChatEventEnum.NEW_CHAT, pageId: 'other' })))
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
    act(() =>
      emiter.emit('onReActChatEvent', JSON.stringify({ type: ReActChatEventEnum.NEW_CHAT, pageId: 'test-tab' })),
    )
    expect(mocks.setActiveChat).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ isDraftSession: true, SessionID: expect.any(String) }),
    )
  })

  it('一级欢迎页发送只打开新标签并重置自身，会话在新标签中建立且 StrictMode 不重复发送', async () => {
    mocks.openChatInNewTab = true
    mocks.activeChat = { SessionID: 'welcome-session', isDraftSession: true }
    const setting = {
      ...AIAgentSettingDefault,
      EnablePlan: true,
      Strategy: { ...AIAgentSettingDefault.Strategy, EnableGoalMode: true, GoalDurationSeconds: 1800 },
    }
    mocks.getSetting.mockReturnValue(setting)
    // 与页面 dispatcher 一致，修改当前设置会写回当前 SessionID。
    mocks.setSetting.mockImplementationOnce((update) =>
      globalSessionEngine.updateSessionConfig('welcome-session', update(setting)),
    )
    const opened = vi.fn()
    emiter.on('openPage', opened)
    try {
      const source = render(<AIAgentChat />)
      fireEvent.click(screen.getByRole('button', { name: 'submit' }))
      expect(mocks.startChat).not.toHaveBeenCalled()
      expect(JSON.parse(opened.mock.calls[0][0])).toMatchObject({
        route: 'ai-agent',
        params: { aiAgentPageInfo: { session: { SessionID: 'welcome-session', isDraftSession: true } } },
      })
      expect(mocks.setActiveChat).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ isDraftSession: true, SessionID: expect.any(String) }),
      )
      const nextWelcome = mocks.setActiveChat.mock.calls[0][0]
      expect(nextWelcome.SessionID).not.toBe('welcome-session')
      expect(globalSessionEngine.ensureSession('welcome-session').request.Strategy).toEqual(setting.Strategy)
      expect(globalSessionEngine.ensureSession(nextWelcome.SessionID).request.Strategy).toEqual(
        AIAgentSettingDefault.Strategy,
      )
      expect(syncAIAgentPageInfo).toHaveBeenCalledWith({
        pageId: 'test-tab',
        aiAgentPageInfo: { defualtAIMentionCommandParams: undefined, forgeExec: undefined },
        emitSessionData: false,
      })
      const { meta, request } = globalSessionEngine.ensureSession('welcome-session')
      expect(request).toEqual(setting)
      expect(request).not.toBe(setting)
      expect(meta.pendingWelcomeInput).toEqual({
        qs: 'first question',
        sessionId: 'image-draft',
      })
      expect(meta.welcomeDraft).toMatchObject({
        status: 'pending',
        draft: {
          markdown: 'first question',
          selectedResourceIds: { http: ['7'], risk: ['8'] },
        },
      })
      expect(screen.getByTestId('mode')).toHaveTextContent('welcome')
      await act(async () => vi.runOnlyPendingTimersAsync())
      expect(mocks.startChat).not.toHaveBeenCalled()
      source.unmount()

      render(
        <StrictMode>
          <AIAgentChat />
        </StrictMode>,
      )
      await act(async () => vi.runOnlyPendingTimersAsync())
      expect(mocks.startChat).toHaveBeenCalledOnce()
      expect(mocks.startChat.mock.calls[0][0]).toEqual({
        qs: 'first question',
        target: { kind: 'new', sessionId: 'welcome-session' },
      })
      expect(meta.pendingWelcomeInput).toBeUndefined()
      expect(meta.welcomeDraft).toBeUndefined()
      expect(request).toEqual(setting)
      expect(opened).toHaveBeenCalledOnce()
      expect(screen.getByTestId('mode')).toHaveTextContent('re-act')
      expect(mocks.onClose).not.toHaveBeenCalled()
      expect(mocks.cancelPendingChat).not.toHaveBeenCalled()
    } finally {
      mocks.setSetting.mockReset()
      emiter.off('openPage', opened)
    }
  })

  it('新标签只领取自己会话的首问，不影响另一标签的提交', async () => {
    mocks.openChatInNewTab = true
    mocks.activeChat = { SessionID: 'other-welcome', isDraftSession: true }
    const pending = { input: { qs: 'first question' }, setting: AIAgentSettingDefault }
    const { meta, request } = globalSessionEngine.ensureSession('welcome-session')
    Object.assign(meta, {
      pendingWelcomeInput: cloneDeep(pending.input),
    })
    Object.assign(request, cloneDeep(pending.setting))
    render(<AIAgentChat />)
    await act(async () => vi.runOnlyPendingTimersAsync())
    expect(mocks.startChat).not.toHaveBeenCalled()
    expect(meta.pendingWelcomeInput).toEqual(pending.input)
    expect(request).toEqual(pending.setting)
  })

  it('同一会话重复挂载时只领取并发送一次首问', async () => {
    mocks.openChatInNewTab = true
    mocks.activeChat = { SessionID: 'welcome-session', isDraftSession: true }
    const { meta, request } = globalSessionEngine.ensureSession('welcome-session')
    Object.assign(meta, {
      pendingWelcomeInput: { qs: 'first question' },
    })
    Object.assign(request, cloneDeep(AIAgentSettingDefault))
    render(
      <>
        <AIAgentChat />
        <AIAgentChat />
      </>,
    )
    await act(async () => vi.runOnlyPendingTimersAsync())

    expect(mocks.startChat).toHaveBeenCalledOnce()
    expect(mocks.startChat.mock.calls[0][0]).toEqual({
      qs: 'first question',
      target: { kind: 'new', sessionId: 'welcome-session' },
    })
    expect(meta.pendingWelcomeInput).toBeUndefined()
    expect(request).toEqual(AIAgentSettingDefault)
  })

  it('新标签启动被拒绝时恢复完整草稿，并可在同一标签重新提交', async () => {
    mocks.openChatInNewTab = true
    mocks.activeChat = { SessionID: 'welcome-session', isDraftSession: true }
    const input = { qs: 'first question' }
    const draft: AIChatInputDraft = {
      markdown: 'original first question',
      selectedMaterials: [{ mentionType: 'file', mentionId: 'report.txt', mentionName: 'report.txt' }],
      hiddenInlineKeys: ['browser:one'],
      selectedResourceIds: { http: ['7'], risk: ['8'] },
      focusMode: 'scene',
      enabledCapabilities: [{ Name: 'review', Type: 'skill' }],
    }
    const { meta, request } = globalSessionEngine.ensureSession('welcome-session')
    meta.pendingWelcomeInput = input
    meta.welcomeDraft = { status: 'pending', draft }
    Object.assign(request, cloneDeep(AIAgentSettingDefault))
    const guard = vi.spyOn(globalSessionEngine, 'canStartExecutingSession').mockReturnValue(false)
    try {
      render(<AIAgentChat />)
      await act(async () => vi.runOnlyPendingTimersAsync())
      await act(async () => vi.runOnlyPendingTimersAsync())

      expect(mocks.startChat).not.toHaveBeenCalled()
      expect(guard).toHaveBeenCalledTimes(1)
      expect(meta.pendingWelcomeInput).toBeUndefined()
      expect(meta.welcomeDraft).toEqual({ status: 'recovered', draft })
      expect(screen.getByTestId('mode')).toHaveTextContent('welcome')
      expect(request).toEqual(AIAgentSettingDefault)

      fireEvent.click(screen.getByRole('button', { name: 'retry-draft' }))
      expect(meta.welcomeDraft).toEqual({ status: 'recovered', draft })
      expect(mocks.startChat).not.toHaveBeenCalled()

      guard.mockReturnValue(true)
      fireEvent.click(screen.getByRole('button', { name: 'retry-draft' }))
      expect(mocks.startChat).toHaveBeenCalledOnce()
      expect(mocks.startChat.mock.calls[0][0]).toEqual({
        qs: draft.markdown,
        focusMode: draft.focusMode,
        target: { kind: 'new', sessionId: 'welcome-session' },
      })
      expect(meta.welcomeDraft).toBeUndefined()
      expect(mocks.setActiveChat).not.toHaveBeenCalled()
      expect(screen.getByTestId('mode')).toHaveTextContent('re-act')
    } finally {
      guard.mockRestore()
    }
  })

  it('新标签领取首问前卸载时保留会话数据', async () => {
    mocks.openChatInNewTab = true
    mocks.activeChat = { SessionID: 'welcome-session', isDraftSession: true }
    const input = { qs: 'first question' }
    const { meta, request } = globalSessionEngine.ensureSession('welcome-session')
    Object.assign(meta, {
      pendingWelcomeInput: input,
    })
    Object.assign(request, cloneDeep(AIAgentSettingDefault))
    const view = render(<AIAgentChat />)
    view.unmount()
    await act(async () => vi.runOnlyPendingTimersAsync())

    expect(mocks.startChat).not.toHaveBeenCalled()
    expect(meta.pendingWelcomeInput).toEqual(input)
    expect(request).toEqual(AIAgentSettingDefault)
  })

  it('等待全局配置失败时把首问放回欢迎页', async () => {
    mocks.openChatInNewTab = true
    mocks.activeChat = { SessionID: 'welcome-session', isDraftSession: true }
    const draft: AIChatInputDraft = {
      markdown: 'original first question',
      selectedMaterials: [],
      hiddenInlineKeys: [],
      selectedResourceIds: { http: [], risk: [] },
      focusMode: 'scene',
    }
    mocks.startChat.mockImplementation((_value, _onAccepted, onRejected) => {
      onRejected?.()
      return 'pending'
    })
    const { meta } = globalSessionEngine.ensureSession('welcome-session')
    meta.pendingWelcomeInput = { qs: 'first question' }
    meta.welcomeDraft = { status: 'pending', draft }
    render(<AIAgentChat />)
    await act(async () => vi.runOnlyPendingTimersAsync())

    expect(meta.pendingWelcomeInput).toBeUndefined()
    expect(meta.welcomeDraft).toEqual({ status: 'recovered', draft })
    expect(screen.getByTestId('mode')).toHaveTextContent('welcome')
    expect(screen.getByRole('button', { name: 'retry-draft' })).toBeInTheDocument()
  })

  it('回读后名额用尽时，真实启动把原草稿放回欢迎页并可再次提交', async () => {
    mocks.useRealStart = true
    mocks.openChatInNewTab = true
    mocks.activeChat = { SessionID: 'welcome-session', isDraftSession: true }
    mocks.onStart.mockReturnValueOnce(false).mockReturnValue('stream-token')
    const draft: AIChatInputDraft = {
      markdown: 'original first question',
      selectedMaterials: [{ mentionType: 'file', mentionId: 'report.txt', mentionName: 'report.txt' }],
      hiddenInlineKeys: ['browser:one'],
      selectedResourceIds: { http: ['7'], risk: ['8'] },
      focusMode: 'scene',
      enabledCapabilities: [{ Name: 'review', Type: 'skill' }],
    }
    let resolveRead!: (value: AIGlobalConfig) => void
    mocks.getAIGlobalConfig.mockReturnValue(
      new Promise<AIGlobalConfig>((resolve) => {
        resolveRead = resolve
      }),
    )
    useAIGlobalConfigStore.setState({
      aiGlobalConfig: { ...defaultAIGlobalConfig },
      persistedAiGlobalConfig: undefined,
      configSavePending: false,
    })
    setConfirmedEnableFunctionCallModeForTest(undefined)
    const { meta } = globalSessionEngine.ensureSession('welcome-session')
    meta.pendingWelcomeInput = { qs: 'first question' }
    meta.welcomeDraft = { status: 'pending', draft }
    try {
      render(<AIAgentChat />)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(mocks.onStart).not.toHaveBeenCalled()
      expect(meta.pendingWelcomeInput).toBeUndefined()
      expect(meta.welcomeDraft).toEqual({ status: 'pending', draft })

      const confirmed = {
        ...defaultAIGlobalConfig,
        DisableCommandSecurityRules: false,
        DisableBuiltinSyntaxFlowRules: false,
      }
      await act(async () => {
        resolveRead(confirmed)
        await Promise.resolve()
      })

      expect(mocks.onStart).toHaveBeenCalledOnce()
      expect(meta.welcomeDraft).toEqual({ status: 'recovered', draft })
      expect(screen.getByTestId('mode')).toHaveTextContent('welcome')
      expect(screen.getByRole('button', { name: 'retry-draft' })).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'retry-draft' }))
      expect(mocks.onStart).toHaveBeenCalledTimes(2)
      expect(mocks.onStart.mock.calls[1][0].params.Params.UserQuery).toBe(draft.markdown)
      expect(mocks.onStart.mock.calls[1][0].params.FocusModeLoop).toBe(draft.focusMode)
      expect(meta.welcomeDraft).toBeUndefined()
      expect(screen.getByTestId('mode')).toHaveTextContent('re-act')
    } finally {
      mocks.useRealStart = false
      useAIGlobalConfigStore.setState({
        aiGlobalConfig: { ...defaultAIGlobalConfig },
        persistedAiGlobalConfig: undefined,
        configSavePending: false,
      })
    }
  })

  it('欢迎页纯文本首问使用预分配 ID 创建新会话', () => {
    mocks.activeChat = { SessionID: 'welcome-session', isDraftSession: true }
    render(<AIAgentChat />)
    expect(screen.getByTestId('mode')).toHaveTextContent('welcome')
    expect(onReStart).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'submit-text' }))
    expect(mocks.startChat.mock.calls[0][0]).toEqual(
      expect.objectContaining({ target: { kind: 'new', sessionId: 'welcome-session' } }),
    )
  })
  it('欢迎页图片首问也沿用 activeChat 的 ID', () => {
    mocks.activeChat = { SessionID: 'welcome-session', isDraftSession: true }
    render(<AIAgentChat />)
    fireEvent.click(screen.getByRole('button', { name: 'submit' }))
    expect(mocks.startChat.mock.calls[0][0]).toEqual(
      expect.objectContaining({ target: { kind: 'new', sessionId: 'welcome-session' } }),
    )
  })
  it.each([
    { activeChat: undefined, button: 'submit-text', sessionId: 'client-session' },
    { activeChat: { SessionID: '', isDraftSession: true }, button: 'submit', sessionId: 'image-draft' },
    { activeChat: { SessionID: '', isDraftSession: true }, button: 'submit-text', sessionId: 'client-session' },
    { activeChat: { SessionID: 'history-session' }, button: 'submit-text', sessionId: 'client-session' },
  ])('新建时无法复用欢迎页 ID 则使用输入 ID 或新 ID：%j', ({ activeChat, button, sessionId }) => {
    mocks.activeChat = activeChat
    render(<AIAgentChat />)

    fireEvent.click(screen.getByRole('button', { name: button }))

    expect(mocks.startChat.mock.calls[0][0]).toEqual(expect.objectContaining({ target: { kind: 'new', sessionId } }))
  })
  it('达到多 Tab 并发上限时保持欢迎页，不丢弃输入去打开空白会话', () => {
    mocks.openChatInNewTab = true
    const guard = vi.spyOn(globalSessionEngine, 'canStartExecutingSession').mockReturnValueOnce(false)
    render(<AIAgentChat />)
    fireEvent.click(screen.getByRole('button', { name: 'submit' }))
    expect(guard).toHaveBeenCalledWith(undefined, true)
    expect(mocks.startChat).not.toHaveBeenCalled()
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
    expect(globalSessionEngine.sessionStores.getState().get('client-session')).toBeUndefined()
    expect(screen.getByTestId('mode')).toHaveTextContent('welcome')
    guard.mockRestore()
  })

  it.each([undefined, 'history-session'])(
    'welcome starts a new session even with selected history %s',
    async (activeId) => {
      mocks.activeChat = activeId ? { SessionID: activeId } : undefined
      const { unmount } = render(<AIAgentChat />)
      fireEvent.click(screen.getByRole('button', { name: 'submit' }))
      // 没有推进任何 timer，旧的 setTimeout + ref 转发会丢失这次提交。
      expect(mocks.startChat).toHaveBeenCalledOnce()
      expect(mocks.startChat.mock.calls[0][0]).toEqual({
        qs: 'first question',
        target: { kind: 'new', sessionId: 'image-draft' },
      })
      expect(screen.getByTestId('mode')).toHaveTextContent('re-act')
      act(() =>
        emiter.emit('onReActChatEvent', JSON.stringify({ type: ReActChatEventEnum.NEW_CHAT, pageId: 'test-tab' })),
      )
      expect(screen.getByTestId('mode')).toHaveTextContent('welcome')
      expect(mocks.setActiveChat).toHaveBeenCalledWith(
        expect.objectContaining({ isDraftSession: true, SessionID: expect.any(String) }),
      )
      expect(mocks.cancelPendingChat).not.toHaveBeenCalled()
      expect(mocks.onClose).not.toHaveBeenCalled()
      unmount()
      await act(async () => vi.runOnlyPendingTimersAsync())
      expect(mocks.startChat).toHaveBeenCalledTimes(1)
    },
  )
})
