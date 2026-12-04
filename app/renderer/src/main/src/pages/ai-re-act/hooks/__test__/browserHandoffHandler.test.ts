import { describe, expect, it } from 'vitest'
import { AIChatQSDataTypeEnum } from '../aiRender'
import { aiSingleItemDataHandlers } from '../grpcStreamHandler/aiSingleItem'
import { makeGrpcJsonRes, makeHandlerRequest } from './fixtures'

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
        dataUrl: 'data:image/png;base64,must-not-be-persisted',
      }),
    })

    await aiSingleItemDataHandlers.browser_handoff(request)
    const created = request.rawData.contents.get('handoff-1')
    expect(created?.type).toBe(AIChatQSDataTypeEnum.UI_QUESTION)
    expect(created?.data).toMatchObject({
      request: { mode: 'blocking', state: 'pending', id: 'handoff-1' },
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
    expect(completed?.data).toMatchObject({ request: { state: 'submitted' } })
    expect(completed?.stageSettled).toBe(true)
    expect(request.store.getState().questionPanelTokens).toEqual([])

    await aiSingleItemDataHandlers.browser_handoff(request)
    expect(request.rawData.contents.get('handoff-1')?.data).toMatchObject({ request: { state: 'submitted' } })
    expect(request.store.getState().questionPanelTokens).toEqual([])
  })
})
