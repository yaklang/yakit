import type React from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { YakitRoute } from '@/enums/yakitRoute'
import { usePageInfo } from '@/store/pageInfo'
import type { BrowserPairingRequest } from '@/pages/browserExtension/browserExtensionClient'
import type { AIBrowserInstance } from '../browserInstanceStore'
import type * as BrowserInstanceStoreModule from '../browserInstanceStore'

const { mocks, t } = vi.hoisted(() => {
  const t = (key: string, options?: Record<string, unknown>) => {
    if (!options) return key
    const interpolated = Object.entries(options).reduce(
      (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
      key,
    )
    if (interpolated !== key) return interpolated
    return `${key} ${Object.values(options).join(' ')}`.trim()
  }
  return {
    t,
    mocks: {
      isMemfit: vi.fn(() => false),
      getYTrayStatus: vi.fn<() => Promise<YTrayStatus>>(),
      installYTray: vi.fn(async () => {}),
      startYTray: vi.fn(async () => {}),
      launchYTrayBrowser: vi.fn<(runtimeId?: string) => Promise<string>>(),
      selectBrowserInstance: vi.fn(),
      waitForYTrayBrowserConnection: vi.fn(),
      requestBrowserExtensionSnapshot: vi.fn(),
      approveBrowserExtensionPairing: vi.fn(),
      callBrowserExtensionCapability: vi.fn(),
      refreshBrowserInstances: vi.fn(),
      restoreBrowserHistory: vi.fn(),
      useBrowserInstances: vi.fn(),
      success: vi.fn(),
      failed: vi.fn(),
      modalConfirm: vi.fn(),
    },
  }
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t,
    i18n: { language: 'zh' },
    i18nRefresh: 0,
  }),
}))
vi.mock('../../aiChatWelcome/AIChatWelcomeSideSetting', () => ({
  SideSettingButton: () => null,
}))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({
  YakitTag: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}))
