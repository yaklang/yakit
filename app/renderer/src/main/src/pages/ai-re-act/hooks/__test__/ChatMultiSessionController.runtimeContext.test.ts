import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcRendererMock } from './setupElectron'

vi.mock('lottie-web', () => ({ default: vi.fn() }))
vi.mock('@/pages/yakRunner/utils', () => ({ isYaklangScriptDeliveryPath: vi.fn() }))

import { ChatMultiSessionController } from '../ChatMultiSessionController'
import { AITaskStatus, type AIOutputEvent, type AIStartParams } from '../grpcApi'
import { YakitRoute } from '@/enums/yakitRoute'

beforeEach(() => {
  vi.useFakeTimers()
  ipcRendererMock.invoke.mockReset().mockResolvedValue(undefined)
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('session startup runtime context boundary', () => {
  it.each([
    { limit: 307200, expected: 307200 },
    { limit: '307200', expected: 307200 },
    { limit: undefined, expected: 0 },
  ])(
    'sends $expected bytes for saved threshold $limit and preserves employee startup parameters',
    async ({ limit, expected }) => {
      const controller = new ChatMultiSessionController()
      controller.setActiveShowSession('visible-other-tab')
      // Isolate disk preparation; exercise the real session registration and outbound startup path.
      vi.spyOn(
        controller as unknown as { prepareSessionPersistBeforeStart: (id: string) => Promise<void> },
        'prepareSessionPersistBeforeStart',
      ).mockResolvedValue(undefined)
      const original = Object.freeze({
        RuntimeContextSizeLimit: limit,
        TimelineContentSizeLimit: 61440,
        ForgeName: 'employee-forge',
        EnablePlan: true,
      })
      const event = { IsStart: true, Params: original as AIStartParams }
      const streamToken = controller.handleStartSession({
        token: 'saved-session',
        params: event,
        route: YakitRoute.AI_Agent,
        pageId: YakitRoute.AI_Agent,
      })
      expect(typeof streamToken).toBe('string')
      await vi.advanceTimersByTimeAsync(0)
      expect(controller.isActiveShowSession('visible-other-tab')).toBe(true)
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith('start-ai-re-act', streamToken, {
        IsStart: true,
        Params: {
          RuntimeContextSizeLimit: expected,
          ForgeName: 'employee-forge',
          EnablePlan: true,
          TimelineSessionID: 'saved-session',
        },
      })
      expect(event.Params).toBe(original)
      expect(original.TimelineContentSizeLimit).toBe(61440)
      expect(original.RuntimeContextSizeLimit).toBe(limit)
    },
  )
})

describe('model threshold acknowledgement and disconnect', () => {
  const id = 'saved-session'
  const start = async () => {
    const controller = new ChatMultiSessionController()
    vi.spyOn(
      controller as unknown as { prepareSessionPersistBeforeStart: (id: string) => Promise<void> },
      'prepareSessionPersistBeforeStart',
    ).mockResolvedValue(undefined)
    const token = controller.handleStartSession({
      token: id,
      params: { IsStart: true, Params: {} },
      route: YakitRoute.AI_Agent,
      pageId: YakitRoute.AI_Agent,
    })
    await vi.advanceTimersByTimeAsync(0)
    const { store, rawData } = controller.ensureSession(id)
    store.getState().updateState({ execute: true, initLoading: false, grpcLoadMoreLoading: false })
    const emit = (data: object, IsSync = false) =>
      controller.handleGrpcOutputEvent(id, {
        Type: 'model_context',
        Content: new TextEncoder().encode(JSON.stringify(data)),
        IsSync,
      } as AIOutputEvent)
    return { controller, token, store, rawData, emit }
  }

  it('only accepts the live manual acknowledgement for the same model and token count', async () => {
    const { controller, token, emit } = await start()
    const saved = vi.fn()
    const pending = controller.saveModelThreshold(id, 'current', 250000).then(saved)
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('send-ai-re-act', token, {
      IsConfigHotpatch: true,
      HotpatchType: 'RuntimeContextSizeLimit',
      Params: { ModelContextKey: 'current', RuntimeContextSizeLimit: 250000 },
    })
    const ack = { context_key: 'current', threshold_tokens: 250000, change: { reason: 'manual' } }
    await emit(ack, true)
    await emit({ ...ack, context_key: 'previous' })
    await emit({ ...ack, threshold_tokens: 200000 })
    await emit({ ...ack, change: { reason: 'auto' } })
    expect(saved).not.toHaveBeenCalled()
    await emit(ack)
    await pending
    expect(saved).toHaveBeenCalledTimes(1)
  })

  it('rejects a failed edit or timeout without closing the running session', async () => {
    const { controller, emit } = await start()
    const rejected = expect(controller.saveModelThreshold(id, 'current', 250000)).rejects.toThrow('changed')
    await emit({ error: 'changed' })
    await rejected
    const timeout = expect(controller.saveModelThreshold(id, 'current', 250000)).rejects.toThrow('timed out')
    await vi.advanceTimersByTimeAsync(15001)
    await timeout
    expect(controller.getSessionExecute(id)).toBe(true)
  })

  it('clears stale approvals and rejects pending edits on disconnect, keeping completed tasks completed', async () => {
    const { controller, store, rawData } = await start()
    store.getState().updateCurrentChatStatus({ status: AITaskStatus.success })
    store.getState().updateState({ currentReviewDetail: { token: 'old', renderNum: 2 } })
    rawData.contents.set('old', { id: 'old' } as any)
    const rejected = expect(controller.saveModelThreshold(id, 'current', 250000)).rejects.toThrow('closed')
    const ending = controller.handleSessionEnd(id)
    expect(store.getState().currentReviewDetail.token).toBe('')
    expect(rawData.contents.has('old')).toBe(false)
    await rejected
    await ending
    expect(store.getState().currentChatStatus.status).toBe(AITaskStatus.success)
  })
})
