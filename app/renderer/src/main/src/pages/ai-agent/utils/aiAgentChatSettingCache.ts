import cloneDeep from 'lodash/cloneDeep'
import omit from 'lodash/omit'
import type { AIAgentSetting } from '../aiAgentType'
import { AIAgentSettingDefault } from '../defaultConstant'
import type { AIStartParams } from '@/pages/ai-re-act/hooks/grpcApi'

// 保留当前产品的模式缓存行为，本批仅同步官方废弃字段清理与新阈值默认值。
const nonPersistentKeys = [
  'AIService',
  'AIModelName',
  'TimelineContentSizeLimit',
  'ModelContextKey',
  'DisableContextAutoAdjust',
] as const

export const stripAIAgentChatSettingForPersist = (setting: Partial<AIAgentSetting>): Partial<AIAgentSetting> =>
  omit(setting, setting.ModelContextKey ? [...nonPersistentKeys, 'RuntimeContextSizeLimit'] : nonPersistentKeys)

export const mergeAIAgentChatSettingCache = (cache: Partial<AIAgentSetting>): AIAgentSetting => ({
  ...cloneDeep(AIAgentSettingDefault),
  ...stripAIAgentChatSettingForPersist(cache),
})

/** Durable start params store bytes; the editable UI stores KB. Never carry a previous first question into defaults. */
export const getSessionTabSetting = (params?: AIStartParams): AIAgentSetting => ({
  ...cloneDeep(AIAgentSettingDefault),
  ...cloneDeep(
    omit(params || {}, [
      'UserQuery',
      'CoordinatorId',
      'Sequence',
      'McpServers',
      'ModelContextKey',
      'DisableContextAutoAdjust',
    ]),
  ),
  ...(params
    ? {
        RuntimeContextSizeLimit: params.ModelContextKey
          ? 0
          : Math.max(0, Number(params.RuntimeContextSizeLimit) || 0) / 1024,
      }
    : {}),
  TimelineSessionID: '',
})
