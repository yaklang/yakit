import '../../../ai-re-act/hooks/__test__/setupElectron'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { onReStart } from '..'
import {
  resetLatestEnableFunctionCallModeForTest,
  setConfirmedEnableFunctionCallModeForTest,
} from '../aiAgentChatSettingCache'
import { getRemoteValue } from '@/utils/kv'
import type { AISession } from '../../type/aiChat'
import { grpcGetAIGlobalConfig, grpcSetAIGlobalConfig, type AIGlobalConfig } from '../../aiModelList/utils'
import { defaultAIGlobalConfig } from '../../defaultConstant'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'
import useAIGlobalConfig from '@/pages/ai-re-act/hooks/useAIGlobalConfig'
import { yakitNotify } from '@/utils/notification'

const mocks = vi.hoisted(() => ({ getSessionExecute: vi.fn(), isSessionClosing: vi.fn(), whenSessionClosed: vi.fn() }))
vi.mock('lottie-web', () => ({ default: vi.fn() }))
vi.mock('@/pages/yakRunner/utils', () => ({ isYaklangScriptDeliveryPath: vi.fn() }))
vi.mock('../../historyChat/utils', async () => await import('../../historyChat/deleteSource'))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({ globalSessionEngine: mocks }))
vi.mock('../../aiModelList/utils', () => ({
  grpcGetAIGlobalConfig: vi.fn(),
  grpcSetAIGlobalConfig: vi.fn(),
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/utils/kv', () => ({ getRemoteValue: vi.fn().mockResolvedValue(''), setRemoteValue: vi.fn() }))

const getGlobalConfigMock = vi.mocked(grpcGetAIGlobalConfig)
const setGlobalConfigMock = vi.mocked(grpcSetAIGlobalConfig)

const deferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  const confirmed = {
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
  vi.mocked(yakitNotify).mockClear()
  mocks.isSessionClosing.mockReset().mockReturnValue(false)
  mocks.whenSessionClosed.mockReset()
  mocks.getSessionExecute.mockReset().mockReturnValue(false)
  vi.mocked(getRemoteValue).mockReset().mockResolvedValue('')
  setConfirmedEnableFunctionCallModeForTest(undefined)
})

it.each([undefined, { TimelineSessionID: 'stale-settings', UserQuery: '' }])(
  'resumes the selected ID regardless of saved settings (%s)',
  (setting) => {
    const onStart = vi.fn()
    const activeChat = {
      SessionID: 'selected',
      Source: 'ai',
      StartParams: { TimelineSessionID: 'stale-history', UserQuery: 'old first question' },
    } as AISession
    onReStart({ activeChat, setting, onStart })
    expect(onStart).toHaveBeenCalledExactlyOnceWith({
      kind: 'resume',
      sessionId: 'selected',
      localSource: undefined,
      params: { IsStart: true, Params: expect.objectContaining({ TimelineSessionID: 'selected', UserQuery: '' }) },
    })
    if (!setting) expect(onStart.mock.calls[0][0].params.Params.PreferSessionCachedConfig).toBe(true)
    expect(activeChat.StartParams?.TimelineSessionID).toBe('stale-history')
  },
)

it.each(['coding', 'security'])('恢复 %s 历史会话时仅清除编程会话的旧连接限制', (AgentMode) => {
  const onStart = vi.fn()
  const StartParams = {
    AgentMode,
    Attach: true,
    CodingWorktreeID: 'tree',
    CodingCreateWorktree: true,
    CodingWorktreeBaseRef: 'main',
  }
  onReStart({ activeChat: { SessionID: 'existing', StartParams } as AISession, onStart })
  const { params, sessionId, kind } = onStart.mock.calls[0][0]
  expect({ sessionId, kind }).toEqual({ sessionId: 'existing', kind: 'resume' })
  expect(params.Params).toMatchObject({
    Attach: AgentMode !== 'coding',
    PreferSessionCachedConfig: true,
    UserQuery: '',
    CodingWorktreeID: 'tree',
    CodingCreateWorktree: AgentMode !== 'coding',
    CodingWorktreeBaseRef: AgentMode === 'coding' ? '' : 'main',
  })
  expect(StartParams.Attach).toBe(true)
})

it('does not open another connection for an executing session or an empty selection', () => {
  const onStart = vi.fn()
  onReStart({ activeChat: { SessionID: '' } as AISession, onStart })
  expect(mocks.getSessionExecute).not.toHaveBeenCalled()
  mocks.getSessionExecute.mockReturnValue(true)
  onReStart({ activeChat: { SessionID: 'running' } as AISession, onStart })
  expect(mocks.getSessionExecute).toHaveBeenCalledWith('running')
  expect(onStart).not.toHaveBeenCalled()
})

it.each([
  { name: '旧会话缺少上下文上限', runtimeContextSizeLimit: undefined },
  { name: '服务端默认值标记', runtimeContextSizeLimit: 0 },
  { name: '已保存的前端单位上限', runtimeContextSizeLimit: 600 },
])('恢复$name时请求优先读取会话缓存，并保留原始启动参数', ({ runtimeContextSizeLimit }) => {
  const onStart = vi.fn()
  const startParams = {
    TimelineSessionID: 'stale-history',
    UserQuery: 'old first question',
    ...(runtimeContextSizeLimit === undefined ? {} : { RuntimeContextSizeLimit: runtimeContextSizeLimit }),
  }
  const originalStartParams = { ...startParams }
  const activeChat = {
    SessionID: 'selected',
    Source: 'ai',
    StartParams: startParams,
  } as AISession

  onReStart({ activeChat, onStart })

  expect(onStart).toHaveBeenCalledExactlyOnceWith({
    kind: 'resume',
    sessionId: 'selected',
    localSource: undefined,
    params: {
      IsStart: true,
      Params: expect.objectContaining({
        PreferSessionCachedConfig: true,
        TimelineSessionID: 'selected',
        UserQuery: '',
      }),
    },
  })
  // 这里只验证前端请求契约，缓存配置的实际读取由后端负责。
  expect(onStart.mock.calls[0][0].params.Params).not.toHaveProperty('RuntimeContextSizeLimit')
  expect(activeChat.StartParams).toBe(startParams)
  expect(startParams).toEqual(originalStartParams)
})

it.each([
  { name: '历史禁用、全局启用', history: true, global: false },
  { name: '历史启用、全局禁用', history: false, global: true },
])('恢复会话时命令规则开关以全局配置为准（$name）', ({ history, global }) => {
  const confirmed = {
    ...useAIGlobalConfigStore.getState().aiGlobalConfig,
    DisableCommandSecurityRules: global,
    DisableBuiltinSyntaxFlowRules: global,
  } as AIGlobalConfig
  useAIGlobalConfigStore.setState({
    aiGlobalConfig: confirmed,
    persistedAiGlobalConfig: confirmed,
    configSavePending: false,
  })
  const onStart = vi.fn()
  const activeChat = {
    SessionID: 'selected',
    StartParams: { DisableCommandSecurityRules: history, DisableBuiltinSyntaxFlowRules: history },
  } as AISession

  onReStart({ activeChat, onStart })

  expect(onStart.mock.calls[0][0].params.Params).toMatchObject({
    DisableCommandSecurityRules: global,
    DisableBuiltinSyntaxFlowRules: global,
  })
  // 只改本次请求，不改历史会话保存的参数
  expect(activeChat.StartParams).toMatchObject({
    DisableCommandSecurityRules: history,
    DisableBuiltinSyntaxFlowRules: history,
  })
})

it('冷启动恢复（历史禁用、全局启用、全局读取延迟）等待读取后显式写入两个 false', async () => {
  useAIGlobalConfigStore.setState({ persistedAiGlobalConfig: undefined, configSavePending: false })
  const pendingRead = deferred<AIGlobalConfig>()
  getGlobalConfigMock.mockReturnValueOnce(pendingRead.promise)
  const onStart = vi.fn()
  const activeChat = {
    SessionID: 'selected',
    StartParams: { DisableCommandSecurityRules: true, DisableBuiltinSyntaxFlowRules: true },
  } as AISession

  onReStart({ activeChat, onStart })
  expect(onStart).not.toHaveBeenCalled()

  pendingRead.resolve({
    ...defaultAIGlobalConfig,
    DisableCommandSecurityRules: false,
    DisableBuiltinSyntaxFlowRules: false,
  })
  await waitFor(() => expect(onStart).toHaveBeenCalledTimes(1))

  expect(onStart.mock.calls[0][0].params.Params.DisableCommandSecurityRules).toBe(false)
  expect(onStart.mock.calls[0][0].params.Params.DisableBuiltinSyntaxFlowRules).toBe(false)
  expect(activeChat.StartParams).toMatchObject({
    DisableCommandSecurityRules: true,
    DisableBuiltinSyntaxFlowRules: true,
  })
})

it('冷启动全局读取失败时提示重试且不发出启动请求', async () => {
  useAIGlobalConfigStore.setState({ persistedAiGlobalConfig: undefined, configSavePending: false })
  getGlobalConfigMock.mockRejectedValueOnce(new Error('load-failed'))
  const onStart = vi.fn()
  const activeChat = {
    SessionID: 'selected',
    StartParams: { DisableCommandSecurityRules: true, DisableBuiltinSyntaxFlowRules: true },
  } as AISession

  onReStart({ activeChat, onStart })

  await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', expect.any(String)))
  expect(onStart).not.toHaveBeenCalled()
})

it.each(['resolve', 'reject'] as const)('冷启动等待期间切走则取消旧恢复（%s）', async (outcome) => {
  useAIGlobalConfigStore.setState({ persistedAiGlobalConfig: undefined, configSavePending: false })
  const pendingRead = deferred<AIGlobalConfig>()
  getGlobalConfigMock.mockReturnValueOnce(pendingRead.promise)
  let valid = true
  const onStart = vi.fn()
  const activeChat = {
    SessionID: 'selected',
    StartParams: { DisableCommandSecurityRules: true, DisableBuiltinSyntaxFlowRules: true },
  } as AISession

  onReStart({ activeChat, onStart, shouldStart: () => valid })
  valid = false
  if (outcome === 'resolve') {
    pendingRead.resolve({ ...defaultAIGlobalConfig, DisableCommandSecurityRules: false })
  } else {
    pendingRead.reject(new Error('load-failed'))
  }
  await Promise.resolve()
  await Promise.resolve()

  expect(onStart).not.toHaveBeenCalled()
  expect(yakitNotify).not.toHaveBeenCalled()
})

it.each([true, false])('全局配置保存期间恢复会话等待确认结果（保存成功：%s）', async (succeeded) => {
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

  const { result } = renderHook(() => useAIGlobalConfig({ isShowLoading: false }))
  let savePromise!: Promise<void>
  act(() => {
    savePromise = result.current[1].setAIGlobalConfig({ DisableCommandSecurityRules: true }).catch(() => undefined)
  })
  // 保存进行中：乐观值已变为 true，但确认快照仍为 false
  expect(useAIGlobalConfigStore.getState().aiGlobalConfig.DisableCommandSecurityRules).toBe(true)
  expect(useAIGlobalConfigStore.getState().configSavePending).toBe(true)

  const onStart = vi.fn()
  const activeChat = {
    SessionID: 'selected',
    StartParams: { DisableCommandSecurityRules: true, DisableBuiltinSyntaxFlowRules: true },
  } as AISession
  onReStart({ activeChat, onStart })
  expect(onStart).not.toHaveBeenCalled()

  await act(async () => {
    if (succeeded) pendingSave.resolve(null)
    else pendingSave.reject(new Error('save-failed'))
    await savePromise
  })

  await waitFor(() => expect(onStart).toHaveBeenCalledTimes(1))
  expect(onStart.mock.calls[0][0].params.Params).toMatchObject({
    DisableCommandSecurityRules: succeeded,
    DisableBuiltinSyntaxFlowRules: false,
  })
})

it('waits for the previous Tab to finish closing before reopening its session', async () => {
  let finish!: () => void
  mocks.isSessionClosing.mockReturnValue(true)
  mocks.whenSessionClosed.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve
    }),
  )
  const onStart = vi.fn()
  onReStart({ activeChat: { SessionID: 'closing' } as AISession, onStart })
  expect(onStart).not.toHaveBeenCalled()
  expect(mocks.whenSessionClosed).toHaveBeenCalledWith('closing')
  finish()
  await Promise.resolve()
  expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ kind: 'resume', sessionId: 'closing' }))
})

