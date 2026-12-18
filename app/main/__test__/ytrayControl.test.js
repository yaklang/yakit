// @vitest-environment node
import fs from 'fs'
import net from 'net'
import os from 'os'
import path from 'path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  claimYTrayLaunchApproval,
  getYTrayMcpConfiguration,
  launchYTrayBrowser,
  listYTrayBrowserHistory,
  openYTrayBrowserHandoff,
  restoreYTrayBrowserInstance,
  setYTrayMcpEnabled,
} from '../handlers/ytrayControl'

// CI 选测试的静态关联锚点：本测试用 vm 沙箱加载 preload，此 mock 不参与执行
vi.mock('../preload', () => ({}))

let server
let directory
let socketPath

function loadControlInvoke(endpoint, { installer, assertTrustedAppSender = vi.fn() } = {}) {
  const handlers = new Map()
  const ipcMain = {
    removeHandler: (channel) => handlers.delete(channel),
    handle: (channel, callback) => handlers.set(channel, callback),
  }
  const require = createRequire(import.meta.url)
  const mainContext = {
    module: { exports: {} },
    process: { platform: 'darwin' },
    Buffer,
    URL,
    setTimeout,
    clearTimeout,
    Date,
    require(name) {
      if (name === 'net') return { createConnection: () => net.createConnection(endpoint) }
      if (name === './ytrayInstaller' && installer) return installer
      return require(name)
    },
  }
  vm.runInNewContext(fs.readFileSync(new URL('../handlers/ytrayControl.js', import.meta.url), 'utf8'), mainContext)
  mainContext.module.exports.registerYTrayControlHandlers({ ipcMain, assertTrustedAppSender })
  return vi.fn((channel, ...args) => handlers.get(channel)({}, ...args))
}

function loadHistoryBridge(endpoint, assertTrustedAppSender) {
  const invoke = loadControlInvoke(endpoint, { assertTrustedAppSender })
  let onLoaded
  const preloadContext = {
    process: {
      argv: [],
      on: (_event, callback) => {
        onLoaded = callback
      },
    },
    window: { addEventListener: vi.fn() },
    require: (name) =>
      name === './preloadFilePath' ? { installFilePath: () => {} } : { ipcRenderer: { on: vi.fn(), invoke } },
  }
  vm.runInNewContext(fs.readFileSync(new URL('../preload.js', import.meta.url), 'utf8'), preloadContext)
  onLoaded()
  return { invoke, listHistory: preloadContext.window.yakitBridge.managedBrowser.listYTrayHistory }
}

afterEach(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (directory) fs.rmSync(directory, { recursive: true, force: true })
  server = undefined
  directory = undefined
  socketPath = undefined
})

/** Windows 上 Temp 目录无法 listen Unix socket（EACCES），改用命名管道 */
function createControlEndpoint() {
  if (process.platform === 'win32') {
    return {
      directory: undefined,
      socketPath: `\\\\.\\pipe\\ytray-test-${process.pid}-${Date.now()}`,
    }
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytray-control-'))
  return { directory: dir, socketPath: path.join(dir, 'control.sock') }
}

describe('YTray native history bridge', () => {
  it('lists history and restores the selected instance over the native protocol', async () => {
    const calls = []
    ;({ directory, socketPath } = createControlEndpoint())
    server = net.createServer((socket) => {
      let request = ''
      socket.setEncoding('utf8')
      socket.on('data', (chunk) => {
        request += chunk
        if (!request.includes('\n')) return
        const message = JSON.parse(request.slice(0, request.indexOf('\n')))
        calls.push(message)
        const response =
          message.action === 'list_history'
            ? {
                ok: true,
                instances: [
                  {
                    id: '00000000-0000-4000-8000-000000000001',
                    name: 'Browser A',
                    status: 'stopped',
                    runtime: 'Chrome',
                    startedAt: 1_795_000_000_000,
                  },
                ],
              }
            : message.action === 'claim_launch_approval'
              ? { ok: true, approved: true, reason: '' }
              : { ok: true }
        socket.end(`${JSON.stringify(response)}\n`)
      })
    })
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(socketPath, resolve)
    })

    await expect(listYTrayBrowserHistory(socketPath)).resolves.toEqual([
      expect.objectContaining({ id: '00000000-0000-4000-8000-000000000001', name: 'Browser A' }),
    ])
    await expect(
      restoreYTrayBrowserInstance('00000000-0000-4000-8000-000000000001', socketPath),
    ).resolves.toBeUndefined()
    await expect(
      claimYTrayLaunchApproval('00000000-0000-4000-8000-000000000001', 'pairing-1', socketPath),
    ).resolves.toEqual({ approved: true, reason: '' })
    expect(calls).toEqual([
      { action: 'list_history' },
      { action: 'restore_history', id: '00000000-0000-4000-8000-000000000001' },
      {
        action: 'claim_launch_approval',
        id: '00000000-0000-4000-8000-000000000001',
        requestId: 'pairing-1',
      },
    ])

    const bridge = loadHistoryBridge(socketPath)
    await expect(bridge.listHistory()).resolves.toEqual([
      expect.objectContaining({ id: '00000000-0000-4000-8000-000000000001', name: 'Browser A' }),
    ])
    await expect(bridge.invoke.mock.results[0].value).resolves.toMatchObject({ ok: true })
  })

  it('resolves the IPC request when YTray is absent but still rejects the renderer call', async () => {
    ;({ directory, socketPath } = createControlEndpoint())
    const bridge = loadHistoryBridge(socketPath)

    await expect(bridge.listHistory()).rejects.toThrow(
      "Error invoking remote method 'ListYTrayBrowserHistory': Error: 无法连接 YTray，请确认 YTray 已启动：",
    )
    await expect(bridge.invoke.mock.results[0].value).resolves.toEqual({
      ok: false,
      error: expect.stringContaining('无法连接 YTray，请确认 YTray 已启动：'),
    })
  })

  it('keeps untrusted sender failures outside the quiet history response', async () => {
    const assertTrustedAppSender = vi.fn(() => {
      throw new Error('Untrusted sender')
    })
    const bridge = loadHistoryBridge(undefined, assertTrustedAppSender)

    await expect(bridge.listHistory()).rejects.toThrow('Untrusted sender')
    await expect(bridge.invoke.mock.results[0].value).rejects.toThrow('Untrusted sender')
    expect(assertTrustedAppSender).toHaveBeenCalledWith({}, 'ListYTrayBrowserHistory')
  })
})

