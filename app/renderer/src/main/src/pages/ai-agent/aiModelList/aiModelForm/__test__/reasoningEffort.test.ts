import { describe, expect, it } from 'vitest'
import type { TFunction } from '@/i18n/useI18nNamespaces'
import type { AIModelConfig, ProbeReasoningEffortResponse } from '../../utils'
import {
  alignReasoningEffortToSupported,
  applyEffortCapabilityToModel,
  buildReasoningEffortOptions,
  capabilityFromPersistedEfforts,
  effortCapabilityFromResponse,
  getReasoningEffortDescription,
  getReasoningEffortLabel,
  effortProbeErrorsFromCapability,
  effortProbeResultFromResponse,
  mergeEffortCapability,
  normalizeReasoningEffort,
  normalizeSupportedEfforts,
  resolveReasoningEffortView,
} from '../reasoningEffort'

const resp = (item: Partial<ProbeReasoningEffortResponse>): ProbeReasoningEffortResponse =>
  item as ProbeReasoningEffortResponse

const t = ((key: string) => key) as TFunction

describe('normalizeReasoningEffort', () => {
  it('归一空值与跟随默认语义为 no-set', () => {
    expect(normalizeReasoningEffort(undefined)).toBe('no-set')
    expect(normalizeReasoningEffort('')).toBe('no-set')
    expect(normalizeReasoningEffort('auto')).toBe('no-set')
    expect(normalizeReasoningEffort('default')).toBe('no-set')
  })

  it('迁移旧档位取值', () => {
    expect(normalizeReasoningEffort('middle')).toBe('medium')
    expect(normalizeReasoningEffort('none')).toBe('off')
    expect(normalizeReasoningEffort('disabled')).toBe('off')
  })

  it('新档位取值原样返回', () => {
    expect(normalizeReasoningEffort('off')).toBe('off')
    expect(normalizeReasoningEffort('low')).toBe('low')
    expect(normalizeReasoningEffort('medium')).toBe('medium')
    expect(normalizeReasoningEffort('high')).toBe('high')
    expect(normalizeReasoningEffort('xhigh')).toBe('xhigh')
    expect(normalizeReasoningEffort('max')).toBe('max')
  })
})

describe('思考强度标签与描述', () => {
  it.each([
    ['no-set', 'ConfigNetworkPage.effortDefault', 'ConfigNetworkPage.effortDescDefault'],
    [undefined, 'ConfigNetworkPage.effortDefault', 'ConfigNetworkPage.effortDescDefault'],
    ['auto', 'ConfigNetworkPage.effortDefault', 'ConfigNetworkPage.effortDescDefault'],
    ['off', 'ConfigNetworkPage.effortOff', 'ConfigNetworkPage.effortDescOff'],
    ['low', 'ConfigNetworkPage.effortLow', 'ConfigNetworkPage.effortDescLow'],
    ['medium', 'ConfigNetworkPage.effortMedium', 'ConfigNetworkPage.effortDescMedium'],
    ['high', 'ConfigNetworkPage.effortHigh', 'ConfigNetworkPage.effortDescHigh'],
    ['xhigh', 'ConfigNetworkPage.effortXhigh', 'ConfigNetworkPage.effortDescXhigh'],
    ['max', 'ConfigNetworkPage.effortMax', 'ConfigNetworkPage.effortDescMax'],
  ])('统一解析 %s 的本地化标签与 Tooltip', (value, labelKey, descKey) => {
    expect(getReasoningEffortLabel(t, value)).toBe(labelKey)
    expect(getReasoningEffortDescription(t, value)).toBe(descKey)
  })

  it('未知档位不泄露 raw no-set 且描述为空', () => {
    expect(getReasoningEffortLabel(t, 'no-set')).toBe('ConfigNetworkPage.effortDefault')
    expect(getReasoningEffortLabel(t, 'middle')).toBe('ConfigNetworkPage.effortMedium')
    expect(getReasoningEffortDescription(t, 'unknown')).toBe('')
  })
})

