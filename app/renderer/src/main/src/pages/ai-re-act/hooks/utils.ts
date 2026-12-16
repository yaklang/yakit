/**
 * chat 对话数据相关处理工具
 */
import type { AIAgentSetting } from '@/pages/ai-agent/aiAgentType'
import { type AITaskInfoProps, type TodoListCardData, type ChatListRenderType, AIChatQSDataTypeEnum } from './aiRender'
import { AITaskStatus, type AIAgentGrpcApi, type AIOutputEvent } from './grpcApi'
import { AIToDoListStatusEnum } from '@/pages/ai-agent/defaultConstant'
import { v4 as uuidv4 } from 'uuid'
import { aiAgentLogEmitter } from './AIAgentLogEmitter'
import cloneDeep from 'lodash/cloneDeep'
import { DefaultTaskPlanEndGate } from './defaultConstant'
import type { ChatMultiSessionController } from './ChatMultiSessionController'
import { persistIndependentItem } from './persist/contentPersistHelper'
import { notifyAIRunStatus } from './aiSystemNotification'
import type { AIAgentChatMetaData } from '@/pages/ai-agent/type/aiChat'
import { freezeRunningSubForgeRuns } from './grpcStreamHandler/subForgeTaskTree'

/**
 * 任务节点内的数据生成任务节点ID
 * @param isExist 生成的任务节点是否已经存在，不存在则不是任务节点数据，归为默认节点内的数据
 */
export const generateTaskNodeDataID = (params: {
  chatType: ChatListRenderType
  planID?: string
  taskID: AIOutputEvent['TaskId']
  isExist: (key: string) => boolean
}) => {
  const { chatType, planID, taskID, isExist } = params
  const taskKey = planID ? `${planID}-${taskID}` : undefined

  if (chatType === 'reAct') {
    if (taskKey && isExist(taskKey)) return taskKey
    return undefined
  } else {
    if (taskKey && isExist(taskKey)) return taskKey
    if (planID) return `${planID}-default`
    return undefined
  }
}

/** 生成AI-UI展示的必须基础数据 */
export const genBaseAIChatData = (info: AIOutputEvent) => {
  return {
    id: uuidv4(),
    AIService: info.AIService,
    AIModelName: info.AIModelName,
    Timestamp: info.Timestamp,
    stageSettled: false as boolean,
  }
}

/**
 * end_plan_and_execution & react_task_status_changed 终态齐套后，才把 pendingStatus 落到 currentChatStatus.status
 * 任一未到则保持 processing（等待中）
 */
export const trySettleTaskPlanEnd = (
  store: ReturnType<ChatMultiSessionController['ensureSession']>['store'],
  meta: AIAgentChatMetaData,
  rawData?: ReturnType<ChatMultiSessionController['ensureSession']>['rawData'],
  request?: { Source?: string },
  sessionId?: string,
) => {
  const gate = meta.taskPlanEndGate
  if (!gate.endReceived || !gate.pendingStatus) return
  store.getState().updateCurrentChatStatus({ status: gate.pendingStatus })
  store.getState().updateState({ cancelChatLoading: false, pendingReply: false })
  store.getState().updateCurrentLoadingTitle({ casualTitle: '' })
  notifyAIRunStatus(gate.pendingStatus, { store, rawData, request, sessionId })
  meta.taskPlanEndGate = cloneDeep(DefaultTaskPlanEndGate)
}

/** 任务规划 end 事件：结构收尾 + 清展示文案 + 推进门闩（不清 id / 不直接改 status） */
export const handleTaskPlanEnd: (
  requestInfo: ReturnType<ChatMultiSessionController['ensureSession']> & { sessionId: string },
  /** 是否是聊天结束事件，如果是则清展示文案为已结束 */
  isChatEnd?: boolean,
) => void = (requestInfo, isChatEnd = false) => {
  const { sessionId, store, rawData, meta } = requestInfo

  // 将UI列表里正在执行中的任务组状态变成error
  const actives = Array.from(meta.currentTaskPlanActiveNode)
  meta.currentTaskPlanActiveNode.clear()
  for (const active of actives) {
    const taskNodeInfo = rawData.contents.get(active)
    if (!taskNodeInfo || taskNodeInfo.type !== AIChatQSDataTypeEnum.TASK_NODE_GROUP) {
      continue
    }
    taskNodeInfo.data.status = AITaskStatus.error
    store.getState().incrementNodeVersion(taskNodeInfo.id, 'task')
    persistIndependentItem(sessionId, taskNodeInfo, meta.lifecycle)
  }

  // 将当前正在执行的任务树里, 进行中的节点状态变成error
  const newPlanTree = cloneDeep(store.getState().currentPlan)
  newPlanTree.task_tree = newPlanTree.task_tree.map((item) => {
    if (item.progress === AITaskStatus.inProgress) item.progress = AITaskStatus.error
    return item
  })
  const { subForgeRuns, currentChatStatus } = store.getState()
  store.getState().updateState({
    currentPlan: newPlanTree,
    subForgeRuns: freezeRunningSubForgeRuns(subForgeRuns, isChatEnd ? undefined : currentChatStatus.coordinatorId),
  })

  // end 只清展示文案，保留 taskID / coordinatorId / status（status 由 settle 写）
  store.getState().updateCurrentLoadingTitle({ planTitle: '已结束' })
  if (isChatEnd) {
    meta.taskPlanEndGate = cloneDeep(DefaultTaskPlanEndGate)
  } else {
    meta.taskPlanEndGate.endReceived = true
    trySettleTaskPlanEnd(store, meta, rawData, requestInfo.request, requestInfo.sessionId)
  }
}

