import i18n from '@/i18n/i18n'
import { showOSNotification } from '@/utils/osNotification'
import { isAIAgentWorkspaceSource } from './grpcApi'
import { AIChatQSDataTypeEnum, type AIChatQSData } from './aiRender'

const tAgent = i18n.getFixedT(null, 'aiAgent')
const MAX_BODY = 180
const MAX_TITLE = 80
const IMAGE_MARKUP = /!\[[^\]]*\]\([^)]*\)|<img\b[^>]*>/i

export type AISystemNotificationKind = 'complete' | 'needUser' | 'error'

const AUDIT_REVIEW_TYPES = new Set([
  AIChatQSDataTypeEnum.TOOL_USE_REVIEW_REQUIRE,
  AIChatQSDataTypeEnum.PLAN_REVIEW_REQUIRE,
  AIChatQSDataTypeEnum.EXEC_AIFORGE_REVIEW_REQUIRE,
])

type NotifyOptions = {
  title?: string
  body?: string
  question?: AIChatQSData | string
  actions?: { id: string; text: string }[]
  sessionId?: string
  reviewId?: string
}

type ChatNotifySource = {
  store?: {
    getState: () => {
      currentChatStatus?: { questionID?: string }
      currentReviewDetail?: { token?: string }
    }
  }
  rawData?: { contents: Map<string, AIChatQSData> }
  body?: string
  source?: string
  request?: { Source?: string }
  sessionId?: string
  reviewId?: string
}

const questionMarkdown = (question?: AIChatQSData | string) => {
  if (typeof question === 'string') return question
  if (!question || question.type !== AIChatQSDataTypeEnum.QUESTION) return ''
  const extra = question.extraValue as { showQS?: unknown } | undefined
  return typeof extra?.showQS === 'string' && extra.showQS.trim() ? extra.showQS : question.data
}

export const formatAISystemNotificationTitle = (question?: AIChatQSData | string, fallback = '') => {
  const raw = questionMarkdown(question)
  if (typeof raw !== 'string' || !raw.trim()) return fallback
  const hasImage = IMAGE_MARKUP.test(raw)
  const text = raw
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<img\b[^>]*>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (text) return text.slice(0, MAX_TITLE)
  if (hasImage) return tAgent('AISystemNotification.imageTitle')
  return fallback
}

const clipNoticeText = (value: string, max: number) => value.replace(/\s+/g, ' ').trim().slice(0, max)

const textField = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** 审核通知展示工具名/计划名，避免只看到「继续」和「需要你回答」 */
const formatAuditReviewNotice = (review: AIChatQSData) => {
  if (review.type === AIChatQSDataTypeEnum.TOOL_USE_REVIEW_REQUIRE) {
    const data = review.data as { tool?: string; reason?: string; tool_description?: string }
    const tool = textField(data.tool)
    const detail = textField(data.reason) || textField(data.tool_description)
    const kind = tAgent('AIReActChatReview.toolCall')
    return {
      title: clipNoticeText(tool || kind, MAX_TITLE),
      body: clipNoticeText(detail ? `${kind}：${detail}` : kind, MAX_BODY),
    }
  }
  if (
    review.type === AIChatQSDataTypeEnum.PLAN_REVIEW_REQUIRE ||
    review.type === AIChatQSDataTypeEnum.DETACHED_PLAN_REQUIRE
  ) {
    const root = (review.data as { plans?: { root_task?: { name?: string; goal?: string } } })?.plans?.root_task
    const name = textField(root?.name)
    const goal = textField(root?.goal)
    const kind = tAgent('AIReActChatReview.planReview')
    return {
      title: clipNoticeText(name || kind, MAX_TITLE),
      body: clipNoticeText(goal ? `${kind}：${goal}` : kind, MAX_BODY),
    }
  }
  if (review.type === AIChatQSDataTypeEnum.EXEC_AIFORGE_REVIEW_REQUIRE) {
    const data = review.data as { forge_verbose_name?: string; forge_name?: string; forge_desc?: string }
    const name = textField(data.forge_verbose_name) || textField(data.forge_name)
    const desc = textField(data.forge_desc)
    const kind = tAgent('AIReActChatReview.startApp')
    return {
      title: clipNoticeText(name || kind, MAX_TITLE),
      body: clipNoticeText(desc ? `${kind}：${desc}` : kind, MAX_BODY),
    }
  }
  return undefined
}

/** 仅 AI Agent 会话弹系统通知；知识库 / History / Fuzzer 等来源不弹 */
const shouldNotifyAgentSession = (source?: ChatNotifySource) => {
  const value = source?.source ?? source?.request?.Source
  if (value == null) return true
  return isAIAgentWorkspaceSource(value)
}