describe('buildReasoningEffortOptions', () => {
  it('未探测时返回空选项，不生成假占位按钮', () => {
    expect(buildReasoningEffortOptions(t)).toEqual([])
  })

  it('旧引擎数组入参仍按确认扩展档位构建', () => {
    const options = buildReasoningEffortOptions(t, ['xhigh'])
    expect(options.map((o) => o.value)).toEqual(['no-set', 'off', 'low', 'medium', 'high', 'xhigh'])
  })

  it('旧引擎下当前值为扩展档且未探测确认时保留该选项且不重复', () => {
    const options = buildReasoningEffortOptions(t, ['max'], 'max')
    expect(options.map((o) => o.value)).toEqual(['no-set', 'off', 'low', 'medium', 'high', 'max'])
  })

  it('当前值为旧档位时按归一化结果处理', () => {
    const options = buildReasoningEffortOptions(t, [], 'middle')
    expect(options.map((o) => o.value)).toEqual(['no-set', 'off', 'low', 'medium', 'high'])
  })

  it('基础档位 label 经由 t 翻译', () => {
    const options = buildReasoningEffortOptions(t, [])
    expect(options[0].label).toBe('ConfigNetworkPage.effortDefault')
    expect(options[1].label).toBe('ConfigNetworkPage.effortOff')
    expect(options[2].label).toBe('ConfigNetworkPage.effortLow')
    expect(options[3].label).toBe('ConfigNetworkPage.effortMedium')
    expect(options[4].label).toBe('ConfigNetworkPage.effortHigh')
  })

  it('扩展档位 label 经由 t 翻译', () => {
    const options = buildReasoningEffortOptions(t, ['xhigh', 'max'])
    expect(options[5].label).toBe('ConfigNetworkPage.effortXhigh')
    expect(options[6].label).toBe('ConfigNetworkPage.effortMax')
  })
})

describe('effortProbeResultFromResponse', () => {
  it('两个扩展档都支持', () => {
    expect(effortProbeResultFromResponse(resp({ XhighSupported: true, MaxSupported: true }))).toEqual({
      conclusive: true,
      efforts: ['xhigh', 'max'],
    })
  })

  it('仅支持其中一个', () => {
    expect(effortProbeResultFromResponse(resp({ XhighSupported: false, MaxSupported: true }))).toEqual({
      conclusive: true,
      efforts: ['max'],
    })
  })

  it('都不支持且无错误时为确定结论（探测过的合法终态）', () => {
    expect(effortProbeResultFromResponse(resp({ XhighSupported: false, MaxSupported: false }))).toEqual({
      conclusive: true,
      efforts: [],
    })
  })

  it('限流/网络失败等瞬时错误不算不支持，结论不可缓存', () => {
    expect(
      effortProbeResultFromResponse(
        resp({ XhighSupported: false, XhighErrorMessage: '429 too many requests', MaxSupported: false }),
      ),
    ).toEqual({ conclusive: false, efforts: [] })
  })

  it('单个档位出错即整体不可缓存，已成功档位不落库', () => {
    expect(
      effortProbeResultFromResponse(resp({ XhighSupported: true, MaxSupported: false, MaxErrorMessage: 'timeout' })),
    ).toEqual({ conclusive: false, efforts: ['xhigh'] })
  })
})

describe('新探测契约解析', () => {
  it('Probed=true 映射 none→off、去重并按固定顺序返回支持档位', () => {
    const capability = effortCapabilityFromResponse(
      resp({ Probed: true, SupportedEfforts: ['max', 'none', 'medium', 'low', 'medium', 'xhigh', 'high'] }),
    )
    expect(capability).toEqual({
      status: 'probed',
      supportedEfforts: ['off', 'low', 'medium', 'high', 'xhigh', 'max'],
    })
  })

  it('Probed=true 且 SupportedEfforts 为空表示拒绝所有思考强度参数', () => {
    expect(effortCapabilityFromResponse(resp({ Probed: true, SupportedEfforts: [] }))).toEqual({
      status: 'probed',
      supportedEfforts: [],
    })
  })

  it('Probed=false 区分缓存未命中与瞬时失败错误', () => {
    expect(effortCapabilityFromResponse(resp({ Probed: false, SupportedEfforts: [] }))).toEqual({
      status: 'failed',
      errorMessage: undefined,
    })
    expect(
      effortCapabilityFromResponse(resp({ Probed: false, SupportedEfforts: [], ErrorMessage: '429 rate limited' })),
    ).toEqual({ status: 'failed', errorMessage: '429 rate limited' })
  })

  it('Probed 缺失时走旧引擎兼容解析', () => {
    expect(effortCapabilityFromResponse(resp({ XhighSupported: true, MaxSupported: false }))).toMatchObject({
      status: 'legacy',
      conclusive: true,
      extendedEfforts: ['xhigh'],
    })
  })

  it('新响应提取 xhigh/max 子集用于旧字段兼容同步', () => {
    expect(
      effortProbeResultFromResponse(
        resp({ Probed: true, SupportedEfforts: ['none', 'low', 'medium', 'xhigh', 'max'] }),
      ),
    ).toEqual({ conclusive: true, efforts: ['xhigh', 'max'] })
    expect(effortProbeResultFromResponse(resp({ Probed: true, SupportedEfforts: [] }))).toEqual({
      conclusive: true,
      efforts: [],
    })
    expect(effortProbeResultFromResponse(resp({ Probed: false, ErrorMessage: 'timeout' }))).toEqual({
      conclusive: false,
      efforts: [],
    })
  })

  it('normalizeSupportedEfforts 过滤未知值并规范化', () => {
    expect(normalizeSupportedEfforts(['none', 'middle', 'unknown', 'max', 'low'])).toEqual([
      'off',
      'low',
      'medium',
      'max',
    ])
  })
})

