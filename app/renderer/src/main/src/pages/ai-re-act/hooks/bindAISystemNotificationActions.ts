import { YakitRoute } from '@/enums/yakitRoute'
import emiter from '@/utils/eventBus/eventBus'
import {
  dismissOSNotification,
  setOSNotificationActionHandler,
  type OSNotificationActionPayload,
} from '@/utils/osNotification'

type ReviewActionEngine = {
  respondCurrentReview: (sessionId: string, suggestion: 'continue' | 'cancel', reviewId?: string) => boolean
  closeChatReview: (sessionId: string, reviewToken: string) => boolean
}

const createActionDedupe = () => {
  let lastKey = ''
  let lastAt = 0
  return {
    shouldSkip(key: string) {
      const now = Date.now()
      if (key === lastKey && now - lastAt < 2000) return true
      lastKey = key
      lastAt = now
      return false
    },
    reset() {
      lastKey = ''
      lastAt = 0
    },
  }
}

const actionDedupe = createActionDedupe()

export const handleOSNotificationAction = (engine: ReviewActionEngine, payload: OSNotificationActionPayload) => {
  if (!payload.sessionId) return
  if (payload.actionId === 'open') {
    // 交给已有的 AI 页签路由定位会话。点击通知正文不会提交审核。
    emiter.emit(
      'openPage',
      JSON.stringify({
        route: YakitRoute.AI_Agent,
        params: { aiAgentPageInfo: { session: { SessionID: payload.sessionId } } },
      }),
    )
    return
  }
  // Windows 可能重复派发同一次审批操作。点击通知正文的跳转不参与操作去重。
  const key = `${payload.sessionId}:${payload.reviewId || ''}:${payload.actionId}`
  if (actionDedupe.shouldSkip(key)) return
  if (payload.actionId === 'continue' || payload.actionId === 'cancel') {
    const ok = engine.respondCurrentReview(payload.sessionId, payload.actionId, payload.reviewId)
    if (!ok) dismissOSNotification({ sessionId: payload.sessionId, reviewId: payload.reviewId })
    return
  }
  if (payload.actionId === 'close' && payload.reviewId) {
    const ok = engine.closeChatReview(payload.sessionId, payload.reviewId)
    if (!ok) dismissOSNotification({ sessionId: payload.sessionId, reviewId: payload.reviewId })
    return
  }
  if (payload.actionId === 'dismiss') {
    dismissOSNotification({ sessionId: payload.sessionId, reviewId: payload.reviewId })
  }
}

export const bindAISystemNotificationActions = (engine: ReviewActionEngine) => {
  setOSNotificationActionHandler((payload) => handleOSNotificationAction(engine, payload))
}

export const osNotificationActionTest = {
  resetDedupe: () => actionDedupe.reset(),
}
