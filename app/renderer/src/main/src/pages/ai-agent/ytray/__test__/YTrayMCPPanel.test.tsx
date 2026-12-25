import type React from 'react'
import type * as Ahooks from 'ahooks'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SystemInfo } from '@/constants/hardware'
import { getLocalValue, setLocalValue } from '@/utils/kv'
import type { MCPServer } from '../../type/aiMCP'
import type * as YTraySetupModule from '../YTraySetup'
import { YTrayMCPPanel } from '../YTrayMCPPanel'

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  getStatus: vi.fn(),
  setEnabled: vi.fn(),
  getConfiguration: vi.fn(),
  addMcp: vi.fn(),
  updateMcp: vi.fn(),
  getMcpServers: vi.fn(),
  notifyFailure: vi.fn(),
  refreshStatus: vi.fn(),
  mutateStatus: vi.fn(),
}))

vi.mock('@/constants/hardware', () => ({ SystemInfo: { mode: 'local' } }))
vi.mock('@/utils/kv', () => ({ getLocalValue: vi.fn(), setLocalValue: vi.fn() }))
vi.mock('ahooks', async (importOriginal) => ({
  ...(await importOriginal<typeof Ahooks>()),
  useInViewport: () => [true],
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('@/services/electronBridge', () => ({
  yakitManagedBrowser: {
    getYTrayStatus: mocks.getStatus,
    setYTrayMcpEnabled: mocks.setEnabled,
    getYTrayMcpConfiguration: mocks.getConfiguration,
  },
}))
vi.mock('@/utils/notification', () => ({ failed: mocks.notifyFailure }))
vi.mock('@/components/yakitUI/YakitSelect/YakitSelect', () => ({ YakitSelect: () => null }))
vi.mock('../../aiMCP/utils', () => ({
  grpcAddMCPServer: mocks.addMcp,
  grpcGetAllMCPServers: mocks.getMcpServers,
  grpcUpdateMCPServer: mocks.updateMcp,
}))
vi.mock('../YTraySetup', () => ({
  useYTrayStatus: (enabled = true) => ({
    data: enabled ? mocks.status() : undefined,
    setMcpEnabled: mocks.setEnabled,
    refresh: mocks.refreshStatus,
    mutate: mocks.mutateStatus,
  }),
}))
vi.mock('@/components/yakitUI/YakitPopover/YakitPopover', () => ({
  YakitPopover: ({ children, content }: { children: React.ReactNode; content: React.ReactNode }) => (
    <>
      {children}
      {content}
    </>
  ),
}))
vi.mock('@/components/yakitUI/YakitSwitch/YakitSwitch', () => ({
  YakitSwitch: (props: {
    'aria-label': string
    checked: boolean
    disabled?: boolean
    onChange: (checked: boolean) => void
  }) => (
    <button
      role="switch"
      aria-label={props['aria-label']}
      aria-checked={props.checked}
      disabled={props.disabled}
      onClick={() => props.onChange(!props.checked)}
    />
  ),
}))

describe('Memfit YTray MCP controls', () => {
  const services: YTrayMcpService[] = [
    { id: 'instances', enabled: true, ready: true },
    { id: 'browser', enabled: false, ready: false },
    { id: 'computer', enabled: false, ready: false },
  ]
  const configuration = (url: string) =>
    JSON.stringify({
      mcpServers: { 'ytray-browser': { type: 'http', url, headers: { Authorization: 'Bearer test' } } },
    })

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getStatus.mockReset()
    SystemInfo.mode = 'local'
    mocks.status.mockReturnValue({ state: 'running', services })
    mocks.setEnabled.mockResolvedValue(
      services.map((item) => (item.id === 'browser' ? { ...item, enabled: true, ready: true } : item)),
    )
    mocks.getConfiguration.mockResolvedValue(configuration('http://127.0.0.1:51374/browser/mcp'))
    mocks.getMcpServers.mockResolvedValue({ MCPServers: [] })
    mocks.addMcp.mockResolvedValue({ Ok: true })
  })

  it('仅在浏览器实例面板出现本机 YTray 服务行时引导，完成后不再展示', async () => {
    vi.mocked(getLocalValue).mockResolvedValue(undefined)
    const view = render(<YTrayMCPPanel />)
    expect(getLocalValue).not.toHaveBeenCalled()
    mocks.status.mockReturnValue({ state: 'running', services: [] })
    view.rerender(<YTrayMCPPanel showGuide />)
    expect(getLocalValue).not.toHaveBeenCalled()
    mocks.status.mockReturnValue({ state: 'running', services })
    view.rerender(<YTrayMCPPanel showGuide />)
    expect(await screen.findByText('YTray.localYTrayGuideContent')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.iKnow' }))
    expect(setLocalValue).toHaveBeenCalledExactlyOnceWith('ai-local-ytray-guide-seen', true)
    expect(mocks.setEnabled).not.toHaveBeenCalled()
    view.unmount()
    vi.mocked(getLocalValue).mockResolvedValue(true)
    await act(async () => {
      render(<YTrayMCPPanel showGuide />)
    })
    expect(getLocalValue).toHaveBeenLastCalledWith('ai-local-ytray-guide-seen')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('discovers three switches and connects a newly started service to the local engine', async () => {
    const refresh = vi.fn(async () => {})
    render(<YTrayMCPPanel onRefresh={refresh} />)

    expect(screen.getByRole('region', { name: 'YTray.localYTray' })).toBeVisible()
    expect(screen.getByText('YTray.mcpOn')).toBeVisible()
    expect(screen.getByText('1')).toBeVisible()
    expect(screen.getByText('2')).toBeVisible()
    expect(screen.getAllByRole('switch')).toHaveLength(3)
    expect(screen.getByRole('switch', { name: 'YTray.mcpInstances' })).toBeChecked()
    fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpBrowser' }))
    await waitFor(() =>
      expect(mocks.addMcp).toHaveBeenCalledWith(
        expect.objectContaining({
          Name: 'ytray-browser',
          URL: 'http://127.0.0.1:51374/browser/mcp',
          Headers: [{ Key: 'authorization', Value: 'Bearer test' }],
        }),
        true,
      ),
    )
    expect(mocks.setEnabled).toHaveBeenCalledWith('browser', true)
    expect(refresh).toHaveBeenCalledOnce()
  })

  it.each(['recovers', 'stays stopped'])('keeps the toolbar during failed polls until YTray %s', async (outcome) => {
    const { useYTrayStatus, YTraySetup } = await vi.importActual<typeof YTraySetupModule>('../YTraySetup')
    const running = {
      state: 'running',
      services,
      canInstall: true,
      runtimes: [{ id: 'chrome', name: 'Chrome' }],
    }
    const updated = services.map((item) => (item.id === 'browser' ? { ...item, enabled: true, ready: true } : item))
    mocks.setEnabled.mockResolvedValueOnce(updated)
    mocks.getStatus.mockResolvedValueOnce(running).mockResolvedValue({ state: 'stopped', canInstall: true })
    const Panel = () => {
      const status = useYTrayStatus()
      if (!status.data) return null
      return (
        <>
          <YTraySetup status={status.data} onLaunch={vi.fn()} onRefresh={status.refresh} />
          {status.data.state === 'running' && <YTrayMCPPanel status={status} />}
        </>
      )
    }
    vi.useFakeTimers()
    try {
      await act(async () => {
        render(<Panel />)
      })
      const launch = screen.getByRole('button', { name: 'YTray.launchBrowser' })
      const toggle = screen.getByRole('switch', { name: 'YTray.mcpBrowser' })
      await act(async () => {
        fireEvent.click(toggle)
      })
      for (let i = 0; i < 4; i++) {
        await act(async () => vi.advanceTimersByTimeAsync(2500))
        expect(screen.queryByRole('button', { name: 'YTray.start' })).not.toBeInTheDocument()
        expect(screen.getByRole('status')).toHaveTextContent('YTray.reconnecting')
        expect(launch).toBeDisabled()
        expect(toggle).toBeDisabled()
      }
      expect(mocks.getStatus.mock.calls.length).toBeGreaterThanOrEqual(6)
      if (outcome === 'recovers') {
        mocks.getStatus.mockResolvedValue({ ...running, services: updated })
        await act(async () => vi.advanceTimersByTimeAsync(2500))
        expect(launch).toBeEnabled()
        expect(toggle).toBeChecked()
        expect(toggle).toBeEnabled()
      } else {
        await act(async () => vi.advanceTimersByTimeAsync(20_000))
        expect(screen.getByRole('button', { name: 'YTray.start' })).toBeEnabled()
        expect(toggle).not.toBeInTheDocument()
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the browser switch mounted when the toggle response has no service snapshot', async () => {
    const status = {
      data: { state: 'running' as const, canInstall: true, services },
      setMcpEnabled: mocks.setEnabled,
      refresh: mocks.refreshStatus,
      mutate: mocks.mutateStatus,
    }
    mocks.setEnabled.mockResolvedValueOnce([])
    const view = render(<YTrayMCPPanel status={status} />)
    const toggle = screen.getByRole('switch', { name: 'YTray.mcpBrowser' })
    fireEvent.click(toggle)
    await waitFor(() => expect(mocks.refreshStatus).toHaveBeenCalledOnce())
    const update = mocks.mutateStatus.mock.calls[0]?.[0]
    if (update) status.data = update(status.data)
    view.rerender(<YTrayMCPPanel status={status} />)
    expect(toggle).toBeInTheDocument()
    expect(toggle).toBeEnabled()
  })

  it('resumes polling and releases the switch if changing the service fails', async () => {
    mocks.setEnabled.mockRejectedValueOnce(new Error('toggle failed'))
    render(<YTrayMCPPanel />)
    const toggle = screen.getByRole('switch', { name: 'YTray.mcpBrowser' })
    fireEvent.click(toggle)
    await waitFor(() => expect(mocks.refreshStatus).toHaveBeenCalledOnce())
    expect(toggle).toBeEnabled()
    expect(mocks.notifyFailure).toHaveBeenCalledOnce()
  })

  it('uses the supplied YTray status without starting another status request', async () => {
    const status = {
      data: { state: 'running' as const, canInstall: true, services },
      setMcpEnabled: mocks.setEnabled,
      refresh: mocks.refreshStatus,
      mutate: mocks.mutateStatus,
    }
    render(<YTrayMCPPanel status={status} />)

    expect(screen.getByRole('switch', { name: 'YTray.mcpInstances' })).toBeChecked()
    fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpBrowser' }))
    await waitFor(() => expect(mocks.refreshStatus).toHaveBeenCalled())
    expect(mocks.mutateStatus).toHaveBeenCalled()
    expect(mocks.addMcp).toHaveBeenCalled()
    expect(mocks.status).not.toHaveBeenCalled()
  })

  it.each([
    { name: 'an empty list', nextServices: [] },
    { name: 'no list', nextServices: undefined },
  ])('clears remembered services when a running poll returns $name', ({ nextServices }) => {
    const { rerender } = render(<YTrayMCPPanel />)
    expect(screen.getAllByRole('switch')).toHaveLength(3)

    mocks.status.mockReturnValue({ state: 'running', services: nextServices })
    rerender(<YTrayMCPPanel />)
    expect(screen.queryAllByRole('switch')).toHaveLength(0)

    mocks.status.mockReturnValue({ state: 'stopped' })
    rerender(<YTrayMCPPanel />)
    expect(screen.queryAllByRole('switch')).toHaveLength(0)
  })

  it.each(['resolve', 'reject'])('does not refresh or update shared status after unmount on %s', async (outcome) => {
    let resolveRequest!: (value: YTrayMcpService[]) => void
    let rejectRequest!: (error: Error) => void
    mocks.setEnabled.mockReturnValue(
      new Promise<YTrayMcpService[]>((resolve, reject) => {
        resolveRequest = resolve
        rejectRequest = reject
      }),
    )
    const status = {
      data: { state: 'running' as const, canInstall: true, services },
      setMcpEnabled: mocks.setEnabled,
      refresh: mocks.refreshStatus,
      mutate: mocks.mutateStatus,
    }
    const { unmount } = render(<YTrayMCPPanel status={status} />)
    await waitFor(() => expect(mocks.getMcpServers).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpBrowser' }))
    unmount()
    mocks.getMcpServers.mockClear()

    await act(async () => {
      if (outcome === 'resolve') resolveRequest([{ id: 'browser', enabled: true, ready: true }])
      else rejectRequest(new Error('request failed'))
    })
    expect(mocks.mutateStatus).not.toHaveBeenCalled()
    expect(mocks.refreshStatus).not.toHaveBeenCalled()
    expect(mocks.getMcpServers).not.toHaveBeenCalled()
    expect(mocks.addMcp).not.toHaveBeenCalled()
    if (outcome === 'reject') expect(mocks.notifyFailure).toHaveBeenCalledWith('YTray.actionFailed')
  })

  it.each([
    { name: 'stops', status: { state: 'stopped' } },
    { name: 'loses its service list', status: { state: 'running', services: [] } },
  ])('discards an old operation when YTray $name before it completes', async ({ status }) => {
    let resolveRequest!: (value: YTrayMcpService[]) => void
    mocks.setEnabled.mockReturnValue(
      new Promise<YTrayMcpService[]>((resolve) => {
        resolveRequest = resolve
      }),
    )
    const { rerender } = render(<YTrayMCPPanel />)
    await waitFor(() => expect(mocks.getMcpServers).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpBrowser' }))
    mocks.status.mockReturnValue(status)
    rerender(<YTrayMCPPanel />)
    mocks.status.mockReturnValue({ state: 'running', services })
    rerender(<YTrayMCPPanel />)
    await act(async () => {})
    mocks.getMcpServers.mockClear()

    await act(async () => resolveRequest([{ id: 'browser', enabled: true, ready: true }]))
    expect(mocks.mutateStatus).not.toHaveBeenCalled()
    expect(mocks.refreshStatus).not.toHaveBeenCalled()
    expect(mocks.getMcpServers).not.toHaveBeenCalled()
    expect(mocks.addMcp).not.toHaveBeenCalled()
    expect(screen.getByRole('switch', { name: 'YTray.mcpBrowser' })).toBeEnabled()
  })

  it.each(['resolve', 'reject'])(
    'releases an invalidated operation without letting its %s affect the next one',
    async (outcome) => {
      let resolveOld!: (value: YTrayMcpService[]) => void
      let rejectOld!: (error: Error) => void
      let resolveNew!: (value: YTrayMcpService[]) => void
      mocks.setEnabled
        .mockReturnValueOnce(
          new Promise<YTrayMcpService[]>((resolve, reject) => {
            resolveOld = resolve
            rejectOld = reject
          }),
        )
        .mockReturnValueOnce(new Promise<YTrayMcpService[]>((resolve) => (resolveNew = resolve)))
      const { rerender } = render(<YTrayMCPPanel />)
      fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpBrowser' }))
      mocks.status.mockReturnValue({ state: 'stopped' })
      rerender(<YTrayMCPPanel />)
      mocks.status.mockReturnValue({ state: 'running', services })
      rerender(<YTrayMCPPanel />)

      expect(screen.getByRole('switch', { name: 'YTray.mcpComputer' })).toBeEnabled()
      fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpComputer' }))
      expect(mocks.setEnabled).toHaveBeenCalledTimes(2)
      await act(async () => {
        if (outcome === 'resolve') resolveOld(services)
        else rejectOld(new Error('old request failed'))
      })
      expect(screen.getByRole('switch', { name: 'YTray.mcpComputer' })).toBeDisabled()
      expect(mocks.notifyFailure).not.toHaveBeenCalled()
      await act(async () => resolveNew(services))
      expect(screen.getByRole('switch', { name: 'YTray.mcpComputer' })).toBeEnabled()
    },
  )

  it('continues automatic connection when a status poll only reorders services', async () => {
    let resolveRequest!: (value: YTrayMcpService[]) => void
    mocks.setEnabled.mockReturnValue(new Promise<YTrayMcpService[]>((resolve) => (resolveRequest = resolve)))
    const { rerender } = render(<YTrayMCPPanel />)
    fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpBrowser' }))
    mocks.status.mockReturnValue({ state: 'running', services: [...services].reverse() })
    rerender(<YTrayMCPPanel />)

    await act(async () =>
      resolveRequest(services.map((item) => (item.id === 'browser' ? { ...item, ready: true } : item))),
    )
    await waitFor(() => expect(mocks.addMcp).toHaveBeenCalledTimes(1))
  })

  it('does not continue connecting after the panel unmounts', async () => {
    let resolveConfiguration!: (value: string) => void
    mocks.getConfiguration.mockReturnValue(
      new Promise<string>((resolve) => {
        resolveConfiguration = resolve
      }),
    )
    mocks.status.mockReturnValue({ state: 'running', services: [{ id: 'browser', enabled: true, ready: true }] })
    const refresh = vi.fn(async () => {})
    const { unmount } = render(<YTrayMCPPanel onRefresh={refresh} />)
    await waitFor(() => expect(mocks.getMcpServers).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'YTray.connectMcp' }))
    expect(mocks.getConfiguration).toHaveBeenCalledWith('browser')
    unmount()
    mocks.getMcpServers.mockClear()

    await act(async () => resolveConfiguration(configuration('http://127.0.0.1:51374/browser/mcp')))
    expect(mocks.getMcpServers).not.toHaveBeenCalled()
    expect(mocks.addMcp).not.toHaveBeenCalled()
    expect(mocks.refreshStatus).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('shows the current non-running status while retaining disabled switch positions', () => {
    const { rerender } = render(<YTrayMCPPanel onRefresh={async () => {}} />)
    expect(screen.getByRole('region', { name: 'YTray.localYTray' })).toBeVisible()

    for (const [state, label] of [
      ['stopped', 'YTray.stopped'],
      ['downloading', 'YTray.downloading'],
    ]) {
      mocks.status.mockReturnValue({ state, canInstall: true, progress: 43 })
      rerender(<YTrayMCPPanel onRefresh={async () => {}} />)
      const region = screen.getByRole('region', { name: 'YTray.localYTray' })
      expect(region).toBeVisible()
      expect(within(screen.getByRole('button', { expanded: false })).getByText(label)).toBeVisible()
      expect(within(region).getAllByText(label)).toHaveLength(5)
      expect(screen.queryByText('YTray.running')).not.toBeInTheDocument()
      expect(screen.queryByText('YTray.mcpStarting')).not.toBeInTheDocument()
      expect(screen.queryByText('YTray.mcpOn')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'YTray.connectMcp' })).not.toBeInTheDocument()
      expect(screen.getByRole('switch', { name: 'YTray.mcpInstances' })).toBeChecked()
      expect(screen.getByRole('switch', { name: 'YTray.mcpInstances' })).toBeDisabled()
      expect(screen.getByRole('switch', { name: 'YTray.mcpBrowser' })).not.toBeChecked()
      expect(screen.getByRole('switch', { name: 'YTray.mcpBrowser' })).toBeDisabled()
      fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpBrowser' }))
      expect(mocks.setEnabled).not.toHaveBeenCalled()
    }

    mocks.status.mockReturnValue({ state: 'running', services })
    rerender(<YTrayMCPPanel onRefresh={async () => {}} />)
    expect(screen.getByText('YTray.running')).toBeVisible()
    expect(screen.getByText('YTray.mcpOn')).toBeVisible()
    expect(screen.getByRole('switch', { name: 'YTray.mcpInstances' })).toBeEnabled()

    mocks.status.mockReturnValue({ state: 'missing', canInstall: true })
    rerender(<YTrayMCPPanel onRefresh={async () => {}} />)
    expect(screen.queryByRole('region', { name: 'YTray.localYTray' })).not.toBeInTheDocument()
  })

  it('counts an enabling service as on in the summary while the row says starting', () => {
    mocks.status.mockReturnValue({ state: 'running', services: [{ id: 'browser', enabled: true, ready: false }] })
    render(<YTrayMCPPanel onRefresh={async () => {}} />)

    expect(screen.getByText('YTray.mcpOn')).toBeVisible()
    expect(screen.getByText('1')).toBeVisible()
    expect(screen.getByText('0')).toBeVisible()
    expect(screen.getByText('YTray.mcpStarting')).toBeVisible()
    expect(screen.queryByText('YTray.running')).not.toBeInTheDocument()
  })

  it('accepts a service snapshot from a non-running poll without enabling controls', () => {
    const { rerender } = render(<YTrayMCPPanel onRefresh={async () => {}} />)
    mocks.status.mockReturnValue({
      state: 'stopped',
      canInstall: true,
      services: services.map((item) => (item.id === 'browser' ? { ...item, enabled: true, ready: true } : item)),
    })
    rerender(<YTrayMCPPanel onRefresh={async () => {}} />)

    expect(screen.getByRole('switch', { name: 'YTray.mcpBrowser' })).toBeChecked()
    expect(screen.getByRole('switch', { name: 'YTray.mcpBrowser' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'YTray.connectMcp' })).not.toBeInTheDocument()
  })

  it('keeps the YTray service switch available with a remote engine without forwarding credentials', async () => {
    SystemInfo.mode = 'remote'
    render(<YTrayMCPPanel onRefresh={async () => {}} />)
    fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpBrowser' }))

    await waitFor(() => expect(mocks.refreshStatus).toHaveBeenCalledOnce())
    expect(mocks.setEnabled).toHaveBeenCalledWith('browser', true)
    expect(mocks.getConfiguration).not.toHaveBeenCalled()
    expect(mocks.addMcp).not.toHaveBeenCalled()
  })

  const connectedServer = (url: string): MCPServer => ({
    ID: 23,
    Name: 'ytray-browser',
    Type: 'streamable_http',
    URL: url,
    Enable: true,
    ErrorMsg: '',
    Command: '',
    Envs: [],
    Headers: [{ Key: 'Authorization', Value: 'Bearer test' }],
    Tools: [],
  })

  it.each(['stopped', 'removed'])('discards a replacement confirmation when the service is %s', async (change) => {
    const old = { ...connectedServer('http://127.0.0.1:51370/mcp'), Headers: [] }
    const runningServices: YTrayMcpService[] = [{ id: 'browser', enabled: true, ready: true }]
    mocks.status.mockReturnValue({ state: 'running', services: runningServices })
    mocks.getMcpServers.mockResolvedValue({ MCPServers: [old] })
    const { rerender } = render(<YTrayMCPPanel />)
    fireEvent.click(screen.getByRole('button', { name: 'YTray.connectMcp' }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByText(old.URL)).toBeVisible())

    mocks.status.mockReturnValue(change === 'stopped' ? { state: 'stopped' } : { state: 'running', services: [] })
    rerender(<YTrayMCPPanel />)
    mocks.status.mockReturnValue({ state: 'running', services: runningServices })
    rerender(<YTrayMCPPanel />)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('shows a connect action for an old YTray port and updates the existing row when clicked', async () => {
    const old = connectedServer('http://127.0.0.1:51370/browser/mcp')
    const url = 'http://127.0.0.1:51374/browser/mcp'
    const refresh = vi.fn(async () => {})
    mocks.status.mockReturnValue({ state: 'running', services: [{ id: 'browser', enabled: true, ready: true }] })
    mocks.getMcpServers.mockResolvedValue({ MCPServers: [old] })
    mocks.updateMcp.mockImplementation(async () => {
      mocks.getMcpServers.mockResolvedValue({ MCPServers: [connectedServer(url)] })
      return { Ok: true }
    })
    render(<YTrayMCPPanel onRefresh={refresh} />)

    await waitFor(() => expect(mocks.getConfiguration).toHaveBeenCalledWith('browser'))
    expect(screen.queryByText('YTray.mcpConnected')).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'YTray.connectMcp' }))

    await waitFor(() =>
      expect(mocks.updateMcp).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ ID: old.ID, Name: old.Name, URL: url }),
        true,
      ),
    )
    expect(await screen.findByText('YTray.mcpConnected')).toBeVisible()
    expect(refresh).toHaveBeenCalledOnce()
    expect(mocks.addMcp).not.toHaveBeenCalled()
  })

  it('preserves an unrelated same-name entry when asked to reconnect', async () => {
    const remote = connectedServer('https://mcp.example.test/browser/mcp')
    mocks.status.mockReturnValue({ state: 'running', services: [{ id: 'browser', enabled: true, ready: true }] })
    mocks.getMcpServers.mockResolvedValue({ MCPServers: [remote] })
    render(<YTrayMCPPanel onRefresh={async () => {}} />)

    fireEvent.click(screen.getByRole('button', { name: 'YTray.connectMcp' }))

    await waitFor(() => expect(mocks.notifyFailure).toHaveBeenCalledWith('YTray.actionFailed'))
    expect(mocks.updateMcp).not.toHaveBeenCalled()
    expect(mocks.addMcp).not.toHaveBeenCalled()
  })

  it('shows both addresses, preserves a cancelled replacement and rechecks a changed row before saving', async () => {
    const old = { ...connectedServer('http://localhost:51370/custom?token=private'), Headers: [] }
    const next = 'http://127.0.0.1:51374/browser/mcp'
    const changed = { ...old, ID: 24, URL: 'http://127.0.0.1:51371/mcp' }
    mocks.status.mockReturnValue({ state: 'running', services: [{ id: 'browser', enabled: true, ready: true }] })
    mocks.getMcpServers.mockResolvedValue({ MCPServers: [old] })
    mocks.updateMcp.mockResolvedValue({ Ok: true })
    render(<YTrayMCPPanel onRefresh={async () => {}} />)
    const connect = await screen.findByRole('button', { name: 'YTray.connectMcp' })
    fireEvent.click(connect)
    await waitFor(() => expect(screen.getByText('http://localhost:51370/custom')).toBeVisible())
    expect(screen.queryByText(/token=private/)).toBeNull()
    expect(screen.getByText(next)).toBeVisible()
    expect(mocks.updateMcp).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /取消|Cancel|YakitButton.cancel/i }))
    expect(mocks.updateMcp).not.toHaveBeenCalled()
    fireEvent.click(connect)
    let replace = await screen.findByRole('button', { name: 'YTray.replaceMcp' })
    mocks.getMcpServers.mockResolvedValue({ MCPServers: [changed] })
    fireEvent.click(replace)
    await waitFor(() => expect(screen.getByText(changed.URL)).toBeVisible())
    expect(mocks.updateMcp).not.toHaveBeenCalled()
    replace = screen.getByRole('button', { name: 'YTray.replaceMcp' })
    fireEvent.click(replace)
    await waitFor(() =>
      expect(mocks.updateMcp).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ ID: changed.ID, URL: next }),
        true,
      ),
    )
    expect(mocks.addMcp).not.toHaveBeenCalled()
  })

  it('rejects a connection configuration that is not a loopback endpoint', async () => {
    mocks.getConfiguration.mockResolvedValue(configuration('http://example.test:51374/browser/mcp'))
    render(<YTrayMCPPanel onRefresh={async () => {}} />)
    fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpBrowser' }))

    await waitFor(() => expect(mocks.notifyFailure).toHaveBeenCalledWith('YTray.actionFailed'))
    expect(mocks.addMcp).not.toHaveBeenCalled()
  })
})
