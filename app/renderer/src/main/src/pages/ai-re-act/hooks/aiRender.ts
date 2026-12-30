import type { StreamResult } from '@/hook/useHoldGRPCStream/useHoldGRPCStreamType'
import type { AIAgentGrpcApi, AIOutputEvent, AITaskStatusType, AIOutputI18n } from './grpcApi'
import type { SubForgeRun } from './grpcStreamHandler/subForgeTaskTree'
import type { CustomPluginExecuteFormValue } from '@/pages/plugins/operator/localPluginExecuteDetailHeard/LocalPluginExecuteDetailHeardType'
import type { QuestionRequest, UISubmission } from '../interactive-ui/types'
import type { UIDiagnostic } from '../interactive-ui/validate'
import type { AIModelConfig } from '@/pages/ai-agent/aiModelList/utils'

// #region AI-Agent 非会话列表外的渲染数据
export type AIModelContextSource = 'settings' | 'stream'

/** 由 GetAIModelContext 返回的设置，独立于会话用量。 */
export interface ModelContextSnapshot {
  context_key: string
  provider: string
  model: string
  threshold_tokens: number
  minimum_threshold_tokens: number
  disable_auto_adjust: boolean
}

export type ModelContextPatch = Partial<Pick<ModelContextSnapshot, 'threshold_tokens' | 'disable_auto_adjust'>>

export interface PendingModelContextChange {
  patch: ModelContextPatch
  queuedPatch?: ModelContextPatch
  queuedRetry?: boolean
  timer?: ReturnType<typeof setTimeout>
  baseline?: ModelContextSnapshot
  onHotpatchError?: (error: string) => void
}

export interface ModelContextState {
  /** 当前查询、保存及已确认配置所属的主模型。 */
  primaryModel?: AIModelConfig
  status: 'idle' | 'loading' | 'ready' | 'unbound' | 'unsupported' | 'error'
  /** 会话、模型或读写请求切换时，用于丢弃过期的异步结果。 */
  generation: number
  /** 最近一次 model_context 上报的已用 token 数。 */
  promptTokens?: number
  /** 触发 GET 的流事件阈值；界面继续显示 saved 中的配置。 */
  refreshThreshold?: number
  saved?: ModelContextSnapshot
  pending?: PendingModelContextChange
  failedPatch?: ModelContextPatch
  error?: string
}

/** 自由对话-实时问题队列 */
export interface AIQuestionQueues {
  total: number
  data: AIAgentGrpcApi.QuestionQueueItem[]
}

/** 会话文件系统-pin */
export interface AIFileSystemPin {
  path: string
  isFolder: boolean
}

/** 插件执行中的文件操作记录 */
export interface AIYakExecFileRecord extends StreamResult.Log {
  /** 前端主动对接口流输出的文件记录进行先后操作的记录 */
  order: number
}

/** 任务规划-可执行任务的数据结构 */
export interface AITaskInfoProps extends Omit<AIAgentGrpcApi.PlanTask, 'subtasks'> {
  /** 层级(代表在树里的第几层) */
  level: number
  /** 是否是叶子任务节点 */
  isLeaf: boolean
  /** 子 Forge 根节点，点击后用 Popover 展示内部任务 */
  subForgeHead?: boolean
  /** 子 Forge 内部任务，不插入主树 */
  subForgeChildren?: AITaskInfoProps[]
}

/** UI：待办清单卡片数据*/
export interface TodoListCardData {
  items: AIAgentGrpcApi.TodoListUpdateItem[]
  stats: AIAgentGrpcApi.TodoListUpdateStats
  /** UI定时刷新数据渲染，用于确定数据是否有更新 */
  uuid: string
}

/** UI：任务级提问与用户交互状态数据 */
export interface ClarificationCardData {
  items: AIAgentGrpcApi.SessionSnapshotClarificationItem[]
  stats: AIAgentGrpcApi.SessionSnapshotClarificationStats
}

/** 用户输入框上的AI提示消息 */
export interface AIInputNotifyMessage {
  type: AIAgentGrpcApi.Notify['type']
  content: string
  label: AIOutputI18n
}

export type ForgesAndSkillsDynamicItem = Omit<AIAgentGrpcApi.PlanItemDetailsDynamicForgesItem, 'category'> &
  Omit<AIAgentGrpcApi.PlanItemDetailsDynamicSkillsItem, 'category'> & {
    category: 'forge' | 'skill'
  }

