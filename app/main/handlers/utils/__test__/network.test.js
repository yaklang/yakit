const fs = require('fs')
const os = require('os')
const path = require('path')
const Module = require('module')

const flags = {
  dev: false,
  extraRoot: '',
  axiosGet: null,
  translated: false,
  download: null,
  ipcHandlers: null,
}
const originalRequire = Module.prototype.require

Module.prototype.require = function (id) {
  if (id === 'electron') {
    return {
      app: {
        isPackaged: true,
        runningUnderARM64Translation: flags.translated,
        getName: () => 'yakit',
        getPath: () => os.tmpdir(),
        getAppPath: () => os.tmpdir(),
      },
      ipcMain: {
        handle: (channel, handler) => {
          if (flags.ipcHandlers) flags.ipcHandlers.set(channel, handler)
        },
      },
      shell: {},
    }
  }
  if (id === './requestWithProgress' && flags.download) return { requestWithProgress: flags.download }
  if (id === 'electron-is-dev') return flags.dev
  if (id === 'axios') {
    return {
      get: (...args) => (flags.axiosGet ? flags.axiosGet(...args) : Promise.reject(new Error('offline'))),
    }
  }
  if (id === '../../filePath' || id === '../filePath') {
    return {
      getYaklangEngineDir: () => path.join(flags.extraRoot, 'yak-engine'),
      getYakitInstallDir: () => flags.extraRoot,
      loadExtraFilePath: (p) => path.join(flags.extraRoot, p),
    }
  }
  if (id === './utils/engineSessionRuntime') {
    return { getEngineSession: vi.fn() }
  }
  if (id === '../logFile') {
    return { engineLogOutputFileAndUI: vi.fn() }
  }
  return originalRequire.apply(this, arguments)
}

const loadNetwork = () => {
  const networkPath = require.resolve('../network')
  const versionPath = require.resolve('../engineVersion')
  delete require.cache[networkPath]
  delete require.cache[versionPath]
  delete require.cache[require.resolve('electron-is-dev')]
  return require('../network')
}

