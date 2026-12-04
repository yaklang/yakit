import '../../../ai-re-act/hooks/__test__/setupElectron'
import { beforeEach, expect, it, vi } from 'vitest'
import { onReStart } from '..'
import type { AISession } from '../../type/aiChat'
import type { AIGlobalConfig } from '../../aiModelList/utils'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'

const mocks = vi.hoisted(() => ({ getSessionExecute: vi.fn(), isSessionClosing: vi.fn(), whenSessionClosed: vi.fn() }))
vi.mock('lottie-web', () => ({ default: vi.fn() }))
vi.mock('@/pages/yakRunner/utils', () => ({ isYaklangScriptDeliveryPath: vi.fn() }))
vi.mock('../../historyChat/utils', async () => await import('../../historyChat/deleteSource'))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({ globalSessionEngine: mocks }))
beforeEach(() => {
  useAIGlobalConfigStore.setState({ persistedAiGlobalConfig: undefined })
  mocks.isSessionClosing.mockReset().mockReturnValue(false)
  mocks.whenSessionClosed.mockReset()
  mocks.getSessionExecute.mockReset().mockReturnValue(false)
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
  useAIGlobalConfigStore.setState({
    aiGlobalConfig: {
      ...useAIGlobalConfigStore.getState().aiGlobalConfig,
      DisableCommandSecurityRules: global,
      DisableBuiltinSyntaxFlowRules: global,
    },
    persistedAiGlobalConfig: {} as AIGlobalConfig,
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

it('全局配置尚未加载时不覆盖历史参数', () => {
  const onStart = vi.fn()
  const activeChat = { SessionID: 'selected', StartParams: { DisableCommandSecurityRules: true } } as AISession

  onReStart({ activeChat, onStart })

  expect(onStart.mock.calls[0][0].params.Params.DisableCommandSecurityRules).toBe(true)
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
