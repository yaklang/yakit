import type { KnowledgeBaseEntry } from '@/components/playground/knowlegeBase'
import omit from 'lodash/omit'
import type { StreamResult, HoldGRPCStreamProps } from '@/hook/useHoldGRPCStream/useHoldGRPCStreamType'
import type { KVPair } from '@/models/kv'
import type { AITool } from '@/pages/ai-agent/type/aiTool'
import type { AIForge } from '@/pages/ai-agent/type/forge'
import type { ExecResult, PaginationSchema } from '@/pages/invoker/schema'
import type { AITaskInfoProps } from './aiRender'

import type {
  AIToDoListStatusEnumType,
  AttachedResourceKeyEnum,
  AttachedResourceTypeEnum,
  AIModelTypeEnumType,
} from '@/pages/ai-agent/defaultConstant'
import type { Paging } from '@/utils/yakQueryHTTPFlow'

// #region 双工接口请求和响应结构
export interface McpConfig {
  Type: string
  Key: string
  Url: string
}

export enum AISourceEnum {
  /** AI 来源 */
  aiAgent = 'ai',
  /** history 来源 */
  history = 'history',
  /** knowledgeBase 来源 */
  knowledgeBase = 'knowledgeBase',
  /** webFuzzer 来源 */
  webFuzzer = 'webFuzzer',
  /** flow 来源 */
  flow = 'flow',
  /** irify 来源 */
  irify = 'irify',
  /** IRify 代码审计「规则生成」 */
  irifyRuleGen = 'irifyRuleGen',
  /** Yak Runner 代码审计 */
  yakRunner = 'yakRunner',
  /** IM bot 来源（飞书/钉钉等） */
  im = 'im',
  /** 兼容老数据 */
  other = '',
}

export type AISource = `${AISourceEnum}`

/** 仅 AI Agent 本地会话绑定工作空间；Fuzzer / History 等来源不写入 WorkSpaceId */
export const isAIAgentWorkspaceSource = (source?: string) =>
  source === AISourceEnum.aiAgent || source === AISourceEnum.other

export interface AIStartParams {
  /** Session persona: security (default), coding. */
  AgentMode?: string
  CodingWorkspaceID?: string
  CodingWorkingDirectory?: string
  CodingCreateWorktree?: boolean
  CodingWorktreeBaseRef?: string
  CodingWorktreeID?: string
  CodingWorkspaceRoots?: string[]
  CodingSourceRoots?: string[]
  ClientUI?: string
  CoordinatorId?: string
  Sequence?: number

  McpServers?: McpConfig[]

  /** 问题 */
  UserQuery?: string
  /** 是否允许使用文件系统工具权限 @default true */
  EnableSystemFileSystemOperator?: boolean
  /** 是否使用系统默认ai配置 @default true */
  UseDefaultAIConfig?: boolean

  /** AI 模板名 */
  ForgeName?: string
  /** 模板参数 */
  ForgeParams?: KVPair[]

  /** 是否禁用人机交互（AI 可能会主动问人问题）@default true */
  DisallowRequireForUserPrompt?: boolean

  /** 仅当前会话使用全局配置中的首个高质模型；全局单模型模式开启时无法由此关闭 */
  SingleModelMode?: boolean

  /**
   * - Review 政策
   * - 一般来说，如果 Review Handler 被 Forge 接管了，这个就不应该可以设置。
   * - 普通的 Forge 并不会设置 Review 政策
   * - ReviewPolicy 可选的选项如下：
   * - 1. manual (全手动，大事小事所有的事情都由人来决策)
   * - 2. yolo (全自动，所有的事情，都直接执行，无需参与 - 效果差，危险程度高)
   * - 3. ai (AI 来进行初步决策，如果AI觉得风险程度比较高，则转交给人)
   * @default manual
   */
  ReviewPolicy?: 'manual' | 'yolo' | 'ai'

  /**
   * - 如果 Review 交给 AI 来做的话，那么就会涉及到一个风险打分
   * - AIReviewRiskControlScore 就是低于这个分数，AI 自动同意。
   * - 如果高于这个分数，转成手动。
   */
  AIReviewRiskControlScore?: number

  /** 禁用任何外部工具，这就是一个纯聊天机器了 @default false */
  DisableToolUse?: boolean

  /** 默认是3，一般是说如果远端AI不稳定（网络原因）的时候，某一次对话重试几次？ @default 3 */
  AICallAutoRetry?: number

  /** 默认5，AI如果回答质量不高的时候，调大AITransactionRetry可以有效重试回答 @default 5 */
  AITransactionRetry?: number

  /** 是否启用AI搜索本地工具的功能 @default true */
  EnableAISearchTool?: boolean

  /** 是否启用AI搜索互联网搜索引擎的功能 @default false */
  EnableAISearchInternet?: boolean

  /** 建议工具名 */
  IncludeSuggestedToolNames?: string[]
  /** 建议工具关键词 */
  IncludeSuggestedToolKeywords?: string[]
  /** 禁用工具名 */
  ExcludeToolNames?: string[]

  /** ollama 本地模型部署可以使用 /nothink 关闭，使用这个选项可以移除 qwen3 的思考模式 @default false */
  EnableQwenNoThinkMode?: boolean

  /** 在任务规划的时候，AI 是否被允许主动问用户问题 @default true */
  AllowPlanUserInteract?: boolean

  /** 在任务规划的时候，如果AI允许问用户问题，那么最多问几次 @default 3 */
  PlanUserInteractMaxCount?: number

  /** 是否允许生成报告，默认不允许 */
  AllowGenerateReport?: boolean
  /** @deprecated 选择 AI 服务 */
  AIService?: string
  /** @deprecated 选择 AI 服务模型名称 */
  AIModelName?: string
  ReActMaxIteration?: number
  /** @deprecated 旧会话阈值，仅用于识别历史数据。 */
  TimelineContentSizeLimit?: number
  /** 模型上下文压缩阈值，单位为 token。启动和恢复会话时忽略历史配置中的旧阈值。 */
  RuntimeContextSizeLimit?: number
  /** 热更新所针对的模型上下文键。 */
  ModelContextKey?: string
  /** 热更新时是否禁用上下文阈值的自动调整。 */
  DisableContextAutoAdjust?: boolean
  /** 用户交互的最大次数限制,超过这个次数，AI 将不再被允许问用户问题 */
  UserInteractLimit?: number
  /** timeline sessionID  用于多轮对话保持上下文 */
  TimelineSessionID?: string
  /** 允许明确控制是否使用附着已有会话的启动方式 */
  Attach?: boolean
  // Token pressure limit, 当 AI 对话的 token 数量超过这个限制时，需要警告 （40*1024）
  AICallTokenLimit?: number
  /**@deprecated */
  UserPresetPrompt?: string

  // 是否关闭工具执行期间的 interval review(默认: false)
  DisableToolIntervalReview?: boolean
  /**
   * 为 true 时，MaybeTriggerPerceptionAfterAction / MaybeTriggerPerceptionAfterVerification /
   * TriggerPerceptionOnSpin 内直接同步调用 TriggerPerception；默认 false 时为异步 goroutine 调用
   * tip:点击新建会话和切换历史的时候，从历史会话中获取值
   */
  SyncPerceptionTrigger?: boolean
  /** 是否进入任务规划
   *  tip:点击新建会话和切换历史的时候，从历史会话中获取值
   */
  EnablePlan?: boolean
  /**
   * 为 true 时，StartAIReAct 会优先读取同 session_id 已缓存的配置；
   */
  PreferSessionCachedConfig?: boolean
  /**
   *
   */
  Source?: AISource

  EnabledCapabilities?: AIEnabledCapability[]

  /**
   * 任务规划里并发任务的数量
   * 默认：2
   */
  PlanExecTaskConcurrency?: number
  /**
   * 为 true 时 request_plan 走 detached plan 审阅流程；默认 false 时走旧版异步 plan-and-execute。
   * 需配合 EnablePlan=true 才会暴露 request_plan 动作。
   */
  EnableDetachedPlan?: boolean
  /**
   * 执行策略集合（多 Agent / Goal 模式等顶层运行策略）。
   * 与 EnablePlan 可同时勾选；目前策略侧不支持热更新，变更需下次启动生效。
   */
  Strategy?: AIExecutionStrategy

