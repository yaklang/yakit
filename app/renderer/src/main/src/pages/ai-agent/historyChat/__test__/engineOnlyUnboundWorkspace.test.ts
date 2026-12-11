import { beforeEach, describe, expect, it, vi } from 'vitest'
import { grpcFetchLocalYakVersion } from '@/apiUtils/grpc'
import {
  MIN_ONLY_UNBOUND_WORKSPACE_VERSION,
  engineSupportsOnlyUnboundWorkspace,
  yakVersionAtLeast,
} from '../engineOnlyUnboundWorkspace'

vi.mock('@/apiUtils/grpc', () => ({ grpcFetchLocalYakVersion: vi.fn() }))

const fetchVersion = grpcFetchLocalYakVersion as unknown as ReturnType<typeof vi.fn>

describe('yakVersionAtLeast', () => {
  it('达到或高于最低版本', () => {
    expect(yakVersionAtLeast('1.4.9-1023', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(true)
    expect(yakVersionAtLeast('1.4.9-1024', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(true)
    expect(yakVersionAtLeast('1.4.9', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(true)
    expect(yakVersionAtLeast('1.4.10-beta1', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(true)
    expect(yakVersionAtLeast('dev', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(true)
  })

  it('低于最低版本', () => {
    expect(yakVersionAtLeast('1.4.8-beta14', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(false)
    expect(yakVersionAtLeast('1.4.9-1022', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(false)
    expect(yakVersionAtLeast('1.4.9-beta16', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(false)
  })

  it('低于最低版本的 dev 后缀、空串和非法版本串不视为满足', () => {
    expect(yakVersionAtLeast('1.4.8-dev', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(false)
    expect(yakVersionAtLeast('', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(false)
    expect(yakVersionAtLeast('v1.4.9', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(false)
  })

  it('同 base 的 1.4.9-dev 按 pre 低于 numeric，更高 base 的 1.4.10-dev 满足', () => {
    expect(yakVersionAtLeast('1.4.9-dev', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(false)
    expect(yakVersionAtLeast('1.4.10-dev', MIN_ONLY_UNBOUND_WORKSPACE_VERSION)).toBe(true)
  })
})

describe('engineSupportsOnlyUnboundWorkspace', () => {
  beforeEach(() => {
    fetchVersion.mockReset()
  })

  it('版本达标时返回 true', async () => {
    fetchVersion.mockResolvedValue('1.4.9-1023')
    await expect(engineSupportsOnlyUnboundWorkspace()).resolves.toBe(true)
  })

  it('版本过低或查询失败时返回 false，走 SessionID 回退', async () => {
    fetchVersion.mockResolvedValue('1.4.8-beta14')
    await expect(engineSupportsOnlyUnboundWorkspace()).resolves.toBe(false)
    fetchVersion.mockRejectedValueOnce(new Error('offline'))
    await expect(engineSupportsOnlyUnboundWorkspace()).resolves.toBe(false)
  })

  it('1.4.8-dev、空版本和非法版本串回退 SessionID', async () => {
    fetchVersion.mockResolvedValue('1.4.8-dev')
    await expect(engineSupportsOnlyUnboundWorkspace()).resolves.toBe(false)
    fetchVersion.mockResolvedValue('')
    await expect(engineSupportsOnlyUnboundWorkspace()).resolves.toBe(false)
    fetchVersion.mockResolvedValue('v1.4.9')
    await expect(engineSupportsOnlyUnboundWorkspace()).resolves.toBe(false)
  })
})
