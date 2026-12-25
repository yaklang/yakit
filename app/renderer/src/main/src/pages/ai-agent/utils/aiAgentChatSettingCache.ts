import { codingBindingKeys, emptyCodingBinding } from '../coding/binding'
import cloneDeep from 'lodash/cloneDeep'
import omit from 'lodash/omit'
import isEqual from 'lodash/isEqual'
import { AISourceEnum } from '@/pages/ai-re-act/hooks/grpcApi'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import emiter from '@/utils/eventBus/eventBus'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import type { AIAgentSetting } from '../aiAgentType'
import { AIAgentSettingDefault } from '../defaultConstant'

const omitPersistKeys = [
  'AIService',
  'AIModelName',
  'TimelineSessionID',
  'TimelineContentSizeLimit',
  'RuntimeContextSizeLimit',
  'DisableCommandSecurityRules',
  'DisableBuiltinSyntaxFlowRules',
] as const
const omitSessionRuntimeKeys = [
  'EnablePlan',
  'SyncPerceptionTrigger',
  'SingleModelMode',
  'Source',
  ...codingBindingKeys,
] as const
export const reviewSettingKeys = ['ReviewPolicy', 'AIReviewRiskControlScore'] as const

export const stripAIAgentChatSettingForPersist = (setting: Partial<AIAgentSetting>): Partial<AIAgentSetting> => {
  const data = omit(setting, [...omitPersistKeys, ...omitSessionRuntimeKeys]) as Partial<AIAgentSetting>
  if (data.Strategy) {
    data.Strategy = omit(data.Strategy, ['EnableMultiAgent', 'EnableGoalMode'])
  }
  return data
}

export const serializeAIAgentChatSetting = (setting: AIAgentSetting) => {
  return JSON.stringify(stripAIAgentChatSettingForPersist(setting))
}

const changedFields = <T extends object>(before: T, after: T): Partial<T> => {
  const patch: Partial<T> = {}
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (!isEqual(before[key], after[key])) patch[key] = after[key]
  }
  return patch
}

export const getChatSettingPatch = (current: AIAgentSetting, next: AIAgentSetting): Partial<AIAgentSetting> => {
  const { Strategy: previousStrategy, ...before } = stripAIAgentChatSettingForPersist(current)
  const { Strategy: nextStrategy, ...after } = stripAIAgentChatSettingForPersist(next)
  const patch = changedFields(before, after)
  const strategy = changedFields(previousStrategy ?? {}, nextStrategy ?? {})
  return Object.keys(strategy).length ? { ...patch, Strategy: strategy } : patch
}

export const applyAIAgentChatSettingBroadcast = (
  current: AIAgentSetting,
  incoming: Partial<AIAgentSetting>,
): AIAgentSetting => {
  const patch = stripAIAgentChatSettingForPersist(incoming)
  const next: AIAgentSetting = {
    ...current,
    ...patch,
    Strategy: {
      ...current.Strategy,
      ...patch.Strategy,
    },
  }
  if ((patch as Record<string, unknown>).EnableFunctionCallMode === null) {
    next.EnableFunctionCallMode = undefined
  }
  return next
}

/** 读已保存设置：只铺默认值、去掉模型字段，不改会话开关 */
export const mergeAIAgentChatSettingCache = (cache: Partial<AIAgentSetting>): AIAgentSetting => {
  const saved = omit(cache, omitPersistKeys) as Partial<AIAgentSetting>
  const merged: AIAgentSetting = {
    ...cloneDeep(AIAgentSettingDefault),
    ...saved,
    Strategy: {
      ...cloneDeep(AIAgentSettingDefault.Strategy),
      ...saved.Strategy,
    },
  }
  if ((merged as Record<string, unknown>).EnableFunctionCallMode === null) {
    merged.EnableFunctionCallMode = undefined
  }
  return merged
}

export const applyAIAgentChatSettingSessionDefaults = (setting: AIAgentSetting): AIAgentSetting => {
  return {
    ...setting,
    SyncPerceptionTrigger: false,
    EnablePlan: false,
    SingleModelMode: false,
    ...emptyCodingBinding,
    Source: AISourceEnum.aiAgent,
    Strategy: {
      ...setting.Strategy,
      EnableMultiAgent: false,
      EnableGoalMode: false,
    },
  }
}

export type LoadAIAgentChatSettingResult =
  | { status: 'success'; setting: AIAgentSetting }
  | { status: 'empty' }
  | { status: 'error' }

let latestEnableFunctionCallMode: boolean | undefined
let hasConfirmedEnableFunctionCallModeSnapshot = false
let pendingEnableFunctionCallModeWrites = 0

export const getLatestEnableFunctionCallMode = () => latestEnableFunctionCallMode

export const hasConfirmedEnableFunctionCallMode = () =>
  hasConfirmedEnableFunctionCallModeSnapshot && pendingEnableFunctionCallModeWrites === 0

export const setConfirmedEnableFunctionCallModeForTest = (value: boolean | undefined) => {
  latestEnableFunctionCallMode = value
  hasConfirmedEnableFunctionCallModeSnapshot = true
  pendingEnableFunctionCallModeWrites = 0
}

