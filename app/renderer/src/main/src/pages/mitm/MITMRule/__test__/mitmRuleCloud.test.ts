import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NetWorkApi } from '@/services/fetch'
import { getCloudRules, saveCloudRules } from '../mitmRuleCloud'
import { planRuleSync } from '../mitmRuleSync'
import { resetMitmRulesIndex } from '../mitmRuleUtils'

vi.mock('@/services/fetch', () => ({ NetWorkApi: vi.fn() }))

const request = vi.mocked(NetWorkApi)
const first = { id: 1, rule: { Rule: 'first', Index: 9 } }
const second = { id: 2, rule: { Rule: 'second', Index: 1 } }

describe('个人云端规则接口', () => {
  beforeEach(() => {
    request.mockReset()
  })

  it('取全分页并使用服务端位置，删除时提交原位置', async () => {
    request.mockResolvedValueOnce({ data: [first], pagemeta: { total: 2 } })
    request.mockResolvedValueOnce({ data: [second], pagemeta: { total: 2 } })
    const list = await getCloudRules()
    expect(request).toHaveBeenNthCalledWith(2, {
      method: 'post',
      url: 'mitm/replacer/rules/list',
      data: { page: 2, limit: 200, order_by: 'id', order: 'asc' },
    })
    expect(list.map(({ Id, Index }) => [Id, Index])).toEqual([
      [1, 1],
      [2, 2],
    ])
    await saveCloudRules([{ ...list[1], Index: 1 }], list)
    expect(request).toHaveBeenLastCalledWith({
      method: 'post',
      url: 'mitm/replacer/rules/delete',
      data: { ids: [1] },
    })
  })

  it('混合编辑和删除只提交一次整组，去除界面行 ID', async () => {
    request.mockResolvedValueOnce({ data: [first, second], pagemeta: { total: 2 } })
    const list = await getCloudRules()
    await saveCloudRules([{ ...list[1], Rule: 'edited' }], list)
    expect(request).toHaveBeenCalledTimes(2)
    expect(request).toHaveBeenLastCalledWith({
      method: 'post',
      url: 'mitm/replacer/rules/edit',
      data: { rules: [expect.objectContaining({ Rule: 'edited', Index: 1 })] },
    })
    expect(request.mock.calls[1][0].data).not.toHaveProperty('rules.0.Id')
  })

  it('450 条规则跨三页读取，批量预览准确且删除使用原位置', async () => {
    const source = Array.from({ length: 450 }, (_, i) => ({
      id: i + 1,
      rule: { Rule: 'qa-rule-' + (i + 1), VerboseName: 'QA-' + (i + 1) },
    }))
    for (const page of [source.slice(0, 200), source.slice(200, 400), source.slice(400)]) {
      request.mockResolvedValueOnce({ data: page, pagemeta: { total: 450 } })
    }
    const list = await getCloudRules()
    expect(list.map((rule) => rule.Id)).toEqual(Array.from({ length: 450 }, (_, i) => i + 1))
    expect(request).toHaveBeenCalledTimes(3)
    const target = list.slice(0, 400).map((rule) => (rule.Id === 201 ? { ...rule, EnableForHeader: true } : rule))
    expect(planRuleSync(list, target).counts).toEqual({ add: 50, update: 1, duplicate: 399, conflict: 0 })
    const removed = [1, 200, 201, 400, 450]
    await saveCloudRules(resetMitmRulesIndex(list.filter((rule) => !removed.includes(rule.Id))), list)
    expect(request).toHaveBeenLastCalledWith({
      method: 'post',
      url: 'mitm/replacer/rules/delete',
      data: { ids: removed },
    })
  })

  it('空列表可用，分页缺失或重复时不接受残缺列表', async () => {
    request.mockResolvedValueOnce({ data: [], pagemeta: { total: 0 } })
    expect(await getCloudRules()).toEqual([])
    request.mockResolvedValueOnce({ data: [], pagemeta: { total: 2 } })
    await expect(getCloudRules()).rejects.toThrow()
    request.mockResolvedValueOnce({ data: [first, first], pagemeta: { total: 2 } })
    await expect(getCloudRules()).rejects.toThrow()
  })
})
