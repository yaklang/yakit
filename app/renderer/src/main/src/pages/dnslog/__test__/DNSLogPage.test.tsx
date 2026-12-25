import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'

// ---------- electron ipc mock ----------
// 被测组件在模块顶层解构 window.require('electron')，必须在静态 import 前完成 stub。
type IpcHandler = (...args: any[]) => void
const ipc = vi.hoisted(() => ({
  invoke: vi.fn(),
  on: vi.fn(),
  removeListener: (channel: string, handler: IpcHandler) => {
    if (ipc.handlers[channel] === handler) delete ipc.handlers[channel]
  },
  handlers: {} as Record<string, IpcHandler>,
}))

vi.hoisted(() => {
  ;(window as unknown as { require: (id: string) => unknown }).require = (id: string) => {
    if (id === 'electron') return { ipcRenderer: ipc }
    throw new Error(`Unexpected require: ${id}`)
  }
})

// ---------- 模块 mock ----------
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))
vi.mock('@/utils/notification', () => ({ failed: vi.fn(), warn: vi.fn() }))
vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn(),
  setRemoteValue: vi.fn(),
}))
vi.mock('@/pages/yakitStore/network', () => ({
  queryYakScriptList: vi.fn((_type: string, callback: (list: any[], total: number) => void) => {
    callback([{ ScriptName: 'scriptA' }, { ScriptName: 'scriptB' }], 2)
  }),
}))
// 重组件隔离：表格保留选行操作，编辑器暴露详情内容和语言
vi.mock('@/components/TableVirtualResize/TableVirtualResize', () => ({
  TableVirtualResize: (props: any) => (
    <div data-testid="record-table" data-count={props.data?.length ?? 0} data-loading={String(Boolean(props.loading))}>
      {props.renderTitle}
      {props.data?.length > 0 && <button onClick={() => props.onSetCurrentRow(props.data[0])}>查看首条详情</button>}
    </div>
  ),
}))
vi.mock('@/components/yakitUI/YakitResizeBox/YakitResizeBox', () => ({
  YakitResizeBox: (props: any) => (
    <div>
      {props.firstNode}
      {props.secondNode}
    </div>
  ),
}))
vi.mock('@/components/yakitUI/YakitCard/YakitCard', () => ({
  YakitCard: (props: any) => (
    <div>
      <div>{props.title}</div>
      <div>{props.children}</div>
    </div>
  ),
}))
vi.mock('@/components/yakitUI/YakitEditor/YakitEditor', () => ({
  YakitEditor: ({ type, value }: { type?: string; value: string }) => (
    <pre data-testid="detail" data-language={type}>
      {value}
    </pre>
  ),
}))
vi.mock('@yakit-libs/yakit-ui-icons/oldicon/QuitIcon', () => ({
  QuitIcon: () => <svg data-testid="quit-icon" />,
}))

import { DNSLogPage } from '../DNSLogPage'
import type { DNSLogEvent } from '../DNSLogPage'

// ---------- 夹具 ----------
const BUILTIN_DOMAIN = { Domain: 'builtin-domain.com', Token: 'builtin-token' }
const CUSTOM_DOMAIN = { Domain: 'custom-domain.com', Token: 'custom-token' }
const MENU_DATA = {
  token: 'menu-token',
  domain: 'menu-domain.com',
  onlyARecord: false,
  dnsMode: '内置',
  useLocal: false,
}

const makeEvent = (domain: string, timestamp: number): DNSLogEvent => ({
  DNSType: 'A',
  Token: 'token',
  Domain: domain,
  RemoteAddr: '127.0.0.1',
  RemoteIP: '127.0.0.1',
  RemotePort: 53,
  Raw: new Uint8Array(),
  RawStr: '',
  Timestamp: timestamp,
})

// ---------- ipc 辅助 ----------
const defaultInvoke = (channel: string): Promise<any> => {
  switch (channel) {
    case 'QuerySupportedDnsLogPlatforms':
      return Promise.resolve({ Platforms: ['platformA'] })
    case 'RequireDNSLogDomain':
      return Promise.resolve({ ...BUILTIN_DOMAIN })
    case 'RequireDNSLogDomainByScript':
      return Promise.resolve({ ...CUSTOM_DOMAIN })
    case 'QueryDNSLogByToken':
    case 'QueryDNSLogTokenByScript':
      return Promise.resolve({ Events: [] })
    default:
      return Promise.resolve(undefined)
  }
}

