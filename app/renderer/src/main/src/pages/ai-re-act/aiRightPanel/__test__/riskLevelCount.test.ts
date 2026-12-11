import { describe, expect, it } from 'vitest'
import {
  countSessionRiskTotal,
  getRiskTagEntries,
  getSessionRiskTagEntries,
  mapRiskSeverityToLevel,
  mapSessionRiskLevelCount,
  RISK_TAG_ORDER,
} from '../riskLevelCount'

describe('riskLevelCount', () => {
  it('mapSessionRiskLevelCount：critical→serious，warning→medium，info+other→info', () => {
    expect(
      mapSessionRiskLevelCount({
        critical: 4,
        high: 6,
        warning: 1,
        low: 3,
        info: 5,
        other: 3,
        total: 22,
      }),
    ).toEqual({
      serious: 4,
      high: 6,
      medium: 1,
      low: 3,
      info: 8,
    })
  })

  it('缺 total 且部分等级缺失时缺失档按 0，避免求和得到 NaN', () => {
    expect(mapSessionRiskLevelCount({ critical: 2, warning: 1 })).toEqual({
      serious: 2,
      high: 0,
      medium: 1,
      low: 0,
      info: 0,
    })
    expect(countSessionRiskTotal({ critical: 2, warning: 1 })).toBe(3)
    expect(countSessionRiskTotal({ critical: 1, total: 0 })).toBe(0)
    expect(countSessionRiskTotal({ critical: 1, total: 9 })).toBe(9)
    expect(getSessionRiskTagEntries({ critical: 2, warning: 1 })).toEqual([
      { field: 'serious', value: 2 },
      { field: 'medium', value: 1 },
    ])
  })

  it('getRiskTagEntries：按 RISK_TAG_ORDER 过滤 0 值', () => {
    expect(RISK_TAG_ORDER).toEqual(['serious', 'high', 'medium', 'low', 'info'])
    expect(
      getRiskTagEntries({
        serious: 2,
        high: 0,
        medium: undefined,
        low: 1,
        info: 0,
      }),
    ).toEqual([
      { field: 'serious', value: 2 },
      { field: 'low', value: 1 },
    ])
  })

  it('getSessionRiskTagEntries：缺 levelCount 返回空，有数据时完成映射与过滤', () => {
    expect(getSessionRiskTagEntries(undefined)).toEqual([])
    expect(getSessionRiskTagEntries(null)).toEqual([])
    expect(
      getSessionRiskTagEntries({
        critical: 2,
        high: 0,
        warning: 0,
        low: 1,
        info: 0,
        other: 0,
        total: 3,
      }),
    ).toEqual([
      { field: 'serious', value: 2 },
      { field: 'low', value: 1 },
    ])
  })

  it('mapRiskSeverityToLevel：与漏洞表等级别名一致', () => {
    expect(mapRiskSeverityToLevel('critical')).toBe('serious')
    expect(mapRiskSeverityToLevel('HIGH')).toBe('high')
    expect(mapRiskSeverityToLevel('middle')).toBe('medium')
    expect(mapRiskSeverityToLevel('low')).toBe('low')
    expect(mapRiskSeverityToLevel('info')).toBe('info')
    expect(mapRiskSeverityToLevel('unknown')).toBe('info')
  })
})
