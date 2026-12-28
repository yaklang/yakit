import type { AIMessageHandler, AIMessageHandlerParams } from '../type'
import type { AIAgentGrpcApi } from '../grpcApi'
import { Uint8ArrayToString } from '@/utils/str'
import { genBaseAIChatData, generateTaskNodeDataID } from '../utils'
import { AIChatQSDataTypeEnum, type AIChatQSData, type AIToolImageReference, type AIToolResult } from '../aiRender'
import cloneDeep from 'lodash/cloneDeep'
import { DefaultAIToolResult, DefaultToolResultSummary } from '../defaultConstant'
import { persistToolResultIfTerminal, upsertSessionContent } from '../persist/contentPersistHelper'
import { ensureContentInMemory } from '../persist/ensureContentInMemory'

/**
 * 工具卡片首次上树用 dispatchStreamingNode；已在 items 里则只 bump renderNum。
 * 全文件此前只调 incrementNodeVersion，未挂树时 UI 永远不出现。
 */
export const ensureToolResultOnUI = (
  requestInfo: Pick<AIMessageHandlerParams, 'res' | 'chatType' | 'store'>,
  toolResult: Extract<AIChatQSData, { type: AIChatQSDataTypeEnum.TOOL_RESULT }>,
) => {
  const { res, chatType, store } = requestInfo
  if (store.getState().items[toolResult.id]) {
    store.getState().incrementNodeVersion(toolResult.id, 'item')
    return
  }
  store.getState().dispatchStreamingNode({
    chatType,
    parentTaskId: toolResult.TaskId,
    node: {
      token: toolResult.id,
      kind: 'item',
      type: toolResult.type,
      isHistory: res.IsSync,
    },
  })
}

const ensureToolResultContent = async (
  requestInfo: AIMessageHandlerParams,
  callToolId: string,
): Promise<Extract<AIChatQSData, { type: AIChatQSDataTypeEnum.TOOL_RESULT }> | undefined> => {
  const item = await ensureContentInMemory(
    requestInfo.sessionId,
    callToolId,
    requestInfo.rawData.contents,
    undefined,
    requestInfo.meta.lifecycle,
  )
  if (!requestInfo.meta.lifecycle.current) return
  if (!item || item.type !== AIChatQSDataTypeEnum.TOOL_RESULT) return undefined
  return item
}

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && !!value

type ToolImageRegistration = {
  callToolId: string
  scope: string
  resourceId: string
  imageId?: string
  originalName?: string
  /** registered 事件携带真实的图片作用域与资源 ID，可覆盖 attached 的内容 ID */
  authoritative?: boolean
}

const registerToolImage = async (requestInfo: AIMessageHandlerParams, registration: ToolImageRegistration) => {
  const { callToolId, scope, resourceId, imageId, originalName } = registration
  const toolResult = await ensureToolResultContent(requestInfo, callToolId)
  const { lifecycle, pendingToolImages } = requestInfo.meta
  if (!lifecycle.current) return

  const images = (toolResult ? toolResult.data.tool.images : pendingToolImages.get(callToolId)) ?? []
  /** attached 事件只有内容 ID，用它作为资源 ID 的条目可被 registered 事件升级 */
  const isContentOnlyReference = (image: AIToolImageReference) => !!image.imageId && image.resourceId === image.imageId
  const existing = images.find((image) => {
    if (image.scope === scope && image.resourceId === resourceId) return true
    if (!imageId) return false
    if (registration.authoritative) return isContentOnlyReference(image) && image.imageId === imageId
    // attached 批次可能晚于 registered 事件到达；同一内容 ID 视为同一张图
    return image.imageId === imageId || image.resourceId === imageId
  })
  if (existing) {
    // attached 事件只有图片内容 ID；registered 事件到达后补全权威的作用域与资源 ID
    if (registration.authoritative && (existing.resourceId !== resourceId || existing.scope !== scope)) {
      existing.resourceId = resourceId
      existing.scope = scope
      if (imageId) existing.imageId = imageId
      if (!existing.originalName && originalName) existing.originalName = originalName
      if (toolResult) {
        if (toolResult.data.type !== 'create') ensureToolResultOnUI(requestInfo, toolResult)
        persistToolResultIfTerminal(requestInfo.sessionId, toolResult, lifecycle)
      }
    }
    return
  }

  const nextImage: AIToolImageReference = {
    sessionId: requestInfo.sessionId,
    scope,
    resourceId,
    originalName,
  }
  if (imageId) nextImage.imageId = imageId
  const registered = [...images, nextImage]
  if (!toolResult) {
    // Older sessions replay image registrations as standalone events, before the tool block.
    pendingToolImages.set(callToolId, registered)
    return
  }

  toolResult.data.tool.images = registered
  if (toolResult.data.type !== 'create') ensureToolResultOnUI(requestInfo, toolResult)
  persistToolResultIfTerminal(requestInfo.sessionId, toolResult, lifecycle)
}

