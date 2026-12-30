import type {
  AgentChatStatus,
  AgentLoadingTitle,
  AIQuestionQueues,
  AIToolResult,
  ClarificationCardData,
  CurrentExecTaskTree,
  PlanItemDetailsData,
  TodoListCardData,
} from './aiRender'
import { AITaskStatus } from './grpcApi'
import type { AIOutputI18n, AIAgentGrpcApi } from './grpcApi'
import type { AIAgentChatMetaData, AIDraftMaterials } from '@/pages/ai-agent/type/aiChat'
import i18n from '@/i18n/i18n'

export const DefaultDraftMaterials: AIDraftMaterials = {
  attachments: [],
  skills: [],
  knowledgeBases: [],
  tools: [],
  files: [],
  browsers: [],
  scenarios: [],
}

/** 工具执行结果-默认值 */
export const DefaultAIToolResult: AIToolResult = {
  type: 'create',
  callToolId: '',
  toolName: '-',
  toolDescription: '',
  startTime: 0,
  startTimeMS: 0,
  endTime: 0,
  endTimeMS: 0,
  durationMS: 0,
  durationSeconds: 0,
  stream: { EventUUID: '' },
  tool: {
    status: 'default',
    summary: '',
    toolStdoutContent: {
      content: '',
      isShowAll: false,
    },
    execError: '',
    dirPath: '',
    resultDetails: '',
    reason: '',
  },
  httpFlowDataCount: 0,
  riskFlowDataCount: 0,
  isProcessingParams: false,
  verboseName: { Zh: '', En: '' },
}
/** 工作执行结果总结-不同阶段的默认展示内容 */
export const DefaultToolResultSummary: Record<string, { wait: string; result: string }> = {
  failed: { wait: '获取失败原因中...', result: '执行失败' },
  success: { wait: '执行结果正在总结中...', result: '执行成功' },
  user_cancelled: { wait: '工具调用取消中...', result: '用户取消' },
}

/** AI 流式输出中, NodeId 对应展示的内容 */
export const AI_STREAM_THOUGHT_NODE_ID = 're-act-loop-thought'

const AIStreamNodeIdToLabel: Record<string, { label: string }> = {
  're-act-loop': { label: '推理与行动' },
  'call-forge': { label: '智能应用' },
  'call-tools': { label: '工具调用' },
  review: { label: '审查系统' },
  liteforge: { label: '轻量智能应用' },
  directly_answer: { label: '直接回答' },
  'memory-reducer': { label: '记忆裁剪' },
  'memory-timeline': { label: '记忆浓缩' },
  execute: { label: '执行' },
  summary: { label: '总结' },
  'create-subtasks': { label: '创建子任务' },
  'freedom-plan-review': { label: '计划审查' },
  'dynamic-plan': { label: '动态规划' },
  're-act-verify': { label: '核实结果' },
  result: { label: '结果输出' },
  plan: { label: '任务规划' },
  decision: { label: '决策' },
  output: { label: '通用输出' },
  forge: { label: '智能应用' },
  [AI_STREAM_THOUGHT_NODE_ID]: { label: '思考' },
  're-act-loop-answer-payload': { label: 'AI 响应' },
  'enhance-query': { label: '知识增强' },
}
/** 传入 NodeId, 输出展示内容的18n 结构 */
export const convertNodeIdToVerbose = (nodeId: string) => {
  const label = AIStreamNodeIdToLabel[nodeId]?.label || nodeId
  const verbose18n: AIOutputI18n = {
    Zh: label,
    En: label,
  }
  return verbose18n
}

/** AI 判断 review 的风险阈值等级对应的展示内容 */
export const AIReviewJudgeLevelMap: Record<string, { label: string }> = {
  low: { label: '低风险自动同意' },
  middle: { label: '等待用户否决' },
  high: { label: '需人工确认' },
}

/**流内容的展示类型枚举 */
export enum AIStreamContentType {
  /** 默认 */
  DEFAULT = 'default',
  /** md格式 */
  TEXT_MARKDOWN = 'text/markdown',
  /** 卡片/多行 */
  TEXT_PLAIN = 'text/plain',
  /** tool 紫色卡片 */
  LOG_TOOL = 'log/tool',
  /** tool 错误输出 */
  LOG_TOOL_ERROR_OUTPUT = 'log/tool-error-output',

