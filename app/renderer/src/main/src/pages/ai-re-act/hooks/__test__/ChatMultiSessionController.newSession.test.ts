import './setupElectron'
import i18n from '@/i18n/i18n'

const tAgent = i18n.getFixedT(null, 'aiAgent')
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatMultiSessionController, type PendingAIChat } from '../ChatMultiSessionController'
import { YakitRoute } from '@/enums/yakitRoute'
import { ipcRendererMock, resetIpcMocks } from './setupElectron'
import { makeGrpcJsonRes } from './fixtures'
import aiChatPersistStore from '../persist/aiChatPersistStore'
import { grpcGetAIModelContext, grpcQueryAIEvent, grpcSetAIModelContext } from '@/pages/ai-agent/grpc'
import { yakitNotify } from '@/utils/notification'
import { AIChatQSDataTypeEnum } from '../aiRender'
import { AISourceEnum } from '../grpcApi'
import type { AIAgentGrpcApi } from '../grpcApi'
import type { AIChatIPCStartParams } from '../type'
import { AttachedResourceKeyEnum, AttachedResourceTypeEnum } from '@/pages/ai-agent/defaultConstant'
import { AIAgentSettingDefault } from '@/pages/ai-agent/defaultConstant'
import cloneDeep from 'lodash/cloneDeep'
import { DefaultDraftMaterials } from '../defaultConstant'

import { notifyAISystemFromChat } from '../aiSystemNotification'

vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('../aiSystemNotification', () => ({
  notifyAISystemFromChat: vi.fn(),
  notifyAISystem: vi.fn(),
  notifyAIRunStatus: vi.fn(),
}))
vi.mock('@/pages/ai-agent/grpc', () => ({
  grpcGetAIModelContext: vi.fn(),
  grpcSetAIModelContext: vi.fn(),
  grpcQueryAIEvent: vi.fn().mockResolvedValue({ Events: [] }),
}))
vi.mock('../AIAgentLogEmitter', () => ({ aiAgentLogEmitter: { dispatch: vi.fn() } }))
vi.mock('../persist/aiChatPersistStore', () => ({
  default: {
    deleteSessionPersist: vi.fn().mockResolvedValue(undefined),
    deletePersistBySource: vi.fn().mockResolvedValue(undefined),
    setSessionRender: vi.fn().mockResolvedValue(undefined),
    setSessionContent: vi.fn().mockResolvedValue(undefined),
    setSessionReference: vi.fn().mockResolvedValue(undefined),
  },
}))

const workspaceMocks = vi.hoisted(() => ({
  getCurrentWorkspace: vi.fn((): { id: string } | undefined => undefined),
}))

vi.mock('@/pages/ai-agent/aiWorkspace/currentWorkspace', () => ({
  getCurrentWorkspace: () => workspaceMocks.getCurrentWorkspace(),
}))

const tick = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve()
}