/** 兼容旧引擎的逐图注册事件；PR #5661 起事件级 CallToolID 也会携带工具调用 ID */
export const handleToolImageRegistration = async (
  requestInfo: AIMessageHandlerParams,
  event: {
    scope?: unknown
    observation?: {
      id?: unknown
      image?: {
        id?: unknown
        source?: { tool_call_id?: unknown; original_name?: unknown; original_image_id?: unknown }
      }
    }
  },
) => {
  const { scope, observation } = event
  const resourceId = observation?.id
  const source = observation?.image?.source
  const callToolId = isNonEmptyString(source?.tool_call_id) ? source.tool_call_id : requestInfo.res.CallToolID
  if (!isNonEmptyString(scope) || !isNonEmptyString(resourceId) || !isNonEmptyString(callToolId)) return
  if (source?.original_image_id) return

  await registerToolImage(requestInfo, {
    callToolId,
    scope,
    resourceId,
    imageId: isNonEmptyString(observation?.image?.id) ? observation.image.id : undefined,
    originalName: isNonEmptyString(source?.original_name) ? source.original_name : undefined,
    authoritative: true,
  })
}

type ToolImageAttachedEvent = {
  state: 'attached'
  /** 图片所在的作用域，旧版引擎可能省略 */
  scope?: string
  images?: Array<{
    image_id?: string
    source?: { tool_call_id?: string; original_name?: string; original_image_id?: string }
  }>
}

/** 引擎 main 的批量事件：一次给出某个 Timeline 项的全部图片，逐图按 source.tool_call_id 归属工具调用 */
export const handleToolImageAttachments = async (
  requestInfo: AIMessageHandlerParams,
  event: ToolImageAttachedEvent,
) => {
  const images = Array.isArray(event?.images) ? event.images : []
  // 子 Agent 图片在独立作用域；旧事件省略 scope 时仍用当前会话，避免主会话预览失效
  const scope = isNonEmptyString(event?.scope) ? event.scope : requestInfo.sessionId
  for (const image of images) {
    const imageId = image?.image_id
    const source = image?.source
    if (!isNonEmptyString(imageId) || source?.original_image_id || !isNonEmptyString(source?.tool_call_id)) continue
    await registerToolImage(requestInfo, {
      callToolId: source.tool_call_id,
      scope,
      resourceId: imageId,
      imageId,
      originalName: isNonEmptyString(source?.original_name) ? source.original_name : undefined,
    })
  }
}

const handleToolCallStart: AIMessageHandler = (requestInfo) => {
  const { res, chatType, store, rawData, meta } = requestInfo
  if (res.Type !== 'tool_call_start') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const { call_tool_id, tool, start_time, start_time_ms } = JSON.parse(ipcContent) as AIAgentGrpcApi.AIToolCall
  if (!call_tool_id) {
    requestInfo.pushLog({ level: 'error', message: `${res.Type}数据异常, ${ipcContent}` })
    return
  }

  const toolResult: AIToolResult = {
    ...cloneDeep(DefaultAIToolResult),
    callToolId: call_tool_id,
    toolName: tool?.name || '-',
    verboseName: tool?.verbose_name_i18n,
    mcpToolName: tool?.mcp_tool_name,
    toolDescription: tool?.description || '',
    startTime: start_time || 0,
    startTimeMS: start_time_ms || 0,
  }
  const previous = rawData.contents.get(call_tool_id)
  const images =
    meta.pendingToolImages.get(call_tool_id) ??
    (previous?.type === AIChatQSDataTypeEnum.TOOL_RESULT ? previous.data.tool.images : undefined)
  if (images?.length) toolResult.tool.images = images
  meta.pendingToolImages.delete(call_tool_id)

  rawData.contents.set(call_tool_id, {
    ...genBaseAIChatData(res),
    id: call_tool_id,
    chatType: chatType,
    type: AIChatQSDataTypeEnum.TOOL_RESULT,
    data: toolResult,
    TaskId: generateTaskNodeDataID({
      chatType,
      planID: store.getState().currentChatStatus.questionID,
      taskID: res.TaskId,
      isExist: (key) => rawData.contents.has(key),
    }),
  })
}