describe('engine artifact urls', () => {
  let root

  afterAll(() => {
    Module.prototype.require = originalRequire
  })

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'yakit-network-'))
    flags.extraRoot = root
    flags.legacy = false
    flags.dev = false
    flags.axiosGet = null
    flags.translated = false
    flags.download = null
    flags.ipcHandlers = null
    fs.mkdirSync(path.join(root, 'bins'), { recursive: true })
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  const platformFile = () => {
    if (process.platform === 'darwin') return process.arch === 'arm64' ? 'darwin_arm64' : 'darwin_amd64'
    if (process.platform === 'linux') return process.arch === 'arm64' ? 'linux_arm64' : 'linux_amd64'
    return 'windows_amd64.exe'
  }

  const writeLegacy = () => {
    fs.writeFileSync(path.join(root, 'bins', 'yakit-system-mode.txt'), 'legacy')
  }

  it('uses the slim checksum outside legacy mode', async () => {
    const { getCheckTextUrl, isLegacyEnginePack } = loadNetwork()
    const url = await getCheckTextUrl('slim/1.4.8-beta19')
    expect(url).toBe(
      `https://yaklang.oss-accelerate.aliyuncs.com/yak/1.4.8-beta19/yak-slim_${platformFile()}.sha256.txt`,
    )
    expect(isLegacyEnginePack(false)).toBe(false)
  })

  it('keeps the slim checksum url on legacy installs', async () => {
    writeLegacy()
    const { getCheckTextUrl } = loadNetwork()
    const url = await getCheckTextUrl('slim/1.4.8-beta19')
    const file = process.platform === 'win32' ? 'yak-slim_windows_legacy_amd64.exe' : `yak-slim_${platformFile()}`
    expect(url).toBe(`https://yaklang.oss-accelerate.aliyuncs.com/yak/1.4.8-beta19/${file}.sha256.txt`)
  })

  it('falls back to the full version when the slim checksum is missing', async () => {
    writeLegacy()
    flags.axiosGet = (requestUrl) => {
      if (String(requestUrl).includes('yak-slim_')) {
        const err = new Error('missing')
        err.response = { status: 404 }
        return Promise.reject(err)
      }
      return Promise.resolve({ data: 'abc\n', status: 200 })
    }
    const { resolveEngineDownloadVersion, fetchSpecifiedYakVersionHash } = loadNetwork()
    await expect(resolveEngineDownloadVersion('slim/1.4.8-beta19')).resolves.toBe('1.4.8-beta19')
    await expect(fetchSpecifiedYakVersionHash('slim/1.4.8-beta19')).resolves.toBe('abc')
    await expect(resolveEngineDownloadVersion('1.4.8-beta19')).resolves.toBe('1.4.8-beta19')
  })

  const withPlatform = async (platform, electronVersion, run, { arch = process.arch, translated = false } = {}) => {
    const originalElectron = process.versions.electron
    const platformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform')
    const archDescriptor = Object.getOwnPropertyDescriptor(process, 'arch')
    flags.translated = translated
    process.versions.electron = electronVersion
    Object.defineProperty(process, 'platform', { configurable: true, value: platform })
    Object.defineProperty(process, 'arch', { configurable: true, value: arch })
    try {
      return await run()
    } finally {
      if (originalElectron === undefined) delete process.versions.electron
      else process.versions.electron = originalElectron
      Object.defineProperty(process, 'platform', platformDescriptor)
      Object.defineProperty(process, 'arch', archDescriptor)
      flags.translated = false
    }
  }

  it('uses the legacy installer on macOS Electron 22 without a marker file', async () => {
    flags.axiosGet = () => Promise.resolve({ status: 200, data: 'ok' })
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
    const url = await withPlatform('darwin', '22.3.27', () => loadNetwork().getDownloadUrl('v1.2.3', 'YakitCE'))
    expect(url).toBe(`https://oss-qn.yaklang.com/yak/v1.2.3/Yakit-v1.2.3-darwin-legacy-${arch}.dmg`)
  })

  it('keeps the normal macOS installer off the legacy suffix', async () => {
    flags.axiosGet = () => Promise.resolve({ status: 200, data: 'ok' })
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
    const url = await withPlatform('darwin', '44.11.3', () => loadNetwork().getDownloadUrl('v1.2.3', 'YakitCE'))
    expect(url).toBe(`https://oss-qn.yaklang.com/yak/v1.2.3/Yakit-v1.2.3-darwin-${arch}.dmg`)
  })

  it.each([
    ['Intel macOS', 'darwin', 'x64', false, '44.11.3', 'darwin-x64.dmg'],
    ['native Apple Silicon', 'darwin', 'arm64', false, '44.11.3', 'darwin-arm64.dmg'],
    ['Apple Silicon under Rosetta', 'darwin', 'x64', true, '44.11.3', 'darwin-arm64.dmg'],
    ['legacy macOS under Rosetta', 'darwin', 'x64', true, '22.3.27', 'darwin-legacy-arm64.dmg'],
    ['Windows', 'win32', 'x64', true, '44.11.3', 'windows-amd64.exe'],
    ['Linux x64', 'linux', 'x64', false, '44.11.3', 'linux-amd64.AppImage'],
    ['Linux ARM64', 'linux', 'arm64', false, '44.11.3', 'linux-arm64.AppImage'],
  ])(
    'selects the correct application installer for %s',
    async (_name, platform, arch, translated, electronVersion, expected) => {
      flags.axiosGet = () => Promise.resolve({ status: 200, data: 'ok' })
      await withPlatform(
        platform,
        electronVersion,
        async () => {
          const { getDownloadUrl } = loadNetwork()
          await expect(getDownloadUrl('1.1.3-1225', 'Memfit')).resolves.toBe(
            'https://oss-qn.yaklang.com/memfit/1.1.3-1225/MemfitAI-1.1.3-1225-' + expected,
          )
        },
        { arch, translated },
      )
    },
  )

  it('selects ARM64 for app updates without changing the running engine architecture', async () => {
    flags.axiosGet = () => Promise.resolve({ status: 200, data: 'ok' })
    await withPlatform(
      'darwin',
      '44.11.3',
      async () => {
        const { getDownloadUrl, getYakEngineDownloadUrl } = loadNetwork()
        await expect(getDownloadUrl('1.4.5-1225', 'YakitCE')).resolves.toContain('Yakit-1.4.5-1225-darwin-arm64.dmg')
        await expect(getDownloadUrl('1.4.5-1225', 'YakitEE')).resolves.toContain(
          'EnpriTrace-1.4.5-1225-darwin-arm64.dmg',
        )
        await expect(getDownloadUrl('1.4.5-1225', 'IRifyCE')).resolves.toContain('IRify-1.4.5-1225-darwin-arm64.dmg')
        await expect(getDownloadUrl('1.4.5-1225', 'IRifyEE')).resolves.toContain(
          'IRifyEnpriTrace-1.4.5-1225-darwin-arm64.dmg',
        )
        await expect(getYakEngineDownloadUrl('1.4.8-beta19')).resolves.toContain('yak_darwin_amd64')
      },
      { arch: 'x64', translated: true },
    )
  })

  it('downloads the ARM64 Memfit installer from both IPC entry points and searches for ARM64 intranet updates', async () => {
    flags.axiosGet = () => Promise.resolve({ status: 200, data: 'ok' })
    flags.download = vi.fn((_url, _dest, _options, _progress, onFinished) => onFinished())
    await withPlatform(
      'darwin',
      '44.11.3',
      async () => {
        loadNetwork()
        flags.ipcHandlers = new Map()
        const upgradeUtilPath = require.resolve('../../upgradeUtil')
        delete require.cache[upgradeUtilPath]
        const upgradeUtil = require('../../upgradeUtil')
        upgradeUtil.register({}, vi.fn())
        upgradeUtil.registerNewIPC({}, vi.fn(), 'EngineLink:')
        const type = { isEnterprise: false, isIRify: false, isMemfit: true }
        await flags.ipcHandlers.get('download-latest-yakit')({}, 'v1.1.3-1225', type)
        await flags.ipcHandlers.get('EngineLink:download-latest-yakit')({}, 'v1.1.3-1225', type)
        expect(flags.download).toHaveBeenCalledTimes(2)
        const file = 'MemfitAI-1.1.3-1225-darwin-arm64.dmg'
        for (const [url, destination] of flags.download.mock.calls) {
          expect(url).toBe('https://oss-qn.yaklang.com/memfit/1.1.3-1225/' + file)
          expect(destination).toBe(path.join(root, file))
        }
        await expect(flags.ipcHandlers.get('update-enpritrace-info')()).resolves.toEqual({ version: 'darwin-arm64' })
      },
      { arch: 'x64', translated: true },
    )
  })

  it('keeps dev downloads off the legacy artifact', async () => {
    writeLegacy()
    flags.dev = true
    const { getYakEngineDownloadUrl, isLegacyEnginePack } = loadNetwork()
    expect(isLegacyEnginePack(true)).toBe(false)
    const url = await getYakEngineDownloadUrl('slim/1.4.8-beta19')
    expect(url).toBe(`https://yaklang.oss-accelerate.aliyuncs.com/yak/1.4.8-beta19/yak-slim_${platformFile()}`)
  })
})
