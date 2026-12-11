// @vitest-environment node
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import vm from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { selectYTrayInstaller, writeVerifiedYTrayInstaller, ytrayInstallerTarget } from '../handlers/ytrayInstaller'

describe('YTray installer manifest selection', () => {
  const version = '0.3.5'
  const filename = `YTray-${version}-windows-amd64-setup.exe`
  const asset = {
    filename,
    url: `https://aliyun-oss.yaklang.com/ytray/${version}/${filename}`,
    platform: 'windows',
    architecture: 'amd64',
    kind: 'setup',
    sha256: 'a'.repeat(64),
    size: 100,
  }

  it('uses the official Windows x64 installer on Windows ARM', () => {
    expect(selectYTrayInstaller({ version, assets: [asset] }, ytrayInstallerTarget('win32', 'arm64'))).toEqual({
      filename,
      url: asset.url,
      sha256: asset.sha256,
      size: asset.size,
    })
  })

  it.each([{ url: 'https://example.test/installer.exe' }, { filename: 'Other.exe' }, { sha256: 'bad' }, { size: 0 }])(
    'rejects an invalid manifest asset %j',
    (override) => {
      expect(() =>
        selectYTrayInstaller({ version, assets: [{ ...asset, ...override }] }, ytrayInstallerTarget('win32', 'x64')),
      ).toThrow('YTray 安装包清单无效')
    },
  )

  it('distinguishes unsupported platforms from missing installations', () => {
    expect(ytrayInstallerTarget('linux', 'x64')).toBeUndefined()
    expect(ytrayInstallerTarget('darwin', 'arm64')).toMatchObject({ architecture: 'arm64', kind: 'dmg' })
  })

  it('selects the Windows installer when WSL can launch it on the host', () => {
    expect(ytrayInstallerTarget('linux', 'x64', true)).toEqual(ytrayInstallerTarget('win32', 'x64'))
    expect(
      selectYTrayInstaller({ version, assets: [asset] }, ytrayInstallerTarget('linux', 'x64', true)),
    ).toMatchObject({
      filename,
      url: asset.url,
    })
  })
})

describe('YTray installer content verification', () => {
  const original = 'abcd'
  const asset = { size: original.length, sha256: createHash('sha256').update(original).digest('hex') }

  it.each([original, 'ABCD', 'abc', 'abcde'])('verifies installer bytes %j', async (bytes) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ytray-download-test-'))
    const destination = path.join(directory, 'YTray.exe')
    const onProgress = vi.fn()
    try {
      const download = writeVerifiedYTrayInstaller(new Response(bytes).body, asset, destination, onProgress)
      if (bytes === original) {
        await download
        await expect(fs.readFile(destination, 'utf8')).resolves.toBe(original)
        expect(onProgress).toHaveBeenLastCalledWith(100)
      } else {
        await expect(download).rejects.toThrow(/YTray 安装包/)
      }
    } finally {
      await fs.rm(directory, { recursive: true, force: true })
    }
  })
})

