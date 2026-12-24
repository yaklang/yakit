import { getAgentMode, isCodingAgent } from '../agentMode'
import { codingResumeParams } from '../coding/binding'
import type { AIAgentSetting } from '../aiAgentType'
import isNil from 'lodash/isNil'
import { AIAgentSettingDefault, AttachedResourceKeyEnum, AttachedResourceTypeEnum } from '../defaultConstant'
import { withConfirmedEnableFunctionCallMode } from './aiAgentChatSettingCache'
export { withConfirmedEnableFunctionCallMode }
import { omitLegacyAIContextLimits } from '../../ai-re-act/hooks/grpcApi'
import type { AIAgentGrpcApi, AIInputEvent, AIStartParams, AttachedResourceInfo } from '../../ai-re-act/hooks/grpcApi'
import type { AITaskInfoProps } from '../../ai-re-act/hooks/aiRender'
import type { AIChatSubmitParams } from '../aiAgentChat/type'
import omit from 'lodash/omit'
import { v4 as uuidv4 } from 'uuid'
import { isIRify } from '@/utils/envfile'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'
import { dropCanonicalRead, getCanonicalAIGlobalConfig } from '@/pages/ai-re-act/hooks/useAIGlobalConfig'
import type { AIGlobalConfig } from '../aiModelList/utils'
import { yakitNotify } from '@/utils/notification'
import i18n from '@/i18n/i18n'
import type { UseChatIPCStartParams } from '../useContext/AIAgentContext'
import type { AISession } from '../type/aiChat'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { rememberSessionWorkSpaces } from '../sessionWorkSpaceIndex'
import { DeleteSessionsAISourceEnum } from '../historyChat/utils'
import type { DeleteSessionsAISourceType } from '../historyChat/utils'
import { isYaklangScriptDeliveryPath } from '@/pages/yakRunner/utils'
import { getResourceInfoByMention } from './mentionResources'
import { parseResourceReferenceIds } from '../components/aiMilkdownInput/aiMilkdownResourceReference/resourceReferenceIds'

export const getPlanTaskLevel = (task: Pick<AITaskInfoProps, 'level'>) => task.level

export const findPlanTaskSubtreeEnd = (list: AITaskInfoProps[], start: number) => {
  const level = getPlanTaskLevel(list[start])
  let end = start
  for (let i = start + 1; i < list.length; i++) {
    if (getPlanTaskLevel(list[i]) <= level) break
    end = i
  }
  return end
}

/**
 * @name 将一维tree转换成树结构
 */
/**
 * 将扁平数组转换为树形结构
 * @param {AITaskInfoProps[]} items 扁平数据数组
 * @returns {AIAgentGrpcApi.PlanTask[]} 树形结构数组
 */
export const reviewListToTrees = (items: AITaskInfoProps[]): AIAgentGrpcApi.PlanTask[] => {
  const map: Record<string, AIAgentGrpcApi.PlanTask> = {}
  const tree: AIAgentGrpcApi.PlanTask[] = []
  const stack: { task_id: string; level: number }[] = []

  items.forEach((item) => {
    if (item.isUserAdd && !item.name && !item.goal && !item.tools.length) return
    const level = getPlanTaskLevel(item)
    const { level: _level, isLeaf: _isLeaf, ...planTaskFields } = item
    const node: AIAgentGrpcApi.PlanTask = { ...planTaskFields, subtasks: [] }
    map[item.task_id] = node

    while (stack.length && stack[stack.length - 1].level >= level) {
      stack.pop()
    }
    if (stack.length === 0) {
      tree.push(node)
    } else {
      map[stack[stack.length - 1].task_id].subtasks!.push(node)
    }
    stack.push({ task_id: item.task_id, level })
  })

  return tree
}

// #region chat相关工具
/** @name 将Token转换为K/M等带单位字符 */
export const formatNumberUnits = (num: number) => {
  if (num >= 1048576) {
    return (num / 1048576).toFixed(1) + 'M'
  } else if (num >= 1024) {
    return (num / 1024).toFixed(1) + 'K'
  } else {
    return num.toString()
  }
}

