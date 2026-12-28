import type { AIMessageHandler } from '../type'
import { AIInputEventSyncTypeEnum, AITaskStatus, type AIAgentGrpcApi } from '../grpcApi'
import { Uint8ArrayToString } from '@/utils/str'
import { genBaseAIChatData, generateTaskNodeDataID } from '../utils'
import {
  type AIChatQSData,
  AIChatQSDataTypeEnum,
  type BrowserHandoffCardData,
  type ReportFinishCardData,
} from '../aiRender'
import { convertNodeIdToVerbose } from '../defaultConstant'
import cloneDeep from 'lodash/cloneDeep'
import { persistGetSessionContent, persistIndependentItem } from '../persist/contentPersistHelper'
import { browserHandoffQuestion } from '../../interactive-ui/browserHandoff'
import { syncReceivedQuestion } from './aiInteractiveUI'
import { handleToolImageAttachments, handleToolImageRegistration } from './aiToolResult'
import { notifyAISystemFromChat } from '../aiSystemNotification'

const handleThought: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta } = requestInfo
  if (res.Type !== 'thought') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const { thought } = (JSON.parse(ipcContent) as AIAgentGrpcApi.AIChatThought) || {}
  const chatData: AIChatQSData = {
    ...genBaseAIChatData(res),
    chatType: chatType,
    type: AIChatQSDataTypeEnum.THOUGHT,
    data: thought || '',
    TaskId: generateTaskNodeDataID({
      chatType,
      planID: store.getState().currentChatStatus.questionID,
      taskID: res.TaskId,
      isExist: (key) => rawData.contents.has(key),
    }),
  }
  rawData.contents.set(chatData.id, chatData)
  persistIndependentItem(requestInfo.sessionId, chatData, requestInfo.meta.lifecycle)
  store.getState().dispatchStreamingNode({
    chatType: chatType,
    parentTaskId: chatData.TaskId,
    node: {
      token: chatData.id,
      kind: 'item',
      type: chatData.type,
      isHistory: res.IsSync,
    },
  })
}

const handleImageContext: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta, sessionId } = requestInfo
  const data = JSON.parse(Uint8ArrayToString(res.Content) || '{}')
  if (data?.state === 'registered') return handleToolImageRegistration(requestInfo, data)
  if (data?.state === 'attached') return handleToolImageAttachments(requestInfo, data)
  if (data?.state !== 'read' || !['native', 'vision'].includes(data.route) || typeof data.model !== 'string') return
  const model = data.model.trim()
  if (!model) return
  const count =
    typeof data.image_count === 'number' || typeof data.image_count === 'string' ? Number(data.image_count) : NaN
  const imageCount = Number.isSafeInteger(count) && count > 0 ? count : 1
  const item: AIChatQSData = {
    ...genBaseAIChatData(res),
    chatType,
    type: AIChatQSDataTypeEnum.IMAGE_MODEL_READ,
    data: { route: data.route, model, imageCount },
    TaskId: generateTaskNodeDataID({
      chatType,
      planID: store.getState().currentChatStatus.questionID,
      taskID: res.TaskId,
      isExist: (key) => rawData.contents.has(key),
    }),
  }
  rawData.contents.set(item.id, item)
  persistIndependentItem(sessionId, item, meta.lifecycle)
  store.getState().dispatchStreamingNode({
    chatType,
    parentTaskId: item.TaskId,
    node: { token: item.id, kind: 'item', type: item.type, isHistory: res.IsSync },
  })
}

const handleResult: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta } = requestInfo
  if (res.Type !== 'result') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const { result, after_stream } = (JSON.parse(ipcContent) as AIAgentGrpcApi.AIChatResult) || {}
  if (after_stream) return

  const chatData: AIChatQSData = {
    ...genBaseAIChatData(res),
    chatType: chatType,
    type: AIChatQSDataTypeEnum.RESULT,
    data: result || '',
    TaskId: generateTaskNodeDataID({
      chatType,
      planID: store.getState().currentChatStatus.questionID,
      taskID: res.TaskId,
      isExist: (key) => rawData.contents.has(key),
    }),
  }
  rawData.contents.set(chatData.id, chatData)
  persistIndependentItem(requestInfo.sessionId, chatData, requestInfo.meta.lifecycle)
  store.getState().dispatchStreamingNode({
    chatType: chatType,
    parentTaskId: chatData.TaskId,
    node: {
      token: chatData.id,
      kind: 'item',
      type: chatData.type,
      isHistory: res.IsSync,
    },
  })
}