/** 任务树节点的详情数据 */
export interface PlanItemDetailsData {
  /** UI定时刷新数据渲染，用于确定数据是否有更新 */
  uuid: string
  /** 最近一次写入的 session_snapshot revision，用于丢弃该通道乱序旧包 */
  sessionSnapshotRevision: number
  /** 最近一次写入的 task_snapshot revision，与 session 水位独立，避免同 rev 互补包被整包丢掉 */
  taskSnapshotRevision: number
  /** 最近一次写入澄清字段的 session_snapshot revision（含跨任务 by_task 更新） */
  sessionClarificationRevision: number
  /** 最近一次写入澄清字段的 task_snapshot revision，与 session 澄清水位独立 */
  taskClarificationRevision: number
  /** 任务id */
  taskId: string
  todoList: TodoListCardData
  clarifications?: ClarificationCardData
  tool: {
    fixed: AIAgentGrpcApi.PlanItemDetailsFixedItem[]
    dynamic: AIAgentGrpcApi.PlanItemDetailsDynamicToolItem[]
  }
  forges: {
    fixed: AIAgentGrpcApi.PlanItemDetailsFixedItem[]
    dynamic: AIAgentGrpcApi.PlanItemDetailsDynamicForgesItem[]
  }
  skills: {
    fixed: AIAgentGrpcApi.PlanItemDetailsFixedItem[]
    dynamic: AIAgentGrpcApi.PlanItemDetailsDynamicSkillsItem[]
  }
  plugins: {
    fixed: AIAgentGrpcApi.PlanItemDetailsFixedItem[]
    dynamic: AIAgentGrpcApi.PlanItemDetailsDynamicToolItem[]
  }
  mcp: {
    fixed: AIAgentGrpcApi.PlanItemDetailsFixedItem[]
    dynamic: AIAgentGrpcApi.PlanItemDetailsDynamicToolItem[]
  }
  /** 目前没有这个数据 */
  mcpServices: {
    fixed: AIAgentGrpcApi.PlanItemDetailsFixedItem[]
    dynamic: AIAgentGrpcApi.PlanItemDetailsDynamicToolItem[]
  }
  perception: AIAgentGrpcApi.PerceptionData
  execution: AIAgentGrpcApi.SessionSnapshot['execution']
  backgroundProcesses: AIAgentGrpcApi.SessionSnapshot['background_processes']
}
// #endregion

// #region AI-Agent 用于触发会话列表的渲染数据
/** 会话列表类型(任务规划|自由对话) */
export type ChatListRenderType = 'reAct' | 'task'

/** 响应式骨架模型 (纯净的字典与关系树) */
export interface ReActChatBaseMeta {
  token: string
  type: AIChatQSDataType
  renderNum: number // 精准驱动打字机刷新的原子计数器，历史记录中永远为 0
}
export interface ReActChatItemMeta extends ReActChatBaseMeta {
  kind: 'item'
  /** 组的标识符 */
  nodeId: AIOutputEvent['NodeId']
}
export interface ReActChatGroupMeta extends ReActChatBaseMeta {
  kind: 'group'
  /** 组的标识符 */
  nodeId: AIOutputEvent['NodeId']
  childrenTokens: string[]
}
export interface ReActChatTaskMeta extends ReActChatBaseMeta {
  kind: 'task'
  childrenTokens: string[]
}

/** UI 视图渲染路标 (控制元素怎么画、要不要动画、数据从哪来) */
export interface ReActChatRenderElement {
  kind: 'item' | 'group' | 'task'
  token: string
  chatType: ChatListRenderType
  /** 决定是否触发工具链折叠与渐入动画 */
  isHistory: boolean
}

/** 会话渲染树快照（zustand items/groups/tasks + 两侧 elements） */
export interface SessionRenderContent {
  items: Record<string, ReActChatItemMeta>
  groups: Record<string, ReActChatGroupMeta>
  tasks: Record<string, ReActChatTaskMeta>
  chatElements: ReActChatRenderElement[]
}

/** 控制UI渲染的数据数组元素 */
export interface ReActChatBaseInfo {
  chatType: ChatListRenderType
  token: string
  /** 决定具体样式的组件路由 */
  type: AIChatQSDataType
  /** 高频更新时精准触发单项重渲染的“版本号” */
  renderNum: number

  /** 是否是已加载的历史缓存数据（用于拦截重复写入 DB） */
  isCached?: boolean
  /** 缓存数据里的顺序 */
  cacheOrder?: number
}

/** 独立 UI 节点 */
export interface ReActChatElement extends ReActChatBaseInfo {
  kind: 'item'
}
/** stream合成组group的节点 */
export interface ReActChatGroupElement extends ReActChatBaseInfo {
  kind: 'group'
  children: ReActChatElement[]
}

/** 进入 task 容器内部的子节点类型集合 */
export type ReActChatTaskElementSub = ReActChatElement | ReActChatGroupElement
/** 任务内的所有节点 */
export interface ReActChatTaskElement extends ReActChatBaseInfo {
  kind: 'task'
  children: ReActChatTaskElementSub[]
}

export type ReActChatRenderItem = ReActChatElement | ReActChatGroupElement | ReActChatTaskElement

// #endregion

// #region UI元素渲染的详细数据结构
/** 工具流式输出里的可选操作列表 */
export interface ToolStreamSelectors {
  callToolId: string
  InteractiveId: string
  selectors: AIAgentGrpcApi.ReviewSelector[]
}

