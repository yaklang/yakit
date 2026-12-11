const { execFile } = require('node:child_process')
const { createHash } = require('node:crypto')
const { createWriteStream } = require('node:fs')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { Readable, Transform } = require('node:stream')
const { pipeline } = require('node:stream/promises')
const { promisify } = require('node:util')

const RELEASE_BASE = 'https://aliyun-oss.yaklang.com/ytray'
const MAX_INSTALLER_SIZE = 128 * 1024 * 1024
const INSTALLER_TEMP_PREFIX = 'memfit-ytray-'
const INSTALLER_TEMP_DIRECTORY = /^memfit-ytray-[a-zA-Z0-9]{6}$/
const INSTALLER_FILENAME = /^YTray-\d+\.\d+\.\d+-(?:windows-(?:amd64|386)-setup\.exe|darwin-(?:amd64|arm64)\.dmg)$/
const INSTALLER_RETENTION_MS = 7 * 24 * 60 * 60 * 1000
const run = promisify(execFile)

function isWSL() {
  return (
    process.platform === 'linux' && Boolean(process.env.WSL_INTEROP || os.release().toLowerCase().includes('microsoft'))
  )
}

async function readWindowsValue(script) {
  const command = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
${script}`
  const args = [
    '-NoLogo',
    '-NoProfile',
    '-NonInteractive',
    '-EncodedCommand',
    Buffer.from(command, 'utf16le').toString('base64'),
  ]
  const { stdout } = await run('powershell.exe', args, { windowsHide: true, timeout: 8_000 })
  return stdout.trim()
}

async function convertWSLPath(flag, filename) {
  const { stdout } = await run('wslpath', [flag, filename], { timeout: 2_000 })
  return stdout.trim()
}

function ytrayInstallerTarget(platform = process.platform, arch = process.arch, windowsHost = false) {
  if (platform === 'darwin' && (arch === 'arm64' || arch === 'x64')) {
    return { platform: 'darwin', architecture: arch === 'arm64' ? 'arm64' : 'amd64', suffix: '.dmg', kind: 'dmg' }
  }
  if ((platform === 'win32' || windowsHost) && ['x64', 'arm64', 'ia32'].includes(arch)) {
    return { platform: 'windows', architecture: arch === 'ia32' ? '386' : 'amd64', suffix: '-setup.exe', kind: 'setup' }
  }
  return undefined
}

const currentYTrayInstallerTarget = () => ytrayInstallerTarget(process.platform, process.arch, isWSL())

function selectYTrayInstaller(manifest, target) {
  const version = manifest?.version
  if (!target || typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('YTray 发布清单无效')
  }
  const { platform, architecture, suffix, kind } = target
  const filename = `YTray-${version}-${platform}-${architecture}${suffix}`
  const url = `${RELEASE_BASE}/${version}/${filename}`
  const asset = Array.isArray(manifest.assets)
    ? manifest.assets.find(
        (item) => item?.platform === platform && item.architecture === architecture && item.kind === kind,
      )
    : undefined
  if (
    !asset ||
    asset.filename !== filename ||
    asset.url !== url ||
    typeof asset.sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(asset.sha256) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0 ||
    asset.size > MAX_INSTALLER_SIZE
  ) {
    throw new Error('YTray 安装包清单无效')
  }
  return { filename, url, sha256: asset.sha256.toLowerCase(), size: asset.size }
}

async function findInstalledYTray() {
  if (isWSL()) {
    const installed = await readWindowsValue(String.raw`
$key = 'Microsoft\Windows\CurrentVersion\Uninstall\{A5E27D87-89F3-4B49-9B11-EE34C9DB4DB7}_is1'
$registered = Get-ItemProperty -LiteralPath @("HKLM:\SOFTWARE\$key", "HKLM:\SOFTWARE\WOW6432Node\$key") -ErrorAction SilentlyContinue
$paths = @($registered | ForEach-Object {
  if ($_.InstallLocation) { Join-Path $_.InstallLocation 'YTray.exe' }
})
$paths += @($env:ProgramW6432, $env:ProgramFiles, [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')) | Where-Object { $_ } | ForEach-Object { Join-Path $_ 'YTray\YTray.exe' }
$paths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
`)
    return installed || undefined
  }
  let candidates = []
  if (process.platform === 'darwin') {
    candidates = [path.join(os.homedir(), 'Applications', 'YTray.app'), '/Applications/YTray.app']
  } else if (process.platform === 'win32') {
    candidates = [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
      .filter(Boolean)
      .map((dir) => path.join(dir, 'YTray', 'YTray.exe'))
    const uninstallKey =
      'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{A5E27D87-89F3-4B49-9B11-EE34C9DB4DB7}_is1'
    const registry = await Promise.all(
      ['/reg:64', '/reg:32'].map((view) =>
        run('reg.exe', ['query', uninstallKey, '/v', 'InstallLocation', view], { windowsHide: true, timeout: 1000 })
          .then(({ stdout }) => stdout.match(/^\s*InstallLocation\s+REG_SZ\s+(.+)$/m)?.[1].trim())
          .catch(() => undefined),
      ),
    )
    candidates.unshift(
      ...registry.filter((dir) => dir && path.isAbsolute(dir)).map((dir) => path.join(dir, 'YTray.exe')),
    )
  }
  for (const candidate of candidates) {
    const executable = process.platform === 'darwin' ? path.join(candidate, 'Contents', 'MacOS', 'YTray') : candidate
    const file = await fs.stat(executable).catch(() => undefined)
    if (file?.isFile()) return candidate
  }
  return undefined
}

async function openYTrayPath(filename) {
  if (isWSL()) {
    const encoded = Buffer.from(filename, 'utf8').toString('base64')
    await readWindowsValue(
      `Start-Process -FilePath ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}')))`,
    )
    return
  }
  const error = await require('electron').shell.openPath(filename)
  if (error) throw new Error(error)
}