export const resetLatestEnableFunctionCallModeForTest = () => {
  latestEnableFunctionCallMode = undefined
  hasConfirmedEnableFunctionCallModeSnapshot = false
  pendingEnableFunctionCallModeWrites = 0
}

const serializeAIAgentChatSettingBroadcast = (source: Partial<AIAgentSetting>, isFullReset: boolean) => {
  const stripped = stripAIAgentChatSettingForPersist(source) as Record<string, unknown>
  if (isFullReset || ('EnableFunctionCallMode' in source && source.EnableFunctionCallMode === undefined)) {
    stripped.EnableFunctionCallMode = source.EnableFunctionCallMode ?? null
  }
  return JSON.stringify(stripped)
}

const readAIAgentChatSetting = async (): Promise<Exclude<LoadAIAgentChatSettingResult, { status: 'error' }>> => {
  const res = await getRemoteValue(RemoteAIAgentGV.AIAgentChatSetting)
  if (!res) return { status: 'empty' }
  const cache = JSON.parse(res) as unknown
  if (typeof cache !== 'object' || !cache) throw new Error('Invalid AI chat settings')
  return { status: 'success', setting: mergeAIAgentChatSettingCache(cache as AIAgentSetting) }
}

// 会话只写共享项。与全局设置的写入串行，避免读到旧审核默认值后再覆盖新的全局选择。
let pendingWrite: Promise<unknown> = Promise.resolve()
export const loadAIAgentChatSetting = async (): Promise<LoadAIAgentChatSettingResult> => {
  const writesBeforeRead = pendingWrite
  const result = await writesBeforeRead.then(readAIAgentChatSetting).catch(() => ({ status: 'error' }) as const)
  // 过期读取不能发布快照；只有确认仍是当前队列的成功结果才能覆盖。
  if (writesBeforeRead !== pendingWrite) return loadAIAgentChatSetting()
  if (result.status !== 'error') {
    latestEnableFunctionCallMode = result.status === 'success' ? result.setting.EnableFunctionCallMode : undefined
    hasConfirmedEnableFunctionCallModeSnapshot = true
  }
  return result
}

const CALL_MODE_CONFIRM_MS = 8000
const waitForCallMode = async (): Promise<LoadAIAgentChatSettingResult> => {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      loadAIAgentChatSetting(),
      new Promise<LoadAIAgentChatSettingResult>((resolve) => {
        timeout = setTimeout(() => resolve({ status: 'error' }), CALL_MODE_CONFIRM_MS)
      }),
    ])
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * 调用模式（EnableFunctionCallMode）以确认后的全局设置快照为准：
 * - 已有确认快照且无进行中的保存时同步执行；
 * - 冷启动未加载或有保存进行中时，等待队列读取完成后再执行；
 * - 读取失败或超时时退回已确认值；无快照则仍省略该字段，不确认默认值，也不清除历史模式。
 */
export const withConfirmedEnableFunctionCallMode = <T>(
  run: (enableFunctionCallMode: boolean | undefined) => T,
  options?: { shouldRun?: () => boolean; onRejected?: () => void; asyncReturn?: T | 'pending' },
): T | 'pending' | undefined => {
  if (hasConfirmedEnableFunctionCallMode()) {
    return run(latestEnableFunctionCallMode)
  }
  void waitForCallMode()
    .then((result) => {
      if (options?.shouldRun && !options.shouldRun()) return
      const mode =
        result.status === 'success'
          ? result.setting.EnableFunctionCallMode
          : result.status === 'empty'
            ? undefined
            : latestEnableFunctionCallMode
      let accepted: T | false = false
      try {
        accepted = run(mode)
      } catch (error) {
        // 启动回调可能已产生副作用，不能因为异常而重新派发。
        console.error('Failed to start AI chat', error)
      }
      if (accepted === false) options?.onRejected?.()
    })
    .catch((error: unknown) => {
      console.error('Failed to resolve AI chat startup', error)
    })
  return options?.asyncReturn
}

const queueSettingWrite = <T>(write: () => Promise<T>) => {
  const result = pendingWrite.then(write)
  pendingWrite = result.catch(() => undefined)
  return result
}

/** 全局设置按字段合并到队列执行时的最新配置；省略 patch 表示重置全部。 */
export const persistAIAgentChatSetting = (patch?: Partial<AIAgentSetting>) => {
  pendingEnableFunctionCallModeWrites += 1
  return queueSettingWrite(async () => {
    try {
      let saved = AIAgentSettingDefault
      if (patch) {
        const cached = await readAIAgentChatSetting()
        saved = applyAIAgentChatSettingBroadcast(cached.status === 'success' ? cached.setting : saved, patch)
      }
      await setRemoteValue(RemoteAIAgentGV.AIAgentChatSetting, serializeAIAgentChatSetting(saved))
      latestEnableFunctionCallMode = saved.EnableFunctionCallMode
      hasConfirmedEnableFunctionCallModeSnapshot = true
      emiter.emit('onAIAgentChatSettingChange', serializeAIAgentChatSettingBroadcast(patch ?? saved, !patch))
      return saved
    } finally {
      pendingEnableFunctionCallModeWrites = Math.max(0, pendingEnableFunctionCallModeWrites - 1)
    }
  })
}
