import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
})

describe('ConfigNetworkPage SecVec 自动打标配置', () => {
  it('旧引擎未返回 SecvecAutoTagConfig 时回退默认关闭，切换开关与子项时立即生效下发配置', async () => {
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

    fireEvent.click(await screen.findByText('ConfigNetworkPage.secvecAutoTagModeFast'))
    fireEvent.click(getSwitchByTitle('ConfigNetworkPage.secvecAutoTagIncludeColorTags'))

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenLastCalledWith(
        'SetGlobalNetworkConfig',
        expect.objectContaining({
          SecvecAutoTagConfig: {
            Enabled: true,
            Mode: 'fast',
            MinAttackTier: 'T2_Review',
            IncludeColorTags: true,
          },
        }),
      ),
    )
  })

  it('加载已开启的 SecvecAutoTagConfig 并在重置后恢复默认关闭', async () => {
    currentBackendConfig.SecvecAutoTagConfig = {
      Enabled: true,
      Mode: 'full',
      MinAttackTier: 'T3_High',
      IncludeColorTags: true,
    }
    render(<ConfigNetworkPage />)

    const toggle = await waitFor(() => {
      const el = getSwitchByTitle('ConfigNetworkPage.secvecAutoTag')
      expect(el).toHaveAttribute('aria-checked', 'true')
      return el
    })
    expect(getSwitchByTitle('ConfigNetworkPage.secvecAutoTagIncludeColorTags')).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByText('ConfigNetworkPage.reset'))
    fireEvent.click(await screen.findByText('YakitButton.ok'))

    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('ResetGlobalNetworkConfig', {}))
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    expect(screen.queryByText('ConfigNetworkPage.secvecAutoTagMode')).not.toBeInTheDocument()
  })
})