const handleFailReactTask: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta } = requestInfo
  if (res.Type !== 'fail_react_task') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const chatData: AIChatQSData = {
    ...genBaseAIChatData(res),
    chatType: chatType,
    type: AIChatQSDataTypeEnum.FAIL_REACT,
    data: {
      content: ipcContent,
      NodeId: res.NodeId,
      NodeIdVerbose: res.NodeIdVerbose || convertNodeIdToVerbose(res.NodeId),
    },
    TaskId: generateTaskNodeDataID({
      chatType,
      planID: store.getState().currentChatStatus.questionID,
      taskID: res.TaskId,
      isExist: (key) => rawData.contents.has(key),
    }),
  }
  rawData.contents.set(chatData.id, chatData)
  persistIndependentItem(requestInfo.sessionId, chatData, requestInfo.meta.lifecycle)
  store.getState().dispatchStreamingNode({
    chatType: chatType,
    parentTaskId: chatData.TaskId,
    node: {
      token: chatData.id,
      kind: 'item',
      type: chatData.type,
      isHistory: res.IsSync,
    },
  })
  if (!res.IsSync) notifyAISystemFromChat('error', { ...requestInfo, body: ipcContent })
}

const handleToolCallDecision: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta } = requestInfo
  if (res.Type !== 'tool_call_decision') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const data = JSON.parse(ipcContent) as AIAgentGrpcApi.ToolCallDecision
  const i18n = data?.i18n || { zh: data.action, en: data.action }
  const chatData: AIChatQSData = {
    ...genBaseAIChatData(res),
    chatType: chatType,
    type: AIChatQSDataTypeEnum.TOOL_CALL_DECISION,
    data: {
      ...data,
      i18n: {
        Zh: i18n.zh,
        En: i18n.en,
      },
    },
    TaskId: generateTaskNodeDataID({
      chatType,
      planID: store.getState().currentChatStatus.questionID,
      taskID: res.TaskId,
      isExist: (key) => rawData.contents.has(key),
    }),
  }
  rawData.contents.set(chatData.id, chatData)
  persistIndependentItem(requestInfo.sessionId, chatData, requestInfo.meta.lifecycle)
  store.getState().dispatchStreamingNode({
    chatType: chatType,
    parentTaskId: chatData.TaskId,
    node: {
      token: chatData.id,
      kind: 'item',
      type: chatData.type,
      isHistory: res.IsSync,
    },
  })
}

const handleFailPlanAndExecution: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta } = requestInfo
  if (res.Type !== 'fail_plan_and_execution') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const chatData: AIChatQSData = {
    ...genBaseAIChatData(res),
    chatType: chatType,
    type: AIChatQSDataTypeEnum.FAIL_PLAN_AND_EXECUTION,
    data: {
      content: ipcContent,
      NodeId: res.NodeId,
      NodeIdVerbose: res.NodeIdVerbose || convertNodeIdToVerbose(res.NodeId),
    },
    TaskId: generateTaskNodeDataID({
      chatType,
      planID: store.getState().currentChatStatus.questionID,
      taskID: res.TaskId,
      isExist: (key) => rawData.contents.has(key),
    }),
  }
  rawData.contents.set(chatData.id, chatData)
  persistIndependentItem(requestInfo.sessionId, chatData, requestInfo.meta.lifecycle)
  store.getState().dispatchStreamingNode({
    chatType: chatType,
    parentTaskId: chatData.TaskId,
    node: {
      token: chatData.id,
      kind: 'item',
      type: chatData.type,
      isHistory: res.IsSync,
    },
  })
  if (!res.IsSync) notifyAISystemFromChat('error', { ...requestInfo, body: ipcContent })
}

