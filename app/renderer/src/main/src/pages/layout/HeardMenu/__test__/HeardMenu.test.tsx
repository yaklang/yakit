import { ipcRendererMock, resetIpcMocks } from '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type * as AntdModule from 'antd'
import { afterEach, expect, it, vi } from 'vitest'
import { PrivateExpertRouteMenu, PrivateScanRouteMenu, ResidentPluginName } from '@/routes/newRoute'
import { isIRify } from '@/utils/envfile'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { failed } from '@/utils/notification'
import { RemoteGV } from '@/yakitGV'
import { keyToRouteInfo } from '../../publicMenu/utils'
import { privateConvertDatabase, privateExchangeProps } from '../HeardMenuType'
import HeardMenu from '../HeardMenu'

vi.mock('@/utils/envfile', () => ({
  isCommunityYakit: () => false,
  isYakit: () => true,
  isMemfit: () => false,
  isEnpriTrace: () => true,
  isEnpriTraceAgent: () => false,
  isCommunityEdition: () => false,
  isIRify: vi.fn(() => false),
}))
vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn(async (key: string) => (key === RemoteGV.PatternMenu ? 'new' : '{}')),
  setRemoteValue: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/store', () => ({ useStore: () => ({ userInfo: {} }) }))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18n: { language: 'zh' } }),
}))
vi.mock('@/pages/layout/NotepadMenu/utils', () => ({
  getNotepadManage: () => '记事本管理',
  getNotepadNameByEditionMulLang: () => '记事本',
}))
vi.mock('@/pages/layout/publicMenu/ExtraMenu', () => ({ ExtraMenu: () => null }))
vi.mock('@/pages/pluginHub/utils/grpc', () => ({
  grpcFetchLocalPluginDetail: vi.fn().mockResolvedValue({ Id: 42 }),
}))
vi.mock('@/utils/notification', () => ({ failed: vi.fn(), yakitNotify: vi.fn() }))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({ YakitModal: () => null }))
vi.mock('antd', async (original) => ({
  ...(await original<typeof AntdModule>()),
  Dropdown: ({ popupRender }: { popupRender: () => React.ReactNode }) => popupRender(),
  Tabs: ({ items, onTabClick }: AntdModule.TabsProps) =>
    items?.map(({ key }) => (
      <button key={key} onClick={(event) => onTabClick?.(key, event)}>
        {key}
      </button>
    )),
}))

afterEach(() => {
  cleanup()
  resetIpcMocks()
  vi.mocked(getRemoteValue).mockReset()
  vi.mocked(setRemoteValue).mockReset().mockResolvedValue(undefined)
  vi.mocked(failed).mockClear()
  vi.mocked(isIRify).mockReset()
})

const savedMenu = (mode: string, databaseName = '我的数据库', pluginId = 1) => {
  const defaults = mode === 'new' ? PrivateScanRouteMenu : PrivateExpertRouteMenu
  const data = privateConvertDatabase(privateExchangeProps(defaults), mode)
  return {
    Data: data.map((group) => ({
      ...group,
      Group: mode === 'new' && group.Group === '数据库' ? databaseName : group.Group,
      Items: group.Items.map((item) => ({ ...item, YakScriptId: pluginId })),
    })),
  }
}

const refreshMenu = () => {
  const [, refresh] = ipcRendererMock.on.mock.calls.find(([event]) => event === 'fetch-new-main-menu')!
  refresh()
}

const renderSavedMenu = () => {
  ipcRendererMock.invoke.mockImplementation(async (channel, params) => {
    if (channel !== 'GetAllNavigationItem') return { Data: [] }
    return savedMenu(params.Mode)
  })
  render(<HeardMenu onRouteMenuSelect={vi.fn()} setRouteToLabel={vi.fn()} />)
}

const checkScanMenu = () => {
  expect(screen.getByText('我的数据库')).toBeTruthy()
  expect(screen.getByText('Layout.HeardMenu.resetScanMode')).toBeTruthy()
  expect(screen.queryByText('手工渗透')).toBeNull()
  expect(screen.queryByText('反连')).toBeNull()
}

