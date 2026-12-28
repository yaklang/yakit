import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn(),
  },
}))

vi.mock('hpagent', () => ({
  HttpsProxyAgent: class MockHttpsProxyAgent {
    constructor(options) {
      this.options = options
    }
  },
}))

const { createHttpsAgent } = require('../httpServer')

describe('createHttpsAgent', () => {
  it('enables TLS certificate verification by default without a proxy', () => {
    const agent = createHttpsAgent({})
    expect(agent.options.rejectUnauthorized).toBe(true)
  })

  it('enables TLS certificate verification by default with an HTTPS proxy', () => {
    const agent = createHttpsAgent({ HTTPS_PROXY: 'http://127.0.0.1:8080' })
    expect(agent.options.proxy).toBe('http://127.0.0.1:8080')
    expect(agent.options.rejectUnauthorized).toBe(true)
  })

  it('allows opting out of TLS verification only when YAKIT_INSECURE_TLS is explicitly enabled', () => {
    const directAgent = createHttpsAgent({ YAKIT_INSECURE_TLS: '1' })
    expect(directAgent.options.rejectUnauthorized).toBe(false)

    const proxyAgent = createHttpsAgent({
      https_proxy: 'http://127.0.0.1:8080',
      YAKIT_INSECURE_TLS: 'true',
    })
    expect(proxyAgent.options.rejectUnauthorized).toBe(false)
  })
})
