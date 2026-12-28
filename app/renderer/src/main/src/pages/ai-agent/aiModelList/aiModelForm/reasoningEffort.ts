import isNil from 'lodash/isNil'
import type { TFunction } from '@/i18n/useI18nNamespaces'
import type { SelectOptionsProps } from '@/demoComponents/itemSelect/ItemSelectType'
import type { AIModelConfig, ProbeReasoningEffortResponse } from '../utils'

/**扩展思考强度档位（部分厂商支持，需探测确认后展示） */
export const EXTENDED_EFFORTS = ['xhigh', 'max'] as const

/**旧引擎的基础档位；no-set 为表单哨兵值，保存时转 undefined（跟随模型默认）；
 * 文案统一走 configNetwork 命名空间的 effort* key */
export const baseReasoningEffortOptions: (t: TFunction) => SelectOptionsProps[] = (t) => [
  { label: t('ConfigNetworkPage.effortDefault'), value: 'no-set' },
  { label: t('ConfigNetworkPage.effortOff'), value: 'off' },
  { label: t('ConfigNetworkPage.effortLow'), value: 'low' },
  { label: t('ConfigNetworkPage.effortMedium'), value: 'medium' },
  { label: t('ConfigNetworkPage.effortHigh'), value: 'high' },
]

/**旧值迁移到新档位语义；空值归一为 no-set */
export const normalizeReasoningEffort = (v?: string): string => {
  if (isNil(v) || v === '' || v === 'auto' || v === 'default') return 'no-set'
  if (v === 'middle') return 'medium'
  if (v === 'none' || v === 'disabled') return 'off'
  return v
}

const levels = ['off', 'low', 'medium', 'high', ...EXTENDED_EFFORTS]

const supportedEfforts = (response: ProbeReasoningEffortResponse) => {
  const values = new Set(response.SupportedEfforts?.map(normalizeReasoningEffort))
  return levels.filter((level) => values.has(level))
}

/** 取最近的可用档，距离相同时优先较低档。明确开启思考时不自动切换为关闭。 */
export const alignReasoningEffort = (value: string | undefined, response: ProbeReasoningEffortResponse) => {
  const current = normalizeReasoningEffort(value)
  if (!response.Probed || current === 'no-set') return current
  const target = levels.indexOf(current)
  let best = 'no-set'
  let distance = Infinity
  for (const level of supportedEfforts(response)) {
    if (level === 'off' && current !== 'off') continue
    const diff = Math.abs(levels.indexOf(level) - target)
    if (diff < distance) {
      best = level
      distance = diff
    }
  }
  return best
}

export type EffortStatus = 'unknown' | 'legacy' | 'probed' | 'failed'

/** CacheOnly 未命中时 proto3 可能省略 false，解码后只剩各字段的默认值。 */
export const effortStatus = (response?: ProbeReasoningEffortResponse, cacheOnly = false): EffortStatus => {
  if (!response) return 'unknown'
  if (response.Probed) return 'probed'
  if (response.ErrorMessage) return 'failed'
  if (
    cacheOnly &&
    !response.XhighSupported &&
    !response.MaxSupported &&
    !response.XhighErrorMessage &&
    !response.MaxErrorMessage
  )
    return 'unknown'
  return response.Probed === false ? 'failed' : 'legacy'
}

const allEffortOptions = (t: TFunction) => [
  ...baseReasoningEffortOptions(t),
  { value: 'xhigh', label: t('ConfigNetworkPage.effortXhigh') },
  { value: 'max', label: t('ConfigNetworkPage.effortMax') },
]

export const getReasoningEffortLabel = (t: TFunction, value: string) => {
  const option = allEffortOptions(t).find((item) => item.value === value)
  return String(option?.label ?? value).replace(/（[^）]*）|\([^)]*\)/g, '')
}

export const buildReasoningEffortOptions = (
  t: TFunction,
  extended?: string[],
  response?: ProbeReasoningEffortResponse,
): SelectOptionsProps[] => {
  const status = effortStatus(response)
  if (status === 'probed' && response) {
    const supported = supportedEfforts(response)
    if (!supported.length) return []
    return allEffortOptions(t).filter(({ value }) => value === 'no-set' || supported.includes(value))
  }
  // 只在已确认是旧引擎，或有已保存的旧探测结果时，才提供固定基础档位。
  const known = status === 'legacy' && response ? effortProbeResultFromResponse(response).efforts : extended
  if (!known) return []
  return allEffortOptions(t).filter(({ value }) => !EXTENDED_EFFORTS.includes(value) || known.includes(value))
}

export interface EffortProbeResult {
  /** 所有扩展档位是否都得到了无错误的探测结果 */
  conclusive: boolean
  /**本次探测确认支持的扩展档位 */
  efforts: string[]
}

/** 收集明确支持的档位。有错误说明的否定结果不视为已完成探测。 */
export const effortProbeResultFromResponse = (resp: ProbeReasoningEffortResponse): EffortProbeResult => {
  const status = effortStatus(resp)
  if (status === 'probed') {
    const supported = supportedEfforts(resp)
    return { conclusive: true, efforts: EXTENDED_EFFORTS.filter((level) => supported.includes(level)) }
  }
  if (status !== 'legacy') return { conclusive: false, efforts: [] }
  const efforts: string[] = []
  let conclusive = true
  if (resp?.XhighSupported) {
    efforts.push('xhigh')
  } else if (resp?.XhighErrorMessage) {
    conclusive = false
  }
  if (resp?.MaxSupported) {
    efforts.push('max')
  } else if (resp?.MaxErrorMessage) {
    conclusive = false
  }
  return { conclusive, efforts }
}

export const applyEffortProbe = (model: AIModelConfig, response: ProbeReasoningEffortResponse) => {
  const { conclusive, efforts } = effortProbeResultFromResponse(response)
  if (!conclusive) return model
  const current = normalizeReasoningEffort(model.Provider.ReasoningEffort)
  const aligned = alignReasoningEffort(current, response)
  // 新引擎已持久化完整档位，只同步现有的旧版扩展字段，避免单纯查看模型触发保存。
  const syncLegacy = !response.Probed || model.EffortProbed || !!model.ProbedExtendedEfforts?.length
  const next =
    syncLegacy && (!model.EffortProbed || (model.ProbedExtendedEfforts ?? []).join() !== efforts.join())
      ? { ...model, EffortProbed: true, ProbedExtendedEfforts: efforts }
      : model
  if (current === aligned) return next
  const Provider = { ...model.Provider }
  if (aligned === 'no-set') delete Provider.ReasoningEffort
  else Provider.ReasoningEffort = aligned
  return { ...next, Provider }
}