it('cancels a delayed connection when its page unmounts or session changes', async () => {
  let finish!: () => void
  let valid = true
  mocks.isSessionClosing.mockReturnValue(true)
  mocks.whenSessionClosed.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve
    }),
  )
  const onStart = vi.fn()
  onReStart({ activeChat: { SessionID: 'closing' } as AISession, onStart, shouldStart: () => valid })
  valid = false
  finish()
  await Promise.resolve()
  expect(onStart).not.toHaveBeenCalled()
})

it.each([
  { name: '历史 Function Call、当前全局原生 Action', history: true, current: false },
  { name: '历史原生 Action、当前全局 Function Call', history: false, current: true },
  { name: '历史原生 Action、当前全局跟随默认', history: false, current: undefined },
])('断线重连/恢复会话时调用模式遵守当前全局配置（$name）', ({ history, current }) => {
  setConfirmedEnableFunctionCallModeForTest(current)
  const onStart = vi.fn()
  const activeChat = {
    SessionID: 'reconnect-session',
    Source: 'ai',
    StartParams: {
      TimelineSessionID: 'reconnect-session',
      EnableFunctionCallMode: history,
    },
  } as AISession

  onReStart({ activeChat, onStart })

  expect(onStart).toHaveBeenCalledOnce()
  const params = onStart.mock.calls[0][0].params.Params
  if (current === undefined) expect(params).not.toHaveProperty('EnableFunctionCallMode')
  else expect(params.EnableFunctionCallMode).toBe(current)
  expect(params.PreferSessionCachedConfig).toBe(true)
})

