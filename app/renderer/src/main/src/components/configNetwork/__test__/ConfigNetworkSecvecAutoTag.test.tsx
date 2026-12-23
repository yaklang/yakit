import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { yakitInfo, yakitNotify } from '@/utils/notification'
import {
  ConfigNetworkPage,
  DEFAULT_SECVEC_AUTO_TAG_CONFIG,
  defaultParams,
  normalizeSecvecAutoTagConfig,
  type GlobalNetworkConfig,
} from '../ConfigNetworkPage'

const mocks = vi.hoisted(() => {
  const invoke = vi.fn()
  window.require = (() => ({ ipcRenderer: { invoke } })) as unknown as typeof window.require
  return { invoke }
})

vi.mock('@/utils/kv', () => ({
  getLocalValue: () => Promise.resolve(undefined),
  setLocalValue: () => Promise.resolve(),
  getRemoteValue: vi.fn(() => Promise.resolve('')),
  setRemoteValue: vi.fn(() => Promise.resolve()),
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh-CN' },
    i18nRefresh: () => {},
  }),
}))
vi.mock('@/utils/notification', () => ({
  yakitInfo: vi.fn(),
  warn: vi.fn(),
  failed: vi.fn(),
  success: vi.fn(),
  yakitNotify: vi.fn(),
}))
vi.mock('@/utils/envfile', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return { ...actual, getReleaseEditionName: () => 'Yakit', isIRify: () => false }
})
vi.mock('@/utils/duplex/duplex', () => ({ setOpenPerformanceTips: vi.fn() }))
vi.mock('@/hook/useProxy', () => ({
  useProxy: () => ({ proxyConfig: { Routes: [], Endpoints: [] } }),
}))
vi.mock('@/utils/proxyConfigUtil', () => ({ checkProxyVersion: async () => true }))
vi.mock('@/pages/ai-re-act/hooks/useAIGlobalConfig', () => ({
  default: () => [{ aiGlobalConfig: {} }, { onRefresh: vi.fn() }],
}))
vi.mock('@/pages/ai-agent/aiModelList/AIModelList', () => ({ getTipByType: () => '' }))
vi.mock('@/pages/ai-agent/defaultConstant', () => ({ AIModelPolicyOptions: [] }))
vi.mock('@/pages/spaceEngine/utils', () => ({ handleAIConfig: vi.fn() }))
vi.mock('../CustomizeCode', () => ({ CodeCustomize: () => null }))
vi.mock('../ProxyRulesConfig', () => ({ default: () => null }))
vi.mock('@/pages/mitm/MITMServerStartForm/MITMAddTLS', () => ({
  InputCertificateForm: () => <div>cert-form</div>,
}))

let currentBackendConfig: GlobalNetworkConfig

beforeEach(() => {
  currentBackendConfig = {
    ...defaultParams,
    MaxContentLength: 10 * 1024 * 1024,
    SecvecAutoTagConfig: { ...DEFAULT_SECVEC_AUTO_TAG_CONFIG },
  }
  mocks.invoke.mockReset().mockImplementation((channel: string, payload?: any) => {
    switch (channel) {
      case 'GetGlobalNetworkConfig':
        return Promise.resolve(currentBackendConfig)
      case 'SetGlobalNetworkConfig':
        currentBackendConfig = { ...payload }
        return Promise.resolve({})
      case 'ResetGlobalNetworkConfig':
        currentBackendConfig = {
          ...defaultParams,
          MaxContentLength: 10 * 1024 * 1024,
          SecvecAutoTagConfig: { ...DEFAULT_SECVEC_AUTO_TAG_CONFIG },
        }
        return Promise.resolve({})
      case 'GetChromePath':
        return Promise.resolve('')
      case 'fetch-extra-cache':
        return Promise.resolve(true)
      default:
        return Promise.resolve(undefined)
    }
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  )
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return []
      }
    },
  )
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const getSwitchByTitle = (titleKey: string) => {
  const row = screen.getByText(titleKey).parentElement?.parentElement
  return row?.querySelector('button[role="switch"]') as HTMLButtonElement
}

describe('normalizeSecvecAutoTagConfig', () => {
  it('fills defaults for missing or invalid values', () => {
    expect(normalizeSecvecAutoTagConfig(undefined)).toEqual(DEFAULT_SECVEC_AUTO_TAG_CONFIG)
    expect(
      normalizeSecvecAutoTagConfig({
        Enabled: true,
        Mode: ' FAST ' as any,
        MinAttackTier: 'T5_Invalid' as any,
        IncludeColorTags: true,
      }),
    ).toEqual({
      Enabled: true,
      Mode: 'fast',
      MinAttackTier: 'T2_Review',
      IncludeColorTags: true,
    })
  })

  it('maps engine T0_Benign to the loosest UI tier T1_LowNoise', () => {
    expect(
      normalizeSecvecAutoTagConfig({
        Enabled: true,
        Mode: 'full',
        MinAttackTier: 'T0_Benign',
        IncludeColorTags: true,
      }),
    ).toEqual({
      Enabled: true,
      Mode: 'full',
      MinAttackTier: 'T1_LowNoise',
      IncludeColorTags: true,
    })
  })
})

