import { describe, expect, it, vi } from 'vitest'
import { AIChatQSDataTypeEnum } from '../aiRender'
import { aiSingleItemDataHandlers } from '../grpcStreamHandler/aiSingleItem'
import { makeGrpcJsonRes, makeHandlerRequest } from './fixtures'

vi.mock('../persist/contentPersistHelper', () => ({
  persistGetSessionContent: vi.fn().mockResolvedValue(undefined),
  persistIndependentItem: vi.fn().mockResolvedValue(undefined),
}))

describe('browser handoff event', () => {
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
            prompt: 'login.example.test · AIBrowserHandoffCard.scanPrompt',
          },
        ],
      },
      browserHandoff: { reason: 'qr_code', deviceId: 'device-a' },
    })
    expect(JSON.stringify(created)).not.toContain('data:image')
    expect(request.store.getState().questionPanelTokens).toEqual(['handoff-1'])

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
    const completed = request.rawData.contents.get('handoff-1')
    expect(completed?.data).toMatchObject({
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
            prompt: 'accounts.example.test:8443 · AIBrowserHandoffCard.confirmPrompt',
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