  /**
   * 为 true 时禁用 Memory Triage（智能记忆处理），不创建 AIMemory 实例，
   * 跳过 embedding/DB/AI 调用。适用于轻量级或无状态会话。
   * @default false
   */
  DisableMemoryTriage?: boolean
  /**
   * 启动时绑定的 AI 工作空间。已有会话的绑定保持不变，运行中不会切换。
   */
  WorkSpaceId?: number

  /**
   * 会话级命令执行安全规则总开关覆盖；为 true 时关闭全部内置与自定义规则。
   * 未设置时使用 AIGlobalConfig 中的全局默认值；Yakit 会将当前会话同步到全局配置。
   */
  DisableCommandSecurityRules?: boolean

  /**
   * 会话级内置规则开关覆盖；为 true 时仅关闭内置规则，自定义规则继续生效。
   * 未设置时使用 AIGlobalConfig 中的全局默认值；总开关关闭时不生效。
   */
  DisableBuiltinSyntaxFlowRules?: boolean

  /**
   * Agent 调用模式。
   * - true：Function Call，使用模型原生 tool_calls
   * - false：原生 Action，使用内置 @action 文本协议
   * - undefined：跟随厂商默认（标准厂商为 Function Call，yak-script 为原生 Action，除非开启 EnableNativeToolCalling）
   */
  EnableFunctionCallMode?: boolean
}

/** 执行策略，对应后端 AIExecutionStrategy */
export interface AIExecutionStrategy {
  /** 启用多 Agent 模式：把复杂任务拆成多个并行子 Agent 执行后再汇总 */
  EnableMultiAgent?: boolean
  /** 启用 Goal 模式：达到 GoalMinIterations 之前禁止提前结束 */
  EnableGoalMode?: boolean
  /** Goal 模式下允许 finish 的最小迭代次数，<=0 由服务端默认 */
  GoalMinIterations?: number
  /** Multi 模式下单次 dispatch 子 Agent 数量，<=0 由服务端默认；服务端硬上限 20 */
  MaxSubAgents?: number
  /** Goal 时间窗口（秒）：>0 窗口内拒 finish；-1 永不自动放开；0 不启时间 gate */
  GoalDurationSeconds?: number
  /** Goal 验收条件；非空时 finish 需过 LLM review；空串不启验收 gate */
  GoalAcceptanceCriteria?: string
}

export interface AIEnabledCapability {
  Name: string
  Type: string
}

/** 启动参数及历史配置不再携带旧会话级压缩阈值。 */
export const omitLegacyAIContextLimits = <T extends object>(params: T) =>
  omit(params, ['TimelineContentSizeLimit', 'RuntimeContextSizeLimit'] as const)

/** 仅换算以 KB 存储的 AICallTokenLimit，RuntimeContextSizeLimit 直接传 token 数。 */
export const toServerAIStartParams = <T extends AIStartParams>(params: T): T => ({
  ...params,
  ...(params.AICallTokenLimit !== undefined ? { AICallTokenLimit: params.AICallTokenLimit * 1024 } : {}),
})

export const fromServerAIStartParams = <T extends AIStartParams>(params: T) => ({
  ...omitLegacyAIContextLimits(params),
  ...(params.AICallTokenLimit !== undefined ? { AICallTokenLimit: params.AICallTokenLimit / 1024 } : {}),
  // gRPC 将 int64 时长返回为字符串，恢复配置时统一为预设使用的数字秒数。
  ...(params.Strategy?.GoalDurationSeconds !== undefined
    ? { Strategy: { ...params.Strategy, GoalDurationSeconds: Number(params.Strategy.GoalDurationSeconds) } }
    : {}),
  // gRPC 将 int64 工作空间 ID 返回为字符串。
  ...(params.WorkSpaceId !== undefined ? { WorkSpaceId: Number(params.WorkSpaceId) } : {}),
})

/** AIInputEvent-HotpatchType 的可选值 */
export enum AIInputEventHotPatchTypeEnum {
  HotPatchType_AllowRequireForUserInteract = 'AllowRequireForUserInteract',
  HotPatchType_AgreePolicy = 'AgreePolicy',
  HotPatchType_SyncPerceptionTrigger = 'SyncPerceptionTrigger',
  HotPatchType_EnablePlan = 'EnablePlan',
  HotPatchType_Strategy = 'ExecutionStrategy',
  /** 调整当前会话的目标时限。 */
  HotPatchType_GoalTime = 'GoalTime',
  HotPatchType_SyntaxFlowRules = 'SyntaxFlowRules',

  HotPatchType_EnabledCapabilities = 'EnabledCapabilities',
  HotPatchType_DisabledCapabilities = 'DisabledCapabilities',
  HotPatchType_RuntimeContextSizeLimit = 'RuntimeContextSizeLimit',

  /**@deprecated ai相关配置的热更新不需要前端传了，后端每次都去查询最新的 */
  HotPatchType_AIService = 'AIService',
  HotPatchType_RiskControlScore = 'RiskControlScore',
  HotPatchType_AIModelName = 'ModelName',
}

export enum AIGoalTimeAction {
  /** 未指定操作。 */
  Unspecified = 'AI_GOAL_TIME_ACTION_UNSPECIFIED',
  /** 按秒延长或缩短时限。 */
  Extend = 'AI_GOAL_TIME_ACTION_EXTEND',
  /** 指定绝对截止时间。 */
  SetDeadline = 'AI_GOAL_TIME_ACTION_SET_DEADLINE',
  /** 解除时间限制，允许本轮结束后停止。 */
  Disable = 'AI_GOAL_TIME_ACTION_DISABLE',
  /** 保持目标时间窗口无限开放。 */
  NeverEnding = 'AI_GOAL_TIME_ACTION_NEVER_ENDING',
  /** 从后端当前时间开始设置有限时长。 */
  SetDuration = 'AI_GOAL_TIME_ACTION_SET_DURATION',
}

export interface AIGoalTimePatch {
  /** 对目标时限执行的操作。 */
  Action: AIGoalTimeAction
  /** Extend 的调整秒数，正数延长，负数缩短。 */
  ExtendSeconds?: number
  /** SetDeadline 的截止时间，单位为 Unix 秒。 */
  DeadlineUnix?: number
  /** SetDuration 的持续时间，单位为秒。 */
  DurationSeconds?: number
}