const handleApiRequestFailed: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta } = requestInfo
  if (res.Type !== 'api_request_failed' || res.NodeId !== 'ai_call_failure') return
  // 历史数据无用-不处理
  if (res.IsSync) return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const data = JSON.parse(ipcContent) as AIAgentGrpcApi.AIApiRequestFailedPayload
  const chatData: AIChatQSData = {
    ...genBaseAIChatData(res),
    chatType: chatType,
    type: AIChatQSDataTypeEnum.AI_API_REQUEST_FAILED,
    data,
    TaskId: generateTaskNodeDataID({
      chatType,
      planID: store.getState().currentChatStatus.questionID,
      taskID: res.TaskId,
      isExist: (key) => rawData.contents.has(key),
    }),
  }
  rawData.contents.set(chatData.id, chatData)
  persistIndependentItem(requestInfo.sessionId, chatData, requestInfo.meta.lifecycle)
  store.getState().dispatchStreamingNode({
    chatType: chatType,
    parentTaskId: chatData.TaskId,
    node: {
      token: chatData.id,
      kind: 'item',
      type: chatData.type,
      isHistory: res.IsSync,
    },
  })
  notifyAISystemFromChat('error', { ...requestInfo, body: data.cause || data.error_code })
}

const handleHttpFlowFuzzStatus: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta } = requestInfo
  if (res.Type !== 'http_flow_fuzz_status') return
  // 历史数据无用-不处理
  if (res.IsSync) return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const payload = JSON.parse(ipcContent) as AIAgentGrpcApi.GetHttpFlowFuzzStatus
  const { fuzz_id, runtime_id, reason, status } = payload
  if (!fuzz_id) {
    requestInfo.pushLog({ level: 'error', message: `${res.Type}数据异常: ${ipcContent}` })
    return
  }

  const chatDetail = rawData.contents.get(fuzz_id)

  if (chatDetail && chatDetail.type === AIChatQSDataTypeEnum.HTTP_FLOW_FUZZ_STATUS) {
    chatDetail.data.runtime_id = runtime_id
    chatDetail.data.reason = reason
    chatDetail.data.engine_status = status
    chatDetail.data.progress = status === 'working' ? payload.progress : chatDetail.data.progress
    store.getState().incrementNodeVersion(chatDetail.id, 'item')
    persistIndependentItem(requestInfo.sessionId, chatDetail, requestInfo.meta.lifecycle)
  } else {
    // 引擎结束态没有对应卡片时直接丢弃，保留原行为
    if (status === 'finish') return
    const chatData: AIChatQSData = {
      ...genBaseAIChatData(res),
      id: fuzz_id,
      chatType: chatType,
      type: AIChatQSDataTypeEnum.HTTP_FLOW_FUZZ_STATUS,
      data: {
        fuzz_id,
        runtime_id,
        reason,
        engine_status: status,
        // 仅 `working` 覆盖 progress；其它状态保留上一次（新建时默认 undefined）
        progress: status === 'working' ? payload.progress : undefined,
      },
      TaskId: generateTaskNodeDataID({
        chatType,
        planID: store.getState().currentChatStatus.questionID,
        taskID: res.TaskId,
        isExist: (key) => rawData.contents.has(key),
      }),
    }
    rawData.contents.set(chatData.id, chatData)
    persistIndependentItem(requestInfo.sessionId, chatData, requestInfo.meta.lifecycle)
    store.getState().dispatchStreamingNode({
      chatType: chatType,
      parentTaskId: chatData.TaskId,
      node: {
        token: chatData.id,
        kind: 'item',
        type: chatData.type,
        isHistory: res.IsSync,
      },
    })
  }
}