const handleToolCallParam: AIMessageHandler = async (requestInfo) => {
  const { res } = requestInfo
  if (res.Type !== 'tool_call_param') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const { call_tool_id, params } = JSON.parse(ipcContent) as AIAgentGrpcApi.AIToolCallParams
  if (!call_tool_id) {
    requestInfo.pushLog({ level: 'error', message: `${res.Type}数据异常, ${ipcContent}` })
    return
  }

  const toolResult = await ensureToolResultContent(requestInfo, call_tool_id)
  if (!requestInfo.meta.lifecycle.current) return
  if (!toolResult) {
    requestInfo.pushLog({
      level: 'error',
      message: `${res.Type}数据(call_tool_id:${call_tool_id}), 没有对应的tool_call_start类型初始化`,
    })
    return
  }

  toolResult.data.tool.reviewParams = cloneDeep(params)
  // 晚到 param（已 result）：刷新已上树卡片；未上树则首次挂树
  if (toolResult.data.type === 'result') ensureToolResultOnUI(requestInfo, toolResult)
  persistToolResultIfTerminal(requestInfo.sessionId, toolResult, requestInfo.meta.lifecycle)
}

const handleToolCallWatcher: AIMessageHandler = async (requestInfo) => {
  const { res, rawData } = requestInfo
  if (res.Type !== 'tool_call_watcher') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const { call_tool_id, id, selectors } = JSON.parse(ipcContent) as AIAgentGrpcApi.AIToolCallWatcher
  if (!call_tool_id || !id || !selectors || !selectors?.length) {
    requestInfo.pushLog({ level: 'error', message: `${res.Type}数据异常, ${ipcContent}` })
    return
  }

  // 先获取工具结果数据，从里面拿到stream的EventUUID
  const toolResult = await ensureToolResultContent(requestInfo, call_tool_id)
  if (!requestInfo.meta.lifecycle.current) return
  if (!toolResult || !toolResult.data.stream.EventUUID) {
    requestInfo.pushLog({
      level: 'error',
      message: `${res.Type}数据(call_tool_id:${call_tool_id}), 没有对应的tool_call_start类型初始化`,
    })
    return
  }
  // 通过上面获取到的EventUUID，获取stream数据
  const toolForStreamData = await ensureContentInMemory(
    requestInfo.sessionId,
    toolResult.data.stream.EventUUID,
    rawData.contents,
    undefined,
    requestInfo.meta.lifecycle,
  )
  if (!requestInfo.meta.lifecycle.current) return
  if (!toolForStreamData || toolForStreamData.type !== AIChatQSDataTypeEnum.STREAM) {
    requestInfo.pushLog({
      level: 'error',
      message: `EventUUID: ${toolResult.data.stream.EventUUID} 的stream数据没有对应的初始化`,
    })
    return
  }
  // 这里是直接使用引用设置的值，所以不需要在使用setContentMap设置回去
  toolForStreamData.data.selectors = {
    callToolId: call_tool_id,
    InteractiveId: id,
    selectors: selectors,
  }

  if (toolResult.data.type === 'stream') {
    // 历史数据-该类型不出发渲染更新
    if (res.IsSync) return
    ensureToolResultOnUI(requestInfo, toolResult)
  }
}

const handleToolCallLogDir: AIMessageHandler = async (requestInfo) => {
  const { res } = requestInfo
  if (res.Type !== 'tool_call_log_dir') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const { call_tool_id, dir_path } = JSON.parse(ipcContent) as AIAgentGrpcApi.AIToolCallDirPath
  if (!call_tool_id) {
    requestInfo.pushLog({ level: 'error', message: `${res.Type}数据异常, ${ipcContent}` })
    return
  }

  const toolResult = await ensureToolResultContent(requestInfo, call_tool_id)
  if (!requestInfo.meta.lifecycle.current) return
  if (!toolResult) {
    requestInfo.pushLog({
      level: 'error',
      message: `${res.Type}数据(call_tool_id:${call_tool_id}), 没有对应的tool_call_start类型初始化`,
    })
    return
  }
  if (toolResult.data.tool.dirPath) {
    requestInfo.pushLog({
      level: 'error',
      message: `${res.Type}数据(call_tool_id:${call_tool_id}), dir_path已存在，不能重复设置`,
    })
    return
  }

  // 这里是直接使用引用设置的值，所以不需要在使用setContentMap设置回去
  toolResult.data.tool.dirPath = dir_path || ''
  if (toolResult.data.tool.status !== 'default') ensureToolResultOnUI(requestInfo, toolResult)
  persistToolResultIfTerminal(requestInfo.sessionId, toolResult, requestInfo.meta.lifecycle)
}

