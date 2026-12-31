import { beforeEach, expect, it, vi } from 'vitest'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { yakitNotify } from '@/utils/notification'
import { onSetRemoteValuesBase } from '../utils'

vi.mock('@/utils/kv', () => ({ getRemoteValue: vi.fn(), setRemoteValue: vi.fn(async () => undefined) }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/utils/tool', () => ({ JSONParseLog: JSON.parse }))

const params = { cacheHistoryDataKey: 'history', newValue: 'new' }
const item = { value: 'new', label: 'new' }

beforeEach(() => vi.resetAllMocks())

it('读取失败时结束保存并返回原错误，不覆盖历史，恢复后可重试', async () => {
  const error = new Error('offline')
  vi.mocked(getRemoteValue).mockRejectedValueOnce(error).mockResolvedValueOnce('')
  await expect(onSetRemoteValuesBase(params)).rejects.toBe(error)
  expect(setRemoteValue).not.toHaveBeenCalled()
  expect(yakitNotify).toHaveBeenCalledOnce()
  await expect(onSetRemoteValuesBase(params)).resolves.toEqual({ options: [item], defaultValue: 'new' })
  expect(setRemoteValue).toHaveBeenCalledOnce()
})

it('历史格式损坏时不写入空数据', async () => {
  vi.mocked(getRemoteValue).mockResolvedValueOnce('{')
  await expect(onSetRemoteValuesBase(params)).rejects.toThrow(SyntaxError)
  expect(setRemoteValue).not.toHaveBeenCalled()
  expect(yakitNotify).toHaveBeenCalledOnce()
})

it('写入失败时返回原错误，只提示一次', async () => {
  const error = new Error('write failed')
  vi.mocked(getRemoteValue).mockResolvedValueOnce('')
  vi.mocked(setRemoteValue).mockRejectedValueOnce(error)
  await expect(onSetRemoteValuesBase(params)).rejects.toBe(error)
  expect(yakitNotify).toHaveBeenCalledOnce()
})

it('兼容旧选项，限制历史长度，不缓存默认值时仍返回当前值', async () => {
  vi.mocked(getRemoteValue).mockResolvedValueOnce(JSON.stringify({ options: ['a', 'b'] }))
  const options = [item, { value: 'a', label: 'a' }]
  const result = await onSetRemoteValuesBase({ ...params, cacheHistoryListLength: 2, isCacheDefaultValue: false })
  expect(result).toEqual({ options, defaultValue: 'new' })
  expect(setRemoteValue).toHaveBeenCalledWith('history', JSON.stringify({ options, defaultValue: '' }))
})

it('重复选项不新增，删除选项时保留其余历史和默认值', async () => {
  const options = [item, { value: 'a', label: 'a' }]
  vi.mocked(getRemoteValue).mockResolvedValue(JSON.stringify({ options, defaultValue: ['new'] }))
  await expect(onSetRemoteValuesBase(params)).resolves.toEqual({ options, defaultValue: 'new' })
  await expect(onSetRemoteValuesBase({ ...params, newValue: '', delCacheValue: 'a' })).resolves.toEqual({
    options: [item],
    defaultValue: 'new',
  })
})