const handleReportFinish: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta } = requestInfo
  if (res.Type !== 'report_finish' || res.NodeId !== 'report-finish') return

  const ipcContent = Uint8ArrayToString(res.Content) || '{}'

  const parsed = JSON.parse(ipcContent) as AIAgentGrpcApi.ReportFinishPayload
  const report_path = parsed?.report_path ?? ''
  const title = parsed?.title ?? ''
  const content = parsed?.summary_markdown ?? ''

  if (!report_path) {
    requestInfo.pushLog({ level: 'error', message: `${res.Type}数据缺少 report_path` })
    return
  }

  const cardType = AIChatQSDataTypeEnum.REPORT_FINISH
  const nextData: ReportFinishCardData = { reportPath: report_path, title, content }

  const chatData: AIChatQSData = {
    ...genBaseAIChatData(res),
    chatType: chatType,
    type: cardType,
    data: nextData,
    TaskId: generateTaskNodeDataID({
      chatType,
      planID: store.getState().currentChatStatus.questionID,
      taskID: res.TaskId,
      isExist: (key) => rawData.contents.has(key),
    }),
  }
  rawData.contents.set(chatData.id, chatData)
  persistIndependentItem(requestInfo.sessionId, chatData, requestInfo.meta.lifecycle)
  store.getState().dispatchStreamingNode({
    chatType: chatType,
    parentTaskId: chatData.TaskId,
    node: {
      token: chatData.id,
      kind: 'item',
      type: chatData.type,
      isHistory: res.IsSync,
    },
  })
}

const handleBrowserHandoff: AIMessageHandler = async (requestInfo) => {
  const { res, chatType, store, rawData, sessionId, meta } = requestInfo
  if (res.Type !== 'browser_handoff') return
  const payload = JSON.parse(Uint8ArrayToString(res.Content) || '{}') as Partial<BrowserHandoffCardData>
  const states = ['waiting_for_user', 'completed', 'cancelled'] as const
  const reasons = ['qr_code', 'mfa', 'captcha', 'device_confirmation', 'other'] as const
  if (
    !payload.handoffId ||
    !payload.deviceId ||
    !states.includes(payload.state as (typeof states)[number]) ||
    !reasons.includes(payload.reason as (typeof reasons)[number])
  ) {
    requestInfo.pushLog({ level: 'error', message: 'browser_handoff 数据缺少必要字段' })
    return
  }
  const stored = rawData.contents.has(payload.handoffId)
    ? undefined
    : await persistGetSessionContent(sessionId, payload.handoffId)
  if (!meta.lifecycle.current) return
  const existing = rawData.contents.get(payload.handoffId) || stored
  const previous =
    existing?.type === AIChatQSDataTypeEnum.UI_QUESTION
      ? existing.data.browserHandoff
      : existing?.type === AIChatQSDataTypeEnum.BROWSER_HANDOFF
        ? existing.data
        : undefined
  if (previous && previous.state !== 'waiting_for_user' && payload.state === 'waiting_for_user') return

  // Only carry presentation metadata into history. The QR image is loaded by the open question.
  const data: BrowserHandoffCardData = {
    handoffId: payload.handoffId,
    callToolId: payload.callToolId,
    deviceId: payload.deviceId,
    reason: payload.reason as BrowserHandoffCardData['reason'],
    message: payload.message ?? previous?.message,
    state: payload.state as BrowserHandoffCardData['state'],
    requestedAt: payload.requestedAt,
    resolvedAt: payload.resolvedAt,
    tabId: Number(payload.tabId) || 0,
    frameId: Number(payload.frameId) || 0,
    documentId: payload.documentId,
    title: payload.title ?? previous?.title,
    url: payload.url ?? previous?.url,
    origin: payload.origin ?? previous?.origin,
  }

  const chatData = browserHandoffQuestion(
    {
      ...genBaseAIChatData(res),
      id: data.handoffId,
      chatType,
      type: AIChatQSDataTypeEnum.BROWSER_HANDOFF,
      data,
      uiState: existing?.uiState,
      TaskId:
        existing?.TaskId ||
        generateTaskNodeDataID({
          chatType,
          planID: store.getState().currentChatStatus.questionID,
          taskID: res.TaskId,
          isExist: (key) => rawData.contents.has(key),
        }),
    },
    sessionId,
  )
  rawData.contents.set(chatData.id, chatData)
  persistIndependentItem(sessionId, chatData, meta.lifecycle)
  store.getState().dispatchStreamingNode({
    chatType,
    parentTaskId: chatData.TaskId,
    node: {
      token: chatData.id,
      kind: 'item',
      type: chatData.type,
      isHistory: res.IsSync,
    },
  })
  if (existing) store.getState().incrementNodeVersion(chatData.id, 'item')
  syncReceivedQuestion(requestInfo, chatData, existing)
}

