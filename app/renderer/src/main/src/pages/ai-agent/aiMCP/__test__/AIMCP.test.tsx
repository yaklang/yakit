import type React from 'react'
import type * as AhooksModule from 'ahooks'
import type * as ElectronBridgeModule from '@/services/electronBridge'
import type * as NotificationModule from '@/utils/notification'
import { SystemInfo } from '@/constants/hardware'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../../ai-re-act/hooks/__test__/setupElectron'
import AIMCP from '../AIMCP'
import { AIMCPImport } from '../AIMCPImportModal'
import { AIMCPForm } from '../aiMCPForm/AIMCPForm'
import styles from '../AIMCP.module.scss'
import { getMCPServersById, grpcDeleteMCPServer, grpcGetAllMCPServers, grpcUpdateMCPServer } from '../utils'
import { showYakitModal, YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import type { AddMCPServerRequest, GetAllMCPServersRequest, MCPServer, UpdateMCPServerRequest } from '../../type/aiMCP'

const ytray = vi.hoisted(() => ({
  useStatus: vi.fn(() => ({ data: undefined as YTrayStatus | undefined, refresh: vi.fn(), mutate: vi.fn() })),
  getConfiguration: vi.fn(),
  start: vi.fn(),
  failed: vi.fn(),
}))

vi.mock('../../ytray/YTraySetup', () => ({ useYTrayStatus: ytray.useStatus }))
vi.mock('@/utils/notification', async (importOriginal) => ({
  ...(await importOriginal<typeof NotificationModule>()),
  failed: ytray.failed,
}))
vi.mock('@/services/electronBridge', async (importOriginal) => {
  const actual = await importOriginal<typeof ElectronBridgeModule>()
  return {
    ...actual,
    yakitManagedBrowser: {
      ...actual.yakitManagedBrowser,
      getYTrayMcpConfiguration: ytray.getConfiguration,
      startYTray: ytray.start,
    },
  }
})

vi.mock('../utils', () => ({
  grpcGetAllMCPServers: vi.fn(),
  grpcUpdateMCPServer: vi.fn(),
  grpcDeleteMCPServer: vi.fn(),
  getMCPServersById: vi.fn(),
}))
vi.mock('../aiMCPForm/AIMCPForm', () => ({ AIMCPForm: vi.fn(() => null) }))
vi.mock('../AIMCPImportModal', () => ({ AIMCPImport: vi.fn(() => null) }))
// jsdom 无真实尺寸，useVirtualList 渲染不出条目，按 MessageCenter 测试的做法直接平铺数据
vi.mock('@/components/RollingLoadList/RollingLoadList', () => ({
  RollingLoadList: ({ data, renderRow }: { data: any[]; renderRow: (item: any, index: number) => React.ReactNode }) => (
    <div>{(data || []).map((row, index) => renderRow(row, index))}</div>
  ),
}))
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  showYakitModal: vi.fn(),
  YakitModalConfirm: vi.fn(),
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../aiChatWelcome/AIChatWelcomeSideSetting', () => ({
  SideSettingButton: () => null,
}))
vi.mock('ahooks', async (importOriginal) => ({
  ...(await importOriginal<typeof AhooksModule>()),
  useInViewport: () => [true],
}))

const server: MCPServer = {
  ID: 1,
  Name: 'sse server',
  Type: 'sse',
  URL: 'http://127.0.0.1:8000/sse',
  Command: '',
  Enable: true,
  Tools: [],
  ErrorMsg: '',
  Envs: [],
  Headers: [],
}
const disabledServer: MCPServer = {
  ...server,
  ID: 2,
  Name: 'stdio server',
  Type: 'stdio',
  URL: '',
  Command: 'npx',
  Enable: false,
}
const responseFor = (servers: MCPServer[], total = servers.length, page = 1) => ({
  MCPServers: servers,
  Pagination: { Page: page, Limit: 20, OrderBy: 'created_at', Order: 'desc' },
  Total: total,
})