/** 整理会话配置，容量保持前端 KB 单位。 */
export const formatAIAgentSetting = (setting: AIAgentSetting): AIAgentSetting => {
  /**
   * AIService/AIModelName/TimelineItemLimit 及旧上下文阈值 已经废弃，下发前剥离。
   */
  let data: AIAgentSetting = { ...setting }
  data = omit(data, [
    'AIService',
    'AIModelName',
    'TimelineItemLimit',
    'TimelineContentSizeLimit',
    'RuntimeContextSizeLimit',
  ])
  try {
    data.EnableSystemFileSystemOperator =
      setting.EnableSystemFileSystemOperator ?? AIAgentSettingDefault.EnableSystemFileSystemOperator

    data.UseDefaultAIConfig = setting.UseDefaultAIConfig ?? AIAgentSettingDefault.UseDefaultAIConfig

    data.ForgeName = '' //不传
    data.ForgeParams = undefined //不传

    data.DisallowRequireForUserPrompt =
      setting.DisallowRequireForUserPrompt ?? AIAgentSettingDefault.DisallowRequireForUserPrompt

    data.ReviewPolicy = setting.ReviewPolicy || AIAgentSettingDefault.ReviewPolicy

    data.AIReviewRiskControlScore = setting.AIReviewRiskControlScore ?? AIAgentSettingDefault.AIReviewRiskControlScore

    data.DisableToolUse = setting.DisableToolUse ?? AIAgentSettingDefault.DisableToolUse

    data.AICallAutoRetry = setting.AICallAutoRetry ?? AIAgentSettingDefault.AICallAutoRetry

    data.AITransactionRetry = setting.AITransactionRetry ?? AIAgentSettingDefault.AITransactionRetry

    data.EnableAISearchTool = setting.EnableAISearchTool ?? AIAgentSettingDefault.EnableAISearchTool
    data.EnableAISearchInternet = setting.EnableAISearchInternet ?? AIAgentSettingDefault.EnableAISearchInternet
    data.EnableQwenNoThinkMode = setting.EnableQwenNoThinkMode ?? AIAgentSettingDefault.EnableQwenNoThinkMode
    data.AllowPlanUserInteract = setting.AllowPlanUserInteract ?? AIAgentSettingDefault.AllowPlanUserInteract

    data.SyncPerceptionTrigger = setting.SyncPerceptionTrigger ?? AIAgentSettingDefault.SyncPerceptionTrigger
    data.EnablePlan = setting.EnablePlan ?? AIAgentSettingDefault.EnablePlan
    data.PlanExecTaskConcurrency = setting.PlanExecTaskConcurrency ?? AIAgentSettingDefault.PlanExecTaskConcurrency
    data.Strategy = {
      EnableMultiAgent: setting.Strategy?.EnableMultiAgent ?? AIAgentSettingDefault.Strategy?.EnableMultiAgent,
      EnableGoalMode: setting.Strategy?.EnableGoalMode ?? AIAgentSettingDefault.Strategy?.EnableGoalMode,
      GoalMinIterations: setting.Strategy?.GoalMinIterations ?? AIAgentSettingDefault.Strategy?.GoalMinIterations,
      MaxSubAgents: setting.Strategy?.MaxSubAgents ?? AIAgentSettingDefault.Strategy?.MaxSubAgents,
      GoalDurationSeconds: setting.Strategy?.GoalDurationSeconds ?? AIAgentSettingDefault.Strategy?.GoalDurationSeconds,
      GoalAcceptanceCriteria:
        setting.Strategy?.GoalAcceptanceCriteria ?? AIAgentSettingDefault.Strategy?.GoalAcceptanceCriteria,
    }

    if (setting?.AllowPlanUserInteract) {
      if (!isNil(setting?.PlanUserInteractMaxCount)) {
        data.PlanUserInteractMaxCount = setting.PlanUserInteractMaxCount || 3
      } else {
        data.PlanUserInteractMaxCount = 3
      }
    }
    if (!isNil(setting?.ReActMaxIteration)) {
      data.ReActMaxIteration = setting.ReActMaxIteration || AIAgentSettingDefault.ReActMaxIteration
    }
    data.AICallTokenLimit = setting.AICallTokenLimit ?? AIAgentSettingDefault.AICallTokenLimit
    if (!isNil(setting?.UserInteractLimit)) {
      data.UserInteractLimit = setting.UserInteractLimit || AIAgentSettingDefault.UserInteractLimit
    }
    if (!isNil(setting?.TimelineSessionID)) {
      data.TimelineSessionID = setting.TimelineSessionID || AIAgentSettingDefault.TimelineSessionID
    }
    data.DisableToolIntervalReview =
      setting.DisableToolIntervalReview ?? AIAgentSettingDefault.DisableToolIntervalReview
    data.DisableMemoryTriage = setting.DisableMemoryTriage ?? AIAgentSettingDefault.DisableMemoryTriage
    if (setting.EnableFunctionCallMode === undefined) {
      delete data.EnableFunctionCallMode
    } else {
      data.EnableFunctionCallMode = setting.EnableFunctionCallMode
    }
    data.SingleModelMode = setting.SingleModelMode ?? AIAgentSettingDefault.SingleModelMode
    data.AgentMode = getAgentMode(setting)
    const coding = data.AgentMode === 'coding'
    data.CodingWorkspaceID = coding ? setting.CodingWorkspaceID || '' : ''
    data.CodingWorkingDirectory = coding ? setting.CodingWorkingDirectory || '' : ''
    data.CodingCreateWorktree = coding && !!setting.CodingCreateWorktree
    data.CodingWorktreeBaseRef = data.CodingCreateWorktree ? setting.CodingWorktreeBaseRef?.trim() || '' : ''
    data.CodingWorktreeID = coding && !data.CodingCreateWorktree ? setting.CodingWorktreeID || '' : ''
    data.CodingWorkspaceRoots = coding ? [...(setting.CodingWorkspaceRoots || [])] : []
    data.CodingSourceRoots = coding ? [...(setting.CodingSourceRoots || [])] : []
  } catch (error) {}
  return data
}

