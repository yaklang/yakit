import { pick } from 'lodash'
import type { MITMContentReplacerRule as Rule } from '../MITMRuleType'

// 兼容引擎导出时省略零值的 JSON。只接收规则字段，不继承文件中的行 ID、禁用状态和白名单。
export const emptyConfig = (): Omit<Rule, 'Id' | 'Index' | 'Disabled' | 'ExcludeSuffix'> => ({
  Rule: '',
  VerboseName: '',
  ExactMatch: false,
  Result: '',
  EffectiveURL: '',
  Color: '',
  NoReplace: false,
  EnableForRequest: false,
  EnableForResponse: false,
  EnableForHeader: false,
  EnableForBody: false,
  EnableForURI: false,
  ExtraRepeat: false,
  Drop: false,
  RegexpResultTemplate: '',
  RegexpGroups: [],
  SecondaryStages: [],
  ExtraTag: [],
  ExtraHeaders: [],
  ExtraCookies: [],
})

const fields = Object.keys(emptyConfig())
const colors: Rule['Color'][] = ['', 'red', 'blue', 'green', 'grey', 'purple', 'yellow', 'orange', 'cyan']
const optionalText = (value: unknown) => value == null || typeof value === 'string'
const integer = (value: unknown) =>
  (typeof value === 'number' || (typeof value === 'string' && /^-?\d+$/.test(value))) &&
  Number.isSafeInteger(Number(value))

export const exportCloudRules = (rules: Rule[]) =>
  JSON.stringify(
    rules.map((rule, index) => ({ ...pick(rule, fields), Index: index + 1 })),
    null,
    2,
  )

export const importCloudRules = (data: unknown, existing: Rule[]): Rule[] | undefined => {
  if (!Array.isArray(data) || !data.length) return
  const rules = [...existing]
  let nextId = existing.reduce((max, rule) => Math.max(max, Number(rule.Id) || 0), 0)
  for (const item of data) {
    if (typeof item?.Rule !== 'string' || !item.Rule.trim()) return
    const rule = emptyConfig()
    for (const [key, fallback] of Object.entries(rule)) {
      const value = item[key]
      if (value == null) continue
      if (Array.isArray(fallback) ? !Array.isArray(value) : typeof value !== typeof fallback) return
      rule[key] = value
    }
    if (
      !colors.includes(rule.Color) ||
      !rule.ExtraTag.every((tag) => typeof tag === 'string') ||
      !rule.RegexpGroups.every((group) => integer(group) && Number(group) >= 0) ||
      !rule.SecondaryStages?.every(
        (stage) =>
          typeof stage?.Regexp === 'string' &&
          stage.Regexp.trim() &&
          optionalText(stage.Joiner) &&
          optionalText(stage.ResultTemplate),
      ) ||
      !rule.ExtraHeaders.every((header) => typeof header?.Header === 'string' && optionalText(header.Value)) ||
      !rule.ExtraCookies.every(
        (cookie) =>
          typeof cookie?.Key === 'string' &&
          [cookie.Value, cookie.Domain, cookie.Path].every(optionalText) &&
          ['', 'default', 'lax', 'strict', 'none'].includes(cookie.SameSiteMode ?? '') &&
          [cookie.Expires, cookie.MaxAge].every((value) => value == null || integer(value)) &&
          [cookie.Secure, cookie.HttpOnly].every((value) => value == null || typeof value === 'boolean'),
      )
    )
      return
    rule.RegexpGroups = rule.RegexpGroups.map(Number)
    rules.push({ ...rule, Id: ++nextId, Index: rules.length + 1, Disabled: false })
  }
  return rules
}