const handlePushTask: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta } = requestInfo
  if (res.Type !== 'structured' || res.NodeId !== 'system') return
  // 历史数据和自由对话数据不处理
  if (res.IsSync || chatType === 'reAct') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const data = JSON.parse(ipcContent) || ''
  if (!data || typeof data !== 'object' || data?.type !== 'push_task') return

  const info = data as AIAgentGrpcApi.ChangeTask
  const newPlanTree = cloneDeep(store.getState().currentPlan)
  newPlanTree.task_tree = newPlanTree.task_tree.map((item) => {
    if (item.task_id === info.task.task_id) item.progress = AITaskStatus.inProgress
    return item
  })
  store.getState().updateState({ currentPlan: newPlanTree })

  const currentChat = store.getState().currentChatStatus
  if (!currentChat.questionID || !info.task.task_id) return
  const taskID = `${currentChat.questionID}-${info.task.task_id}`
  const chatDetail = rawData.contents.get(taskID)
  if (chatDetail) {
    requestInfo.pushLog({ level: 'error', message: `${info.task.task_id}-push_task数据已存在` })
    return
  }
  const chatData: AIChatQSData = {
    ...genBaseAIChatData(res),
    id: taskID,
    chatType: 'task',
    type: AIChatQSDataTypeEnum.TASK_NODE_GROUP,
    data: {
      taskId: info.task.task_id,
      taskName: info.task.name,
      goal: info.task.goal,
      status: info.task.task_status || AITaskStatus.inProgress,
      loadingTitle: '',
    },
  }
  rawData.contents.set(chatData.id, chatData)
  meta.currentTaskPlanActiveNode.add(chatData.id)
  persistIndependentItem(requestInfo.sessionId, chatData, requestInfo.meta.lifecycle)
  store.getState().dispatchStreamingNode({
    chatType: chatType,
    node: {
      token: chatData.id,
      kind: 'task',
      type: chatData.type,
      isHistory: res.IsSync,
    },
  })
}

const handlePopTask: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta, sendRequest } = requestInfo
  if (res.Type !== 'structured' || res.NodeId !== 'system') return
  // 历史数据和自由对话数据不处理
  if (res.IsSync || chatType === 'reAct') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const data = JSON.parse(ipcContent) || ''
  if (!data || typeof data !== 'object' || data?.type !== 'pop_task') return

  const info = data as AIAgentGrpcApi.ChangeTask
  const newPlanTree = cloneDeep(store.getState().currentPlan)
  newPlanTree.task_tree = newPlanTree.task_tree.map((item) => {
    if (item.task_id === info.task.task_id) item.progress = info.task.task_status
    return item
  })
  store.getState().updateState({ currentPlan: newPlanTree })

  const currentChat = store.getState().currentChatStatus
  if (!currentChat.questionID || !info.task.task_id) return
  const taskID = `${currentChat.questionID}-${info.task.task_id}`
  const chatDetail = rawData.contents.get(taskID)
  if (!chatDetail || chatDetail.type !== AIChatQSDataTypeEnum.TASK_NODE_GROUP) {
    requestInfo.pushLog({ level: 'error', message: `${info.task.task_id}-pop_task数据不存在` })
    return
  }
  meta.currentTaskPlanActiveNode.delete(chatDetail.id)
  chatDetail.data.status = info.task.task_status
  store.getState().incrementNodeVersion(chatDetail.id, 'task')
  persistIndependentItem(requestInfo.sessionId, chatDetail, requestInfo.meta.lifecycle)
  // 更新任务树状态
  sendRequest && sendRequest({ IsSyncMessage: true, SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_PLAN })
}

/** 单条grpc流数据对应一个独立的UI数据 */
export const aiSingleItemDataHandlers = {
  thought: handleThought,
  image_context: handleImageContext,
  result: handleResult,
  fail_react_task: handleFailReactTask,
  tool_call_decision: handleToolCallDecision,
  fail_plan_and_execution: handleFailPlanAndExecution,
  ai_call_failure: handleApiRequestFailed,
  http_flow_fuzz_status: handleHttpFlowFuzzStatus,
  'report-finish': handleReportFinish,
  browser_handoff: handleBrowserHandoff,
  push_task: handlePushTask,
  pop_task: handlePopTask,
} as const
