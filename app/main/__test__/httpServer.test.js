// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'
import vm from 'node:vm'

const require = createRequire(import.meta.url)
const axios = require('axios')
const { createHttpsAgent } = require('../httpsAgent')
const caFile = fileURLToPath(new URL('./fixtures/tls/localhost.pem', import.meta.url))
const keyFile = fileURLToPath(new URL('./fixtures/tls/localhost-key.pem', import.meta.url))
const tlsFixture = { cert: readFileSync(caFile), key: readFileSync(keyFile) }

const servers = []
const sockets = new Set()
let targetUrl
let httpProxyUrl
let httpsProxyUrl
let targetAddress

function track(socket) {
  sockets.add(socket)
  socket.once('close', () => sockets.delete(socket))
}

async function listen(server) {
  servers.push(server)
  server.on('connection', track)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return server.address().port
}

// A test-only CONNECT server can forward only to the fixed local fixture, never a remote host.
function localProxy(server) {
  server.on('connect', (req, client, head) => {
    if (req.url !== targetAddress) {
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n')
      return
    }
    const upstream = net.connect(Number(targetAddress.split(':')[1]), '127.0.0.1')
    track(upstream)
    upstream.on('error', () => client.destroy())
    client.on('error', () => upstream.destroy())
    client.on('close', () => upstream.destroy())
    upstream.on('close', () => client.destroy())
    upstream.once('connect', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) upstream.write(head)
      client.pipe(upstream).pipe(client)
    })
  })
  return server
}

beforeAll(async () => {
  const target = https.createServer(tlsFixture, (_req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ ok: true }))
  })
  const targetPort = await listen(target)
  targetAddress = `127.0.0.1:${targetPort}`
  targetUrl = `https://${targetAddress}`
  httpProxyUrl = `http://127.0.0.1:${await listen(localProxy(http.createServer()))}`
  httpsProxyUrl = `https://127.0.0.1:${await listen(localProxy(https.createServer(tlsFixture)))}`
})

afterAll(async () => {
  for (const socket of sockets) socket.destroy()
  await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))))
})

async function request(env) {
  const agent = createHttpsAgent(env)
  try {
    return await axios.get(targetUrl, { httpsAgent: agent, proxy: false, timeout: 3000 })
  } finally {
    agent.destroy()
  }
}

describe('shared HTTPS certificate policy', () => {
  it.each(['direct', 'HTTP proxy'])('rejects an untrusted target by default (%s)', async (kind) => {
    const env = kind === 'direct' ? {} : { HTTPS_PROXY: httpProxyUrl }
    await expect(request(env)).rejects.toMatchObject({ code: 'DEPTH_ZERO_SELF_SIGNED_CERT' })
  })

  it.each(['direct', 'HTTP proxy', 'HTTPS proxy'])('trusts an explicitly configured CA (%s)', async (kind) => {
    const env = { YAKIT_TLS_CA_FILE: caFile }
    if (kind === 'HTTP proxy') env.HTTPS_PROXY = httpProxyUrl
    if (kind === 'HTTPS proxy') env.HTTPS_PROXY = httpsProxyUrl
    const result = await request(env)
    expect(result.status).toBe(200)
    expect(result.data).toEqual({ ok: true })
  })

  it('retains default trust roots when adding an enterprise CA', () => {
    const agent = createHttpsAgent({ YAKIT_TLS_CA_FILE: caFile })
    try {
      const roots =
        typeof tls.getCACertificates === 'function' ? tls.getCACertificates('default') : tls.rootCertificates
      expect(agent.options.ca).toEqual(expect.arrayContaining(roots))
      expect(agent.options.ca).toContain(tlsFixture.cert.toString('utf8'))
      expect(agent.options.rejectUnauthorized).toBe(true)
    } finally {
      agent.destroy()
    }
  })

  it('rejects a trusted certificate when its hostname does not match', async () => {
    const agent = createHttpsAgent({ YAKIT_TLS_CA_FILE: caFile })
    try {
      const result = new Promise((resolve, reject) => {
        const req = https.get(targetUrl, { agent, servername: 'wrong-host.invalid' }, (res) => {
          res.resume()
          resolve(res.statusCode)
        })
        req.once('error', reject)
        req.setTimeout(3000, () => req.destroy(new Error('timeout')))
      })
      await expect(result).rejects.toMatchObject({ code: 'ERR_TLS_CERT_ALTNAME_INVALID' })
    } finally {
      agent.destroy()
    }
  })

  it('uses the real hpagent proxy URL and preserves lowercase precedence', () => {
    const agent = createHttpsAgent({ https_proxy: httpProxyUrl, HTTPS_PROXY: httpsProxyUrl })
    try {
      expect(agent.proxy.href).toBe(new URL(httpProxyUrl).href)
      expect(agent.options.rejectUnauthorized).toBe(true)
      expect(agent.proxyRequestOptions.rejectUnauthorized).toBe(true)
    } finally {
      agent.destroy()
    }
  })

  it.each(['0', 'false', 'yes', ''])('does not opt out for "%s"', (value) => {
    const agent = createHttpsAgent({ YAKIT_INSECURE_TLS: value })
    try {
      expect(agent.options.rejectUnauthorized).toBe(true)
    } finally {
      agent.destroy()
    }
  })

  it.each(['1', 'true'])('retains the explicit legacy target opt-out (%s)', (value) => {
    const agent = createHttpsAgent({ YAKIT_INSECURE_TLS: value, HTTPS_PROXY: httpsProxyUrl })
    try {
      expect(agent.options.rejectUnauthorized).toBe(false)
      expect(agent.proxyRequestOptions.rejectUnauthorized).toBe(true)
    } finally {
      agent.destroy()
    }
  })

  it('rejects an untrusted HTTPS proxy even with the target opt-out', async () => {
    await expect(request({ HTTPS_PROXY: httpsProxyUrl, YAKIT_INSECURE_TLS: '1' })).rejects.toMatchObject({
      code: 'DEPTH_ZERO_SELF_SIGNED_CERT',
    })
  })

  it('keeps strict validation when the configured CA file is invalid', async () => {
    const warn = vi.spyOn(process, 'emitWarning').mockImplementation(() => {})
    try {
      await expect(request({ YAKIT_TLS_CA_FILE: keyFile })).rejects.toMatchObject({
        code: 'DEPTH_ZERO_SELF_SIGNED_CERT',
      })
      expect(warn).toHaveBeenCalledWith(expect.any(String), { code: 'YAKIT_TLS_CA_FILE_INVALID' })
    } finally {
      warn.mockRestore()
    }
  })
})

