import { ipcRendererMock as ipc, resetIpcMocks } from '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { EventEmitter } from 'node:events'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DNS_LOG_PAGE_UPDATE_TOKEN } from '@/pages/dnslog/dnslogDefaults'
import type { SendMenuDnslogProps } from '@/pages/dnslog/DNSLogPage'
import { getRemoteValue } from '@/utils/kv'
import { MenuDNSLog } from '../MenuDNSLog'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))
vi.mock('@/utils/kv', () => ({ getRemoteValue: vi.fn(), setRemoteValue: vi.fn() }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/utils/tool', () => ({ JSONParseLog: JSON.parse }))
// 直接显示弹层内容，便于同时检查记录和总数。
vi.mock('@/components/yakitUI/YakitPopover/YakitPopover', () => ({
  YakitPopover: ({ content }: { content: React.ReactNode }) => <section>{content}</section>,
}))

const events = new EventEmitter()
const syncChannel = 'dnslog-page-change-menu-callback'
const requestChannel = 'dnslog-page-to-menu-callback'
const builtIn: SendMenuDnslogProps = {
  dnsLogType: 'builtIn',
  token: 'token-a',
  domain: 'a.example.com',
  onlyARecord: false,
}
const record = { RemoteAddr: '192.0.2.1:53', RemoteIP: '192.0.2.1', DNSType: 'A', Timestamp: 1700000000 }

const syncPage = async (data: SendMenuDnslogProps) => {
  await act(async () => {
    events.emit(syncChannel, {}, data)
  })
}

const generate = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Layout.MenuDNSLog.generateDomain' }))
  })
}

describe('MenuDNSLog', () => {
  beforeEach(async () => {
    vi.useFakeTimers()
    resetIpcMocks()
    ipc.on.mockImplementation((channel, handler) => events.on(channel, handler))
    ipc.removeAllListeners.mockImplementation((channel) => events.removeAllListeners(channel))
    ipc.invoke.mockResolvedValue({ Events: [record] })
    vi.mocked(getRemoteValue).mockResolvedValue('')
    await act(async () => {
      render(<MenuDNSLog />)
    })
  })

  afterEach(() => {
    cleanup()
    events.removeAllListeners()
    vi.useRealTimers()
  })

  it('页面重置后清空域名、记录和总数，并停止轮询', async () => {
    await syncPage(builtIn)
    expect(screen.getByText(builtIn.domain)).toBeInTheDocument()
    expect(screen.getByText('Total')).toHaveTextContent('Total 1')
    expect(screen.getAllByText(record.RemoteIP)).not.toHaveLength(0)

    await syncPage({ ...builtIn, isReset: true, token: '', domain: '' })
    expect(screen.queryByText(builtIn.domain)).not.toBeInTheDocument()
    expect(screen.queryAllByText(record.RemoteIP)).toHaveLength(0)
    expect(screen.getByText('Total')).toHaveTextContent('Total 0')
    expect(screen.getByRole('button', { name: 'Layout.MenuDNSLog.generateDomain' })).toBeEnabled()
    ipc.invoke.mockClear()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(ipc.invoke).not.toHaveBeenCalled()
  })

  it('切换内置域名后，迟到的旧 token 查询不能覆盖新记录和总数', async () => {
    const pending = Promise.withResolvers<{ Events: (typeof record)[] }>()
    ipc.invoke.mockReturnValueOnce(pending.promise)
    await syncPage(builtIn)
    expect(ipc.invoke).toHaveBeenCalledWith('QueryDNSLogByToken', expect.objectContaining({ Token: builtIn.token }))
    await syncPage({ ...builtIn, token: 'token-b', domain: 'b.example.com' })
    expect(ipc.invoke).toHaveBeenCalledWith('QueryDNSLogByToken', expect.objectContaining({ Token: 'token-b' }))
    expect(screen.getByText('Total')).toHaveTextContent('Total 1')

    await act(async () => pending.resolve({ Events: [] }))
    expect(screen.getAllByText(record.RemoteIP)).not.toHaveLength(0)
    expect(screen.getByText('Total')).toHaveTextContent('Total 1')
  })

  it('忽略自定义域名同步，保留内置地址和仅 A 记录设置', async () => {
    await syncPage(builtIn)
    ipc.invoke.mockClear()
    await syncPage({ dnsLogType: 'custom', token: 'custom', domain: 'custom.example.com', onlyARecord: true })
    expect(ipc.invoke).not.toHaveBeenCalled()
    events.emit(requestChannel)
    expect(ipc.invoke).toHaveBeenCalledWith(
      'dnslog-menu-to-page',
      expect.objectContaining({ token: builtIn.token, domain: builtIn.domain, onlyARecord: false }),
    )
  })

  it('历史自定义缓存回退到默认内置生成，并将有效地址同步给页面', async () => {
    vi.mocked(getRemoteValue).mockResolvedValueOnce(JSON.stringify({ type: 'custom', ScriptName: 'scriptA' }))
    ipc.invoke.mockResolvedValueOnce({ Token: builtIn.token, Domain: builtIn.domain })
    await generate()
    expect(getRemoteValue).toHaveBeenCalledWith(DNS_LOG_PAGE_UPDATE_TOKEN)
    expect(ipc.invoke).toHaveBeenCalledWith('RequireDNSLogDomain', { Addr: '' })
    expect(ipc.invoke).not.toHaveBeenCalledWith('RequireDNSLogDomainByScript', expect.anything())
    expect(ipc.invoke).toHaveBeenCalledWith(
      'dnslog-menu-to-page',
      expect.objectContaining({ token: builtIn.token, domain: builtIn.domain }),
    )
    expect(screen.getByText(builtIn.domain)).toBeInTheDocument()
  })

  it('内置缓存保留平台和本地生成选项', async () => {
    const params = { Addr: '', DNSMode: 'platformA', UseLocal: true }
    vi.mocked(getRemoteValue).mockResolvedValueOnce(JSON.stringify({ type: 'builtIn', ...params }))
    ipc.invoke.mockResolvedValueOnce({ Token: builtIn.token, Domain: builtIn.domain })
    await generate()
    expect(ipc.invoke).toHaveBeenCalledWith('RequireDNSLogDomain', params)
  })

  it.each([
    { Token: '', Domain: builtIn.domain },
    { Token: builtIn.token, Domain: '' },
  ])('生成结果不完整时不展示、不同步也不查询 %j', async (response) => {
    ipc.invoke.mockResolvedValueOnce(response)
    await generate()
    expect(ipc.invoke).toHaveBeenCalledWith('RequireDNSLogDomain', { Addr: '' })
    expect(ipc.invoke).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(builtIn.domain)).not.toBeInTheDocument()
  })

  it('卸载时解绑页面请求和配置同步监听', () => {
    expect(events.listenerCount(requestChannel)).toBe(1)
    expect(events.listenerCount(syncChannel)).toBe(1)
    cleanup()
    expect(events.listenerCount(requestChannel)).toBe(0)
    expect(events.listenerCount(syncChannel)).toBe(0)
  })
})