describe('ConfigNetworkPage SecVec 自动打标配置', () => {
  it('旧引擎忽略 SecVec 字段时回滚开关，不提示保存成功', async () => {
    delete currentBackendConfig.SecvecAutoTagConfig
    render(<ConfigNetworkPage />)
    const toggle = await waitFor(() => getSwitchByTitle('ConfigNetworkPage.secvecAutoTag'))
    vi.clearAllMocks()
    // 旧引擎接受写入，但不保存未知字段。
    mocks.invoke.mockResolvedValueOnce(currentBackendConfig).mockResolvedValueOnce({})
    fireEvent.click(toggle)
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', expect.any(String)))
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(yakitInfo).not.toHaveBeenCalled()
  })

  it('首次加载缺少 SecvecAutoTagConfig 时默认关闭，支持该字段的引擎可正常保存', async () => {
    delete currentBackendConfig.SecvecAutoTagConfig
    render(<ConfigNetworkPage />)

    const toggle = await waitFor(() => getSwitchByTitle('ConfigNetworkPage.secvecAutoTag'))
    expect(toggle).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(toggle)
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith(
        'SetGlobalNetworkConfig',
        expect.objectContaining({
          SecvecAutoTagConfig: {
            Enabled: true,
            Mode: 'balanced',
            MinAttackTier: 'T2_Review',
            IncludeColorTags: false,
          },
        }),
      ),
    )

    fireEvent.mouseDown(screen.getByText('ConfigNetworkPage.secvecAutoTagTierReviewDefault'))
    fireEvent.click(await screen.findByText('ConfigNetworkPage.secvecAutoTagTierHigh'))
    await waitFor(() => expect(currentBackendConfig.SecvecAutoTagConfig?.MinAttackTier).toBe('T3_High'))

    fireEvent.click(await screen.findByText('ConfigNetworkPage.secvecAutoTagModeFast'))
    fireEvent.click(getSwitchByTitle('ConfigNetworkPage.secvecAutoTagIncludeColorTags'))

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenLastCalledWith(
        'SetGlobalNetworkConfig',
        expect.objectContaining({
          SecvecAutoTagConfig: {
            Enabled: true,
            Mode: 'fast',
            MinAttackTier: 'T3_High',
            IncludeColorTags: true,
          },
        }),
      ),
    )
  })

  it('自动保存失败只回滚 SecVec，保留未提交的 DNS 修改', async () => {
    render(<ConfigNetworkPage />)
    const dns = await waitFor(() => getSwitchByTitle('ConfigNetworkPage.disableSystemDNS'))
    fireEvent.click(dns)
    const toggle = getSwitchByTitle('ConfigNetworkPage.secvecAutoTag')
    mocks.invoke.mockResolvedValueOnce(currentBackendConfig).mockRejectedValueOnce(new Error('save failed'))
    fireEvent.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    expect(dns).toHaveAttribute('aria-checked', 'true')
  })

  it.each(['更新', '重置'])('自动保存未完成时，%s全局配置应最后生效', async (action) => {
    render(<ConfigNetworkPage />)
    const dns = await waitFor(() => getSwitchByTitle('ConfigNetworkPage.disableSystemDNS'))
    fireEvent.click(dns)
    const snapshot = currentBackendConfig
    const read = Promise.withResolvers<GlobalNetworkConfig>()
    mocks.invoke.mockReturnValueOnce(read.promise)
    fireEvent.click(getSwitchByTitle('ConfigNetworkPage.secvecAutoTag'))
    await waitFor(() => expect(mocks.invoke).toHaveBeenLastCalledWith('GetGlobalNetworkConfig', {}))

    if (action === '更新') {
      fireEvent.click(screen.getByText('ConfigNetworkPage.updateGlobalConfig'))
    } else {
      fireEvent.click(screen.getByText('ConfigNetworkPage.reset'))
      fireEvent.click(await screen.findByText('YakitButton.ok'))
    }
    read.resolve(snapshot)
    await waitFor(() => {
      const writes = mocks.invoke.mock.calls.filter(([key]) =>
        ['SetGlobalNetworkConfig', 'ResetGlobalNetworkConfig'].includes(key),
      )
      expect(writes).toHaveLength(2)
      expect(currentBackendConfig.DisableSystemDNS).toBe(action === '更新')
      expect(currentBackendConfig.SecvecAutoTagConfig?.Enabled).toBe(action === '更新')
    })
  })

  it('加载已开启的 SecvecAutoTagConfig 并在重置后恢复默认关闭', async () => {
    currentBackendConfig.SecvecAutoTagConfig = {
      Enabled: true,
      Mode: 'full',
      MinAttackTier: 'T0_Benign',
      IncludeColorTags: true,
    }
    render(<ConfigNetworkPage />)

    const toggle = await waitFor(() => {
      const el = getSwitchByTitle('ConfigNetworkPage.secvecAutoTag')
      expect(el).toHaveAttribute('aria-checked', 'true')
      return el
    })
    expect(screen.getByText('ConfigNetworkPage.secvecAutoTagTierLowNoise')).toBeInTheDocument()
    expect(screen.queryByText('T0_Benign')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('ConfigNetworkPage.secvecAutoTagModeFast'))
    await waitFor(() => expect(currentBackendConfig.SecvecAutoTagConfig?.Mode).toBe('fast'))
    expect(currentBackendConfig.SecvecAutoTagConfig?.MinAttackTier).toBe('T1_LowNoise')
    expect(getSwitchByTitle('ConfigNetworkPage.secvecAutoTagIncludeColorTags')).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByText('ConfigNetworkPage.reset'))
    fireEvent.click(await screen.findByText('YakitButton.ok'))

    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('ResetGlobalNetworkConfig', {}))
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    expect(screen.queryByText('ConfigNetworkPage.secvecAutoTagMode')).not.toBeInTheDocument()
  })

  it('连续修改 SecVec 时过期任务不提示，最新任务生效', async () => {
    render(<ConfigNetworkPage />)
    const toggle = await waitFor(() => getSwitchByTitle('ConfigNetworkPage.secvecAutoTag'))
    vi.clearAllMocks()
    const snapshot = currentBackendConfig
    const firstGet = Promise.withResolvers<GlobalNetworkConfig>()
    mocks.invoke.mockReturnValueOnce(firstGet.promise)
    fireEvent.click(toggle)
    await waitFor(() => expect(mocks.invoke).toHaveBeenLastCalledWith('GetGlobalNetworkConfig', {}))

    fireEvent.click(await screen.findByText('ConfigNetworkPage.secvecAutoTagModeFast'))
    expect(yakitInfo).not.toHaveBeenCalled()
    firstGet.resolve(snapshot)

    await waitFor(() =>
      expect(currentBackendConfig.SecvecAutoTagConfig).toEqual({
        Enabled: true,
        Mode: 'fast',
        MinAttackTier: 'T2_Review',
        IncludeColorTags: false,
      }),
    )
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(yakitInfo).toHaveBeenCalledTimes(1)
    expect(yakitNotify).not.toHaveBeenCalled()
  })

  it('连续修改时首次保存失败不回滚最新选择', async () => {
    render(<ConfigNetworkPage />)
    const toggle = await waitFor(() => getSwitchByTitle('ConfigNetworkPage.secvecAutoTag'))
    vi.clearAllMocks()
    const firstGet = Promise.withResolvers<GlobalNetworkConfig>()
    mocks.invoke.mockReturnValueOnce(firstGet.promise)
    fireEvent.click(toggle)
    await waitFor(() => expect(mocks.invoke).toHaveBeenLastCalledWith('GetGlobalNetworkConfig', {}))

    fireEvent.click(await screen.findByText('ConfigNetworkPage.secvecAutoTagModeFast'))
    firstGet.reject(new Error('stale save failed'))

    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', expect.stringContaining('stale save failed')))
    await waitFor(() => expect(currentBackendConfig.SecvecAutoTagConfig?.Mode).toBe('fast'))
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(yakitInfo).toHaveBeenCalledTimes(1)
  })

  it('关闭开关会自动保存，且不走首次开启回读', async () => {
    currentBackendConfig.SecvecAutoTagConfig = {
      Enabled: true,
      Mode: 'balanced',
      MinAttackTier: 'T2_Review',
      IncludeColorTags: false,
    }
    render(<ConfigNetworkPage />)
    const toggle = await waitFor(() => {
      const el = getSwitchByTitle('ConfigNetworkPage.secvecAutoTag')
      expect(el).toHaveAttribute('aria-checked', 'true')
      return el
    })
    vi.clearAllMocks()
    fireEvent.click(toggle)

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith(
        'SetGlobalNetworkConfig',
        expect.objectContaining({
          SecvecAutoTagConfig: {
            Enabled: false,
            Mode: 'balanced',
            MinAttackTier: 'T2_Review',
            IncludeColorTags: false,
          },
        }),
      ),
    )
    expect(mocks.invoke.mock.calls.filter(([channel]) => channel === 'GetGlobalNetworkConfig')).toHaveLength(1)
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(screen.queryByText('ConfigNetworkPage.secvecAutoTagMode')).not.toBeInTheDocument()
    expect(yakitInfo).toHaveBeenCalledWith('ConfigNetworkPage.updateConfigSuccess')
  })
})
