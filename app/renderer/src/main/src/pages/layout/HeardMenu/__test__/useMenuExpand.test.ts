import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { useMenuExpand } from '../useMenuExpand'

vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn(),
  setRemoteValue: vi.fn().mockResolvedValue(undefined),
}))

const renderMenuExpand = () => {
  const { promise, resolve, reject } = Promise.withResolvers<string>()
  vi.mocked(getRemoteValue).mockReturnValueOnce(promise)
  const { result } = renderHook(useMenuExpand)
  return { result, resolve, reject }
}

describe('HeardMenu 二级菜单展开状态', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it.each([
    ['true', true],
    ['false', false],
    ['', true],
    ['invalid', true],
  ] as const)('读取历史值 "%s" 后展开状态为 %s', async (value, expected) => {
    const { result, resolve } = renderMenuExpand()
    await act(async () => resolve(value))
    expect(getRemoteValue).toHaveBeenCalledWith('menu-expand')
    expect(result.current[0]).toBe(expected)
    expect(setRemoteValue).not.toHaveBeenCalled()
  })

  it('默认展开，迟到的历史值不覆盖用户手动收起的选择', async () => {
    const { result, resolve } = renderMenuExpand()
    expect(result.current[0]).toBe(true)

    act(() => result.current[1](false))
    expect(setRemoteValue).toHaveBeenCalledWith('menu-expand', 'false')
    await act(async () => resolve('true'))
    expect(result.current[0]).toBe(false)
  })

  it('读取失败时保持默认展开，不覆盖历史设置', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = new Error('读取失败')
    const { result, reject } = renderMenuExpand()

    await act(async () => reject(error))
    expect(warn).toHaveBeenCalledWith(expect.any(String), error)
    expect(result.current[0]).toBe(true)
    expect(setRemoteValue).not.toHaveBeenCalled()
  })

  it('保存失败时保留当前选择，后续仍可切换并保存', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = new Error('保存失败')
    const { result, resolve } = renderMenuExpand()
    await act(async () => resolve('true'))
    vi.mocked(setRemoteValue).mockRejectedValueOnce(error)

    await act(async () => result.current[1](false))
    expect(warn).toHaveBeenCalledWith(expect.any(String), error)
    expect(result.current[0]).toBe(false)

    act(() => result.current[1](true))
    expect(result.current[0]).toBe(true)
    expect(vi.mocked(setRemoteValue).mock.calls).toEqual([
      ['menu-expand', 'false'],
      ['menu-expand', 'true'],
    ])
  })
})
