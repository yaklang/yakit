import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { GlobalProxyRulesConfig } from '@/apiUtils/grpc'
import type * as UseProxyModule from '@/hook/useProxy'
import { yakitNotify } from '@/utils/notification'
import ProxyRulesConfig, { ProxyTest } from '../ProxyRulesConfig'

const invoke = vi.hoisted(() => {
  const invoke = vi.fn()
  Object.assign(window, { require: () => ({ ipcRenderer: { invoke } }) })
  return invoke
})
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18n: { language: 'zh' } }),
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn(), yakitFailed: vi.fn() }))
vi.mock('@/apiUtils/grpc', () => ({ grpcFetchLocalYakVersion: async () => '1.4.4' }))
// 隔离 useProxy 的模块级缓存，保留真实的节点判重逻辑。
vi.mock('@/hook/useProxy', async (importOriginal) => ({
  ...(await importOriginal<typeof UseProxyModule>()),
  useProxy: () => ({
    proxyConfig: config,
    saveProxyConfig: async (value: GlobalProxyRulesConfig, onSaved?: () => void) => {
      config = value
      onSaved?.()
    },
  }),
}))

const Url = 'socks5://127.0.0.1:1080'
const endpoint = { Id: 'ep-1', Name: Url, Url, UserName: 'demo', Password: 'pass' }
const otherUrl = 'http://127.0.0.1:8080'
const other = { Id: 'ep-2', Name: otherUrl, Url: otherUrl, UserName: 'other', Password: '' }
let config: GlobalProxyRulesConfig = { Endpoints: [endpoint, other], Routes: [] }
const getEndpointRow = (id: string) => document.querySelector<HTMLTableRowElement>(`tr[data-row-key="${id}"]`)!
const clickEndpointEdit = (id: string) =>
  fireEvent.click(within(getEndpointRow(id)).getByRole('button', { name: 'YakitButton.edit' }))

