import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useYTrayStatus, YTraySetup } from '../YTraySetup'

const mocks = vi.hoisted(() => ({
  getStatus: vi.fn(),
  install: vi.fn(),
  start: vi.fn(),
  launch: vi.fn(),
  notifyFailure: vi.fn(),
  t: vi.fn((key: string, _options?: object) => key),
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: mocks.t, i18n: { language: 'zh' } }),
}))
vi.mock('@/services/electronBridge', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  yakitManagedBrowser: {
    getYTrayStatus: mocks.getStatus,
    installYTray: mocks.install,
    startYTray: mocks.start,
    launchYTrayBrowser: mocks.launch,
  },
}))
vi.mock('@/utils/notification', () => ({ failed: mocks.notifyFailure }))

function renderSetup(status: YTrayStatus) {
  const onRefresh = vi.fn()
  const onLaunch = vi.fn()
  render(<YTraySetup status={status} onRefresh={onRefresh} onLaunch={onLaunch} />)
  return { onRefresh, onLaunch }
}

describe('YTray setup in the browser panel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.install.mockResolvedValue(undefined)
    mocks.start.mockResolvedValue(undefined)
    mocks.launch.mockResolvedValue('launched-instance')
  })

  it.each([{ state: 'stopped' }, { state: 'missing' }, { state: 'running', services: [] }])(
    'checks a transient $state response before clearing the service panel',
    async (transient) => {
      const running = { state: 'running', services: [{ id: 'browser', enabled: true, ready: true }] }
      mocks.getStatus.mockResolvedValueOnce(running).mockResolvedValueOnce(transient).mockResolvedValueOnce(running)
      const { result } = renderHook(() => useYTrayStatus())
      await waitFor(() => expect(result.current.data).toEqual(running))
      await act(async () => {
        await result.current.refreshAsync()
      })
      expect(result.current.data).toEqual(running)

      mocks.getStatus.mockResolvedValue({ state: 'stopped' })
      await act(async () => {
        await result.current.refreshAsync()
      })
      expect(result.current.data?.state).toBe('stopped')
    },
  )

  it('shows the download progress and ignores additional install clicks', () => {
    renderSetup({ state: 'downloading', canInstall: true, progress: 43 })

    expect(screen.getByRole('status')).toHaveTextContent('YTray.downloading')
    expect(mocks.t).toHaveBeenCalledWith('YTray.downloading', { progress: 43 })
    fireEvent.click(screen.getByRole('button', { name: /YTray\.install$/ }))
    expect(mocks.install).not.toHaveBeenCalled()
  })

  it('guides WSL users through installation and refreshes status after opening the installer', async () => {
    const { onRefresh } = renderSetup({ state: 'missing', canInstall: true, windowsHost: true })
    expect(screen.getByText('YTray.installWindowsDescription')).toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: 'YTray.install' }))

    expect(await screen.findByText('YTray.finishInstallation')).toBeVisible()
    expect(mocks.install).toHaveBeenCalledOnce()
    expect(onRefresh).toHaveBeenCalledOnce()
  })

  it.each([
    { protocolVersion: 0, runtimes: undefined, hint: 'YTray.updateToManage' },
    { protocolVersion: 1, runtimes: [], hint: 'YTray.noBrowserRuntime' },
  ])('shows $hint instead of launch controls', ({ protocolVersion, runtimes, hint }) => {
    renderSetup({ state: 'running', canInstall: true, protocolVersion, runtimes })

    expect(screen.getByRole('status')).toHaveTextContent('YTray.running')
    expect(screen.getByText(hint)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'YTray.launchBrowser' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('starts with the default runtime and launches the runtime picked from the dropdown', async () => {
    const { onLaunch, onRefresh } = renderSetup({
      state: 'running',
      canInstall: true,
      protocolVersion: 1,
      defaultRuntimeId: 'chrome',
      runtimes: [
        { id: 'edge', name: 'Edge' },
        { id: 'chrome', name: 'Chrome' },
      ],
    })

    expect(screen.getByText('Chrome')).toBeVisible()
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'YTray.browserRuntime' }))
    fireEvent.click(await screen.findByText('Edge', { selector: '.ant-select-item-option-content' }))
    fireEvent.click(screen.getByRole('button', { name: 'YTray.launchBrowser' }))

    await waitFor(() => expect(onLaunch).toHaveBeenCalledExactlyOnceWith('launched-instance'))
    expect(mocks.launch).toHaveBeenCalledExactlyOnceWith('edge')
    expect(onRefresh).toHaveBeenCalledOnce()
  })

  it('reports a failed start, refreshes the status and allows retrying', async () => {
    mocks.start.mockRejectedValueOnce(new Error('start interrupted'))
    const { onLaunch, onRefresh } = renderSetup({ state: 'stopped', canInstall: true })
    const start = screen.getByRole('button', { name: 'YTray.start' })

    fireEvent.click(start)
    await waitFor(() => expect(mocks.notifyFailure).toHaveBeenCalledExactlyOnceWith('YTray.actionFailed'))
    expect(mocks.t).toHaveBeenCalledWith('YTray.actionFailed', { error: 'Error: start interrupted' })
    expect(onRefresh).toHaveBeenCalledOnce()

    fireEvent.click(start)
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(2))
    expect(mocks.start).toHaveBeenCalledTimes(2)
    expect(onLaunch).not.toHaveBeenCalled()
  })
})