/** Agent 往日志窗口推送日志数据 */
export const pushLogToOtherWindow = (params: {
  sessionId: string
  Timestamp: AIOutputEvent['Timestamp']
  level: string
  message: string
}) => {
  aiAgentLogEmitter.dispatch({
    session: params.sessionId,
    type: 'log',
    Timestamp: params.Timestamp,
    log: { level: params.level, message: params.message },
  })
}

// #region 处理任务规划-任务树相关方法
/** 将传入任务区分出可执行任务和父任务两种情况 */
const genExecTask = (params: { task: AIAgentGrpcApi.PlanTask; level: number; tasks: AITaskInfoProps[] }) => {
  const { task, level, tasks } = params
  const { subtasks, ...taskInfo } = task

  if (!Array.isArray(subtasks) || subtasks.length === 0) {
    tasks.push({ ...taskInfo, level, isLeaf: true })
    return
  }

  tasks.push({ ...taskInfo, level, isLeaf: false })
  for (const subtask of subtasks) {
    genExecTask({ level: level + 1, task: subtask, tasks })
  }
}

/** 将一颗任务树转换成可执行任务的一维数组 */
export const genExecTasks = (taskTree: AIAgentGrpcApi.PlanTask) => {
  const execTasks: AITaskInfoProps[] = []
  genExecTask({ task: taskTree, level: 1, tasks: execTasks })
  execTasks.shift()
  // 将任务关联的任务名转换成 task_id
  for (const item of execTasks) {
    if (item.depends_on && item.depends_on.length > 0) {
      item.depends_on = item.depends_on
        .map((depend) => {
          const dependTask = execTasks.find((t) => t.semantic_identifier === depend)
          return dependTask ? dependTask.task_id : ''
        })
        .filter(Boolean)
    }
  }
  return execTasks
}
// #endregion

/** 是否自动执行review的continue操作 */
export const isAutoExecuteReviewContinue = (params: { type?: string; getFunc?: () => AIAgentSetting | undefined }) => {
  try {
    const { type, getFunc } = params
    if (!!type && ['require_user_interactive'].includes(type)) {
      // AI交互review不自动执行
      return false
    } else {
      if (getFunc) {
        const request = getFunc()
        return request ? request.ReviewPolicy === 'yolo' : false
      }
      return false
    }
  } catch {
    return false
  }
}

/** 判断是否为tool_xxx_stdout类型数据 */
export const isToolStdoutStream = (nodeID: string) => {
  if (!nodeID) return false
  return nodeID.startsWith('tool-') && nodeID.endsWith('-stdout')
}
/** 判断是否为tool_xxx_stderr类型数据 */
export const isToolStderrStream = (nodeID: string) => {
  if (!nodeID) return false
  return nodeID.startsWith('tool-') && nodeID.endsWith('-stderr')
}
/** 判断是否为工具执行的流程类型数据(call-tools 和 tool-xxx-stdout) */
export const isToolExecStream = (nodeID: string) => {
  if (nodeID === 'call-tools') return true
  if (isToolStdoutStream(nodeID)) return true
  return false
}

/** 处理后端返回的todoList数据(全量数据，需要过滤出当前任务) */
export const handleTodoListData: (
  item: AIAgentGrpcApi.TodoListUpdateItem[],
  scopeTaskID: string,
) => TodoListCardData = (item, taskID) => {
  const scopeTaskID = (taskID || '').trim()

  // 当前任务的todo-list
  const newItems = item.filter((item) => {
    if (!scopeTaskID) return !item.scope_task_id
    return (item.scope_task_id || '').trim() === scopeTaskID
  })

  // 当前任务的todo状态统计
  const stats: AIAgentGrpcApi.TodoListUpdateStats = {
    deleted: 0,
    doing: 0,
    done: 0,
    pending: 0,
    skipped: 0,
  }
  for (const item of newItems) {
    switch (item.status) {
      case AIToDoListStatusEnum.Pending:
        stats.pending += 1
        break
      case AIToDoListStatusEnum.Doing:
        stats.doing += 1
        break
      case AIToDoListStatusEnum.Done:
        stats.done += 1
        break
      case AIToDoListStatusEnum.Deleted:
        stats.deleted += 1
        break
      case AIToDoListStatusEnum.Skipped:
        stats.skipped += 1
        break
      default:
        break
    }
  }

  return { items: newItems, stats, uuid: uuidv4() }
}
