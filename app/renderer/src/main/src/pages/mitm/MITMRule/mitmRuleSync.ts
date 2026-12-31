import { isEqual, omit } from 'lodash'
import type { MITMContentReplacerRule as Rule } from './MITMRuleType'

// 与引擎和线上接口一致，三个字段共同标识一条规则。
const keyOf = ({ Rule, Result, VerboseName }: Rule) => JSON.stringify([Rule, Result || '', VerboseName || ''])
const content = (rule: Rule) => ({
  ...omit(rule, ['Id', 'Index', 'Disabled', 'ResultType']),
  ExcludeSuffix: rule.ExcludeSuffix ?? [],
  SecondaryStages: rule.SecondaryStages ?? [],
  RegexpResultTemplate: rule.RegexpResultTemplate ?? '',
  RegexpGroups: (rule.RegexpGroups ?? []).map(Number),
})

export const planRuleSync = (source: Rule[], target: Rule[], overwrite = false) => {
  // 同键的多个目标无法唯一匹配。覆盖不依赖目标列表。
  const existing = new Map<string, Rule | null>()
  if (!overwrite) {
    for (const rule of target) {
      const key = keyOf(rule)
      existing.set(key, existing.has(key) ? null : rule)
    }
  }
  const counts = { add: 0, update: 0, duplicate: 0, conflict: 0 }
  const selected = new Set<string>()
  const rows = source.map((rule) => {
    const key = keyOf(rule)
    const match = existing.get(key)
    const action =
      selected.has(key) || match === null
        ? 'conflict'
        : !match
          ? 'add'
          : isEqual(content(rule), content(match))
            ? 'duplicate'
            : 'update'
    selected.add(key)
    counts[action]++
    return { rule, action }
  })
  return { rows, counts }
}