const getCurrentReview = (source?: ChatNotifySource) => {
  const reviewId = source?.store?.getState()?.currentReviewDetail?.token
  return reviewId ? source?.rawData?.contents.get(reviewId) : undefined
}

const resolveAuditReviewActions = (source?: ChatNotifySource, review?: AIChatQSData) => {
  if (!review || !AUDIT_REVIEW_TYPES.has(review.type)) return undefined
  const selectors = (review.data as { selectors?: { value?: string }[] } | undefined)?.selectors
  if (!Array.isArray(selectors) || !selectors.some((item) => item?.value === 'continue')) return undefined
  if (!source?.sessionId) return undefined
  const actions = [{ id: 'continue', text: tAgent('AISystemNotification.runNow') }]
  if (selectors.some((item) => item?.value === 'cancel')) {
    actions.push({ id: 'cancel', text: tAgent('AISystemNotification.rejectRun') })
  } else if (selectors.some((item) => item?.value === 'close')) {
    actions.push({ id: 'close', text: tAgent('AISystemNotification.closeReview') })
  } else {
    actions.push({ id: 'dismiss', text: tAgent('AISystemNotification.dismissToast') })
  }
  return {
    sessionId: source.sessionId,
    reviewId: review.id,
    actions,
    ...formatAuditReviewNotice(review),
  }
}

export const notifyAISystem = (kind: AISystemNotificationKind, options?: string | NotifyOptions) => {
  const parsed: NotifyOptions = typeof options === 'string' ? { body: options } : options || {}
  const extra = typeof parsed.body === 'string' ? parsed.body.trim() : ''
  const kindText = tAgent(`AISystemNotification.${kind}`)
  const customTitle = typeof parsed.title === 'string' ? parsed.title.trim() : ''
  showOSNotification({
    title: customTitle || formatAISystemNotificationTitle(parsed.question, tAgent('AISystemNotification.title')),
    body: extra ? (customTitle ? extra : `${kindText}: ${extra}`).slice(0, MAX_BODY) : kindText,
    urgency: kind === 'error' ? 'critical' : 'normal',
    actions: parsed.actions,
    sessionId: parsed.sessionId,
    reviewId: parsed.reviewId,
  })
}

const STATUS_TOAST_DEDUPE_MS = 2000

const createStatusToastDedupe = () => {
  const lastAtByKey = new Map<string, number>()
  return {
    shouldSkip(kind: AISystemNotificationKind, sessionId: string, questionId?: string) {
      const key = `${sessionId}:${questionId || ''}:${kind}`
      const now = Date.now()
      for (const [item, at] of lastAtByKey) {
        if (now - at >= STATUS_TOAST_DEDUPE_MS) lastAtByKey.delete(item)
      }
      const lastAt = lastAtByKey.get(key)
      if (lastAt != null && now - lastAt < STATUS_TOAST_DEDUPE_MS) return true
      lastAtByKey.set(key, now)
      return false
    },
    reset() {
      lastAtByKey.clear()
    },
  }
}

const statusToastDedupe = createStatusToastDedupe()

export const notifyAISystemFromChat = (kind: AISystemNotificationKind, source?: ChatNotifySource) => {
  if (!shouldNotifyAgentSession(source)) return
  const questionID = source?.store?.getState().currentChatStatus?.questionID
  const question = questionID ? source?.rawData?.contents.get(questionID) : undefined
  const explicitReviewId = kind === 'needUser' ? source?.reviewId : undefined
  const review = kind === 'needUser' ? getCurrentReview(source) : undefined
  const reviewMatchesExplicit = !explicitReviewId || !review || review.id === explicitReviewId
  const matchedReview = reviewMatchesExplicit ? review : undefined
  const audit = kind === 'needUser' ? resolveAuditReviewActions(source, matchedReview) : undefined
  const notice = matchedReview ? formatAuditReviewNotice(matchedReview) : undefined
  if ((kind === 'complete' || kind === 'error') && source?.sessionId) {
    if (statusToastDedupe.shouldSkip(kind, source.sessionId, questionID)) return
  }
  notifyAISystem(kind, {
    title: audit?.title || notice?.title,
    body: audit?.body ?? notice?.body ?? source?.body,
    question,
    actions: audit?.actions,
    sessionId: audit?.sessionId || source?.sessionId,
    reviewId: kind === 'needUser' ? explicitReviewId || audit?.reviewId || review?.id : undefined,
  })
}

export const aiSystemNotificationTest = {
  resetStatusToastDedupe: () => statusToastDedupe.reset(),
}

export const notifyAIRunStatus = (status: string, source?: ChatNotifySource) => {
  if (status === 'completed') notifyAISystemFromChat('complete', source)
  else if (status === 'aborted') notifyAISystemFromChat('error', source)
}
