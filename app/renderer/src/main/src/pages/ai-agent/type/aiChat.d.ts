import type { SessionLifecycle } from '@/pages/ai-re-act/hooks/sessionLifecycle'
import type { AIAgentGrpcApi, AIInputEvent, AIStartParams, AISource } from '@/pages/ai-re-act/hooks/grpcApi'
import type {
  ModelContextState,
  PlanItemDetailsData,
  AIChatQSData,
  AIToolImageReference,
} from '@/pages/ai-re-act/hooks/aiRender'
import type { AISkillListItem } from '@/pages/ai-re-act/aiRightPanel/AISkillLoadingPane/aiSkillList/type'
import type { PaginationSchema } from '@/pages/invoker/schema'
import type { AIForge, AIFocus } from './forge'
import type { AITool } from './aiTool'
import type { KnowledgeBaseItem } from '@/pages/KnowledgeBase/hooks/useKnowledgeBase'
import type { AIBrowserInstance } from '../browserInstances/browserInstanceStore'
import type { FileNodeProps } from '@/pages/yakRunner/FileTree/FileTreeType'
import type { AIChatSubmitParams } from '../aiAgentChat/type'
import type { AIChatInputDraft } from '../template/type'

export interface AIFileMaterialData {
  path: string
  isFolder: boolean
  name?: string
  size?: number
  stats?: Record<string, unknown>
}

/** 当前会话输入框中尚未发送的资料。 */
export interface AIDraftMaterials {
  attachments: AIFileMaterialData[]
  skills: AIForge[]
  knowledgeBases: KnowledgeBaseItem[]
  tools: AITool[]
  files: (FileNodeProps | AIFileMaterialData)[]
  browsers: AIBrowserInstance[]
  scenarios: AIFocus[]
}

/** 上下文字节统计 */
export interface AIContextStatsDetail {
  prompt_bytes: AIAgentGrpcApi.ContextStatsSections['prompt_bytes']
  prompt_tokens: AIAgentGrpcApi.ContextStatsSections['prompt_tokens']
  data: {
    times: number[]
    /** 供图表 tooltip 占比 */
    total_prompt_bytes: number[]
    /** 供图表 tooltip 占比 */
    total_prompt_tokens: number[]
    /** 首次非空 role_stats 锁定顺序；后续多余 role 丢弃 */
    role_order: string[]
    role_labels: Record<string, string>
    role_series: Record<string, number[]>
    role_tokens: Record<string, number[]>
  }
}

/** 上下文成分 */
export interface AIContextSectionsDetail {
  summary: Map<string, string>
  sections: AIAgentGrpcApi.AIContextSections[]
}

/** UI-chat 信息 */
export interface AISession {
  /**
   * true：已预分配 ID，尚未绑定为正式会话。
   * false / undefined：正式会话，包括历史会话。
   */
  isDraftSession?: boolean
  /** 本次展示的稳定 key，临时会话正式化时不重建列表。 */
  viewKey?: string
  /** 唯一标识 */
  Id: string
  /** 对话名称 */
  Title: string
  /** 对话问题 */
  question: string
  /** 时间 */
  CreatedAt: number
  /** 更新时间 */
  UpdatedAt: number
  /** 是否已初始化标题 */
  TitleInitialized: boolean
  /** 会话 session */
  SessionID: string
  /** 历史流量表和风险表 run_time_id */
  RelatedRuntimeIDs?: string[]
  /** 最后使用时间 */
  LastUsedAt: number
  /** 会话来源 */
  Source: AISource
  /** AI 启动参数 */
  /** 会话配置在前端统一使用 KB，后端响应在 API 边界转换。 */
  StartParams?: AIStartParams
  /** source=im 时的结构化 IM 元数据（平台/会话类型/可读标题等）；其它来源为空 */
  IMSourceMeta?: IMSourceMeta
  /** 标记刚创建并绑定成功的会话，用于跳过本页重复初始化查询。 */
  isCreate?: boolean
  /**
   * 会话绑定的工作空间（ai_sessions_v1.work_space_id）。
   * 0 或空表示未绑定工作区。不要从 StartParams.WorkSpaceId 读取。
   */
  WorkSpaceId?: number
  /** 引擎侧是否正在执行，包含交互式会话和计划任务。 */
  IsRunning?: boolean
}

/** IM 会话结构化元数据（source=im 时由 IM 引擎回写） */
export interface IMSourceMeta {
  /** IM 平台：feishu / dingtalk ... */
  Platform?: string
  /** 会话类型：private / group / topic（跨平台归一化） */
  ChatType?: string
  /** 人类可读标题，如「飞书私聊 - 张三」（兜底形式） */
  ChatTitle?: string
  /** 发送者展示名（可能为空） */
  SenderName?: string
  /** 话题/线程 ID（飞书话题消息才有） */
  ThreadID?: string
}