/** AIInputEvent-SyncType 的可选值 */
export enum AIInputEventSyncTypeEnum {
  SYNC_TYPE_UI_INTERACTION = 'ui_interaction',
  /** 获取正在执行的任务树 */
  SYNC_TYPE_PLAN = 'plan',
  SYNC_TYPE_CONSUMPTION = 'consumption',
  SYNC_TYPE_PING = 'ping',
  SYNC_TYPE_PROCESS_EVENT = 'sync_process_event',
  /** 获取队列信息 */
  SYNC_TYPE_QUEUE_INFO = 'queue_info',
  /** 查看上下文 */
  SYNC_TYPE_TIMELINE = 'timeline',
  SYNC_TYPE_KNOWLEDGE = 'enhance_knowledge',
  SYNC_TYPE_UPDATE_CONFIG = 'set_config',
  /** 获取当前会话的记忆列表 */
  SYNC_TYPE_MEMORY_CONTEXT = 'memory_sync',
  SYNC_TYPE_REACT_CANCEL_CURRENT_TASK = 'react_cancel_current_task',
  /** 队列置顶 */
  SYNC_TYPE_REACT_JUMP_QUEUE = 'react_jump_queue',
  /** 移除队列 */
  SYNC_TYPE_REACT_REMOVE_TASK = 'react_remove_task',
  /** 清空队列 */
  SYNC_TYPE_REACT_CLEAR_TASK = 'react_clear_task',
  /** 恢复任务 */
  SYNC_TYPE_RECOVERY_PLAN_AND_EXEC = 'recovery_plan_and_exec',
  /** 取消指定任务 */
  SYNC_TYPE_REACT_CANCEL_TASK = 'react_cancel_task',
  /** 取消指定的任务树上的某个节点 */
  SYNC_TYPE_SKIP_SUBTASK_IN_PLAN = 'skip_subtask_in_plan',
  /** 重跑指定的任务树上的某个节点 */
  SYNC_TYPE_REDO_SUBTASK_IN_PLAN = 'redo_subtask_in_plan',
  /** 获取历史任务列表 */
  SYNC_TYPE_PLAN_EXEC_TASKS = 'plan_exec_tasks',
  /** 加入上下文,这个sync_type,后端返回带sync_id时代表这个操作已经执行;后端那边不存在异步逻辑 */
  SYNC_TYPE_USER_INTERVENTION = 'user_intervention',
  /** 获取历史会话数据 */
  SYNC_TYPE_RECOVERY_HISTORY = 'recovery_history',
  /** 获取能力相关数据 */
  SYNC_CAPABILITY_INVENTORY = 'capability_inventory_sync',
  /** 获取当前会话的全部已加载技能 */
  SYNC_TYPE_SKILL_LOADED = 'skill_loaded_sync',
  /** 分页获取当前会话可加载但尚未加载的技能 */
  SYNC_TYPE_SKILL_AVAILABLE = 'skill_available_sync',
  /** 查询技能详情 */
  SYNC_TYPE_SKILL_DETAIL = 'skill_detail_sync',
  /** 加载指定技能 */
  SYNC_TYPE_LOAD_SKILL = 'load_skill_sync',
  /** 执行分离PLAN */
  SYNC_EXECUTE_DETACHED_PLAN = 'execute_detached_plan',
  /** 关闭浏览器进程 */
  SYNC_CLOSE_BROWSER = 'close_browser_sync',
  /** 请求后端做一次会话快照同步 */
  SYNC_TYPE_SESSION_SNAPSHOT_SYNC = 'session_snapshot_sync',
  /** 请求后端同步 Agent 运行策略快照 */
  SYNC_TYPE_AGENT_POLICY_SNAPSHOT_SYNC = 'agent_policy_snapshot_sync',
  /** 按 task_id 查询已物化的任务详情快照 */
  SYNC_TYPE_TASK_SNAPSHOT = 'task_snapshot_sync',
  /** 查询当前会话的后台执行快照；没有 Manager 时返回空列表且不创建 */
  SYNC_TYPE_ASYNC_EXECUTION = 'async_execution_sync',
  /** 停止一条后台执行，输入 {"execute_id":"exec-..."} */
  SYNC_TYPE_STOP_ASYNC_EXECUTION = 'stop_async_execution_sync',
  /** 向当前任务追加待办（text 必填，id / set_current 可选） */
  SYNC_TYPE_ADD_TODO = 'add_todo_sync',
}

/** 只读数据查询类同步：仅拉取展示数据，不修改任务与配置，发送前置条件不满足时可静默丢弃 */
export const readonlySyncQueryTypes = new Set<`${AIInputEventSyncTypeEnum}`>([
  AIInputEventSyncTypeEnum.SYNC_TYPE_PLAN,
  AIInputEventSyncTypeEnum.SYNC_TYPE_CONSUMPTION,
  AIInputEventSyncTypeEnum.SYNC_TYPE_PING,
  AIInputEventSyncTypeEnum.SYNC_TYPE_QUEUE_INFO,
  AIInputEventSyncTypeEnum.SYNC_TYPE_TIMELINE,
  AIInputEventSyncTypeEnum.SYNC_TYPE_MEMORY_CONTEXT,
  AIInputEventSyncTypeEnum.SYNC_TYPE_PLAN_EXEC_TASKS,
  AIInputEventSyncTypeEnum.SYNC_CAPABILITY_INVENTORY,
  AIInputEventSyncTypeEnum.SYNC_TYPE_SKILL_LOADED,
  AIInputEventSyncTypeEnum.SYNC_TYPE_SKILL_AVAILABLE,
  AIInputEventSyncTypeEnum.SYNC_TYPE_SKILL_DETAIL,
  AIInputEventSyncTypeEnum.SYNC_TYPE_TASK_SNAPSHOT,
  AIInputEventSyncTypeEnum.SYNC_TYPE_ASYNC_EXECUTION,
  AIInputEventSyncTypeEnum.SYNC_TYPE_SESSION_SNAPSHOT_SYNC,
  AIInputEventSyncTypeEnum.SYNC_TYPE_AGENT_POLICY_SNAPSHOT_SYNC,
])

export const isReadonlySyncQuery = (syncType?: `${AIInputEventSyncTypeEnum}`): boolean =>
  !!syncType && readonlySyncQueryTypes.has(syncType)

export interface AIInputEvent {
  UserInteraction?: string
  IsStart?: boolean
  Params?: AIStartParams

  IsConfigHotpatch?: boolean
  HotpatchType?: `${AIInputEventHotPatchTypeEnum}`
  /** GoalTime 热更新参数，仅作用于当前运行中的会话。 */
  GoalTimePatch?: AIGoalTimePatch

  IsInteractiveMessage?: boolean // 是否为交互消息(review)
  InteractiveId?: string // id
  InteractiveJSONInput?: string // {suggestion:"continue"}|{suggestion:"adjust_plan",extra_prompt:"xxx"}

  IsSyncMessage?: boolean
  SyncType?: `${AIInputEventSyncTypeEnum}`
  SyncJsonInput?: string
  SyncID?: string

  IsFreeInput?: boolean
  FreeInput?: string // 自由输入的文本

  /**
   * 问题关联的文件路径
   * @deprecated 改为 AttachedResourceInfo
   * */
  AttachedFilePath?: string[]
  /** 附加资源信息 */
  AttachedResourceInfo?: AttachedResourceInfo[]
  /** 场景 */
  FocusModeLoop?: string
  /**
   * 配置热补丁目标任务的逻辑 ID (AIStatefulTask.GetId)。
   * 非空时，仅当前正在执行且 ID 匹配的任务会应用该热补丁（主要用于能力热更新）。
   */
  TaskId?: string
}
export interface AttachedResourceInfo {
  Key: AttachedResourceKeyEnum
  Type: AttachedResourceTypeEnum
  Value: string | string[]
}
export interface AIOutputI18n {
  Zh: string
  En: string
}

export interface AIOutputEvent {
  SessionId?: string
  ID: number
  CoordinatorId: string
  Type: string
  NodeId: string
  // 系统输出
  IsSystem: boolean
  // AI正常输出
  IsStream: boolean
  // AI思考输出
  IsReason: boolean
  StreamDelta: Uint8Array
  IsJson: boolean
  IsResult: boolean
  Content: Uint8Array
  Timestamp: number
  // 任务索引
  TaskIndex: string
  /**
   * TaskId is the logical task identifier (AIStatefulTask.GetId), distinct from TaskUUID.
   */
  TaskId: string
  /** 是否禁用 markdown 渲染 UI */
  DisableMarkdown: boolean
  /** 是否是同步消息 */
  IsSync: boolean
  /**用于同步消息的 ID */
  SyncID: string
  /** 事件的唯一标识 */
  EventUUID: string
  /** 节点 ID 的展示内容, 包含18n */
  NodeIdVerbose: AIOutputI18n
  /** 内容的类型: markdown / yaklang_code / plain_code / text/plain */
  ContentType: string
  /** 如果是调用工具相关的事件，那么这里是调用的ID */
  CallToolID: string
  /** 如果是 AI 服务相关的事件，那么这里是 AI 服务的名称 */
  AIService: string
  /** 如果是 AI 服务相关的事件，那么这里是 AI 模型的名称 */
  AIModelName: string
}
// #endregion

/** 任务状态枚举 */
export enum AITaskStatus {
  success = 'completed',
  inProgress = 'processing',
  error = 'aborted',
  cancel = 'cancel',
  skipped = 'skipped',
  created = '',
}
export type AITaskStatusType = `${AITaskStatus}`

