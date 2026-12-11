import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { failed } from '@/utils/notification'

vi.mock('@/utils/notification', () => ({ failed: vi.fn() }))
vi.mock('@/services/electronBridge', () => ({
  yakitManagedBrowser: {
    list: vi.fn(async () => []),
    listYTrayHistory: vi.fn(async () => []),
    claimYTrayApproval: vi.fn(),
    restoreYTray: vi.fn(),
  },
}))
vi.mock('@/pages/browserExtension/browserExtensionClient', () => ({
  autoApproveYTrayPairings: vi.fn(async (snapshot: unknown) => ({ snapshot, errors: {} })),
  callBrowserExtensionCapability: vi.fn(),
  getBrowserExtensionSnapshot: vi.fn(),
}))

import {
  browserInstanceMentionName,
  formatLastSeen,
  normalizeBrowserInstances,
  onYTrayBrowserConnected,
  readBrowserThumbnail,
  refreshBrowserInstances,
  selectBrowserInstance,
  useBrowserInstances,
  waitForYTrayBrowserConnection,
} from '../browserInstanceStore'
import {
  callBrowserExtensionCapability,
  getBrowserExtensionSnapshot,
  type BrowserExtensionSnapshot,
} from '@/pages/browserExtension/browserExtensionClient'

describe('browser instance presentation', () => {
  it('matches the online YTray instance by ID and stops waiting after the first connection', async () => {
    const id = 'ytray-instance'
    const device = {
      id: 'new-device',
      installationId: 'new-install',
      name: 'Chrome',
      client: 'extension',
      clientVersion: '1',
      origin: 'chrome-extension://test',
      createdAt: 1,
      lastSeenAt: 1,
    }
    const connection = {
      deviceId: device.id,
      installationId: device.installationId,
      client: 'Chrome',
      clientVersion: '1',
      capabilities: [],
      sessionId: 'session',
      connectionId: 'connection',
      connectedAt: 1,
    }
    const snapshot = {
      pending: [],
      devices: [device],
      status: {
        revision: 1,
        running: true,
        connected: true,
        protocolVersion: 3,
        engineIdentityId: 'engine',
        engineInstanceId: 'engine-instance',
        connections: [{ ...connection, managedInstance: { manager: 'yakit' as const, instanceId: id, badge: 'A' } }],
      },
    }
    const connected = vi.fn()
    const stop = onYTrayBrowserConnected(id, connected)
    try {
      vi.mocked(getBrowserExtensionSnapshot).mockResolvedValue(snapshot)
      await refreshBrowserInstances(true)
      expect(connected).not.toHaveBeenCalled()

      vi.mocked(getBrowserExtensionSnapshot).mockResolvedValue({
        ...snapshot,
        status: {
          ...snapshot.status,
          connections: [
            { ...connection, managedInstance: { manager: 'ytray', instanceId: id.toUpperCase(), badge: 'A' } },
          ],
        },
      })
      await refreshBrowserInstances(true)
      await refreshBrowserInstances(true)
      expect(connected).toHaveBeenCalledExactlyOnceWith(device.id)
    } finally {
      stop()
    }
  })

  it('formatLastSeen returns dash for invalid timestamps and formats valid ones', () => {
    expect(formatLastSeen(0)).toBe('-')
    expect(formatLastSeen(Number.NaN)).toBe('-')
    expect(formatLastSeen(1_700_000_000_000)).toMatch(/^\d{4}\/\d{1,2}\/\d{1,2} \d{2}:\d{2}:\d{2}$/)
  })

  it('uses the stable managed-profile identity and does not treat a grant id as a running task', () => {
    const [instance] = normalizeBrowserInstances(
      {
        pending: [],
        devices: [
          {
            id: 'device-a',
            installationId: 'install-a',
            name: 'Chrome Browser',
            client: 'chrome-extension',
            clientVersion: '1.0.0',
            origin: 'chrome-extension://extension-a',
            createdAt: 1,
            lastSeenAt: 2,
          },
        ],
        status: {
          revision: 1,
          running: true,
          connected: true,
          protocolVersion: 3,
          engineIdentityId: 'engine',
          engineInstanceId: 'engine-instance',
          connections: [
            {
              deviceId: 'device-a',
              installationId: 'install-a',
              client: 'Chrome for Testing',
              clientVersion: '152.0.7977.82',
              capabilities: ['browser.tabs'],
              sessionId: 'session',
              connectionId: 'connection',
              grantId: 'legacy-grant',
              connectedAt: 2,
            },
          ],
        },
      },
      {},
      [
        {
          version: 1,
          id: 'profile-a',
          slotHint: 'left',
          name: '管理员',
          status: 'running',
          userDataDir: '/tmp/a',
          extensionPath: '/tmp/extension',
          chromePath: '/tmp/chrome',
          startingUrl: 'https://example.test',
          createdAt: 1,
          updatedAt: 2,
          installationId: 'install-a',
        },
      ],
    )

    expect(instance).toMatchObject({
      identity: 'A',
      name: '管理员',
      client: 'Chrome for Testing',
      clientVersion: '152.0.7977.82',
      online: true,
      running: false,
    })
  })

  it('uses the live ytray badge and never invents a letter for an unmanaged browser', () => {
    const snapshot = {
      pending: [],
      devices: [
        {
          id: 'device-c',
          installationId: 'install-c',
          name: 'Chrome Browser',
          client: 'extension',
          clientVersion: '1.0.0',
          origin: 'chrome-extension://c',
          createdAt: 1,
          lastSeenAt: 2,
        },
        {
          id: 'device-external',
          installationId: 'install-external',
          name: 'External Browser',
          client: 'extension',
          clientVersion: '1.0.0',
          origin: 'chrome-extension://external',
          createdAt: 2,
          lastSeenAt: 3,
        },
      ],
      status: {
        revision: 1,
        running: true,
        connected: true,
        protocolVersion: 3,
        engineIdentityId: 'engine',
        engineInstanceId: 'engine-instance',
        connections: [
          {
            deviceId: 'device-c',
            installationId: 'install-c',
            client: 'extension',
            clientVersion: '1.0.0',
            capabilities: [],
            sessionId: 'session-c',
            connectionId: 'connection-c',
            connectedAt: 3,
            managedInstance: { manager: 'ytray' as const, instanceId: 'ytray-instance-c', badge: 'C' },
          },
        ],
      },
    }
    const instances = normalizeBrowserInstances(snapshot)

    expect(instances.find((item) => item.id === 'device-c')).toMatchObject({
      identity: 'C',
      managedInstanceId: 'ytray-instance-c',
    })
    expect(instances.find((item) => item.id === 'device-external')?.identity).toBeUndefined()
    expect(browserInstanceMentionName(instances.find((item) => item.id === 'device-c')!)).toBe('C')
  })

  it('keeps ytray identity and instance id after the connection drops', () => {
    const online = normalizeBrowserInstances({
      pending: [],
      devices: [
        {
          id: 'device-a',
          installationId: 'install-a',
          name: '浏览器 A',
          client: 'Microsoft Edge',
          clientVersion: '158',
          origin: 'chrome-extension://a',
          createdAt: 1,
          lastSeenAt: 2,
        },
      ],
      status: {
        revision: 1,
        running: true,
        connected: true,
        protocolVersion: 3,
        engineIdentityId: 'engine',
        engineInstanceId: 'engine-instance',
        connections: [
          {
            deviceId: 'device-a',
            installationId: 'install-a',
            client: 'Microsoft Edge',
            clientVersion: '158',
            capabilities: [],
            sessionId: 'session-a',
            connectionId: 'connection-a',
            connectedAt: 3,
            managedInstance: {
              manager: 'ytray',
              instanceId: '00000000-0000-4000-8000-000000000001',
              badge: 'A',
            },
          },
        ],
      },
    })
    const offline = normalizeBrowserInstances(
      {
        pending: [],
        devices: [
          {
            id: 'device-a',
            installationId: 'install-a',
            name: '浏览器 A',
            client: 'Microsoft Edge',
            clientVersion: '158',
            origin: 'chrome-extension://a',
            createdAt: 1,
            lastSeenAt: 2,
          },
        ],
        status: {
          revision: 2,
          running: true,
          connected: true,
          protocolVersion: 3,
          engineIdentityId: 'engine',
          engineInstanceId: 'engine-instance',
          connections: [],
        },
      },
      {},
      [],
      online,
    )
    expect(offline[0]).toMatchObject({
      online: false,
      identity: 'A',
      managedInstanceId: '00000000-0000-4000-8000-000000000001',
    })
  })

  it('does not request a thumbnail for a background tab', async () => {
    await expect(
      readBrowserThumbnail({
        id: 'device-a',
        installationId: 'install-a',
        name: 'Browser A',
        client: 'extension',
        clientVersion: '1',
        origin: 'chrome-extension://a',
        createdAt: 1,
        lastSeenAt: 2,
        online: true,
        running: false,
        tab: { id: 1, title: 'Background tab', url: 'https://example.test', active: false },
        connection: {
          deviceId: 'device-a',
          installationId: 'install-a',
          client: 'extension',
          clientVersion: '1',
          capabilities: ['browser.thumbnail'],
          sessionId: 'session-a',
          connectionId: 'connection-a',
          connectedAt: 2,
        },
      }),
    ).resolves.toBeUndefined()
    expect(callBrowserExtensionCapability).not.toHaveBeenCalled()
  })

  it('exposes the engine Browser Bridge startup error', async () => {
    vi.mocked(getBrowserExtensionSnapshot).mockResolvedValue({
      pending: [],
      devices: [],
      status: {
        revision: 1,
        running: false,
        connected: false,
        lastError: 'listen tcp 127.0.0.1:64333: bind: address already in use',
        protocolVersion: 3,
        engineIdentityId: 'engine',
        engineInstanceId: 'engine-instance',
        connections: [],
      },
    })
    const hook = renderHook(useBrowserInstances)
    try {
      await act(async () => {})
      expect(hook.result.current.error).toContain('address already in use')
    } finally {
      hook.unmount()
    }
  })

  it('publishes pairing and fast previews while a slow preview spans polling rounds, and ignores disconnected results', async () => {
    vi.useFakeTimers()
    const devices = ['slow', 'fast'].map((id) => ({
      id,
      installationId: id,
      name: id,
      client: 'extension',
      clientVersion: '1',
      origin: 'chrome-extension://test',
      createdAt: 1,
      lastSeenAt: 2,
    }))
    const connections = devices.map((device) => ({
      deviceId: device.id,
      installationId: device.id,
      client: 'extension',
      clientVersion: '1',
      capabilities: ['browser.tabs'],
      sessionId: device.id,
      connectionId: device.id,
      connectedAt: 2,
    }))
    const snapshot = {
      devices,
      pending: [],
      status: {
        revision: 1,
        running: true,
        connected: true,
        protocolVersion: 3,
        engineIdentityId: 'engine',
        engineInstanceId: 'engine-instance',
        connections,
      },
    }
    vi.mocked(getBrowserExtensionSnapshot).mockResolvedValue(snapshot)
    let resolveSlow!: (value: unknown[]) => void
    vi.mocked(callBrowserExtensionCapability).mockImplementation(async (id) =>
      id === 'slow'
        ? new Promise((resolve) => {
            resolveSlow = resolve
          })
        : [{ id: 1, title: 'Fast', url: 'https://fast.test', active: true }],
    )
    const hook = renderHook(useBrowserInstances)
    try {
      await act(async () => {})
      expect(hook.result.current.loading).toBe(false)
      expect(hook.result.current.instances).toHaveLength(2)
      expect(hook.result.current.instances.find((item) => item.id === 'fast')?.tab?.title).toBe('Fast')
      const pending = [
        {
          id: 'pair-new',
          installationId: 'new-install',
          extensionId: 'extension',
          client: 'extension',
          clientVersion: '1',
          origin: 'chrome-extension://test',
          code: '123456',
          createdAt: 1,
          expiresAt: 60_000,
        },
      ]
      vi.mocked(getBrowserExtensionSnapshot).mockResolvedValue({ ...snapshot, pending })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
      })
      expect(hook.result.current.pending).toEqual(pending)
      expect(vi.mocked(callBrowserExtensionCapability).mock.calls.filter(([id]) => id === 'slow')).toHaveLength(1)
      await act(async () => {
        resolveSlow([{ id: 2, title: 'Slow', url: 'https://slow.test' }])
      })
      expect(hook.result.current.instances.find((item) => item.id === 'slow')?.tab?.title).toBe('Slow')
      await act(async () => {
        await refreshBrowserInstances(true)
      })
      vi.mocked(getBrowserExtensionSnapshot).mockResolvedValue({
        ...snapshot,
        status: { ...snapshot.status, connections: [] },
      })
      await act(async () => {
        await refreshBrowserInstances(true)
      })
      await act(async () => {
        resolveSlow([{ id: 3, title: 'Stale', url: 'https://stale.test' }])
      })
      expect(hook.result.current.instances.find((item) => item.id === 'slow')).toMatchObject({
        online: false,
        tab: { title: 'Slow' },
      })
    } finally {
      hook.unmount()
      vi.useRealTimers()
    }
  })
})