const handleToolExecutionResult: AIMessageHandler = async (requestInfo) => {
  const { res } = requestInfo
  if (res.Type !== 'tool_call_result') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const { call_tool_id, result } = JSON.parse(ipcContent) as { call_tool_id?: string; result?: unknown }
  if (!call_tool_id) {
    requestInfo.pushLog({ level: 'error', message: `${res.Type}数据异常, ${ipcContent}` })
    return
  }

  const toolResult = await ensureToolResultContent(requestInfo, call_tool_id)
  if (!toolResult) {
    requestInfo.pushLog({
      level: 'error',
      message: `${res.Type}数据(call_tool_id:${call_tool_id}), 没有对应的tool_call_start类型初始化`,
    })
    return
  }

  toolResult.data.tool.executionResult = cloneDeep(result)
  if (toolResult.data.type !== 'create') ensureToolResultOnUI(requestInfo, toolResult)
  persistToolResultIfTerminal(requestInfo.sessionId, toolResult)
}

const handleToolCallResult: AIMessageHandler = async (requestInfo) => {
  const { res, meta } = requestInfo
  if (!['tool_call_user_cancel', 'tool_call_done', 'tool_call_error'].includes(res.Type)) return
  const status =
    { tool_call_user_cancel: 'user_cancelled', tool_call_done: 'success', tool_call_error: 'failed' }[res.Type] ||
    'default'
  if (status === 'default') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const { call_tool_id, ...rest } = JSON.parse(ipcContent) as AIAgentGrpcApi.AIToolCall
  if (!call_tool_id) {
    requestInfo.pushLog({ level: 'error', message: `${res.Type}数据异常, ${ipcContent}` })
    return
  }

  const toolResult = await ensureToolResultContent(requestInfo, call_tool_id)
  if (!requestInfo.meta.lifecycle.current) return
  if (!toolResult) {
    requestInfo.pushLog({
      level: 'error',
      message: `${res.Type}数据(call_tool_id:${call_tool_id}), 没有对应的tool_call_start类型初始化`,
    })
    return
  }

  // 下面的设置: 是直接使用引用设置的值，所以不需要在使用setContentMap设置回去
  // 设置工具执行的开始时间、结束时间和持续时间等数据
  toolResult.data.type = 'result'
  toolResult.data.startTime = rest.start_time || 0
  toolResult.data.startTimeMS = rest.start_time_ms || 0
  toolResult.data.endTime = rest.end_time || 0
  toolResult.data.endTimeMS = rest.end_time_ms || 0
  toolResult.data.durationMS = rest.duration_ms || 0
  toolResult.data.durationSeconds = rest.duration_seconds || 0
  toolResult.data.tool.status = status as 'user_cancelled' | 'success' | 'failed' | 'default'
  /** 触发这个函数说明状态一定不是 processing_params */
  toolResult.data.isProcessingParams = false

  // 设置总结内容，没有就设置成获取中，有就使用获取到的内容
  toolResult.data.tool.summary = toolResult.data.tool.summary || DefaultToolResultSummary[status]?.wait || ''
  // 设置执行结果错误数据内容(std_xxx_stderr)
  const errorResult = meta.toolStderrStreamData.get(call_tool_id)
  if (errorResult && errorResult.status === 'end') {
    toolResult.data.tool.execError = errorResult.content
    // error数据先出但未存在对应的工具执行结果，工具结果出现后直接使用并删除map中的缓存数据
    meta.toolStderrStreamData.delete(call_tool_id)
  }

  ensureToolResultOnUI(requestInfo, toolResult)
  upsertSessionContent(requestInfo.sessionId, toolResult.id, toolResult, requestInfo.meta.lifecycle)
}

