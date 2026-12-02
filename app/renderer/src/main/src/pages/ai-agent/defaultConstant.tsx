import type { ReactNode } from 'react'
import { isMemfit } from '@/utils/envfile'
import { v4 as uuidv4 } from 'uuid'
import type { AISession } from './type/aiChat'
import type { AIAgentSetting } from './aiAgentType'
import {
  AIOutlined,
  BookOpenTextOutlined,
  BotOutlined,
  BoxOutlined,
  BugOutlined,
  CalendarOutlined,
  ChromeOutlined,
  DocumentTextOutlined,
  EarOffOutlined,
  FolderOpenOutlined,
  Goal2Outlined,
  MCPOutlined,
  PointerOutlined,
  PlusCircleOutlined,
  PuzzleOutlined,
  ViewGridOutlined,
  Wrench2Outlined,
  Wrench1Outlined,
  ChatAlt2Outlined,
  CodepenOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import type { YakitSideTabProps, YakitTabsProps } from '@/components/yakitSideTab/YakitSideTabType'
import { genDefaultPagination, type PaginationSchema } from '../invoker/schema'
import type { YakitTagColor } from '@/components/yakitUI/YakitTag/YakitTagType'
import { OpenAIIcon } from '@yakit-libs/yakit-ui-icons/oldicon/OpenAIIcon'
import {
  ChatGlmWithBackgroundAiModelColorful,
  ComateWithBackgroundAiModelColorful,
  DeepSeekWithBackgroundAiModelColorful,
  GeminiWithBackgroundAiModelColorful,
  MemfitWithBackgroundAiModelColorful,
  MoonshotWithBackgroundAiModelColorful,
  OllamaWithBackgroundAiModelColorful,
  OpenRouterWithBackgroundAiModelColorful,
  SiliconFlowWithBackgroundAiModelColorful,
  TongyiWithBackgroundAiModelColorful,
} from '@yakit-libs/yakit-ui-icons/colorful'
import type { AIAgentGrpcApi, AIExecutionStrategy } from '../ai-re-act/hooks/grpcApi'
import { AISourceEnum, AITaskStatus } from '../ai-re-act/hooks/grpcApi'
import {
  CursorClickSolid,
  HashtagSolid,
  LightBulbSolid,
  LightningBoltSolid,
  ToolSolid,
} from '@yakit-libs/yakit-ui-icons/solid'
import type { MCPServerType } from './type/aiMCP'
import { ColorsAIIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ColorsAIIcon'
import type { AIGlobalConfig, AIModelTypeFileName } from './aiModelList/utils'
import type { ExportAIForgeRequest } from './forgeName/type'

/** AI-Agent 页面的唯一 id */
export const YakitAIAgentPageID = 'yakit-ai-agent'

/** 欢迎页默认会话，首次发送沿用这个 ID。 */
export const createWelcomeChat = (): AISession => ({
  Id: '',
  SessionID: uuidv4(),
  Title: '',
  question: '',
  CreatedAt: 0,
  UpdatedAt: 0,
  LastUsedAt: 0,
  TitleInitialized: false,
  Source: 'ai',
  isDraftSession: true,
})

export enum AIAgentTabListEnum {
  Session = 'session',
  Workspace = 'workspace',
  File = 'file',
  MCP = 'mcp',
  Scheduled = 'scheduled',
  Browser = 'browser',
}
export const AiAgentTabList: YakitTabsProps[] = [
  {
    value: AIAgentTabListEnum.Session,
    label: 'AIAgentTabs.session',
    icon: <ChatAlt2Outlined color="currentColor" />,
  },
  {
    value: AIAgentTabListEnum.Workspace,
    label: 'AIAgentTabs.workspace',
    icon: <CodepenOutlined color="currentColor" />,
  },
  {
    value: AIAgentTabListEnum.File,
    label: 'AIAgentTabs.fileSystem',
    icon: <FolderOpenOutlined color="currentColor" />,
  },
  {
    value: AIAgentTabListEnum.Browser,
    label: 'AIAgentTabs.browser',
    icon: <ChromeOutlined color="currentColor" />,
  },
  {
    value: AIAgentTabListEnum.Scheduled,
    label: 'AIAgentTabs.scheduled',
    icon: <CalendarOutlined color="currentColor" />,
  },
  { value: AIAgentTabListEnum.MCP, label: 'MCP', icon: <MCPOutlined color="currentColor" /> },
]
export enum AIMentionTabsEnum {
  Recent = 'recent',
  /** forge 智能体 */
  Forge_Name = 'forgeName',
  /** 工具 */
  Tool = 'tool',
  /** 知识库 */
  KnowledgeBase = 'knowledgeBase',
  /** 文件系统 */
  File_System = 'fileSystem',
  /** 场景 */
  FocusMode = 'focusMode',
  /** 浏览器实例 */
  Browser = 'browser',
}
export const AIMentionTabs: YakitSideTabProps['yakitTabs'] = [
  { value: AIMentionTabsEnum.Recent, label: 'AIMentionTabs.recent', icon: <PlusCircleOutlined color="currentColor" /> },
  { value: AIMentionTabsEnum.Forge_Name, label: 'AIMentionTabs.skill', icon: <PuzzleOutlined color="currentColor" /> },
  {
    value: AIMentionTabsEnum.KnowledgeBase,
    label: 'AIMentionTabs.knowledgeBase',
    icon: <BookOpenTextOutlined color="currentColor" />,
  },
  { value: AIMentionTabsEnum.Tool, label: 'AIMentionTabs.tool', icon: <Wrench2Outlined color="currentColor" /> },
  {
    value: AIMentionTabsEnum.File_System,
    label: 'AIMentionTabs.fileSystem',
    icon: <FolderOpenOutlined color="currentColor" />,
  },
  { value: AIMentionTabsEnum.Browser, label: 'AIMentionTabs.browser', icon: <ChromeOutlined color="currentColor" /> },
  { value: AIMentionTabsEnum.FocusMode, label: 'AiAgengt.focusMode', icon: <BoxOutlined color="currentColor" /> },
]

/** ai-agent 聊天全局配置参数默认值 */
export const AIAgentSettingDefault: AIAgentSetting = {
  EnableSystemFileSystemOperator: true,
  UseDefaultAIConfig: true,
  ForgeName: '',
  DisallowRequireForUserPrompt: !isMemfit(),
  ReviewPolicy: 'manual',
  AIReviewRiskControlScore: 0.5,
  DisableToolUse: false,
  AICallAutoRetry: 3,
  AITransactionRetry: 5,
  EnableAISearchTool: true,
  EnableAISearchInternet: false,
  EnableQwenNoThinkMode: false,
  AllowPlanUserInteract: true,
  PlanUserInteractMaxCount: 3,
  ReActMaxIteration: 100,
  UserInteractLimit: 0,
  TimelineSessionID: '',
  AICallTokenLimit: 40,
  DisableToolIntervalReview: false,
  SyncPerceptionTrigger: false,
  EnablePlan: false,
  PlanExecTaskConcurrency: 2,
  EnableDetachedPlan: true,
  Strategy: {
    EnableMultiAgent: false,
    EnableGoalMode: false,
    GoalMinIterations: 0,
    MaxSubAgents: 0,
    GoalDurationSeconds: 0,
    GoalAcceptanceCriteria: '',
  },
  DisableMemoryTriage: false,
  SingleModelMode: false,
  Source: AISourceEnum.aiAgent,
}

/** 关闭 Goal：关 gate 并清空三选一字段（模式切换 / 关标签共用，避免散落字面量漏改） */
export const clearGoalStrategy = (): Pick<
  AIExecutionStrategy,
  'EnableGoalMode' | 'GoalMinIterations' | 'GoalDurationSeconds' | 'GoalAcceptanceCriteria'
> => {
  const strategy = AIAgentSettingDefault.Strategy
  return {
    EnableGoalMode: false,
    GoalMinIterations: strategy?.GoalMinIterations ?? 0,
    GoalDurationSeconds: strategy?.GoalDurationSeconds ?? 0,
    GoalAcceptanceCriteria: strategy?.GoalAcceptanceCriteria ?? '',
  }
}

/** mcp 自定义服务器配置类型选项 */
export const MCPTransportTypeList: { value: MCPServerType; label: string }[] = [
  { label: 'SSE', value: 'sse' },
  { label: 'STDIO', value: 'stdio' },
]

/**
 * @name 生成一个[AIAgentGrpcApi.PlanTask]任务信息
 * @description 生成的信息内不存在subtasks字段值
 */
export const generateTaskChatExecution: (info?: AIAgentGrpcApi.PlanTask) => AIAgentGrpcApi.PlanTask = (info) => {
  const data: AIAgentGrpcApi.PlanTask = {
    task_id: '',
    name: '',
    goal: '',
    semantic_identifier: '',
    progress: AITaskStatus.created,
    isRemove: false,
    tools: [],
    description: '',
    total_tool_call_count: 0,
    success_tool_call_count: 0,
    fail_tool_call_count: 0,
    summary: '',
  }
  if (info) {
    data.task_id = info.task_id || ''
    data.name = info.name || ''
    data.goal = info.goal || ''
    data.progress = info.progress || AITaskStatus.created
    data.isRemove = info.isRemove || false
    data.tools = info.tools || []
    data.description = info.description || ''
    data.total_tool_call_count = info.total_tool_call_count || 0
    data.success_tool_call_count = info.success_tool_call_count || 0
    data.fail_tool_call_count = info.fail_tool_call_count || 0
    data.summary = info.summary || ''
  }

  return data
}
/**ai 左侧tab变化信号 */
export enum SwitchAIAgentTabEventEnum {
  /** 切换active */
  SET_TAB_ACTIVE = 'setTabActive',
  /** 选中tab是否显示 */
  SET_TAB_SHOW = 'setTabShow',
}
export enum AITabsEnum {
  File_Preview = 'file-preview',
  Task_Detail = 'task-detail',
  HTTP = 'http',
  Risk = 'risk',
  Operation_Log = 'operation-log',
}
/** @name AI 默认展示的tab集合 */
export const AITabs = {
  'file-preview': { label: 'AITabs.fileSystem', value: AITabsEnum.File_Preview },
  'task-detail': { label: 'AITabs.taskContent', value: AITabsEnum.Task_Detail },
  http: { label: 'AITabs.httpTraffic', value: AITabsEnum.HTTP },
  risk: { label: 'YakitRoute.vulnerabilityAndrisk', value: AITabsEnum.Risk },
  'operation-log': { label: 'AITabs.readWriteLog', value: AITabsEnum.Operation_Log },
}

/** AI-Forge 列表查询条件里的页码默认条件 */
export const AIForgeListDefaultPagination: PaginationSchema = {
  ...genDefaultPagination(20),
  OrderBy: 'updated_at',
}

export const tagColors: YakitTagColor[] = [
  'blue',
  'bluePurple',
  'cyan',
  'green',
  'info',
  'purple',
  'success',
  'warning',
  'yellow',
]

export const AIOnlineModelIconMap: Record<string, ReactNode> = {
  openai: <OpenAIIcon />,
  chatglm: <ChatGlmWithBackgroundAiModelColorful />,
  moonshot: <MoonshotWithBackgroundAiModelColorful />,
  tongyi: <TongyiWithBackgroundAiModelColorful />,
  comate: <ComateWithBackgroundAiModelColorful />,
  deepseek: <DeepSeekWithBackgroundAiModelColorful />,
  siliconflow: <SiliconFlowWithBackgroundAiModelColorful />,
  ollama: <OllamaWithBackgroundAiModelColorful />,
  openrouter: <OpenRouterWithBackgroundAiModelColorful />,
  gemini: <GeminiWithBackgroundAiModelColorful />,
  'yaklang-writer': <MemfitWithBackgroundAiModelColorful />,
  'yaklang-rag': <MemfitWithBackgroundAiModelColorful />,
  'yaklang-com-search': <MemfitWithBackgroundAiModelColorful />,
  'yakit-plugin-search': <MemfitWithBackgroundAiModelColorful />,
  aibalance: <MemfitWithBackgroundAiModelColorful />,
}

export enum AILocalModelTypeEnum {
  AIChat = 'aichat',
  Embedding = 'embedding',
  SpeechToText = 'speech-to-text',
}

export const AIReviewRuleOptions = [
  {
    value: 'manual',
    label: 'AIReviewRuleOptions.manualLabel',
    describe: 'AIReviewRuleOptions.manualDesc',
  },
  {
    value: 'yolo',
    label: 'AIReviewRuleOptions.yoloLabel',
    describe: 'AIReviewRuleOptions.yoloDesc',
  },
  {
    value: 'ai',
    label: 'AIReviewRuleOptions.aiLabel',
    describe: 'AIReviewRuleOptions.aiDesc',
  },
] as const
export type AIReviewRuleOptionsType = (typeof AIReviewRuleOptions)[number]['value']
export const AIReviewRuleIconMap: Record<AIReviewRuleOptionsType, { icon: ReactNode; activeIcon: ReactNode }> = {
  manual: {
    icon: <PointerOutlined color="currentColor" />,
    activeIcon: <PointerOutlined style={{ color: 'var(--Colors-Use-Purple-Primary)' }} />,
  },
  yolo: {
    icon: <EarOffOutlined color="currentColor" />,
    activeIcon: <EarOffOutlined style={{ color: 'var(--Colors-Use-Error-Primary)' }} />,
  },
  ai: {
    icon: <AIOutlined color="currentColor" />,
    activeIcon: <ColorsAIIcon />,
  },
}
export enum AIMCPServerTypeEnum {
  SSE = 'sse',
  Stdio = 'stdio',
  StreamableHTTP = 'streamable_http',
}

/** @name 任务回答类型对应图标 */
export const taskAnswerToIconMap: Record<string, ReactNode> = {
  plan: <LightBulbSolid color="currentColor" />,
  execute: <LightningBoltSolid color="currentColor" />,
  summary: <HashtagSolid color="currentColor" />,
  'call-tools': <ToolSolid color="currentColor" />,
  decision: <CursorClickSolid color="currentColor" />,
}

export enum ReActChatEventEnum {
  /** 新建会话 */
  NEW_CHAT = 'new-chat',
  /** 使用forge */
  OPEN_FORGE_FORM = 'open-forge-form',
  /** 使用工具 */
  USE_AI_TOOL = 'use-ai-tool',
}

export const iconMap = {
  file: <DocumentTextOutlined color="currentColor" />,
  folder: <FolderOpenOutlined color="currentColor" />,
  forge: <BotOutlined color="currentColor" />,
  tool: <Wrench1Outlined color="currentColor" />,
  knowledgeBase: <BookOpenTextOutlined color="currentColor" />,
  focusMode: <BookOpenTextOutlined color="currentColor" />,
  browser: <ChromeOutlined color="currentColor" />,
  risk: <BugOutlined color="currentColor" />,
  goal: <Goal2Outlined color="currentColor" />,
  multiAgent: <BoxOutlined color="currentColor" />,
}

export enum AttachedResourceTypeEnum {
  CONTEXT_PROVIDER_TYPE_FILE = 'file',
  /** Yak Runner 可写脚本交付目标；与 Type=file 只读参考附加区分 */
  CONTEXT_PROVIDER_TYPE_CODE = 'code',
  CONTEXT_PROVIDER_TYPE_KNOWLEDGE_BASE = 'knowledge_base',
  CONTEXT_PROVIDER_TYPE_AITOOL = 'aitool',
  CONTEXT_PROVIDER_TYPE_AIFORGE = 'aiforge',
  CONTEXT_PROVIDER_TYPE_HTTP_FLOW = 'http_flow',
  CONTEXT_PROVIDER_TYPE_RISK = 'risk',
  CONTEXT_PROVIDER_TYPE_CODE_BLOCK_File = 'file',
  CONTEXT_PROVIDER_TYPE_CODE_BLOCK_Content = 'selected',
  CONTEXT_PROVIDER_TYPE_BROWSER = 'browser',
  USER_FREE_INPUT_UUID = 'user_free_input_uuid',
}

export enum AttachedResourceKeyEnum {
  CONTEXT_PROVIDER_KEY_FILE_PATH = 'file_path',
  CONTEXT_PROVIDER_KEY_FILE_CONTENT = 'file_content',
  CONTEXT_PROVIDER_KEY_NAME = 'name',
  CONTEXT_PROVIDER_KEY_SYSTEM_FLAG = 'system_flag',
  CONTEXT_PROVIDER_KEY_HTTP_FLOW_ID = 'id',
  CONTEXT_PROVIDER_KEY_RISK_IDS = 'ids',
  CONTEXT_PROVIDER_KEY_CODE_BLOCK_Directory_ID = 'directory_path',
  CONTEXT_PROVIDER_KEY_CODE_BLOCK_File_ID = 'file_path',
  CONTEXT_PROVIDER_TYPE_CODE_BLOCK_Content = 'content',
  /** IRify 代码审计「规则编写」草稿 */
  CONTEXT_PROVIDER_KEY_SYNTAXFLOW_RULE = 'syntaxflow_rule',
  CONTEXT_PROVIDER_KEY_BROWSER_DEVICE_ID = 'device_id',
  CONTEXT_PROVIDER_KEY_DEFAULT = 'default',
}

export enum AIModelPolicyEnum {
  // PolicyAuto 自动策略：根据请求内容自动选择最合适的模型
  PolicyAuto = 'auto',
  // PolicyPerformance 性能优先：优先使用高智能模型
  PolicyPerformance = 'performance',
  // PolicyCost 成本优先：优先使用轻量级/低成本模型
  PolicyCost = 'cost',
  // PolicyBalance 平衡策略：在响应速度、智能程度和成本之间取得平衡
  PolicyBalance = 'balance',
}

export const AIModelPolicyOptions = [
  { value: AIModelPolicyEnum.PolicyAuto, label: 'AIModelPolicyOptions.auto' },
  { value: AIModelPolicyEnum.PolicyPerformance, label: 'AIModelPolicyOptions.performance' },
  { value: AIModelPolicyEnum.PolicyCost, label: 'AIModelPolicyOptions.cost' },
  { value: AIModelPolicyEnum.PolicyBalance, label: 'AIModelPolicyOptions.balance' },
]

/**ai model type,下拉选择的值 */
export enum AIModelTypeEnum {
  /** 高质模型 */
  TierIntelligent = 'intelligent',
  /** 轻量模型 */
  TierLightweight = 'lightweight',
  /** 视觉模式 */
  TierVision = 'vision',
}

export type AIModelTypeEnumType = `${AIModelTypeEnum}`
/**接口字段名对应 */
export const AIModelTypeInterFileNameEnum: { [K in AIModelTypeFileName]: K } = {
  /** 高质模型 */
  IntelligentModels: 'IntelligentModels',
  /** 轻量模型 */
  LightweightModels: 'LightweightModels',
  /** 视觉模式 */
  VisionModels: 'VisionModels',
}

export const defaultAIGlobalConfig: AIGlobalConfig = {
  Enabled: false,
  SingleModelMode: false,
  RetryForever: false,
  NetworkDebug: false,
  ModelRequestsPerMinute: 0,
  RoutingPolicy: AIModelPolicyEnum.PolicyAuto,
  DisableFallback: false,
  DefaultModelId: '',
  GlobalWeight: 0,
  IntelligentModels: [],
  LightweightModels: [],
  VisionModels: [],
  AIPresetPrompt: '',
  AIPlanPrompt: '',
}

export const defaultExportAIForgeRequest: ExportAIForgeRequest = {
  ForgeNames: [],
  TargetPath: '',
  OutputName: '',
  ToolNames: [],
  Password: '',
  Filter: {},
}

/**ai to do list 状态 */
export enum AIToDoListStatusEnum {
  /** 待执行 */
  Pending = 'PENDING',
  /** 进行中 */
  Doing = 'DOING',
  /** 已完成*/
  Done = 'DONE',
  /** 已删除 */
  Deleted = 'DELETED',
  /** 已跳过 */
  Skipped = 'SKIPPED',
}

export type AIToDoListStatusEnumType = `${AIToDoListStatusEnum}`