/** 按通道覆盖默认 ipc.invoke 行为 */
const mockInvoke = (overrides: Record<string, (params?: any) => Promise<any> | any> = {}) => {
  ipc.invoke.mockImplementation((channel: string, params?: any) => {
    if (overrides[channel]) return overrides[channel](params)
    return defaultInvoke(channel)
  })
}

/** 模拟主进程把页面/菜单消息回投到当前窗口 */
const emit = async (channel: string, ...args: any[]) => {
  const handler = ipc.handlers[channel]
  if (!handler) throw new Error(`未注册 IPC 回调：${channel}`)
  await act(async () => {
    handler({}, ...args)
  })
}

const renderPage = async () => {
  render(<DNSLogPage />)
  await waitFor(() => expect(ipc.handlers['dnslog-menu-to-page-callback']).toBeTruthy())
}

const switchTab = (value: 'builtIn' | 'custom') => {
  const input = document.querySelector(`input[type="radio"][value="${value}"]`) as HTMLInputElement
  fireEvent.click(input)
}

const clickGenerate = async () => {
  const button = screen.getByRole('button', { name: /DNSLogPage.generateDomain/ })
  await waitFor(() => expect(button).not.toHaveClass('yakit-btn-loading'))
  await act(async () => {
    fireEvent.click(button)
  })
}

const clickRefresh = () => {
  const icon = document.querySelector('.anticon-reload')
  fireEvent.click(icon!.closest('button')!)
}

const getRecordCount = () => Number(screen.getByTestId('record-table').getAttribute('data-count'))
const isTableLoading = () => screen.getByTestId('record-table').getAttribute('data-loading') === 'true'

const getChangeMenuCalls = () =>
  ipc.invoke.mock.calls
    .filter(([channel]: any[]) => channel === 'dnslog-page-change-menu')
    .map(([, params]: any[]) => params)