/** 后台执行状态，对应 asyncexecmanager state */
export enum AsyncExecutionState {
  pending = 'pending',
  running = 'running',
  stopping = 'stopping',
  completed = 'completed',
  failed = 'failed',
  cancelled = 'cancelled',
  timedOut = 'timed_out',
}

export enum AISkillLoadStateEnum {
  /** 未加载 */
  Metadata = 'metadata',
  /** 已加载 */
  Loaded = 'loaded',
}

export enum AINotifyType {
  notify429TypeRateLimited = 'rate_limited',
  notify429TypeQuotaExceeded = 'quota_exceeded',
}

export declare namespace AIAgentGrpcApi {
  /** 会话用量和热更新失败回执；配置从 GetAIModelContext 获取。 */
  export interface ModelContext {
    prompt_tokens?: number
    /** 与已显示的阈值不同时重新查询配置。 */
    threshold_tokens?: number
    error?: string
    /** 用于核对阈值变化或失败回执所属的模型。 */
    context_key?: string
  }

  export type AIModelTier = AIModelTypeEnumType | (string & {})

  export interface AIConsumptionStats {
    cache_hit_token: number
    input_consumption: number
    output_consumption: number
  }

  export interface AIModelConsumptionStats extends AIConsumptionStats {
    provider_type?: string
    model_name?: string
    thinking_level?: string
  }

  /** 上传/下载 Token 量 */
  export interface Consumption extends AIConsumptionStats {
    consumption_uuid: string
    tier_consumption: Partial<Record<AIModelTier, AIConsumptionStats>>
    /** 后端最终生效的会话单模型模式；旧引擎可能不返回 */
    effective_single_model_mode?: boolean
    /** 按逻辑 Tier、实际模型和思考强度聚合的用量；旧引擎可能不返回 */
    tier_model_consumption?: Partial<Record<AIModelTier, AIModelConsumptionStats[]>>
  }

  /** 上下文压力 */
  export interface Pressure {
    current_cost_token_size: number
    model_name: string
    model_tier: AIModelTypeEnumType
    pressure_token_size: number
    timestamp: number
  }

  /**  首字符响应耗时 */
  export interface AIFirstCostMS {
    model_name: string
    model_tier: AIModelTypeEnumType
    ms: number
    provider_name: string
    second: number
    timestamp: number
  }
  /** 总对话耗时 */
  export interface AITotalCostMS {
    model_name: string
    model_tier: AIModelTypeEnumType
    ms: number
    output_bytes: number
    output_duration_ms: number
    provider_name: string
    second: number
    token_rate: number
    timestamp: number
  }

  /** 普通日志 */
  export interface Log {
    /** 等级 */
    level: string
    /** 信息 */
    message: string
  }

  /** 启动任务规划，并通过 coordinator_id 区分流中数据为(自由对话|任务规划) */
  export interface AIStartPlanAndExecution {
    coordinator_id: string
    're-act_id': string
    're-act_task': string
  }

  export interface AIChatThought {
    thought: string
  }

  export interface AIChatResult {
    finished: boolean
    result: string
    success: boolean
    timestamp: number
    /** 在流中已经输出显示了如果为 true, 代表不展示 */
    after_stream: boolean
  }

  /** structured|stream-finished 代表一个流式输出已经结束 */
  export interface AIStreamFinished {
    coordinator_id: string
    duration_ms: number
    event_writer_id: string
    is_reason: boolean
    is_system: boolean
    node_id: string
    start_timestamp: number
    task_index: string
  }

  /**
   * api_request_failed + NodeId ai_call_failure 时 Content(JSON) 结构
   */
  export interface AIApiRequestFailedPayload {
    error_code: string
    model_tier: AIModelTypeEnumType
    provider_name: string
    model_name: string
    cause: string
    liteforge_action: string
  }

  /**
   * todo_list_update + NodeId todo_list 时 Content(JSON) 结构
   */
  export interface TodoListUpdate {
    applied_ops: TodoListUpdateAppliedOps[]
    items: TodoListUpdateItem[]
    iteration_index: number
    satisfied: boolean
    stats: TodoListUpdateStats
    task_id: string
    task_index: string
  }
  export interface TodoListUpdateAppliedOps {
    content: string
    id: string
    op: string
  }

  export interface TodoListUpdateItem {
    id: string
    content: string
    status: AIToDoListStatusEnumType
    /** 历史序号类字段，常为占位 0/1/递增计数，展示时间请用 *_ts / *_seconds */
    created_at: number
    updated_at: number
    /** 真实创建时间（Unix 秒） */
    created_ts?: number
    /** 关闭/结束时间（Unix 秒） */
    closed_ts?: number
    /** 开始执行/获得焦点时间（Unix 秒） */
    focus_started_ts?: number
    /** 已存活秒数（创建至今或至关闭） */
    age_seconds?: number
    /** 存活秒数（与 age_seconds 语义接近，跳过/删除展示用） */
    survival_seconds?: number
    /** 实际执行/聚焦耗时秒数 */
    focus_seconds?: number
    outcome?: string
    reason?: string
    refs?: string[]
    scope_task_id?: string
    scope_task_index?: string
  }

  export interface TodoListUpdateStats {
    deleted: number
    doing: number
    done: number
    pending: number
    skipped: number
  }

  /** review_release 释放消息 */
  export interface ReviewRelease {
    /** review对应的id */
    id: string
    params: any
  }

  /** review 对应的可选项 */
  export interface ReviewSelector {
    id?: string
    value: string
    prompt: string
    prompt_english: string
    allow_extra_prompt: boolean
    allow_params_modification?: boolean
    param_schema: string
  }

  /** 计划内单个任务的详情 */
  export interface PlanTask {
    /** 任务id */
    task_id: string
    /** 审阅树扁平化后的层级（仅前端使用） */
    level?: number
    /** 任务名 */
    name: string
    /** 正文 */
    goal: string
    /** -- */
    semantic_identifier: string
    /** 关联任务名 */
    depends_on?: string[]
    progress?: AITaskStatusType
    subtasks?: PlanTask[]
    /**评阅时树节点是否被删 */
    isRemove: boolean
    /**关联工具 */
    tools: string[]
    /**工具解释描述 */
    description: string
    /**是否为用户添加的节点 */
    isUserAdd?: boolean
    /** 执行工具的总数 */
    total_tool_call_count: number
    /** 执行工具成功的总数 */
    success_tool_call_count: number
    /** 执行工具失败的总数 */
    fail_tool_call_count: number
    /** 任务执行后的总结 */
    summary: string
  }
  /** 改变任务状态 */
  export interface ChangeTask {
    task: {
      /** 任务名 */
      name: string
      /** 正文 */
      goal: string
      /** 任务id */
      task_id: string
      /** 后端供(push_task|pop_task)对应的唯一标识 */
      task_uuid?: string
      /** 后端供pop_task反馈的任务执行状态 */
      task_status?: AITaskStatusType
    }
    type: string
  }
  /** 更新任务状态、收集任务总结 */
  export interface UpdateTaskInfo {
    task: {
      executed: boolean
      executing: boolean
      goal: string
      long_summary: string
      name: string
      summary: string
    }
    type: string
  }
  /** 任务执行的 prompt */
  export interface TaskLog {
    prompt: string
    step: string
    system: boolean
  }

  /** plan_review_require */
  export interface PlanReviewRequire {
    id: string
    plans: { root_task: PlanTask }
    selectors: ReviewSelector[]
    plans_id: string
  }
  /** plan_task_analysis 计划树中任务的补充解释和工具数据 */
  export interface PlanReviewRequireExtra {
    description: string
    task_id: string
    keywords: string[]
    plans_id: string
  }

  /** detached plan 审阅-计划详情 */
  export interface DetachedPlan {
    root_task: PlanTask
    facts: string
    document: string
  }

  /** detached_plan_require 响应结构 */
  export interface DetachedPlanRequire {
    coordinator_id: string
    detached: boolean
    id: string
    plan_payload: string
    plans: DetachedPlan
    plans_id: string
    're-act_id': string
    're-act_task': string
    selectors: ReviewSelector[]
    session_id: string
  }