const collectAIReActRiskIds = ({ riskList = [], mentionList = [], resourceReferences = [] }: AIChatSubmitParams) => {
  const riskIds = [
    ...riskList.flatMap((reference) => reference.riskIds),
    ...mentionList.filter((item) => item.mentionType === 'risk').map((item) => item.mentionId),
    ...resourceReferences.filter((item) => item.type === 'risk').flatMap((item) => item.ids),
  ]
  return new Set(riskIds.map((id) => String(id).trim()).filter((id) => /^[1-9]\d*$/.test(id)))
}

/** @name 将前端的结构转化为符合定义的结构 */
export const getAIReActRequestParams = (value: AIChatSubmitParams) => {
  const validRiskIds = collectAIReActRiskIds(value)
  const { mentionList = [], imageList = [], resourceReferences = [], httpFlowList = [], codeBlockList = [] } = value

  let attachedResourceInfo: AIInputEvent['AttachedResourceInfo'] = []
  for (const item of mentionList) {
    if (item.mentionType === 'risk') {
      continue
    }
    const addItem = getResourceInfoByMention(item)
    if (addItem) {
      attachedResourceInfo = [...attachedResourceInfo, addItem] // 不需要去重，按显示顺序给后端
    }
  }

  for (const item of imageList) {
    const addImageItem = {
      Type: AttachedResourceTypeEnum.CONTEXT_PROVIDER_TYPE_FILE,
      Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_KEY_FILE_PATH,
      Value: item,
    }
    if (addImageItem) {
      attachedResourceInfo = [...attachedResourceInfo, addImageItem]
    }
  }

  const httpFlowIdSet = new Set<string>()
  for (const item of httpFlowList) {
    // 兼容旧 History 资源中的字符串 flowIds 和单条 flowId。
    const ids = parseResourceReferenceIds(item.flowIds || item.flowId || '')
    ids.forEach((id) => httpFlowIdSet.add(id))
  }
  for (const { type, ids } of resourceReferences) {
    if (type !== 'risk') parseResourceReferenceIds(ids).forEach((id) => httpFlowIdSet.add(id))
  }
  attachedResourceInfo = [
    ...attachedResourceInfo,
    {
      Type: AttachedResourceTypeEnum.CONTEXT_PROVIDER_TYPE_HTTP_FLOW,
      Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_KEY_HTTP_FLOW_ID,
      Value: [...httpFlowIdSet],
    },
  ]

  if (validRiskIds.size) {
    attachedResourceInfo.push({
      Type: AttachedResourceTypeEnum.CONTEXT_PROVIDER_TYPE_RISK,
      Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_KEY_RISK_IDS,
      // 直接拼接校验过的数字文本，避免 int64 ID 转成 JS number 后丢失精度。
      Value: `[${[...validRiskIds].join(',')}]`,
    })
  }

  for (const item of codeBlockList) {
    const content = {
      path: item.path,
      startLine: item.range?.startLineNumber,
      endLine: item.range?.endLineNumber,
      language: item.language,
      content: item.content,
    }
    const addItem: AttachedResourceInfo[] = isIRify()
      ? [
          {
            Type: AttachedResourceTypeEnum.CONTEXT_PROVIDER_TYPE_CODE_BLOCK_Content,
            Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_TYPE_CODE_BLOCK_Content,
            Value: JSON.stringify(content),
          },
        ]
      : [
          {
            Type: AttachedResourceTypeEnum.CONTEXT_PROVIDER_TYPE_FILE,
            Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_KEY_CODE_BLOCK_Directory_ID,
            Value: item.rootPath,
          },
          // .yak 选区路径用 Type=code（可写交付）；其它文件路径仍用 Type=file（参考附加）
          {
            Type: isYaklangScriptDeliveryPath(item.path)
              ? AttachedResourceTypeEnum.CONTEXT_PROVIDER_TYPE_CODE
              : AttachedResourceTypeEnum.CONTEXT_PROVIDER_TYPE_FILE,
            Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_KEY_CODE_BLOCK_File_ID,
            Value: item.path,
          },
          {
            Type: AttachedResourceTypeEnum.CONTEXT_PROVIDER_TYPE_CODE_BLOCK_Content,
            Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_TYPE_CODE_BLOCK_Content,
            Value: JSON.stringify(content),
          },
        ]
    attachedResourceInfo = [...attachedResourceInfo, ...addItem]
  }

  return {
    attachedResourceInfo,
  }
}
// #endregion