describe('waiting for a YTray browser connection', () => {
  const snapshot = (restored: boolean): BrowserExtensionSnapshot => {
    const devices = ['existing', 'restored'].map((id) => ({
      id,
      installationId: id,
      name: id,
      client: 'Chrome',
      clientVersion: '1',
      origin: 'chrome-extension://test',
      createdAt: 1,
      lastSeenAt: 1,
    }))
    return {
      pending: [],
      devices,
      status: {
        revision: 1,
        running: true,
        connected: true,
        protocolVersion: 3,
        engineIdentityId: 'engine',
        engineInstanceId: 'engine-instance',
        connections: (restored ? devices : devices.slice(0, 1)).map((device) => ({
          deviceId: device.id,
          installationId: device.installationId,
          client: 'Chrome',
          clientVersion: '1',
          capabilities: [],
          sessionId: 'session',
          connectionId: device.id,
          connectedAt: 1,
          managedInstance: { manager: 'ytray', instanceId: device.id + '-instance', badge: 'A' },
        })),
      },
    }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(failed).mockClear()
    vi.mocked(getBrowserExtensionSnapshot).mockResolvedValue(snapshot(false))
  })

  afterEach(async () => {
    await act(async () => vi.advanceTimersByTimeAsync(45_000))
    vi.useRealTimers()
  })

  it('keeps polling after the sidebar unmounts and selects the matching browser', async () => {
    const sidebar = renderHook(() => useBrowserInstances())
    await act(async () => refreshBrowserInstances(true))
    act(() => selectBrowserInstance('existing'))
    await act(async () => waitForYTrayBrowserConnection('restored-instance'))
    expect(sidebar.result.current).toMatchObject({ selectedId: 'existing', connectingId: 'restored-instance' })
    sidebar.unmount()

    vi.mocked(getBrowserExtensionSnapshot).mockResolvedValue(snapshot(true))
    await act(async () => vi.advanceTimersByTimeAsync(5_000))

    const reopened = renderHook(() => useBrowserInstances(false))
    expect(reopened.result.current).toMatchObject({ selectedId: 'restored', connectingId: undefined })
    await act(async () => vi.advanceTimersByTimeAsync(45_000))
    expect(failed).not.toHaveBeenCalled()
  })

  it('times out at the original deadline even with no mounted sidebar', async () => {
    const sidebar = renderHook(() => useBrowserInstances())
    await act(async () => refreshBrowserInstances(true))
    await act(async () => waitForYTrayBrowserConnection('restored-instance'))
    expect(sidebar.result.current.connectingId).toBe('restored-instance')
    sidebar.unmount()

    await act(async () => vi.advanceTimersByTimeAsync(44_999))
    expect(failed).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTimeAsync(1))

    expect(failed).toHaveBeenCalledExactlyOnceWith('YTray.connectionTimedOut')
    expect(renderHook(() => useBrowserInstances(false)).result.current.connectingId).toBeUndefined()
  })

  it('lets a manual selection replace the pending automatic selection', async () => {
    const observer = renderHook(() => useBrowserInstances(false))
    await act(async () => refreshBrowserInstances(true))
    await act(async () => waitForYTrayBrowserConnection('restored-instance'))
    act(() => selectBrowserInstance('existing'))

    vi.mocked(getBrowserExtensionSnapshot).mockResolvedValue(snapshot(true))
    await act(async () => refreshBrowserInstances(true))
    await act(async () => vi.advanceTimersByTimeAsync(45_000))

    expect(observer.result.current).toMatchObject({ selectedId: 'existing', connectingId: undefined })
    expect(failed).not.toHaveBeenCalled()
  })
})