describe('能力合并与错误保留', () => {
  it('瞬时失败保留之前已知能力并附加错误信息', () => {
    const previous = { status: 'probed' as const, supportedEfforts: ['low', 'medium', 'high'] }
    expect(mergeEffortCapability(previous, { status: 'failed', errorMessage: 'upstream 502' })).toEqual({
      status: 'probed',
      supportedEfforts: ['low', 'medium', 'high'],
      errorMessage: 'upstream 502',
    })
  })

  it('CacheOnly 未命中且无错误时不覆盖已有能力', () => {
    const previous = { status: 'probed' as const, supportedEfforts: ['low', 'medium'] }
    expect(mergeEffortCapability(previous, { status: 'failed' })).toBe(previous)
  })

  it('新探测成功覆盖旧能力与错误', () => {
    const previous = {
      status: 'probed' as const,
      supportedEfforts: ['low'],
      errorMessage: 'old error',
    }
    expect(mergeEffortCapability(previous, { status: 'probed', supportedEfforts: ['low', 'high'] })).toEqual({
      status: 'probed',
      supportedEfforts: ['low', 'high'],
    })
  })

  it('统一提取旧引擎按档位错误与新引擎诊断错误', () => {
    const capability = {
      status: 'legacy' as const,
      conclusive: false,
      extendedEfforts: ['xhigh'],
      errors: [{ value: 'max' as const, message: 'max timeout' }],
      errorMessage: 'upstream 429',
    }
    expect(effortProbeErrorsFromCapability(capability)).toEqual([
      { value: 'max', message: 'max timeout' },
      { message: 'upstream 429' },
    ])
  })
})