  /**
   * 计划树Card中固定的工具和技能数据
   */
  export interface PlanItemDetailsFixedItem {
    name: string
    verbose_name: string
    description: string
    category: 'tool' | 'mcp_server' | 'forge' | 'skill' | 'yak_plugin' | 'mcp'
    skill_load_state?: `${AISkillLoadStateEnum}` | ''
    /** 技能占用的上下文 Token 数 */
    token_count?: number
  }

  /**
   * 任务树Card中动态生成的工具和技能数据
   */
  export interface PlanItemDetailsDynamicToolItem {
    name: string
    verbose_name: string
    description: string
    /**
     * 常见值：tool / yak_plugin / mcp
     */
    category: 'tool' | 'yak_plugin' | 'mcp'
  }
  export interface PlanItemDetailsDynamicSkillsItem {
    name: string
    description: string
    category: 'skill'
    /**
     * metadata:未加载
     * loaded: 已加载
     */
    skill_load_state: `${AISkillLoadStateEnum}` | ''
    /** 技能占用的上下文 Token 数 */
    token_count?: number
  }
  export interface PlanItemDetailsDynamicForgesItem {
    name: string
    description: string
    category: 'forge'
  }
  export interface PlanItemDetails {
    fixed: {
      tools: PlanItemDetailsFixedItem[]
      mcp_servers: PlanItemDetailsFixedItem[]
      forges: PlanItemDetailsFixedItem[]
      skills: PlanItemDetailsFixedItem[]
    }
    dynamic: {
      tools: PlanItemDetailsDynamicToolItem[]
      skills: PlanItemDetailsDynamicSkillsItem[]
      forges: PlanItemDetailsDynamicForgesItem[]
    }
  }

  export interface PerceptionData {
    summary: string
    topics: string[]
    keywords: string[]
    changed: boolean
    confidence: number
    trigger: string
    epoch: number
    /**
     * none 意图方向未变
     * drift 轻微漂移，不触发昂贵下游刷新
     * pivot 方向性 pivot，触发能力/知识补充
     */
    intent_shift: 'none' | 'drift' | 'pivot'
    timestamp: number
  }

  /** session_snapshot.tasks 中的轻量任务索引 */
  export interface SessionSnapshotTaskSummary {
    task_id: string
    task_index?: string
    task_name?: string
    attempt: number
    status: string
    is_final: boolean
    updated_at: number
    todo_stats?: TodoListUpdateStats
  }

  /** 会话级后台执行的单条摘要，对应 asyncexecmanager.Summary */
  export interface AsyncExecutionSummary {
    execute_id: string
    metadata?: {
      name?: string
      attributes?: Record<string, string>
    }
    state?: AsyncExecutionState
    created_at?: string
    started_at?: string
    ended_at?: string
    error?: string
    cancel_reason?: string
    revision?: number
  }

  /**
   * structured/async_execution 与 async_execution_sync、stop_async_execution_sync 共用的快照。
   * revision 在同一个 ReAct 会话的 Manager 内单调递增，晚到的旧响应按它丢弃。
   * Manager 挂在会话上惰性创建、跨任务轮次复用，不会随任务重建、也不会把 revision 从头计数。
   * 列表一律读 executions：后端 BuildAsyncExecutionSnapshot 保证该字段是数组（空则为 []）。
   * stop 成功时也会带回完整 executions，前端写入列表即可刷新，不必再合并 execution。
   */
  export interface AsyncExecutionSnapshot {
    revision: number
    session_id?: string
    current_task_id?: string
    running_count: number
    updated_at: number
    executions: AsyncExecutionSummary[]
    /**
     * 仅 stop_async_execution_sync 成功时附带的那一条刚停止的摘要，方便调用方识别目标。
     * 不是停止响应的唯一载荷，也不会替代 executions；查询/推送通常省略该字段。
     */
    execution?: AsyncExecutionSummary
    error?: string
  }

  /** skill_loaded / skill_available 返回的当前会话技能清单项 */
  export interface SkillListEntry {
    name: string
    verbose_name: string
    description: string
    type: string
    stage: string
    position: string
    is_fixed: boolean
    data: {
      skill_load_state: `${AISkillLoadStateEnum}` | ''
      token_count?: number
    }
  }

  /** skill_loaded 返回的全部已加载技能 */
  export interface SkillLoadedResponse {
    skills: SkillListEntry[]
    total: number
  }

  /** skill_available 返回的可加载技能分页 */
  export interface SkillAvailableResponse extends SkillLoadedResponse {
    page: number
    page_size: number
    has_more: boolean
  }

  /** 可加载技能查询失败时返回错误，不携带分页信息 */
  export interface SkillAvailableErrorResponse {
    skills: SkillListEntry[]
    query: string
    error: string
  }

  /** skill_detail 返回的技能详情；有 error 时展示后端错误 */
  export interface SkillDetail {
    name: string
    loaded: boolean
    prompt_content?: string
    skill_md?: string
    file_tree?: string
    url?: string
    error?: string
    meta?: {
      name: string
      description: string
      license?: string
      compatibility?: string
      metadata?: Record<string, string>
      disable_model_invocation?: boolean
      body?: string
    }
  }

  /** session_snapshot / task_snapshot 内的扁平能力清单项 */
  export interface CapabilityInventoryItem {
    name: string
    verbose_name?: string
    description?: string
    /** mcp | aitool | plugin | skill | forge | mcp_server */
    type: 'mcp' | 'aitool' | 'plugin' | 'skill' | 'forge' | 'mcp_server'
    /** loaded | metadata | schema | description */
    stage: 'loaded' | 'metadata' | 'schema' | 'description'
    /** FrozenBlock | Dynamic | SemiDynamic */
    position: 'FrozenBlock' | 'Dynamic' | 'SemiDynamic'
    is_fixed?: boolean
    data?: Record<string, string | number | boolean>
  }

  export interface SessionSnapshotPerception {
    summary?: string
    topics?: string[]
    keywords?: string[]
    confidence?: number
    changed?: boolean
    epoch?: number
    last_trigger?: string
    intent_shift?: PerceptionData['intent_shift']
    last_update_at?: number
    knowledge?: {
      query?: string
      knowledge_bases?: string[]
      content?: string
    }
  }

  /** 用户挂到本会话的浏览器设备（browser bridge），非 Agent 自启的 Rod */
  export interface SessionSnapshotAttachedBrowser {
    device_id: string
    name?: string
    browser_ref?: string
  }

  /** 用户钉选的文件或目录引用；不含 file_content / 可写代码槽 */
  export interface SessionSnapshotAttachedFile {
    path: string
    /** text | image | directory | binary | missing */
    kind?: string
    size?: number
  }

  /** 用户为本会话挂上的知识库范围 */
  export interface SessionSnapshotAttachedKnowledgeBase {
    name?: string
    /** name | all | auto */
    selection?: string
    note?: string
  }

  /** session_snapshot.attached_resources：用户挂上的浏览器 / 文件 / 知识库 */
  export interface SessionSnapshotAttachedResources {
    browsers?: SessionSnapshotAttachedBrowser[]
    files?: SessionSnapshotAttachedFile[]
    knowledge_bases?: SessionSnapshotAttachedKnowledgeBase[]
  }

  export type ClarificationCanonicalStatus =
    | 'pending'
    | 'submitted'
    | 'skipped'
    | 'expired'
    | 'cancelled'
    | 'resolved'
    | 'deferred'

  export interface SessionSnapshotClarificationStats {
    total: number
    pending: number
    submitted: number
    skipped: number
    expired: number
    cancelled: number
    resolved: number
    deferred: number
  }

  export interface SessionSnapshotClarificationItem {
    id: string
    task_id?: string
    mode: 'blocking' | 'async'
    kind: 'choice' | 'form' | 'open' | 'handoff'
    recipient_kind?: 'conversation' | 'tool'
    server_name?: string
    title?: string
    summary: string
    state: 'pending' | 'submitted' | 'skipped' | 'expired' | 'cancelled'
    resolution?: 'resolved' | 'deferred'
    resolve_reason?: string
    answer?: string
    touched?: boolean
    created_at?: number
    updated_at?: number
  }

