import { beforeEach, describe, expect, it, vi } from 'vitest'
import { handleOSNotificationAction, osNotificationActionTest } from '../bindAISystemNotificationActions'
import emiter from '@/utils/eventBus/eventBus'
import { YakitRoute } from '@/enums/yakitRoute'
import { dismissOSNotification } from '@/utils/osNotification'

vi.mock('@/utils/osNotification', () => ({
  dismissOSNotification: vi.fn(),
  setOSNotificationActionHandler: vi.fn(),
}))

describe('handleOSNotificationAction', () => {
  const engine = {
    respondCurrentReview: vi.fn(),
    closeChatReview: vi.fn(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    osNotificationActionTest.resetDedupe()
    engine.respondCurrentReview.mockReturnValue(true)
    engine.closeChatReview.mockReturnValue(true)
  })

  it('opens the exact AI conversation without responding to a review', () => {
    const emit = vi.spyOn(emiter, 'emit').mockImplementation(() => {})
    handleOSNotificationAction(engine, { actionId: 'open', sessionId: 's-target' })
    expect(emit).toHaveBeenCalledWith(
      'openPage',
      JSON.stringify({
        route: YakitRoute.AI_Agent,
        params: { aiAgentPageInfo: { session: { SessionID: 's-target' } } },
      }),
    )
    expect(engine.respondCurrentReview).not.toHaveBeenCalled()
    expect(engine.closeChatReview).not.toHaveBeenCalled()
    emit.mockRestore()
  })

  it('routes consecutive notifications for one session without resetting review deduplication', () => {
    const emit = vi.spyOn(emiter, 'emit').mockImplementation(() => {})
    const action = { actionId: 'continue', sessionId: 's1', reviewId: 'rev-1' }
    try {
      handleOSNotificationAction(engine, action)
      handleOSNotificationAction(engine, { actionId: 'open', sessionId: 's1' })
      handleOSNotificationAction(engine, { actionId: 'open', sessionId: 's1' })
      handleOSNotificationAction(engine, action)

      expect(emit).toHaveBeenCalledTimes(2)
      expect(engine.respondCurrentReview).toHaveBeenCalledTimes(1)
    } finally {
      emit.mockRestore()
    }
  })

  it('continues or cancels the current review', () => {
    handleOSNotificationAction(engine, { actionId: 'continue', sessionId: 's1', reviewId: 'rev-1' })
    expect(engine.respondCurrentReview).toHaveBeenCalledWith('s1', 'continue', 'rev-1')
    handleOSNotificationAction(engine, { actionId: 'cancel', sessionId: 's1', reviewId: 'rev-1' })
    expect(engine.respondCurrentReview).toHaveBeenCalledWith('s1', 'cancel', 'rev-1')
  })

  it('closes the in-app review when the toast close button maps to close', () => {
    handleOSNotificationAction(engine, { actionId: 'close', sessionId: 's1', reviewId: 'rev-1' })
    expect(engine.closeChatReview).toHaveBeenCalledWith('s1', 'rev-1')
  })

  it('only dismisses the toast when the extra close button is toast-only', () => {
    handleOSNotificationAction(engine, { actionId: 'dismiss', sessionId: 's1', reviewId: 'rev-1' })
    expect(dismissOSNotification).toHaveBeenCalledWith({ sessionId: 's1', reviewId: 'rev-1' })
    expect(engine.closeChatReview).not.toHaveBeenCalled()
    expect(engine.respondCurrentReview).not.toHaveBeenCalled()
  })

  it('ignores a duplicated Windows toast click within 2s', () => {
    handleOSNotificationAction(engine, { actionId: 'continue', sessionId: 's1', reviewId: 'rev-1' })
    handleOSNotificationAction(engine, { actionId: 'continue', sessionId: 's1', reviewId: 'rev-1' })
    expect(engine.respondCurrentReview).toHaveBeenCalledTimes(1)
  })

  it('dismisses the toast when continue no longer applies', () => {
    engine.respondCurrentReview.mockReturnValue(false)
    handleOSNotificationAction(engine, { actionId: 'continue', sessionId: 's1', reviewId: 'rev-1' })
    expect(dismissOSNotification).toHaveBeenCalledWith({ sessionId: 's1', reviewId: 'rev-1' })
  })
})