vi.mock('@/components/yakitUI/YakitSpin/YakitSpin', () => ({
  YakitSpin: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({
    children,
    onClick,
    'aria-label': ariaLabel,
    disabled,
    icon,
    onMouseEnter,
    onMouseLeave,
    onFocus,
    onBlur,
  }: React.PropsWithChildren<{
    onClick?: () => void
    'aria-label'?: string
    disabled?: boolean
    loading?: boolean
    icon?: React.ReactNode
    onMouseEnter?: React.MouseEventHandler<HTMLButtonElement>
    onMouseLeave?: React.MouseEventHandler<HTMLButtonElement>
    onFocus?: React.FocusEventHandler<HTMLButtonElement>
    onBlur?: React.FocusEventHandler<HTMLButtonElement>
    type?: string
    size?: string
    danger?: boolean
  }>) => (
    <button
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      {icon}
      {children}
    </button>
  ),
}))
vi.mock('@/utils/notification', () => ({
  success: mocks.success,
  failed: mocks.failed,
}))
vi.mock('@/utils/envfile', () => ({ isMemfit: mocks.isMemfit }))
vi.mock('@/store/pageInfo', async () => {
  const { create } = await import('zustand')
  return {
    usePageInfo: create(() => ({
      currentPageTabRouteKey: YakitRoute.HTTPHacker,
      queryPagesDataById: (route: string, id: string) =>
        route === YakitRoute.AI_Agent && id === 'session-tab' ? { pageId: id } : undefined,
    })),
  }
})
vi.mock('@/pages/browserExtension/browserExtensionClient', () => ({
  requestBrowserExtensionSnapshot: mocks.requestBrowserExtensionSnapshot,
  approveBrowserExtensionPairing: mocks.approveBrowserExtensionPairing,
  rejectBrowserExtensionPairing: vi.fn(),
  callBrowserExtensionCapability: mocks.callBrowserExtensionCapability,
}))
vi.mock('@/services/electronBridge', () => ({
  yakitManagedBrowser: {
    list: vi.fn(async () => []),
    listYTrayHistory: vi.fn(async () => []),
    claimYTrayApproval: vi.fn(),
    restoreYTray: vi.fn(),
    getYTrayStatus: mocks.getYTrayStatus,
    installYTray: mocks.installYTray,
    startYTray: mocks.startYTray,
    launchYTrayBrowser: mocks.launchYTrayBrowser,
  },
}))
vi.mock('../browserInstanceStore', async () => {
  const actual = await vi.importActual<typeof BrowserInstanceStoreModule>('../browserInstanceStore')
  return {
    ...actual,
    useBrowserInstances: mocks.useBrowserInstances,
    refreshBrowserInstances: mocks.refreshBrowserInstances,
    restoreBrowserHistory: mocks.restoreBrowserHistory,
    readBrowserThumbnail: vi.fn(async () => undefined),
    selectBrowserInstance: mocks.selectBrowserInstance,
    waitForYTrayBrowserConnection: mocks.waitForYTrayBrowserConnection,
  }
})
vi.mock('@/utils/openWebsite', () => ({
  openExternalWebsite: vi.fn(),
}))
vi.mock('../BrowserInstancesGuideEmpty/BrowserInstancesGuideEmpty', () => ({
  BrowserInstancesGuideEmpty: ({ onOpenManual }: { onOpenManual?: () => void }) => (
    <button type="button" onClick={onOpenManual}>
      浏览器引导空态
    </button>
  ),
  BrowserInstancesGuideManual: ({ open }: { open?: boolean; onClose?: () => void }) =>
    open ? <div role="dialog">新手引导手册</div> : null,
}))
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  YakitModalConfirm: mocks.modalConfirm,
}))
vi.mock('@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu', () => ({
  YakitDropdownMenu: ({
    children,
    menu,
  }: React.PropsWithChildren<{
    menu: { data: { key: string; label: string }[]; onClick: (item: { key: string }) => void }
  }>) => (
    <>
      {children}
      {menu.data.map((item) => (
        <button key={item.key} onClick={() => menu.onClick(item)}>
          {item.label}
        </button>
      ))}
    </>
  ),
}))
vi.mock('@/components/yakitUI/YakitPopover/YakitPopover', () => ({
  YakitPopover: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('../../ytray/YTrayMCPPanel', () => ({
  YTrayMCPPanel: ({ status }: { status: { data?: YTrayStatus } }) => <div>YTray MCP: {status.data?.state}</div>,
}))

import { BrowserInstanceCard, browserProductLabel, matchBrowserHistory } from '../BrowserInstanceCard'
import { BrowserInstancesPanel, openPairingWindow, pairingSubtitle } from '../BrowserInstancesPanel'

const emptyBrowserState = () => ({
  instances: [],
  history: [] as YTrayBrowserHistoryInstance[],
  pending: [],
  selectedId: '',
  loading: false,
  error: '',
  historyError: '',
  autoApprovalErrors: {},
})

beforeEach(() => {
  mocks.useBrowserInstances.mockReturnValue(emptyBrowserState())
})

const baseInstance = (
  partial: Partial<AIBrowserInstance> & Pick<AIBrowserInstance, 'id' | 'online'>,
): AIBrowserInstance => ({
  installationId: `install-${partial.id}`,
  name: partial.name || `Browser ${partial.id}`,
  client: 'Chrome',
  clientVersion: '131.0.0',
  origin: `chrome-extension://${partial.id}`,
  createdAt: 1,
  lastSeenAt: 1_700_000_000_000,
  running: false,
  ...partial,
})

it('shows the browser reference action only on AI Agent pages as the active tab changes', () => {
  render(<BrowserInstanceCard instance={baseInstance({ id: 'A', online: true })} />)
  const reference = () => screen.queryByRole('button', { name: 'BrowserInstances.reference' })
  const switchTab = (currentPageTabRouteKey: string) => act(() => usePageInfo.setState({ currentPageTabRouteKey }))

  expect(reference()).not.toBeInTheDocument()
  switchTab(YakitRoute.AI_Agent)
  expect(reference()).toBeInTheDocument()
  switchTab('ai-agent-unregistered')
  expect(reference()).not.toBeInTheDocument()
  switchTab('session-tab')
  expect(reference()).toBeInTheDocument()
  switchTab(YakitRoute.HTTPHacker)
  expect(reference()).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'BrowserInstances.focus' })).toBeInTheDocument()
})

it.each([
  [true, 'YTray.useBrowser'],
  [false, 'BrowserInstances.reference'],
] as const)('shows an icon-only browser action with a tooltip (Memfit: %s)', async (memfit, label) => {
  mocks.isMemfit.mockReturnValue(memfit)
  act(() => usePageInfo.setState({ currentPageTabRouteKey: YakitRoute.AI_Agent }))
  try {
    render(<BrowserInstanceCard instance={baseInstance({ id: 'A', online: true })} />)
    const button = screen.getByRole('button', { name: label })
    expect(button).toHaveTextContent('')
    expect(button.querySelector('svg')).toBeInTheDocument()
    fireEvent.mouseEnter(button)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(label)
    fireEvent.click(button)
    expect(mocks.selectBrowserInstance).toHaveBeenCalledWith('A')
  } finally {
    mocks.isMemfit.mockReturnValue(false)
    act(() => usePageInfo.setState({ currentPageTabRouteKey: YakitRoute.HTTPHacker }))
  }
})

it.each(['BrowserInstances.focus', 'BrowserInstances.more'])('shows a tooltip for %s', async (label) => {
  render(<BrowserInstanceCard instance={baseInstance({ id: 'A', online: true })} />)
  const button = screen.getByRole('button', { name: label })
  if (label === 'BrowserInstances.focus') expect(button).toBeDisabled()
  fireEvent.mouseEnter(button.parentElement!)
  expect(await screen.findByRole('tooltip')).toHaveTextContent(label)
})