/** 流式输出的信息内容 */
export interface AIStreamOutput {
  CallToolID: AIOutputEvent['CallToolID']
  EventUUID: AIOutputEvent['EventUUID']
  NodeId: AIOutputEvent['NodeId']
  NodeIdVerbose: AIOutputEvent['NodeIdVerbose']
  status: 'start' | 'end'
  content: string
  ContentType: AIOutputEvent['ContentType']
  selectors?: ToolStreamSelectors
}

/** tool_call_result 事件中的结构化工具结果 */
export interface AIToolCallResultOutput extends AIStreamOutput {
  executionResult: unknown
}

/** bash 安全规则命中信息；仅 bash 工具返回 */
export interface BashGuardSecurity {
  action: 'warn' | 'deny' | 'ask'
  /** 统一规则名：内置规则取标题，自定义规则取命中的正则/表达式 */
  name?: string
  description?: string
}

export interface AIToolImageReference {
  sessionId: string
  scope: string
  resourceId: string
  /** 图片内容 ID；registered 与 attached 事件可能使用不同的资源 ID，用于去重 */
  imageId?: string
  originalName?: string
}

/** 工具结果的信息内容 */
export interface AIToolResult {
  type: 'create' | 'stream' | 'result'
  callToolId: string
  /** 工具名称 */
  toolName: string
  /** MCP 原始工具名及服务名，用于悬停查看 */
  mcpToolName?: string
  /** 工具显示名称（多语言） */
  verboseName?: AIOutputI18n
  /** 工具介绍 */
  toolDescription: string
  /** 间隔时间(ms) */
  durationMS: AIAgentGrpcApi.AIToolCall['duration_ms']
  /** 间隔时间(s) */
  durationSeconds: AIAgentGrpcApi.AIToolCall['duration_seconds']
  /** 结束时间戳(s) */
  endTime: AIAgentGrpcApi.AIToolCall['end_time']
  /** 结束时间戳(ms) */
  endTimeMS: AIAgentGrpcApi.AIToolCall['end_time_ms']
  /** 开始时间戳(s) */
  startTime: AIAgentGrpcApi.AIToolCall['start_time']
  /** 开始时间戳(ms) */
  startTimeMS: AIAgentGrpcApi.AIToolCall['start_time_ms']
  stream: { EventUUID: AIOutputEvent['EventUUID'] }
  tool: {
    /**工具执行完成的状态 default是后端没有发送状态type时前端默认值 */
    status: 'default' | 'success' | 'failed' | 'user_cancelled'
    /**执行完后的总结 */
    summary: string
    /**tool stdout 内容展示前200个字符 */
    toolStdoutContent: {
      content: string
      /**@deprecated UI展示不显示 */
      isShowAll: boolean
    }
    /** 执行错误相关信息 */
    execError: string
    /** 执行涉及的文件目录 */
    dirPath: string
    /** 工具执行结果详情数据 */
    resultDetails: string
    /** 工具回调的结构化结果；不要从 stdout/resultDetails 反向解析 */
    executionResult?: unknown
    images?: AIToolImageReference[]
    /** review参数信息 */
    reviewParams?: AIAgentGrpcApi.ToolUseReviewRequire['params']
    /** 工具调用理由 */
    reason?: string
  }
  /** http流量数据总数 */
  httpFlowDataCount: number
  /** risk流量数据总数 */
  riskFlowDataCount: number
  /** 是否正在生成参数 */
  isProcessingParams?: boolean
}

/** 任务节点的信息 */
export interface AITaskStartInfo {
  /** AIAgentGrpcApi.PlanTask.taskId */
  taskId: string
  /** AIAgentGrpcApi.PlanTask.name */
  taskName: string
  /** AIAgentGrpcApi.PlanTask.goal */
  goal: string
  /** AIAgentGrpcApi.PlanTask.progress */
  status?: AITaskStatusType
  /** 任务的loading-title */
  loadingTitle: string
}

interface ReviewSelectedOption {
  /** 已操作 review 的选项内容(json 模式) */
  selected?: string
  optionValue?: string
}
/** 对 review 数据进行操作后的记录, 专用于 UI 上的历史展示 */
export type UIPlanReview = AIAgentGrpcApi.PlanReviewRequire &
  ReviewSelectedOption & { taskExtra?: Map<string, AIAgentGrpcApi.PlanReviewRequireExtra> }
export type UIDetachedPlanReview = AIAgentGrpcApi.DetachedPlanRequire & ReviewSelectedOption
export type UITaskReview = AIAgentGrpcApi.TaskReviewRequire & ReviewSelectedOption
export type UIToolUseReview = AIAgentGrpcApi.ToolUseReviewRequire & ReviewSelectedOption
export type UIRequireUserInteractive = AIAgentGrpcApi.AIReviewRequire & ReviewSelectedOption
export type UIExecAIForgeReview = AIAgentGrpcApi.ExecForgeReview & ReviewSelectedOption

export type AIReviewType =
  | UIPlanReview
  | UIDetachedPlanReview
  | UITaskReview
  | UIToolUseReview
  | UIRequireUserInteractive
  | UIExecAIForgeReview

/** 工具执行结果的决策展示数据 */
export interface AIToolCallDecision extends Omit<AIAgentGrpcApi.ToolCallDecision, 'i18n'> {
  i18n: AIOutputI18n
}

