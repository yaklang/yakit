import isNil from 'lodash/isNil'
import type { TFunction } from '@/i18n/useI18nNamespaces'
import type { SelectOptionsProps } from '@/demoComponents/itemSelect/ItemSelectType'
import type { AIModelConfig, ProbeReasoningEffortResponse } from '../utils'

/** 展开思考强度档位（部分厂商支持，需探测确认后展示） */
export const EXTENDED_EFFORTS = ['xhigh', 'max'] as const

/** 后端支持的档位顺序（none 对应前端 off） */
export const REASONING_EFFORT_LEVELS = ['off', 'low', 'medium', 'high', 'xhigh', 'max'] as const

/** 基础档位（旧引擎兼容回退展示）；no-set 为表单哨兵值，保存时转 undefined（跟随模型默认）；
 * 文案统一走 configNetwork 命名空间的 effort* key */
export const baseReasoningEffortOptions: (t: TFunction) => SelectOptionsProps[] = (t) => [
  { label: t('ConfigNetworkPage.effortDefault'), value: 'no-set' },
  { label: t('ConfigNetworkPage.effortOff'), value: 'off' },
  { label: t('ConfigNetworkPage.effortLow'), value: 'low' },
  { label: t('ConfigNetworkPage.effortMedium'), value: 'medium' },
  { label: t('ConfigNetworkPage.effortHigh'), value: 'high' },
]

const EFFORT_LABEL_KEYS: Record<string, string> = {
  'no-set': 'ConfigNetworkPage.effortDefault',
  off: 'ConfigNetworkPage.effortOff',
  low: 'ConfigNetworkPage.effortLow',
  medium: 'ConfigNetworkPage.effortMedium',
  high: 'ConfigNetworkPage.effortHigh',
  xhigh: 'ConfigNetworkPage.effortXhigh',
  max: 'ConfigNetworkPage.effortMax',
}

const EFFORT_DESCRIPTION_KEYS: Record<string, string> = {
  'no-set': 'ConfigNetworkPage.effortDescDefault',
  off: 'ConfigNetworkPage.effortDescOff',
  low: 'ConfigNetworkPage.effortDescLow',
  medium: 'ConfigNetworkPage.effortDescMedium',
  high: 'ConfigNetworkPage.effortDescHigh',
  xhigh: 'ConfigNetworkPage.effortDescXhigh',
  max: 'ConfigNetworkPage.effortDescMax',
}

/**旧值迁移到新档位语义；空值归一为 no-set */
export const normalizeReasoningEffort = (v?: string): string => {
  if (isNil(v) || v === '' || v === 'auto' || v === 'default') return 'no-set'
  if (v === 'middle') return 'medium'
  if (v === 'none' || v === 'disabled') return 'off'
  return v
}

/** 规范化后端返回或旧配置保存的档位列表：映射 none→off、去重并按固定顺序排列 */
export const normalizeSupportedEfforts = (efforts?: string[]): string[] => {
  if (!Array.isArray(efforts)) return []
  const values = new Set<string>()
  efforts.forEach((effort) => {
    const normalized = normalizeReasoningEffort(effort)
    if ((REASONING_EFFORT_LEVELS as readonly string[]).includes(normalized)) values.add(normalized)
  })
  return REASONING_EFFORT_LEVELS.filter((level) => values.has(level))
}

export interface LegacyEffortError {
  value: 'xhigh' | 'max'
  message: string
}

/**
 * 探测能力状态：
 * - unknown: 尚无响应，按未探测兜底
 * - legacy: 旧版引擎响应（无 Probed 字段），仅返回 xhigh/max 子集
 * - probed: 新引擎 Probed=true，supportedEfforts 为 [] 表示拒绝所有思考强度
 * - failed: 新引擎 Probed=false（缓存未命中或瞬时失败）
 */
export type EffortCapability =
  | { status: 'unknown'; errorMessage?: string }
  | {
      status: 'legacy'
      conclusive: boolean
      extendedEfforts: string[]
      errors: LegacyEffortError[]
      errorMessage?: string
    }
  | { status: 'probed'; supportedEfforts: string[]; errorMessage?: string }
  | { status: 'failed'; errorMessage?: string }

const legacyCapabilityFromResponse = (resp: ProbeReasoningEffortResponse) => {
  const extendedEfforts: string[] = []
  const errors: LegacyEffortError[] = []
  let conclusive = true
  const fields = [
    ['xhigh', resp.XhighSupported, resp.XhighErrorMessage],
    ['max', resp.MaxSupported, resp.MaxErrorMessage],
  ] as const
  fields.forEach(([value, supported, errorMessage]) => {
    if (supported) {
      extendedEfforts.push(value)
      return
    }
    const message = errorMessage ? String(errorMessage) : ''
    errors.push({ value, message })
    if (message) conclusive = false
  })
  return { status: 'legacy' as const, conclusive, extendedEfforts: normalizeSupportedEfforts(extendedEfforts), errors }
}

