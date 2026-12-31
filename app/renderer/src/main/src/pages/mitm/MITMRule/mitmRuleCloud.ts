import { isEqual, omit, partition } from 'lodash'
import { resetMitmRulesIndex } from './mitmRuleUtils'
import { NetWorkApi } from '@/services/fetch'
import type { API } from '@/services/swagger/resposeType'
import type { MITMContentReplacerRule as Rule } from './MITMRuleType'
import { emptyConfig } from './MITMRuleConfigure/cloudRuleConfig'

type RulePage = {
  data: { id: number; rule: Rule }[]
  pagemeta: { total: number }
}

const url = 'mitm/replacer/rules/'

// 编辑接口整组替换，必须取全列表后才能提交。id 是云端位置，与规则内的 Index 无关。
export const getCloudRules = async (): Promise<Rule[]> => {
  const rules: Rule[] = []
  for (let page = 1; ; page++) {
    const { data, pagemeta } = await NetWorkApi<API.Pagination, RulePage>({
      method: 'post',
      url: url + 'list',
      data: { page, limit: 200, order_by: 'id', order: 'asc' },
    })
    for (const { id, rule } of data ?? []) {
      if (id !== rules.length + 1 || !rule) throw new Error('Invalid MITM rule position')
      rules.push({ ...emptyConfig(), ...rule, Id: id, Index: id, Disabled: false })
    }
    if (rules.length === pagemeta.total) return rules
    if (!data?.length || rules.length > pagemeta.total) throw new Error('Incomplete MITM rule list')
  }
}

export const saveCloudRules = async (list: Rule[], previous: Rule[]) => {
  const ids = new Set(list.map((rule) => rule.Id))
  const [kept, removed] = partition(previous, (rule) => ids.has(rule.Id))
  if (removed.length && isEqual(resetMitmRulesIndex(kept), list)) {
    await NetWorkApi({ method: 'post', url: url + 'delete', data: { ids: removed.map((rule) => rule.Id) } })
  } else {
    const rules = list.map((rule, index) => ({ ...omit(rule, ['Id', 'ResultType']), Index: index + 1 }))
    await NetWorkApi({ method: 'post', url: url + 'edit', data: { rules } })
  }
}