export interface GrpcPageResponse<T = unknown> {
  Pagination: PaginationSchema
  Data: T
  Total: number
}
export type QueryAISessionResponse = GrpcPageResponse<AISession[]>

export interface DeleteAISessionFilter {
  /**
   * 会话ID列表
   */
  SessionID?: string[]

  /**
   * 删除该时间戳之后的数据（Unix 秒）
   */
  AfterTimestamp?: number

  /**
   * 删除该时间戳之前的数据（Unix 秒）
   */
  BeforeTimestamp?: number
  /**
   * 删除来源于该来源的数据
   */
  Source?: AISource[]
  /**
   * 按 IM 平台删除（feishu / dingtalk），仅当 Source 含 im 时有意义
   */
  Platform?: string[]
  /**
   * 删除绑定到这些工作空间的会话。与 SessionID、时间、Source 同时传时为 AND。
   */
  WorkSpaceId?: number[]
  /** 仅匹配未绑定工作区的会话。 */
  OnlyUnboundWorkspace?: boolean
}

export interface DeleteAISessionRequest {
  /**
   * 删除过滤条件
   */
  Filter?: DeleteAISessionFilter

  /**
   * 是否删除全部
   */
  DeleteAll?: boolean
}

export interface QueryAISessionRequest {
  Pagination: PaginationSchema
  Filter?: {
    SessionID?: string[]
    Keyword?: string
    Source?: AISource[]
    /**
     * 按 IM 平台筛选（feishu / dingtalk），仅当 Source 含 im 时有意义
     */
    Platform?: string[]
    /** 按 ai_sessions_v1.work_space_id 筛选。0 或负数会被服务端忽略。 */
    WorkSpaceId?: number[]
    /** 仅匹配未绑定工作区的会话。 */
    OnlyUnboundWorkspace?: boolean
  }
}
export interface AIAgentChatData {
  modelContext: ModelContextState
  agentPolicySnapshot?: AIAgentGrpcApi.AgentPolicySnapshot
  /** 客户端收到策略快照时的 performance.now()，单位为毫秒。 */
  agentPolicySnapshotReceivedAtMs?: number
  /** 最近发送、尚未由策略快照确认的 Goal 时限。 */
  pendingGoalDurationSeconds?: number
  /** 当前输入草稿的资料，供侧栏等界面同步展示。 */
  draftMaterials: AIDraftMaterials
  /** http_fuzz_request_change事件通知数据 */
  httpFuzzRequest?: AIAgentGrpcApi.HttpFuzzRequestChange
  /** http_flow_fuzz_status事件通知数据 */
  httpFlowFuzzStatus?: AIAgentGrpcApi.GetHttpFlowFuzzStatus
  /** 更新会话的标题  */
  sessionTitle?: string
  /** 记忆列表 */
  memoryList: AIAgentGrpcApi.MemoryEntryList
  /** 当前会话的全部已加载技能及后端总数 */
  loadedSkills: Omit<AIAgentGrpcApi.SkillLoadedResponse, 'skills'> & { skills: AISkillListItem[] }
  /** 当前会话已获取的未加载技能及后端分页信息 */
  availableSkills: Omit<AIAgentGrpcApi.SkillAvailableResponse, 'skills'> & { skills: AISkillListItem[]; error?: string }
  /** 按技能名称缓存当前会话的详情 */
  skillDetails: Map<string, AIAgentGrpcApi.SkillDetail>
  /** 当前会话的后台执行快照；revision 用于丢弃晚到的旧查询响应 */
  asyncExecution?: AIAgentGrpcApi.AsyncExecutionSnapshot
  /** 系统流信息(isSystem=true&type=stream) */
  systemStream: string
  /** CodeChange 数据（事件类型 yaklang_code_change） */
  yaklangCodeChange?: AIAgentGrpcApi.CodeChange
  /** CodeChange 数据（事件类型 syntaxflow_rule_change →「规则编写」） */
  syntaxflowRuleChange?: AIAgentGrpcApi.CodeChange

  /**
   * 与 IDB sessionRender.grpcOffset 同步的事件游标。
   * start 时对齐后写入；仅加载后端存量历史（recovery 等）时更新。
   */
  grpcOffset: number

  /** timeline 历史分页游标（grpcQueryAIEvent 的 BeforeId），0 表示未拉过 */
  timelineBeforeId: number
  /** timeline 历史是否已到尽头（Total===0 或 Events.length < LIMIT 时置 true） */
  timelineNoMore: boolean
  /** 时间线窗口最近一次获取的 Dump */
  timelineDump?: string

