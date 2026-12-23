import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GlobalProxyRulesConfig } from '@/apiUtils/grpc'
import { grpcGetGlobalProxyRulesConfig, grpcSetGlobalProxyRulesConfig } from '@/apiUtils/grpc'
import { parseUrl } from '../index'

vi.mock('@/apiUtils/grpc', () => ({
  grpcGetGlobalProxyRulesConfig: vi.fn(),
  grpcSetGlobalProxyRulesConfig: vi.fn(),
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

describe('parseUrl', () => {
  it.each(['socks5', 'http'])('keeps host and port for %s proxies', (scheme) => {
    expect(parseUrl(`${scheme}://admin:123456@127.0.0.1:1080/`)).toEqual({
      Url: `${scheme}://127.0.0.1:1080`,
      UserName: 'admin',
      Password: '123456',
    })
  })

  it('lowercases socks host so EXAMPLE.com matches example.com', () => {
    expect(parseUrl('socks5://EXAMPLE.com:1080').Url).toBe('socks5://example.com:1080')
  })
})

describe('checkProxyEndpoints', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.mocked(grpcSetGlobalProxyRulesConfig).mockReset().mockResolvedValue(null)
  })

  const renderProxy = async (initial: GlobalProxyRulesConfig) => {
    vi.mocked(grpcGetGlobalProxyRulesConfig).mockResolvedValue(initial)
    const { useProxy } = await import('../index')
    const hook = renderHook(() => useProxy())
    await waitFor(() => expect(hook.result.current.proxyConfig).toEqual(initial))
    return hook
  }

  it('does not add the same proxy again when input only differs by slash or credentials placement', async () => {
    const Url = 'http://127.0.0.1:8080'
    const initial = {
      Endpoints: [{ Id: 'ep-1', Name: Url, Url, UserName: '', Password: '' }],
      Routes: [],
    }
    const { result } = await renderProxy(initial)
    result.current.checkProxyEndpoints([`${Url}/`, Url])
    expect(grpcSetGlobalProxyRulesConfig).not.toHaveBeenCalled()
  })

  it('adds only one endpoint when the same call contains two equivalent new addresses', async () => {
    const { result } = await renderProxy({ Endpoints: [], Routes: [] })
    result.current.checkProxyEndpoints(['http://127.0.0.1:8080/', 'http://127.0.0.1:8080'])
    await waitFor(() => expect(grpcSetGlobalProxyRulesConfig).toHaveBeenCalledTimes(1))
    expect(vi.mocked(grpcSetGlobalProxyRulesConfig).mock.calls[0][0].Endpoints).toHaveLength(1)
    expect(vi.mocked(grpcSetGlobalProxyRulesConfig).mock.calls[0][0].Endpoints[0]).toMatchObject({
      Url: 'http://127.0.0.1:8080',
    })
  })

  it('adds a socks proxy with host kept', async () => {
    const { result } = await renderProxy({ Endpoints: [], Routes: [] })
    result.current.checkProxyEndpoints(['socks5://admin:123456@127.0.0.1:1080'])
    await waitFor(() => expect(grpcSetGlobalProxyRulesConfig).toHaveBeenCalledTimes(1))
    expect(vi.mocked(grpcSetGlobalProxyRulesConfig).mock.calls[0][0].Endpoints[0]).toMatchObject({
      Url: 'socks5://127.0.0.1:1080',
      UserName: 'admin',
      Password: '123456',
    })
  })

  it('does not add a socks proxy that already exists with the same auth', async () => {
    const Url = 'socks5://127.0.0.1:1080'
    const { result } = await renderProxy({
      Endpoints: [{ Id: 'ep-1', Name: Url, Url, UserName: 'admin', Password: '123456' }],
      Routes: [],
    })
    result.current.checkProxyEndpoints(['socks5://admin:123456@127.0.0.1:1080'])
    expect(grpcSetGlobalProxyRulesConfig).not.toHaveBeenCalled()
  })

  it('does not add a socks proxy that only differs by host case', async () => {
    const Url = 'socks5://example.com:1080'
    const { result } = await renderProxy({
      Endpoints: [{ Id: 'ep-1', Name: Url, Url, UserName: '', Password: '' }],
      Routes: [],
    })
    result.current.checkProxyEndpoints(['socks5://EXAMPLE.com:1080'])
    expect(grpcSetGlobalProxyRulesConfig).not.toHaveBeenCalled()
  })

  it.each([
    ['username', 'socks5://other:123456@127.0.0.1:1080'],
    ['password', 'socks5://admin:654321@127.0.0.1:1080'],
  ])('adds a proxy when the url matches but %s differs', async (_field, input) => {
    const Url = 'socks5://127.0.0.1:1080'
    const { result } = await renderProxy({
      Endpoints: [{ Id: 'ep-1', Name: Url, Url, UserName: 'admin', Password: '123456' }],
      Routes: [],
    })
    result.current.checkProxyEndpoints([input])
    await waitFor(() => expect(grpcSetGlobalProxyRulesConfig).toHaveBeenCalledTimes(1))
    expect(vi.mocked(grpcSetGlobalProxyRulesConfig).mock.calls[0][0].Endpoints).toHaveLength(2)
  })

  it('treats stored slash or credential-in-url nodes as the same proxy', async () => {
    const { result } = await renderProxy({
      Endpoints: [
        {
          Id: 'ep-1',
          Name: 'http://127.0.0.1:8080/',
          Url: 'http://127.0.0.1:8080/',
          UserName: '',
          Password: '',
        },
        {
          Id: 'ep-2',
          Name: 'http://demo:pass@127.0.0.1:8081',
          Url: 'http://demo:pass@127.0.0.1:8081',
          UserName: '',
          Password: '',
        },
      ],
      Routes: [],
    })
    result.current.checkProxyEndpoints(['http://127.0.0.1:8080', 'http://demo:pass@127.0.0.1:8081'])
    expect(grpcSetGlobalProxyRulesConfig).not.toHaveBeenCalled()
  })
})