/** 任务规划-可执行任务的数据结构 */
export interface AITaskInfoProps extends Omit<AIAgentGrpcApi.PlanTask, 'subtasks'> {
  /** 层级(代表在树里的第几层) */
  level: number
  /** 是否是叶子任务节点 */
  isLeaf: boolean
}

/** 任务规划-执行崩溃后的错误信息展示 */
export interface FailTaskChatError {
  NodeId: AIOutputEvent['NodeId']
  NodeIdVerbose: AIOutputEvent['NodeIdVerbose']
  content: string
}

/** 自由对话崩溃的错误信息 */
export interface FailReactError {
  NodeId: AIOutputEvent['NodeId']
  NodeIdVerbose: AIOutputEvent['NodeIdVerbose']
  content: string
}

/** 会话参参考资料 */
export type ChatReferenceMaterialPayload = AIAgentGrpcApi.ReferenceMaterialPayload[]

/** 用户手动介入上下文 */
export interface UserManualInterventionContext {
  /** 手动介入得类型 */
  type: string
  /** 用户输入 */
  content: string
}

/** UI：报告生成完成卡片数据（由 report_finish 事件驱动） */
export interface ReportFinishCardData {
  reportPath: string
  title: string
  content: string
}

/** UI：发包统计卡片数据（由 http_flow_fuzz_status 事件驱动） */
export interface HttpFlowFuzzStatusCardData {
  fuzz_id: string
  runtime_id: string
  /** 发包动作原因与目的（对应事件字段 reason） */
  reason: string
  /** 引擎最近一次状态 */
  engine_status: 'start' | 'working' | 'finish'
  /** working 推送的进度；finish 时保留最后一次 */
  progress?: AIAgentGrpcApi.HttpFlowFuzzStatusProgress
}

/** UI-only browser handoff metadata. QR pixels are fetched locally and never persisted here. */
export interface BrowserHandoffCardData {
  handoffId: string
  callToolId?: string
  deviceId: string
  reason: 'qr_code' | 'mfa' | 'captcha' | 'device_confirmation' | 'other'
  message?: string
  state: 'waiting_for_user' | 'completed' | 'cancelled'
  requestedAt?: number
  resolvedAt?: number
  tabId: number
  frameId: number
  documentId?: string
  title?: string
  url?: string
  origin?: string
}
// #endregion

// #region chat 问答内容组件的类型集合(包括了类型推导)
export enum AIChatQSDataTypeEnum {
  CODING_WORKTREE = 'coding_worktree',
  UI_COMPONENT = 'ui_component',
  UI_QUESTION = 'ui_question',
  /**用户的自由输入 */
  QUESTION = 'question',
  /**流 */
  STREAM = 'stream',
  /**思考 */
  THOUGHT = 'thought',
  IMAGE_MODEL_READ = 'image_model_read',
  /**结果 */
  RESULT = 'result',
  /**工具总结 */
  TOOL_RESULT = 'tool_result',
  /**工具结果详情:参数 */
  TOOL_CALL_PARAM = 'tool_call_param',
  /**模型/API 请求失败 */
  AI_API_REQUEST_FAILED = 'ai_api_request_failed',
  /**计划审阅 */
  PLAN_REVIEW_REQUIRE = 'plan_review_require',
  /**detached plan 审阅 */
  DETACHED_PLAN_REQUIRE = 'detached_plan_require',
  /**任务审阅 */
  TASK_REVIEW_REQUIRE = 'task_review_require',
  /**工具审阅 */
  TOOL_USE_REVIEW_REQUIRE = 'tool_use_review_require',
  /**AI主动询问 */
  REQUIRE_USER_INTERACTIVE = 'require_user_interactive',
  /**智能体/forge审阅 */
  EXEC_AIFORGE_REVIEW_REQUIRE = 'exec_aiforge_review_require',
  /**工具决策 */
  TOOL_CALL_DECISION = 'tool_call_decision',
  /**当前任务规划结束标志 */
  END_PLAN_AND_EXECUTION = 'end_plan_and_execution',
  /** 任务规划崩溃的错误信息 */
  FAIL_PLAN_AND_EXECUTION = 'fail_plan_and_execution',
  /** ReAct任务崩溃的错误信息 */
  FAIL_REACT = 'fail_react_task',
  /** 工具结果 */
  TOOL_CALL_RESULT = 'tool_call_result',
  /** 参考资料 */
  Reference_Material = 'reference_material',
  /** stream数据集合组 */
  STREAM_GROUP = 'stream_group',
  /** 任务节点集合组 */
  TASK_NODE_GROUP = 'task_node_group',
  /** 用户手动介入上下文 */
  USER_MANUAL_INTERVENTION = 'user_manual_intervention',
  /** HTTP 流 fuzz 执行状态卡片（http_flow_fuzz_status） */
  HTTP_FLOW_FUZZ_STATUS = 'http_flow_fuzz_status',
  /** 报告生成完成（report_finish） */
  REPORT_FINISH = 'report_finish',
  /** 浏览器本地人工接管卡片（不包含图片数据） */
  BROWSER_HANDOFF = 'browser_handoff',
  /** 任务规划-未标识组的默认组 */
  TASK_DEFAULT_GROUP = 'task_default_group',
}
export type AIChatQSDataType = `${AIChatQSDataTypeEnum}`

