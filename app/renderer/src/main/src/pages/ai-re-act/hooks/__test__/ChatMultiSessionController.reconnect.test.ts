import './setupElectron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatMultiSessionController } from '../ChatMultiSessionController'
import { AIChatQSDataTypeEnum } from '../aiRender'
import { YakitRoute } from '@/enums/yakitRoute'
import { ipcRendererMock, resetIpcMocks } from './setupElectron'
import { makeGrpcJsonRes, makeGrpcRes } from './fixtures'
import aiChatPersistStore from '../persist/aiChatPersistStore'
import { clearAllUIDrafts } from '../persist/uiDraftStore'
import { persistIndependentItem, drainSessionContentWrites } from '../persist/contentPersistHelper'
import { sessionStatusStore, SessionDeleteStatus } from '../sessionStatus/sessionStatusStore'
import { grpcQueryAIEvent } from '@/pages/ai-agent/grpc'
import { yakitNotify } from '@/utils/notification'
import { restoreAIAgentTabCache } from '@/store/aiAgentTabCache'
import { onReStart } from '@/pages/ai-agent/utils'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'
import { defaultAIGlobalConfig } from '@/pages/ai-agent/defaultConstant'
import { setConfirmedEnableFunctionCallModeForTest } from '@/pages/ai-agent/utils/aiAgentChatSettingCache'

vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/pages/ai-agent/grpc', () => ({ grpcQueryAIEvent: vi.fn().mockResolvedValue({ Events: [], Total: 0 }) }))
vi.mock('@/pages/yakRunner/utils', () => ({ isYaklangScriptDeliveryPath: vi.fn() }))
vi.mock('../AIAgentLogEmitter', () => ({ aiAgentLogEmitter: { dispatch: vi.fn(), clearSessionBuffer: vi.fn() } }))
vi.mock('../persist/aiChatPersistStore', () => ({
  default: {
    deleteSessionPersist: vi.fn(),
    deletePersistBySource: vi.fn(),
    deleteAllPersist: vi.fn(),
    getSessionRender: vi.fn(),
    getSessionContent: vi.fn(),
    getSessionContents: vi.fn(),
    getSessionReferences: vi.fn(),
    setSessionRender: vi.fn(),
    setSessionContent: vi.fn(),
    setSessionReference: vi.fn(),
    deleteSessionContent: vi.fn(),
  },
}))

/** 控制异步读写完成时间，验证流程确实等待事务而非只等待一个微任务。 */
const deferred = <T = void>() => {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
const tick = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve()
}
const message = (id: string) => ({ id, type: AIChatQSDataTypeEnum.THOUGHT, chatType: 'reAct', data: 'saved' }) as any
const historyEnd = (offset = 0) =>
  makeGrpcJsonRes('structured', { next_start_id: offset }, { NodeId: 'recovery_history' })

const streamTokenFor = (sessionId: string) =>
  ipcRendererMock.invoke.mock.calls.findLast(
    ([method, , params]) => method === 'start-ai-re-act' && params?.Params?.TimelineSessionID === sessionId,
  )?.[1]

