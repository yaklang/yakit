import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AIChatQSDataTypeEnum, type AIChatQSData } from '../aiRender'
import { aiSingleItemDataHandlers } from '../grpcStreamHandler/aiSingleItem'
import aiChatPersistStore from '../persist/aiChatPersistStore'
import { drainSessionContentWrites } from '../persist/contentPersistHelper'
import { showOSNotification, dismissOSNotification } from '@/utils/osNotification'

import { makeGrpcJsonRes, makeHandlerRequest } from './fixtures'

vi.mock('@/utils/osNotification', () => ({ showOSNotification: vi.fn(), dismissOSNotification: vi.fn() }))

vi.mock('../persist/aiChatPersistStore', () => ({
  default: { getSessionContent: vi.fn(), setSessionContent: vi.fn() },
}))

describe('browser handoff event', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const records = new Map<string, AIChatQSData>()
    const key = (sessionId: string, token: string) => JSON.stringify([sessionId, token])
    vi.mocked(aiChatPersistStore.getSessionContent).mockImplementation(async (sessionId, token) =>
      records.get(key(sessionId, token)),
    )
    vi.mocked(aiChatPersistStore.setSessionContent).mockImplementation(async (sessionId, token, update) => {
      const recordKey = key(sessionId, token)
      const saved = structuredClone(update(records.get(recordKey)))
      records.set(recordKey, saved)
      return saved
    })
  })

  it('queues a blocking clarification and closes the same question on resolution', async () => {
    const request = makeHandlerRequest({
      res: makeGrpcJsonRes('browser_handoff', {
        handoffId: 'handoff-1',
        deviceId: 'device-a',
        reason: 'qr_code',
        state: 'waiting_for_user',
        tabId: 7,
        frameId: 0,
        title: 'Sign in',
        origin: 'https://login.example.test',
        dataUrl: 'data:image/png;base64,must-not-be-persisted',
      }),
    })

    await aiSingleItemDataHandlers.browser_handoff(request)
    await aiSingleItemDataHandlers.browser_handoff(request)
    expect(showOSNotification).toHaveBeenCalledOnce()
    expect(showOSNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: request.sessionId,
        reviewId: 'handoff-1',
        body: expect.stringContaining('AIBrowserHandoffCard.login'),
      }),
    )
    const created = request.rawData.contents.get('handoff-1')
    expect(created?.type).toBe(AIChatQSDataTypeEnum.UI_QUESTION)
    expect(created?.data).toMatchObject({
      request: {
        mode: 'blocking',
        state: 'pending',
        id: 'handoff-1',
        questions: [
          {
            id: 'handoff-1',
            title: 'AIBrowserHandoffCard.login',
            prompt: 'Sign in · login.example.test · AIBrowserHandoffCard.scanPrompt',
          },
        ],
      },
      browserHandoff: { reason: 'qr_code', deviceId: 'device-a' },
    })
    expect(JSON.stringify(created)).not.toContain('data:image')
    expect(request.store.getState().questionPanelTokens).toEqual(['handoff-1'])
    await drainSessionContentWrites(request.sessionId)
    const saved = await aiChatPersistStore.getSessionContent(request.sessionId, 'handoff-1')
    expect(saved?.data).toMatchObject({ request: { state: 'pending' } })
    expect(JSON.stringify(saved)).not.toContain('data:image')

    await aiSingleItemDataHandlers.browser_handoff({
      ...request,
      res: makeGrpcJsonRes('browser_handoff', {
        handoffId: 'handoff-1',
        deviceId: 'device-a',
        reason: 'qr_code',
        state: 'completed',
        tabId: 7,
        frameId: 0,
      }),
    })
    expect(dismissOSNotification).toHaveBeenCalledWith({ sessionId: request.sessionId, reviewId: 'handoff-1' })
    const completed = request.rawData.contents.get('handoff-1')
    expect(completed?.data).toMatchObject({
      browserHandoff: { title: 'Sign in' },
      request: {
        state: 'submitted',
        answers: [{ questionId: 'handoff-1', selected: ['completed'], text: '' }],
      },
    })
    expect(completed?.stageSettled).toBe(true)
    expect(request.store.getState().questionPanelTokens).toEqual([])

    await aiSingleItemDataHandlers.browser_handoff(request)
    expect(request.rawData.contents.get('handoff-1')?.data).toMatchObject({ request: { state: 'submitted' } })
    expect(request.store.getState().questionPanelTokens).toEqual([])

    await drainSessionContentWrites(request.sessionId)
    await expect(aiChatPersistStore.getSessionContent(request.sessionId, 'handoff-1')).resolves.toEqual(completed)
    request.rawData.contents.delete('handoff-1')
    await aiSingleItemDataHandlers.browser_handoff(request)
    expect(request.rawData.contents.has('handoff-1')).toBe(false)
    expect(request.store.getState().questionPanelTokens).toEqual([])
  })

  it.each([
    { reason: 'captcha', message: 'Enter the verification code', title: 'verification' },
    { reason: 'captcha', message: '请完成滑块验证', title: 'slider' },
    { reason: 'captcha', message: 'Complete the slider challenge', title: 'slider' },
    { reason: 'mfa', message: 'MFA required', title: 'actionRequired' },
    { reason: 'device_confirmation', message: 'Confirm this device', title: 'actionRequired' },
    { reason: 'other', message: 'Please confirm', title: 'actionRequired' },
  ])('uses the $title question for $reason ($message)', async ({ reason, message, title }) => {
    const request = makeHandlerRequest({
      res: makeGrpcJsonRes('browser_handoff', {
        handoffId: 'handoff-verification',
        deviceId: 'device-a',
        state: 'waiting_for_user',
        reason,
        message,
        url: 'https://accounts.example.test:8443/check',
      }),
    })

    await aiSingleItemDataHandlers.browser_handoff(request)

    expect(request.rawData.contents.get('handoff-verification')?.data).toMatchObject({
      request: {
        questions: [
          {
            title: 'AIBrowserHandoffCard.' + title,
            prompt: 'accounts.example.test:8443 · ' + message,
          },
        ],
      },
    })
  })

  it('retains the prompt when the page URL cannot be parsed and leaves cancelled questions unanswered', async () => {
    const request = makeHandlerRequest({
      res: makeGrpcJsonRes('browser_handoff', {
        handoffId: 'handoff-cancelled',
        deviceId: 'device-a',
        state: 'cancelled',
        reason: 'other',
        url: 'invalid-page-url',
      }),
    })

    await aiSingleItemDataHandlers.browser_handoff(request)

    expect(request.rawData.contents.get('handoff-cancelled')?.data).toMatchObject({
      request: {
        state: 'cancelled',
        questions: [{ prompt: 'AIBrowserHandoffCard.confirmPrompt' }],
        answers: undefined,
      },
    })
    expect(request.store.getState().questionPanelTokens).toEqual([])
  })
})