export const effortCapabilityFromResponse = (resp?: ProbeReasoningEffortResponse | null): EffortCapability => {
  if (!resp) return { status: 'unknown' }
  if (typeof resp.Probed === 'boolean') {
    if (!resp.Probed) return { status: 'failed', errorMessage: resp.ErrorMessage || undefined }
    return { status: 'probed', supportedEfforts: normalizeSupportedEfforts(resp.SupportedEfforts) }
  }
  return legacyCapabilityFromResponse(resp)
}

export interface EffortProbeResult {
  /** 所有扩展档位是否都得到了无错误的探测结果 */
  conclusive: boolean
  /** 本次探测确认支持的扩展档位 */
  efforts: string[]
}

/** 收集明确支持的扩展档位（供旧字段 ProbedExtendedEfforts / EffortProbed 兼容同步） */
export const effortProbeResultFromResponse = (resp: ProbeReasoningEffortResponse): EffortProbeResult => {
  const capability = effortCapabilityFromResponse(resp)
  if (capability.status === 'probed') {
    return {
      conclusive: true,
      efforts: capability.supportedEfforts.filter((effort) => (EXTENDED_EFFORTS as readonly string[]).includes(effort)),
    }
  }
  if (capability.status === 'legacy') {
    return { conclusive: capability.conclusive, efforts: capability.extendedEfforts }
  }
  return { conclusive: false, efforts: [] }
}

/** 由模型配置中保存的旧探测字段构造兼容能力 */
export const capabilityFromPersistedEfforts = (
  probed?: boolean,
  extendedEfforts?: string[],
): EffortCapability | undefined => {
  if (!probed && extendedEfforts === undefined) return undefined
  return {
    status: 'legacy',
    conclusive: probed !== false,
    extendedEfforts: normalizeSupportedEfforts(extendedEfforts),
    errors: [],
  }
}

/** 合并前后能力：瞬时失败（或旧缓存未命中）时保留之前已知能力，仅附加错误信息 */
export const mergeEffortCapability = (
  previous: EffortCapability | undefined,
  next: EffortCapability,
): EffortCapability => {
  if (next.status === 'failed') {
    if (!previous || previous.status === 'unknown' || previous.status === 'failed') {
      return next.errorMessage ? next : (previous ?? next)
    }
    if (!next.errorMessage) return previous
    return { ...previous, errorMessage: next.errorMessage }
  }
  if (next.status === 'unknown' && previous) return previous
  return next
}

export const formatEffortProbeErrorMessage = (message: string): string => {
  if (!message) return ''
  try {
    const parsed = JSON.parse(message) as { error?: { message?: unknown } }
    return typeof parsed?.error?.message === 'string' ? parsed.error.message : message
  } catch {
    return message
  }
}

export interface EffortProbeErrorDisplay {
  value?: 'xhigh' | 'max'
  message: string
}

/** 统一提取需要展示的探测错误（旧引擎按档位错误 + 新引擎瞬时错误） */
export const effortProbeErrorsFromCapability = (capability?: EffortCapability): EffortProbeErrorDisplay[] => {
  if (!capability) return []
  const errors: EffortProbeErrorDisplay[] = []
  if (capability.status === 'legacy') {
    capability.errors.forEach(({ value, message }) => errors.push({ value, message }))
  }
  if (capability.errorMessage) errors.push({ message: capability.errorMessage })
  return errors
}

export interface ReasoningEffortOption extends SelectOptionsProps {
  value: string
  disabled?: boolean
}

export interface ReasoningEffortView {
  options: ReasoningEffortOption[]
  /** 规范化并对齐后的展示值 */
  value: string
  /** 当前配置值不受支持，已对齐到受支持档位 */
  adjusted: boolean
  /** 已探测且不支持任何思考强度档位（锁定选择器） */
  disabled: boolean
  allUnsupported: boolean
}

/** 将不受支持的档位向最近的受支持档位对齐（等距优先较低档位） */
export const alignReasoningEffortToSupported = (value: string, supportedEfforts: string[]): string => {
  const supported = normalizeSupportedEfforts(supportedEfforts)
  if (!supported.length) return 'no-set'
  if (value === 'no-set' || supported.includes(value)) return value
  // 保持与后端 ClampThinkingLevelToSupported 一致：期望开启思考时不能反向降级为 off
  const candidates = value === 'off' ? supported : supported.filter((effort) => effort !== 'off')
  if (!candidates.length) return 'no-set'
  const targetIndex = (REASONING_EFFORT_LEVELS as readonly string[]).indexOf(value)
  if (targetIndex === -1) return candidates[0]
  let best = candidates[0]
  let bestDistance = Number.POSITIVE_INFINITY
  candidates.forEach((effort) => {
    const index = (REASONING_EFFORT_LEVELS as readonly string[]).indexOf(effort)
    const distance = Math.abs(index - targetIndex)
    if (distance < bestDistance) {
      best = effort
      bestDistance = distance
    }
  })
  return best
}

/** 提取思考强度档位的本地化标签（未知值保留原值，已支持哨兵值统一映射） */
export const getReasoningEffortLabel = (t: TFunction, value?: string): string => {
  const normalized = normalizeReasoningEffort(value)
  const key = EFFORT_LABEL_KEYS[normalized]
  return key ? t(key) : normalized
}