/** 生成对话得 SessionId */
export const createActiveChatSessionId = () => {
  return uuidv4()
}

interface ReStartParams {
  /** 优先级高于 activeChat.StartParams */
  setting?: AIStartParams
  activeChat: AISession
  onStart: (params: UseChatIPCStartParams) => void
  shouldStart?: () => boolean
}

/** 把 IMSourceMeta.Platform 折算成本地区分型 source（仅写本地 sessionOwnerMap 索引，不进 gRPC）。
 *  - feishu → im-Lark（飞书）
 *  - dingtalk → im-DingTalk（钉钉）
 *  - 非 IM 会话返回 undefined：走 Params.Source 兜底 */
const resolveLocalSource = (activeChat: AISession): DeleteSessionsAISourceType | undefined => {
  if (activeChat.Source !== 'im') return undefined
  switch ((activeChat.IMSourceMeta?.Platform || '').trim().toLowerCase()) {
    case 'feishu':
      return DeleteSessionsAISourceEnum.lark
    case 'dingtalk':
      return DeleteSessionsAISourceEnum.dingTalk
    default:
      return DeleteSessionsAISourceEnum.im
  }
}

export type GlobalCommandRulesParams = Required<
  Pick<AIStartParams, 'DisableCommandSecurityRules' | 'DisableBuiltinSyntaxFlowRules'>
>

const COMMAND_RULES_KEYS = ['DisableCommandSecurityRules', 'DisableBuiltinSyntaxFlowRules'] as const

export const omitCommandRulesParams = <T extends AIStartParams>(params: T) => omit(params, COMMAND_RULES_KEYS)

const toGlobalCommandRulesParams = (
  config: Pick<AIGlobalConfig, 'DisableCommandSecurityRules' | 'DisableBuiltinSyntaxFlowRules'>,
): GlobalCommandRulesParams => ({
  DisableCommandSecurityRules: !!config.DisableCommandSecurityRules,
  DisableBuiltinSyntaxFlowRules: !!config.DisableBuiltinSyntaxFlowRules,
})

/** 启动只等这一会儿。引擎或 IPC 不返回时提示重试，避免页面一直停着。 */
const COMMAND_RULES_CONFIRM_MS = 8000