it('uses the same URL favicon and fallback in sidebar and material browser cards', () => {
  const url = 'https://example.com/'
  const faviconUrl = 'https://example.com/favicon.ico'
  const cards = (favIconUrl?: string) => {
    const instance = baseInstance({ id: 'A', online: true, tab: { id: 1, title: 'Example', url, favIconUrl } })
    return (
      <>
        <section aria-label="sidebar">
          <BrowserInstanceCard instance={instance} />
        </section>
        <section aria-label="material">
          <BrowserInstanceCard instance={instance} variant="material" />
        </section>
      </>
    )
  }
  const urlIcon = (name: string) =>
    within(screen.getByRole('region', { name })).getByText(url).parentElement!.firstElementChild!

  const { rerender } = render(cards())
  const fallback = urlIcon('sidebar')
  expect(fallback.querySelector('svg')).toBeInTheDocument()
  expect(urlIcon('material').isEqualNode(fallback)).toBe(true)

  rerender(cards(faviconUrl))
  for (const name of ['sidebar', 'material']) {
    const icon = urlIcon(name)
    expect(icon).toHaveAttribute('src', faviconUrl)
    fireEvent.error(icon)
    expect(urlIcon(name).isEqualNode(fallback)).toBe(true)
  }
})

const pairingRequest = (partial: Partial<BrowserPairingRequest> = {}): BrowserPairingRequest => ({
  id: 'pairing-1',
  installationId: 'install-1',
  extensionId: 'ext-1',
  client: 'Chrome',
  clientVersion: '131.0.0',
  origin: 'chrome-extension://ext-1',
  code: '123456',
  createdAt: Date.now() - 1_000,
  expiresAt: Date.now() + 60_000,
  ...partial,
})

const historyInstance = (partial: Partial<YTrayBrowserHistoryInstance> = {}): YTrayBrowserHistoryInstance => ({
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Browser A',
  runtime: 'Chrome for Testing',
  status: 'stopped',
  startUrl: 'https://start.example/',
  pageTitle: 'Previous Page',
  pageUrl: 'https://previous.example/',
  badge: 'A',
  startedAt: 1_700_000_000_000,
  ...partial,
})

describe('BrowserInstancesPanel helpers', () => {
  it('browserProductLabel prefers readable product text and drops extension/protocol clients', () => {
    expect(browserProductLabel({ client: 'extension', clientVersion: '0.2.4' })).toBe('0.2.4')
    expect(browserProductLabel({ client: 'Chrome', clientVersion: '131.0.0' })).toBe('Chrome 131.0.0')
    expect(browserProductLabel({ client: 'Chrome for Testing', clientVersion: 'Chrome for Testing 152' })).toBe(
      'Chrome for Testing 152',
    )
    expect(browserProductLabel({ client: '', clientVersion: '1.0.0' })).toBe('1.0.0')
  })

  it('matchBrowserHistory prefers managedInstanceId, then id, badge, name, and 浏览器 A', () => {
    const byManaged = historyInstance({ id: 'ytray-uuid', badge: 'Z', name: 'Other' })
    const byId = historyInstance({ id: 'device-1', badge: 'B', name: 'Other' })
    const byBadge = historyInstance({ id: 'hist-badge', badge: 'A', name: 'Other' })
    const byName = historyInstance({ id: 'hist-name', badge: 'C', name: 'Saved Browser' })
    expect(
      matchBrowserHistory(baseInstance({ id: 'device-x', online: false, managedInstanceId: 'ytray-uuid' }), [
        byManaged,
      ]),
    ).toBe(byManaged)
    expect(matchBrowserHistory(baseInstance({ id: 'device-1', online: false }), [byId])).toBe(byId)
    expect(
      matchBrowserHistory(baseInstance({ id: 'device-2', online: false, identity: 'A', name: 'Saved Browser' }), [
        byBadge,
        byName,
      ]),
    ).toBe(byBadge)
    expect(matchBrowserHistory(baseInstance({ id: 'device-3', online: false, name: 'Saved Browser' }), [byName])).toBe(
      byName,
    )
    expect(matchBrowserHistory(baseInstance({ id: 'device-4', online: false, name: '浏览器 A' }), [byBadge])).toBe(
      byBadge,
    )
    expect(matchBrowserHistory(baseInstance({ id: 'device-5', online: false, name: '浏览器 A' }))).toBeUndefined()
    expect(
      matchBrowserHistory(baseInstance({ id: 'device-6', online: false, name: '浏览器 A' }), undefined),
    ).toBeUndefined()
  })

  it('history 缺失或历史项 badge 为空时不抛错，并继续按名称匹配', () => {
    const byName = historyInstance({ id: 'hist-name', badge: '', name: 'Saved Browser' })
    expect(
      matchBrowserHistory(baseInstance({ id: 'device-7', online: false, identity: 'A', name: 'Saved Browser' }), [
        historyInstance({ id: 'blank-badge', badge: undefined as unknown as string, name: 'Other' }),
        byName,
      ]),
    ).toBe(byName)
    expect(
      matchBrowserHistory(
        baseInstance({ id: 'device-8', online: false, name: '浏览器 A' }),
        null as unknown as YTrayBrowserHistoryInstance[],
      ),
    ).toBeUndefined()
  })

  it('pairingSubtitle uses browser version and appends managed manager', () => {
    expect(pairingSubtitle(pairingRequest({ origin: 'chrome-extension://a' }))).toBe('Chrome 131.0.0')
    expect(
      pairingSubtitle(
        pairingRequest({
          origin: 'chrome-extension://a',
          managedInstance: { manager: 'ytray', instanceId: 'ytray-a', badge: 'A' },
        }),
      ),
    ).toBe('Chrome 131.0.0 · YTray')
    expect(
      pairingSubtitle(
        pairingRequest({
          origin: 'chrome-extension://a',
          managedInstance: { manager: 'yakit', instanceId: 'yakit-a', badge: 'A' },
        }),
      ),
    ).toBe('Chrome 131.0.0 · Yakit')
  })
})