describe('frontend allocated session identity', () => {
  let controller: ChatMultiSessionController
  let pendings: Map<string, PendingAIChat>
  const success = vi.fn()
  const start = async (question = 'first question', pageId = 'page', sessionId = 'client-session') => {
    const token = controller.handleStartSession(
      {
        kind: 'new',
        sessionId,
        route: YakitRoute.AI_Agent,
        pageId,
        params: { IsStart: true, Params: { Source: 'ai', UserQuery: question, TimelineSessionID: 'stale-setting' } },
      },
      {
        onLinkSuccess: success,
        onPendingChange: (pending) => pendings.set(pending.streamToken, pending),
      },
    ) as string
    await tick()
    return token
  }
  const emit = async (token: string, type: string, id?: string) => {
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-data`)![1]
    listener({}, makeGrpcJsonRes(type, {}, { SessionId: id }))
    await tick()
  }
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    resetIpcMocks()
    workspaceMocks.getCurrentWorkspace.mockReturnValue(undefined)
    controller = new ChatMultiSessionController()
    pendings = new Map()
  })
  afterEach(async () => {
    for (const token of pendings.keys()) controller.cancelPendingConnection(token)
    await vi.advanceTimersByTimeAsync(5000)
    vi.useRealTimers()
  })

  it('shows worktree stages before pong, keeps the card after binding and sends the first prompt once', async () => {
    const token = controller.handleStartSession(
      {
        kind: 'new',
        sessionId: 'coding-progress',
        route: YakitRoute.AI_Agent,
        pageId: 'page',
        params: { IsStart: true, Params: { AgentMode: 'coding', CodingCreateWorktree: true, UserQuery: 'build it' } },
      },
      { onPendingChange: (pending) => pendings.set(pending.streamToken, pending), onLinkSuccess: success },
    ) as string
    await tick()
    const pending = pendings.get(token)!
    const card = () => pending.data.rawData.contents.get('coding-worktree:coding-progress')!
    expect(card().data).toMatchObject({ stage: 'queued' })
    expect([...pending.data.rawData.contents.values()].map((item) => item.type)).toEqual([
      'question',
      'coding_worktree',
    ])
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-data`)![1]
    listener(
      {},
      makeGrpcJsonRes(
        'coding_worktree_progress',
        { stage: 'checkout', path: '/worktree', base_ref: 'main' },
        { SessionId: 'coding-progress' },
      ),
    )
    await tick()
    expect(card().data).toMatchObject({ stage: 'checkout', path: '/worktree' })
    expect(success).not.toHaveBeenCalled()
    // Real Git operations may exceed the ordinary 30s handshake deadline.
    await vi.advanceTimersByTimeAsync(31000)
    expect(pendings.get(token)?.status).toBe('connecting')
    listener(
      {},
      makeGrpcJsonRes(
        'coding_worktree_progress',
        { stage: 'ready', path: '/worktree' },
        { SessionId: 'coding-progress' },
      ),
    )
    await emit(token, 'pong', 'coding-progress')
    expect(success).toHaveBeenCalledOnce()
    expect(controller.ensureSession('coding-progress').rawData.contents.get(card().id)?.data).toMatchObject({
      stage: 'ready',
    })
    const inputs = ipcRendererMock.invoke.mock.calls.filter(
      ([name, , input]) => name === 'send-ai-re-act' && input?.IsFreeInput,
    )
    expect(inputs).toHaveLength(1)
    await emit(token, 'pong', 'coding-progress')
    expect(
      ipcRendererMock.invoke.mock.calls.filter(([name, , input]) => name === 'send-ai-re-act' && input?.IsFreeInput),
    ).toHaveLength(1)
  })

  it('retains the worktree failure and first prompt without binding the session', async () => {
    const token = controller.handleStartSession(
      {
        kind: 'new',
        sessionId: 'coding-failed',
        route: YakitRoute.AI_Agent,
        pageId: 'page',
        params: { IsStart: true, Params: { AgentMode: 'coding', CodingCreateWorktree: true, UserQuery: 'build it' } },
      },
      { onPendingChange: (pending) => pendings.set(pending.streamToken, pending), onLinkSuccess: success },
    ) as string
    await tick()
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-data`)![1]
    listener({}, makeGrpcJsonRes('coding_worktree_progress', { stage: 'checkout' }))
    listener({}, makeGrpcJsonRes('coding_worktree_progress', { stage: 'failed', error: 'disk full' }))
    ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-error`)![1]({}, 'disk full')
    await tick()
    const pending = pendings.get(token)!
    expect(pending.status).toBe('failed')
    expect(pending.data.rawData.contents.get('coding-worktree:coding-failed')?.data).toMatchObject({
      stage: 'failed',
      failed_stage: 'checkout',
      error: 'disk full',
    })
    expect([...pending.data.rawData.contents.values()].find((item) => item.type === 'question')?.data).toBe('build it')
    expect(success).not.toHaveBeenCalled()
  })

  it('欢迎页配置保存在 request，首问保存在 meta，写入和领取不通知渲染订阅', () => {
    const first = controller.ensureSession('first-welcome')
    const second = controller.ensureSession('second-welcome')
    const onRender = vi.fn()
    const onState = vi.fn()
    first.store.renderStore.subscribe(onRender)
    first.store.subscribe(onState)
    expect(first.request).toEqual(AIAgentSettingDefault)
    expect(first.meta.pendingWelcomeInput).toBeUndefined()

    const setting = { ...cloneDeep(AIAgentSettingDefault), EnablePlan: true }
    controller.updateSessionConfig('first-welcome', setting)
    first.meta.pendingWelcomeInput = { qs: 'first question' }
    Object.assign(second.request, cloneDeep(AIAgentSettingDefault))
    second.meta.pendingWelcomeInput = { qs: 'second question' }

    expect(controller.ensureSession('first-welcome').meta).toBe(first.meta)
    expect(first.meta.pendingWelcomeInput).toEqual({ qs: 'first question' })
    first.meta.pendingWelcomeInput = undefined

    expect(first.request).toEqual(setting)
    expect(first.request.Strategy).not.toBe(setting.Strategy)
    expect(second.meta.pendingWelcomeInput).toEqual({ qs: 'second question' })
    expect(second.request.EnablePlan).toBe(AIAgentSettingDefault.EnablePlan)
    expect(first.store.getState()).not.toHaveProperty('welcomeSetting')
    expect(first.store.renderStore.getState()).not.toHaveProperty('pendingWelcomeInput')
    expect(onState).not.toHaveBeenCalled()
    expect(onRender).not.toHaveBeenCalled()
  })

  it('渲染期登记会话不立刻通知 sessionStores，提交后再通知', () => {
    const listener = vi.fn()
    const unsubscribe = controller.sessionStores.subscribe(listener)
    const created = controller.ensureSession('render-session', true)
    expect(controller.sessionStores.getState().get('render-session')).toBe(created.store)
    expect(listener).not.toHaveBeenCalled()
    controller.flushDeferredSessionStores()
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('清理未发送草稿的内存，保留仍打开的标签及其草稿', () => {
    const discarded = controller.ensureSession('discarded')
    const open = controller.ensureSession('open')
    discarded.meta.pendingWelcomeInput = { qs: '未发送的首问' }
    controller.registerDraftSession('discarded', 'closed-tab')
    controller.registerDraftSession('open', 'open-tab')

    controller.discardClosedPageDrafts(new Set(['open-tab']))

    expect(controller.sessionStores.getState().has('discarded')).toBe(false)
    expect(discarded.meta.lifecycle.current).toBe(false)
    expect(controller.ensureSession('open')).toEqual(open)
    const replacement = controller.ensureSession('discarded')
    expect(replacement.request).not.toBe(discarded.request)
    expect(replacement.rawData).not.toBe(discarded.rawData)
    expect(replacement.meta.pendingWelcomeInput).toBeUndefined()
    expect(aiChatPersistStore.deleteSessionPersist).not.toHaveBeenCalled()
    expect(ipcRendererMock.invoke).not.toHaveBeenCalled()
  })

  it('首问草稿交给新标签后原页重置不清理，目标页建联前关闭才清理', () => {
    const draft = controller.ensureSession('handoff')
    draft.meta.pendingWelcomeInput = { qs: '首问' }
    controller.registerDraftSession('handoff', 'welcome-tab')
    controller.registerDraftSession('handoff', 'target-tab')

    controller.discardUnsentDraft('handoff', 'welcome-tab')
    controller.discardClosedPageDrafts(new Set(['target-tab']))
    expect(controller.ensureSession('handoff').meta).toBe(draft.meta)
    expect(draft.meta.pendingWelcomeInput).toEqual({ qs: '首问' })

    controller.discardClosedPageDrafts(new Set(['welcome-tab']))
    expect(controller.sessionStores.getState().has('handoff')).toBe(false)
  })

  it('草稿清理跳过建联中的数据，建联成功后由正式会话接管', async () => {
    const draft = controller.ensureSession('client-session')
    controller.registerDraftSession('client-session', 'page')
    const token = await start()

    controller.discardUnsentDraft('client-session', 'page')
    expect(controller.sessionStores.getState().get('client-session')).toBe(draft.store)
    await emit(token, 'pong', 'client-session')
    controller.discardClosedPageDrafts(new Set())

    expect(success).toHaveBeenCalledWith('client-session')
    expect(controller.sessionStores.getState().get('client-session')).toBe(draft.store)
    expect(controller.getSessionPageId('client-session', YakitRoute.AI_Agent)).toBe('page')
  })

  it('审核策略只发送给指定会话，握手前的请求不会在建联后补发', async () => {
    const established = await start()
    await emit(established, 'pong', 'client-session')
    const reconnecting = controller.handleStartSession({
      kind: 'resume',
      sessionId: 'resume-session',
      route: YakitRoute.AI_Agent,
      pageId: 'resume-page',
      params: { IsStart: true, Params: { Source: 'ai' } },
    }) as string
    await tick()
    controller.setActiveShowSession('resume-session')
    ipcRendererMock.invoke.mockClear()
    controller.handleSendMessage({
      token: 'client-session',
      type: '',
      params: { IsConfigHotpatch: true, HotpatchType: 'AgreePolicy', Params: { ReviewPolicy: 'manual' } },
    })
    expect(ipcRendererMock.invoke).toHaveBeenCalledExactlyOnceWith('send-ai-re-act', established, {
      IsConfigHotpatch: true,
      HotpatchType: 'AgreePolicy',
      Params: { ReviewPolicy: 'manual' },
    })
    expect(
      controller.handleSendMessage({
        token: 'resume-session',
        type: '',
        params: { IsConfigHotpatch: true, HotpatchType: 'AgreePolicy', Params: { ReviewPolicy: 'manual' } },
      }),
    ).toBe(false)
    ipcRendererMock.invoke.mockClear()
    await emit(reconnecting, 'pong', 'resume-session')
    controller
      .ensureSession('resume-session')
      .store.getState()
      .updateState({ initLoading: false, grpcLoadMoreLoading: false })
    expect(ipcRendererMock.invoke.mock.calls.filter(([, , params]) => params?.HotpatchType === 'AgreePolicy')).toEqual(
      [],
    )
    ipcRendererMock.invoke.mockClear()
    controller.handleSendMessage({
      token: 'client-session',
      type: '',
      params: { IsConfigHotpatch: true, HotpatchType: 'AgreePolicy', Params: { ReviewPolicy: 'yolo' } },
    })
    expect(ipcRendererMock.invoke).toHaveBeenCalledExactlyOnceWith('send-ai-re-act', established, {
      IsConfigHotpatch: true,
      HotpatchType: 'AgreePolicy',
      Params: { ReviewPolicy: 'yolo' },
    })
    await controller.handleSessionEnd('client-session')
    await controller.handleSessionEnd('resume-session')
  })

  it.each([false, true])('离开页面后加载结束只发送最新审核策略，结束会话则丢弃，ended=%s', async (ended) => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    const { store } = controller.ensureSession('client-session')
    store.getState().updateState({ execute: true, grpcLoadMoreLoading: true })
    ipcRendererMock.invoke.mockClear()
    for (const policy of ['manual', 'yolo', 'manual'] as const) {
      controller.handleSendMessage({
        token: 'client-session',
        type: '',
        params: { IsConfigHotpatch: true, HotpatchType: 'AgreePolicy', Params: { ReviewPolicy: policy } },
      })
    }
    controller.setActiveShowSession('other-session')
    expect(ipcRendererMock.invoke).not.toHaveBeenCalled()
    if (ended) store.getState().updateState({ execute: false })
    store.getState().updateState({ grpcLoadMoreLoading: false })
    if (ended) {
      expect(ipcRendererMock.invoke).not.toHaveBeenCalled()
    } else {
      expect(ipcRendererMock.invoke).toHaveBeenCalledExactlyOnceWith('send-ai-re-act', token, {
        IsConfigHotpatch: true,
        HotpatchType: 'AgreePolicy',
        Params: { ReviewPolicy: 'manual' },
      })
      store.getState().updateState({ grpcLoadMoreLoading: true })
      store.getState().updateState({ grpcLoadMoreLoading: false })
      expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(1)
    }
    await controller.handleSessionEnd('client-session')
  })

  it.each([false, true])('审核阈值支持归零，加载期间与模式独立保留最新值，loading=%s', async (loading) => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    const { store } = controller.ensureSession('client-session')
    store.getState().updateState({ grpcLoadMoreLoading: loading })
    ipcRendererMock.invoke.mockClear()
    controller.handleSendMessage({
      token: 'client-session',
      type: '',
      params: { IsConfigHotpatch: true, HotpatchType: 'AgreePolicy', Params: { ReviewPolicy: 'manual' } },
    })
    for (const score of [60, 0]) {
      controller.handleSendMessage({
        token: 'client-session',
        type: '',
        params: {
          IsConfigHotpatch: true,
          HotpatchType: 'RiskControlScore',
          Params: { AIReviewRiskControlScore: score },
        },
      })
    }
    if (loading) expect(ipcRendererMock.invoke).not.toHaveBeenCalled()
    store.getState().updateState({ grpcLoadMoreLoading: false })
    const patches = ipcRendererMock.invoke.mock.calls.map(([, , params]) => params)
    expect(patches).toEqual([
      { IsConfigHotpatch: true, HotpatchType: 'AgreePolicy', Params: { ReviewPolicy: 'manual' } },
      ...(!loading
        ? [{ IsConfigHotpatch: true, HotpatchType: 'RiskControlScore', Params: { AIReviewRiskControlScore: 60 } }]
        : []),
      { IsConfigHotpatch: true, HotpatchType: 'RiskControlScore', Params: { AIReviewRiskControlScore: 0 } },
    ])
    await controller.handleSessionEnd('client-session')
  })

  it('omits the legacy context limit on start and converts token limit copies', async () => {
    const config = { RuntimeContextSizeLimit: 300, AICallTokenLimit: 40 }
    const input: AIChatIPCStartParams = {
      kind: 'new',
      sessionId: 'unit-session',
      route: YakitRoute.AI_Agent,
      pageId: 'page',
      params: { Params: { ...config, Source: AISourceEnum.webFuzzer, UserQuery: '' } },
    }
    const token = controller.handleStartSession(input, {
      onPendingChange: (pending) => pendings.set(pending.streamToken, pending),
    }) as string
    await tick()
    const data = pendings.get(token)!.data
    expect(data.request).toMatchObject({ AICallTokenLimit: 40 })
    expect(data.request).not.toHaveProperty('RuntimeContextSizeLimit')
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
      'start-ai-re-act',
      token,
      expect.objectContaining({
        Params: expect.objectContaining({ AICallTokenLimit: 40960 }),
      }),
    )
    const startRequest = ipcRendererMock.invoke.mock.calls.find(([method]) => method === 'start-ai-re-act')![2]
    expect(startRequest.Params).not.toHaveProperty('RuntimeContextSizeLimit')
    expect(input.params.Params).toMatchObject(config)
    await emit(token, 'pong', 'unit-session')
    const patch = {
      IsConfigHotpatch: true,
      HotpatchType: 'RuntimeContextSizeLimit' as const,
      Params: { RuntimeContextSizeLimit: 600 },
    }
    expect(controller.handleSendMessage({ token: 'unit-session', type: 'casual', params: patch })).toBe(true)
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
      'send-ai-re-act',
      token,
      expect.objectContaining({ Params: { RuntimeContextSizeLimit: 600 } }),
    )
    expect(patch.Params.RuntimeContextSizeLimit).toBe(600)
    expect(data.request).toMatchObject({ AICallTokenLimit: 40 })
    expect(data.request).not.toHaveProperty('RuntimeContextSizeLimit')
    await controller.handleSessionEnd('unit-session')
  })

  it('starts the stream without requesting model context', async () => {
    const token = await start()
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
      'start-ai-re-act',
      token,
      expect.objectContaining({
        Params: expect.not.objectContaining({ RuntimeContextSizeLimit: expect.anything() }),
      }),
    )
    expect(grpcGetAIModelContext).not.toHaveBeenCalled()
  })

  it('drops draft context and its pending save before the first connection', async () => {
    const { rawData } = controller.ensureSession('client-session')
    const timeout = vi.fn()
    const saved = {
      provider: 'openai',
      model: 'primary',
      context_key: 'draft-key',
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

    const token = await start()
    await emit(token, 'pong', 'client-session')

    expect(rawData.modelContext).toEqual({ status: 'idle', generation: 5 })
    await vi.advanceTimersByTimeAsync(10000)
    expect(timeout).not.toHaveBeenCalled()
    await controller.handleSessionEnd('client-session')
  })

  it('preserves model context feedback across pong', async () => {
    const token = await start()
    try {
      const pending = pendings.get(token)!
      Object.assign(pending.data.rawData.modelContext, {
        error: 'AIContextUsage.missingContextKey',
        failedPatch: { threshold_tokens: 600000 },
      })
      await emit(token, 'pong', 'client-session')
      const session = controller.ensureSession('client-session')
      expect(session.rawData.modelContext).toMatchObject({
        status: 'idle',
        error: 'AIContextUsage.missingContextKey',
        failedPatch: { threshold_tokens: 600000 },
      })
      expect(grpcSetAIModelContext).not.toHaveBeenCalled()
      expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith(
        'send-ai-re-act',
        token,
        expect.objectContaining({ IsConfigHotpatch: true }),
      )
    } finally {
      await controller.handleSessionEnd('client-session')
    }
  })

  it.each([
    { patch: { threshold_tokens: 600001 }, wire: { RuntimeContextSizeLimit: 600001 } },
    { patch: { disable_auto_adjust: true }, wire: { RuntimeContextSizeLimit: 0, DisableContextAutoAdjust: true } },
    { patch: { disable_auto_adjust: false }, wire: { RuntimeContextSizeLimit: 0, DisableContextAutoAdjust: false } },
  ])('sends a key-only model update with $wire', async ({ wire }) => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    const contextKey = 'Opaque/Key:V2'
    const session = controller.ensureSession('client-session')
    const before = session.rawData.contents.size
    const previousPollingTimer = session.meta.queuePollingTimer
    const concurrencyCheck = vi.spyOn(controller, 'canStartExecutingSession').mockReturnValue(false)
    expect(
      controller.handleSendMessage({
        token: 'client-session',
        type: 'casual',
        params: {
          IsConfigHotpatch: true,
          HotpatchType: 'RuntimeContextSizeLimit',
          Params: { ModelContextKey: contextKey, ...wire },
        },
      }),
    ).toBe(true)
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('send-ai-re-act', token, {
      IsConfigHotpatch: true,
      HotpatchType: 'RuntimeContextSizeLimit',
      Params: { ModelContextKey: contextKey, ...wire },
    })
    expect(session.rawData.contents.size).toBe(before)
    expect(session.meta.queuePollingTimer).toBe(previousPollingTimer)
    expect(concurrencyCheck).not.toHaveBeenCalled()
    await controller.handleSessionEnd('client-session')
  })

  it('rejects an unavailable channel without sending a model update', async () => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    ipcRendererMock.invoke.mockClear()
    expect(
      controller.handleSendMessage({
        token: 'missing-session',
        type: 'casual',
        params: {
          IsConfigHotpatch: true,
          HotpatchType: 'RuntimeContextSizeLimit',
          Params: { ModelContextKey: 'owner:model', RuntimeContextSizeLimit: 600000 },
        },
      }),
    ).toBe(false)
    expect(ipcRendererMock.invoke).not.toHaveBeenCalled()
    await controller.handleSessionEnd('client-session')
  })

  it('surfaces asynchronous model-update send rejection', async () => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    ipcRendererMock.invoke.mockRejectedValueOnce(new Error('send rejected'))
    const onSendError = vi.fn()
    expect(
      controller.handleSendMessage({
        token: 'client-session',
        type: 'casual',
        params: {
          IsConfigHotpatch: true,
          HotpatchType: 'RuntimeContextSizeLimit',
          Params: { ModelContextKey: 'owner:model', RuntimeContextSizeLimit: 600000 },
        },
        onSendError,
      }),
    ).toBe(true)
    await tick()
    expect(onSendError).toHaveBeenCalledExactlyOnceWith(new Error('send rejected'))
    expect(controller.ensureSession('client-session').meta.lifecycle).toMatchObject({ current: true, closing: false })
    await controller.handleSessionEnd('client-session')
  })

  it('retrying a failed start converts the original KB input only once', async () => {
    const input: AIChatIPCStartParams = {
      kind: 'new',
      sessionId: 'retry-units',
      route: YakitRoute.AI_Agent,
      pageId: 'page',
      params: { Params: { Source: AISourceEnum.webFuzzer, RuntimeContextSizeLimit: 300, AICallTokenLimit: 40 } },
    }
    const callbacks = { onPendingChange: (pending: PendingAIChat) => pendings.set(pending.streamToken, pending) }
    const first = controller.handleStartSession(input, callbacks) as string
    await tick()
    const onError = ipcRendererMock.on.mock.calls.find(([name]) => name === first + '-error')![1]
    onError({}, new Error('retry'))
    controller.cancelPendingConnection(first, { keepDraft: true })
    const second = controller.handleStartSession(input, callbacks) as string
    await tick()
    const sent = ipcRendererMock.invoke.mock.calls.filter(([name]) => name === 'start-ai-re-act')
    expect(sent).toHaveLength(2)
    for (const [, , event] of sent) {
      expect(event.Params).not.toHaveProperty('RuntimeContextSizeLimit')
      expect(event.Params.AICallTokenLimit).toBe(40960)
    }
    expect(pendings.get(second)!.data.request).not.toHaveProperty('RuntimeContextSizeLimit')
    expect(input.params.Params?.RuntimeContextSizeLimit).toBe(300)
    expect(input.params.Params?.AICallTokenLimit).toBe(40)
  })

  it('isolates welcome session materials and publishes updates through the render store', () => {
    const first = controller.ensureSession('first-welcome')
    const second = controller.ensureSession('second-welcome')
    expect(controller.ensureSession('first-welcome').store).toBe(first.store)
    expect(controller.sessionStores.getState().size).toBe(2)
    for (const category of Object.keys(DefaultDraftMaterials) as (keyof typeof DefaultDraftMaterials)[]) {
      expect(first.rawData.draftMaterials[category]).not.toBe(second.rawData.draftMaterials[category])
      expect(first.rawData.draftMaterials[category]).not.toBe(DefaultDraftMaterials[category])
    }
    const onRender = vi.fn()
    first.store.renderStore.subscribe(onRender)
    const attachments = [{ path: '/tmp/context.txt', isFolder: false, size: 42 }]
    controller.updateDraftMaterials('first-welcome', 'attachments', attachments)
    expect(first.rawData.draftMaterials.attachments).toEqual(attachments)
    expect(first.store.renderStore.getState().draftMaterialsUpdate).toBe(1)
    expect(onRender).toHaveBeenCalledOnce()
    expect(second.rawData.draftMaterials.attachments).toEqual([])
    expect(DefaultDraftMaterials.attachments).toEqual([])
  })

  it('retains welcome materials through pending, retry and formal binding', async () => {
    const session = controller.ensureSession('client-session')
    const attachments = [{ path: '/tmp/context.txt', isFolder: false, size: 42 }]
    controller.updateDraftMaterials('client-session', 'attachments', attachments)
    const token = await start()
    expect(pendings.get(token)!.data.store).toBe(session.store)
    expect(controller.ensureSession('client-session').rawData).toBe(session.rawData)

    const onError = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-error`)![1]
    onError({}, new Error('connection failed'))
    controller.cancelPendingConnection(token, { keepDraft: true })
    session.meta.pendingWelcomeInput = { qs: 'stale question' }
    const retry = await start()
    const retryMeta = controller.ensureSession('client-session').meta
    expect(retryMeta).not.toBe(session.meta)
    expect(retryMeta.pendingWelcomeInput).toBeUndefined()
    expect(retry).not.toBe(token)
    expect(pendings.get(retry)!.data.store).toBe(session.store)
    expect(session.rawData.draftMaterials.attachments).toEqual(attachments)
    expect(session.store.renderStore.getState().draftMaterialsUpdate).toBe(0)
    expect(session.rawData.contents.size).toBe(1)
    await emit(retry, 'pong', 'client-session')
    expect(controller.sessionStores.getState().get('client-session')).toBe(session.store)
    expect(controller.ensureSession('client-session').store).toBe(session.store)
    expect(controller.ensureSession('client-session').rawData.draftMaterials.attachments).toEqual(attachments)
  })

  it('discards unconnected session data on explicit pending cancellation', async () => {
    const session = controller.ensureSession('client-session')
    controller.updateDraftMaterials('client-session', 'attachments', [{ path: '/tmp/context.txt', isFolder: false }])
    const token = await start()
    controller.cancelPendingConnection(token)
    const replacement = controller.ensureSession('client-session')
    expect(replacement.store).not.toBe(session.store)
    expect(replacement.rawData.draftMaterials.attachments).toEqual([])
  })

  it('shows the first question before handshake, binds the same store and persists only with the client ID', async () => {
    const token = await start()
    const pending = pendings.get(token)!
    const first = [...pending.data.rawData.contents.values()][0]
    expect(first).toMatchObject({ type: AIChatQSDataTypeEnum.QUESTION, data: 'first question' })
    expect(pending.data.store.getState().pendingReply).toBe(true)
    expect(aiChatPersistStore.setSessionContent).not.toHaveBeenCalled()
    const request = ipcRendererMock.invoke.mock.calls.find(([method]) => method === 'start-ai-re-act')![2]
    expect(request.Params.TimelineSessionID).toBe('client-session')
    expect(request.Params.PreferSessionCachedConfig).toBe(false)
    expect(request.Params.Attach).toBe(false)
    expect(ipcRendererMock.invoke.mock.calls.some(([, , request]) => request?.IsFreeInput)).toBe(false)
    await emit(token, 'pong', 'client-session')
    expect(controller.ensureSession('client-session').store).toBe(pending.data.store)
    expect(pending.data.store.getState().pendingReply).toBe(true)
    expect(success).toHaveBeenCalledExactlyOnceWith('client-session')
    expect(aiChatPersistStore.deleteSessionPersist).not.toHaveBeenCalled()
    expect(grpcQueryAIEvent).not.toHaveBeenCalled()
    expect(aiChatPersistStore.setSessionContent).toHaveBeenCalledWith('client-session', first.id, expect.any(Function))
    expect(aiChatPersistStore.setSessionRender).toHaveBeenCalledWith(
      'client-session',
      'ai',
      expect.objectContaining({ chatElements: expect.any(Array) }),
      0,
    )
    const writes = ipcRendererMock.invoke.mock.calls.filter(([method]) => method === 'send-ai-re-act')
    expect(writes.every(([, key]) => key === token)).toBe(true)
    expect(
      writes.some(([, , request]) => request.SyncType === 'recovery_history' || request.SyncType === 'plan_exec_tasks'),
    ).toBe(false)
    expect(writes.filter(([, , request]) => request.IsFreeInput)).toHaveLength(1)
    await emit(token, 'pong', 'client-session')
    expect(success).toHaveBeenCalledTimes(1)
    expect(ipcRendererMock.invoke.mock.calls.filter(([, , request]) => request?.IsFreeInput)).toHaveLength(1)
    await controller.handleSessionEnd('client-session')
    expect(pending.data.store.getState().pendingReply).toBe(false)
  })

  it('新建空闲会话连接成功后分别查询一次已加载技能和第一页可加载技能', async () => {
    const token = await start('')
    const queries = () =>
      ipcRendererMock.invoke.mock.calls.filter(([, , input]) =>
        ['skill_loaded_sync', 'skill_available_sync'].includes(input?.SyncType),
      )
    expect(queries()).toHaveLength(0)
    await emit(token, 'pong', 'client-session')
    expect(queries()).toEqual([
      [
        'send-ai-re-act',
        token,
        expect.objectContaining({
          IsSyncMessage: true,
          SyncType: 'skill_loaded_sync',
          SyncID: expect.any(String),
        }),
      ],
      [
        'send-ai-re-act',
        token,
        expect.objectContaining({
          IsSyncMessage: true,
          SyncType: 'skill_available_sync',
          SyncID: expect.any(String),
          SyncJsonInput: JSON.stringify({ page: 1, page_size: 50 }),
        }),
      ],
    ])
    expect(queries()[0][2]).not.toHaveProperty('SyncJsonInput')
    expect(queries()[0][2].SyncID).not.toBe(queries()[1][2].SyncID)
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
      'send-ai-re-act',
      token,
      expect.objectContaining({
        IsSyncMessage: true,
        SyncType: 'async_execution_sync',
        SyncID: expect.any(String),
      }),
    )
    await emit(token, 'pong', 'client-session')
    expect(queries()).toHaveLength(2)
    expect(
      ipcRendererMock.invoke.mock.calls.filter(([, , input]) => input?.SyncType === 'async_execution_sync'),
    ).toHaveLength(1)
    await controller.handleSessionEnd('client-session')
  })

  it.each(['skill_loaded', 'skill_available'])(
    '%s 通过 structured 路由保存到所属会话，其他会话保持不变',
    async (nodeId) => {
      const first = await start('', 'first-tab', 'first-session')
      const second = await start('', 'second-tab', 'second-session')
      await emit(first, 'pong', 'first-session')
      await emit(second, 'pong', 'second-session')
      const loadState = nodeId === 'skill_loaded' ? 'loaded' : 'metadata'
      const skills: AIAgentGrpcApi.SkillListEntry[] = [
        {
          name: 'review',
          verbose_name: '审查',
          description: 'description',
          type: 'skill',
          stage: loadState,
          position: 'SemiDynamic',
          is_fixed: false,
          data: { skill_load_state: loadState, token_count: 1280 },
        },
      ]
      const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${first}-data`)![1]
      listener(
        {},
        makeGrpcJsonRes(
          'structured',
          {
            skills,
            total: 132,
            ...(nodeId === 'skill_available' ? { page: 1, page_size: 100, has_more: true } : {}),
          },
          {
            NodeId: nodeId,
            SessionId: 'first-session',
            IsSync: true,
          },
        ),
      )
      await tick()
      const field = nodeId === 'skill_loaded' ? 'loadedSkills' : 'availableSkills'
      const otherField = nodeId === 'skill_loaded' ? 'availableSkills' : 'loadedSkills'
      const updateField = nodeId === 'skill_loaded' ? 'loadedSkillsUpdate' : 'availableSkillsUpdate'
      const otherUpdateField = nodeId === 'skill_loaded' ? 'availableSkillsUpdate' : 'loadedSkillsUpdate'
      expect(controller.ensureSession('first-session').rawData[field]).toEqual({
        total: 132,
        ...(nodeId === 'skill_available' ? { page: 1, page_size: 100, has_more: true } : {}),
        skills: [{ name: 'review', description: 'description', skill_load_state: loadState, token_count: 1280 }],
      })
      expect(controller.ensureSession('first-session').rawData[otherField].skills).toEqual([])
      expect(controller.ensureSession('first-session').rawData[otherField].total).toBe(0)
      expect(controller.ensureSession('first-session').store.getState()[updateField]).toBe(1)
      expect(controller.ensureSession('first-session').store.getState()[otherUpdateField]).toBe(0)
      expect(controller.ensureSession('second-session').rawData.loadedSkills).toEqual({ skills: [], total: 0 })
      expect(controller.ensureSession('second-session').rawData.availableSkills).toEqual({
        skills: [],
        total: 0,
        page: 1,
        page_size: 50,
        has_more: false,
      })
      expect(controller.ensureSession('second-session').store.getState().loadedSkillsUpdate).toBe(0)
      expect(controller.ensureSession('second-session').store.getState().availableSkillsUpdate).toBe(0)
      await controller.handleSessionEnd('first-session')
      await controller.handleSessionEnd('second-session')
    },
  )

  it('技能详情写入所属会话并通知同步完成，其他会话详情保持隔离', async () => {
    const first = await start('', 'first-tab', 'first-session')
    const second = await start('', 'second-tab', 'second-session')
    await emit(first, 'pong', 'first-session')
    await emit(second, 'pong', 'second-session')
    const data = controller.ensureSession('first-session')
    const detail = { name: 'review', loaded: true, prompt_content: 'Visible context' }
    data.meta.syncIDMap.set('detail-request', true)
    const completed = vi.fn()
    const unsubscribe = data.store.subscribe((state, previous) => {
      if (state.syncIDUpdate !== previous.syncIDUpdate) completed()
    })
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${first}-data`)![1]
    listener(
      {},
      makeGrpcJsonRes('structured', detail, {
        NodeId: 'skill_detail',
        SessionId: 'first-session',
        IsSync: true,
        SyncID: 'detail-request',
      }),
    )
    await tick()
    expect(data.rawData.skillDetails.get('review')).toEqual(detail)
    expect(completed).toHaveBeenCalledTimes(1)
    expect(data.meta.syncIDMap.has('detail-request')).toBe(false)
    expect(controller.ensureSession('second-session').rawData.skillDetails.size).toBe(0)
    unsubscribe()
    await controller.handleSessionEnd('first-session')
    await controller.handleSessionEnd('second-session')
  })

  it('clears cached attachment settings for a new session without mutating retry parameters', async () => {
    const params: AIChatIPCStartParams['params'] = {
      IsStart: true,
      Params: {
        Source: 'ai',
        UserQuery: 'first question',
        TimelineSessionID: 'old-session',
        TimelineContentSizeLimit: 60 * 1024,
        Attach: true,
        PreferSessionCachedConfig: true,
      },
    }
    const original = structuredClone(params)
    const token = controller.handleStartSession({
      kind: 'new',
      sessionId: 'client-session',
      route: YakitRoute.AI_Agent,
      pageId: 'page',
      params,
    }) as string
    await tick()
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('start-ai-re-act', token, {
      IsStart: true,
      Params: {
        Source: 'ai',
        UserQuery: 'first question',
        TimelineSessionID: 'client-session',
        Attach: false,
        PreferSessionCachedConfig: false,
        ClientUI: expect.stringContaining('"protocol":"memfit.ui/1"'),
      },
    })
    const [, , startRequest] = ipcRendererMock.invoke.mock.calls.find(([method]) => method === 'start-ai-re-act')!
    expect(startRequest.Params).not.toHaveProperty('RuntimeContextSizeLimit')
    expect(startRequest.Params).not.toHaveProperty('TimelineContentSizeLimit')
    expect(params).toEqual(original)
    controller.cancelPendingConnection(token)
  })

  it.each([true, false])('Coding uses the submitted workspace ID with worktree=%s', async (createTree) => {
    workspaceMocks.getCurrentWorkspace.mockReturnValue({ id: '11' })
    const token = controller.handleStartSession({
      kind: 'new',
      sessionId: 'workspace-isolation-audit',
      route: YakitRoute.AI_Agent,
      pageId: 'page',
      params: {
        IsStart: true,
        Params: {
          Source: 'ai',
          AgentMode: 'coding',
          CodingWorkspaceID: '22',
          WorkSpaceId: 11,
          CodingCreateWorktree: createTree,
          UserQuery: 'test',
        },
      },
    }) as string
    await tick()
    const started = ipcRendererMock.invoke.mock.calls.find(([method]) => method === 'start-ai-re-act')![2]
    controller.cancelPendingConnection(token)
    expect(started.Params.CodingWorkspaceID).toBe('22')
    expect(started.Params.WorkSpaceId).toBe(22)
  })

  it('新建会话写入当前工作空间 ID，重连不覆盖已有绑定', async () => {
    workspaceMocks.getCurrentWorkspace.mockReturnValue({ id: '11' })
    const token = await start()
    const started = ipcRendererMock.invoke.mock.calls.find(([method]) => method === 'start-ai-re-act')![2]
    expect(started.Params.WorkSpaceId).toBe(11)
    controller.cancelPendingConnection(token)

    ipcRendererMock.invoke.mockClear()
    controller.handleStartSession({
      kind: 'resume',
      sessionId: 'old-session',
      route: YakitRoute.AI_Agent,
      pageId: 'page',
      params: { IsStart: true, Params: { Source: 'ai', UserQuery: '' } },
    })
    await tick()
    const resumed = ipcRendererMock.invoke.mock.calls.find(([method]) => method === 'start-ai-re-act')![2]
    expect(resumed.Params).not.toHaveProperty('WorkSpaceId')
  })

  it('webFuzzer 新建不写入当前工作空间 ID', async () => {
    workspaceMocks.getCurrentWorkspace.mockReturnValue({ id: '11' })
    controller.handleStartSession({
      kind: 'new',
      sessionId: 'fuzzer-session',
      route: YakitRoute.HTTPFuzzer,
      pageId: 'page',
      params: {
        IsStart: true,
        Params: { Source: AISourceEnum.webFuzzer, UserQuery: 'fuzz', WorkSpaceId: 11 },
      },
    })
    await tick()
    const started = ipcRendererMock.invoke.mock.calls.find(([method]) => method === 'start-ai-re-act')![2]
    expect(started.Params.Source).toBe(AISourceEnum.webFuzzer)
    expect(started.Params).not.toHaveProperty('WorkSpaceId')
  })

  it('首次未绑定的新建会话重试时不改用后来的当前空间', async () => {
    workspaceMocks.getCurrentWorkspace.mockReturnValue({ id: '22' })
    const token = controller.handleStartSession({
      kind: 'new',
      sessionId: 'unbound-session',
      route: YakitRoute.AI_Agent,
      pageId: 'page',
      params: { IsStart: true, Params: { Source: 'ai', UserQuery: 'retry', WorkSpaceId: 0 } },
    }) as string
    await tick()
    const started = ipcRendererMock.invoke.mock.calls.find(([method]) => method === 'start-ai-re-act')![2]
    expect(started.Params).not.toHaveProperty('WorkSpaceId')
    controller.cancelPendingConnection(token)
  })

  it('重试新建会话沿用请求里已有的工作空间 ID', async () => {
    workspaceMocks.getCurrentWorkspace.mockReturnValue({ id: '22' })
    const token = controller.handleStartSession({
      kind: 'new',
      sessionId: 'retry-session',
      route: YakitRoute.AI_Agent,
      pageId: 'page',
      params: { IsStart: true, Params: { Source: 'ai', UserQuery: 'retry', WorkSpaceId: 11 } },
    }) as string
    await tick()
    const started = ipcRendererMock.invoke.mock.calls.find(([method]) => method === 'start-ai-re-act')![2]
    expect(started.Params.WorkSpaceId).toBe(11)
    controller.cancelPendingConnection(token)
  })

  it.each(['end', 'cancel'] as const)('persists queued IPC messages before %s completes', async (action) => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    const { rawData, meta } = controller.ensureSession('client-session')
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-data`)![1]
    const end = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-end`)![1]
    let release!: () => void
    meta.lifecycle.events = new Promise<void>((resolve) => {
      release = resolve
    })
    const thought = (text: string) =>
      makeGrpcJsonRes('thought', { thought: text }, { SessionId: 'client-session', CoordinatorId: 'casual' })
    listener({}, thought('received before closing'))
    if (action === 'cancel') controller.forceCloseSession({ sessionIds: ['client-session'] })
    else end({})
    // 即使已移除的监听被迟到回调触发，也不能接收关闭后才到达的新消息。
    listener({}, thought('received after closing'))
    if (action === 'cancel') end({})
    release()
    await meta.lifecycle.ending

    const thoughts = [...rawData.contents.values()].filter((item) => item.type === AIChatQSDataTypeEnum.THOUGHT)
    expect(thoughts).toHaveLength(1)
    expect(thoughts[0].data).toBe('received before closing')
    expect(aiChatPersistStore.setSessionContent).toHaveBeenCalledWith(
      'client-session',
      thoughts[0].id,
      expect.any(Function),
    )
    expect(aiChatPersistStore.setSessionRender).toHaveBeenLastCalledWith(
      'client-session',
      'ai',
      expect.objectContaining({
        chatElements: expect.arrayContaining([expect.objectContaining({ token: thoughts[0].id })]),
      }),
      0,
    )
    expect(controller.isSessionReady('client-session')).toBe(false)
  })

  it('drops an already queued handshake when the pending connection is cancelled', async () => {
    const token = await start()
    const { meta } = pendings.get(token)!.data
    let release!: () => void
    meta.lifecycle.events = new Promise<void>((resolve) => {
      release = resolve
    })
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-data`)![1]
    listener({}, makeGrpcJsonRes('pong', {}, { SessionId: 'cancelled-session' }))
    controller.cancelPendingConnection(token)
    release()
    await meta.lifecycle.events

    expect(success).not.toHaveBeenCalled()
    expect(controller.isSessionReady('cancelled-session')).toBe(false)
    expect(aiChatPersistStore.setSessionContent).not.toHaveBeenCalled()
    expect(aiChatPersistStore.setSessionRender).not.toHaveBeenCalled()
    expect(ipcRendererMock.invoke.mock.calls.some(([, , request]) => request?.IsFreeInput)).toBe(false)
  })

  it('publishes the session before replaying buffered events in order, then accepts live events', async () => {
    const observed: string[] = []
    let unsubscribe = () => {}
    success.mockImplementationOnce((sessionId) => {
      observed.push('bound')
      const { store, rawData } = controller.ensureSession(sessionId)
      unsubscribe = store.subscribe(() => {
        const title = rawData.sessionTitle
        if (title && observed[observed.length - 1] !== title) observed.push(title)
      })
    })
    const token = await start()
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-data`)![1]
    const emitTitle = async (title: string, id: number) => {
      listener(
        {},
        makeGrpcJsonRes(
          'structured',
          { title },
          {
            ID: id,
            NodeId: 'session_title',
            SessionId: 'client-session',
          },
        ),
      )
      await tick()
    }
    await emitTitle('first', 1)
    await emitTitle('second', 2)
    expect(pendings.get(token)!.data.rawData.sessionTitle).toBe('')
    expect(observed).toEqual([])
    await emit(token, 'pong', 'client-session')
    expect(observed).toEqual(['bound', 'first', 'second'])
    await emitTitle('live', 3)
    expect(observed).toEqual(['bound', 'first', 'second', 'live'])
    unsubscribe()
    await controller.handleSessionEnd('client-session')
  })

  it('accepts pong without a returned ID while keeping the client identity', async () => {
    const token = await start()
    await emit(token, 'pong')
    expect(success).toHaveBeenCalledExactlyOnceWith('client-session')
    expect(controller.isSessionReady('client-session')).toBe(true)
  })

  it.each(['default', 'different-session'])('rejects mismatched identity %s before sending', async (id) => {
    const token = await start()
    await emit(token, 'pong', id)
    expect(yakitNotify).toHaveBeenCalledWith('error', tAgent('ChatSessionNotify.sessionIdMismatch'))
    expect(pendings.get(token)?.status).toBe('failed')
    expect(success).not.toHaveBeenCalled()
    expect(aiChatPersistStore.setSessionContent).not.toHaveBeenCalled()
    expect(ipcRendererMock.invoke.mock.calls.some(([, , request]) => request?.IsFreeInput)).toBe(false)
  })

  it('keeps concurrent connections isolated and ignores late output after cancellation', async () => {
    const a = await start('a', 'a', 'ai-session-a')
    const b = await start('b', 'b', 'ai-session-b')
    expect(a).not.toBe(b)
    controller.cancelPendingConnection(a)
    await emit(a, 'pong', 'ai-session-a')
    await emit(b, 'pong', 'ai-session-b')
    expect(success).toHaveBeenCalledExactlyOnceWith('ai-session-b')
    controller.handleSendMessage({
      token: 'ai-session-b',
      type: 'casual',
      params: { IsFreeInput: true, FreeInput: 'next' },
    })
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
      'send-ai-re-act',
      b,
      expect.objectContaining({ FreeInput: 'next' }),
    )
    await controller.handleSessionEnd('ai-session-b')
  })

  it('times out without misdiagnosing a silent engine as an old engine', async () => {
    const token = await start()
    await vi.advanceTimersByTimeAsync(30000)
    expect(yakitNotify).toHaveBeenCalledWith('error', tAgent('ChatSessionNotify.initTimeout'))
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('cancel-ai-re-act', token)
    expect(success).not.toHaveBeenCalled()
  })

  it('unloading a page cancels its unbound connection', async () => {
    const token = await start()
    controller.onPageUnload(YakitRoute.AI_Agent, 'page')
    await emit(token, 'pong', 'ai-session-late')
    expect(success).not.toHaveBeenCalled()
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('cancel-ai-re-act', token)
  })

  it('resumes with an explicit ID and a fresh transport token', async () => {
    const token = controller.handleStartSession({
      kind: 'resume',
      sessionId: 'existing',
      route: YakitRoute.AI_Agent,
      pageId: 'page',
      params: { IsStart: true, Params: {} },
    }) as string
    await controller.ensureSession('existing').meta.lifecycle.preparation
    expect(token).not.toBe('existing')
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
      'start-ai-re-act',
      token,
      expect.objectContaining({ Params: expect.objectContaining({ TimelineSessionID: 'existing' }) }),
    )
    await emit(token, 'pong', 'existing')
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-data`)![1]
    listener(
      {},
      makeGrpcJsonRes('structured', { next_start_id: 0 }, { NodeId: 'recovery_history', SessionId: 'existing' }),
    )
    await tick()
    expect(
      ipcRendererMock.invoke.mock.calls.filter(([, , input]) =>
        ['skill_loaded_sync', 'skill_available_sync'].includes(input?.SyncType),
      ),
    ).toEqual([
      [
        'send-ai-re-act',
        token,
        expect.objectContaining({ IsSyncMessage: true, SyncType: 'skill_loaded_sync', SyncID: expect.any(String) }),
      ],
      [
        'send-ai-re-act',
        token,
        expect.objectContaining({
          IsSyncMessage: true,
          SyncType: 'skill_available_sync',
          SyncID: expect.any(String),
          SyncJsonInput: JSON.stringify({ page: 1, page_size: 50 }),
        }),
      ],
    ])
    expect(aiChatPersistStore.deleteSessionPersist).toHaveBeenCalledWith('existing')
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
      'send-ai-re-act',
      token,
      expect.objectContaining({ SyncType: 'recovery_history' }),
    )
    await controller.handleSessionEnd('existing')
  })
  it.each([
    [undefined, 'aiChatDataStore'],
    [AISourceEnum.webFuzzer, 'WebFuzzerAiStore'],
    [AISourceEnum.im, 'aiChatDataStore'],
  ] as const)('keeps images at the client ID for Source %s without migration', async (source, imageStoreKey) => {
    const input: AIChatIPCStartParams = {
      kind: 'new',
      sessionId: 'image-session',
      route: YakitRoute.AI_Agent,
      pageId: 'page',
      localSource: 'im-Lark',
      params: {
        IsStart: true,
        Params: { Source: source, UserQuery: '![image](/image-session/image.png)' },
        AttachedResourceInfo: [
          {
            Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_KEY_FILE_PATH,
            Type: AttachedResourceTypeEnum.CONTEXT_PROVIDER_TYPE_FILE,
            Value: '/image-session/image.png',
          },
        ],
      },
    }
    const token = controller.handleStartSession(input, {
      onLinkSuccess: success,
      onPendingChange: (pending) => pendings.set(pending.streamToken, pending),
    }) as string
    await tick()
    expect(controller.getSessionPageId('image-session', YakitRoute.AI_Agent)).toBe('page')
    // A failed connection keeps the same directory; explicit cancellation cleans only this source.
    const error = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-error`)![1]
    error({}, new Error('connect failed'))
    expect(ipcRendererMock.invoke.mock.calls.some(([name]) => name === 'discard-ai-image-draft')).toBe(false)
    controller.cancelPendingConnection(token, { keepDraft: true })
    const retry = controller.handleStartSession(input, {
      onLinkSuccess: success,
      onPendingChange: (pending) => pendings.set(pending.streamToken, pending),
    }) as string
    expect(retry).not.toBe(token)
    await tick()
    await emit(token, 'pong', 'image-session')
    expect(success).not.toHaveBeenCalled()
    await emit(retry, 'pong', 'image-session')
    expect(success).toHaveBeenCalledExactlyOnceWith('image-session')
    const question = ipcRendererMock.invoke.mock.calls.find(([, , request]) => request?.IsFreeInput)![2]
    expect(question.FreeInput).toBe(input.params.Params!.UserQuery)
    expect(question.AttachedResourceInfo[0].Value).toBe('/image-session/image.png')
    expect(
      ipcRendererMock.invoke.mock.calls.some(
        ([name]) => name === 'adopt-ai-images' || name === 'discard-ai-image-draft',
      ),
    ).toBe(false)
    await controller.handleSessionEnd('image-session')
    const abandoned = controller.handleStartSession({ ...input, sessionId: 'abandoned' }) as string
    controller.cancelPendingConnection(abandoned)
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('discard-ai-image-draft', {
      draftId: 'abandoned',
      chatDataStoreKey: imageStoreKey,
    })
  })

  it('按来源删除失败后保留待绑定连接和图片草稿，原连接仍可完成握手', async () => {
    const token = await start()
    await expect(
      controller.deleteSessions({ source: ['ai'] }, async () => {
        throw new Error('offline')
      }),
    ).rejects.toThrow('offline')
    expect(ipcRendererMock.invoke.mock.calls.some(([name]) => name === 'discard-ai-image-draft')).toBe(false)
    await emit(token, 'pong', 'client-session')
    expect(success).toHaveBeenCalledExactlyOnceWith('client-session')
  })

  it.each(['cancel', 'unload', 'delete', 'delete-id'] as const)(
    'cleans unfinished images on %s, including after failure',
    async (action) => {
      const token = await start()
      await vi.advanceTimersByTimeAsync(30000)
      expect(pendings.get(token)?.status).toBe('failed')
      expect(ipcRendererMock.invoke.mock.calls.some(([name]) => name === 'discard-ai-image-draft')).toBe(false)
      if (action === 'unload') await controller.onPageUnload(YakitRoute.AI_Agent, 'page')
      else if (action === 'delete') await controller.deleteSessions({ source: ['ai'] })
      else if (action === 'delete-id') await controller.deleteSessions({ sessionIds: ['client-session'] })
      else controller.cancelPendingConnection(token)
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith('discard-ai-image-draft', {
        draftId: 'client-session',
        chatDataStoreKey: 'aiChatDataStore',
      })
      controller.cancelPendingConnection(token)
      expect(ipcRendererMock.invoke.mock.calls.filter(([name]) => name === 'discard-ai-image-draft')).toHaveLength(1)
    },
  )

  it('does not publish a session if events disagree about its identity', async () => {
    const token = await start()
    await emit(token, 'notify', 'ai-session-first')
    expect(success).not.toHaveBeenCalled()
    await emit(token, 'pong', 'ai-session-second')
    expect(success).not.toHaveBeenCalled()
    expect(pendings.get(token)).toMatchObject({
      status: 'failed',
      error: tAgent('ChatSessionNotify.sessionIdMismatch'),
    })
    expect(aiChatPersistStore.setSessionContent).not.toHaveBeenCalled()
  })

  it.each(['invoke', 'error', 'end'] as const)(
    'preserves the first question when %s fails before binding',
    async (failure) => {
      if (failure === 'invoke') {
        ipcRendererMock.invoke.mockImplementation((method) =>
          method === 'start-ai-re-act' ? Promise.reject(new Error('connect failed')) : Promise.resolve(undefined),
        )
      }
      const token = await start()
      if (failure !== 'invoke') {
        const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-${failure}`)![1]
        listener({}, new Error('connect failed'))
        await tick()
      }
      expect(pendings.get(token)).toMatchObject({
        status: 'failed',
        error: failure === 'end' ? tAgent('ChatSessionNotify.endedBeforeReady') : 'connect failed',
      })
      expect([...pendings.get(token)!.data.rawData.contents.values()][0]).toMatchObject({ data: 'first question' })
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith('cancel-ai-re-act', token)
      expect(pendings.get(token)!.data.store.getState()).toMatchObject({
        execute: false,
        initLoading: false,
        pendingReply: false,
      })
      await emit(token, 'pong', 'late-session')
      await vi.advanceTimersByTimeAsync(30000)
      expect(success).not.toHaveBeenCalled()
      expect(aiChatPersistStore.setSessionContent).not.toHaveBeenCalled()
      expect(ipcRendererMock.invoke.mock.calls.some(([, , input]) => input?.IsFreeInput)).toBe(false)
      expect(yakitNotify).toHaveBeenCalledTimes(1)
      expect(notifyAISystemFromChat).toHaveBeenCalledWith(
        'error',
        expect.objectContaining({
          body: failure === 'end' ? tAgent('ChatSessionNotify.endedBeforeReady') : 'connect failed',
        }),
      )
    },
  )

  it('registers the pending store after history subscribes to the client ID without allocating a placeholder', async () => {
    const token = await start()
    const pending = pendings.get(token)!
    const listener = vi.fn()
    expect(controller.sessionStores.getState().has('client-session')).toBe(false)
    const unsubscribe = controller.sessionStores.subscribe(listener)

    await emit(token, 'pong', 'client-session')
    expect(success).toHaveBeenCalledExactlyOnceWith('client-session')
    expect(yakitNotify).not.toHaveBeenCalled()
    expect(controller.ensureSession('client-session').store).toBe(pending.data.store)
    expect(ipcRendererMock.invoke.mock.calls.filter(([, , request]) => request?.IsFreeInput)).toHaveLength(1)

    expect(controller.sessionStores.getState().get('client-session')).toBe(pending.data.store)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('follows store disposal and re-registration without keeping a stale history subscription', async () => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    const original = controller.ensureSession('client-session').store
    const listener = vi.fn()
    const unsubscribe = controller.sessionStores.subscribe(listener)
    const unloading = controller.onPageUnload(YakitRoute.AI_Agent, 'page')
    await vi.advanceTimersByTimeAsync(5000)
    await unloading
    expect(controller.sessionStores.getState().has('client-session')).toBe(false)
    expect(listener).toHaveBeenCalledTimes(1)
    const restored = controller.ensureSession('client-session').store
    expect(restored).not.toBe(original)
    expect(controller.sessionStores.getState().get('client-session')).toBe(restored)
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
  })

  it('locates a pending tab immediately before any event and prevents history from occupying it', async () => {
    const token = await start('first question', 'pending-tab')
    expect(controller.getSessionPageId('client-session', YakitRoute.AI_Agent)).toBe('pending-tab')
    expect(controller.getSessionPageId('client-session', YakitRoute.HTTPFuzzer)).toBeUndefined()
    expect(controller.getSessionPageId('unrelated', YakitRoute.AI_Agent)).toBeUndefined()
    expect(controller.sessionStores.getState().has('client-session')).toBe(false)
    expect(controller.isSessionReady('client-session')).toBe(false)
    for (const kind of ['new', 'resume'] as const) {
      expect(
        controller.handleStartSession({
          kind,
          sessionId: 'client-session',
          route: YakitRoute.AI_Agent,
          pageId: 'other-tab',
          params: { IsStart: true, Params: {} },
        }),
      ).toBe(false)
    }
    expect(controller.sessionStores.getState().has('client-session')).toBe(false)
    await emit(token, 'pong', 'client-session')
    expect(success).toHaveBeenCalledExactlyOnceWith('client-session')
    expect(controller.getSessionPageId('client-session', YakitRoute.AI_Agent)).toBe('pending-tab')
  })

  it.each(['cancel', 'timeout', 'mismatch'] as const)(
    'keeps failed pending ownership until cancel (%s), without affecting other tabs',
    async (reason) => {
      const first = await start('first', 'first-tab', 'first-id')
      if (reason === 'timeout') await vi.advanceTimersByTimeAsync(30000)
      if (reason === 'cancel') controller.cancelPendingConnection(first)
      if (reason === 'mismatch') await emit(first, 'pong', 'different-id')
      await start('second', 'second-tab', 'second-id')
      expect(controller.getSessionPageId('first-id', YakitRoute.AI_Agent)).toBe(
        reason === 'cancel' ? undefined : 'first-tab',
      )
      expect(controller.getSessionPageId('second-id', YakitRoute.AI_Agent)).toBe('second-tab')
    },
  )

  it('refuses an already connected client ID without replacing its store', async () => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    const existing = controller.ensureSession('client-session')
    const started = ipcRendererMock.invoke.mock.calls.filter(([method]) => method === 'start-ai-re-act').length
    success.mockClear()
    vi.mocked(aiChatPersistStore.setSessionContent).mockClear()
    expect(await start()).toBe(false)
    expect(ipcRendererMock.invoke.mock.calls.filter(([method]) => method === 'start-ai-re-act')).toHaveLength(started)
    expect(controller.ensureSession('client-session').store).toBe(existing.store)
    expect(success).not.toHaveBeenCalled()
    expect(aiChatPersistStore.setSessionContent).not.toHaveBeenCalled()
  })

  it('does not treat an existing history resume as a fresh welcome session', async () => {
    const existing = controller.ensureSession('client-session')
    const resumed = controller.handleStartSession({
      kind: 'resume',
      sessionId: 'client-session',
      route: YakitRoute.AI_Agent,
      pageId: 'history-page',
      params: { Params: { Source: 'ai' } },
    })
    expect(resumed).toEqual(expect.any(String))
    expect(await start()).toBe(false)
    expect(controller.ensureSession('client-session').store).toBe(existing.store)
    controller.forceCloseSession({ sessionIds: ['client-session'] })
  })

  it('unloading one page leaves another unbound submission running', async () => {
    const first = await start('first', 'page-one', 'first-session')
    const second = await start('second', 'page-two', 'second-session')
    controller.onPageUnload(YakitRoute.AI_Agent, 'page-one')
    await emit(first, 'pong', 'first-session')
    await emit(second, 'pong', 'second-session')
    expect(success).toHaveBeenCalledExactlyOnceWith('second-session')
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('cancel-ai-re-act', second)
    await controller.handleSessionEnd('second-session')
  })

  it('binds an empty new session without sending a blank first question', async () => {
    const token = await start('')
    expect(pendings.get(token)!.data.store.getState().pendingReply).toBe(false)
    expect(controller.getWorkingSessionCount()).toBe(0)
    await emit(token, 'pong', 'client-session')
    expect(controller.ensureSession('client-session').store.getState().pendingReply).toBe(false)
    expect(controller.getWorkingSessionCount()).toBe(0)
    expect(success).toHaveBeenCalledExactlyOnceWith('client-session')
    expect(ipcRendererMock.invoke.mock.calls.some(([, , input]) => input?.IsFreeInput)).toBe(false)
    expect(aiChatPersistStore.deleteSessionPersist).not.toHaveBeenCalled()
    expect(grpcQueryAIEvent).not.toHaveBeenCalled()
    await controller.handleSessionEnd('client-session')
  })

  it('does not let an expired IPC attempt remove the receipt handler for its retry', async () => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    let rejectFirst!: (error: Error) => void
    ipcRendererMock.invoke.mockImplementation((method, _token, request) =>
      method === 'send-ai-re-act' && request?.UserInteraction === 'first'
        ? new Promise((_resolve, reject) => {
            rejectFirst = reject
          })
        : Promise.resolve(),
    )
    const first = controller
      .sendUIInteraction('client-session', { IsFreeInput: true, UserInteraction: 'first' }, 'receipt')
      .catch(String)
    await vi.advanceTimersByTimeAsync(15000)
    expect(await first).toContain('暂未收到确认')
    const resolved = vi.fn()
    const retry = controller
      .sendUIInteraction('client-session', { IsFreeInput: true, UserInteraction: 'retry' }, 'receipt')
      .then(resolved, resolved)
    rejectFirst(new Error('late IPC failure'))
    await tick()
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-data`)![1]
    listener({}, makeGrpcJsonRes('ui_receipt', { id: 'receipt', ok: true }, { SessionId: 'client-session' }))
    await tick()
    expect(resolved).toHaveBeenCalledExactlyOnceWith(undefined)
    await retry
    await controller.handleSessionEnd('client-session')
  })

  it('settles interrupted UI streams and releases pending UI requests when the connection closes', async () => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    const { rawData } = controller.ensureSession('client-session')
    const item = {
      id: 'ui-component:partial',
      type: AIChatQSDataTypeEnum.UI_COMPONENT as const,
      chatType: 'reAct' as const,
      Timestamp: 0,
      AIService: '',
      AIModelName: '',
      stageSettled: false,
      data: { sessionId: 'client-session', source: '{"id":"partial",', final: false },
    }
    rawData.contents.set(item.id, item)
    const settled = vi.fn()
    const pending = controller
      .sendUIInteraction('client-session', { IsSyncMessage: true, SyncType: 'ui_interaction' })
      .then(settled, settled)
    await controller.handleSessionEnd('client-session')
    expect(rawData.contents.get(item.id)).toMatchObject({
      stageSettled: true,
      data: { streamEnded: true, final: false },
    })
    expect(aiChatPersistStore.setSessionContent).toHaveBeenCalledWith('client-session', item.id, expect.any(Function))
    expect(settled).toHaveBeenCalledOnce()
    expect(settled.mock.calls[0][0]).toBeInstanceOf(Error)
    await pending
  })

  it('keeps questionnaire free input off the chat tree and persist store', async () => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    const session = controller.ensureSession('client-session')
    const persistContent = vi.mocked(aiChatPersistStore.setSessionContent)
    const persisted = persistContent.mock.calls.length
    const elements = session.store.getState().chatElements.length
    const sent = controller.handleSendMessage({
      token: 'client-session',
      type: 'casual',
      params: {
        IsFreeInput: true,
        FreeInput: '对追问的回答：\n1. 目标：生产',
        UserInteraction: JSON.stringify({
          id: 'receipt',
          source: 'questionnaire',
          requestId: 'question',
          answers: [],
        }),
      },
    })
    expect(sent).toBe(true)
    const queued = [...session.rawData.contents.values()].find(
      (item) => item.interactionMetadata?.source === 'questionnaire',
    )
    expect(queued?.type).toBe(AIChatQSDataTypeEnum.QUESTION)
    expect(session.store.getState().chatElements).toHaveLength(elements)
    expect(session.store.getState().items[queued!.id]).toBeUndefined()
    expect(persistContent).toHaveBeenCalledTimes(persisted)
    const outbound = ipcRendererMock.invoke.mock.calls.find(
      ([, , request]) => request?.UserInteraction && JSON.parse(request.UserInteraction).source === 'questionnaire',
    )![2]
    expect(outbound.AttachedResourceInfo).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_KEY_DEFAULT,
          Type: AttachedResourceTypeEnum.USER_FREE_INPUT_UUID,
          Value: queued!.id,
        }),
      ]),
    )
    await controller.handleSessionEnd('client-session')
  })
  it('accepts an already queued UI receipt before connection teardown', async () => {
    const token = await start()
    await emit(token, 'pong', 'client-session')
    const accepted = vi.fn()
    const pending = controller
      .sendUIInteraction('client-session', { IsFreeInput: true }, 'closing-receipt')
      .then(accepted, accepted)
    const listener = ipcRendererMock.on.mock.calls.find(([name]) => name === `${token}-data`)![1]
    listener({}, makeGrpcJsonRes('ui_receipt', { id: 'closing-receipt', ok: true }, { SessionId: 'client-session' }))
    await controller.handleSessionEnd('client-session')
    await pending
    expect(accepted).toHaveBeenCalledExactlyOnceWith(undefined)
  })
})