// The main-process modules use CommonJS. Load them with the same vm pattern as existing IPC tests,
// stubbing only Electron and unrelated logging/state; the actual axios client and agents are used.
function loadBusinessClients(env) {
  const agents = []
  const handlers = new Map()
  const state = { HttpSetting: { httpBaseURL: targetUrl }, USER_INFO: { isLogin: false } }
  const ipcMain = { handle: (channel, fn) => handlers.set(channel, fn), on: () => {} }
  const shared = {
    createHttpsAgent: () => {
      const agent = createHttpsAgent(env)
      agents.push(agent)
      return agent
    },
  }
  function load(file) {
    const sourceUrl = new URL(file, import.meta.url)
    const module = { exports: {} }
    const requireFromFile = createRequire(sourceUrl)
    vm.runInNewContext(readFileSync(sourceUrl, 'utf8'), {
      module,
      require: (id) => {
        if (id === 'electron') return { ipcMain }
        if (id === './httpsAgent' || id === '../httpsAgent') return shared
        if (id === './state' || id === '../state') return state
        if (id === './logFile') return { printLogOutputFile: () => {} }
        if (id === './toolsFunc') return { pickAxiosErrorCore: (error) => ({ code: error.code }) }
        if (id === './security') return { normalizeHttpBaseUrl: (url) => url, assertTrustedAppSender: () => {} }
        return requireFromFile(id)
      },
      setTimeout,
      process,
    })
    return module.exports
  }
  const { httpApi } = load('../httpServer.js')
  load('../uiOperate/networkJudgment.js')()
  return {
    api: () => httpApi({ method: 'get', url: 'group/search', timeout: 3000 }),
    check: () => handlers.get('fetch-netWork-status-by-request-interface')(),
    destroy: () => agents.forEach((agent) => agent.destroy()),
  }
}

describe('business API and private-domain reachability', () => {
  it('both reject the same untrusted private-domain certificate', async () => {
    const clients = loadBusinessClients({})
    try {
      await expect(clients.api()).rejects.toMatchObject({ code: 'DEPTH_ZERO_SELF_SIGNED_CERT' })
      await expect(clients.check()).resolves.toMatchObject({ code: -1 })
    } finally {
      clients.destroy()
    }
  })

  it('both accept a private domain with a configured trusted CA', async () => {
    const clients = loadBusinessClients({ YAKIT_TLS_CA_FILE: caFile })
    try {
      await expect(clients.api()).resolves.toMatchObject({ code: 200, data: { ok: true } })
      await expect(clients.check()).resolves.toMatchObject({ code: 200 })
    } finally {
      clients.destroy()
    }
  })
})