it('企业版首次恢复扫描模式与从专家模式切回时使用同一套菜单', async () => {
  renderSavedMenu()
  await waitFor(checkScanMenu)
  expect(ipcRendererMock.invoke).toHaveBeenCalledWith('GetAllNavigationItem', { Mode: 'new' })
  expect(setRemoteValue).not.toHaveBeenCalled()
  expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('DeleteAllNavigation', expect.anything())

  fireEvent.click(screen.getByText('Layout.HeardMenu.expertMode'))
  await screen.findByText('手工渗透')
  fireEvent.click(screen.getByText('Layout.HeardMenu.scanMode'))
  await waitFor(checkScanMenu)
  expect(vi.mocked(setRemoteValue).mock.calls).toEqual([
    [RemoteGV.PatternMenu, 'expert'],
    [RemoteGV.PatternMenu, 'new'],
  ])
  expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('DeleteAllNavigation', expect.anything())
  expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('AddToNavigation', expect.anything())
})

it('扫描模式还没有保存的菜单时，只向该模式写入扫描菜单', async () => {
  ipcRendererMock.invoke.mockResolvedValue({ Data: [] })
  render(<HeardMenu onRouteMenuSelect={vi.fn()} setRouteToLabel={vi.fn()} />)

  const expected = privateConvertDatabase(privateExchangeProps(PrivateScanRouteMenu), 'new')
  await waitFor(() => expect(ipcRendererMock.invoke).toHaveBeenCalledWith('AddToNavigation', { Data: expected }))
  expect(ipcRendererMock.invoke).toHaveBeenCalledWith('DeleteAllNavigation', { Mode: 'new' })
  expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('DeleteAllNavigation', { Mode: 'expert' })
})

it('偏好读取失败只临时展示专家菜单，确认模式后才开放复原、编辑和导入', async () => {
  vi.mocked(getRemoteValue).mockImplementation(async (key) => {
    if (key === RemoteGV.PatternMenu) throw new Error('读取失败')
    return '{}'
  })
  renderSavedMenu()

  await screen.findByText('手工渗透')
  await waitFor(() => expect(screen.queryByText('Loading...')).toBeNull())
  for (const key of ['resetExpertMode', 'resetScanMode', 'editMenu', 'importJsonConfig']) {
    expect(screen.queryByText(`Layout.HeardMenu.${key}`)).toBeNull()
  }
  await act(async () => refreshMenu())
  expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('GetAllNavigationItem', expect.anything())
  expect(setRemoteValue).not.toHaveBeenCalled()
  expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('DeleteAllNavigation', expect.anything())
  fireEvent.click(screen.getByText('Layout.HeardMenu.scanMode'))
  await waitFor(checkScanMenu)
  expect(screen.getByText('Layout.HeardMenu.editMenu')).toBeTruthy()
  expect(screen.getByText('Layout.HeardMenu.importJsonConfig')).toBeTruthy()
})

it('首次读取偏好期间刷新，仍按实际的扫描模式加载，后续刷新不写回偏好', async () => {
  const preference = Promise.withResolvers<string>()
  vi.mocked(getRemoteValue).mockImplementation(async (key) =>
    key === RemoteGV.PatternMenu ? preference.promise : '{}',
  )
  renderSavedMenu()
  await act(async () => refreshMenu())
  expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('GetAllNavigationItem', expect.anything())
  await act(async () => preference.resolve('new'))
  checkScanMenu()
  expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('GetAllNavigationItem', { Mode: 'expert' })
  expect(setRemoteValue).not.toHaveBeenCalled()
})

it('切换保存偏好时多次刷新，切换成功后只补一次新模式的刷新', async () => {
  renderSavedMenu()
  await waitFor(checkScanMenu)
  const saving = Promise.withResolvers<void>()
  vi.mocked(setRemoteValue).mockReturnValueOnce(saving.promise)
  fireEvent.click(screen.getByText('Layout.HeardMenu.expertMode'))
  await waitFor(() => expect(setRemoteValue).toHaveBeenCalledWith(RemoteGV.PatternMenu, 'expert'))
  await act(async () => {
    refreshMenu()
    refreshMenu()
  })
  checkScanMenu()
  await act(async () => saving.resolve())
  expect(screen.getByText('手工渗透')).toBeTruthy()
  expect(screen.getByText('Layout.HeardMenu.resetExpertMode')).toBeTruthy()
  const reads = ipcRendererMock.invoke.mock.calls.filter(([channel]) => channel === 'GetAllNavigationItem')
  expect(reads.map(([, params]) => params.Mode)).toEqual(['new', 'expert', 'expert'])
})