export interface AIChatQSDataBase<T extends string, U> {
  uiState?: unknown
  interactionMetadata?: UISubmission
  type: T
  data: U
  /** id就是token */
  id: string
  chatType: ChatListRenderType
  AIService: AIOutputEvent['AIService']
  AIModelName: AIOutputEvent['AIModelName']
  Timestamp: AIOutputEvent['Timestamp']
  /**
   * 节点信息所属的任务节点索引
   * 索引结构
   * 问题: 问题id-default
   * 任务: 问题id-任务id
   */
  TaskId?: AIOutputEvent['TaskId']
  /** 前端专属数据，供前端逻辑和UI处理使用 */
  extraValue?: CustomPluginExecuteFormValue | Record<string, CustomPluginExecuteFormValue[]>
  /** 参考资料 token 列表（正文与资料分离；payload 存 sessionReference 表） */
  reference?: string[]
  /** 父集合组的key/token(如果被收集到集合组中, 则存在该字段) */
  parentGroupToken?: string
  /**
   * 阶段性完成。false=热数据，不可从内存淘汰；true=可按视窗 evict。
   * 缺字段（IDB 旧行）视为 true。
   */
  stageSettled?: boolean
}

type ChatQuestion = AIChatQSDataBase<AIChatQSDataTypeEnum.QUESTION, string>
export type ChatStream = AIChatQSDataBase<AIChatQSDataTypeEnum.STREAM, AIStreamOutput>
type ChatToolCallResult = AIChatQSDataBase<AIChatQSDataTypeEnum.TOOL_CALL_RESULT, AIToolCallResultOutput>
type ChatToolCallParams = AIChatQSDataBase<AIChatQSDataTypeEnum.TOOL_CALL_PARAM, AIAgentGrpcApi.AIToolCallParams>
type ChatApiRequestFailed = AIChatQSDataBase<
  AIChatQSDataTypeEnum.AI_API_REQUEST_FAILED,
  AIAgentGrpcApi.AIApiRequestFailedPayload
>
type ChatThought = AIChatQSDataBase<AIChatQSDataTypeEnum.THOUGHT, string>
type ChatResult = AIChatQSDataBase<AIChatQSDataTypeEnum.RESULT, string>
export type ChatToolResult = AIChatQSDataBase<AIChatQSDataTypeEnum.TOOL_RESULT, AIToolResult>
type ChatPlanReviewRequire = AIChatQSDataBase<AIChatQSDataTypeEnum.PLAN_REVIEW_REQUIRE, UIPlanReview>
type ChatDetachedPlanReviewRequire = AIChatQSDataBase<AIChatQSDataTypeEnum.DETACHED_PLAN_REQUIRE, UIDetachedPlanReview>
type ChatTaskReviewRequire = AIChatQSDataBase<AIChatQSDataTypeEnum.TASK_REVIEW_REQUIRE, UITaskReview>
type ChatToolUseReviewRequire = AIChatQSDataBase<AIChatQSDataTypeEnum.TOOL_USE_REVIEW_REQUIRE, UIToolUseReview>
type ChatRequireUserInteractive = AIChatQSDataBase<
  AIChatQSDataTypeEnum.REQUIRE_USER_INTERACTIVE,
  UIRequireUserInteractive
>
type ChatExecAIForgeReview = AIChatQSDataBase<AIChatQSDataTypeEnum.EXEC_AIFORGE_REVIEW_REQUIRE, UIExecAIForgeReview>
export type ChatTaskNodeGroup = AIChatQSDataBase<AIChatQSDataTypeEnum.TASK_NODE_GROUP, AITaskStartInfo>
type ChatToolCallDecision = AIChatQSDataBase<AIChatQSDataTypeEnum.TOOL_CALL_DECISION, AIToolCallDecision>
type ChatPlanExecEnd = AIChatQSDataBase<AIChatQSDataTypeEnum.END_PLAN_AND_EXECUTION, string>
type ChatFailPlanAndExecution = AIChatQSDataBase<AIChatQSDataTypeEnum.FAIL_PLAN_AND_EXECUTION, FailTaskChatError>
type ChatFailReact = AIChatQSDataBase<AIChatQSDataTypeEnum.FAIL_REACT, FailReactError>
type ChatReferenceMaterial = AIChatQSDataBase<
  AIChatQSDataTypeEnum.Reference_Material,
  { NodeId: AIOutputEvent['NodeId']; NodeIdVerbose: AIOutputEvent['NodeIdVerbose'] }
>
type ChatUserManualIntervention = AIChatQSDataBase<
  AIChatQSDataTypeEnum.USER_MANUAL_INTERVENTION,
  UserManualInterventionContext
>

