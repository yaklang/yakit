import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RemoteMitmGV } from '@/enums/mitm'

const storage = vi.hoisted(() => new Map<string, string>())
vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn(async (key: string) => storage.get(key) || ''),
  setRemoteValue: vi.fn((key: string, value: string) => storage.set(key, value)),
}))
vi.mock('@/utils/tool', () => ({ JSONParseLog: (raw: string) => (raw ? JSON.parse(raw) : []) }))

import {
  buildMitmExtra,
  buildMitmExtraV2,
  createDefaultAdvancedConfig,
  loadAdvancedConfig,
  saveAdvancedConfig,
  updateAdvancedConfig,
} from '../MITMAdvancedConfig'

describe.each(['UseEMudhra', 'BoringFail'] as const)('MITM %s configuration', (field) => {
  beforeEach(() => storage.clear())

  it('defaults to disabled for both new and existing settings', async () => {
    expect(createDefaultAdvancedConfig()[field]).toBe(false)
    expect((await loadAdvancedConfig())[field]).toBe(false)
    storage.set(RemoteMitmGV.MitmAdvancedConfig, JSON.stringify({ dnsServers: ['1.1.1.1'] }))
    expect(await loadAdvancedConfig()).toMatchObject({ [field]: false, dnsServers: ['1.1.1.1'] })
  })

  it('persists enabled and disabled values without losing unrelated settings', async () => {
    saveAdvancedConfig({ ...createDefaultAdvancedConfig(), [field]: true, PluginConcurrency: 32 })
    expect(await loadAdvancedConfig()).toMatchObject({ [field]: true, PluginConcurrency: 32 })
    await updateAdvancedConfig({ SNI: 'example.test' })
    expect((await loadAdvancedConfig())[field]).toBe(true)
    await updateAdvancedConfig({ [field]: false })
    expect(await loadAdvancedConfig()).toMatchObject({ [field]: false, PluginConcurrency: 32 })
  })

  it.each([undefined, null, 'true', 'false', 1])('does not opt in for a non-boolean value %s', async (value) => {
    storage.set(RemoteMitmGV.MitmAdvancedConfig, JSON.stringify({ [field]: value }))
    expect((await loadAdvancedConfig())[field]).toBe(false)
  })

  it.each([false, true])('passes the explicit value %s to MITM V2', (value) => {
    const extra = buildMitmExtra({ ...createDefaultAdvancedConfig(), [field]: value })
    expect(extra[field]).toBe(value)
    expect(buildMitmExtraV2(extra)?.[field]).toBe(value)
  })

  it('keeps MITM V2 disabled when a legacy caller omits the option', () => {
    const { [field]: _unused, ...legacy } = buildMitmExtra(createDefaultAdvancedConfig())
    expect(buildMitmExtraV2(legacy as ReturnType<typeof buildMitmExtra>)?.[field]).toBe(false)
  })
})
