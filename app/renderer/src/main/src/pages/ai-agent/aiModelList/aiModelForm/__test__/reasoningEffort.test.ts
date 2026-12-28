import { describe, expect, it } from 'vitest'
import type { TFunction } from '@/i18n/useI18nNamespaces'
import type { ProbeReasoningEffortResponse } from '../../utils'
import {
  alignReasoningEffort,
  applyEffortProbe,
  buildReasoningEffortOptions,
  effortProbeResultFromResponse,
  effortStatus,
  normalizeReasoningEffort,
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

describe('buildReasoningEffortOptions', () => {
  it('未探测、无缓存或首次失败时不提供固定档位', () => {
    expect(buildReasoningEffortOptions(t)).toEqual([])
    expect(buildReasoningEffortOptions(t, undefined, { ErrorMessage: 'timeout' })).toEqual([])
    expect(effortStatus(undefined)).toBe('unknown')
    expect(effortStatus({ Probed: false }, true)).toBe('unknown')
    expect(effortStatus({ XhighSupported: false, MaxSupported: false }, true)).toBe('unknown')
    expect(effortStatus({ XhighSupported: true }, true)).toBe('legacy')
    expect(effortStatus({ Probed: true, SupportedEfforts: [] }, true)).toBe('probed')
    expect(effortStatus({ ErrorMessage: 'timeout' }, true)).toBe('failed')
  })

  it('探测通过后追加对应扩展档位', () => {
    const options = buildReasoningEffortOptions(t, ['xhigh'])
    expect(options.map((o) => o.value)).toEqual(['no-set', 'off', 'low', 'medium', 'high', 'xhigh'])
  })

  it('已有扩展档时不重复', () => {
    const options = buildReasoningEffortOptions(t, ['max', 'max'])
    expect(options.map((o) => o.value)).toEqual(['no-set', 'off', 'low', 'medium', 'high', 'max'])
  })

  it('旧引擎确认无扩展时保留基础档位', () => {
    const options = buildReasoningEffortOptions(t, undefined, { XhighSupported: false, MaxSupported: false })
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

describe('完整思考强度档位', () => {
  it.each([
    ['medium', ['none', 'low', 'high'], 'low'],
    ['max', ['none', 'medium'], 'medium'],
    ['low', ['none', 'high'], 'high'],
    ['low', ['none'], 'no-set'],
    ['off', ['none', 'medium'], 'off'],
    ['high', [], 'no-set'],
    ['no-set', ['high'], 'no-set'],
  ] as const)('将 %s 对齐到模型支持的档位 %j', (current, supported, expected) => {
    expect(alignReasoningEffort(current, { Probed: true, SupportedEfforts: [...supported] })).toBe(expected)
  })

  it('proto 默认的 false 和空数组不应使查看模型产生配置变更', () => {
    const model = {
      ProviderId: 'test',
      ModelName: 'cached',
      Provider: { Type: 'custom', ReasoningEffort: 'low' },
      ExtraParams: [],
      EffortProbed: false,
      ProbedExtendedEfforts: [],
    }
    expect(applyEffortProbe(model, { Probed: true, SupportedEfforts: ['low', 'max'] })).toBe(model)
  })

  it('新协议只同步已确认的扩展档，失败不覆盖已选值', () => {
    expect(effortProbeResultFromResponse({ Probed: true, SupportedEfforts: ['max', 'low', 'xhigh'] })).toEqual({
      conclusive: true,
      efforts: ['xhigh', 'max'],
    })
    expect(effortProbeResultFromResponse({ ErrorMessage: 'timeout' }).conclusive).toBe(false)
    expect(alignReasoningEffort('high', { Probed: false, ErrorMessage: 'timeout' })).toBe('high')
  })
})