type ChatHttpFlowFuzzStatus = AIChatQSDataBase<AIChatQSDataTypeEnum.HTTP_FLOW_FUZZ_STATUS, HttpFlowFuzzStatusCardData>
type ChatReportFinish = AIChatQSDataBase<AIChatQSDataTypeEnum.REPORT_FINISH, ReportFinishCardData>
export type ChatBrowserHandoff = AIChatQSDataBase<AIChatQSDataTypeEnum.BROWSER_HANDOFF, BrowserHandoffCardData>
type ChatTaskDefaultGroup = AIChatQSDataBase<AIChatQSDataTypeEnum.TASK_DEFAULT_GROUP, undefined>
type ChatStreamGroup = AIChatQSDataBase<
  AIChatQSDataTypeEnum.STREAM_GROUP,
  { NodeId: AIOutputEvent['NodeId']; NodeIdVerbose: AIOutputEvent['NodeIdVerbose']; lastToken: string }
>

/** Actual engine startup stages plus the local request/connection states. */
export interface CodingWorktreeProgress {
  stage: 'queued' | 'workspace' | 'checkout' | 'ready' | 'failed'
  worktree_id?: string
  path?: string
  base_ref?: string
  base_commit?: string
  error?: string
  failed_stage?: 'queued' | 'workspace' | 'checkout'
}
export type ChatCodingWorktree = AIChatQSDataBase<AIChatQSDataTypeEnum.CODING_WORKTREE, CodingWorktreeProgress>

export type AIChatQSData =
  | ChatCodingWorktree
  | AIChatQSDataBase<
      AIChatQSDataTypeEnum.UI_COMPONENT,
      {
        sessionId: string
        source: string
        final: boolean
        streamEnded?: boolean
        revision?: number
        diagnostics?: UIDiagnostic[]
      }
    >
  | AIChatQSDataBase<
      AIChatQSDataTypeEnum.UI_QUESTION,
      { sessionId: string; request: QuestionRequest; browserHandoff?: BrowserHandoffCardData }
    >
  | ChatQuestion
  | ChatStream
  | ChatThought
  | AIChatQSDataBase<
      AIChatQSDataTypeEnum.IMAGE_MODEL_READ,
      { route: 'native' | 'vision'; model: string; imageCount: number }
    >
  | ChatResult
  | ChatToolResult
  | ChatPlanReviewRequire
  | ChatDetachedPlanReviewRequire
  | ChatTaskReviewRequire
  | ChatToolUseReviewRequire
  | ChatRequireUserInteractive
  | ChatExecAIForgeReview
  | ChatTaskNodeGroup
  | ChatToolCallDecision
  | ChatPlanExecEnd
  | ChatFailPlanAndExecution
  | ChatFailReact
  | ChatToolCallResult
  | ChatReferenceMaterial
  | ChatUserManualIntervention
  | ChatToolCallParams
  | ChatApiRequestFailed
  | ChatHttpFlowFuzzStatus
  | ChatReportFinish
  | ChatBrowserHandoff
  | ChatTaskDefaultGroup
  | ChatStreamGroup
// #endregion

// #region 状态机定义及其相关字段的定义
/** 会话里当前的问题ID、coordinatorId和状态 */
export interface AgentChatStatus {
  /** 问题的ID */
  questionID: string
  /** 问题进入异步任务的coordinatorId */
  coordinatorId: string
  /** 问题的状态 */
  status: AITaskStatusType
}

/** 当前请求处理阶段的 loading-title 内容 */
export interface AgentLoadingTitle {
  /** 自由对话的loading-title内容 */
  casualTitle: string
  /** 任务规划的loading-title内容 */
  planTitle: string
}

/** 当前正在执行的任务树 */
export interface CurrentExecTaskTree {
  task_tree: AIAgentGrpcApi.PlanHistory['task_tree']
  root_task_name: AIAgentGrpcApi.PlanHistory['root_task_name']
}

/** @name 数据状态机定义 */
export interface ChatStoreState {
  /** 会话执行状态 */
  execute: boolean

  /** aiChat.d.ts AIAgentChatData httpFuzzRequest */
  httpFuzzRequestUpdate: number
  /** aiChat.d.ts AIAgentChatData httpFlowFuzzStatus */
  httpFlowFuzzStatusUpdate: number
  /**
   * 更新会话标题名
   * aiChat.d.ts AIAgentChatData sessionTitle
   */
  sessionTitleUpdate: number
  /**
   * 记忆列表
   * aiChat.d.ts AIAgentChatData memoryList
   */
  memoryListUpdate: number
  /**
   * 系统流信息(isSystem=true&type=stream)
   * aiChat.d.ts AIAgentChatData systemStream
   */
  updateSystemStream: number
  /**
   * CodeChange（yaklang_code_change）更新
   * aiChat.d.ts AIAgentChatData yaklangCodeChange
   */
  yaklangCodeChangeUpdate: number
  /**
   * CodeChange（syntaxflow_rule_change）更新
   * aiChat.d.ts AIAgentChatData syntaxflowRuleChange
   */
  syntaxflowRuleChangeUpdate: number
  /** aiChat.d.ts AIAgentChatMetaData syncIDMap */
  syncIDUpdate: number
  /** aiChat.d.ts AIAgentChatData timelineDump */
  timelineDumpUpdate: number
  /** aiChat.d.ts AIAgentChatData loadedSkills */
  loadedSkillsUpdate: number
  /** aiChat.d.ts AIAgentChatData availableSkills */
  availableSkillsUpdate: number
  /** aiChat.d.ts AIAgentChatData asyncExecution */
  asyncExecutionUpdate: number
  /** aiChat.d.ts AIAgentChatData draftMaterials */
  draftMaterialsUpdate: number
  modelContextUpdate: number
  /** 通知组件重新读取会话策略快照和接收时间。 */
  agentPolicySnapshotUpdate: number

