import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GlobalProxyRulesConfig } from '@/apiUtils/grpc'
import { grpcGetGlobalProxyRulesConfig, grpcSetGlobalProxyRulesConfig } from '@/apiUtils/grpc'
import { isSameProxyEndpoint, parseUrl } from '../index'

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

  it('decodes percent-encoded and non-ascii credentials', () => {
    expect(parseUrl('socks5://demo:p%40ss@127.0.0.1:1080')).toEqual({
      Url: 'socks5://127.0.0.1:1080',
      UserName: 'demo',
      Password: 'p@ss',
    })
    expect(parseUrl('socks5://测试:密码@127.0.0.1:1080')).toEqual({
      Url: 'socks5://127.0.0.1:1080',
      UserName: '测试',
      Password: '密码',
    })
  })
})

describe('isSameProxyEndpoint', () => {
  it('matches percent-encoded url credentials with form plaintext', () => {
    expect(
      isSameProxyEndpoint(
        { Url: 'socks5://demo:p%40ss@127.0.0.1:1080', UserName: '', Password: '' },
        { Url: 'socks5://127.0.0.1:1080', UserName: 'demo', Password: 'p@ss' },
      ),
    ).toBe(true)
    expect(
      isSameProxyEndpoint(parseUrl('socks5://demo:p%40ss@127.0.0.1:1080'), {
        Url: 'socks5://127.0.0.1:1080',
        UserName: 'demo',
        Password: 'p@ss',
      }),
    ).toBe(true)
  })

  it('matches non-ascii url credentials with form plaintext', () => {
    expect(
      isSameProxyEndpoint(
        { Url: 'socks5://测试:密码@127.0.0.1:1080', UserName: '', Password: '' },
        { Url: 'socks5://127.0.0.1:1080', UserName: '测试', Password: '密码' },
      ),
    ).toBe(true)
    expect(
      isSameProxyEndpoint(parseUrl('socks5://测试:密码@127.0.0.1:1080'), {
        Url: 'socks5://127.0.0.1:1080',
        UserName: '测试',
        Password: '密码',
      }),
    ).toBe(true)
  })

  it('falls back to url credentials unless both form username and password are set', () => {
    const urlAuth = { Url: 'socks5://u1:p1@127.0.0.1:1080', UserName: '', Password: '' }
    const mixedUser = { Url: 'socks5://u1:p1@127.0.0.1:1080', UserName: 'u2', Password: '' }
    const mixedPassword = { Url: 'socks5://u1:p1@127.0.0.1:1080', UserName: '', Password: 'p2' }
    const inventedAuth = { Url: 'socks5://127.0.0.1:1080', UserName: 'u2', Password: 'p1' }

    expect(isSameProxyEndpoint(mixedUser, inventedAuth)).toBe(false)
    expect(isSameProxyEndpoint(mixedUser, urlAuth)).toBe(true)
    expect(isSameProxyEndpoint(mixedPassword, urlAuth)).toBe(true)
  })

  it('does not treat a literal percent-encoded form password as the decoded password', () => {
    expect(
      isSameProxyEndpoint(
        { Url: 'socks5://127.0.0.1:1080', UserName: 'demo', Password: 'p%40ss' },
        { Url: 'socks5://127.0.0.1:1080', UserName: 'demo', Password: 'p@ss' },
      ),
    ).toBe(false)
  })

  it('keeps a single form username when the url has no embedded credentials', () => {
    const noAuth = { Url: 'http://127.0.0.1:8080', UserName: '', Password: '' }
    const otherUser = { Url: 'http://127.0.0.1:8080', UserName: 'other', Password: '' }
    const adminUser = { Url: 'http://127.0.0.1:8080', UserName: 'admin', Password: '' }

    expect(isSameProxyEndpoint(otherUser, noAuth)).toBe(false)
    expect(isSameProxyEndpoint(otherUser, adminUser)).toBe(false)
    expect(isSameProxyEndpoint(parseUrl('http://admin@127.0.0.1:8080'), noAuth)).toBe(false)
  })

  it('matches a username-only url with its parseUrl result and form username field', () => {
    const raw = { Url: 'socks5://admin@127.0.0.1:1080', UserName: '', Password: '' }
    const parsed = parseUrl(raw.Url)
    const formUser = { Url: 'socks5://127.0.0.1:1080', UserName: 'admin', Password: '' }

    expect(parsed).toEqual({
      Url: 'socks5://127.0.0.1:1080',
      UserName: 'admin',
      Password: '',
    })
    expect(isSameProxyEndpoint(raw, parsed)).toBe(true)
    expect(isSameProxyEndpoint(raw, formUser)).toBe(true)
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

  it('skips encoded credentials that already exist and saves decoded new credentials', async () => {
    const Url = 'socks5://127.0.0.1:1080'
    const { result } = await renderProxy({
      Endpoints: [{ Id: 'ep-1', Name: Url, Url, UserName: 'demo', Password: 'p@ss' }],
      Routes: [],
    })
    result.current.checkProxyEndpoints(['socks5://demo:p%40ss@127.0.0.1:1080', 'socks5://测试:密码@127.0.0.1:1080'])
    await waitFor(() => expect(grpcSetGlobalProxyRulesConfig).toHaveBeenCalledTimes(1))
    expect(vi.mocked(grpcSetGlobalProxyRulesConfig).mock.calls[0][0].Endpoints).toHaveLength(2)
    expect(vi.mocked(grpcSetGlobalProxyRulesConfig).mock.calls[0][0].Endpoints[1]).toMatchObject({
      Url,
      UserName: '测试',
      Password: '密码',
    })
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

  it('adds a username-only proxy when an unauthenticated node already exists', async () => {
    const Url = 'http://127.0.0.1:8080'
    const { result } = await renderProxy({
      Endpoints: [{ Id: 'ep-1', Name: Url, Url, UserName: 'other', Password: '' }],
      Routes: [],
    })
    result.current.checkProxyEndpoints(['http://127.0.0.1:8080', 'http://admin@127.0.0.1:8080'])
    await waitFor(() => expect(grpcSetGlobalProxyRulesConfig).toHaveBeenCalledTimes(1))
    expect(vi.mocked(grpcSetGlobalProxyRulesConfig).mock.calls[0][0].Endpoints).toHaveLength(3)
  })

  it('does not add a username-only url that already exists as a stored raw url', async () => {
    const Url = 'socks5://admin@127.0.0.1:1080'
    const { result } = await renderProxy({
      Endpoints: [{ Id: 'ep-1', Name: Url, Url, UserName: '', Password: '' }],
      Routes: [],
    })
    result.current.checkProxyEndpoints(['socks5://admin@127.0.0.1:1080'])
    expect(grpcSetGlobalProxyRulesConfig).not.toHaveBeenCalled()
  })

  it('skips empty values, route ids, and existing endpoint ids', async () => {
    const Url = 'http://127.0.0.1:8080'
    const initial = {
      Endpoints: [{ Id: 'ep-1', Name: Url, Url, UserName: '', Password: '' }],
      Routes: [{ Id: 'route-1', Name: 'group', Patterns: [], EndpointIds: ['ep-1'] }],
    }
    const { result } = await renderProxy(initial)
    result.current.checkProxyEndpoints(['', 'route-1', 'ep-1'])
    expect(grpcSetGlobalProxyRulesConfig).not.toHaveBeenCalled()
    expect(result.current.proxyConfig.Endpoints).toHaveLength(1)
  })
})

describe('comparePointUrl', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('percent-encodes plaintext credentials so reserved characters round-trip', async () => {
    const endpoint = {
      Id: 'ep-1',
      Name: 'socks5://127.0.0.1:1080',
      Url: 'socks5://127.0.0.1:1080',
      UserName: 'demo:user',
      Password: 'p/ss?#%40 密码',
    }
    const initial: GlobalProxyRulesConfig = { Endpoints: [endpoint], Routes: [] }
    vi.mocked(grpcGetGlobalProxyRulesConfig).mockResolvedValue(initial)
    const { useProxy } = await import('../index')
    const { result } = renderHook(() => useProxy())
    await waitFor(() => expect(result.current.proxyConfig).toEqual(initial))

    const proxyUrl = result.current.comparePointUrl('ep-1')
    expect(proxyUrl).toBe('socks5://demo%3Auser:p%2Fss%3F%23%2540%20%E5%AF%86%E7%A0%81@127.0.0.1:1080')
    expect(parseUrl(proxyUrl)).toEqual({
      Url: 'socks5://127.0.0.1:1080',
      UserName: 'demo:user',
      Password: 'p/ss?#%40 密码',
    })
  })
})
