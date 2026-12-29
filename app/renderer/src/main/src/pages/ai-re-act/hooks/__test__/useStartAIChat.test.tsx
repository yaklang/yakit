import { setExperimentalCoding } from '@/pages/ai-agent/coding/experimentalCodingStore'
import './setupElectron'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AISession } from '@/pages/ai-agent/type/aiChat'
import type * as AIAgentUtils from '@/pages/ai-agent/utils'
import type { AIHandleStartResProps } from '../../aiReActChat/AIReActChatType'
import { useStartAIChat } from '../useStartAIChat'
import {
  AttachedResourceKeyEnum,
  AttachedResourceTypeEnum,
  defaultAIGlobalConfig,
} from '@/pages/ai-agent/defaultConstant'
import { grpcGetAIGlobalConfig, grpcSetAIGlobalConfig, type AIGlobalConfig } from '@/pages/ai-agent/aiModelList/utils'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'
import useAIGlobalConfig from '../useAIGlobalConfig'
import { yakitNotify } from '@/utils/notification'
import {
  resetLatestEnableFunctionCallModeForTest,
  setConfirmedEnableFunctionCallModeForTest,
} from '@/pages/ai-agent/utils/aiAgentChatSettingCache'
import { getRemoteValue } from '@/utils/kv'

const mocks = vi.hoisted(() => ({
  activeChat: undefined as AISession | undefined,
  onStart: vi.fn(),
  prepare: vi.fn(),
  setActiveChat: vi.fn(),
  syncAIAgentPageInfo: vi.fn(),
  emit: vi.fn(),
  setting: { Source: 'ai', TimelineSessionID: 'stale-setting' } as Record<string, unknown>,
  workspace: { id: '11' } as { id: string } | undefined,
}))
vi.mock('lottie-web', () => ({ default: vi.fn() }))
vi.mock('@/pages/yakRunner/utils', () => ({ isYaklangScriptDeliveryPath: vi.fn() }))
vi.mock('@/pages/ai-agent/useContext/useStore', () => ({ default: () => ({ activeChat: mocks.activeChat }) }))
vi.mock('@/pages/ai-agent/useContext/useDispatcher', () => ({
  default: () => ({ onStart: mocks.onStart, setActiveChat: mocks.setActiveChat, getSetting: () => mocks.setting }),
}))
vi.mock('@/pages/ai-agent/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof AIAgentUtils>()
  return {
    ...actual,
    createActiveChatSessionId: () => 'client-session',
    formatAIAgentSetting: (setting: unknown) => setting,
    getAIReActRequestParams: mocks.prepare,
  }
})
vi.mock('@/pages/ai-agent/aiModelList/utils', () => ({
  grpcGetAIGlobalConfig: vi.fn(),
  grpcSetAIGlobalConfig: vi.fn(),
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/utils/kv', () => ({ getRemoteValue: vi.fn().mockResolvedValue(''), setRemoteValue: vi.fn() }))
vi.mock('@/utils/eventBus/eventBus', () => ({ default: { emit: mocks.emit } }))
vi.mock('@/pages/ai-agent/utils/syncAIAgentPageInfo', () => ({
  syncAIAgentPageInfo: mocks.syncAIAgentPageInfo,
}))
vi.mock('@/pages/ai-agent/aiWorkspace/currentWorkspace', () => ({
  getCurrentWorkspace: () => mocks.workspace,
}))

const getGlobalConfigMock = vi.mocked(grpcGetAIGlobalConfig)
const setGlobalConfigMock = vi.mocked(grpcSetAIGlobalConfig)

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.clearAllMocks()
  const confirmed: AIGlobalConfig = {
    ...defaultAIGlobalConfig,
    DisableCommandSecurityRules: false,
    DisableBuiltinSyntaxFlowRules: false,
  }
  useAIGlobalConfigStore.setState({
    aiGlobalConfig: confirmed,
    persistedAiGlobalConfig: confirmed,
    configSavePending: false,
  })
  getGlobalConfigMock.mockReset().mockResolvedValue(confirmed)
  setGlobalConfigMock.mockReset().mockResolvedValue(null)
  mocks.onStart.mockReturnValue('stream-token')
  mocks.prepare.mockImplementation((value) => ({ attachedResourceInfo: value.attachedResourceInfo }))
  setExperimentalCoding(false)
  mocks.activeChat = undefined
  mocks.workspace = { id: '11' }
  mocks.setting = { Source: 'ai', TimelineSessionID: 'stale-setting' }
  vi.mocked(getRemoteValue).mockReset().mockResolvedValue('')
  setConfirmedEnableFunctionCallModeForTest(undefined)
})
afterEach(cleanup)

describe('submission identity', () => {
  it.each([false, 'stream-token'])(
    'notifies acceptance only after asynchronous dispatch accepts: %s',
    async (accepted) => {
      mocks.onStart.mockReturnValue(accepted)
      const onAccepted = vi.fn()
      const startRequest = vi.fn(async ({ params }) => ({ params }))
      const { result } = renderHook(() => useStartAIChat({ startRequest }))
      expect(result.current({ qs: 'hello', target: { kind: 'new', sessionId: 'draft' } }, onAccepted)).toBe(true)
      expect(onAccepted).not.toHaveBeenCalled()
      await act(async () => {})
      expect(mocks.onStart).toHaveBeenCalledOnce()
      expect(onAccepted).toHaveBeenCalledTimes(accepted === false ? 0 : 1)
    },
  )

  it('reports synchronous rejection without changing the selected focus mode', () => {
    mocks.onStart.mockReturnValue(false)
    const setMention = vi.fn()
    const { result } = renderHook(() => useStartAIChat({ setMention }))
    expect(result.current({ qs: 'keep', target: { kind: 'new', sessionId: 'draft' } })).toBe(false)
    expect(setMention).not.toHaveBeenCalled()
  })

  it('reports admission synchronously while business preparation is pending', () => {
    const startRequest = vi.fn(() => new Promise<AIHandleStartResProps>(() => {}))
    const { result } = renderHook(() => useStartAIChat({ startRequest }))
    expect(result.current({ qs: 'hello', target: { kind: 'new', sessionId: 'draft' } })).toBe(true)
    expect(mocks.onStart).not.toHaveBeenCalled()
  })

  it.each(['new', 'resume'] as const)(
    'preserves business preparation and only binds a new session: %s',
    async (kind) => {
      const onChat = vi.fn()
      const onSessionBound = vi.fn()
      const setMention = vi.fn()
      const resource = {
        Type: AttachedResourceTypeEnum.CONTEXT_PROVIDER_TYPE_FILE,
        Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_KEY_FILE_PATH,
        Value: '/image.png',
      }
      const startRequest = vi.fn(async ({ params }: { params: AIHandleStartResProps['params'] }) => ({
        params: { ...params, FocusModeLoop: 'prepared-focus', AttachedResourceInfo: [resource] },
        extraParams: { chatId: 'business-id' },
        onChat,
        onSessionBound,
      }))
      const { result } = renderHook(() => useStartAIChat({ startRequest, setMention }))
      // 配置在 render 之后更新，提交仍应读到最新值。
      mocks.setting = { Source: 'webFuzzer', TimelineSessionID: 'stale-setting' }
      await act(async () =>
        result.current({
          qs: 'hello',
          target: { kind, sessionId: kind === 'new' ? 'client-session' : 'history' },
        }),
      )
      const input = mocks.onStart.mock.calls[0][0]
      expect(input.params.AttachedResourceInfo).toEqual([resource])
      expect(input.params.Params.Source).toBe('webFuzzer')
      expect(input.params.Params).not.toHaveProperty('WorkSpaceId')
      expect(input.params.Params.PreferSessionCachedConfig).toBe(kind === 'resume')
      expect(setMention).toHaveBeenCalledWith({
        mentionId: 'prepared-focus',
        mentionType: 'focusMode',
        mentionName: 'prepared-focus',
      })
      expect(onChat).toHaveBeenCalledTimes(kind === 'new' ? 1 : 0)
      const id = kind === 'new' ? 'client-session' : 'history'
      input.onLinkStart('stream-token')
      input.onLinkSuccess(id, true)
      if (kind === 'new') {
        expect(onSessionBound).toHaveBeenCalledExactlyOnceWith(id)
        expect(mocks.setActiveChat).toHaveBeenCalledWith(
          expect.objectContaining({
            Id: 'business-id',
            SessionID: id,
            viewKey: 'stream-token',
            Source: 'webFuzzer',
            StartParams: expect.objectContaining({ TimelineSessionID: id, UserQuery: '' }),
          }),
        )
        expect(onSessionBound.mock.invocationCallOrder[0]).toBeLessThan(mocks.setActiveChat.mock.invocationCallOrder[0])
      } else {
        expect(onSessionBound).not.toHaveBeenCalled()
        expect(mocks.setActiveChat).not.toHaveBeenCalled()
        expect(mocks.emit).not.toHaveBeenCalled()
      }
    },
  )

  it.each(['new', 'resume'] as const)('%s start uses the global command security rules, not page defaults', (kind) => {
    const confirmed: AIGlobalConfig = {
      ...defaultAIGlobalConfig,
      DisableCommandSecurityRules: true,
      DisableBuiltinSyntaxFlowRules: true,
    }
    useAIGlobalConfigStore.setState({
      aiGlobalConfig: confirmed,
      persistedAiGlobalConfig: confirmed,
      configSavePending: false,
    })
    mocks.setting = { Source: 'ai', DisableCommandSecurityRules: false, DisableBuiltinSyntaxFlowRules: false }
    const { result } = renderHook(() => useStartAIChat())
    act(() => result.current({ qs: 'hello', target: { kind, sessionId: 'session' } }))
    expect(mocks.onStart.mock.calls[0][0].params.Params).toMatchObject({
      DisableCommandSecurityRules: true,
      DisableBuiltinSyntaxFlowRules: true,
    })
  })

  it.each([true, false])('全局保存期间新建会话等待写入与引擎回读确认（保存成功：%s）', async (succeeded) => {
    const initial: AIGlobalConfig = {
      ...defaultAIGlobalConfig,
      DisableCommandSecurityRules: false,
      DisableBuiltinSyntaxFlowRules: false,
    }
    useAIGlobalConfigStore.setState({
      aiGlobalConfig: initial,
      persistedAiGlobalConfig: initial,
      configSavePending: false,
    })
    const pendingSave = deferred<null>()
    setGlobalConfigMock.mockReturnValueOnce(pendingSave.promise)
    getGlobalConfigMock.mockResolvedValue({
      ...initial,
      DisableCommandSecurityRules: succeeded,
      DisableBuiltinSyntaxFlowRules: false,
    })

    const { result: globalHook } = renderHook(() => useAIGlobalConfig({ isShowLoading: false }))
    let savePromise!: Promise<void>
    act(() => {
      savePromise = globalHook.current[1]
        .setAIGlobalConfig({ DisableCommandSecurityRules: true })
        .catch(() => undefined)
    })
    expect(useAIGlobalConfigStore.getState().aiGlobalConfig.DisableCommandSecurityRules).toBe(true)
    expect(useAIGlobalConfigStore.getState().configSavePending).toBe(true)

    const { result } = renderHook(() => useStartAIChat())
    act(() => result.current({ qs: 'hello', target: { kind: 'new', sessionId: 'client-session' } }))
    expect(mocks.onStart).not.toHaveBeenCalled()

    await act(async () => {
      if (succeeded) pendingSave.resolve(null)
      else pendingSave.reject(new Error('save-failed'))
      await savePromise
    })

    await waitFor(() => expect(mocks.onStart).toHaveBeenCalledTimes(1))
    expect(mocks.onStart.mock.calls[0][0].params.Params).toMatchObject({
      DisableCommandSecurityRules: succeeded,
      DisableBuiltinSyntaxFlowRules: false,
    })
  })

  it('冷启动时剥离页面旧开关并等待全局读取完成后显式写入两个 false', async () => {
    useAIGlobalConfigStore.setState({ persistedAiGlobalConfig: undefined, configSavePending: false })
    const pendingRead = deferred<AIGlobalConfig>()
    getGlobalConfigMock.mockReturnValueOnce(pendingRead.promise)
    mocks.setting = { Source: 'ai', DisableCommandSecurityRules: true, DisableBuiltinSyntaxFlowRules: true }

    const { result } = renderHook(() => useStartAIChat())
    act(() => result.current({ qs: 'hello', target: { kind: 'new', sessionId: 'client-session' } }))
    expect(mocks.onStart).not.toHaveBeenCalled()

    await act(async () => {
      pendingRead.resolve({
        ...defaultAIGlobalConfig,
        DisableCommandSecurityRules: false,
        DisableBuiltinSyntaxFlowRules: false,
      })
    })

    await waitFor(() => expect(mocks.onStart).toHaveBeenCalledTimes(1))
    expect(mocks.onStart.mock.calls[0][0].params.Params.DisableCommandSecurityRules).toBe(false)
    expect(mocks.onStart.mock.calls[0][0].params.Params.DisableBuiltinSyntaxFlowRules).toBe(false)
  })

  it('冷启动全局读取失败时提示重试且不发出启动请求', async () => {
    useAIGlobalConfigStore.setState({ persistedAiGlobalConfig: undefined, configSavePending: false })
    getGlobalConfigMock.mockRejectedValueOnce(new Error('load-failed'))
    const onAccepted = vi.fn()
    const { result } = renderHook(() => useStartAIChat())
    act(() => result.current({ qs: 'hello', target: { kind: 'new', sessionId: 'client-session' } }, onAccepted))

    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', expect.any(String)))
    expect(mocks.onStart).not.toHaveBeenCalled()
    expect(onAccepted).not.toHaveBeenCalled()
  })

  it('确认配置超过 8 秒则提示重试，保存标记保持原样，下次启动重新读取', async () => {
    vi.useFakeTimers()
    try {
      useAIGlobalConfigStore.setState({ persistedAiGlobalConfig: undefined, configSavePending: true })
      getGlobalConfigMock.mockReturnValue(new Promise(() => undefined))
      const onRejected = vi.fn()
      const { result } = renderHook(() => useStartAIChat())
      let outcome: boolean | 'pending' = false
      act(() => {
        outcome = result.current(
          { qs: 'hello', target: { kind: 'new', sessionId: 'client-session' } },
          undefined,
          onRejected,
        )
      })
      expect(outcome).toBe('pending')
      expect(mocks.onStart).not.toHaveBeenCalled()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(8000)
      })
      expect(yakitNotify).toHaveBeenCalledWith('error', expect.any(String))
      expect(onRejected).toHaveBeenCalledOnce()
      expect(mocks.onStart).not.toHaveBeenCalled()
      expect(useAIGlobalConfigStore.getState().configSavePending).toBe(true)

      getGlobalConfigMock.mockResolvedValue({
        ...defaultAIGlobalConfig,
        DisableCommandSecurityRules: false,
        DisableBuiltinSyntaxFlowRules: false,
      })
      act(() => {
        result.current({ qs: 'again', target: { kind: 'new', sessionId: 'client-session' } })
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(getGlobalConfigMock).toHaveBeenCalledTimes(2)
      expect(mocks.onStart).toHaveBeenCalledOnce()
      expect(mocks.onStart.mock.calls[0][0].params.Params.UserQuery).toBe('again')
    } finally {
      vi.useRealTimers()
    }
  })

  it('等待全局配置时卸载则不再启动', async () => {
    useAIGlobalConfigStore.setState({ persistedAiGlobalConfig: undefined, configSavePending: false })
    const pendingRead = deferred<AIGlobalConfig>()
    getGlobalConfigMock.mockReturnValueOnce(pendingRead.promise)
    const onRejected = vi.fn()
    const { result, unmount } = renderHook(() => useStartAIChat())
    act(() => {
      expect(
        result.current({ qs: 'hello', target: { kind: 'new', sessionId: 'client-session' } }, undefined, onRejected),
      ).toBe('pending')
    })
    unmount()
    await act(async () => {
      pendingRead.resolve({
        ...defaultAIGlobalConfig,
        DisableCommandSecurityRules: false,
        DisableBuiltinSyntaxFlowRules: false,
      })
    })
    expect(mocks.onStart).not.toHaveBeenCalled()
    expect(onRejected).not.toHaveBeenCalled()
    expect(yakitNotify).not.toHaveBeenCalled()
  })

  it('falls back to the captured target when business preparation rejects after switching history', async () => {
    let reject!: (error: Error) => void
    const startRequest = vi.fn(
      () =>
        new Promise<AIHandleStartResProps>((_resolve, fail) => {
          reject = fail
        }),
    )
    const { result, rerender } = renderHook(() => useStartAIChat({ startRequest }))
    act(() => result.current({ qs: 'first', target: { kind: 'new', sessionId: 'client-session' } }))
    mocks.activeChat = { SessionID: 'other-history' } as AISession
    rerender()
    await act(async () => reject(new Error('prepare failed')))
    expect(mocks.onStart).toHaveBeenCalledTimes(1)
    expect(mocks.onStart.mock.calls[0][0]).toMatchObject({ kind: 'new', params: { Params: { UserQuery: 'first' } } })
    expect(mocks.onStart.mock.calls[0][0].params.Params.TimelineSessionID).toBe('client-session')
  })

  it('starts a welcome submission synchronously with a preallocated session ID, even when a history is selected', () => {
    mocks.activeChat = { SessionID: 'history' } as AISession
    const { result } = renderHook(() => useStartAIChat())
    act(() => result.current({ qs: 'hello', target: { kind: 'new', sessionId: 'image-draft' } }))
    const input = mocks.onStart.mock.calls[0][0]
    expect(input.kind).toBe('new')
    expect(input.sessionId).toBe('image-draft')
    expect(input.params.Params.TimelineSessionID).toBe('image-draft')
    expect(input.params.Params.WorkSpaceId).toBe(11)
    expect(input.params.Params.PreferSessionCachedConfig).toBe(false)
  })

  it.each(['new', 'resume'] as const)(
    'keeps the %s target across asynchronous preparation and a view change',
    async (kind) => {
      let resolve!: (value: AIHandleStartResProps) => void
      const startRequest = vi.fn(
        ({ params }) =>
          new Promise<AIHandleStartResProps>((done) => {
            resolve = () => done({ params })
          }),
      )
      mocks.activeChat = kind === 'resume' ? ({ SessionID: 'original' } as AISession) : undefined
      const { result, rerender } = renderHook(() => useStartAIChat({ startRequest }))
      act(() =>
        result.current({ qs: 'hello', target: { kind, sessionId: kind === 'resume' ? 'original' : 'client-session' } }),
      )
      mocks.activeChat = { SessionID: 'other-history' } as AISession
      rerender()
      await act(async () => resolve({ params: {} }))
      const input = mocks.onStart.mock.calls[0][0]
      expect(input.kind).toBe(kind)
      expect(input.sessionId).toBe(kind === 'resume' ? 'original' : 'client-session')
      expect(input.params.Params.TimelineSessionID).toBe(kind === 'resume' ? 'original' : 'client-session')
    },
  )

  it('persists a background session without changing selection, even after the submitting view unmounts', () => {
    const { result, unmount } = renderHook(() => useStartAIChat())
    act(() => result.current({ qs: 'first question', target: { kind: 'new', sessionId: 'client-session' } }))
    const input = mocks.onStart.mock.calls[0][0]
    input.onLinkStart('transport')
    unmount()
    input.onLinkSuccess('client-session', false)
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
    expect(mocks.syncAIAgentPageInfo).toHaveBeenCalledExactlyOnceWith({
      sessionId: 'client-session',
      title: 'first question',
      aiAgentPageInfo: {
        session: expect.objectContaining({ SessionID: 'client-session', isDraftSession: false }),
      },
      emitSessionData: false,
    })
    const message = JSON.parse(mocks.emit.mock.calls[0][1])
    expect(message.type).toBe('prependSession')
    expect(message.payload).toMatchObject({
      SessionID: 'client-session',
      viewKey: 'transport',
      question: 'first question',
    })
  })

  it.each([undefined, { id: '0' }])('首次发送时工作区为 %j，成功回调保持未绑定', (workspace) => {
    mocks.workspace = workspace
    const { result } = renderHook(() => useStartAIChat())
    act(() => result.current({ qs: 'hello', target: { kind: 'new', sessionId: 'client-session' } }))
    expect(mocks.onStart.mock.calls[0][0].params.Params.WorkSpaceId).toBe(0)
    mocks.workspace = { id: '22' }
    mocks.onStart.mock.calls[0][0].onLinkSuccess('client-session', true)
    expect(mocks.setActiveChat).toHaveBeenCalledWith(expect.objectContaining({ WorkSpaceId: 0 }))
  })

  it('成功回调沿用首次提交的工作空间，不读切换后的当前空间', () => {
    const { result } = renderHook(() => useStartAIChat())
    act(() => result.current({ qs: 'hello', target: { kind: 'new', sessionId: 'client-session' } }))
    mocks.workspace = { id: '22' }
    mocks.onStart.mock.calls[0][0].onLinkSuccess('client-session', true)
    expect(mocks.setActiveChat).toHaveBeenCalledWith(expect.objectContaining({ WorkSpaceId: 11 }))
    const message = JSON.parse(mocks.emit.mock.calls[0][1])
    expect(message.payload.WorkSpaceId).toBe(11)
  })

  it('activates a foreground session after binding', () => {
    const { result } = renderHook(() => useStartAIChat())
    act(() => result.current({ qs: 'hello', target: { kind: 'new', sessionId: 'client-session' } }))
    mocks.onStart.mock.calls[0][0].onLinkSuccess('client-session', true)
    expect(mocks.setActiveChat).toHaveBeenCalledWith(expect.objectContaining({ SessionID: 'client-session' }))
  })

  it.each([
    { name: '全局原生 Action 覆盖页面旧 true', pageValue: true, globalValue: false },
    { name: '全局 Function Call 覆盖页面旧 false', pageValue: false, globalValue: true },
    { name: '全局跟随默认时剥离页面旧值', pageValue: true, globalValue: undefined },
  ])('提交启动时调用模式以已确认全局配置为准（$name）', ({ pageValue, globalValue }) => {
    mocks.setting = { Source: 'ai', EnableFunctionCallMode: pageValue }
    setConfirmedEnableFunctionCallModeForTest(globalValue)
    const { result } = renderHook(() => useStartAIChat())
    act(() => result.current({ qs: 'hello', target: { kind: 'resume', sessionId: 'history' } }))
    const params = mocks.onStart.mock.calls[0][0].params.Params
    if (globalValue === undefined) expect(params).not.toHaveProperty('EnableFunctionCallMode')
    else expect(params.EnableFunctionCallMode).toBe(globalValue)
  })

  it('冷启动未加载全局调用模式时等待 KV 回读后再启动', async () => {
    resetLatestEnableFunctionCallModeForTest()
    const pendingRead = deferred<string>()
    vi.mocked(getRemoteValue).mockReturnValueOnce(pendingRead.promise)
    mocks.setting = { Source: 'ai', EnableFunctionCallMode: true }
    const { result } = renderHook(() => useStartAIChat())
    expect(result.current({ qs: 'hello', target: { kind: 'resume', sessionId: 'history' } })).toBe('pending')
    expect(mocks.onStart).not.toHaveBeenCalled()

    pendingRead.resolve(JSON.stringify({ EnableFunctionCallMode: false }))
    await waitFor(() => expect(mocks.onStart).toHaveBeenCalledOnce())
    expect(mocks.onStart.mock.calls[0][0].params.Params.EnableFunctionCallMode).toBe(false)
  })
})

describe('coding startup gate', () => {
  it('rejects new coding sessions when the experiment is off or the workspace is missing', () => {
    Object.assign(mocks.setting, { AgentMode: 'coding' })
    const { result } = renderHook(() => useStartAIChat())
    expect(result.current({ qs: 'implement', target: { kind: 'new', sessionId: 'coding-new' } })).toBe(false)
    act(() => setExperimentalCoding(true))
    expect(result.current({ qs: 'implement', target: { kind: 'new', sessionId: 'coding-new' } })).toBe(false)
    expect(mocks.onStart).not.toHaveBeenCalled()
  })
  it('sends the selected binding and resumes existing coding sessions after opt-out', () => {
    const binding = { AgentMode: 'coding', CodingWorkspaceID: '22', CodingWorkingDirectory: '/source/tree' }
    Object.assign(mocks.setting, binding, { WorkSpaceId: 11, CodingSourceRoots: ['/source'] })
    const { result } = renderHook(() => useStartAIChat())
    act(() => setExperimentalCoding(true))
    act(() => {
      result.current({ qs: 'implement', target: { kind: 'new', sessionId: 'coding-new' } })
    })
    expect(mocks.onStart.mock.calls[0][0].params.Params).toHaveProperty('WorkSpaceId', 22)
    expect(mocks.onStart.mock.calls[0][0].params.Params).toMatchObject({ ...binding, CodingWorkingDirectory: '' })
    act(() => setExperimentalCoding(false))
    act(() => {
      result.current({ qs: 'continue', target: { kind: 'resume', sessionId: 'coding-new' } })
    })
    expect(mocks.onStart.mock.calls[1][0].params.Params).toMatchObject(binding)
  })
})

it('passes the worktree creation intent only on first startup and leaves effective roots to the engine', () => {
  setExperimentalCoding(true)
  Object.assign(mocks.setting, {
    AgentMode: 'coding',
    CodingWorkspaceID: '22',
    CodingCreateWorktree: true,
    CodingWorktreeBaseRef: 'release',
    CodingWorkingDirectory: '/stale',
    CodingWorkspaceRoots: ['/stale'],
    CodingSourceRoots: ['/source'],
  })
  const { result } = renderHook(() => useStartAIChat())
  act(() => result.current({ qs: 'implement', target: { kind: 'new', sessionId: 'new' } }))
  expect(mocks.onStart.mock.calls[0][0].params.Params).toMatchObject({
    CodingCreateWorktree: true,
    CodingWorktreeBaseRef: 'release',
    CodingWorkingDirectory: '',
    CodingWorkspaceRoots: [],
    CodingSourceRoots: [],
  })
  Object.assign(mocks.setting, { Attach: true })
  act(() => result.current({ qs: '', target: { kind: 'resume', sessionId: 'new' } }))
  expect(mocks.onStart.mock.calls[1][0].params.Params).toMatchObject({
    TimelineSessionID: 'new',
    PreferSessionCachedConfig: true,
    UserQuery: '',
    Attach: false,
    CodingCreateWorktree: false,
    CodingWorktreeBaseRef: '',
  })
})
