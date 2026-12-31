import { describe, expect, it } from 'vitest'
import type { MITMContentReplacerRule } from '../MITMRuleType'
import { planRuleSync } from '../mitmRuleSync'
import { exportCloudRules, importCloudRules } from '../MITMRuleConfigure/cloudRuleConfig'
import defaultConfig from '../MITMRuleConfigure/yakitMitmReplacerRulesConfig.json'
import {
  canDragMitmRules,
  canMoveMitmRuleToTop,
  filterMitmRuleRows,
  moveMitmRuleToTop,
  resetMitmRulesIndex,
  sortMitmRules,
} from '../mitmRuleUtils'

const makeRule = (overrides: Partial<MITMContentReplacerRule> = {}): MITMContentReplacerRule => ({
  Id: 1,
  Index: 1,
  Rule: '',
  ExactMatch: false,
  RegexpGroups: [],
  NoReplace: false,
  Result: '',
  EffectiveURL: '',
  Color: '',
  EnableForRequest: false,
  EnableForResponse: false,
  EnableForBody: false,
  EnableForHeader: false,
  EnableForURI: false,
  ExtraRepeat: false,
  Drop: false,
  ExtraTag: [],
  Disabled: false,
  VerboseName: '',
  ExtraHeaders: [],
  ExtraCookies: [],
  ...overrides,
})

describe('MITM 规则同步', () => {
  it('与后端一致，按规则、结果和名称匹配，位置不参与判重', () => {
    const rule = makeRule({ Rule: 'a', VerboseName: 'A' })
    const preview = (changes: Partial<MITMContentReplacerRule>) =>
      planRuleSync([{ ...rule, ...changes }], [rule]).rows[0].action
    expect(preview({ Id: 5, Index: 4, RegexpResultTemplate: '' })).toBe('duplicate')
    expect(preview({ Color: 'red' })).toBe('update')
    expect(preview({ ExcludeSuffix: [] })).toBe('duplicate')
    expect(preview({ ExcludeSuffix: ['.jpg'] })).toBe('update')
    expect(preview({ Rule: 'b' })).toBe('add')
    expect(preview({ Result: 'b' })).toBe('add')
    expect(preview({ VerboseName: 'B' })).toBe('add')
    expect(planRuleSync([rule], [rule], true).counts.add).toBe(1)
    expect(planRuleSync([rule, rule], []).counts.conflict).toBe(1)
  })

  it('只阻止命中目标重名同键的合并，结果不依赖目标顺序，覆盖忽略目标', () => {
    const first = makeRule({ Rule: 'a' })
    const second = makeRule({ Id: 2, Rule: 'a', Color: 'red' })
    const other = makeRule({ Id: 3, Rule: 'b' })
    for (const target of [
      [first, second],
      [second, first],
    ]) {
      expect(planRuleSync([first, other], target).counts).toEqual({ add: 1, update: 0, duplicate: 0, conflict: 1 })
      expect(planRuleSync([first], target, true).rows[0].action).toBe('add')
    }
  })
})

describe('云端配置 JSON', () => {
  it('兼容内置精简配置，导出后再次导入保持内容和顺序', () => {
    const rules = importCloudRules(defaultConfig, [])!
    expect(rules).toHaveLength(defaultConfig.length)
    expect(importCloudRules(JSON.parse(exportCloudRules(rules)), [])).toEqual(rules)
  })

  it('追加不复用外部 ID，保留标签、请求头、正则分组和多阶段配置', () => {
    const rule = makeRule({
      Id: 7,
      Rule: 'first',
      ExtraTag: ['测试'],
      ExtraHeaders: [{ Header: 'X-Example', Value: 'value' }],
      SecondaryStages: [{ Regexp: 'second', Joiner: '-', ResultTemplate: 'text' }],
    })
    const rules = importCloudRules([{ ...rule, RegexpGroups: ['1'] }], [rule])!
    expect(rules[1]).toEqual({ ...rule, Id: 8, Index: 2, RegexpGroups: [1], RegexpResultTemplate: '' })
    expect(rule.RegexpGroups).toEqual([])
  })

  it('空配置和非法字段不能部分覆盖', () => {
    const valid = { Rule: 'ok' }
    expect(importCloudRules([], [])).toBeUndefined()
    expect(importCloudRules(valid, [])).toBeUndefined()
    for (const invalid of [
      { ExtraTag: {} },
      { ExtraHeaders: [null] },
      { SecondaryStages: [{}] },
      { Drop: 'false' },
      { Color: 'invalid' },
      { ExtraCookies: [{ Key: 'test', SameSiteMode: 'invalid' }] },
    ]) {
      expect(importCloudRules([valid, { ...valid, ...invalid }], [])).toBeUndefined()
    }
  })
})