async function startInstalledYTray() {
  const executable = await findInstalledYTray()
  if (!executable) throw new Error('未找到已安装的 YTray')
  await openYTrayPath(executable)
}

async function writeVerifiedYTrayInstaller(body, asset, installer, onProgress) {
  const hash = createHash('sha256')
  let received = 0
  const verify = new Transform({
    transform(chunk, _encoding, callback) {
      received += chunk.length
      if (received > asset.size) {
        callback(new Error('YTray 安装包大小与发布清单不一致'))
        return
      }
      hash.update(chunk)
      onProgress(Math.floor((received / asset.size) * 100))
      callback(null, chunk)
    },
  })
  await pipeline(Readable.fromWeb(body), verify, createWriteStream(installer, { flags: 'wx' }))
  if (received !== asset.size || hash.digest('hex') !== asset.sha256) throw new Error('YTray 安装包校验失败')
}

async function removeStaleInstallers(temporaryRoot) {
  const cutoff = Date.now() - INSTALLER_RETENTION_MS
  const entries = await fs.readdir(temporaryRoot, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    if (!entry.isDirectory() || !INSTALLER_TEMP_DIRECTORY.test(entry.name)) continue
    const directory = path.join(temporaryRoot, entry.name)
    const files = await fs.readdir(directory, { withFileTypes: true }).catch(() => [])
    const [file] = files
    if (files.length !== 1 || !file.isFile() || !INSTALLER_FILENAME.test(file.name)) continue
    const installer = path.join(directory, file.name)
    const stat = await fs.lstat(installer).catch(() => undefined)
    if (stat?.isFile() && stat.mtimeMs < cutoff) {
      await fs
        .unlink(installer)
        .then(() => fs.rmdir(directory))
        .catch(() => undefined)
    }
  }
}

async function downloadYTrayInstaller(onProgress) {
  const target = currentYTrayInstallerTarget()
  if (!target) throw new Error('当前系统没有可用的 YTray 安装包')
  const { net } = require('electron')
  const manifest = await net.fetch(`${RELEASE_BASE}/latest.json`, {
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  })
  if (!manifest.ok) throw new Error(`获取 YTray 发布清单失败（HTTP ${manifest.status}）`)
  const asset = selectYTrayInstaller(await manifest.json(), target)
  const response = await net.fetch(asset.url, { redirect: 'error', signal: AbortSignal.timeout(120_000) })
  if (!response.ok || !response.body) throw new Error(`下载 YTray 安装包失败（HTTP ${response.status}）`)
  const temporaryRoot = isWSL()
    ? await convertWSLPath('-u', await readWindowsValue('[IO.Path]::GetTempPath()'))
    : os.tmpdir()
  const directory = await fs.mkdtemp(path.join(temporaryRoot, INSTALLER_TEMP_PREFIX))
  const installer = path.join(directory, asset.filename)
  try {
    await writeVerifiedYTrayInstaller(response.body, asset, installer, onProgress)
    await openYTrayPath(isWSL() ? await convertWSLPath('-w', installer) : installer)
  } catch (error) {
    await fs.rm(directory, { recursive: true, force: true }).catch(() => undefined)
    throw error
  }
  await removeStaleInstallers(temporaryRoot)
}

module.exports = {
  currentYTrayInstallerTarget,
  downloadYTrayInstaller,
  findInstalledYTray,
  isWSL,
  selectYTrayInstaller,
  startInstalledYTray,
  writeVerifiedYTrayInstaller,
  ytrayInstallerTarget,
}