describe('YTray installer orchestration', () => {
  const releaseBase = 'https://aliyun-oss.yaklang.com/ytray'
  const version = '0.3.6'
  const payload = 'abcd'
  const source = readFileSync(new URL('../handlers/ytrayInstaller.js', import.meta.url), 'utf8')
  const require = createRequire(import.meta.url)
  let root

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'ytray-installer-test-'))
  })

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true })
  })

  function loadInstaller({ platform = 'win32', arch = 'x64', env = {} } = {}) {
    const fetch = vi.fn()
    const openPath = vi.fn().mockResolvedValue('')
    const execFile = vi.fn()
    execFile[promisify.custom] = execFile
    const deadlines = []
    const timeout = vi.fn(() => {
      const controller = new AbortController()
      deadlines.push(controller)
      return controller.signal
    })
    const module = { exports: {} }
    vm.runInNewContext(source, {
      module,
      process: { platform, arch, env },
      Buffer,
      AbortSignal: { timeout },
      require(name) {
        if (name === 'electron') return { net: { fetch }, shell: { openPath } }
        if (name === 'node:child_process') return { execFile }
        if (name === 'node:os') return { ...os, tmpdir: () => root, homedir: () => root, release: () => 'fixture' }
        return require(name)
      },
    })
    return { installer: module.exports, fetch, openPath, execFile, timeout, deadlines }
  }

  function mockManifest(fetch, platform = 'windows', architecture = 'amd64') {
    const suffix = platform === 'darwin' ? '.dmg' : '-setup.exe'
    const filename = ['YTray', version, platform, architecture].join('-') + suffix
    const asset = {
      platform,
      architecture,
      kind: platform === 'darwin' ? 'dmg' : 'setup',
      filename,
      url: [releaseBase, version, filename].join('/'),
      sha256: createHash('sha256').update(payload).digest('hex'),
      size: payload.length,
    }
    fetch.mockResolvedValueOnce(Response.json({ version, assets: [asset] }))
    return asset
  }

  const powershellScript = (args) => Buffer.from(args.at(-1), 'base64').toString('utf16le')

  it.each([
    { platform: 'win32', arch: 'x64', releasePlatform: 'windows', architecture: 'amd64' },
    { platform: 'darwin', arch: 'arm64', releasePlatform: 'darwin', architecture: 'arm64' },
  ])(
    'downloads, verifies and opens the $platform installer',
    async ({ platform, arch, releasePlatform, architecture }) => {
      const { installer, fetch, openPath, timeout, deadlines } = loadInstaller({ platform, arch })
      const asset = mockManifest(fetch, releasePlatform, architecture)
      fetch.mockResolvedValueOnce(
        new Response(
          new ReadableStream({
            start(stream) {
              stream.enqueue(Buffer.from('ab'))
              stream.enqueue(Buffer.from('cd'))
              stream.close()
            },
          }),
        ),
      )
      const progress = vi.fn()

      await installer.downloadYTrayInstaller(progress)

      expect(timeout.mock.calls).toEqual([[15_000], [120_000]])
      expect(fetch.mock.calls).toEqual([
        [releaseBase + '/latest.json', { redirect: 'error', signal: deadlines[0].signal }],
        [asset.url, { redirect: 'error', signal: deadlines[1].signal }],
      ])
      expect(progress.mock.calls).toEqual([[50], [100]])
      expect(openPath).toHaveBeenCalledOnce()
      const [filename] = openPath.mock.calls[0]
      expect(path.basename(filename)).toBe(asset.filename)
      expect(path.dirname(path.dirname(filename))).toBe(root)
      await expect(fs.readFile(filename, 'utf8')).resolves.toBe(payload)
    },
  )

  it('uses the Windows temp directory and opens the verified installer on the WSL host', async () => {
    const { installer, fetch, openPath, execFile } = loadInstaller({ platform: 'linux', env: { WSL_INTEROP: 'test' } })
    const asset = mockManifest(fetch)
    const windowsTemp = 'C:\\Users\\Tester\\Temp'
    const windowsInstaller = path.win32.join(windowsTemp, asset.filename)
    fetch.mockResolvedValueOnce(new Response(payload))
    execFile
      .mockResolvedValueOnce({ stdout: windowsTemp + '\r\n' })
      .mockResolvedValueOnce({ stdout: root + '\n' })
      .mockResolvedValueOnce({ stdout: windowsInstaller + '\r\n' })
      .mockResolvedValueOnce({ stdout: '' })

    await installer.downloadYTrayInstaller(vi.fn())

    expect(fetch.mock.calls[1][0]).toBe(asset.url)
    expect(powershellScript(execFile.mock.calls[0][1])).toContain('[IO.Path]::GetTempPath()')
    expect(execFile).toHaveBeenNthCalledWith(2, 'wslpath', ['-u', windowsTemp], { timeout: 2000 })
    const [program, [flag, filename]] = execFile.mock.calls[2]
    expect([program, flag]).toEqual(['wslpath', '-w'])
    expect(path.dirname(path.dirname(filename))).toBe(root)
    expect(path.basename(filename)).toBe(asset.filename)
    await expect(fs.readFile(filename, 'utf8')).resolves.toBe(payload)
    expect(powershellScript(execFile.mock.calls[3][1])).toContain(Buffer.from(windowsInstaller).toString('base64'))
    expect(openPath).not.toHaveBeenCalled()
  })

  it.each([
    { manifest: false, status: 503, error: '获取 YTray 发布清单失败（HTTP 503）' },
    { manifest: true, status: 404, error: '下载 YTray 安装包失败（HTTP 404）' },
  ])('reports HTTP $status before creating temporary files', async ({ manifest, status, error }) => {
    const { installer, fetch, openPath } = loadInstaller()
    if (manifest) mockManifest(fetch)
    fetch.mockResolvedValueOnce(new Response(null, { status }))

    await expect(installer.downloadYTrayInstaller(vi.fn())).rejects.toThrow(error)
    expect(fetch).toHaveBeenCalledTimes(manifest ? 2 : 1)
    expect(openPath).not.toHaveBeenCalled()
    await expect(fs.readdir(root)).resolves.toEqual([])
  })

  it('stops on a manifest timeout', async () => {
    const { installer, fetch, openPath, deadlines } = loadInstaller()
    fetch.mockImplementationOnce(
      (_url, { signal }) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
        ),
    )

    const settled = expect(installer.downloadYTrayInstaller(vi.fn())).rejects.toThrow('manifest timeout')
    deadlines[0].abort(new Error('manifest timeout'))
    await settled
    expect(fetch).toHaveBeenCalledOnce()
    expect(openPath).not.toHaveBeenCalled()
    await expect(fs.readdir(root)).resolves.toEqual([])
  })

  it('removes a partially downloaded file when the download stream aborts', async () => {
    const { installer, fetch, openPath, deadlines } = loadInstaller()
    mockManifest(fetch)
    fetch.mockImplementationOnce(async (_url, { signal }) => {
      return new Response(
        new ReadableStream({
          start(stream) {
            stream.enqueue(Buffer.from('ab'))
            signal.addEventListener('abort', () => stream.error(signal.reason), { once: true })
          },
        }),
      )
    })
    const progress = vi.fn(() => deadlines[1].abort(new Error('download aborted')))

    await expect(installer.downloadYTrayInstaller(progress)).rejects.toThrow('download aborted')
    expect(progress).toHaveBeenCalledWith(50)
    expect(openPath).not.toHaveBeenCalled()
    await expect(fs.readdir(root)).resolves.toEqual([])
  })

  it.each([
    { bytes: 'ABCD', openError: '', error: 'YTray 安装包校验失败' },
    { bytes: payload, openError: 'cannot open installer', error: 'cannot open installer' },
  ])('removes the temporary directory on $error', async ({ bytes, openError, error }) => {
    const { installer, fetch, openPath } = loadInstaller()
    mockManifest(fetch)
    fetch.mockResolvedValueOnce(new Response(bytes))
    openPath.mockResolvedValueOnce(openError)

    await expect(installer.downloadYTrayInstaller(vi.fn())).rejects.toThrow(error)
    expect(openPath).toHaveBeenCalledTimes(openError ? 1 : 0)
    await expect(fs.readdir(root)).resolves.toEqual([])
  })

  it('reclaims old installers after opening a new one and retains recent or unrelated files', async () => {
    const { installer, fetch, openPath } = loadInstaller()
    const asset = mockManifest(fetch)
    fetch.mockResolvedValueOnce(new Response(payload))
    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000)
    const staleDirectory = await fs.mkdtemp(path.join(root, 'memfit-ytray-'))
    const recentDirectory = await fs.mkdtemp(path.join(root, 'memfit-ytray-'))
    const unrelatedDirectory = await fs.mkdtemp(path.join(root, 'memfit-ytray-'))
    const recentFile = path.join(recentDirectory, asset.filename)
    const unrelatedFile = path.join(unrelatedDirectory, 'notes.txt')
    await fs.writeFile(path.join(staleDirectory, asset.filename), payload)
    await fs.utimes(path.join(staleDirectory, asset.filename), old, old)
    await fs.writeFile(recentFile, payload)
    await fs.writeFile(unrelatedFile, payload)
    await fs.utimes(unrelatedFile, old, old)

    await installer.downloadYTrayInstaller(vi.fn())

    await expect(fs.stat(staleDirectory)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(fs.readFile(recentFile, 'utf8')).resolves.toBe(payload)
    await expect(fs.readFile(unrelatedFile, 'utf8')).resolves.toBe(payload)
    await expect(fs.readFile(openPath.mock.calls[0][0], 'utf8')).resolves.toBe(payload)
  })

  it('starts the installed macOS application bundle', async () => {
    const { installer, openPath } = loadInstaller({ platform: 'darwin' })
    const app = path.join(root, 'Applications', 'YTray.app')
    const executable = path.join(app, 'Contents', 'MacOS', 'YTray')
    await fs.mkdir(path.dirname(executable), { recursive: true })
    await fs.writeFile(executable, payload)

    await expect(installer.findInstalledYTray()).resolves.toBe(app)
    await installer.startInstalledYTray()
    expect(openPath).toHaveBeenCalledExactlyOnceWith(app)
  })

  it('starts the Windows executable discovered in the registry', async () => {
    const { installer, openPath, execFile } = loadInstaller()
    const executable = path.join(root, 'YTray.exe')
    await fs.writeFile(executable, payload)
    execFile.mockImplementation(async (_program, args) => {
      if (args.includes('/reg:32')) throw new Error('registry entry missing')
      return { stdout: '    InstallLocation    REG_SZ    ' + root + '\r\n' }
    })

    await installer.startInstalledYTray()
    expect(execFile.mock.calls.map(([program, args]) => [program, args.at(-1)])).toEqual([
      ['reg.exe', '/reg:64'],
      ['reg.exe', '/reg:32'],
    ])
    expect(openPath).toHaveBeenCalledExactlyOnceWith(executable)
  })

  it('finds and starts a Windows installation from WSL', async () => {
    const { installer, openPath, execFile } = loadInstaller({ platform: 'linux', env: { WSL_INTEROP: 'test' } })
    const executable = 'C:\\Program Files\\YTray\\YTray.exe'
    execFile.mockResolvedValueOnce({ stdout: executable + '\r\n' }).mockResolvedValueOnce({ stdout: '' })

    await installer.startInstalledYTray()
    expect(powershellScript(execFile.mock.calls[0][1])).toContain('InstallLocation')
    const start = powershellScript(execFile.mock.calls[1][1])
    expect(start).toContain('Start-Process -FilePath')
    expect(start).toContain(Buffer.from(executable).toString('base64'))
    expect(openPath).not.toHaveBeenCalled()
  })

  it('reports unsupported installers and missing applications before trying to open them', async () => {
    const { installer, fetch, openPath } = loadInstaller({ platform: 'linux' })
    await expect(installer.downloadYTrayInstaller(vi.fn())).rejects.toThrow('当前系统没有可用的 YTray 安装包')
    await expect(installer.startInstalledYTray()).rejects.toThrow('未找到已安装的 YTray')
    expect(fetch).not.toHaveBeenCalled()
    expect(openPath).not.toHaveBeenCalled()
  })
})