describe('sortMitmRules', () => {
  it('启用项排在前、禁用项排在后，且 Index 按位置重编为 1..N', () => {
    const rules = [
      makeRule({ Id: 1, Disabled: true }),
      makeRule({ Id: 2, Disabled: false }),
      makeRule({ Id: 3, Disabled: true }),
      makeRule({ Id: 4, Disabled: false }),
    ]
    const sorted = sortMitmRules(rules)
    expect(sorted.map((r) => r.Id)).toEqual([2, 4, 1, 3])
    expect(sorted.map((r) => r.Index)).toEqual([1, 2, 3, 4])
  })

  it('禁用某条后该条 Index 不再停留在旧值（本次 bug 的回归用例）', () => {
    // 模拟 onBan：原本 [启用1, 启用2, 启用3]，禁用第 2 条后应沉底且 Index 重算
    const rules = [
      makeRule({ Id: 1, Disabled: false }),
      makeRule({ Id: 2, Disabled: false }),
      makeRule({ Id: 3, Disabled: false }),
    ]
    const toggled = rules.map((r) => (r.Id === 2 ? { ...r, Disabled: true } : r))
    const sorted = sortMitmRules(toggled)
    expect(sorted.map((r) => r.Id)).toEqual([1, 3, 2])
    expect(sorted.map((r) => r.Index)).toEqual([1, 2, 3])
  })

  it('全部禁用时仍重编为 1..N', () => {
    const rules = [makeRule({ Id: 5, Disabled: true, Index: 9 }), makeRule({ Id: 6, Disabled: true, Index: 3 })]
    const sorted = sortMitmRules(rules)
    expect(sorted.map((r) => r.Index)).toEqual([1, 2])
  })

  it('不修改原数组', () => {
    const rules = [makeRule({ Id: 1, Disabled: false, Index: 5 })]
    sortMitmRules(rules)
    expect(rules[0].Index).toBe(5)
  })
})

describe('resetMitmRulesIndex', () => {
  it('按位置重编 Index，不改变顺序', () => {
    const rules = [makeRule({ Id: 1, Index: 3 }), makeRule({ Id: 2, Index: 7 }), makeRule({ Id: 3, Index: 1 })]
    const result = resetMitmRulesIndex(rules)
    expect(result.map((r) => r.Id)).toEqual([1, 2, 3])
    expect(result.map((r) => r.Index)).toEqual([1, 2, 3])
  })

  it('删除一条后 Index 无空洞（onRemove 的回归用例）', () => {
    const rules = [makeRule({ Id: 1, Index: 1 }), makeRule({ Id: 2, Index: 2 }), makeRule({ Id: 3, Index: 3 })]
    const afterRemove = rules.filter((r) => r.Id !== 2)
    const result = resetMitmRulesIndex(afterRemove)
    expect(result.map((r) => r.Id)).toEqual([1, 3])
    expect(result.map((r) => r.Index)).toEqual([1, 2])
  })
})

describe('filterMitmRuleRows', () => {
  const rules = [
    makeRule({ Id: 1, Color: 'red', NoReplace: false }),
    makeRule({ Id: 2, Color: 'red', NoReplace: true }),
    makeRule({ Id: 3, Color: 'blue', NoReplace: true }),
    makeRule({ Id: 4, Color: '', NoReplace: false }),
  ]

  it('未搜索且无列筛选时返回原列表', () => {
    expect(filterMitmRuleRows(rules, false, [], [], []).map((r) => r.Id)).toEqual([1, 2, 3, 4])
  })

  it('搜索态以 searchRules 为底，再叠加颜色和替换筛选', () => {
    const searchRules = [rules[1], rules[2], rules[0]]
    const result = filterMitmRuleRows(rules, true, searchRules, ['red'], ['true'])
    expect(result.map((r) => r.Id)).toEqual([2])
  })

  it('空颜色匹配无颜色规则', () => {
    const result = filterMitmRuleRows(rules, false, [], [''], [])
    expect(result.map((r) => r.Id)).toEqual([4])
  })

  it('只选替换结果时不按颜色过滤', () => {
    const result = filterMitmRuleRows(rules, false, [], [], ['false'])
    expect(result.map((r) => r.Id)).toEqual([1, 4])
  })
})

describe('moveMitmRuleToTop', () => {
  it('把目标规则放到首位并重算 Index', () => {
    const rules = [makeRule({ Id: 1, Index: 1 }), makeRule({ Id: 2, Index: 2 }), makeRule({ Id: 3, Index: 3 })]
    const result = moveMitmRuleToTop(rules, rules[2])
    expect(result.map((r) => r.Id)).toEqual([3, 1, 2])
    expect(result.map((r) => r.Index)).toEqual([1, 2, 3])
  })

  it('不修改原数组', () => {
    const rules = [makeRule({ Id: 1, Index: 1 }), makeRule({ Id: 2, Index: 2 })]
    moveMitmRuleToTop(rules, rules[1])
    expect(rules.map((r) => r.Id)).toEqual([1, 2])
    expect(rules.map((r) => r.Index)).toEqual([1, 2])
  })
})

describe('置顶是否可执行', () => {
  it('搜索或列筛选时禁止拖拽，置顶也不执行', () => {
    expect(canDragMitmRules(true, [], [])).toBe(false)
    expect(canDragMitmRules(false, ['red'], [])).toBe(false)
    expect(canDragMitmRules(false, [], ['true'])).toBe(false)
    expect(canMoveMitmRuleToTop(false, canDragMitmRules(true, [], []))).toBe(false)
  })

  it('普通列表中未禁用的规则可以置顶', () => {
    expect(canDragMitmRules(false, [], [])).toBe(true)
    expect(canMoveMitmRuleToTop(false, true)).toBe(true)
  })

  it('禁用规则不能置顶', () => {
    expect(canMoveMitmRuleToTop(true, true)).toBe(false)
  })
})