  /** 记录数据里所有的httpRunTimeIDs */
  httpRunTimeIDs: string[]
  /** 记录数据里所有的riskRunTimeIDs */
  riskRunTimeIDs: string[]
  /** 性能相关数据 */
  aiPerfData: {
    /** 消耗Token */
    consumption: AIAgentGrpcApi.Consumption
    /** 上下文压力 */
    pressure: Record<AIAgentGrpcApi.Pressure['model_tier'], AIAgentGrpcApi.Pressure[]>
    /** 首字符响应耗时 */
    firstCost: Record<AIAgentGrpcApi.AIFirstCostMS['model_tier'], AIAgentGrpcApi.AIFirstCostMS[]>
    /** 总对话耗时 */
    totalCost: Record<AIAgentGrpcApi.AITotalCostMS['model_tier'], AIAgentGrpcApi.AITotalCostMS[]>
    /** 上下文字节统计 */
    contextStats: AIContextStatsDetail
    /** 上下文成分 */
    contextSections: AIContextSectionsDetail
  }
  /** 任务详情数据（不区分 chatType，按 taskId 索引） */
  taskDetailsMap: Map<string, PlanItemDetailsData>
  /** 会话内每条信息的详情 */
  contents: Map<string, AIChatQSData>
}
export interface AIAgentChatMetaData {
  /** 当前会话上下文的查询、事件顺序与保存计时。 */
  /** 等待新标签领取的首问，领取后清空以避免重复发送。 */
  pendingWelcomeInput?: AIChatSubmitParams
  /** 新标签领取首问前的草稿，或启动被拒绝后用于回填的草稿。 */
  welcomeDraft?: { status: 'pending' | 'recovered'; draft: AIChatInputDraft }
  /** 当前连接的身份、写入权限和异步收尾状态。 */
  lifecycle: SessionLifecycle
  // TODO: 历史预查询消费方案待定，字段与 loadSessionHistoryBeforeStart 一并启用。
  /** 本轮建联前查询并解析的规划开始历史，按事件 ID 升序保存，仅驻留内存。 */
  // planExecutionHistoryEvents: AIAgentGrpcApi.AIStartPlanAndExecution[]
  /** 本轮建联前查询的子 Agent 创建历史，仅保留 react_task_is_sub_agent 为 true 的内容。 */
  // subAgentHistoryEvents: AIAgentGrpcApi.CasualCreated[]
  /** 会话通信流建立成功后的UI回调触发事件 */
  onLinkSuccess?: (sessionId: string) => void
  /** forceClose 回调，事件与 IDB 事务收尾后执行，参数反馈失败 */
  onEnd?: (error?: unknown) => void
  /** 通过用户问题创建会话时的问题 */
  createChatQuestion?: AIInputEvent

  /** 自由对话的实时记忆列表 */
  casualMemoryList: AIAgentGrpcApi.MemoryEntryList
  /** 任务规划的实时记忆列表 */
  taskMemoryList: AIAgentGrpcApi.MemoryEntryList
  /** 通知消息的消失定时器 */
  notifyMessageTimer: NodeJS.Timeout | null

  /** 当前任务规划正在进行中的节点taskID */
  currentTaskPlanActiveNode: Set<string>

  /**
   * 任务规划结束门闩：end_plan_and_execution 与 react_task_status_changed 终态都到后才把 status 落到终态
   * 任一未到则 status 保持 processing（等待中）
   */
  taskPlanEndGate: {
    endReceived: boolean
    pendingStatus?: 'completed' | 'aborted' | 'skipped'
  }

  /** 当前plan_review对应的扩展数据ID */
  currentPlanReviewExtraId: string
  /** 当前plan_review的异步详细数据 */
  planReviewExtraData: Map<string, AIAgentGrpcApi.PlanReviewRequireExtra>

  /** 记录tool_xxx_stderr的stream数据 */
  toolStderrStreamData: Map<string, { content: string; uuid: string; status: 'start' | 'end' }>
  /** 图片事件先到时，等对应工具初始化后挂到同一张卡片。 */
  pendingToolImages: Map<string, AIToolImageReference[]>

  /** 记录都存在过的系统信息uuid, 只展示最新的一条系统信息 */
  systemEventUUID: string[]

  /** 顶部卡片临时缓冲区 */
  /** 各任务加载状态的最新事件时间，防止迟到状态覆盖当前阶段 */
  loadingStatusTimestamps: Map<string, number>

  cardKVPair: Map<string, AIAgentGrpcApi.AICacheCard>
  cardKVPaidTimer: NodeJS.Timeout | null

  /** 用于文件操作记录的计数器, 主要给文件操作记录加上order属性 */
  execFileRecordOrder: number

  /** 同步ID-是否已处理 */
  syncIDMap: Map<string, boolean>

  /**
   * 轮询获取最新问题队列的空队列次数
   * 如果超过3次，直接关闭轮询器，等待用户问问题后重启
   */
  queuePollingEmptyCount: number
  /** 轮询获取最新问题队列的定时器 */
  queuePollingTimer: NodeJS.Timeout | null

  /** 轮询获取最新记忆列表的定时器 */
  memoryPollingTimer: NodeJS.Timeout | null

  /**
   * 记录自由对话下成组agent任务的taskID
   * 这里记录的是任务的taskID，不是任务的唯一值(问题id-任务id)
   */
  casualSubTaskIDs: Set<string>
}