describe('openPairingWindow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requestBrowserExtensionSnapshot.mockResolvedValue({ pending: [], devices: [] })
    mocks.approveBrowserExtensionPairing.mockResolvedValue({ pending: [], devices: [] })
    mocks.refreshBrowserInstances.mockResolvedValue(undefined)
  })

  it('openPairingWindow reports success and failure', async () => {
    await openPairingWindow(t)
    expect(mocks.requestBrowserExtensionSnapshot).toHaveBeenCalledWith('POST', '/pairing-window', { ttlSeconds: 120 })
    expect(mocks.success).toHaveBeenCalled()

    mocks.requestBrowserExtensionSnapshot.mockRejectedValueOnce(new Error('offline'))
    await openPairingWindow(t)
    expect(mocks.failed).toHaveBeenCalledWith(expect.stringContaining('pairingWindowFailed'))
    expect(mocks.failed).toHaveBeenCalledWith(expect.stringContaining('offline'))
  })
})

describe('BrowserInstancesPanel interactions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.isMemfit.mockReturnValue(false)
    mocks.requestBrowserExtensionSnapshot.mockResolvedValue({ pending: [], devices: [] })
    mocks.refreshBrowserInstances.mockResolvedValue(undefined)
    mocks.restoreBrowserHistory.mockResolvedValue(undefined)
    mocks.modalConfirm.mockReturnValue({ destroy: vi.fn() })
  })

  it.each([
    { state: 'missing', label: 'YTray.install', method: mocks.installYTray },
    { state: 'stopped', label: 'YTray.start', method: mocks.startYTray },
  ] as const)('offers the right YTray action in Memfit when $state', async ({ state, label, method }) => {
    mocks.isMemfit.mockReturnValue(true)
    mocks.getYTrayStatus.mockResolvedValue({ state, canInstall: true })
    mocks.useBrowserInstances.mockReturnValue({
      instances: [],
      history: [historyInstance()],
      pending: [],
      loading: false,
      error: '',
      historyError: '',
      autoApprovalErrors: {},
    })
    render(<BrowserInstancesPanel />)

    const button = await screen.findByRole('button', { name: label })
    expect(screen.queryByText(/YTray MCP:/)).not.toBeInTheDocument()
    mocks.getYTrayStatus.mockResolvedValue({ state: 'running', canInstall: true, protocolVersion: 1 })
    fireEvent.click(button)
    expect(method).toHaveBeenCalledOnce()
    expect(await screen.findByText('YTray.running')).toBeVisible()
    expect(screen.getByText('YTray MCP: running')).toBeVisible()

    mocks.getYTrayStatus.mockResolvedValue({ state: 'stopped', canInstall: true })
    fireEvent.click(screen.getByRole('button', { name: 'BrowserInstances.refresh' }))
    await waitFor(() => expect(screen.queryByText(/YTray MCP:/)).not.toBeInTheDocument())
  })

  it('makes installing YTray the first action on a new WSL setup', async () => {
    mocks.isMemfit.mockReturnValue(true)
    mocks.getYTrayStatus.mockResolvedValue({ state: 'missing', canInstall: true, windowsHost: true })
    mocks.useBrowserInstances.mockReturnValue({
      instances: [],
      history: [],
      pending: [],
      loading: false,
      error: '',
      historyError: 'YTray is unavailable',
      autoApprovalErrors: {},
    })
    render(<BrowserInstancesPanel />)

    expect(await screen.findByText('YTray.setupTitle')).toBeVisible()
    expect(screen.getByText('YTray.installWindowsDescription')).toBeVisible()
    expect(screen.queryByText('BrowserInstances.ytrayUnavailable')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'YTray.install' }))
    expect(mocks.installYTray).toHaveBeenCalledOnce()
    expect(await screen.findByText('YTray.finishInstallation')).toBeVisible()
  })

  it('waits for the launched YTray browser through the shared instance store', async () => {
    const id = '00000000-0000-4000-8000-000000000001'
    const state = {
      instances: [],
      history: [],
      pending: [],
      loading: false,
      error: '',
      historyError: '',
      autoApprovalErrors: {},
    }
    mocks.isMemfit.mockReturnValue(true)
    mocks.getYTrayStatus.mockResolvedValue({
      state: 'running',
      canInstall: true,
      protocolVersion: 1,
      defaultRuntimeId: id,
      runtimes: [{ id, name: 'Chrome' }],
    })
    mocks.launchYTrayBrowser.mockResolvedValue(id)
    mocks.useBrowserInstances.mockReturnValue(state)
    const view = render(<BrowserInstancesPanel />)

    fireEvent.click(await screen.findByRole('button', { name: 'YTray.launchBrowser' }))
    await waitFor(() => expect(mocks.waitForYTrayBrowserConnection).toHaveBeenCalledExactlyOnceWith(id))
    expect(mocks.launchYTrayBrowser).toHaveBeenCalledWith(id)
    expect(mocks.selectBrowserInstance).not.toHaveBeenCalled()
    mocks.useBrowserInstances.mockReturnValue({ ...state, connectingId: id })
    view.rerender(<BrowserInstancesPanel />)
    expect(screen.queryByText('YTray.connectingBrowser')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'YTray.opening' })).toBeDisabled()
    mocks.useBrowserInstances.mockReturnValue(state)
    view.rerender(<BrowserInstancesPanel />)
    expect(screen.getByRole('button', { name: 'YTray.launchBrowser' })).toBeEnabled()
  })

  it('keeps the original history card locked until the restored instance connects', async () => {
    const item = historyInstance()
    const other = historyInstance({ id: 'other', pageTitle: 'Another Page' })
    const state = { ...emptyBrowserState(), history: [item, other] }
    mocks.isMemfit.mockReturnValue(true)
    mocks.getYTrayStatus.mockResolvedValue({ state: 'running', canInstall: true })
    mocks.useBrowserInstances.mockReturnValue(state)
    const view = render(<BrowserInstancesPanel />)
    const [restore, second] = screen.getAllByLabelText('YTray.restoreAndSelect')
    fireEvent.click(restore)
    expect(restore).toBeDisabled()
    expect(restore.closest('[inert]')).toBeInTheDocument()
    expect(second).toBeEnabled()
    fireEvent.click(restore)
    await waitFor(() => expect(mocks.waitForYTrayBrowserConnection).toHaveBeenCalledExactlyOnceWith(item.id))
    expect(mocks.restoreBrowserHistory).toHaveBeenCalledOnce()
    mocks.useBrowserInstances.mockReturnValue({ ...state, history: [other], connectingId: item.id })
    view.rerender(<BrowserInstancesPanel />)
    expect(screen.getByText('YTray.opening')).toBeVisible()
    expect(screen.getAllByLabelText('YTray.restoreAndSelect')[0]).toBe(restore)
    expect(screen.queryByText('YTray.connectingBrowser')).not.toBeInTheDocument()

    const online = baseInstance({ id: 'device', online: true, managedInstanceId: item.id })
    mocks.useBrowserInstances.mockReturnValue({ ...state, history: [other], instances: [online] })
    view.rerender(<BrowserInstancesPanel />)
    expect(screen.queryByText('YTray.opening')).not.toBeInTheDocument()
    expect(restore).not.toBeInTheDocument()
    expect(screen.getByText(online.name)).toBeVisible()
  })

  it('keeps pending restores in their relative order when an earlier row connects', async () => {
    const history = ['A', 'B', 'C'].map((id) => historyInstance({ id, pageTitle: id }))
    const state = emptyBrowserState()
    mocks.useBrowserInstances.mockReturnValue({ ...state, history })
    const view = render(<BrowserInstancesPanel />)
    const buttons = () => screen.getAllByLabelText('BrowserInstances.restore')
    const [a, b, c] = buttons()
    await act(async () => {
      fireEvent.click(a)
      fireEvent.click(b)
    })
    mocks.useBrowserInstances.mockReturnValue({ ...state, history: [history[2]] })
    view.rerender(<BrowserInstancesPanel />)
    expect(buttons()).toEqual([a, b, c])

    const online = baseInstance({ id: 'device', online: true, managedInstanceId: 'A' })
    mocks.useBrowserInstances.mockReturnValue({ ...state, history: [history[2]], instances: [online] })
    view.rerender(<BrowserInstancesPanel />)
    expect(buttons()).toEqual([b, c])
    expect(b).toBeDisabled()
    expect(c).toBeEnabled()
  })

  it('unlocks the history card after a failed restore', async () => {
    mocks.useBrowserInstances.mockReturnValue({ ...emptyBrowserState(), history: [historyInstance()] })
    mocks.restoreBrowserHistory.mockRejectedValueOnce(new Error('restore failed'))
    render(<BrowserInstancesPanel />)
    const restore = screen.getByLabelText('BrowserInstances.restore')
    fireEvent.click(restore)
    await waitFor(() => expect(restore).toBeEnabled())
    expect(screen.queryByText('YTray.opening')).not.toBeInTheDocument()
    expect(mocks.failed).toHaveBeenCalledOnce()
  })

  it('releases the masked history row if the extension never connects', async () => {
    vi.useFakeTimers()
    try {
      mocks.useBrowserInstances.mockReturnValue({ ...emptyBrowserState(), history: [historyInstance()] })
      render(<BrowserInstancesPanel />)
      const restore = screen.getByLabelText('BrowserInstances.restore')
      await act(async () => fireEvent.click(restore))
      expect(restore).toBeDisabled()
      await act(async () => vi.advanceTimersByTimeAsync(45_000))
      expect(restore).toBeEnabled()
      expect(screen.queryByText('YTray.opening')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  const closableInstance = (manager: 'ytray' | 'yakit', instanceId: string) =>
    baseInstance({
      id: 'device',
      online: true,
      managedInstanceId: instanceId,
      connection: {
        deviceId: 'device',
        installationId: 'install-device',
        managedInstance: { manager, instanceId, badge: 'A' },
        client: 'Chrome',
        clientVersion: '131',
        capabilities: ['browser.instance.close'],
        sessionId: 'session',
        connectionId: 'connection',
        connectedAt: 1,
      },
    })

  it('keeps the confirmation busy and prevents repeated closes without a row mask', async () => {
    const pending = Promise.withResolvers<void>()
    mocks.callBrowserExtensionCapability.mockReturnValueOnce(pending.promise)
    render(<BrowserInstanceCard instance={closableInstance('yakit', 'local')} />)
    const close = screen.getByText('BrowserInstances.close')
    fireEvent.click(close)
    const { onOk, showConfirmLoading } = mocks.modalConfirm.mock.calls[0][0]
    const { destroy } = mocks.modalConfirm.mock.results[0].value
    const closing = onOk()
    expect(showConfirmLoading).toBe(true)
    expect(destroy).not.toHaveBeenCalled()
    await onOk()
    fireEvent.click(close)
    expect(mocks.modalConfirm).toHaveBeenCalledTimes(1)
    expect(mocks.callBrowserExtensionCapability).toHaveBeenCalledTimes(1)

    pending.resolve()
    await closing
    expect(destroy).toHaveBeenCalledTimes(1)
    expect(mocks.refreshBrowserInstances).toHaveBeenCalledWith(true)
  })

  it('dismisses the loading confirmation and allows retry after a standalone close fails', async () => {
    mocks.callBrowserExtensionCapability.mockRejectedValueOnce(new Error('close failed'))
    render(<BrowserInstanceCard instance={closableInstance('yakit', 'local')} />)
    const close = screen.getByText('BrowserInstances.close')
    fireEvent.click(close)
    await mocks.modalConfirm.mock.calls[0][0].onOk()
    expect(mocks.modalConfirm.mock.results[0].value.destroy).toHaveBeenCalledTimes(1)
    expect(mocks.failed).toHaveBeenCalledOnce()
    fireEvent.click(close)
    expect(mocks.modalConfirm).toHaveBeenCalledTimes(2)
  })

  it('removes a disconnected Yakit instance without waiting for YTray history', async () => {
    const instance = closableInstance('yakit', 'local')
    mocks.useBrowserInstances.mockReturnValue({ ...emptyBrowserState(), instances: [instance] })
    mocks.callBrowserExtensionCapability.mockResolvedValueOnce({})
    const view = render(<BrowserInstancesPanel />)
    fireEvent.click(screen.getByText('BrowserInstances.close'))
    await act(async () => mocks.modalConfirm.mock.calls[0][0].onOk())
    expect(screen.getByText('YTray.closing')).toBeVisible()

    mocks.useBrowserInstances.mockReturnValue(emptyBrowserState())
    view.rerender(<BrowserInstancesPanel />)
    expect(screen.queryByText('YTray.closing')).not.toBeInTheDocument()
    expect(screen.queryByText(instance.name)).not.toBeInTheDocument()
  })

  it('locks the card on close, unlocks on failure and keeps it until history arrives on retry', async () => {
    const item = historyInstance()
    const instance = closableInstance('ytray', item.id)
    mocks.useBrowserInstances.mockReturnValue({ ...emptyBrowserState(), instances: [instance] })
    mocks.callBrowserExtensionCapability.mockRejectedValueOnce(new Error('close failed')).mockResolvedValueOnce({})
    const view = render(<BrowserInstancesPanel />)
    const close = screen.getByText('BrowserInstances.close')
    fireEvent.click(close)
    expect(close.closest('[inert]')).toBeNull()
    expect(mocks.modalConfirm.mock.calls[0][0].showConfirmLoading).toBe(false)
    act(() => {
      void mocks.modalConfirm.mock.calls[0][0].onOk()
    })
    expect(mocks.modalConfirm.mock.results[0].value.destroy).toHaveBeenCalledTimes(1)
    expect(close.closest('[inert]')).toBeInTheDocument()
    await waitFor(() => expect(mocks.failed).toHaveBeenCalledOnce())
    expect(close.closest('[inert]')).toBeNull()
    fireEvent.click(close)
    await act(async () => mocks.modalConfirm.mock.calls[1][0].onOk())
    await waitFor(() => expect(mocks.refreshBrowserInstances).toHaveBeenCalledWith(true))
    mocks.useBrowserInstances.mockReturnValue(emptyBrowserState())
    view.rerender(<BrowserInstancesPanel />)
    expect(screen.getByText('YTray.closing')).toBeVisible()
    expect(screen.getByText(instance.name)).toBeVisible()
    mocks.useBrowserInstances.mockReturnValue({ ...emptyBrowserState(), history: [item] })
    view.rerender(<BrowserInstancesPanel />)
    expect(screen.queryByText('YTray.closing')).not.toBeInTheDocument()
    expect(screen.getByLabelText('BrowserInstances.restore')).toBeEnabled()
  })

  it('hides history errors only while YTray is reconnecting', async () => {
    mocks.isMemfit.mockReturnValue(true)
    const running = { state: 'running', canInstall: true } as const
    const reconnecting = { ...running, reconnecting: true }
    mocks.getYTrayStatus.mockResolvedValueOnce(reconnecting).mockResolvedValue(running)
    mocks.useBrowserInstances.mockReturnValue({ ...emptyBrowserState(), historyError: 'list_history timed out' })
    render(<BrowserInstancesPanel />)
    expect(await screen.findByText('YTray.reconnecting')).toBeVisible()
    expect(screen.queryByText('YTray.historyUnavailable')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'BrowserInstances.refresh' }))
    expect(await screen.findByText('YTray.historyUnavailable')).toBeVisible()
    expect(screen.getByText('YTray.running')).toBeVisible()
  })

  it('shows history read errors alongside online browsers while YTray is running', async () => {
    mocks.isMemfit.mockReturnValue(true)
    mocks.getYTrayStatus.mockResolvedValue({ state: 'running', canInstall: true })
    const state = { ...emptyBrowserState(), instances: [baseInstance({ id: 'device', online: true })] }
    mocks.useBrowserInstances.mockReturnValue({ ...state, historyError: 'list_history timed out' })
    const view = render(<BrowserInstancesPanel />)
    expect(await screen.findByText('YTray.historyUnavailable')).toBeVisible()
    expect(screen.getByText('Browser device')).toBeVisible()
    mocks.useBrowserInstances.mockReturnValue(state)
    view.rerender(<BrowserInstancesPanel />)
    expect(screen.queryByText('YTray.historyUnavailable')).not.toBeInTheDocument()
  })

  it('shows the Browser Bridge error and retries', async () => {
    mocks.useBrowserInstances.mockReturnValue({
      instances: [],
      history: [],
      pending: [],
      loading: false,
      error: 'unavailable',
      historyError: '',
      autoApprovalErrors: {},
    })
    render(<BrowserInstancesPanel />)
    expect(screen.getByText('BrowserInstances.bridgeUnavailable')).toBeInTheDocument()
    expect(screen.getByText('unavailable')).toBeInTheDocument()
    fireEvent.click(screen.getByText('BrowserInstances.retry'))
    expect(mocks.refreshBrowserInstances).toHaveBeenCalled()
  })

  it('opens the guide from connection help', () => {
    mocks.useBrowserInstances.mockReturnValue({
      instances: [],
      history: [],
      pending: [],
      loading: false,
      error: '',
      historyError: '',
      autoApprovalErrors: {},
    })
    render(<BrowserInstancesPanel />)

    fireEvent.click(screen.getByLabelText('BrowserInstances.connectionHelp'))
    expect(screen.getByRole('dialog')).toHaveTextContent('新手引导手册')
    expect(mocks.requestBrowserExtensionSnapshot).not.toHaveBeenCalled()
  })

  it('toggles pending, online and restorable history sections', () => {
    mocks.useBrowserInstances.mockReturnValue({
      instances: [
        baseInstance({
          id: 'online-1',
          online: true,
          identity: 'A',
          name: 'Online Browser',
          tab: { id: 1, title: 'Current Page', url: 'https://example.test/' },
        }),
        baseInstance({ id: 'offline-pairing', online: false, name: 'Old pairing record' }),
      ],
      history: [historyInstance()],
      pending: [pairingRequest({ id: 'pending-1', code: '654321' })],
      loading: false,
      error: '',
      historyError: '',
      autoApprovalErrors: { 'pending-1': { kind: 'ytray-unavailable' } },
    })
    render(<BrowserInstancesPanel />)

    expect(screen.getByTitle('Current Page')).toBeInTheDocument()
    expect(screen.getByTitle('Current Page').closest('[data-identity="A"]')).toBeInTheDocument()
    expect(screen.getByText(/确认码|verificationCode/)).toBeInTheDocument()
    expect(screen.getByText('BrowserInstances.autoApprovalUnavailable')).toBeInTheDocument()
    expect(screen.getByText('Previous Page')).toBeInTheDocument()
    expect(screen.queryByText('Old pairing record')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /BrowserInstances.others/ }))
    expect(screen.queryByText('Previous Page')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /BrowserInstances.others/ }))
    expect(screen.getByText('Previous Page')).toBeInTheDocument()
    expect(screen.queryByText('Old pairing record')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /BrowserInstances.current/ }))
    expect(screen.queryByTitle('Current Page')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /BrowserInstances.pendingApproval/ }))
    expect(screen.queryByText(/确认码|verificationCode/)).not.toBeInTheDocument()
  })

  it('shows a distinct message when automatic connection is disabled', () => {
    mocks.useBrowserInstances.mockReturnValue({
      instances: [],
      history: [],
      pending: [pairingRequest({ id: 'pending-disabled', code: '111222' })],
      loading: false,
      error: '',
      historyError: '',
      autoApprovalErrors: { 'pending-disabled': { kind: 'disabled' } },
    })
    render(<BrowserInstancesPanel />)

    expect(screen.getByText('BrowserInstances.autoApprovalDisabled')).toBeInTheDocument()
  })

  it('offline instance cards show restore and call YTray history restore', async () => {
    mocks.useBrowserInstances.mockReturnValue({
      ...emptyBrowserState(),
      history: [historyInstance({ id: 'hist-1', name: 'Saved Browser', badge: 'A' })],
    })
    render(<BrowserInstanceCard instance={baseInstance({ id: 'device-1', online: false, name: '浏览器 A' })} />)
    const restore = screen.getByLabelText('BrowserInstances.restore')
    expect(restore).not.toBeDisabled()
    expect(screen.queryByRole('button', { name: 'BrowserInstances.focus' })).not.toBeInTheDocument()
    fireEvent.click(restore)
    await waitFor(() => {
      expect(mocks.restoreBrowserHistory).toHaveBeenCalledWith('hist-1')
      expect(mocks.success).toHaveBeenCalledWith(expect.stringContaining('restoreStarted'))
    })
  })

  it('restores the selected YTray history instance', async () => {
    mocks.useBrowserInstances.mockReturnValue({
      instances: [],
      history: [historyInstance({ name: 'Saved Browser' })],
      pending: [],
      loading: false,
      error: '',
      historyError: '',
      autoApprovalErrors: {},
    })
    render(<BrowserInstancesPanel />)

    expect(screen.getByText('BrowserInstances.statusStopped')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('BrowserInstances.restore'))
    await waitFor(() => {
      expect(mocks.restoreBrowserHistory).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000001')
      expect(mocks.success).toHaveBeenCalledWith(expect.stringContaining('restoreStarted'))
    })
  })

  it('shows failed status on failed history rows', () => {
    mocks.useBrowserInstances.mockReturnValue({
      instances: [],
      history: [historyInstance({ status: 'failed', pageTitle: 'Broken Browser' })],
      pending: [],
      loading: false,
      error: '',
      historyError: '',
      autoApprovalErrors: {},
    })
    render(<BrowserInstancesPanel />)

    expect(screen.getByText('Broken Browser')).toBeInTheDocument()
    expect(screen.getByText('BrowserInstances.statusFailed')).toBeInTheDocument()
  })

  it('keeps history visible but disables restore when YTray exits', () => {
    mocks.useBrowserInstances.mockReturnValue({
      instances: [],
      history: [historyInstance()],
      pending: [],
      loading: false,
      error: '',
      historyError: 'YTray unavailable',
      autoApprovalErrors: {},
    })
    render(<BrowserInstancesPanel />)

    expect(screen.getByText('BrowserInstances.ytrayUnavailable')).toBeInTheDocument()
    expect(screen.getByLabelText('BrowserInstances.restore')).toBeDisabled()
  })

  it('默认展开异步加载的历史实例，并在刷新后保留手动收起状态', () => {
    const state = emptyBrowserState()
    mocks.useBrowserInstances.mockReturnValue(state)
    const view = render(<BrowserInstancesPanel />)
    expect(screen.queryByRole('button', { name: /BrowserInstances.others/ })).not.toBeInTheDocument()

    mocks.useBrowserInstances.mockReturnValue({ ...state, history: [historyInstance()] })
    view.rerender(<BrowserInstancesPanel />)
    const toggle = screen.getByRole('button', { name: /BrowserInstances.others/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Previous Page')).toBeVisible()
    fireEvent.click(toggle)
    view.rerender(<BrowserInstancesPanel />)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Previous Page')).not.toBeInTheDocument()
  })
})