describe('YTray native companion actions', () => {
  it.each([
    ['ytray-browser', 'http://127.0.0.1:51374/browser/mcp'],
    ['ytray', 'http://127.0.0.1:51373/mcp'],
  ])('passes through %s launch and MCP state while rejecting invalid actions', async (name, url) => {
    const id = '00000000-0000-4000-8000-000000000001'
    const calls = []
    ;({ directory, socketPath } = createControlEndpoint())
    server = net.createServer((socket) => {
      socket.once('data', (data) => {
        const request = JSON.parse(data.toString())
        calls.push(request)
        socket.end(
          `${JSON.stringify({
            ok: true,
            instanceId: id,
            services: [
              { id: 'browser', enabled: true, ready: true },
              { id: 'other', enabled: true },
            ],
            configuration: JSON.stringify({ mcpServers: { [name]: { url } } }),
          })}\n`,
        )
      })
    })
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(socketPath, resolve)
    })

    await expect(launchYTrayBrowser(id, socketPath)).resolves.toBe(id)
    await expect(setYTrayMcpEnabled('browser', true, socketPath)).resolves.toEqual([
      { id: 'browser', enabled: true, ready: true },
    ])
    await expect(getYTrayMcpConfiguration('browser', socketPath)).resolves.toContain('127.0.0.1')
    const handoffId = '0123456789abcdef0123456789abcdef'
    const endpoint = createHash('sha256').update(url).digest('hex')
    await expect(openYTrayBrowserHandoff('bad', endpoint, socketPath)).rejects.toThrow('交接 ID')
    await expect(openYTrayBrowserHandoff(handoffId, '0'.repeat(64), socketPath)).rejects.toThrow('来自本机')
    await expect(openYTrayBrowserHandoff(handoffId, endpoint, socketPath)).resolves.toBeUndefined()
    await expect(launchYTrayBrowser('bad', socketPath)).rejects.toThrow('运行时 ID')
    await expect(setYTrayMcpEnabled('other', true, socketPath)).rejects.toThrow('MCP 请求无效')
    expect(calls).toEqual([
      { action: 'launch_browser', runtimeId: id },
      { action: 'set_mcp_enabled', service: 'browser', enabled: true },
      { action: 'get_mcp_configuration', service: 'browser' },
      { action: 'get_mcp_configuration', service: 'browser' },
      { action: 'get_mcp_configuration', service: 'browser' },
      { action: 'open_browser_handoff', id: handoffId },
    ])
  })
})