const waitForCommandRulesConfig = () => {
  const pending = getCanonicalAIGlobalConfig(true)
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      dropCanonicalRead(pending)
      reject(new Error('timeout'))
    }, COMMAND_RULES_CONFIRM_MS)
  })
  pending.then(
    () => clearTimeout(timer),
    () => clearTimeout(timer),
  )
  return Promise.race([pending, timeout])
}

/**
 * 命令执行安全规则（总开关、内置规则开关）以引擎确认的全局配置为准：
 * - 已有确认快照且没有待保存项时同步执行；
 * - 冷启动未加载或有保存进行中时，等待保存队列与引擎回读后再执行；
 * - 读取失败或超过 8 秒时提示重试。页面已经离开则不再启动。
 */
export const withConfirmedCommandRules = <T>(
  run: (rules: GlobalCommandRulesParams) => T,
  options?: { shouldRun?: () => boolean; onRejected?: () => void; asyncReturn?: T | 'pending' },
): T | 'pending' | undefined => {
  const { persistedAiGlobalConfig, configSavePending } = useAIGlobalConfigStore.getState()
  if (persistedAiGlobalConfig && !configSavePending) {
    return run(toGlobalCommandRulesParams(persistedAiGlobalConfig))
  }
  void waitForCommandRulesConfig()
    .then((config) => {
      if (options?.shouldRun && !options.shouldRun()) return
      // 点击时还有名额，回读后控制器可能再拒绝。调用方此时只拿到 pending，需要拒绝回调恢复草稿。
      if (run(toGlobalCommandRulesParams(config)) === false) options?.onRejected?.()
    })
    .catch(() => {
      if (options?.shouldRun && !options.shouldRun()) return
      yakitNotify('error', i18n.t('AIBashGuardRules.globalLoadFailed', { ns: 'aiAgent' }))
      options?.onRejected?.()
    })
  return options?.asyncReturn
}

/** 重启会话 */
export const onReStart = (props: ReStartParams) => {
  const { setting, activeChat, onStart, shouldStart } = props
  if (!activeChat?.SessionID) return
  const sessionId = activeChat.SessionID
  rememberSessionWorkSpaces([activeChat])
  // 等待旧连接关闭或全局配置读取期间，页面可能已卸载、切换会话或该会话已启动。
  const canStart = () => (!shouldStart || shouldStart()) && !globalSessionEngine.getSessionExecute(sessionId)
  const start = () => {
    if (!canStart()) return
    withConfirmedCommandRules(
      (commandRules) => {
        if (!canStart()) return
        withConfirmedEnableFunctionCallMode(
          (enableFunctionCallMode) => {
            if (!canStart()) return
            const request: AIStartParams = setting ?? {
              ...AIAgentSettingDefault,
              ...activeChat.StartParams,
              PreferSessionCachedConfig: true,
              UserQuery: '',
            }
            const baseParams = omit(omitCommandRulesParams(omitLegacyAIContextLimits(request)), [
              'EnableFunctionCallMode',
            ])
            // 发送初始化参数
            const aiInputEvent: AIInputEvent = {
              IsStart: true,
              Params: {
                ...baseParams,
                ...(isCodingAgent(request) ? codingResumeParams : {}),
                ...commandRules,
                // 调用模式按全局配置状态生效：无论是否传入 setting，均以确认后的全局配置为准。
                ...(enableFunctionCallMode === undefined ? {} : { EnableFunctionCallMode: enableFunctionCallMode }),
                TimelineSessionID: activeChat.SessionID,
              },
            }
            onStart({
              kind: 'resume',
              sessionId: sessionId,
              params: aiInputEvent,
              localSource: resolveLocalSource(activeChat),
            })
          },
          { shouldRun: canStart },
        )
      },
      { shouldRun: canStart },
    )
  }
  // 关页收尾还没结束（cancel 已发、end/落库未完）时重开：等收尾完成再建连，
  // 否则 onStart 会被占坑拦截静默返回，页面停在空历史的垂死 store
  if (globalSessionEngine.isSessionClosing(sessionId)) {
    void globalSessionEngine.whenSessionClosed(sessionId).then(start)
    return
  }
  if (!globalSessionEngine.getSessionExecute(sessionId)) start()
}