it.each(['成功', '失败'])('仅保存偏好期间阻止再次切换，保存%s后恢复操作', async (result) => {
  renderSavedMenu()
  await waitFor(checkScanMenu)
  const saving = Promise.withResolvers<void>()
  vi.mocked(setRemoteValue).mockReturnValueOnce(saving.promise)
  fireEvent.click(screen.getByText('Layout.HeardMenu.expertMode'))
  await waitFor(() => expect(setRemoteValue).toHaveBeenCalledWith(RemoteGV.PatternMenu, 'expert'))
  ipcRendererMock.invoke.mockClear()
  expect(screen.getByText('Layout.HeardMenu.scanMode').closest('button')?.disabled).toBe(true)
  expect(screen.getByText('Layout.HeardMenu.expertMode').closest('button')?.disabled).toBe(true)
  fireEvent.click(screen.getByText('Layout.HeardMenu.scanMode'))
  expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('GetAllNavigationItem', expect.anything())
  expect(setRemoteValue).toHaveBeenCalledTimes(1)

  if (result === '成功') {
    await act(async () => saving.resolve())
    expect(screen.getByText('Layout.HeardMenu.resetExpertMode')).toBeTruthy()
    fireEvent.click(screen.getByText('Layout.HeardMenu.scanMode'))
    await waitFor(checkScanMenu)
  } else {
    await act(async () => saving.reject(new Error('保存失败')))
    checkScanMenu()
    fireEvent.click(screen.getByText('Layout.HeardMenu.expertMode'))
    await screen.findByText('Layout.HeardMenu.resetExpertMode')
  }
  expect(setRemoteValue).toHaveBeenCalledTimes(2)
})

it.each(['GetAllNavigationItem', RemoteGV.UserDeleteMenu, RemoteGV.IsImportJSONMenu, RemoteGV.PatternMenu])(
  '切换时 %s 失败，保留原模式和自定义菜单',
  async (step) => {
    renderSavedMenu()
    await waitFor(checkScanMenu)
    const error = new Error('切换失败')
    if (step === 'GetAllNavigationItem') ipcRendererMock.invoke.mockRejectedValueOnce(error)
    else if (step === RemoteGV.PatternMenu) vi.mocked(setRemoteValue).mockRejectedValueOnce(error)
    else {
      vi.mocked(getRemoteValue).mockImplementation(async (key) => {
        if (key === step) throw error
        return '{}'
      })
    }
    fireEvent.click(screen.getByText('Layout.HeardMenu.expertMode'))
    await waitFor(() => expect(failed).toHaveBeenCalled())
    checkScanMenu()
    if (step !== RemoteGV.PatternMenu) expect(setRemoteValue).not.toHaveBeenCalled()
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('DeleteAllNavigation', expect.anything())
  },
)

it('首次加载被手动切换打断且切换失败，仍能恢复扫描模式自定义菜单', async () => {
  const preference = Promise.withResolvers<string>()
  vi.mocked(getRemoteValue).mockImplementation(async (key) =>
    key === RemoteGV.PatternMenu ? preference.promise : '{}',
  )
  renderSavedMenu()
  vi.mocked(setRemoteValue).mockRejectedValueOnce(new Error('保存失败'))
  fireEvent.click(screen.getByText('Layout.HeardMenu.expertMode'))
  await waitFor(() => expect(failed).toHaveBeenCalled())
  await act(async () => preference.resolve('new'))
  checkScanMenu()
})

it('IRify 企业版刷新仍用专家模式，不读取或写入 Yakit 模式偏好', async () => {
  vi.mocked(isIRify).mockReturnValue(true)
  renderSavedMenu()
  await act(async () => refreshMenu())
  expect(ipcRendererMock.invoke).toHaveBeenCalledWith('GetAllNavigationItem', { Mode: 'expert' })
  expect(getRemoteValue).not.toHaveBeenCalledWith(RemoteGV.PatternMenu)
  expect(setRemoteValue).not.toHaveBeenCalled()
})