describe('YTray installation and status IPC', () => {
  function installerMock({ supported = true, installed } = {}) {
    return {
      currentYTrayInstallerTarget: () => (supported ? { platform: 'darwin' } : undefined),
      isWSL: () => false,
      findInstalledYTray: vi.fn().mockResolvedValue(installed),
      downloadYTrayInstaller: vi.fn(),
    }
  }

  async function serveStatus(response) {
    const calls = []
    server = net.createServer((socket) => {
      socket.once('data', (data) => {
        calls.push(JSON.parse(data.toString()))
        socket.end(JSON.stringify(response) + '\n')
      })
    })
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(socketPath, resolve)
    })
    return calls
  }

  it('checks the macOS browser alias through native IPC without trusting a remote endpoint', async () => {
    ;({ directory, socketPath } = createControlEndpoint())
    const url = 'http://127.0.0.1:51373/mcp'
    const result = { ok: true, configuration: JSON.stringify({ mcpServers: { ytray: { url } } }) }
    const calls = await serveStatus(result)
    const invoke = loadControlInvoke(socketPath)
    const check = (address) =>
      invoke('IsYTrayBrowserEndpoint', { endpointSha256: createHash('sha256').update(address).digest('hex') })
    await expect(check(url)).resolves.toBe(true)
    const remote = 'https://example.test/mcp'
    result.configuration = JSON.stringify({ mcpServers: { ytray: { url: remote } } })
    await expect(check(remote)).resolves.toBe(false)
    expect(calls).toEqual(Array(2).fill({ action: 'get_mcp_configuration', service: 'browser' }))
  })

  it('reports an unsupported platform before checking the installation', async () => {
    const installer = installerMock({ supported: false })
    const invoke = loadControlInvoke(undefined, { installer })

    await expect(invoke('GetYTrayStatus')).resolves.toEqual({
      state: 'unsupported',
      canInstall: false,
      windowsHost: false,
    })
    expect(installer.findInstalledYTray).not.toHaveBeenCalled()
  })

  it('recognizes a running YTray that does not support the status command', async () => {
    ;({ directory, socketPath } = createControlEndpoint())
    const calls = await serveStatus({ ok: false, error: '不支持的原生控制命令' })
    const installer = installerMock()
    const invoke = loadControlInvoke(socketPath, { installer })

    await expect(invoke('GetYTrayStatus')).resolves.toEqual({
      state: 'running',
      protocolVersion: 0,
      canInstall: true,
      windowsHost: false,
    })
    expect(calls).toEqual([{ action: 'get_status' }])
    expect(installer.findInstalledYTray).not.toHaveBeenCalled()
  })

  it('shares a recent installation probe and checks again after its cache expires', async () => {
    ;({ directory, socketPath } = createControlEndpoint())
    const installer = installerMock()
    const invoke = loadControlInvoke(socketPath, { installer })
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
    try {
      const statuses = await Promise.all([invoke('GetYTrayStatus'), invoke('GetYTrayStatus')])
      expect(statuses.map(({ state }) => state)).toEqual(['missing', 'missing'])
      expect(installer.findInstalledYTray).toHaveBeenCalledOnce()
      installer.findInstalledYTray.mockResolvedValue('/Applications/YTray.app')
      now.mockReturnValue(11_001)

      await expect(invoke('GetYTrayStatus')).resolves.toMatchObject({ state: 'stopped' })
      expect(installer.findInstalledYTray).toHaveBeenCalledTimes(2)
    } finally {
      now.mockRestore()
    }
  })

  it('refreshes a cached installation probe after the installer has opened', async () => {
    ;({ directory, socketPath } = createControlEndpoint())
    const installer = installerMock()
    const invoke = loadControlInvoke(socketPath, { installer })

    await expect(invoke('GetYTrayStatus')).resolves.toMatchObject({ state: 'missing' })
    installer.findInstalledYTray.mockResolvedValue('/Applications/YTray.app')
    await invoke('InstallYTray')

    await expect(invoke('GetYTrayStatus')).resolves.toMatchObject({ state: 'stopped' })
    expect(installer.findInstalledYTray).toHaveBeenCalledTimes(2)
  })

  it.each(['missing', 'stopped', 'running'])('clears download progress and returns to %s', async (state) => {
    ;({ directory, socketPath } = createControlEndpoint())
    const installer = installerMock({ installed: state === 'stopped' ? '/Applications/YTray.app' : undefined })
    const invoke = loadControlInvoke(socketPath, { installer })
    const download = Promise.withResolvers()
    installer.downloadYTrayInstaller.mockReturnValue(download.promise)
    const runtime = { id: '00000000-0000-4000-8000-000000000001', name: 'Chrome' }
    const services = [{ id: 'browser', enabled: true, ready: true }]
    const expectedStatus = { state, canInstall: true, windowsHost: false }
    let calls
    if (state === 'running') {
      const status = {
        version: '0.3.6',
        protocolVersion: 1,
        defaultRuntimeId: runtime.id,
        runtimes: [runtime],
        services,
      }
      Object.assign(expectedStatus, status)
      calls = await serveStatus({
        ok: true,
        ...status,
        runtimes: [runtime, { id: 'bad-id', name: 'Invalid runtime' }],
        services: [...services, { id: 'other', enabled: true, ready: true }],
      })
    }

    const installation = invoke('InstallYTray')
    await expect(invoke('GetYTrayStatus')).resolves.toMatchObject({ state: 'downloading', progress: 0 })
    const [[reportProgress]] = installer.downloadYTrayInstaller.mock.calls
    reportProgress(43)
    await expect(invoke('GetYTrayStatus')).resolves.toMatchObject({ state: 'downloading', progress: 43 })
    const concurrentInstall = invoke('InstallYTray')
    expect(installer.downloadYTrayInstaller).toHaveBeenCalledOnce()
    await expect(concurrentInstall).resolves.toBeUndefined()
    expect(installer.findInstalledYTray).not.toHaveBeenCalled()

    if (state === 'missing') {
      const failure = expect(installation).rejects.toThrow('download interrupted')
      download.reject(new Error('download interrupted'))
      await failure
    } else {
      download.resolve()
      await installation
    }
    await expect(invoke('GetYTrayStatus')).resolves.toEqual(expectedStatus)
    if (calls) expect(calls).toEqual([{ action: 'get_status' }])
  })
})