  /** 接口运行过程中的数据文件夹合集 */
  grpcFolders: AIFileSystemPin[]
  /** 时间线 */
  reActTimelines: AIAgentGrpcApi.TimelineItem[]

  /** 流推送的提示文案（notify / rate-limit），展示时长由 duration 系列字段控制，到期自动清空 */
  notifyMessage: AIInputNotifyMessage | null
  /** 任务规划历史数据-任务树 */
  planHistoryList: AIAgentGrpcApi.PlanHistoryList
  /** 规划历史未过滤条数（含 Completed），仅供右侧入口显隐；协议 total 仍在 planHistoryList */
  planHistoryCount: number
  /** 会话内任务索引（来自 session_snapshot.tasks，供任务详情下拉切换） */
  sessionTaskList: AIAgentGrpcApi.SessionSnapshotTaskSummary[]
  /** 会话任务索引水位：与单任务 sessionSnapshotRevision 独立，防止乱序旧包回退列表 */
  sessionTaskListRevision: number
  /** 会话级快照，保留后端字段层级。 */
  sessionSnapshot?: AIAgentGrpcApi.SessionSnapshot
  /** 前端收到该会话快照的时间（毫秒），用于校准已用时间。 */
  sessionSnapshotReceivedAtMs?: number
  /** 最近一次有效版本号，兼容未携带 revision 的旧快照。 */
  sessionSnapshotRevision: number
  /** 问题队列信息 */
  questionQueue: AIQuestionQueues

  /** 运行时产生http数据(是否显示tab，是否刷新数据) */
  httpTabShow: boolean
  /** aiChat.d.ts AIAgentChatData httpRunTimeIDs */
  httpTabUpdate: number
  /** 运行时产生risk数据(是否显示tab，是否刷新数据) */
  riskTabShow: boolean
  /** aiChat.d.ts AIAgentChatData riskRunTimeIDs */
  riskTabUpdate: number

  // #region 会话列表相关数据
  /** 当前问题的状态和ID信息 */
  currentChatStatus: AgentChatStatus
  /** 当前会话的loading-title内容 */
  currentLoadingTitle: AgentLoadingTitle
  /** 已发送提问、等待首包/出队（业务态；勿用 i18n casualTitle 判断） */
  pendingReply: boolean

  /** 场景状态(仅供自由对话[reAct])使用 */
  focusMode: string
  /** UI是否显示中间的任务规划列表 */
  showPlanList: boolean

  /** 当前正在等待用户操作的review数据 */
  currentReviewDetail: { token: string; renderNum: number }

  /** Structured clarification requests displayed above the composer, in arrival order. */
  questionPanelTokens: string[]
  questionPanelRevision: number

  /**
   * 当前review是plan时，异步数据的更新版本
   * aiChat.d.ts AIAgentChatMetaData planReviewExtraData
   */
  currentPlanReviewExtraUpdate: number

  /**
   * 正在执行跳过子任务/取消任务的任务 ID 集合
   * 如果存在则代表对应操作正在进行中（loading），收到完成事件后清除
   */
  skipSubtaskTaskIDs: string[]

  items: SessionRenderContent['items']
  groups: SessionRenderContent['groups']
  tasks: SessionRenderContent['tasks']

  /** 会话列表-单个UI对应的数据集合 */
  chatElements: SessionRenderContent['chatElements']
  /** 任务详情数据触发计数，对应 taskDetailsMap 的 todoList 更新 */
  chatTodoListUpdate: number
  /** 任务详情 Map 写入后触发的更新计数 */
  taskDetailsUpdate: number
  currentPlan: CurrentExecTaskTree
  subForgeRuns: Record<string, SubForgeRun>

  /**
   * 虚拟列表卡片展开态（纯 UI，不落库）
   * key 为 token；未出现表示用户未手动改过，组件使用各自默认值
   */
  uiExpandMap: Record<string, boolean>
  // #endregion

  /** UI上的头部的card横向滚动列表数据 */
  card: AIAgentGrpcApi.AIInfoCard[]
  /** 工具卡片相关的文件数据 */
  execFileRecord: Map<string, AIYakExecFileRecord[]>
  /** 文件操作列表 */
  yakExecResultLogs: StreamResult.Log[]