beforeEach(() => {
  config = { Endpoints: [endpoint, other], Routes: [] }
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('代理检测选中节点后按 Tab 移至目标输入框，保留原节点', async () => {
  const user = userEvent.setup()
  invoke.mockResolvedValueOnce({ Ok: true, Reason: 'OK' })
  render(<ProxyTest />)
  await user.click(screen.getByText('ProxyConfig.proxyDetection'))
  const input = await screen.findByRole('combobox')
  await user.click(input)
  await user.click(await screen.findByText(Url, { selector: '.ant-select-item-option-content' }))
  expect(fireEvent.keyDown(input, { key: 'Tab', code: 'Tab', keyCode: 9, which: 9 })).toBe(true)
  await user.tab()
  expect(screen.getByDisplayValue('cip.cc')).toHaveFocus()
  await user.click(screen.getByText('ProxyConfig.detectionStart'))
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('CheckProxyAlive', { Target: 'cip.cc', EndpointId: endpoint.Id }),
  )
})

describe('ProxyRulesConfig duplicate endpoints', () => {
  it.each(['新增', '修改'])('%s时拦截地址、用户名、密码都相同的节点', async (action) => {
    render(<ProxyRulesConfig />)
    await screen.findByText(otherUrl)
    const before = config
    if (action === '新增') {
      fireEvent.click(screen.getByText('ProxyConfig.add_new_point'))
      fireEvent.change(await screen.findByPlaceholderText('ProxyConfig.example_proxy_address'), {
        target: { value: Url },
      })
      fireEvent.change(screen.getByPlaceholderText('AgentConfigModal.please_enter_username'), {
        target: { value: 'demo' },
      })
      fireEvent.change(screen.getByPlaceholderText('AgentConfigModal.please_enter_password'), {
        target: { value: 'pass' },
      })
    } else {
      clickEndpointEdit('ep-2')
      fireEvent.change(await screen.findByDisplayValue(otherUrl), { target: { value: Url } })
      fireEvent.change(screen.getByPlaceholderText('AgentConfigModal.please_enter_username'), {
        target: { value: 'demo' },
      })
      fireEvent.change(screen.getByPlaceholderText('AgentConfigModal.please_enter_password'), {
        target: { value: 'pass' },
      })
    }
    fireEvent.click(screen.getByText('YakitButton.save'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'ProxyConfig.duplicate_point'))
    expect(screen.getByText('YakitButton.save')).toBeTruthy()
    expect(config).toBe(before)
  })

  it('新增时拦截末尾斜杠等价节点', async () => {
    render(<ProxyRulesConfig />)
    await screen.findByText(otherUrl)
    const before = config
    fireEvent.click(screen.getByText('ProxyConfig.add_new_point'))
    fireEvent.change(await screen.findByPlaceholderText('ProxyConfig.example_proxy_address'), {
      target: { value: `${otherUrl}/` },
    })
    fireEvent.change(screen.getByPlaceholderText('AgentConfigModal.please_enter_username'), {
      target: { value: 'other' },
    })
    fireEvent.click(screen.getByText('YakitButton.save'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'ProxyConfig.duplicate_point'))
    expect(config).toBe(before)
  })

  it('新增时拦截地址内认证等价节点', async () => {
    const authUrl = 'http://127.0.0.1:8081'
    config = {
      Endpoints: [endpoint, other, { Id: 'ep-3', Name: authUrl, Url: authUrl, UserName: 'demo', Password: 'pass' }],
      Routes: [],
    }
    render(<ProxyRulesConfig />)
    await screen.findByText(authUrl)
    const before = config
    fireEvent.click(screen.getByText('ProxyConfig.add_new_point'))
    fireEvent.change(await screen.findByPlaceholderText('ProxyConfig.example_proxy_address'), {
      target: { value: 'http://demo:pass@127.0.0.1:8081' },
    })
    fireEvent.click(screen.getByText('YakitButton.save'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'ProxyConfig.duplicate_point'))
    expect(config).toBe(before)
  })

  it('新增时拦截仅主机名大小写不同的 socks 节点', async () => {
    const hostUrl = 'socks5://example.com:1080'
    config = {
      Endpoints: [{ Id: 'ep-1', Name: hostUrl, Url: hostUrl, UserName: '', Password: '' }],
      Routes: [],
    }
    render(<ProxyRulesConfig />)
    await screen.findByText(hostUrl)
    const before = config
    fireEvent.click(screen.getByText('ProxyConfig.add_new_point'))
    fireEvent.change(await screen.findByPlaceholderText('ProxyConfig.example_proxy_address'), {
      target: { value: 'socks5://EXAMPLE.com:1080' },
    })
    fireEvent.click(screen.getByText('YakitButton.save'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'ProxyConfig.duplicate_point'))
    expect(config).toBe(before)
  })

  it.each([
    ['用户名', 'other', 'pass'],
    ['密码', 'demo', 'other-pass'],
  ])('新增时同地址不同%s不拦截', async (_field, UserName, Password) => {
    render(<ProxyRulesConfig />)
    await screen.findByText(otherUrl)
    const before = config
    fireEvent.click(screen.getByText('ProxyConfig.add_new_point'))
    fireEvent.change(await screen.findByPlaceholderText('ProxyConfig.example_proxy_address'), {
      target: { value: Url },
    })
    fireEvent.change(screen.getByPlaceholderText('AgentConfigModal.please_enter_username'), {
      target: { value: UserName },
    })
    fireEvent.change(screen.getByPlaceholderText('AgentConfigModal.please_enter_password'), {
      target: { value: Password },
    })
    fireEvent.click(screen.getByText('YakitButton.save'))
    await waitFor(() => expect(config).not.toBe(before))
    expect(config.Endpoints).toHaveLength(before.Endpoints.length + 1)
    expect(yakitNotify).not.toHaveBeenCalled()
  })

  it('原样保存节点时排除自身', async () => {
    render(<ProxyRulesConfig />)
    await screen.findByText(otherUrl)
    clickEndpointEdit('ep-2')
    await screen.findByDisplayValue(otherUrl)
    const before = config
    fireEvent.click(screen.getByText('YakitButton.save'))
    await waitFor(() => expect(config).not.toBe(before))
    expect(config.Endpoints).toEqual(before.Endpoints)
    expect(yakitNotify).not.toHaveBeenCalled()
  })
})