describe('session reconnect / IDB lifecycle', () => {
  let ctrl: ChatMultiSessionController
  let sessions: Set<string>
  const begin = (id: string, query = '') => {
    sessions.add(id)
    return ctrl.handleStartSession({
      kind: 'resume',
      sessionId: id,
      route: YakitRoute.AI_Agent,
      pageId: 'page',
      params: { Params: { Source: 'ai', UserQuery: query } } as any,
    })
  }
  const start = async (id: string, query = '') => {
    begin(id, query)
    await ctrl.ensureSession(id).meta.lifecycle.preparation
    await emitIPC(id, makeGrpcJsonRes('pong', {}, { SessionId: id }))
  }
  const emitIPC = async (id: string, event: ReturnType<typeof makeGrpcRes>) => {
    const token = streamTokenFor(id)
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-data`)![1]
    listener({}, event)
    await ctrl.ensureSession(id).meta.lifecycle.events
  }
  const requests = () =>
    ipcRendererMock.invoke.mock.calls.filter(([method]) => method === 'send-ai-re-act').map((call) => call[2])

  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
    resetIpcMocks()
    useAIGlobalConfigStore.setState({
      aiGlobalConfig: { ...defaultAIGlobalConfig },
      persistedAiGlobalConfig: { ...defaultAIGlobalConfig },
      configSavePending: false,
    })
    setConfirmedEnableFunctionCallModeForTest(undefined)
    vi.mocked(grpcQueryAIEvent).mockResolvedValue({ Events: [], Total: 0 } as any)
    for (const name of [
      'deleteSessionPersist',
      'deletePersistBySource',
      'deleteAllPersist',
      'setSessionRender',
      'setSessionContent',
      'setSessionReference',
      'deleteSessionContent',
    ] as const) {
      vi.mocked(aiChatPersistStore[name]).mockResolvedValue(undefined as never)
    }
    vi.mocked(aiChatPersistStore.getSessionContents).mockResolvedValue([])
    vi.mocked(aiChatPersistStore.getSessionReferences).mockResolvedValue([])
    ctrl = new ChatMultiSessionController()
    sessions = new Set()
    clearAllUIDrafts()
  })
  afterEach(async () => {
    for (const id of sessions) if (ctrl.isSessionReady(id)) await ctrl.handleSessionEnd(id).catch(() => {})
    vi.useRealTimers()
  })

  it('重连替换 meta 时清除未领取首问', async () => {
    const { meta } = ctrl.ensureSession('existing-session')
    meta.pendingWelcomeInput = { qs: 'stale question' }

    await start('existing-session')

    const current = ctrl.ensureSession('existing-session').meta
    expect(current).not.toBe(meta)
    expect(current.pendingWelcomeInput).toBeUndefined()
  })

  it('clears model context with the session data before reconnecting', async () => {
    const { rawData } = ctrl.ensureSession('context-reconnect')
    const timeout = vi.fn()
    rawData.modelContext = {
      status: 'ready',
      generation: 4,
      promptTokens: 125000,
      pending: { patch: { threshold_tokens: 600000 }, timer: setTimeout(() => timeout(), 10000) },
    }

    await start('context-reconnect')

    expect(rawData.modelContext).toEqual({ status: 'idle', generation: 5 })
    await vi.advanceTimersByTimeAsync(10000)
    expect(timeout).not.toHaveBeenCalled()
  })

  it('releases a pending model context save when its connection ends', async () => {
    await start('context-end')
    const { rawData } = ctrl.ensureSession('context-end')
    const timeout = vi.fn()
    const saved = {
      provider: 'openai',
      model: 'primary',
      context_key: 'owner:primary',
      threshold_tokens: 500000,
      disable_auto_adjust: false,
      minimum_threshold_tokens: 100000,
    }
    rawData.modelContext = {
      status: 'ready',
      generation: 4,
      saved,
      pending: { patch: { threshold_tokens: 600000 }, timer: setTimeout(() => timeout(), 10000) },
    }

    await ctrl.handleSessionEnd('context-end')

    expect(rawData.modelContext.pending).toBeUndefined()
    expect(rawData.modelContext.saved).toBe(saved)
    expect(rawData.modelContext.generation).toBe(5)
    await vi.advanceTimersByTimeAsync(10000)
    expect(timeout).not.toHaveBeenCalled()
  })

  it('旧标签自动重连忽略上下文阈值，保留调用 token 限制', async () => {
    const id = 'legacy-cached-session'
    const [page] = restoreAIAgentTabCache([
      {
        pageParamsInfo: {
          aiAgentPageInfo: {
            session: {
              SessionID: id,
              Source: 'ai',
              StartParams: { Source: 'ai', RuntimeContextSizeLimit: 256000, AICallTokenLimit: 49152 },
            },
          },
        },
      },
    ])
    sessions.add(id)
    onReStart({
      activeChat: page.pageParamsInfo.aiAgentPageInfo!.session!,
      onStart: (params) => {
        ctrl.handleStartSession({ ...params, route: YakitRoute.AI_Agent, pageId: 'page' })
      },
    })
    await ctrl.ensureSession(id).meta.lifecycle.preparation

    expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
      'start-ai-re-act',
      expect.any(String),
      expect.objectContaining({
        Params: expect.objectContaining({
          TimelineSessionID: id,
          AICallTokenLimit: 49152,
        }),
      }),
    )
    const start = ipcRendererMock.invoke.mock.calls.find(([channel]) => channel === 'start-ai-re-act')!
    expect(start[2].Params).not.toHaveProperty('RuntimeContextSizeLimit')
    await emitIPC(id, makeGrpcJsonRes('pong', {}, { SessionId: id }))
  })

  // TODO: 预查询方法及字段暂时注释，消费方案确定后同步恢复以下测试。
  // it.each([false, true])('publishes history after both queries finish (sub Agent first=%s)', async (subAgentFirst) => {
  //   const history = deferred<any>()
  //   const subAgents = deferred<any>()
  //   vi.mocked(grpcQueryAIEvent).mockReturnValueOnce(history.promise).mockReturnValueOnce(subAgents.promise)
  //   const { meta } = ctrl.ensureSession('s')
  //   const loaded = ctrl['loadSessionHistoryBeforeStart']('s', meta)
  //   expect(grpcQueryAIEvent).toHaveBeenNthCalledWith(
  //     1,
  //     {
  //       Filter: {
  //         SessionID: 's',
  //         EventType: ['start_plan_and_execution'],
  //       },
  //       Pagination: { Page: 1, Limit: -1, OrderBy: 'id', Order: 'asc' },
  //     },
  //     true,
  //   )
  //   expect(grpcQueryAIEvent).toHaveBeenNthCalledWith(
  //     2,
  //     {
  //       Filter: { SessionID: 's', EventType: ['structured'], NodeId: ['react_task_created'] },
  //       Pagination: { Page: 1, Limit: -1, OrderBy: 'id', Order: 'asc' },
  //     },
  //     true,
  //   )
  //   expect(ctrl.ensureSession('s').meta.planExecutionHistoryEvents).toEqual([])
  //   expect(ctrl.ensureSession('s').meta.subAgentHistoryEvents).toEqual([])
  //   const plan = { coordinator_id: 'plan-1', 're-act_task': 'question-1' }
  //   const subAgent = { react_task_id: 'child-1', react_task_is_sub_agent: true }
  //   const events = [
  //     makeGrpcJsonRes('start_plan_and_execution', plan),
  //     makeGrpcRes({ Type: 'start_plan_and_execution', Content: Buffer.from('invalid json') }),
  //   ]
  //   const taskEvents = [
  //     makeGrpcJsonRes('structured', subAgent, { NodeId: 'react_task_created' }),
  //     makeGrpcJsonRes('structured', { react_task_is_sub_agent: false }, { NodeId: 'react_task_created' }),
  //     makeGrpcJsonRes('structured', { react_task_is_sub_agent: 'true' }, { NodeId: 'react_task_created' }),
  //     makeGrpcJsonRes('structured', { react_task_is_sub_agent: 'false' }, { NodeId: 'react_task_created' }),
  //     makeGrpcJsonRes('structured', { react_task_is_sub_agent: 1 }, { NodeId: 'react_task_created' }),
  //     makeGrpcJsonRes('structured', {}, { NodeId: 'react_task_created' }),
  //     makeGrpcJsonRes('structured', null, { NodeId: 'react_task_created' }),
  //     makeGrpcRes({ Type: 'structured', NodeId: 'react_task_created', Content: Buffer.from('invalid json') }),
  //   ]
  //   // 两种完成顺序均需等另一请求结束后统一发布历史。
  //   if (subAgentFirst) subAgents.resolve({ Events: taskEvents })
  //   else history.resolve({ Events: events })
  //   await tick()
  //   expect(ctrl.ensureSession('s').meta.planExecutionHistoryEvents).toEqual([])
  //   expect(ctrl.ensureSession('s').meta.subAgentHistoryEvents).toEqual([])
  //   history.resolve({ Events: events, Total: 2 })
  //   subAgents.resolve({ Events: taskEvents })
  //   await loaded
  //   expect(ctrl.ensureSession('s').meta.planExecutionHistoryEvents).toEqual([plan])
  //   expect(ctrl.ensureSession('s').meta.subAgentHistoryEvents).toEqual([subAgent])
  //   expect(vi.getTimerCount()).toBe(0)
  // })

  // it('stores sub Agent history only when both Type and NodeId match', async () => {
  //   const subAgent = { react_task_id: 'child-1', react_task_is_sub_agent: true }
  //   vi.mocked(grpcQueryAIEvent)
  //     .mockResolvedValueOnce({ Events: [] } as any)
  //     .mockResolvedValueOnce({
  //       Events: [
  //         makeGrpcJsonRes('stream', subAgent, { NodeId: 'react_task_created' }),
  //         makeGrpcJsonRes('structured', subAgent, { NodeId: 'react_task_status_changed' }),
  //         makeGrpcJsonRes('stream', subAgent, { NodeId: 'other' }),
  //         makeGrpcJsonRes('structured', subAgent, { NodeId: 'react_task_created' }),
  //       ],
  //     } as any)
  //   await ctrl['loadSessionHistoryBeforeStart']('s', ctrl.ensureSession('s').meta)
  //   expect(ctrl.ensureSession('s').meta.subAgentHistoryEvents).toEqual([subAgent])
  // })

  // it.each(['invalidated', 'closing'])('discards history when the connection becomes %s', async (state) => {
  //   const history = deferred<any>()
  //   vi.mocked(grpcQueryAIEvent)
  //     .mockResolvedValueOnce({ Events: [makeGrpcJsonRes('start_plan_and_execution', { coordinator_id: 'p' })] } as any)
  //     .mockReturnValueOnce(history.promise)
  //   const { meta } = ctrl.ensureSession('s')
  //   const loaded = ctrl['loadSessionHistoryBeforeStart']('s', meta)
  //   if (state === 'invalidated') meta.lifecycle.current = false
  //   else meta.lifecycle.closing = true
  //   history.resolve({
  //     Events: [makeGrpcJsonRes('structured', { react_task_is_sub_agent: true }, { NodeId: 'react_task_created' })],
  //   })
  //   await loaded
  //   expect(ctrl.ensureSession('s').meta.planExecutionHistoryEvents).toEqual([])
  //   expect(ctrl.ensureSession('s').meta.subAgentHistoryEvents).toEqual([])
  //   expect(ipcRendererMock.invoke.mock.calls.some(([method]) => method === 'start-ai-re-act')).toBe(false)
  //   expect(vi.getTimerCount()).toBe(0)
  // })

  // it.each(['plan', 'sub Agent', 'both'])('tolerates %s query failure and keeps successful history', async (failed) => {
  //   const plan = { coordinator_id: 'plan-1' }
  //   const subAgent = { react_task_id: 'child-1', react_task_is_sub_agent: true }
  //   vi.mocked(grpcQueryAIEvent).mockImplementation(async (request) => {
  //     const isPlan = request.Filter?.EventType?.includes('start_plan_and_execution')
  //     if (failed === 'both' || (isPlan ? failed === 'plan' : failed === 'sub Agent')) throw new Error('query failed')
  //     return {
  //       Events: [
  //         isPlan
  //           ? makeGrpcJsonRes('start_plan_and_execution', plan)
  //           : makeGrpcJsonRes('structured', subAgent, { NodeId: 'react_task_created' }),
  //       ],
  //     } as any
  //   })
  //   const { meta } = ctrl.ensureSession('s')
  //   await ctrl['loadSessionHistoryBeforeStart']('s', meta)
  //   expect(meta.planExecutionHistoryEvents).toEqual(failed === 'sub Agent' ? [plan] : [])
  //   expect(meta.subAgentHistoryEvents).toEqual(failed === 'plan' ? [subAgent] : [])
  //   expect(meta.lifecycle.error).toBeUndefined()
  //   expect(meta.lifecycle.ending).toBeUndefined()
  //   expect(ipcRendererMock.invoke).not.toHaveBeenCalled()
  //   expect(vi.getTimerCount()).toBe(0)
  // })

  // it.each(['success', 'failure', 'pending'])('waits at most 5 seconds with the other query %s', async (other) => {
  //   const late = deferred<any>()
  //   const second = deferred<any>()
  //   const plan = { coordinator_id: 'plan-1' }
  //   vi.mocked(grpcQueryAIEvent).mockReturnValueOnce(second.promise).mockReturnValueOnce(late.promise)
  //   const { meta } = ctrl.ensureSession('s')
  //   const settled = vi.fn()
  //   const loaded = ctrl['loadSessionHistoryBeforeStart']('s', meta).then(settled)
  //   if (other === 'success') second.resolve({ Events: [makeGrpcJsonRes('start_plan_and_execution', plan)] })
  //   if (other === 'failure') second.reject(new Error('query failed'))
  //   await vi.advanceTimersByTimeAsync(4999)
  //   expect(settled).not.toHaveBeenCalled()
  //   await vi.advanceTimersByTimeAsync(1)
  //   await loaded
  //   expect(settled).toHaveBeenCalledOnce()
  //   expect(meta.planExecutionHistoryEvents).toEqual(other === 'success' ? [plan] : [])
  //   expect(meta.subAgentHistoryEvents).toEqual([])
  //   expect(meta.lifecycle.error).toBeUndefined()

  //   // 超时后成功或失败的响应均不能回填历史或写入连接错误。
  //   late.resolve({
  //     Events: [makeGrpcJsonRes('structured', { react_task_is_sub_agent: true }, { NodeId: 'react_task_created' })],
  //   })
  //   if (other === 'pending') second.reject(new Error('late failure'))
  //   await tick()
  //   expect(meta.subAgentHistoryEvents).toEqual([])
  //   expect(meta.lifecycle.error).toBeUndefined()
  //   expect(ipcRendererMock.invoke).not.toHaveBeenCalled()
  //   expect(vi.getTimerCount()).toBe(0)
  // })

  // it.each(['invalidated', 'closing'])('does not query an already %s connection', async (state) => {
  //   const { meta } = ctrl.ensureSession('s')
  //   if (state === 'invalidated') meta.lifecycle.current = false
  //   else meta.lifecycle.closing = true
  //   await ctrl['loadSessionHistoryBeforeStart']('s', meta)
  //   expect(grpcQueryAIEvent).not.toHaveBeenCalled()
  //   expect(vi.getTimerCount()).toBe(0)
  // })

  it.each(['', 'new question'])('starts without the currently disabled history prequery (query=%j)', async (query) => {
    // 预查询方案暂未启用，仍验证正常建联与重连不依赖这些请求。
    await start('s', query)
    expect(grpcQueryAIEvent).not.toHaveBeenCalled()
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('start-ai-re-act', streamTokenFor('s'), expect.anything())
    const oldMeta = ctrl.ensureSession('s').meta
    // oldMeta.planExecutionHistoryEvents.push({
    //   coordinator_id: 'old-plan',
    //   're-act_id': 's',
    //   're-act_task': 'old-question',
    // })
    await ctrl.handleSessionEnd('s')
    await start('s', query)
    expect(ctrl.ensureSession('s').meta).not.toBe(oldMeta)
    // expect(ctrl.ensureSession('s').meta.planExecutionHistoryEvents).toEqual([])
    // expect(ctrl.ensureSession('s').meta.subAgentHistoryEvents).toEqual([])
  })

  it('clears old cache before IPC, resets memory in the same store and recovers from zero', async () => {
    const cleanup = deferred()
    vi.mocked(aiChatPersistStore.deleteSessionPersist).mockReturnValueOnce(cleanup.promise)
    const old = ctrl.ensureSession('s')
    old.rawData.grpcOffset = 999
    old.rawData.contents.set('old', message('old'))
    old.store.getState().dispatchStreamingNode({
      chatType: 'reAct',
      node: { token: 'old', kind: 'item', type: AIChatQSDataTypeEnum.THOUGHT },
    })
    const token = begin('s')
    await tick()
    expect(grpcQueryAIEvent).not.toHaveBeenCalled()
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('start-ai-re-act', expect.anything(), expect.anything())
    // 会话仍占坑（准备期未结束）：不是「重复建立」错误，复用返回本轮 token，也不会重复发起 IPC start
    expect(begin('s')).toBe(token)
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('start-ai-re-act', token, expect.anything())
    cleanup.resolve()
    await ctrl.ensureSession('s').meta.lifecycle.preparation
    expect(ctrl.ensureSession('s').store).toBe(old.store)
    expect(old.store.getState().chatElements).toEqual([])
    expect(old.rawData.contents.size).toBe(0)
    await ctrl.handleGrpcOutputEvent('s', makeGrpcJsonRes('pong', {}))
    expect(requests().find((request) => request.SyncType === 'recovery_history')?.SyncJsonInput).toBe(
      JSON.stringify({ start_id: 0, limit: 60 }),
    )
    expect(aiChatPersistStore.getSessionRender).not.toHaveBeenCalled()
    await ctrl.handleGrpcOutputEvent('s', historyEnd())
    expect(old.store.getState().initLoading).toBe(false)
  })

  it('sends the pending question only after first history and its writes finish, once', async () => {
    const write = deferred()
    vi.mocked(aiChatPersistStore.setSessionContent).mockReturnValueOnce(write.promise as any)
    await start('s', 'new question')
    expect(requests().some((request) => request.IsFreeInput)).toBe(false)
    const finished = ctrl.handleGrpcOutputEvent('s', historyEnd(88))
    await tick()
    expect(requests().some((request) => request.IsFreeInput)).toBe(false)
    expect(ctrl.ensureSession('s').store.getState().initLoading).toBe(true)
    write.resolve()
    await finished
    await ctrl.handleGrpcOutputEvent('s', makeGrpcJsonRes('pong', {}))
    expect(requests().filter((request) => request.IsFreeInput)).toHaveLength(1)
    ctrl.requestRecoveryHistory('s')
    expect(requests().at(-1).SyncJsonInput).toBe(JSON.stringify({ start_id: 88, limit: 60 }))
  })

  it('processes async history handlers before the history-end receipt', async () => {
    await start('s', 'question')
    const read = deferred<any>()
    vi.mocked(aiChatPersistStore.getSessionContent).mockReturnValueOnce(read.promise)
    const event = ctrl.handleGrpcOutputEvent(
      's',
      makeGrpcRes({
        Type: 'stream',
        NodeId: 'answer',
        EventUUID: 'writer',
        Content: new TextEncoder().encode('history'),
        IsSync: true,
      }),
    )
    const done = ctrl.handleGrpcOutputEvent('s', historyEnd())
    await tick()
    expect(requests().some((request) => request.IsFreeInput)).toBe(false)
    read.resolve(undefined)
    await Promise.all([event, done])
    expect(ctrl.ensureSession('s').rawData.contents.has('writer')).toBe(true)
    expect(requests().filter((request) => request.IsFreeInput)).toHaveLength(1)
  })

  it.each(['closing', 'closed'])('rejects history while %s and allows it after reconnect', async (state) => {
    await start('s')
    await ctrl.handleGrpcOutputEvent('s', historyEnd(88))
    ctrl.forceCloseSession({ sessionIds: ['s'] })
    if (state === 'closed') await ctrl.handleSessionEnd('s')
    const requestCount = requests().length

    expect(ctrl.requestRecoveryHistory('s')).toBe(false)
    expect(requests()).toHaveLength(requestCount)
    expect(ctrl.ensureSession('s').store.getState().grpcLoadMoreLoading).toBe(false)

    await ctrl.handleSessionEnd('s')
    await start('s')
    await ctrl.handleGrpcOutputEvent('s', historyEnd(88))
    expect(ctrl.requestRecoveryHistory('s')).toBe(true)
    expect(ctrl.ensureSession('s').store.getState().grpcLoadMoreLoading).toBe(true)
    expect(requests().at(-1).SyncJsonInput).toBe(JSON.stringify({ start_id: 88, limit: 60 }))
    const acceptedCount = requests().length
    expect(ctrl.requestRecoveryHistory('s')).toBe(false)
    expect(requests()).toHaveLength(acceptedCount)
  })

  it('does not start history loading before the connection has started', async () => {
    const cleanup = deferred()
    vi.mocked(aiChatPersistStore.deleteSessionPersist).mockReturnValueOnce(cleanup.promise)
    begin('s')
    try {
      expect(ctrl.requestRecoveryHistory('s')).toBe(false)
      expect(requests()).toHaveLength(0)
      expect(ctrl.ensureSession('s').store.getState().grpcLoadMoreLoading).toBe(false)
    } finally {
      cleanup.resolve()
    }
    await ctrl.ensureSession('s').meta.lifecycle.preparation
  })

  it('closing during preparation prevents a late IPC start and waits for cleanup', async () => {
    const cleanup = deferred()
    vi.mocked(aiChatPersistStore.deleteSessionPersist).mockReturnValueOnce(cleanup.promise)
    begin('s')
    await tick()
    const onEnd = vi.fn()
    ctrl.forceCloseSession({ sessionIds: ['s'], onEnd })
    await tick()
    expect(onEnd).not.toHaveBeenCalled()
    cleanup.resolve()
    await ctrl.ensureSession('s').meta.lifecycle.ending
    expect(ctrl.isSessionReady('s')).toBe(false)
    expect(ipcRendererMock.invoke.mock.calls.some(([method]) => method === 'start-ai-re-act')).toBe(false)
    expect(onEnd).toHaveBeenCalledOnce()
  })

  it('ordinary close preserves cache and waits for writes before onEnd; reconnect clears again', async () => {
    await start('s')
    await ctrl.handleGrpcOutputEvent('s', historyEnd())
    const { meta } = ctrl.ensureSession('s')
    const write = deferred()
    vi.mocked(aiChatPersistStore.setSessionContent).mockReturnValueOnce(write.promise as any)
    const saving = persistIndependentItem('s', message('saved'), meta.lifecycle)
    await tick()
    const onEnd = vi.fn()
    ctrl.forceCloseSession({ sessionIds: ['s'], onEnd })
    const end = ctrl.handleSessionEnd('s')
    await tick()
    expect(onEnd).not.toHaveBeenCalled()
    expect(ctrl.isSessionReady('s')).toBe(true)
    write.resolve()
    await Promise.all([saving, end])
    expect(onEnd).toHaveBeenCalledWith(undefined)
    expect(aiChatPersistStore.deleteSessionPersist).toHaveBeenCalledTimes(1)
    await start('s')
    expect(aiChatPersistStore.deleteSessionPersist).toHaveBeenCalledTimes(2)
    expect(meta.lifecycle.current).toBe(false)
  })

  it('replays a pending form after reconnect even when drafts are gone', async () => {
    await start('s')
    await ctrl.handleGrpcOutputEvent('s', historyEnd())
    const firstToken = streamTokenFor('s')
    const form = {
      title: '参数设置',
      schema: {
        type: 'object',
        properties: { name: { type: 'string', title: '姓名', minLength: 1 } },
        required: ['name'],
      },
    }
    const item = {
      id: 'ui-question:form',
      type: AIChatQSDataTypeEnum.UI_QUESTION,
      chatType: 'reAct',
      data: { sessionId: 's', request: { id: 'form', state: 'pending', form } },
    } as any
    ctrl.ensureSession('s').rawData.contents.set(item.id, item)
    ctrl.persistUIState('s', item, { answers: {}, page: 0, touched: true, values: { name: '草稿' } })
    expect(ctrl.ensureSession('s').store.getState().questionPanelTokens).toContain(item.id)
    ctrl.forceCloseSession({ sessionIds: ['s'] })
    await ctrl.handleSessionEnd('s')
    expect(ctrl.isSessionReady('s')).toBe(false)
    clearAllUIDrafts()
    await start('s')
    expect(streamTokenFor('s')).not.toBe(firstToken)
    expect(aiChatPersistStore.deleteSessionPersist).toHaveBeenCalledTimes(2)
    expect(ctrl.ensureSession('s').rawData.contents.get(item.id)).toBeUndefined()
    await ctrl.handleGrpcOutputEvent(
      's',
      makeGrpcJsonRes('ui_question', { id: 'form', state: 'pending', form }, { ID: 1, IsSync: true }),
    )
    const restored = ctrl.ensureSession('s').rawData.contents.get(item.id)
    expect(restored?.type).toBe(AIChatQSDataTypeEnum.UI_QUESTION)
    if (restored?.type !== AIChatQSDataTypeEnum.UI_QUESTION) return
    expect(restored.data.request).toMatchObject({ state: 'pending', form: { title: '参数设置' } })
    expect(restored.uiState).toBeUndefined()
    expect(ctrl.ensureSession('s').store.getState().questionPanelTokens).toContain(item.id)
  })

  it('deletion invalidates a pending IDB read and waits before removing the cache', async () => {
    await start('s')
    await ctrl.handleGrpcOutputEvent('s', historyEnd())
    const read = deferred<any>()
    vi.mocked(aiChatPersistStore.getSessionContent).mockReturnValueOnce(read.promise)
    const old = ctrl.ensureSession('s')
    const event = ctrl.handleGrpcOutputEvent('s', makeGrpcRes({ Type: 'stream', NodeId: 'answer', EventUUID: 'late' }))
    await tick()
    const deleting = ctrl.deleteSessions({ sessionIds: ['s'] })
    const end = ctrl.handleSessionEnd('s')
    await tick()
    expect(aiChatPersistStore.deleteSessionPersist).toHaveBeenCalledTimes(1)
    read.resolve(message('late'))
    await Promise.all([event, deleting, end])
    expect(old.rawData.contents.has('late')).toBe(false)
    expect(aiChatPersistStore.deleteSessionPersist).toHaveBeenCalledTimes(2)
  })

  it('cleanup failure releases the channel and retry can start', async () => {
    vi.mocked(aiChatPersistStore.deleteSessionPersist).mockRejectedValueOnce(new Error('clear failed'))
    begin('s')
    const { lifecycle } = ctrl.ensureSession('s').meta
    await lifecycle.preparation
    await lifecycle.ending?.catch(() => {})
    expect(ctrl.isSessionReady('s')).toBe(false)
    expect(ipcRendererMock.invoke.mock.calls.some(([method]) => method === 'start-ai-re-act')).toBe(false)
    await start('s')
    expect(ctrl.isSessionReady('s')).toBe(true)
  })

  it('history error does not send the question and closes loading', async () => {
    await start('s', 'keep this question')
    await emitIPC('s', makeGrpcJsonRes('structured', { error: 'recovery failed' }, { NodeId: 'recovery_history' }))
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('cancel-ai-re-act', streamTokenFor('s'))
    await ctrl.handleSessionEnd('s').catch(() => {})
    expect(requests().some((request) => request.IsFreeInput)).toBe(false)
    expect(ctrl.ensureSession('s').store.getState().initLoading).toBe(false)
    expect(
      [...ctrl.ensureSession('s').rawData.contents.values()].some(
        (item) => item.type === AIChatQSDataTypeEnum.QUESTION,
      ),
    ).toBe(true)
  })

  it('skips broken history events and loads the next batch without replaying them', async () => {
    await start('s')
    await emitIPC('s', historyEnd(88))
    ctrl.requestRecoveryHistory('s')
    const { store, rawData, meta } = ctrl.ensureSession('s')
    vi.mocked(yakitNotify).mockClear()
    const broken = makeGrpcRes({ Type: 'thought', IsSync: true, Content: Buffer.from('{') })
    await emitIPC('s', broken)
    expect(store.getState()).toMatchObject({ grpcLoadMoreLoading: true })
    expect(ctrl.requestRecoveryHistory('s')).toBe(false)
    await emitIPC('s', broken)
    const write = deferred()
    vi.mocked(aiChatPersistStore.setSessionContent).mockReturnValueOnce(write.promise as any)
    await emitIPC(
      's',
      makeGrpcJsonRes('thought', { thought: 'remaining history' }, { EventUUID: 'history-tail', IsSync: true }),
    )
    await emitIPC(
      's',
      makeGrpcJsonRes('thought', { thought: 'live answer' }, { EventUUID: 'live-tail', IsSync: false }),
    )
    const finished = emitIPC('s', historyEnd(22))
    try {
      await tick()
      expect(store.getState().grpcLoadMoreLoading).toBe(true)
    } finally {
      write.resolve()
    }
    await finished

    const received = [...rawData.contents.values()].map((item) => item.data)
    expect(received.filter((content) => content === 'remaining history')).toHaveLength(1)
    expect(received.filter((content) => content === 'live answer')).toHaveLength(1)
    expect(rawData.grpcOffset).toBe(22)
    expect(store.getState().grpcLoadMoreLoading).toBe(false)
    expect(meta.lifecycle.error).toBeUndefined()
    expect(ctrl.isSessionReady('s')).toBe(true)
    expect(yakitNotify).not.toHaveBeenCalled()
    expect(ctrl.requestRecoveryHistory('s')).toBe(true)
    expect(requests().at(-1).SyncJsonInput).toBe(JSON.stringify({ start_id: 22, limit: 60 }))
    await emitIPC('s', historyEnd(10))
    expect(rawData.grpcOffset).toBe(10)
    await expect(ctrl.handleSessionEnd('s')).resolves.toBeUndefined()
  })

  it.each(['missing cursor', 'invalid JSON', 'backend error'])(
    'keeps the cursor and connection on a %s receipt',
    async (kind) => {
      await start('s')
      await emitIPC('s', historyEnd(88))
      ctrl.requestRecoveryHistory('s')
      const { store, rawData, meta } = ctrl.ensureSession('s')
      const receipt =
        kind === 'invalid JSON'
          ? makeGrpcRes({ Type: 'structured', NodeId: 'recovery_history', Content: Buffer.from('{') })
          : makeGrpcJsonRes('structured', kind === 'backend error' ? { error: 'query failed' } : {}, {
              NodeId: 'recovery_history',
            })
      await emitIPC('s', receipt)
      expect(store.getState().grpcLoadMoreLoading).toBe(false)
      expect(rawData.grpcOffset).toBe(88)
      expect(ctrl.isSessionReady('s')).toBe(true)
      expect(meta.lifecycle.closing).toBe(false)
      expect(store.getState().execute).toBe(true)
      expect(meta.lifecycle.error).toBeUndefined()
      expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('cancel-ai-re-act', streamTokenFor('s'))

      expect(ctrl.requestRecoveryHistory('s')).toBe(true)
      expect(requests().at(-1).SyncJsonInput).toBe(JSON.stringify({ start_id: 88, limit: 60 }))
      await emitIPC('s', historyEnd(22))
      expect(rawData.grpcOffset).toBe(22)
    },
  )

  it('still closes the session on a transport error during history loading', async () => {
    await start('s')
    await emitIPC('s', historyEnd(88))
    ctrl.requestRecoveryHistory('s')
    const token = streamTokenFor('s')
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-error`)![1]
    listener({}, new Error('connection lost'))
    expect(ctrl.ensureSession('s').meta.lifecycle.closing).toBe(true)
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('cancel-ai-re-act', token)
  })

  it.each(['content', 'render'])('retains %s write errors but continues loading later history', async (kind) => {
    await start('s')
    await ctrl.handleGrpcOutputEvent('s', historyEnd(88))
    ctrl.requestRecoveryHistory('s')
    const { rawData, meta, store } = ctrl.ensureSession('s')
    const failure = new Error('IDB commit failed')
    if (kind === 'content') {
      vi.mocked(aiChatPersistStore.setSessionContent).mockRejectedValueOnce(failure)
      await persistIndependentItem('s', message('failed-write'), meta.lifecycle)
    } else {
      vi.mocked(aiChatPersistStore.setSessionRender).mockRejectedValueOnce(failure)
    }
    await ctrl.handleGrpcOutputEvent('s', historyEnd(22))
    expect(rawData.grpcOffset).toBe(22)
    expect(meta.lifecycle.error).toBe(failure)
    expect(ctrl.isSessionReady('s')).toBe(true)
    expect(store.getState()).toMatchObject({ grpcLoadMoreLoading: false })
    expect(ctrl.requestRecoveryHistory('s')).toBe(true)
    expect(requests().at(-1).SyncJsonInput).toBe(JSON.stringify({ start_id: 22, limit: 60 }))
    await ctrl.handleGrpcOutputEvent('s', historyEnd(10))
    expect(store.getState().grpcLoadMoreLoading).toBe(false)
    expect(rawData.grpcOffset).toBe(10)
    await expect(ctrl.handleSessionEnd('s')).rejects.toThrow('IDB commit failed')
  })

  it('failed delete resets deletion status instead of reporting deleted', async () => {
    vi.mocked(aiChatPersistStore.deleteSessionPersist).mockRejectedValueOnce(new Error('delete failed'))
    await expect(ctrl.deleteSessions({ sessionIds: ['orphan'] })).rejects.toThrow('delete failed')
    expect(sessionStatusStore.getState().deleteStatuses.get('orphan')).toBe(SessionDeleteStatus.Idle)
  })

  it('old writes cannot reenter after reconnect, including an old token not previously queued', async () => {
    await start('s')
    await ctrl.handleGrpcOutputEvent('s', historyEnd())
    const old = ctrl.ensureSession('s').meta.lifecycle
    await ctrl.handleSessionEnd('s')
    await start('s')
    vi.mocked(aiChatPersistStore.setSessionContent).mockClear()
    await persistIndependentItem('s', message('late'), old)
    await drainSessionContentWrites('s')
    expect(aiChatPersistStore.setSessionContent).not.toHaveBeenCalled()
  })

  it('blocks new connections during source cleanup and releases the block after commit', async () => {
    const cleanup = deferred()
    vi.mocked(aiChatPersistStore.deletePersistBySource).mockReturnValueOnce(cleanup.promise)
    const deleting = ctrl.deleteSessions({ source: ['ai'] })
    await tick()
    expect(begin('new')).toBe(false)
    expect(ctrl.isSessionReady('new')).toBe(false)
    cleanup.resolve()
    await deleting
    await start('new')
    expect(ctrl.isSessionReady('new')).toBe(true)
  })

  it('preserves page-unload cache only after the final render transaction finishes', async () => {
    await start('s')
    await ctrl.handleGrpcOutputEvent('s', historyEnd())
    const finalWrite = deferred()
    vi.mocked(aiChatPersistStore.setSessionRender).mockReturnValueOnce(finalWrite.promise)
    const old = ctrl.ensureSession('s')
    const unloaded = vi.fn()
    const unloading = ctrl.onPageUnload(YakitRoute.AI_Agent, 'page').then(unloaded)
    const ending = ctrl.handleSessionEnd('s')
    await tick()
    expect(unloaded).not.toHaveBeenCalled()
    expect(ctrl.isSessionReady('s')).toBe(true)
    expect(ctrl.ensureSession('s').store).toBe(old.store)
    finalWrite.resolve()
    await ending
    await unloading
    expect(unloaded).toHaveBeenCalledTimes(1)
    expect(ctrl.isSessionReady('s')).toBe(false)
    expect(ctrl.ensureSession('s').store).not.toBe(old.store)
    expect(aiChatPersistStore.deleteSessionPersist).toHaveBeenCalledTimes(1)
  })

  it('reports a final-save failure after releasing the connection instead of claiming success', async () => {
    await start('s')
    await ctrl.handleGrpcOutputEvent('s', historyEnd())
    vi.mocked(aiChatPersistStore.setSessionRender).mockRejectedValueOnce(new Error('commit failed'))
    const onEnd = vi.fn()
    ctrl.forceCloseSession({ sessionIds: ['s'], onEnd })
    await expect(ctrl.handleSessionEnd('s')).rejects.toThrow('commit failed')
    expect(ctrl.isSessionReady('s')).toBe(false)
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ message: 'commit failed' }))
    await start('s')
    expect(ctrl.isSessionReady('s')).toBe(true)
  })
})