  //TIP - 下面类型都展示为编辑器,截取后面得type为编辑器的语言类型Type, 例如 code/yaklang 展示为编辑器, 编辑器类型为 yak
  /** YakitEditor */
  CODE_YAKLANG = 'code/yaklang',
  /** YakitEditor */
  CODE_PYTHON = 'code/python',
  /** 请求包 */
  CODE_HTTP_REQUEST = 'code/http-request',
  /** 代码/语法 */
  TEXT_SYNTAXFLOW = 'text/syntaxflow',
}

/** 问题队列-默认值 */
export const DefaultAIQuestionQueues: AIQuestionQueues = {
  total: 0,
  data: [],
}

/** 未加载技能默认分页条数 */
export const DEFAULT_SKILL_PAGE_SIZE = 50

/** 记忆列表默认值 */
export const DefaultMemoryList: AIAgentGrpcApi.MemoryEntryList = {
  memories: [],
  memory_pool_limit: 0,
  memory_session_id: 'default',
  total_memories: 0,
  total_size: 0,
  score_overview: {
    A_total: 0,
    C_total: 0,
    E_total: 0,
    O_total: 0,
    P_total: 0,
    R_total: 0,
    T_total: 0,
  },
}

export const DefaultAgentChatStatus: AgentChatStatus = {
  questionID: '',
  coordinatorId: '',
  status: AITaskStatus.created,
}

// i18n 资源异步加载，模块加载期直接求值只会拿到 key 本身，因此改为函数延迟到调用时取文案
export const getDefaultAgentLoadingTitle = (): AgentLoadingTitle => ({
  casualTitle: i18n.getFixedT(null, 'aiAgent')('AIChatLoading.sessionInitializing'),
  planTitle: '',
})

/** end_plan_and_execution & react_task_status_changed 齐了才 settle status */
export const DefaultTaskPlanEndGate: AIAgentChatMetaData['taskPlanEndGate'] = {
  endReceived: false,
  pendingStatus: undefined,
}

export const DefaultPlanHistoryList: AIAgentGrpcApi.PlanHistoryList = {
  records: [],
  total: 0,
  session_id: '',
}

/** 当前正在执行的任务树 */
export const DefaultCurrentExecTaskTree: CurrentExecTaskTree = {
  task_tree: [],
  root_task_name: '',
}

/** 待办清单卡片数据-默认值 */
export const DefaultTodoListCardData: TodoListCardData = {
  items: [],
  stats: {
    deleted: 0,
    doing: 0,
    done: 0,
    pending: 0,
    skipped: 0,
  },
  uuid: '',
}

/** 任务级提问与交互状态-默认值 */
export const DefaultClarificationCardData: ClarificationCardData = {
  items: [],
  stats: {
    total: 0,
    pending: 0,
    submitted: 0,
    skipped: 0,
    expired: 0,
    cancelled: 0,
    resolved: 0,
    deferred: 0,
  },
}

export const DefaultPlanItemDetailsData: PlanItemDetailsData = {
  uuid: '',
  sessionSnapshotRevision: 0,
  taskSnapshotRevision: 0,
  sessionClarificationRevision: 0,
  taskClarificationRevision: 0,
  taskId: '',
  todoList: { ...DefaultTodoListCardData },
  clarifications: {
    items: [],
    stats: { ...DefaultClarificationCardData.stats },
  },
  tool: {
    fixed: [],
    dynamic: [],
  },
  forges: {
    fixed: [],
    dynamic: [],
  },
  skills: {
    fixed: [],
    dynamic: [],
  },
  plugins: {
    fixed: [],
    dynamic: [],
  },
  mcp: {
    fixed: [],
    dynamic: [],
  },
  mcpServices: {
    fixed: [],
    dynamic: [],
  },
  perception: {
    summary: '',
    topics: [],
    keywords: [],
    changed: false,
    confidence: 0,
    trigger: '',
    epoch: 0,
    intent_shift: 'none',
    timestamp: 0,
  },
  execution: {
    task_name: '',
    status: '',
    started_at: 0,
    ended_at: 0,
    tool_call_success: 0,
    tool_call_failed: 0,
    tool_call_total: 0,
    execution_minutes: 0,
    http_flow_count: 0,
    risk_count: 0,
    risk_level_count: {
      critical: 0,
      high: 0,
      warning: 0,
      low: 0,
      info: 0,
      other: 0,
      total: 0,
    },
    modified_file_count: 0,
  },
  backgroundProcesses: [],
}