  export interface SessionTaskClarificationSnapshot {
    items: SessionSnapshotClarificationItem[]
    stats: SessionSnapshotClarificationStats
  }

  export interface SessionSnapshotClarificationTaskSummary {
    task_id: string
    stats: SessionSnapshotClarificationStats
    items: SessionSnapshotClarificationItem[]
  }

  export interface SessionSnapshotClarificationSummary {
    stats: SessionSnapshotClarificationStats
    by_task: SessionSnapshotClarificationTaskSummary[]
  }

  export interface SessionSnapshot {
    current_round?: number
    /** 当前逻辑轮次开始的 Unix 秒时间戳；同一轮重试保持不变，尚无顶层轮次时为 0。 */
    current_round_start_at?: number
    total_rounds?: number
    revision: number
    updated_at: number
    execution: {
      task_name: string
      status: string
      started_at: number
      ended_at: number
      tool_call_success: number
      tool_call_failed: number
      tool_call_total: number
      /** 区间合并后的有效执行秒数。展示优先用它；旧快照可能缺这个字段 */
      execution_seconds?: number
      /** 由 execution_seconds / 60 派生，只适合分钟级模糊展示 */
      execution_minutes: number
      http_flow_count: number
      risk_count: number
      risk_level_count: {
        critical: number
        high: number
        warning: number
        low: number
        info: number
        other: number
        total: number
      }
      modified_file_count: number
      /** 后端快照上报的 ReAct 主循环迭代轮数 */
      execution_rounds?: number
      file_operation_count?: number
      file_operations?: {
        path: string
        read_count?: number
        write_count?: number
        added_lines?: number
        removed_lines?: number
        last_action?: string
        last_at?: number
        diff_unavailable?: boolean
        binary?: boolean
      }[]
      file_operations_truncated?: boolean
    }
    background_processes: {
      type: 'browser' // 枚举，目前值只有 browser
      process_id: string // 进程ID，关闭的唯一标识，关闭进程时会用到
      process_name: string
      status: 'running' // 枚举，目前只有 running
      started_at: number
    }[]
    perception?: SessionSnapshotPerception
    capabilities?: CapabilityInventoryItem[]
    attached_resources?: SessionSnapshotAttachedResources
    tasks?: SessionSnapshotTaskSummary[]
    clarifications?: SessionSnapshotClarificationSummary
  }

  export interface AgentPolicySnapshot {
    schema_version: number
    revision: number
    updated_at: number
    server_time: number
    goal: {
      enabled: boolean
      effective: boolean
      min_iterations: number
      acceptance_criteria?: string
      time_limit: {
        enabled: boolean
        mode: 'disabled' | 'deadline' | 'never_ending'
        deadline_at: number
        configured_duration_seconds: number
        revision: number
      }
    }
    multi_agent: {
      enabled: boolean
      effective: boolean
      prefer_dispatch: boolean
      max_concurrency: number
    }
    plan: {
      enabled: boolean
      effective: boolean
      detached: boolean
      task_concurrency: number
      allow_user_interact: boolean
      max_user_interactions: number
      allow_subagents: boolean
    }
  }

  /** task_snapshot_sync 回包中的待办投影 */
  export interface SessionTaskTodoSnapshot {
    items: TodoListUpdateItem[]
    stats: TodoListUpdateStats
    open_todos?: unknown[]
    current_todo_id?: string
    closed_todos?: unknown[]
  }

  /** task_snapshot_sync 回包：按 task_id 物化的任务详情 */
  export interface SessionTaskSnapshot {
    task_id: string
    task_index?: string
    task_name?: string
    attempt: number
    status: string
    is_final: boolean
    revision: number
    updated_at: number
    snapshot?: SessionSnapshot
    todo?: SessionTaskTodoSnapshot
    clarifications?: SessionTaskClarificationSnapshot
  }

  /** task_review_require */
  export interface TaskReviewRequire {
    id: string
    long_summary: string
    selectors: ReviewSelector[]
    short_summary: string
    task: PlanTask
  }

  /** AI 对 review 数据的风险评估 */
  export interface AIReviewJudgement {
    /** 对应 tool_review 的 id */
    interactive_id: string
    /** review 操作的得分 */
    score?: number
    /** 多少秒后自动执行 review 的 continue 操作 */
    seconds?: number
    /** AI 判断的风险阈值 */
    level?: string
    /** level 字段对应 UI 展示内容(由前端独立赋值) */
    levelLabel?: string
    /** AI 判断使用的意图 */
    reason?: string
  }

  /** tool_use_review_require */
  export interface ToolUseReviewRequire {
    id: string
    params: Record<string, any>
    selectors: ReviewSelector[]
    reason: string
    tool: string
    tool_description: string
    /** 前端自定义字段-展示 ai 评分使用 */
    aiReview?: AIReviewJudgement
  }

  /** exec_aiforge_review_require */
  export interface ExecForgeReview {
    id: string
    forge_name: string
    forge_verbose_name: string
    forge_desc: string
    forge_params: Record<string, any>
    selectors: ReviewSelector[]
    /** 前端自定义字段-展示 ai 评分使用 */
    aiReview?: AIReviewJudgement
  }

  /** AI交互 review 的选项数据 */
  export interface AIRequireOption {
    index: number
    value?: string
    prompt_title: string
    prompt: string
  }
  /** require_user_interactive */
  export interface AIReviewRequire {
    id: string
    prompt: string
    /** 澄清、迭代续期等交互通过 options 下发快捷选项 */
    options?: AIRequireOption[]
    /** 安全规则人工询问通过 selectors 下发选项，allow_extra_prompt 决定展示位置 */
    selectors?: ReviewSelector[]
  }

  /** 工具相关信息、执行结果与总结 */
  export interface AIToolCall {
    /** 工具 ID */
    call_tool_id: string
    /** 工具执行状态 */
    status?: string
    /** 工具执行失败原因 */
    error?: string
    /** 工具执行总结(不论成功失败) */
    summary?: string
    /** 工具名和工具描述 */
    tool?: { name?: string; description?: string; verbose_name_i18n?: AIOutputI18n; mcp_tool_name?: string }
    /** 间隔时间(ms) */
    duration_ms: number
    /** 间隔时间(s) */
    duration_seconds: number
    /** 结束时间戳(s) */
    end_time: number
    /** 结束时间戳(ms) */
    end_time_ms: number
    /** 开始时间戳(s) */
    start_time: number
    /** 开始时间戳(ms) */
    start_time_ms: number
    /** 工具执行的理由 */
    reason?: string
    /** 是否正在生成参数 */
    isProcessingParams?: boolean
  }
  /** 工具执行时的可选操作(tool_call_watcher) */
  export interface AIToolCallWatcher {
    call_tool_id: string
    /** 选项传递的对应 InteractiveId */
    id: string
    /** 选项列表 */
    selectors: ReviewSelector[]
    tool: string
    tool_description: string
  }

  /** 工具执行时的更新文件目录路径 */
  export interface AIToolCallDirPath {
    call_tool_id: string
    dir_path: string
  }

  /** 插件结果输出信息(yak_exec_result) */
  export interface AIPluginExecResult extends Partial<Omit<ExecResult, 'Message'>> {
    Message: string
  }
  /** 插件结果数据 */
  export interface AICardMessage extends StreamResult.Message {}
  /** 插件结果-卡片数据 */
  export interface AICard extends StreamResult.Card {}
  export interface AICacheCard extends HoldGRPCStreamProps.CacheCard {}
  export interface AIInfoCard extends HoldGRPCStreamProps.InfoCards {}

  /** structured|timeline 类型数据结构 */
  export interface TimelineDumpOpt {
    timestamp: string
    type: string
    content: string
  }
  export interface TimelineDump {
    dump: string
    entries: TimelineDumpOpt[]
    limit: number
    total_entries: number
  }

  /** 文件系统操作相关 */
  export interface FileSystemPin {
    path: string
    timestamp: number
  }