it('切回扫描模式后，迟到的专家菜单不能覆盖当前菜单或触发保存', async () => {
  const expert = Promise.withResolvers<ReturnType<typeof savedMenu>>()
  let scans = 0
  ipcRendererMock.invoke.mockImplementation(async (channel, params) => {
    if (channel !== 'GetAllNavigationItem') return { Data: [] }
    if (params.Mode === 'expert') return expert.promise
    return savedMenu('new', ++scans === 1 ? '首次扫描' : '最新扫描')
  })
  render(<HeardMenu onRouteMenuSelect={vi.fn()} setRouteToLabel={vi.fn()} />)
  await screen.findByText('首次扫描')
  fireEvent.click(screen.getByText('Layout.HeardMenu.expertMode'))
  await waitFor(() => expect(ipcRendererMock.invoke).toHaveBeenCalledWith('GetAllNavigationItem', { Mode: 'expert' }))
  fireEvent.click(screen.getByText('Layout.HeardMenu.scanMode'))
  await screen.findByText('最新扫描')

  const oldMenu = savedMenu('expert')
  oldMenu.Data[0].Items.pop()
  await act(async () => expert.resolve(oldMenu))
  expect(screen.queryByText('手工渗透')).toBeNull()
  expect(screen.getByText('最新扫描')).toBeTruthy()
  expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('DeleteAllNavigation', expect.anything())
})

it.each([
  { refreshedId: 0, expectedId: 42, writes: 1 },
  { refreshedId: 73, expectedId: 73, writes: 0 },
])(
  '首次下载期间收到刷新，重读 ID 为 $refreshedId 时基础爬虫使用 ID $expectedId',
  async ({ refreshedId, expectedId, writes }) => {
    const download = Promise.withResolvers<{ Data: { ScriptName: string; Id: string }[] }>()
    const pluginName = ResidentPluginName.BasicCrawler
    const openPage = vi.fn()
    let reads = 0
    ipcRendererMock.invoke.mockImplementation(async (channel) => {
      if (channel === 'DownloadOnlinePluginByPluginName') return download.promise
      if (channel === 'GetAllNavigationItem' && ++reads === 2 && refreshedId) {
        return savedMenu('new', '最新数据库', refreshedId)
      }
      return { Data: [] }
    })
    render(<HeardMenu onRouteMenuSelect={openPage} setRouteToLabel={vi.fn()} />)
    await waitFor(() =>
      expect(ipcRendererMock.invoke).toHaveBeenCalledWith('DownloadOnlinePluginByPluginName', expect.anything()),
    )
    await act(async () => refreshMenu())
    await act(async () => download.resolve({ Data: [{ ScriptName: pluginName, Id: '42' }] }))
    const calls = ipcRendererMock.invoke.mock.calls
    expect(reads).toBe(2)
    expect(calls.filter(([channel]) => channel === 'DownloadOnlinePluginByPluginName')).toHaveLength(1)
    expect(calls.filter(([channel]) => channel === 'AddToNavigation')).toHaveLength(writes)
    if (refreshedId) expect(screen.getByText('最新数据库')).toBeTruthy()
    const crawler = screen.getByText(new RegExp(`${pluginName}$`))
    expect(keyToRouteInfo(crawler.textContent || '')?.pluginId).toBe(expectedId)
    if (!refreshedId) {
      fireEvent.click(crawler)
      await waitFor(() => expect(openPage).toHaveBeenCalledWith(expect.objectContaining({ pluginName, pluginId: 42 })))
    }
  },
)

it('专家模式的插件下载晚于扫描菜单返回时，保持扫描模式', async () => {
  const download = Promise.withResolvers<{ Data: { ScriptName: string; Id: string }[] }>()
  vi.mocked(getRemoteValue).mockImplementation(async (key) => (key === RemoteGV.PatternMenu ? 'expert' : '{}'))
  ipcRendererMock.invoke.mockImplementation(async (channel, params) => {
    if (channel === 'DownloadOnlinePluginByPluginName') return download.promise
    if (channel !== 'GetAllNavigationItem') return { Data: [] }
    return savedMenu(params.Mode, '我的数据库', params.Mode === 'expert' ? 0 : 1)
  })
  render(<HeardMenu onRouteMenuSelect={vi.fn()} setRouteToLabel={vi.fn()} />)
  await waitFor(() =>
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('DownloadOnlinePluginByPluginName', expect.anything()),
  )
  fireEvent.click(screen.getByText('Layout.HeardMenu.scanMode'))
  await screen.findByText('我的数据库')
  await act(async () => download.resolve({ Data: [{ ScriptName: '示例插件', Id: '1' }] }))
  expect(screen.queryByText('手工渗透')).toBeNull()
  expect(screen.getByText('我的数据库')).toBeTruthy()
})
