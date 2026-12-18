const childProcess = require('child_process')
const { createHash } = require('crypto')
const net = require('net')
const os = require('os')
const path = require('path')

const WINDOWS_PIPE = '\\\\.\\pipe\\ytray-control-v1'
const MAX_RESPONSE_BYTES = 1024 * 1024
const INSTALLATION_PROBE_TTL = 10_000
const INSTANCE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const CONTROL_CHARACTER_PATTERN = /[\x00-\x1f\x7f]/
const MCP_SERVICES = new Set(['instances', 'browser', 'computer'])
const POWERSHELL_PIPE_CLIENT = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$pipe = [IO.Pipes.NamedPipeClientStream]::new('.', 'ytray-control-v1', [IO.Pipes.PipeDirection]::InOut)
try {
  $pipe.Connect(3000)
  $body = [Console]::In.ReadToEnd() + [Environment]::NewLine
  $bytes = [Text.Encoding]::UTF8.GetBytes($body)
  $pipe.Write($bytes, 0, $bytes.Length)
  $pipe.Flush()
  $reader = [IO.StreamReader]::new($pipe, [Text.Encoding]::UTF8, $false, 4096, $true)
  [Console]::Out.Write($reader.ReadLine())
} finally {
  $pipe.Dispose()
}
`

function requestSocket(socketPath, payload, timeoutMs = 3_000) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(socketPath)
    let response = ''
    let settled = false
    const finish = (error, value) => {
      if (settled) return
      settled = true
      socket.destroy()
      if (error) reject(error)
      else resolve(value)
    }
    socket.setEncoding('utf8')
    socket.setTimeout(timeoutMs, () => finish(new Error('连接 YTray 原生控制服务超时')))
    socket.on('connect', () => socket.write(`${JSON.stringify(payload)}\n`))
    socket.on('data', (chunk) => {
      response += chunk
      if (Buffer.byteLength(response, 'utf8') > MAX_RESPONSE_BYTES) {
        finish(new Error('YTray 原生控制响应过大'))
        return
      }
      const lineEnd = response.indexOf('\n')
      if (lineEnd < 0) return
      try {
        finish(undefined, JSON.parse(response.slice(0, lineEnd)))
      } catch {
        finish(new Error('YTray 原生控制返回了无效 JSON'))
      }
    })
    socket.on('error', (error) => finish(error))
    socket.on('end', () => {
      if (!settled) finish(new Error('YTray 原生控制连接已关闭'))
    })
  })
}

function requestWindowsPipeFromWSL(payload, timeoutMs = 4_000) {
  return new Promise((resolve, reject) => {
    const child = childProcess.spawn(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', POWERSHELL_PIPE_CLIENT],
      { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true },
    )
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => child.kill(), timeoutMs)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      stdout += chunk
      if (Buffer.byteLength(stdout, 'utf8') > MAX_RESPONSE_BYTES) child.kill()
    })
    child.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-4096)
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code !== 0) {
        reject(new Error(stderr.trim() || '无法连接 Windows YTray 原生控制服务'))
        return
      }
      try {
        resolve(JSON.parse(stdout))
      } catch {
        reject(new Error('YTray 原生控制返回了无效 JSON'))
      }
    })
    child.stdin.end(JSON.stringify(payload))
  })
}

async function requestYTrayControl(payload, socketPath, timeoutMs) {
  let response
  try {
    if (socketPath) response = await requestSocket(socketPath, payload, timeoutMs)
    else if (process.platform === 'win32') response = await requestSocket(WINDOWS_PIPE, payload, timeoutMs)
    else if (process.platform === 'darwin') {
      response = await requestSocket(
        path.join(os.homedir(), 'Library', 'Application Support', 'YTray', 'control.sock'),
        payload,
        timeoutMs,
      )
    } else if (require('./ytrayInstaller').isWSL()) {
      response = await requestWindowsPipeFromWSL(payload, timeoutMs)
    } else {
      throw new Error('当前系统不支持 YTray')
    }
  } catch (error) {
    throw new Error(`无法连接 YTray，请确认 YTray 已启动：${error.message}`)
  }
  if (!response || response.ok !== true) throw new Error(response?.error || 'YTray 原生控制调用失败')
  return response
}

let installProgress
let installationProbe

async function getYTrayStatus() {
  const { currentYTrayInstallerTarget, findInstalledYTray, isWSL } = require('./ytrayInstaller')
  const platform = { canInstall: Boolean(currentYTrayInstallerTarget()), windowsHost: isWSL() }
  if (installProgress !== undefined) return { state: 'downloading', progress: installProgress, ...platform }
  if (!platform.canInstall) return { state: 'unsupported', ...platform }
  try {
    const { version, protocolVersion, runtimes, defaultRuntimeId, services } = await requestYTrayControl(
      { action: 'get_status' },
      undefined,
      platform.windowsHost ? 2000 : undefined,
    )
    return {
      state: 'running',
      ...platform,
      version,
      protocolVersion,
      defaultRuntimeId,
      runtimes: Array.isArray(runtimes)
        ? runtimes
            .filter((runtime) => typeof runtime?.name === 'string' && INSTANCE_ID_PATTERN.test(runtime.id))
            .map(({ id, name }) => ({ id, name: name.slice(0, 160) }))
        : undefined,
      services: normalizeMcpServices(services),
    }
  } catch (error) {
    if (error.message === '不支持的原生控制命令') return { state: 'running', protocolVersion: 0, ...platform }
  }
  if (!installationProbe || Date.now() >= installationProbe.expiresAt) {
    const probe = {
      expiresAt: Infinity,
      result: findInstalledYTray()
        .catch(() => undefined)
        .finally(() => {
          probe.expiresAt = Date.now() + INSTALLATION_PROBE_TTL
        }),
    }
    installationProbe = probe
  }
  const installed = await installationProbe.result
  return { state: installed ? 'stopped' : 'missing', ...platform }
}

async function installYTray() {
  if (installProgress !== undefined) return
  installProgress = 0
  try {
    const { downloadYTrayInstaller } = require('./ytrayInstaller')
    await downloadYTrayInstaller((progress) => {
      installProgress = progress
    })
  } finally {
    installationProbe = undefined
    installProgress = undefined
  }
}

async function launchYTrayBrowser(runtimeId, socketPath) {
  if (runtimeId !== undefined && (typeof runtimeId !== 'string' || !INSTANCE_ID_PATTERN.test(runtimeId))) {
    throw new Error('YTray 浏览器运行时 ID 无效')
  }
  const { instanceId } = await requestYTrayControl({ action: 'launch_browser', runtimeId }, socketPath, 15_000)
  if (typeof instanceId !== 'string' || !INSTANCE_ID_PATTERN.test(instanceId)) {
    throw new Error('YTray 返回了无效的浏览器实例 ID')
  }
  return instanceId
}

function normalizeMcpServices(services) {
  if (!Array.isArray(services)) return []
  return services
    .filter((service) => MCP_SERVICES.has(service?.id) && typeof service.enabled === 'boolean')
    .map(({ id, enabled, ready }) => ({ id, enabled, ready: enabled && ready === true }))
}

async function setYTrayMcpEnabled(service, enabled, socketPath) {
  if (!MCP_SERVICES.has(service) || typeof enabled !== 'boolean') throw new Error('YTray MCP 请求无效')
  const { services } = await requestYTrayControl({ action: 'set_mcp_enabled', service, enabled }, socketPath, 60_000)
  return normalizeMcpServices(services)
}

async function getYTrayMcpConfiguration(service, socketPath) {
  if (!MCP_SERVICES.has(service)) throw new Error('YTray MCP 请求无效')
  const { configuration } = await requestYTrayControl({ action: 'get_mcp_configuration', service }, socketPath)
  if (typeof configuration !== 'string' || !configuration) throw new Error('YTray MCP 配置无效')
  return configuration
}

async function isYTrayBrowserEndpoint(endpointSha256, socketPath) {
  if (typeof endpointSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(endpointSha256)) return false
  if (!socketPath && !['win32', 'darwin'].includes(process.platform) && !require('./ytrayInstaller').isWSL())
    return false
  try {
    const config = JSON.parse(await getYTrayMcpConfiguration('browser', socketPath))
    // The macOS browser service exports the original ytray alias.
    const browser = config.mcpServers['ytray-browser'] ?? config.mcpServers.ytray
    const endpoint = new URL(browser.url)
    return (
      endpoint.protocol === 'http:' &&
      endpoint.hostname === '127.0.0.1' &&
      !!endpoint.port &&
      !endpoint.username &&
      !endpoint.password &&
      !endpoint.search &&
      !endpoint.hash &&
      ['/mcp', '/browser/mcp'].includes(endpoint.pathname) &&
      createHash('sha256').update(endpoint.href).digest('hex') === endpointSha256
    )
  } catch {
    return false
  }
}

async function openYTrayBrowserHandoff(id, endpointSha256, socketPath) {
  if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id)) throw new Error('YTray 浏览器交接 ID 无效')
  if (!(await isYTrayBrowserEndpoint(endpointSha256, socketPath)))
    throw new Error('无法确认此表单来自本机 YTray 浏览器')
  await requestYTrayControl({ action: 'open_browser_handoff', id }, socketPath)
}

function normalizeInstance(value) {
  if (!value || typeof value !== 'object' || !INSTANCE_ID_PATTERN.test(`${value.id || ''}`)) return undefined
  return {
    id: value.id,
    name: `${value.name || ''}`.slice(0, 160),
    runtime: `${value.runtime || ''}`.slice(0, 160),
    status: value.status === 'failed' ? 'failed' : 'stopped',
    startUrl: `${value.startUrl || ''}`.slice(0, 8192),
    pageTitle: `${value.pageTitle || ''}`.slice(0, 512),
    pageUrl: `${value.pageUrl || ''}`.slice(0, 8192),
    badge: `${value.badge || ''}`.slice(0, 2),
    startedAt: Number.isFinite(value.startedAt) ? value.startedAt : 0,
  }
}

async function listYTrayBrowserHistory(socketPath) {
  const response = await requestYTrayControl({ action: 'list_history' }, socketPath)
  return (Array.isArray(response.instances) ? response.instances : [])
    .map(normalizeInstance)
    .filter(Boolean)
    .sort((left, right) => right.startedAt - left.startedAt)
}

async function restoreYTrayBrowserInstance(id, socketPath) {
  if (!INSTANCE_ID_PATTERN.test(`${id || ''}`)) throw new Error('YTray 浏览器实例 ID 无效')
  await requestYTrayControl({ action: 'restore_history', id }, socketPath)
}

async function claimYTrayLaunchApproval(id, requestId, socketPath) {
  if (!INSTANCE_ID_PATTERN.test(`${id || ''}`)) throw new Error('YTray 浏览器实例 ID 无效')
  if (
    typeof requestId !== 'string' ||
    requestId.length < 1 ||
    requestId.length > 160 ||
    CONTROL_CHARACTER_PATTERN.test(requestId)
  ) {
    throw new Error('浏览器配对请求 ID 无效')
  }
  const response = await requestYTrayControl({ action: 'claim_launch_approval', id, requestId }, socketPath)
  if (typeof response.approved !== 'boolean') throw new Error('YTray 返回了无效的批准结果')
  return { approved: response.approved, reason: `${response.reason || ''}`.slice(0, 64) }
}

function registerYTrayControlHandlers({ ipcMain, assertTrustedAppSender }) {
  const handle = (channel, callback) => {
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, async (event, ...args) => {
      if (assertTrustedAppSender) assertTrustedAppSender(event, channel)
      return callback(...args)
    })
  }
  handle('ListYTrayBrowserHistory', async () => {
    // Return failures as data so Electron does not log every background refresh.
    // The preload restores the rejection for the renderer's existing error handling.
    try {
      return { ok: true, history: await listYTrayBrowserHistory() }
    } catch (error) {
      return { ok: false, error: error.message }
    }
  })
  handle('ClaimYTrayLaunchApproval', (input) => claimYTrayLaunchApproval(input?.id, input?.requestId))
  handle('RestoreYTrayBrowserInstance', (input) => restoreYTrayBrowserInstance(input?.id))
  handle('GetYTrayStatus', getYTrayStatus)
  handle('InstallYTray', installYTray)
  handle('StartYTray', () => require('./ytrayInstaller').startInstalledYTray())
  handle('LaunchYTrayBrowser', (input) => launchYTrayBrowser(input?.runtimeId))
  handle('SetYTrayMcpEnabled', (input) => setYTrayMcpEnabled(input?.service, input?.enabled))
  handle('GetYTrayMcpConfiguration', (input) => getYTrayMcpConfiguration(input?.service))
  handle('IsYTrayBrowserEndpoint', (input) => isYTrayBrowserEndpoint(input?.endpointSha256))
  handle('OpenYTrayBrowserHandoff', (input) => openYTrayBrowserHandoff(input?.id, input?.endpointSha256))
}

module.exports = {
  claimYTrayLaunchApproval,
  launchYTrayBrowser,
  getYTrayMcpConfiguration,
  openYTrayBrowserHandoff,
  listYTrayBrowserHistory,
  registerYTrayControlHandlers,
  restoreYTrayBrowserInstance,
  setYTrayMcpEnabled,
}