describe('DNSLogPage 内置/自定义双缓存状态', () => {
  beforeEach(() => {
    ipc.handlers = {}
    ipc.on.mockReset().mockImplementation((channel: string, handler: IpcHandler) => {
      ipc.handlers[channel] = handler
    })
    ipc.invoke.mockClear()
    mockInvoke()
    vi.mocked(getRemoteValue).mockReset().mockResolvedValue('')
    vi.mocked(setRemoteValue).mockReset().mockResolvedValue(undefined)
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

  it.each([
    ['custom', 'json', '{\n  "Raw": {"id": 9007199254740993, "path": "/回调"}\n}'],
    ['custom', 'json', '  {"Raw":{"id":9007199254740993}}\n'],
    ['custom', 'http', 'POST /callback HTTP/1.1\r\nHost: example.test\r\n\r\nhello'],
    ['custom', 'plaintext', '(map[string]interface {}) (len=1) {}'],
    ['custom', 'plaintext', '{DNSType:A Token:abc Domain:example.test}'],
    ['builtIn', undefined, 'GET / HTTP/1.1\r\nHost: example.test\r\n\r\n'],
  ] as const)('%s 事件详情保留原文并使用 %s 语言', async (tab, language, raw) => {
    await renderPage()
    if (tab === 'custom') switchTab(tab)
    await clickGenerate()
    await screen.findByText(tab === 'custom' ? CUSTOM_DOMAIN.Domain : BUILTIN_DOMAIN.Domain)
    const channel = tab === 'custom' ? 'QueryDNSLogTokenByScript' : 'QueryDNSLogByToken'
    mockInvoke({
      [channel]: () =>
        Promise.resolve({ Events: [{ ...makeEvent('example.test', 1), Raw: new TextEncoder().encode(raw) }] }),
    })
    clickRefresh()
    fireEvent.click(await screen.findByText('查看首条详情'))
    const detail = await screen.findByTestId('detail')
    expect(detail.textContent).toBe(raw)
    expect(detail.dataset.language).toBe(language)
  })

  it('仅切换页签保留记录，生成成功后关闭另一侧', async () => {
    await renderPage()

    // 内置：生成域名并拉到 2 条记录
    await clickGenerate()
    await waitFor(() => expect(screen.getByText(BUILTIN_DOMAIN.Domain)).toBeInTheDocument())

    mockInvoke({
      QueryDNSLogByToken: () =>
        Promise.resolve({
          Events: [makeEvent(BUILTIN_DOMAIN.Domain, 1), makeEvent(BUILTIN_DOMAIN.Domain, 2)],
        }),
    })
    clickRefresh()
    await waitFor(() => expect(getRecordCount()).toBe(2))

    // 切到自定义：内置状态保留在内存中，但当前展示自定义（空）
    switchTab('custom')
    expect(screen.queryByText(BUILTIN_DOMAIN.Domain)).not.toBeInTheDocument()
    expect(getRecordCount()).toBe(0)
    switchTab('builtIn')
    expect(screen.getByText(BUILTIN_DOMAIN.Domain)).toBeInTheDocument()
    expect(getRecordCount()).toBe(2)

    switchTab('custom')
    await clickGenerate()
    await waitFor(() => expect(screen.getByText(CUSTOM_DOMAIN.Domain)).toBeInTheDocument())
    expect(getChangeMenuCalls().at(-1)).toMatchObject({ dnsLogType: 'builtIn', isReset: true })
    switchTab('builtIn')
    expect(screen.queryByText(BUILTIN_DOMAIN.Domain)).not.toBeInTheDocument()
    expect(getRecordCount()).toBe(0)

    await clickGenerate()
    await screen.findByText(BUILTIN_DOMAIN.Domain)
    switchTab('custom')
    expect(screen.queryByText(CUSTOM_DOMAIN.Domain)).not.toBeInTheDocument()
  })

  it('菜单开启内置也会关闭自定义', async () => {
    await renderPage()
    switchTab('custom')
    await clickGenerate()
    await screen.findByText(CUSTOM_DOMAIN.Domain)
    await emit('dnslog-menu-to-page-callback', MENU_DATA)
    expect(screen.queryByText(CUSTOM_DOMAIN.Domain)).not.toBeInTheDocument()
    switchTab('builtIn')
    expect(screen.getByText(MENU_DATA.domain)).toBeInTheDocument()
  })

  it('关闭内置域会清空页面状态并向菜单发送 isReset', async () => {
    await renderPage()
    await clickGenerate()
    await waitFor(() => expect(screen.getByText(BUILTIN_DOMAIN.Domain)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'YakitButton.close' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.close' }))

    await waitFor(() => expect(screen.queryByText(BUILTIN_DOMAIN.Domain)).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'YakitButton.close' })).not.toBeInTheDocument()
    expect(getRecordCount()).toBe(0)
    const calls = getChangeMenuCalls()
    expect(calls[calls.length - 1]).toMatchObject({
      dnsLogType: 'builtIn',
      token: '',
      domain: '',
      isReset: true,
    })
  })

  it('关闭自定义域只清空自定义页签，不向菜单发送重置', async () => {
    await renderPage()
    switchTab('custom')
    await clickGenerate()
    await waitFor(() => expect(screen.getByText(CUSTOM_DOMAIN.Domain)).toBeInTheDocument())
    const before = getChangeMenuCalls().length

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.close' }))

    await waitFor(() => expect(screen.queryByText(CUSTOM_DOMAIN.Domain)).not.toBeInTheDocument())
    expect(getChangeMenuCalls().length).toBe(before)
  })

  it.each(['直接刷新', '生成失败', '切换页签返回'])('选择插件 B 后%s，仍用插件 A 查询已有域名', async (scenario) => {
    await renderPage()
    switchTab('custom')
    await clickGenerate()
    expect(ipc.invoke).toHaveBeenCalledWith('RequireDNSLogDomainByScript', { ScriptName: 'scriptA' })
    fireEvent.mouseDown(screen.getByRole('combobox'))
    fireEvent.click(await screen.findByText('scriptB', { selector: '.ant-select-item-option-content' }))
    expect(screen.getByText('scriptB', { selector: '.ant-select-selection-item' })).toBeInTheDocument()

    if (scenario === '生成失败') {
      mockInvoke({ RequireDNSLogDomainByScript: () => Promise.reject(new Error('scriptB failed')) })
      await clickGenerate()
      expect(ipc.invoke).toHaveBeenCalledWith('RequireDNSLogDomainByScript', { ScriptName: 'scriptB' })
    } else if (scenario === '切换页签返回') {
      switchTab('builtIn')
      switchTab('custom')
    }

    expect(screen.getByText(CUSTOM_DOMAIN.Domain)).toBeInTheDocument()
    await act(async () => clickRefresh())
    expect(ipc.invoke).toHaveBeenLastCalledWith('QueryDNSLogTokenByScript', {
      Token: CUSTOM_DOMAIN.Token,
      ScriptName: 'scriptA',
    })
  })

  it.each(['builtIn', 'custom'] as const)('%s 生成请求迟到时保留另一页签的新域名和菜单状态', async (first) => {
    const pending = Promise.withResolvers<typeof BUILTIN_DOMAIN>()
    const builtInFirst = first === 'builtIn'
    const channel = builtInFirst ? 'RequireDNSLogDomain' : 'RequireDNSLogDomainByScript'
    mockInvoke({ [channel]: () => pending.promise })
    await renderPage()
    if (!builtInFirst) switchTab('custom')
    await clickGenerate()
    expect(ipc.invoke).toHaveBeenCalledWith(channel, expect.anything())
    switchTab(builtInFirst ? 'custom' : 'builtIn')
    await clickGenerate()
    const latest = builtInFirst ? CUSTOM_DOMAIN : BUILTIN_DOMAIN
    await screen.findByText(latest.Domain)
    const menuCalls = getChangeMenuCalls()

    await act(async () => pending.resolve(builtInFirst ? BUILTIN_DOMAIN : CUSTOM_DOMAIN))
    expect(screen.getByText(latest.Domain)).toBeInTheDocument()
    expect(getChangeMenuCalls()).toEqual(menuCalls)
    switchTab(first)
    expect(screen.queryByRole('button', { name: 'YakitButton.close' })).not.toBeInTheDocument()
  })

  it.each(['builtIn', 'custom'] as const)('%s 重新生成期间关闭，迟到响应不能恢复域名或同步菜单', async (tab) => {
    await renderPage()
    if (tab === 'custom') switchTab(tab)
    await clickGenerate()
    const close = await screen.findByRole('button', { name: 'YakitButton.close' })
    const pending = Promise.withResolvers<typeof BUILTIN_DOMAIN>()
    const generate = vi.fn(() => pending.promise)
    mockInvoke({ [tab === 'builtIn' ? 'RequireDNSLogDomain' : 'RequireDNSLogDomainByScript']: generate })
    await clickGenerate()
    expect(generate).toHaveBeenCalledOnce()
    fireEvent.click(close)
    const menuCalls = getChangeMenuCalls()

    await act(async () => pending.resolve({ Domain: 'late.com', Token: 'late-token' }))
    expect(screen.queryByRole('button', { name: 'YakitButton.close' })).not.toBeInTheDocument()
    expect(getChangeMenuCalls()).toEqual(menuCalls)
  })

  it('卸载后解绑菜单和详情监听，详情消息不再触发查询', async () => {
    await renderPage()
    await emit('dnslog-menu-to-page-callback', MENU_DATA)
    cleanup()
    ipc.invoke.mockClear()
    ipc.handlers['dnslog-info-details-callback']?.({}, makeEvent(MENU_DATA.domain, 1))
    expect(ipc.invoke).not.toHaveBeenCalledWith('QueryDNSLogByToken', expect.anything())
    expect(ipc.handlers['dnslog-menu-to-page-callback']).toBeUndefined()
    expect(ipc.handlers['dnslog-info-details-callback']).toBeUndefined()
  })

  it('菜单同步的地址不完整时不发起查询', async () => {
    await renderPage()
    await emit('dnslog-menu-to-page-callback', MENU_DATA)
    ipc.invoke.mockClear()
    await emit('dnslog-menu-to-page-callback', { ...MENU_DATA, token: '' })
    await emit('dnslog-menu-to-page-callback', { ...MENU_DATA, domain: '' })
    expect(ipc.invoke).not.toHaveBeenCalledWith('QueryDNSLogByToken', expect.anything())
  })

  it('旧域名的迟到查询响应会被丢弃，不覆盖新域名记录', async () => {
    await renderPage()
    await clickGenerate()
    await waitFor(() => expect(screen.getByText(BUILTIN_DOMAIN.Domain)).toBeInTheDocument())

    // 查询 A 挂起
    let resolveA!: (value: { Events: DNSLogEvent[] }) => void
    mockInvoke({
      QueryDNSLogByToken: () =>
        new Promise((resolve) => {
          resolveA = resolve
        }),
    })
    clickRefresh()

    // 再次生成域名（返回另一组域名）→ 地址变化使查询 A 过期
    mockInvoke({
      RequireDNSLogDomain: () => Promise.resolve({ Domain: 'builtin-domain-2.com', Token: 'builtin-token-2' }),
    })
    await clickGenerate()
    await waitFor(() => expect(screen.getByText('builtin-domain-2.com')).toBeInTheDocument())

    // 迟到的旧域名响应到达：记录必须保持为空
    await act(async () => {
      resolveA({ Events: [makeEvent(BUILTIN_DOMAIN.Domain, 1), makeEvent(BUILTIN_DOMAIN.Domain, 2)] })
    })
    expect(getRecordCount()).toBe(0)

    // 新域名发起的查询正常写入
    mockInvoke({
      QueryDNSLogByToken: () => Promise.resolve({ Events: [makeEvent('builtin-domain-2.com', 3)] }),
    })
    clickRefresh()
    await waitFor(() => expect(getRecordCount()).toBe(1))
  })

  it.each(['builtIn', 'custom'] as const)('%s 查询挂起时关闭或菜单重置会立即复位表格 loading', async (tab) => {
    await renderPage()
    if (tab === 'custom') switchTab(tab)
    await clickGenerate()
    await waitFor(() => expect(isTableLoading()).toBe(false))

    const queryChannel = tab === 'builtIn' ? 'QueryDNSLogByToken' : 'QueryDNSLogTokenByScript'
    const pending = Promise.withResolvers<{ Events: DNSLogEvent[] }>()
    mockInvoke({ [queryChannel]: () => pending.promise })

    clickRefresh()
    expect(isTableLoading()).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.close' }))
    expect(isTableLoading()).toBe(false)

    // 迟到的旧请求结束也不影响状态
    await act(async () => pending.resolve({ Events: [makeEvent('stale.com', 1)] }))
    expect(isTableLoading()).toBe(false)
    expect(getRecordCount()).toBe(0)

    if (tab === 'builtIn') {
      // 菜单下发域名触发查询挂起后收到 isReset，同样立即复位 loading
      const pendingMenu = Promise.withResolvers<{ Events: DNSLogEvent[] }>()
      mockInvoke({ QueryDNSLogByToken: () => pendingMenu.promise })
      await emit('dnslog-menu-to-page-callback', MENU_DATA)
      expect(isTableLoading()).toBe(true)

      await emit('dnslog-menu-to-page-callback', { ...MENU_DATA, isReset: true })
      expect(isTableLoading()).toBe(false)

      await act(async () => pendingMenu.resolve({ Events: [makeEvent(MENU_DATA.domain, 2)] }))
      expect(isTableLoading()).toBe(false)
      expect(getRecordCount()).toBe(0)
    }
  })

  it.each(['builtIn', 'custom'] as const)('%s 旧域名的迟到查询不会提前关闭新查询的 loading', async (tab) => {
    await renderPage()
    if (tab === 'custom') switchTab(tab)
    await clickGenerate()
    await waitFor(() => expect(isTableLoading()).toBe(false))

    const queryChannel = tab === 'builtIn' ? 'QueryDNSLogByToken' : 'QueryDNSLogTokenByScript'
    const genChannel = tab === 'builtIn' ? 'RequireDNSLogDomain' : 'RequireDNSLogDomainByScript'

    const pendingA = Promise.withResolvers<{ Events: DNSLogEvent[] }>()
    mockInvoke({ [queryChannel]: () => pendingA.promise })
    clickRefresh()
    expect(isTableLoading()).toBe(true)

    const pendingB = Promise.withResolvers<{ Events: DNSLogEvent[] }>()
    mockInvoke({
      [genChannel]: () => Promise.resolve({ Domain: 'next-domain.com', Token: 'next-token' }),
      [queryChannel]: () => pendingB.promise,
    })
    await clickGenerate()
    await screen.findByText('next-domain.com')
    await waitFor(() => expect(isTableLoading()).toBe(false))

    clickRefresh()
    expect(isTableLoading()).toBe(true)

    // 旧查询迟到完成：不得关闭新查询的 loading，也不得写入记录
    await act(async () => pendingA.resolve({ Events: [makeEvent('stale.com', 1)] }))
    expect(isTableLoading()).toBe(true)
    expect(getRecordCount()).toBe(0)

    // 新查询完成：正常结束 loading 并展示记录
    await act(async () => pendingB.resolve({ Events: [makeEvent('next-domain.com', 2)] }))
    expect(isTableLoading()).toBe(false)
    expect(getRecordCount()).toBe(1)
  })

  it('自动刷新开关按页签独立持久化', async () => {
    await renderPage()
    // 页面内两个开关：仅 A 记录在前，自动刷新在后
    fireEvent.click(screen.getAllByRole('switch')[1])
    await waitFor(() =>
      expect(setRemoteValue).toHaveBeenCalledWith('DNS_LOG_COMMON_CACHE', JSON.stringify({ autoQuery: true })),
    )

    switchTab('custom')
    expect(screen.getAllByRole('switch')[1]).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(screen.getAllByRole('switch')[1])
    await waitFor(() =>
      expect(setRemoteValue).toHaveBeenCalledWith('DNS_LOG_COMMON_CACHE_CUSTOM', JSON.stringify({ autoQuery: true })),
    )

    // 切回内置：内置页签的开状态保留
    switchTab('builtIn')
    expect(screen.getAllByRole('switch')[1]).toHaveAttribute('aria-checked', 'true')
  })
})

describe('DNSLogPage 与菜单的初始化同步', () => {
  beforeEach(() => {
    ipc.handlers = {}
    ipc.on.mockReset().mockImplementation((channel: string, handler: IpcHandler) => {
      ipc.handlers[channel] = handler
    })
    ipc.invoke.mockClear()
    vi.mocked(getRemoteValue).mockReset().mockResolvedValue('')
    vi.mocked(setRemoteValue).mockReset().mockResolvedValue(undefined)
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

  it('挂载时同步菜单域名并立即用新 token 查询，菜单重置时清空', async () => {
    mockInvoke({
      'dnslog-page-to-menu': () => {
        // 模拟菜单收到页面请求后回投配置
        setTimeout(() => {
          act(() => {
            ipc.handlers['dnslog-menu-to-page-callback']?.({}, MENU_DATA)
          })
        }, 0)
        return Promise.resolve(undefined)
      },
      QueryDNSLogByToken: () => Promise.resolve({ Events: [makeEvent(MENU_DATA.domain, 1)] }),
    })

    render(<DNSLogPage />)

    // 域名同步到页面
    await waitFor(() => expect(screen.getByText(MENU_DATA.domain)).toBeInTheDocument())
    // changeDomain 同步更新地址引用，查询必须携带菜单 token（而不是空串）
    expect(ipc.invoke).toHaveBeenCalledWith('QueryDNSLogByToken', expect.objectContaining({ Token: MENU_DATA.token }))
    await waitFor(() => expect(getRecordCount()).toBe(1))

    // 菜单重置：清空页面内置域
    await emit('dnslog-menu-to-page-callback', { ...MENU_DATA, isReset: true })
    await waitFor(() => expect(screen.queryByText(MENU_DATA.domain)).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'YakitButton.close' })).not.toBeInTheDocument()
  })
})