it('显式传入 setting（如历史任务树恢复）时同样以全局调用模式覆写旧值', () => {
  setConfirmedEnableFunctionCallModeForTest(false)
  const onStart = vi.fn()
  const activeChat = {
    SessionID: 'task-tree-session',
    Source: 'ai',
    StartParams: { TimelineSessionID: 'task-tree-session', EnableFunctionCallMode: true },
  } as AISession

  onReStart({
    activeChat,
    setting: { TimelineSessionID: 'task-tree-session', UserQuery: '', EnableFunctionCallMode: true },
    onStart,
  })

  expect(onStart).toHaveBeenCalledOnce()
  expect(onStart.mock.calls[0][0].params.Params.EnableFunctionCallMode).toBe(false)
})

it('冷启动未加载全局会话设置时等待 KV 回读后再建联并应用全局调用模式', async () => {
  resetLatestEnableFunctionCallModeForTest()
  const pendingRead = deferred<string>()
  vi.mocked(getRemoteValue).mockReturnValueOnce(pendingRead.promise)
  const onStart = vi.fn()
  const activeChat = {
    SessionID: 'cold-start-history',
    Source: 'ai',
    StartParams: { TimelineSessionID: 'cold-start-history', EnableFunctionCallMode: true },
  } as AISession

  onReStart({ activeChat, onStart })
  expect(onStart).not.toHaveBeenCalled()

  pendingRead.resolve(JSON.stringify({ EnableFunctionCallMode: false }))
  await waitFor(() => expect(onStart).toHaveBeenCalledOnce())
  expect(onStart.mock.calls[0][0].params.Params.EnableFunctionCallMode).toBe(false)
})