  /** 工具决策总结相关 */
  export interface ToolCallDecision {
    action: string
    call_tool_id: string
    summary: string
    i18n: { zh: string; en: string }
  }

  /** 问题队列状态变化 */
  export interface QuestionQueueStatusChange {
    /** 场景 */
    focus_mode: string
    /** 问题ID */
    react_task_id: string
    /** 问题内容 */
    react_task_input: string
    /** 移除队列的原因 */
    reason?: string
    /** 前端发送用户问题时，自定义的UUID */
    react_task_user_input_uuid: string
    /** 输入来源；schedule 表示由定时任务触发 */
    react_task_input_source?: string
    react_task_schedule_uuid?: string
    react_task_schedule_name?: string
    react_task_scheduled_at?: string
    react_task_schedule_trigger?: string
    /** 出队前的问题队列长度 */
    queue_len: number
  }
  export interface QuestionQueueItem {
    created_at: string
    focus_mode: string
    id: string
    is_recovery: boolean
    status: AITaskStatusType
    user_input: string
    user_input_uuid?: string
    input_source?: string
    schedule_uuid?: string
    schedule_name?: string
    scheduled_at?: string
    schedule_trigger?: string
  }
  /** 问题队列信息 */
  export interface QuestionQueues {
    current_task?: QuestionQueueItem
    is_processing: boolean
    queue_empty: boolean
    queue_name: string
    tasks: QuestionQueueItem[]
    total_tasks: number
  }
  /** 问题状态变化消息 */
  export interface ReactTaskChanged {
    react_task_id: string
    react_task_now_status: AITaskStatusType
    react_task_old_status: string
  }

  /** 自由对话子 agent 任务创建消息 */
  export interface CasualCreated {
    react_task_status: AITaskStatusType
    react_user_input: string
    react_task_id: string
    react_task_uuid: string
    react_task_name: string
    react_task_is_sub_agent: boolean
  }

  /** 准备执行任务规划的问题id(react_task_id) */
  export interface ReactTaskToAsync {
    task_id: string
    loop_name: string
    task_index: string
    task_user_input: string
  }

  /** stream类型消息的参考补充消息 */
  export interface ReferenceMaterialPayload {
    event_uuid: string
    payload: string
    type: string
  }

  /** 实时时间线-单个时间点的数据 */
  export interface TimelineItem {
    deleted: boolean
    timestamp: number
    id: number
    /** 可选类型 "user_input" "tool_result", "user_interaction", "text", "raw" */
    type: string
    entry_type?: string
    /** 任务ID */
    task_id?: string
    /** 实际内容 */
    content: string
    /** 原始文本（用于调试） */
    raw_text?: string

    ShrinkResult?: string
    ShrinkSimilarResult?: string
  }

  /** 记忆数据-单项 */
  export interface MemoryEntry {
    id: string
    /** @description 可以传空，前端没有用到 */
    created_at: string
    created_at_timestamp: number
    content: string
    tags: string[]
    c_score: number
    o_score: number
    r_score: number
    e_score: number
    p_score: number
    a_score: number
    t_score: number
    core_pact_vector: number[]
    potential_questions: string[]
    /**记忆库页面有的数据，ai页面没有的 */
    memory_id?: string
  }
  /** 记忆列表 */
  export interface MemoryEntryList {
    memories: MemoryEntry[]
    memory_pool_limit: number
    memory_session_id: string
    total_memories: number
    total_size: number
    score_overview: {
      A_total: number
      C_total: number
      E_total: number
      O_total: number
      P_total: number
      R_total: number
      T_total: number
    }
  }

  /** 任务规划历史数据-任务进度信息 */
  export interface PlanHistoryProgress {
    total_tasks: number
    completed_tasks: number
    skipped_tasks: number
    aborted_tasks: number
    current_index: number
    current_task_index: string
    current_task: string
    current_goal: string
    phase: 'NotCompleted' | 'Completed'
    updated_at: number
  }
  /** 任务规划历史数据 */
  export interface PlanHistory {
    coordinator_id: string
    created_at: string
    created_at_unix: number
    session_id: string
    task_progress: PlanHistoryProgress
    task_tree: AITaskInfoProps[]
    updated_at: string
    updated_at_unix: number
    /** 任务树根节点的name(前端逻辑，仅供UI使用) */
    root_task_name: string
  }

  /** 通知消息 */
  export interface Notify {
    /** 警告提示类型，用于前端路由和样式区分 */
    type: AINotifyType
    warning_type: string
    /** 面向用户展示的提示内容，可能包含换行 */
    content: string
    /** 警告提示持续时间，单位秒 */
    duration: number
    /** 警告提示持续时间，单位毫秒 */
    duration_ms: number
    /** 警告提示持续时间，单位秒 */
    duration_seconds: number
    /** 警告提示时间戳 */
    timestamp: number
  }

  export interface SubForgeTaskNode {
    task_id?: string
    name: string
    goal?: string
    progress?: '' | 'processing' | 'completed' | 'aborted' | 'skipped'
    subtasks?: SubForgeTaskNode[]
  }

  export interface SubForgeTaskTree {
    parent_coordinator_id: string
    parent_task_id: string
    parent_task_uuid: string
    call_tool_id: string
    child_coordinator_id: string
    tool_name: string
    revision: number
    status: 'running' | 'succeeded' | 'failed' | 'cancelled' | 'timed_out'
    task_tree: SubForgeTaskNode | null
  }

  /** 任务规划历史列表 */
  export interface PlanHistoryList {
    sub_forge_task_trees?: SubForgeTaskTree[]
    records: PlanHistory[]
    total: number
    session_id: string
  }

  /** http流量数据产生时的通知 */
  export interface HTTPTrafficNotice {
    http_flow_count: number
    runtime_id: string
  }
  /** risk流量数据产生时的通知 */
  export interface RiskTrafficNotice {
    risk_count: number
    runtime_id: string
  }

  /** 上下文成分 */
  export interface AIContextSections {
    key: string
    label: string
    role: string
    /** 与 role 对应的中文名（新版 prompt_profile sections） */
    role_zh?: string
    included: boolean
    can_compress: boolean
    bytes: number
    lines: number
    summary?: string
    children?: AIContextSections[]
    estimated_tokens: number
  }

  /**
   * 编辑器代码变更事件的共享 wire 形状（对齐后端 loopinfra.CodeChangeEvent）。
   * yaklang_code_change / syntaxflow_rule_change 字段一致，仅 EventType 分流到不同页。
   */
  export interface CodeChange {
    op: string
    code: {
      content: string
      path?: string
      summary?: string
      version: number
      change_id?: string
      line_base?: number
      /** op=patch 时描述如何把 content 片段合入文件（对齐 CodePatchMeta） */
      patch?: CodePatchMeta
    }
    reason?: string
    source_action?: string
  }

  /** op=patch 的合入元数据（对齐后端 loopinfra.CodePatchMeta） */
  export interface CodePatchMeta {
    kind: 'line_range' | 'snippet' | 'insert' | 'delete' | 'full'
    start_line?: number
    end_line?: number
    insert_line?: number
    old_snippet?: string
  }

  /** @deprecated 请优先使用 CodeChange；保留兼容 Yak Runner 命名 */
  export type YaklangCodeChange = CodeChange

  /**
   * syntaxflow_rule_change：与 CodeChange 同结构，
   * 独立事件类型供 IRify「规则编写」审阅分流，不与 Yak Runner 混用。
   */
  export type SyntaxFlowRuleChange = CodeChange
  /** prompt_profile 中按 role 拆分的字节统计项 */
  export interface PromptProfileRoleStat {
    role_name: string
    role_name_zh?: string
    role_bytes: number
    role_tokens: number
  }

  /** 上下文字节统计和上下文成分 */
  export interface ContextStatsSections {
    loop_name: string
    nonce: string
    /** 总字节数 */
    prompt_bytes: number
    prompt_tokens: number
    prompt_lines: number
    section_count: number
    included_section_count: number
    /** 按 role 的字节拆分 */
    role_stats?: PromptProfileRoleStat[]
    compressible_bytes: number
    fixed_bytes: number
    sections: AIContextSections[]
  }