describe('新能力选项构建与裁剪', () => {
  it('探测成功只返回默认与已支持档位，不生成禁用占位项', () => {
    const view = resolveReasoningEffortView(t, { status: 'probed', supportedEfforts: ['low', 'medium', 'high'] }, 'off')
    expect(view.options.map(({ value, disabled }) => ({ value, disabled: !!disabled }))).toEqual([
      { value: 'no-set', disabled: false },
      { value: 'low', disabled: false },
      { value: 'medium', disabled: false },
      { value: 'high', disabled: false },
    ])
    expect(view.value).toBe('low')
    expect(view.adjusted).toBe(true)
    expect(view.disabled).toBe(false)
    expect(view.allUnsupported).toBe(false)
  })

  it('支持 low..max 时只展示默认加 5 个受支持档位，不出现 off', () => {
    const view = resolveReasoningEffortView(
      t,
      { status: 'probed', supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
      'high',
    )
    expect(view.options.map((option) => option.value)).toEqual(['no-set', 'low', 'medium', 'high', 'xhigh', 'max'])
    expect(view.options.every((option) => !option.disabled)).toBe(true)
  })

  it('后端 none 映射 off，xhigh/max 支持时追加并保持规范顺序', () => {
    const view = resolveReasoningEffortView(
      t,
      { status: 'probed', supportedEfforts: ['none', 'low', 'xhigh', 'max'] },
      'no-set',
    )
    expect(view.options.map(({ value, disabled }) => ({ value, disabled: !!disabled }))).toEqual([
      { value: 'no-set', disabled: false },
      { value: 'off', disabled: false },
      { value: 'low', disabled: false },
      { value: 'xhigh', disabled: false },
      { value: 'max', disabled: false },
    ])
    expect(view.value).toBe('no-set')
    expect(view.adjusted).toBe(false)
  })

  it('已选档位不在支持列表时按最近合法档位对齐', () => {
    expect(alignReasoningEffortToSupported('off', ['low', 'medium', 'high'])).toBe('low')
    expect(alignReasoningEffortToSupported('max', ['low', 'medium', 'high'])).toBe('high')
    expect(alignReasoningEffortToSupported('medium', ['off', 'low', 'xhigh', 'max'])).toBe('low')
    expect(alignReasoningEffortToSupported('no-set', ['low', 'high'])).toBe('no-set')
    const view = resolveReasoningEffortView(t, { status: 'probed', supportedEfforts: ['low', 'medium', 'high'] }, 'max')
    expect(view.value).toBe('high')
    expect(view.adjusted).toBe(true)
  })

  it('期望开启思考时对齐候选排除 off，只能提升到其他思考档位', () => {
    expect(alignReasoningEffortToSupported('low', ['off', 'medium'])).toBe('medium')
  })

  it('期望开启思考但模型仅支持 off 时返回 no-set，不反向降级为 off', () => {
    expect(alignReasoningEffortToSupported('high', ['off'])).toBe('no-set')
  })

  it('Probed=true 且支持列表为空时返回空选项并标记 allUnsupported', () => {
    const view = resolveReasoningEffortView(t, { status: 'probed', supportedEfforts: [] }, 'high')
    expect(view).toEqual({
      options: [],
      value: 'no-set',
      adjusted: false,
      disabled: true,
      allUnsupported: true,
    })
  })

  it('未探测与瞬时失败均返回空选项，不生成假占位档位', () => {
    const failed = resolveReasoningEffortView(t, { status: 'failed', errorMessage: 'rate limited' }, 'high')
    expect(failed).toEqual({
      options: [],
      value: 'high',
      adjusted: false,
      disabled: false,
      allUnsupported: false,
    })
    const unknown = resolveReasoningEffortView(t, { status: 'unknown' }, 'off')
    expect(unknown).toEqual({
      options: [],
      value: 'off',
      adjusted: false,
      disabled: false,
      allUnsupported: false,
    })
  })

  it('旧引擎扩展档位按确认结果追加，明确报错的扩展档位不展示并对齐', () => {
    const legacy = {
      status: 'legacy' as const,
      conclusive: false,
      extendedEfforts: ['xhigh'],
      errors: [{ value: 'max' as const, message: '' }],
    }
    const view = resolveReasoningEffortView(t, legacy, 'max')
    expect(view.options.map((o) => o.value)).toEqual(['no-set', 'off', 'low', 'medium', 'high', 'xhigh'])
    expect(view.value).toBe('xhigh')
    expect(view.adjusted).toBe(true)
  })

  it('旧持久化字段可作为兼容回退能力', () => {
    expect(capabilityFromPersistedEfforts(undefined, undefined)).toBeUndefined()
    expect(capabilityFromPersistedEfforts(true, ['max'])).toMatchObject({
      status: 'legacy',
      extendedEfforts: ['max'],
    })
  })
})

describe('applyEffortCapabilityToModel', () => {
  const model = (): AIModelConfig => ({
    ProviderId: 'provider',
    ModelName: 'model',
    Provider: { Type: 'custom', APIKey: 'key', ReasoningEffort: 'off' },
    ExtraParams: [],
  })

  it('同步兼容字段并对齐不受支持的已选档位，保留其他字段', () => {
    const source = model()
    const next = applyEffortCapabilityToModel(source, {
      status: 'probed',
      supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
    })
    expect(next).toEqual({
      ...source,
      EffortProbed: true,
      ProbedExtendedEfforts: ['xhigh'],
      Provider: { ...source.Provider, ReasoningEffort: 'low' },
    })
    expect(source.Provider.ReasoningEffort).toBe('off')
  })

  it('能力无变化时返回原对象避免产生草稿修改', () => {
    const source = {
      ...model(),
      EffortProbed: true,
      ProbedExtendedEfforts: ['xhigh'],
      Provider: { Type: 'custom', APIKey: 'key', ReasoningEffort: 'low' },
    }
    expect(
      applyEffortCapabilityToModel(source, {
        status: 'probed',
        supportedEfforts: ['low', 'medium', 'xhigh'],
      }),
    ).toBe(source)
  })

  it('瞬时失败不修改模型', () => {
    const source = model()
    expect(applyEffortCapabilityToModel(source, { status: 'failed', errorMessage: 'timeout' })).toBe(source)
  })
})