const handleToolCallSummary: AIMessageHandler = async (requestInfo) => {
  const { res, meta } = requestInfo
  if (res.Type !== 'tool_call_summary') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const { call_tool_id, summary } = JSON.parse(ipcContent) as AIAgentGrpcApi.AIToolCall
  if (!call_tool_id) {
    requestInfo.pushLog({ level: 'error', message: `${res.Type}数据异常, ${ipcContent}` })
    return
  }

  const toolResult = await ensureToolResultContent(requestInfo, call_tool_id)
  if (!requestInfo.meta.lifecycle.current) return
  if (!toolResult) {
    requestInfo.pushLog({
      level: 'error',
      message: `${res.Type}数据(call_tool_id:${call_tool_id}), 没有对应的tool_call_start类型初始化`,
    })
    return
  }

  const statusInfo = toolResult.data.tool.status
  const summaryContent = !summary || summary === 'null' ? '' : summary
  // 下面的设置: 是直接使用引用设置的值，所以不需要在使用setContentMap设置回去
  // 设置总结内容，没有就设置成默认的状态展示内容，有就使用获取到的内容
  toolResult.data.tool.summary =
    statusInfo === 'user_cancelled'
      ? '当前工具调用已被取消，会使用当前输出结果进行后续工作决策'
      : summaryContent || DefaultToolResultSummary[toolResult.data.tool.status]?.result || ''
  // 设置执行结果错误数据内容(std_xxx_stderr)
  const errorResult = meta.toolStderrStreamData.get(call_tool_id)
  if (errorResult && errorResult.status === 'end') {
    toolResult.data.tool.execError = errorResult.content
    // error数据先出但未存在对应的工具执行结果，工具结果出现后直接使用并删除map中的缓存数据
    meta.toolStderrStreamData.delete(call_tool_id)
  }
  if (statusInfo !== 'default') {
    ensureToolResultOnUI(requestInfo, toolResult)
  }
  persistToolResultIfTerminal(requestInfo.sessionId, toolResult, requestInfo.meta.lifecycle)
}

const handleToolCallStatus: AIMessageHandler = async (requestInfo) => {
  const { res } = requestInfo
  if (res.Type !== 'tool_call_status') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const { call_tool_id, status } = JSON.parse(ipcContent) as AIAgentGrpcApi.AIToolCall
  if (!call_tool_id) {
    requestInfo.pushLog({ level: 'error', message: `${res.Type}数据异常, ${ipcContent}` })
    return
  }

  const toolResult = await ensureToolResultContent(requestInfo, call_tool_id)
  if (!requestInfo.meta.lifecycle.current) return
  if (!toolResult) {
    requestInfo.pushLog({
      level: 'error',
      message: `${res.Type}数据(call_tool_id:${call_tool_id}), 没有对应的tool_call_start类型初始化`,
    })
    return
  }

  const isProcessingParams = status === 'processing_params'
  if (toolResult.data.isProcessingParams === isProcessingParams) return

  toolResult.data.isProcessingParams = status === 'processing_params'
  ensureToolResultOnUI(requestInfo, toolResult)
  persistToolResultIfTerminal(requestInfo.sessionId, toolResult, requestInfo.meta.lifecycle)
}

const handleToolCallReason: AIMessageHandler = async (requestInfo) => {
  const { res } = requestInfo
  if (res.Type !== 'tool_call_reason') return

  const ipcContent = Uint8ArrayToString(res.Content) || ''
  const { call_tool_id, reason } = JSON.parse(ipcContent) as AIAgentGrpcApi.AIToolCall
  if (!call_tool_id) {
    requestInfo.pushLog({ level: 'error', message: `${res.Type}数据异常, ${ipcContent}` })
    return
  }

  const toolResult = await ensureToolResultContent(requestInfo, call_tool_id)
  if (!requestInfo.meta.lifecycle.current) return
  if (!toolResult) {
    requestInfo.pushLog({
      level: 'error',
      message: `${res.Type}数据(call_tool_id:${call_tool_id}), 没有对应的tool_call_start类型初始化`,
    })
    return
  }

  toolResult.data.tool.reason = reason || ''
  if (toolResult.data.type !== 'create') ensureToolResultOnUI(requestInfo, toolResult)
  persistToolResultIfTerminal(requestInfo.sessionId, toolResult, requestInfo.meta.lifecycle)
}

export const aiToolResultDataHandlers = {
  tool_call_start: handleToolCallStart,
  tool_call_param: handleToolCallParam,
  tool_call_watcher: handleToolCallWatcher,
  tool_call_log_dir: handleToolCallLogDir,
  tool_call_result: handleToolExecutionResult,
  tool_call_user_cancel: handleToolCallResult,
  tool_call_done: handleToolCallResult,
  tool_call_error: handleToolCallResult,
  tool_call_summary: handleToolCallSummary,
  tool_call_status: handleToolCallStatus,
  tool_call_reason: handleToolCallReason,
} as const