const group = (name: string) => screen.getByRole('region', { name: `AIMCP.${name}` })
const groupHeading = (name: string) => within(group(name)).getByRole('button', { expanded: true })
const modalForm = () => {
  const modal = vi.mocked(showYakitModal).mock.calls[0][0]
  return modal.content as React.ReactElement<{
    onCancel: (saved?: AddMCPServerRequest | UpdateMCPServerRequest) => void
  }>
}
const addForm = () => vi.mocked(AIMCPForm).mock.lastCall![0]
const confirmConfig = () => {
  const config = vi.mocked(YakitModalConfirm).mock.calls[0][0]
  return config as unknown as {
    title: (t: (key: string) => string) => string
    onOk: () => void
    onCancel: () => void
  }
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.resetAllMocks()
  vi.mocked(showYakitModal).mockReturnValue({ destroy: vi.fn() } as ReturnType<typeof showYakitModal>)
  vi.mocked(YakitModalConfirm).mockReturnValue({ destroy: vi.fn() } as ReturnType<typeof YakitModalConfirm>)
  vi.mocked(grpcGetAllMCPServers).mockResolvedValue(responseFor([server, disabledServer]))
  vi.mocked(getMCPServersById).mockResolvedValue(server)
  vi.mocked(grpcUpdateMCPServer).mockResolvedValue({} as never)
  vi.mocked(grpcDeleteMCPServer).mockResolvedValue({} as never)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('AIMCP 服务器列表', () => {
  it('按启停状态分组展示卡片与数量，空分组不渲染', async () => {
    vi.mocked(grpcGetAllMCPServers).mockResolvedValueOnce(responseFor([server]))
    render(<AIMCP />)
    await screen.findByText(server.Name)
    expect(within(group('runningGroup')).getByText(server.Name)).toBeInTheDocument()
    fireEvent.click(within(group('runningGroup')).getByRole('button', { name: 'YakitButton.edit' }))
    expect(showYakitModal).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ width: '50%' }))
    expect(groupHeading('runningGroup')).toHaveTextContent('1')
    expect(screen.queryByRole('region', { name: 'AIMCP.disabledGroup' })).not.toBeInTheDocument()
  })

  it('列表为空时展示空状态', async () => {
    vi.mocked(grpcGetAllMCPServers).mockResolvedValueOnce(responseFor([]))
    render(<AIMCP />)
    await screen.findByText('YakitEmpty.noData')
    expect(screen.queryByText(server.Name)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'AIMCP.addMcp' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('分组可折叠与展开，不重新查询列表', async () => {
    render(<AIMCP />)
    await screen.findByText(server.Name)
    const heading = groupHeading('runningGroup')
    fireEvent.click(heading)
    expect(heading).toHaveAttribute('aria-expanded', 'false')
    expect(within(group('runningGroup')).getByText(server.Name)).not.toBeVisible()
    fireEvent.click(heading)
    expect(await screen.findByText(server.Name)).toBeInTheDocument()
    expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(1)
  })

  it('停用需二次确认，确认后移入停用分组且不重新查询', async () => {
    vi.mocked(grpcGetAllMCPServers).mockResolvedValueOnce(responseFor([server]))
    vi.mocked(getMCPServersById).mockResolvedValue({ ...server, Enable: false })
    render(<AIMCP />)
    fireEvent.click(await screen.findByRole('switch', { name: 'YakitButton.deactivated' }))
    expect(await screen.findByText('AIMCP.disableConfirm')).toBeInTheDocument()
    expect(grpcUpdateMCPServer).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => {
      expect(grpcUpdateMCPServer).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ ID: server.ID, Enable: false }),
      )
      // 停用立刻查询详情，不等待启用那次的延迟
      expect(getMCPServersById).toHaveBeenCalledExactlyOnceWith(server.ID)
    })
    expect(within(group('disabledGroup')).getByText(server.Name)).toBeInTheDocument()
    expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('AIMCP.toolList')).not.toBeInTheDocument()
  })

  it('停用结果晚于搜索切换返回时不插入新搜索结果', async () => {
    let resolveDisable!: (value: MCPServer) => void
    vi.mocked(getMCPServersById).mockImplementationOnce(
      () =>
        new Promise<MCPServer>((resolve) => {
          resolveDisable = resolve
        }),
    )
    vi.mocked(grpcGetAllMCPServers)
      .mockResolvedValueOnce(responseFor([server, disabledServer]))
      .mockResolvedValueOnce(responseFor([disabledServer]))
    render(<AIMCP />)
    fireEvent.click(await screen.findByRole('switch', { name: 'YakitButton.deactivated' }))
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() =>
      expect(grpcUpdateMCPServer).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ ID: server.ID, Enable: false }),
      ),
    )
    // 停用详情未返回前切换搜索词，新结果只含 stdio server
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'stdio' } })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    await screen.findByText(disabledServer.Name)
    await act(async () => {
      resolveDisable({ ...server, Enable: false })
    })
    expect(screen.getByText(disabledServer.Name)).toBeInTheDocument()
    expect(screen.queryByText(server.Name)).not.toBeInTheDocument()
  })

  it('启用服务器没有工具时展示暂无数据和刷新', async () => {
    vi.mocked(getMCPServersById).mockResolvedValue({ ...server, Tools: [] })
    render(<AIMCP />)
    fireEvent.click(await screen.findByText(server.Name))
    expect(await screen.findByText('YakitEmpty.noData')).toBeInTheDocument()
    const nameNode = screen.getByTitle(server.Name)
    expect(nameNode).toHaveTextContent(server.Name)
    expect(nameNode.parentElement).toContainElement(screen.getByText('AIMCP.toolList'))
    expect(screen.queryByText('YakitEmpty.noMoreData')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AIMCP.enableTools' })).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.refresh' }))
    await waitFor(() => expect(getMCPServersById).toHaveBeenCalledTimes(2))
  })

  it('工具详情返回前不展示暂无数据', async () => {
    let resolveTools!: (value: MCPServer) => void
    vi.mocked(getMCPServersById).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveTools = resolve
        }),
    )
    render(<AIMCP />)
    fireEvent.click(await screen.findByText(server.Name))
    expect(await screen.findByText('AIMCP.toolList')).toBeInTheDocument()
    expect(screen.queryByText('YakitEmpty.noData')).not.toBeInTheDocument()
    await act(async () => {
      resolveTools({
        ...server,
        Tools: [{ Name: 'echo tool', Description: 'echo desc', Params: [] }],
      })
    })
    expect(await screen.findByText('echo tool')).toBeInTheDocument()
    expect(screen.queryByText('YakitEmpty.noData')).not.toBeInTheDocument()
  })

  it('启用后延迟一秒再查询详情，且不打开工具列表', async () => {
    vi.mocked(grpcGetAllMCPServers).mockResolvedValueOnce(responseFor([disabledServer]))
    vi.mocked(getMCPServersById).mockResolvedValue({
      ...disabledServer,
      Enable: true,
      Tools: [{ Name: 'echo tool', Description: 'echo desc', Params: [] }],
    })
    render(<AIMCP />)
    const started = Date.now()
    fireEvent.click(await screen.findByRole('switch', { name: 'YakitButton.enable' }))
    await waitFor(() =>
      expect(grpcUpdateMCPServer).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ ID: disabledServer.ID, Enable: true }),
      ),
    )
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 500))
    })
    expect(getMCPServersById).not.toHaveBeenCalled()
    expect(screen.queryByText('AIMCP.toolList')).not.toBeInTheDocument()
    await waitFor(() => expect(getMCPServersById).toHaveBeenCalledExactlyOnceWith(disabledServer.ID), {
      timeout: 2000,
    })
    expect(Date.now() - started).toBeGreaterThanOrEqual(900)
    expect(screen.queryByText('echo tool')).not.toBeInTheDocument()
    expect(await screen.findByRole('switch', { name: 'YakitButton.deactivated' })).toBeInTheDocument()
  })

  it('启用结果晚于打开其他服务器返回时不覆盖当前工具页', async () => {
    const enabledA: MCPServer = {
      ...disabledServer,
      Enable: true,
      Tools: [{ Name: 'tool-a', Description: 'tool-a desc', Params: [] }],
    }
    let resolveEnableA!: (value: MCPServer) => void
    // A 的首次详情请求挂起；若页面被错误切到 A，后续详情请求立即返回，使劫持可见
    let enableAResolved = false
    vi.mocked(getMCPServersById).mockImplementation((id: number) => {
      if (id === disabledServer.ID) {
        if (enableAResolved) return Promise.resolve(enabledA)
        return new Promise<MCPServer>((resolve) => {
          resolveEnableA = (value) => {
            enableAResolved = true
            resolve(value)
          }
        })
      }
      return Promise.resolve({
        ...server,
        Tools: [{ Name: 'tool-b', Description: 'tool-b desc', Params: [] }],
      })
    })
    render(<AIMCP />)
    // A(stdio server) 的启用工具详情挂起未返回
    fireEvent.click(await screen.findByRole('switch', { name: 'YakitButton.enable' }))
    // 用户此时点开另一台服务器(sse server)的工具页
    fireEvent.click(screen.getByText(server.Name))
    await screen.findByText('tool-b')
    // 启用详情要等 1 秒才发出；迟到返回后不得把当前工具页覆盖为 A
    await waitFor(() => expect(getMCPServersById).toHaveBeenCalledWith(disabledServer.ID), { timeout: 2000 })
    await act(async () => {
      resolveEnableA(enabledA)
    })
    expect(screen.getByText('tool-b')).toBeInTheDocument()
    expect(screen.queryByText('tool-a')).not.toBeInTheDocument()
  })

  it('新增保存后刷新列表并自动打开启用的新服务器', async () => {
    const created: AddMCPServerRequest = {
      Name: 'fresh server',
      Type: 'sse',
      URL: '',
      Command: '',
      Enable: true,
      Envs: [],
      Headers: [],
    }
    const saved = { ...server, ID: 9, Name: 'fresh server' }
    let savedInDb = false
    vi.mocked(grpcGetAllMCPServers).mockImplementation(async (req: GetAllMCPServersRequest) => {
      if (req.Keyword === saved.Name) return responseFor(savedInDb ? [saved] : [])
      return responseFor(savedInDb ? [saved] : [])
    })
    vi.mocked(getMCPServersById).mockResolvedValue(saved)
    render(<AIMCP />)
    await screen.findByText('YakitEmpty.noData')
    fireEvent.click(screen.getByRole('button', { name: 'AIMCP.addMcpServer' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    const form = addForm()
    await act(async () => {
      savedInDb = true
      form.onCancel(created)
    })
    await screen.findByText('AIMCP.toolList')
    // 定位查询按新服务器名独立发起，可见列表仍按当前关键词刷新
    expect(vi.mocked(grpcGetAllMCPServers).mock.calls.filter(([req]) => req.Keyword === saved.Name)).toHaveLength(1)
    expect(vi.mocked(grpcGetAllMCPServers).mock.calls.filter(([req]) => req.Keyword === '')).toHaveLength(2)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('非匹配搜索下新增启用服务器仍会自动打开工具列表', async () => {
    const created: AddMCPServerRequest = {
      Name: 'fresh server',
      Type: 'sse',
      URL: '',
      Command: '',
      Enable: true,
      Envs: [],
      Headers: [],
    }
    const saved = { ...server, ID: 9, Name: 'fresh server' }
    let savedInDb = false
    vi.mocked(grpcGetAllMCPServers).mockImplementation(async (req: GetAllMCPServersRequest) => {
      if (req.Keyword === saved.Name) return responseFor(savedInDb ? [saved] : [])
      if (req.Keyword === 'missing') return responseFor([])
      return responseFor(savedInDb ? [saved] : [])
    })
    vi.mocked(getMCPServersById).mockResolvedValue(saved)
    render(<AIMCP />)
    await screen.findByText('YakitEmpty.noData')
    // 输入与新服务器名不匹配的搜索词并等待防抖生效
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'missing' } })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    await waitFor(() => expect(vi.mocked(grpcGetAllMCPServers).mock.calls.some(([req]) => req.Keyword === 'missing')))
    fireEvent.click(screen.getByRole('button', { name: 'AIMCP.addMcpServer' }))
    const form = addForm()
    await act(async () => {
      savedInDb = true
      form.onCancel(created)
    })
    await screen.findByText('AIMCP.toolList')
    // 定位查询按新服务器名独立发起；可见列表仍按 'missing' 过滤，保持空态
    expect(vi.mocked(grpcGetAllMCPServers).mock.calls.filter(([req]) => req.Keyword === saved.Name)).toHaveLength(1)
    expect(
      vi.mocked(grpcGetAllMCPServers).mock.calls.filter(([req]) => req.Keyword === 'missing').length,
    ).toBeGreaterThanOrEqual(2)
  })

  it('新增保存未启用的服务器仅刷新列表且不跳转', async () => {
    const created: AddMCPServerRequest = {
      Name: 'fresh server',
      Type: 'sse',
      URL: '',
      Command: '',
      Enable: false,
      Envs: [],
      Headers: [],
    }
    const saved = { ...server, ID: 9, Name: 'fresh server', Enable: false }
    let savedInDb = false
    vi.mocked(grpcGetAllMCPServers).mockImplementation(async (req: GetAllMCPServersRequest) => {
      return responseFor(savedInDb ? [saved] : [])
    })
    render(<AIMCP />)
    await screen.findByText('YakitEmpty.noData')
    fireEvent.click(screen.getByRole('button', { name: 'AIMCP.addMcpServer' }))
    const form = addForm()
    await act(async () => {
      savedInDb = true
      form.onCancel(created)
    })
    // 未启用的保存只刷新列表，不打开工具页
    await waitFor(() =>
      expect(vi.mocked(grpcGetAllMCPServers).mock.calls.filter(([req]) => req.Keyword === '')).toHaveLength(2),
    )
    expect(screen.queryByText('AIMCP.toolList')).not.toBeInTheDocument()
    expect(within(group('disabledGroup')).getByText(saved.Name)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('新增后定位请求失败仅刷新列表且不跳转', async () => {
    const created: AddMCPServerRequest = {
      Name: 'fresh server',
      Type: 'sse',
      URL: '',
      Command: '',
      Enable: true,
      Envs: [],
      Headers: [],
    }
    const saved = { ...server, ID: 9, Name: 'fresh server' }
    let savedInDb = false
    vi.mocked(grpcGetAllMCPServers).mockImplementation(async (req: GetAllMCPServersRequest) => {
      if (req.Keyword === saved.Name) throw new Error('lookup failed')
      return responseFor(savedInDb ? [saved] : [])
    })
    render(<AIMCP />)
    await screen.findByText('YakitEmpty.noData')
    fireEvent.click(screen.getByRole('button', { name: 'AIMCP.addMcpServer' }))
    const form = addForm()
    await act(async () => {
      savedInDb = true
      form.onCancel(created)
    })
    await waitFor(() =>
      expect(vi.mocked(grpcGetAllMCPServers).mock.calls.filter(([req]) => req.Keyword === '')).toHaveLength(2),
    )
    expect(screen.queryByText('AIMCP.toolList')).not.toBeInTheDocument()
    expect(within(group('runningGroup')).getByText(saved.Name)).toBeInTheDocument()
  })

  it('新增后定位无同名结果不跳转也不误开其他服务器', async () => {
    const created: AddMCPServerRequest = {
      Name: 'fresh server',
      Type: 'sse',
      URL: '',
      Command: '',
      Enable: true,
      Envs: [],
      Headers: [],
    }
    const saved = { ...server, ID: 9, Name: 'fresh server' }
    let savedInDb = false
    vi.mocked(grpcGetAllMCPServers).mockImplementation(async (req: GetAllMCPServersRequest) => {
      // 定位查询只能查到别的服务器，不得误开
      if (req.Keyword === saved.Name) return responseFor([server])
      return responseFor(savedInDb ? [saved] : [])
    })
    render(<AIMCP />)
    await screen.findByText('YakitEmpty.noData')
    fireEvent.click(screen.getByRole('button', { name: 'AIMCP.addMcpServer' }))
    const form = addForm()
    await act(async () => {
      savedInDb = true
      form.onCancel(created)
    })
    await waitFor(() =>
      expect(vi.mocked(grpcGetAllMCPServers).mock.calls.filter(([req]) => req.Keyword === '')).toHaveLength(2),
    )
    expect(screen.queryByText('AIMCP.toolList')).not.toBeInTheDocument()
    expect(within(group('runningGroup')).getByText(saved.Name)).toBeInTheDocument()
  })

  it('新增弹窗直接关闭不刷新列表', async () => {
    render(<AIMCP />)
    await screen.findByText(server.Name)
    fireEvent.click(screen.getByRole('button', { name: 'AIMCP.addMcpServer' }))
    const form = addForm()
    await act(async () => {
      form.onCancel()
    })
    expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(1)
    expect(screen.getByText(server.Name)).toBeInTheDocument()
  })

  it('YTray 启动后隐藏 MCP 面板中的启动按钮', async () => {
    vi.stubEnv('YAKIT_EDITION', 'memfit')
    const mutate = vi.fn()
    const refresh = vi.fn(() => {
      ytray.useStatus.mockReturnValue({ data: { state: 'running', canInstall: true }, refresh, mutate })
    })
    ytray.useStatus.mockReturnValue({ data: { state: 'stopped', canInstall: true }, refresh, mutate })
    let resolveStart!: () => void
    ytray.start.mockReturnValue(new Promise<void>((resolve) => (resolveStart = resolve)))

    render(<AIMCP />)
    await screen.findByText(server.Name)
    expect(screen.getByRole('status')).toHaveTextContent('YTray.localYTray')
    expect(screen.getByRole('status')).toHaveTextContent('YTray.stopped')
    const button = screen.getByRole('button', { name: 'YTray.start' })
    fireEvent.click(button)
    expect(ytray.start).toHaveBeenCalledOnce()
    expect(button).toBeDisabled()
    await act(async () => resolveStart())
    expect(refresh).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'YTray.start' })).not.toBeInTheDocument()
    expect(screen.queryByText('YTray.stopped')).not.toBeInTheDocument()
  })

  it.each([false, true])('YTray 从运行转为停止后只保留启动卡片（携带 services=%s）', async (withServices) => {
    vi.stubEnv('YAKIT_EDITION', 'memfit')
    const services: YTrayMcpService[] = [{ id: 'browser', enabled: false, ready: false }]
    const status = { refresh: vi.fn(), mutate: vi.fn() }
    ytray.useStatus.mockReturnValue({ ...status, data: { state: 'running', canInstall: true, services } })
    render(<AIMCP />)
    await screen.findByText(server.Name)
    expect(screen.getByRole('button', { name: /^YTray.localYTray/ })).toBeInTheDocument()

    ytray.useStatus.mockReturnValue({
      ...status,
      data: { state: 'stopped', canInstall: true, services: withServices ? services : undefined },
    })
    // 通过输入触发列表原地更新，保留面板已缓存的服务。
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'sse' } })
    expect(screen.getByText('YTray.localYTray')).toBeVisible()
    expect(screen.getByText('YTray.stopped')).toBeVisible()
    expect(screen.getByRole('button', { name: 'YTray.start' })).toBeEnabled()
  })

  it('启动失败时显示错误并允许重试', async () => {
    vi.stubEnv('YAKIT_EDITION', 'memfit')
    const refresh = vi.fn()
    ytray.useStatus.mockReturnValue({
      data: { state: 'stopped', canInstall: true },
      refresh,
      mutate: vi.fn(),
    })
    ytray.start.mockRejectedValueOnce(new Error('start failed'))
    render(<AIMCP />)
    fireEvent.click(screen.getByRole('button', { name: 'YTray.start' }))
    await waitFor(() => expect(ytray.failed).toHaveBeenCalledExactlyOnceWith('YTray.actionFailed'))
    expect(refresh).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'YTray.start' })).toBeEnabled()
  })

  it.each(['missing', 'downloading', 'running', 'unsupported'] as const)(
    'YTray 状态为 %s 时不显示启动按钮',
    async (state) => {
      vi.stubEnv('YAKIT_EDITION', 'memfit')
      ytray.useStatus.mockReturnValue({
        data: { state, canInstall: true },
        refresh: vi.fn(),
        mutate: vi.fn(),
      })
      render(<AIMCP />)
      await screen.findByText(server.Name)
      expect(screen.queryByRole('button', { name: 'YTray.start' })).not.toBeInTheDocument()
    },
  )

  it('非 Memfit 环境不显示启动按钮', async () => {
    ytray.useStatus.mockReturnValue({
      data: { state: 'stopped', canInstall: true },
      refresh: vi.fn(),
      mutate: vi.fn(),
    })
    render(<AIMCP />)
    await screen.findByText(server.Name)
    expect(screen.queryByRole('button', { name: 'YTray.start' })).not.toBeInTheDocument()
  })

  it('MCP 搜索不改变已接入的 YTray 状态', async () => {
    vi.stubEnv('YAKIT_EDITION', 'memfit')
    const previousMode = SystemInfo.mode
    SystemInfo.mode = 'local'
    const installed: MCPServer = {
      ...server,
      Name: 'ytray-browser',
      Type: 'streamable_http',
      URL: 'http://127.0.0.1:51374/browser/mcp',
    }
    ytray.useStatus.mockReturnValue({
      data: {
        state: 'running',
        canInstall: true,
        services: [{ id: 'browser', enabled: true, ready: true }],
      },
      refresh: vi.fn(),
      mutate: vi.fn(),
    })
    ytray.getConfiguration.mockResolvedValue(
      JSON.stringify({ mcpServers: { 'ytray-browser': { type: 'http', url: installed.URL } } }),
    )
    vi.mocked(grpcGetAllMCPServers).mockImplementation(async ({ Keyword }) =>
      responseFor(Keyword === 'sqlite' ? [] : [installed]),
    )

    try {
      render(<AIMCP />)
      const trigger = await screen.findByRole('button', { name: /^YTray.localYTray/ })
      await userEvent.click(trigger)
      await waitFor(() => expect(screen.getByText('YTray.mcpConnected')).toBeVisible())
      await waitFor(() => expect(screen.getByRole('group', { name: 'YTray.localYTray' })).toHaveFocus())
      await userEvent.click(screen.getByRole('textbox'))
      expect(screen.getByRole('textbox')).toHaveFocus()
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'sqlite' } })
      await screen.findByText('YakitEmpty.noData')

      await userEvent.click(trigger)
      await waitFor(() => expect(screen.getByText('YTray.mcpConnected')).toBeVisible())
      expect(screen.queryByRole('button', { name: 'YTray.connectMcp' })).not.toBeInTheDocument()
    } finally {
      SystemInfo.mode = previousMode
    }
  })

  it('MCP 列表中的 YTray 浮层可用键盘直接访问开关并通过 Escape 关闭', async () => {
    vi.stubEnv('YAKIT_EDITION', 'memfit')
    ytray.useStatus.mockReturnValue({
      data: {
        state: 'running',
        canInstall: true,
        services: [{ id: 'browser', enabled: false, ready: false }],
      },
      refresh: vi.fn(),
      mutate: vi.fn(),
    })
    const user = userEvent.setup()
    render(<AIMCP />)
    await screen.findByText(server.Name)
    const trigger = screen.getByRole('button', { name: /^YTray.localYTray/ })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('switch', { name: 'YTray.mcpBrowser' })).not.toBeInTheDocument()

    act(() => trigger.focus())
    expect(trigger).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const control = await screen.findByRole('switch', { name: 'YTray.mcpBrowser' })
    await waitFor(() => expect(screen.getByRole('group', { name: 'YTray.localYTray' })).toHaveFocus())
    await user.tab()
    expect(control).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
    await waitFor(() => expect(screen.queryByRole('switch', { name: 'YTray.mcpBrowser' })).not.toBeInTheDocument())
    await user.keyboard(' ')
    await waitFor(() => expect(screen.getByRole('group', { name: 'YTray.localYTray' })).toHaveFocus())
    await user.keyboard('{Escape}')
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('Memfit 在同一个新增弹窗切换手动填写和导入预览，保存后刷新列表', async () => {
    vi.stubEnv('YAKIT_EDITION', 'memfit')
    render(<AIMCP />)
    await screen.findByText(server.Name)
    fireEvent.click(screen.getByRole('button', { name: 'AIMCP.addMcpServer' }))
    const dialog = screen.getByRole('dialog')
    const paste = () => act(() => addForm().onPasteConfig?.())
    const importProps = () => vi.mocked(AIMCPImport).mock.lastCall![0]

    paste()
    expect(screen.getByRole('dialog')).toBe(dialog)
    expect(within(dialog).getByText('AIMCPImport.title')).toBeInTheDocument()
    expect(showYakitModal).not.toHaveBeenCalled()
    act(() => importProps().onBackToForm?.())
    expect(screen.getByRole('dialog')).toBe(dialog)
    expect(within(dialog).getByText('AIMCP.addMcpServer')).toBeInTheDocument()

    paste()
    await act(async () => importProps().onImported())
    expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('dialog')).toBe(dialog)
    act(() => importProps().onClose())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('编辑保存为启用态后刷新列表并延迟拉取工具，不打开工具列表', async () => {
    const renamed = { ...disabledServer, Name: 'renamed server', Enable: true }
    const fetched = { ...renamed, ErrorMsg: 'connection refused' }
    vi.mocked(grpcGetAllMCPServers)
      .mockResolvedValueOnce(responseFor([disabledServer]))
      .mockResolvedValueOnce(responseFor([renamed]))
    vi.mocked(getMCPServersById).mockResolvedValue(fetched)
    render(<AIMCP />)
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.edit' }))
    const form = modalForm()
    await act(async () => {
      form.props.onCancel(renamed)
    })
    await waitFor(() => expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(2))
    expect(getMCPServersById).not.toHaveBeenCalled()
    expect(screen.queryByText('AIMCP.toolList')).not.toBeInTheDocument()
    expect(within(group('runningGroup')).getByText(renamed.Name)).toBeInTheDocument()
    expect(within(group('runningGroup')).getByRole('button', { name: 'YakitButton.edit' })).toBeInTheDocument()
    await waitFor(() => expect(getMCPServersById).toHaveBeenCalledExactlyOnceWith(disabledServer.ID), {
      timeout: 2000,
    })
    expect(screen.queryByText('AIMCP.toolList')).not.toBeInTheDocument()
    expect(screen.getByText('AIMCP.toolFetchFailed')).toBeInTheDocument()
  })

  it('编辑保存未启用时仅刷新列表', async () => {
    vi.mocked(grpcGetAllMCPServers)
      .mockResolvedValueOnce(responseFor([disabledServer]))
      .mockResolvedValueOnce(responseFor([disabledServer]))
    render(<AIMCP />)
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.edit' }))
    const form = modalForm()
    await act(async () => {
      form.props.onCancel({ ...disabledServer, Enable: false })
    })
    await waitFor(() => expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(2))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1100))
    })
    expect(getMCPServersById).not.toHaveBeenCalled()
    expect(screen.queryByText('AIMCP.toolList')).not.toBeInTheDocument()
    expect(screen.getByText(disabledServer.Name)).toBeInTheDocument()
  })

  it('编辑保存后延迟拉取详情失败被吞掉，列表保持刷新结果', async () => {
    const renamed = { ...disabledServer, Name: 'renamed server', Enable: true }
    vi.mocked(grpcGetAllMCPServers)
      .mockResolvedValueOnce(responseFor([disabledServer]))
      .mockResolvedValueOnce(responseFor([renamed]))
    vi.mocked(getMCPServersById).mockRejectedValueOnce(new Error('detail failed'))
    render(<AIMCP />)
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.edit' }))
    const form = modalForm()
    await act(async () => {
      form.props.onCancel(renamed)
    })
    await waitFor(() => expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(getMCPServersById).toHaveBeenCalledExactlyOnceWith(disabledServer.ID), {
      timeout: 2000,
    })
    // 拒绝被 catch 吞掉（无 catch 时 unhandled rejection 会直接判失败），卡片保持列表刷新结果
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    expect(within(group('runningGroup')).getByText(renamed.Name)).toBeInTheDocument()
  })

  it('编辑保存等待期间用户再次停用后迟到的旧详情不覆盖新状态', async () => {
    const renamed = { ...disabledServer, Name: 'renamed server', Enable: true }
    const disabledAgain = { ...renamed, Enable: false }
    const stale = { ...renamed, ErrorMsg: 'connection refused' }
    let detailCalls = 0
    vi.mocked(grpcGetAllMCPServers)
      .mockResolvedValueOnce(responseFor([disabledServer]))
      .mockResolvedValueOnce(responseFor([renamed]))
    vi.mocked(getMCPServersById).mockImplementation(() => {
      detailCalls += 1
      // 首次是停用链拉到的最新停用详情，其后是编辑保存迟到的旧启用详情
      return detailCalls === 1 ? Promise.resolve(disabledAgain) : Promise.resolve(stale)
    })
    render(<AIMCP />)
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.edit' }))
    const form = modalForm()
    await act(async () => {
      form.props.onCancel(renamed)
    })
    await waitFor(() => expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(2))
    // 保存为启用后卡片换组重挂载，此时编辑详情尚未发出
    expect(getMCPServersById).not.toHaveBeenCalled()
    expect(within(group('runningGroup')).getByText(renamed.Name)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: 'YakitButton.deactivated' }))
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() =>
      expect(grpcUpdateMCPServer).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ ID: disabledServer.ID, Enable: false }),
      ),
    )
    // 停用详情先返回：卡片进入停用分组
    await waitFor(() => expect(within(group('disabledGroup')).getByText(renamed.Name)).toBeInTheDocument())
    // 编辑保存的迟到详情返回后不得把卡片拉回启用分组
    await waitFor(() => expect(getMCPServersById).toHaveBeenCalledTimes(2), { timeout: 2000 })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    expect(within(group('disabledGroup')).getByText(renamed.Name)).toBeInTheDocument()
    expect(screen.queryByText('AIMCP.toolFetchFailed')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'AIMCP.runningGroup' })).not.toBeInTheDocument()
  })

  it('删除需二次确认，确认前不删除且点击不冒泡打开工具页', async () => {
    render(<AIMCP />)
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.delete' }))
    const config = confirmConfig()
    expect(config.title((key) => key)).toBe('AIMCP.deleteMcpServer')
    expect(grpcDeleteMCPServer).not.toHaveBeenCalled()
    // 删除按钮阻止冒泡：不触发卡片 onClick 打开工具页
    expect(screen.queryByText('AIMCP.toolList')).not.toBeInTheDocument()
  })

  it('确认删除按正确 ID 删除并刷新列表', async () => {
    render(<AIMCP />)
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.delete' }))
    await act(async () => {
      confirmConfig().onOk()
    })
    await waitFor(() => expect(grpcDeleteMCPServer).toHaveBeenCalledExactlyOnceWith({ ID: disabledServer.ID }))
    await waitFor(() => expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(2))
    expect(vi.mocked(YakitModalConfirm).mock.results[0].value.destroy).toHaveBeenCalled()
  })

  it('取消删除不调用删除接口也不刷新', async () => {
    render(<AIMCP />)
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.delete' }))
    act(() => {
      confirmConfig().onCancel()
    })
    expect(grpcDeleteMCPServer).not.toHaveBeenCalled()
    expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(1)
    expect(vi.mocked(YakitModalConfirm).mock.results[0].value.destroy).toHaveBeenCalled()
  })

  it('工具获取失败的服务展示失败标识、错误状态点与完整错误提示', async () => {
    const failed = { ...server, ErrorMsg: 'connection refused' }
    vi.mocked(grpcGetAllMCPServers).mockResolvedValueOnce(responseFor([failed]))
    render(<AIMCP />)
    await screen.findByText(failed.Name)
    // 名称旁恢复常驻失败标签，悬停可见完整错误
    expect(screen.getByText('AIMCP.toolFetchFailed')).toBeInTheDocument()
    expect(screen.getByText(failed.Name)).toHaveAttribute('title', 'connection refused')
    // 已启用但工具获取失败不再显示绿色状态点
    expect(document.querySelector(`.${styles['mcp-status-dot-error']}`)).toBeInTheDocument()
  })

  it('搜索连续输入仅在防抖后查询最终关键词', async () => {
    render(<AIMCP />)
    await screen.findByText(server.Name)
    const search = screen.getByRole('textbox')
    fireEvent.change(search, { target: { value: 'first' } })
    expect(search).toHaveValue('first')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250))
    })
    expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(1)
    fireEvent.change(search, { target: { value: 'final' } })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(2)
    expect(vi.mocked(grpcGetAllMCPServers).mock.calls[1][0]).toMatchObject({
      Keyword: 'final',
      Pagination: { Page: 1 },
    })
  })

  it('旧查询晚返回时不覆盖新搜索结果', async () => {
    let resolveOld!: (value: ReturnType<typeof responseFor>) => void
    vi.mocked(grpcGetAllMCPServers)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOld = resolve
          }),
      )
      .mockResolvedValueOnce(responseFor([disabledServer]))
    render(<AIMCP />)
    await waitFor(() => expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(1))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'stdio' } })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    await screen.findByText(disabledServer.Name)
    await act(async () => {
      resolveOld(responseFor([server, disabledServer]))
    })
    expect(screen.getByText(disabledServer.Name)).toBeInTheDocument()
    expect(screen.queryByText(server.Name)).not.toBeInTheDocument()
  })

  it('单次请求全量拉取，滚动不触发新查询', async () => {
    const servers = Array.from({ length: 25 }, (_, index) => ({
      ...server,
      ID: index + 1,
      Name: `full server ${index + 1}`,
    }))
    vi.mocked(grpcGetAllMCPServers).mockResolvedValueOnce(responseFor(servers, servers.length, 1))
    render(<AIMCP />)
    // 一次查询即返回全部数据，请求携带全量 Limit
    expect(await screen.findByText('full server 25')).toBeInTheDocument()
    expect(vi.mocked(grpcGetAllMCPServers)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(grpcGetAllMCPServers).mock.calls[0][0]).toMatchObject({ Pagination: { Limit: 10000 } })
    // loading 300ms 定时器结束后才显示到底提示
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    expect(screen.getByText('YakitEmpty.end_of_list')).toBeInTheDocument()
    // 滚动列表不再触发分页查询
    const list = screen.getByText('full server 1').closest('section')!.parentElement!
    fireEvent.scroll(list)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    expect(grpcGetAllMCPServers).toHaveBeenCalledTimes(1)
  })
})
