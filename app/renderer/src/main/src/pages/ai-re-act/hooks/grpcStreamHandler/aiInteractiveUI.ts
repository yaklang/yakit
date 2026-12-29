import type { AIMessageHandler, AIMessageHandlerParams } from '../type'
import { AIChatQSDataTypeEnum, type AIChatQSData } from '../aiRender'
import { Uint8ArrayToString } from '@/utils/str'
import { genBaseAIChatData } from '../utils'
import {
  deletePersistedContent,
  persistGetSessionContent,
  persistIndependentItem,
} from '../persist/contentPersistHelper'
import { getUIDraft } from '../persist/uiDraftStore'
import type { QuestionRequest, UISubmission } from '../../interactive-ui/types'
import { isQueuedQuestion, syncQuestionPanel } from '../../interactive-ui/questionPanel'
import { upsertTaskClarificationFromRequest } from '../clarificationSnapshotHelper'
import { notifyAISystemFromChat } from '../aiSystemNotification'
import { dismissOSNotification } from '@/utils/osNotification'

const acceptedQuestions = new WeakMap<object, Map<string, UISubmission>>()
async function recordQuestionSubmission(info: AIMessageHandlerParams, receipt?: UISubmission) {
  if (receipt?.source !== 'questionnaire' || !receipt.requestId) return
  let cache = acceptedQuestions.get(info.rawData.contents)
  if (!cache) {
    cache = new Map()
    acceptedQuestions.set(info.rawData.contents, cache)
  }
  cache.set(receipt.requestId, receipt)
  const token = `ui-question:${receipt.requestId}`
  const previous = info.rawData.contents.get(token) || (await persistGetSessionContent(info.sessionId, token))
  if (!info.meta.lifecycle.current || previous?.type !== AIChatQSDataTypeEnum.UI_QUESTION) return
  previous.data.request = {
    ...previous.data.request,
    state: 'submitted',
    resolution: undefined,
    resolveReason: undefined,
    touched: true,
    deadline: undefined,
    answers: receipt.answers,
    values: receipt.values,
  }
  info.rawData.contents.set(token, previous)
  persistIndependentItem(info.sessionId, previous, info.meta.lifecycle)
  info.store.getState().incrementNodeVersion(token, 'item')
  syncQuestionPanel(info.store, previous)
  upsertTaskClarificationFromRequest(info.rawData, info.store, previous.data.request, {
    timestamp: info.res.Timestamp,
  })
  dismissOSNotification({ sessionId: info.sessionId, reviewId: token })
}

const handleInteractiveUI: AIMessageHandler = async (info) => {
  const { res, rawData, store, sessionId } = info
  const payload = JSON.parse(Uint8ArrayToString(res.Content))
  const isQuestion = res.Type === 'ui_question'
  const id = isQuestion ? `ui-question:${payload.id}` : payload.taskId || `ui-message:${payload.id}`
  if (!payload.id) return
  if (!isQuestion) {
    await recordQuestionSubmission(info, payload.metadata)
    if (payload.metadata?.source === 'questionnaire') {
      const taskId = payload.taskId
      if (typeof taskId === 'string' && taskId) {
        const previousMessage = rawData.contents.get(taskId)
        rawData.contents.set(taskId, {
          ...(previousMessage || genBaseAIChatData(res)),
          id: taskId,
          chatType: 'reAct',
          type: AIChatQSDataTypeEnum.QUESTION,
          data: (previousMessage?.type === AIChatQSDataTypeEnum.QUESTION
            ? previousMessage.data
            : payload.text) as string,
          interactionMetadata: payload.metadata,
        })
        // dequeue 可能先把 taskId 当成普通用户问题上屏；metadata 到达后收回气泡，保留 contents 供后续出队识别。
        const posted = store.getState().items[taskId]
        if (posted) {
          store.getState().deleteElementNode({
            token: taskId,
            kind: 'item',
            chatType: 'reAct',
            onDelContent: (token) => {
              deletePersistedContent(sessionId, token, info.meta.lifecycle)
            },
          })
        }
      }
      return
    }
  }
  const previous = rawData.contents.get(id) || (await persistGetSessionContent(sessionId, id))
  if (!info.meta.lifecycle.current) return
  // History is paginated backwards. Do not replace a newer snapshot with an older one.
  if (previous && (previous as AIChatQSData & { uiEventId?: number }).uiEventId! >= res.ID) return
  const accepted = isQuestion ? acceptedQuestions.get(rawData.contents)?.get(payload.id) : undefined
  const previousRequest = previous?.type === AIChatQSDataTypeEnum.UI_QUESTION ? previous.data.request : undefined
  const request: QuestionRequest =
    accepted || previousRequest?.state === 'submitted'
      ? {
          ...payload,
          state: 'submitted',
          resolution: undefined,
          resolveReason: undefined,
          touched: true,
          deadline: undefined,
          answers: accepted?.answers || previousRequest?.answers,
          values: accepted?.values || previousRequest?.values,
        }
      : payload
  const item: AIChatQSData & { uiEventId: number } = {
    ...genBaseAIChatData(res),
    id,
    chatType: 'reAct',
    uiEventId: res.ID,
    uiState: previous?.uiState ?? getUIDraft(sessionId, id),
    ...(isQuestion
      ? { type: AIChatQSDataTypeEnum.UI_QUESTION, data: { request, sessionId } }
      : { type: AIChatQSDataTypeEnum.QUESTION, data: payload.text as string, interactionMetadata: payload.metadata }),
  }
  rawData.contents.set(id, item)
  persistIndependentItem(sessionId, item, info.meta.lifecycle)
  store.getState().dispatchStreamingNode({
    chatType: 'reAct',
    node: { token: id, kind: 'item', type: item.type, isHistory: res.IsSync },
  })
  if (previous) store.getState().incrementNodeVersion(id, 'item')
  if (item.type === AIChatQSDataTypeEnum.UI_QUESTION) {
    syncQuestionPanel(store, item)
    upsertTaskClarificationFromRequest(rawData, store, item.data.request, {
      timestamp: res.Timestamp,
    })
    if (res.IsSync) return
    if (isQueuedQuestion(item)) {
      if (!previous) notifyAISystemFromChat('needUser', { ...info, reviewId: id })
      return
    }
    dismissOSNotification({ sessionId, reviewId: id })
  }
}

export const aiInteractiveUIHandlers: Record<string, AIMessageHandler> = {
  ui_question: handleInteractiveUI,
  user_message: handleInteractiveUI,
}