/** 提取思考强度档位的本地化 Tooltip 描述 */
export const getReasoningEffortDescription = (t: TFunction, value?: string): string => {
  const normalized = normalizeReasoningEffort(value)
  const key = EFFORT_DESCRIPTION_KEYS[normalized]
  return key ? t(key) : ''
}

const createOption = (t: TFunction, value: string): ReasoningEffortOption => ({
  label: getReasoningEffortLabel(t, value),
  value,
})

export const resolveReasoningEffortView = (
  t: TFunction,
  capability: EffortCapability = { status: 'unknown' },
  currentValue?: string,
): ReasoningEffortView => {
  const normalized = normalizeReasoningEffort(currentValue)

  if (capability.status === 'probed') {
    const supportedEfforts = normalizeSupportedEfforts(capability.supportedEfforts)
    if (!supportedEfforts.length) {
      return {
        options: [],
        value: 'no-set',
        adjusted: false,
        disabled: true,
        allUnsupported: true,
      }
    }
    const options: ReasoningEffortOption[] = [
      createOption(t, 'no-set'),
      ...supportedEfforts.map((effort) => createOption(t, effort)),
    ]
    const value = alignReasoningEffortToSupported(normalized, supportedEfforts)
    return {
      options,
      value,
      adjusted: value !== normalized,
      disabled: false,
      allUnsupported: false,
    }
  }

  if (capability.status !== 'legacy') {
    return {
      options: [],
      value: normalized,
      adjusted: false,
      disabled: false,
      allUnsupported: false,
    }
  }

  const extendedEfforts = normalizeSupportedEfforts(capability.extendedEfforts)
  const errorValues = new Set(capability.errors.map(({ value }) => value))
  const options: ReasoningEffortOption[] = baseReasoningEffortOptions(t).map((option) => ({
    label: option.label,
    value: String(option.value),
  }))
  EXTENDED_EFFORTS.forEach((effort) => {
    if (extendedEfforts.includes(effort) || (normalized === effort && !errorValues.has(effort))) {
      options.push(createOption(t, effort))
    }
  })
  const value =
    options.some((option) => option.value === normalized) ||
    !(EXTENDED_EFFORTS as readonly string[]).includes(normalized)
      ? normalized
      : alignReasoningEffortToSupported(normalized, [...REASONING_EFFORT_LEVELS.slice(0, 4), ...extendedEfforts])
  return {
    options,
    value,
    adjusted: value !== normalized,
    disabled: false,
    allUnsupported: false,
  }
}

/** 兼容旧调用：数组视为旧引擎确认的扩展档位 */
export const buildReasoningEffortOptions = (
  t: TFunction,
  capabilityOrExtended?: EffortCapability | string[],
  currentValue?: string,
): ReasoningEffortOption[] => {
  const capability: EffortCapability = Array.isArray(capabilityOrExtended)
    ? {
        status: 'legacy',
        conclusive: true,
        extendedEfforts: normalizeSupportedEfforts(capabilityOrExtended),
        errors: [],
      }
    : (capabilityOrExtended ?? { status: 'unknown' })
  return resolveReasoningEffortView(t, capability, currentValue).options
}

const sameEffortList = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index])

/** 将探测能力同步到模型旧兼容字段，并裁剪不受支持的已选档位；无变化时返回原对象 */
export const applyEffortCapabilityToModel = (model: AIModelConfig, capability: EffortCapability): AIModelConfig => {
  if (capability.status === 'probed') {
    const supportedEfforts = normalizeSupportedEfforts(capability.supportedEfforts)
    const efforts = supportedEfforts.filter((effort) => (EXTENDED_EFFORTS as readonly string[]).includes(effort))
    const normalized = normalizeReasoningEffort(model.Provider.ReasoningEffort)
    const aligned = supportedEfforts.length ? alignReasoningEffortToSupported(normalized, supportedEfforts) : normalized
    const previousEfforts = normalizeSupportedEfforts(model.ProbedExtendedEfforts)
    const changedProbed = model.EffortProbed !== true
    const changedExtends = !sameEffortList(previousEfforts, efforts)
    const changedEffort = supportedEfforts.length > 0 && aligned !== normalized
    if (!changedProbed && !changedExtends && !changedEffort) return model
    const next: AIModelConfig = { ...model, EffortProbed: true, ProbedExtendedEfforts: efforts }
    if (changedEffort) {
      const Provider = { ...model.Provider }
      if (aligned === 'no-set') delete Provider.ReasoningEffort
      else Provider.ReasoningEffort = aligned
      next.Provider = Provider
    }
    return next
  }
  if (capability.status === 'legacy') {
    const previousEfforts = normalizeSupportedEfforts(model.ProbedExtendedEfforts)
    if (model.EffortProbed === capability.conclusive && sameEffortList(previousEfforts, capability.extendedEfforts)) {
      return model
    }
    return {
      ...model,
      EffortProbed: capability.conclusive,
      ProbedExtendedEfforts: capability.extendedEfforts,
    }
  }
  return model
}