  export interface AIToolCallParams {
    call_tool_id: string
    params: ToolUseReviewRequire['params']
  }

  export interface HttpFuzzRequestChange {
    op: string
    request: {
      raw: string
      is_https: boolean
      summary: string
      version: number
    }
    source_action: string
  }

  /** `http_flow_fuzz_status` 事件中 progress 内状态码聚合项（最多前 3 项） */
  export interface HttpFlowFuzzStatusStatusCount {
    code: number
    count: number
  }
  /** `http_flow_fuzz_status` 事件中 progress 内响应体长度聚合项（最多前 3 项） */
  export interface HttpFlowFuzzStatusResponseLengthGroup {
    body_length: number
    count: number
  }
  /** `http_flow_fuzz_status` 的 working 状态携带的结构化进度 */
  export interface HttpFlowFuzzStatusProgress {
    total_requests: number
    successful_responses: number
    failed_requests: number
    saved_httpflow_count: number
    /** 最近一次响应状态码，可能缺失 */
    last_status_code?: number
    /** 平均响应耗时（毫秒），可能缺失 */
    average_response_ms?: number
    interesting_sample_num: number
    status_counts: HttpFlowFuzzStatusStatusCount[]
    response_length_groups: HttpFlowFuzzStatusResponseLengthGroup[]
  }
  /**
   * `http_flow_fuzz_status` 事件载荷（Type: http_flow_fuzz_status，IsJson: true）。
   * fuzz_id 与 runtime_id 同值，可作为卡片主键；start / working / finish 共用同一 fuzz_id。
   */
  export type GetHttpFlowFuzzStatus =
    | {
        status: 'start'
        fuzz_id: string
        runtime_id: string
        /** 发包动作原因与目的说明 */
        reason: string
        /** @deprecated 兼容旧载荷 */
        action_name?: string
      }
    | {
        status: 'working'
        fuzz_id: string
        runtime_id: string
        reason: string
        action_name?: string
        progress: HttpFlowFuzzStatusProgress
      }
    | {
        status: 'finish'
        fuzz_id: string
        runtime_id: string
        reason: string
        action_name?: string
      }

  export interface RecoveryHistory {
    block_count: number
    event_count: number
    has_more: boolean
    next_start_id: number
    requested_start_id: number
    session_id: string
  }

  export interface ReportFinishPayload {
    report_path: string
    title: string
    summary_markdown: string
  }

  /** 跳过计划子任务（skip_subtask_in_plan）请求的响应 */
  export interface SkipSubtaskInPlan {
    message: string
    reason: string
    subtask_id: string
    subtask_index: string
    subtask_name: string
    success: boolean
  }
}

// #region AI相关普通接口的请求和定义结构
export interface AIEventFilter {
  EventUUIDS?: string[]
  EventType?: string[]
  CoordinatorId?: string[]
  TaskIndex?: string[]
  TaskUUID?: string[]
  SessionID?: string
  /** call_tool_id */
  ProcessID?: string
  NodeId?: string[]
  /** 默认是AND关系，也就是多条件同时满足，如果UseOR是true，那是满足任一条件即可 */
  UseOR?: boolean
}

/** QueryAIEvent 接口请求 */
export interface AIEventQueryRequest {
  Filter?: AIEventFilter
  ProcessID?: string
  Pagination?: PaginationSchema
}
/** QueryAIEvent 接口响应 */
export interface AIEventQueryResponse {
  Events: AIOutputEvent[]
  Pagination: PaginationSchema
  Total: number
}

/** DeleteAIEvent 接口请求 */
// export interface AIEventDeleteRequest {
//     Filter?: AIEventFilter
//     ClearAll?: boolean
// }

// export interface AITaskDeleteRequest {
//     Filter?: AIEventFilter
// }

/** GetRandomAIMaterials 接口请求 */
export interface GetRandomAIMaterialsRequest {
  Limit: number
}
export interface GetRandomAIMaterialsResponse {
  KnowledgeBaseEntries: KnowledgeBaseEntry[]
  AITools: AITool[]
  AIForges: AIForge[]
}

/** AI-Log Export */
export interface ExportAILogsRequest {
  SessionID?: string
  CoordinatorIDs?: string[]
  ExportDataTypes: string[]
  OutputPath?: string
  MemoryID?: string
}
export interface ExportAILogsResponse {
  FilePath: string
}
// #endregion
//#region GetAIReActRecommendedSkills/UpdateAIReActRecommendedSkill/ResetAIReActRecommendedSkill接口
export interface AIReActRecommendedSkill extends AIEnabledCapability {
  DisplayNameZhCN: string
  Description: string
  /** 当前生效的 Markdown 正文（不含 YAML frontmatter），可由用户编辑 */
  Content: string
  /** 当前正文是否与内置默认正文不同 */
  IsModified: boolean
}

export interface GetAIReActRecommendedSkillsResponse {
  Data: AIReActRecommendedSkill[]
}

export interface UpdateAIReActRecommendedSkillRequest {
  Name: string
  Content: string
}
// #endregion

//#region AIReActSchedule相关接口  AIReActScheduleSpec ~ RunAIReActScheduleNowRequest
export interface AIReActScheduleSpec {
  /** RFC 5545 recurrence rule, for example RRULE:FREQ=DAILY;INTERVAL=1. */
  RRule: string
  /** IANA timezone, for example Asia/Shanghai. */
  Timezone: string
  /** First eligible occurrence as a Unix timestamp in seconds. */
  StartAt: number
}

export interface AIReActSchedulePayload {
  Prompt: string
  StartParams: AIStartParams
  AttachedResourceInfos?: AttachedResourceInfo[]
  FocusModeLoop?: string
}

export interface AIReActSchedule {
  Id?: number
  UUID: string
  Name: string
  /** active | paused | completed */
  Status: string
  /** continue_session | new_session_per_run */
  TargetMode: string
  TargetSessionID?: string
  Payload: AIReActSchedulePayload
  Schedule: AIReActScheduleSpec
  NextRunAt?: number
  LastRunAt?: number
  MisfireGraceSeconds?: number
  MaxRuntimeSeconds?: number
  PauseReason?: string
  LastError?: string
  CreatedAt?: number
  UpdatedAt?: number
  /** The user's original scheduling request before task-prompt normalization. */
  OriginalRequest?: string
  /** The chat in which this schedule was created. Informational for isolated runs. */
  CreatedFromSessionID?: string
  /** succeeded | failed | skipped | cancelled | interrupted | needs_attention */
  LastOutcome?: string
  /** Stable machine-readable reason, e.g. session_busy or scheduler_capacity. */
  LastSkipReason?: string
  LastStartedAt?: number
  LastFinishedAt?: number
}

export interface CreateAIReActScheduleRequest {
  Schedule: AIReActSchedule
}

export interface UpdateAIReActScheduleRequest {
  Schedule: AIReActSchedule
}

export interface DeleteAIReActScheduleRequest {
  UUID: string
}

export interface GetAIReActScheduleRequest {
  UUID: string
}

export interface AIReActScheduleFilter {
  UUIDs?: string[]
  Status?: string[]
  Keyword?: string
  TargetSessionIDs?: string[]
  TargetModes?: string[]
  CreatedFromSessionIDs?: string[]
}

export interface QueryAIReActSchedulesRequest {
  Pagination: Paging
  Filter: AIReActScheduleFilter
}

export interface QueryAIReActSchedulesResponse {
  Pagination: Paging
  Data: AIReActSchedule[]
  Total: number
}

export interface SetAIReActScheduleEnabledRequest {
  UUID: string
  Enabled: boolean
}

export interface PreviewAIReActScheduleTimesRequest {
  Schedule: AIReActScheduleSpec
  Count: number
  /** Preview strictly after this Unix timestamp. Zero means now minus one second. */
  AfterTimestamp: number
}

export interface PreviewAIReActScheduleTimesResponse {
  Timestamps: number[]
}

export interface RunAIReActScheduleNowRequest {
  UUID: string
}
// #endregion