  /** 切换session时的loading状态 */
  /** 切换/恢复会话 loading（供 UI 遮罩与禁用交互，防止加载期间误点） */
  initLoading: boolean
  /** 非初始化的请求grpc数据 loading */
  grpcLoadMoreLoading: boolean

  /** 用户主动取消问题的loading状态(自由对话) */
  cancelChatLoading: boolean

  /** 时间线加载中 */
  timelinesLoading: boolean

  /** 更新精准字段数据依赖的渲染版本号 */
  updateStateCount: (
    type:
      | 'httpFuzzRequestUpdate'
      | 'httpFlowFuzzStatusUpdate'
      | 'sessionTitleUpdate'
      | 'memoryListUpdate'
      | 'updateSystemStream'
      | 'yaklangCodeChangeUpdate'
      | 'syntaxflowRuleChangeUpdate'
      | 'syncIDUpdate'
      | 'timelineDumpUpdate'
      | 'loadedSkillsUpdate'
      | 'availableSkillsUpdate'
      | 'asyncExecutionUpdate'
      | 'draftMaterialsUpdate'
      | 'modelContextUpdate'
      | 'agentPolicySnapshotUpdate'
      | 'currentPlanReviewExtraUpdate'
      | 'chatTodoListUpdate'
      | 'taskDetailsUpdate',
  ) => void

  updateFolders: (info: AIFileSystemPin) => void
  /** 批量替换 grpcFolders（历史恢复用） */
  setGrpcFolders: (folders: AIFileSystemPin[]) => void
  updateTimeLineItem: (item: AIAgentGrpcApi.TimelineItem) => void
  /** 批量替换 reActTimelines（历史恢复用） */
  setReActTimelines: (timelines: AIAgentGrpcApi.TimelineItem[]) => void

  /** 更新http数据 */
  updateHttpData: () => void
  /** 更新risk数据 */
  updateRiskData: () => void

  /** 精准字段级数据修改(除去列表数据外的其他数据) */
  updateState: (
    partial: Partial<
      Omit<
        ChatStoreState,
        | 'httpFuzzRequestUpdate'
        | 'httpFlowFuzzStatusUpdate'
        | 'sessionTitleUpdate'
        | 'memoryListUpdate'
        | 'updateSystemStream'
        | 'yaklangCodeChangeUpdate'
        | 'syntaxflowRuleChangeUpdate'
        | 'syncIDUpdate'
        | 'timelineDumpUpdate'
        | 'loadedSkillsUpdate'
        | 'availableSkillsUpdate'
        | 'asyncExecutionUpdate'
        | 'draftMaterialsUpdate'
        | 'modelContextUpdate'
        | 'agentPolicySnapshotUpdate'
        | 'grpcFolders'
        | 'reActTimelines'
        | 'httpTabShow'
        | 'httpTabUpdate'
        | 'riskTabShow'
        | 'riskTabUpdate'
        | 'currentPlanReviewExtraUpdate'
        | 'items'
        | 'groups'
        | 'tasks'
        | 'chatElements'
        | 'chatTodoListUpdate'
        | 'taskDetailsUpdate'
        | 'uiExpandMap'
      >
    >,
  ) => void

  /**
   * 用持久化渲染树快照整体替换 items/groups/tasks/elements
   * 供 ChatMultiSessionController 从 IDB 恢复会话使用
   */
  hydrateRenderTree: (content: SessionRenderContent) => void

  updateCurrentChatStatus: (status: Partial<AgentChatStatus>) => void
  updateCurrentLoadingTitle: (status: Partial<AgentLoadingTitle>) => void

  /** 更新 每个工具执行过程中-文件的操作记录 */
  updateExecFileRecord: (callToolID: string, info: StreamResult.Log, order: number) => void

  dispatchStreamingNode: (params: {
    chatType: ChatListRenderType
    /** 是否属于任务组的子节点 */
    parentTaskId?: string
    node: {
      kind: ReActChatRenderElement['kind']
      token: string
      type: AIChatQSDataType
      isHistory?: boolean
      /**
       * 专供合并成组的逻辑使用
       *
       * 是否能合并成组的标识符-AIOutputEvent['NodeId']
       * 只有在AIOutputEvent['ContentType']为default时，才能合并成组，并且才会有值
       */
      nodeId?: AIOutputEvent['NodeId']
      /**
       * 专供合并成组的逻辑使用
       *
       * 比如 合并成组、添加到组中时，需要对非状态机里数据做的额外处理操作
       * @param groupToken 组token
       * @param tokens 新添加到组中的token集合
       */
      groupExtra?: (groupToken: string, tokens: string[]) => void
    }
  }) => void
  incrementNodeVersion: (token: string, kind: ReActChatRenderElement['kind']) => void

  deleteElementNode(
    params: {
      taskID?: string
      groupID?: string
      onDelContent: (mapKey: string) => void
    } & Omit<ReActChatRenderElement, 'isHistory'>,
  )

  replaceItemToken(oldToken: string, newToken: string)
}
// #endregion
