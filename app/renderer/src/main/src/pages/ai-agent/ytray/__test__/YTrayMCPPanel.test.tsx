import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SystemInfo } from '@/constants/hardware'
import { YTrayMCPPanel } from '../YTrayMCPPanel'

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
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
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('@/services/electronBridge', () => ({
  yakitManagedBrowser: {
    setYTrayMcpEnabled: mocks.setEnabled,
    getYTrayMcpConfiguration: mocks.getConfiguration,
  },
}))
vi.mock('@/utils/notification', () => ({ failed: mocks.notifyFailure }))
vi.mock('../../aiMCP/utils', () => ({
  grpcAddMCPServer: mocks.addMcp,
  grpcGetAllMCPServers: mocks.getMcpServers,
  grpcUpdateMCPServer: mocks.updateMcp,
}))
vi.mock('../YTraySetup', () => ({
  useYTrayStatus: () => ({ data: mocks.status(), refresh: mocks.refreshStatus, mutate: mocks.mutateStatus }),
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
    SystemInfo.mode = 'local'
    mocks.status.mockReturnValue({ state: 'running', services })
    mocks.setEnabled.mockResolvedValue(
      services.map((item) => (item.id === 'browser' ? { ...item, enabled: true, ready: true } : item)),
    )
    mocks.getConfiguration.mockResolvedValue(configuration('http://127.0.0.1:51374/browser/mcp'))
    mocks.getMcpServers.mockResolvedValue({ MCPServers: [] })
    mocks.addMcp.mockResolvedValue({ Ok: true })
  })

  it('discovers three switches and connects a newly started service to the local engine', async () => {
    const refresh = vi.fn(async () => {})
    render(<YTrayMCPPanel servers={[]} onRefresh={refresh} />)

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

  it('keeps the YTray service switch available with a remote engine without forwarding credentials', async () => {
    SystemInfo.mode = 'remote'
    render(<YTrayMCPPanel servers={[]} onRefresh={async () => {}} />)
    fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpBrowser' }))

    await waitFor(() => expect(mocks.refreshStatus).toHaveBeenCalledOnce())
    expect(mocks.setEnabled).toHaveBeenCalledWith('browser', true)
    expect(mocks.getConfiguration).not.toHaveBeenCalled()
    expect(mocks.addMcp).not.toHaveBeenCalled()
  })

  it('rejects a connection configuration that is not a loopback endpoint', async () => {
    mocks.getConfiguration.mockResolvedValue(configuration('http://example.test:51374/browser/mcp'))
    render(<YTrayMCPPanel servers={[]} onRefresh={async () => {}} />)
    fireEvent.click(screen.getByRole('switch', { name: 'YTray.mcpBrowser' }))

    await waitFor(() => expect(mocks.notifyFailure).toHaveBeenCalledWith('YTray.actionFailed'))
    expect(mocks.addMcp).not.toHaveBeenCalled()
  })
})
