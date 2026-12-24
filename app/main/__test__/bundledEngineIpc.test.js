// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const Zip = require('adm-zip')

describe.each(['', 'EngineLink:'])('bundled engine IPC %s', (prefix) => {
  let root
  let bins
  let target
  let handlers
  let stopped
  let writeBuildType
  let api

  const elf = (signature) => {
    const header = Buffer.alloc(64)
    header.write('\x7fELF', 0, 'binary')
    header[4] = 2
    header[5] = 1
    header[6] = 1
    header.writeUInt16LE(2, 16)
    header.writeUInt16LE(62, 18)
    return Buffer.concat([header, Buffer.from(signature)])
  }

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'yakit-bundled-ipc-'))
    bins = path.join(root, 'package', 'bins')
    target = path.join(root, 'yak-engine', 'yak')
    fs.mkdirSync(bins, { recursive: true })
    fs.mkdirSync(path.dirname(target))
    handlers = new Map()
    stopped = vi.fn(async (work) => work())
    writeBuildType = vi.fn()
    const stubs = {
      electron: { ipcMain: { handle: (name, handler) => handlers.set(name, handler) }, shell: {} },
      process: { ...process, platform: 'linux', arch: 'x64' },
      '../security': { assertTrustedAppSender: vi.fn() },
      '../filePath': {
        getYakitHome: () => root,
        getYaklangEngineDir: () => path.dirname(target),
        loadExtraFilePath: (file) => path.join(root, 'package', file),
      },
      './utils/engineSessionRuntime': { getEngineSession: () => ({ withStopped: stopped }) },
      './utils/engineVersion': {
        readBundledEngineBuildType: () => 'slim',
        writeEngineBuildType: writeBuildType,
      },
      './utils/network': {},
      '../handlers/utils/network': {},
      './utils/requestWithProgress': {},
      '../logFile': {},
    }
    // Exercise the real IPC handlers and local filesystem helpers with Linux paths,
    // while replacing Electron, network access and the process supervisor.
    const load = (filename) => {
      const localRequire = createRequire(filename)
      const context = {
        module: { exports: {} },
        require: (id) => {
          if (Object.hasOwn(stubs, id)) return stubs[id]
          if (id.startsWith('.')) return load(localRequire.resolve(id))
          return localRequire(id)
        },
        process: stubs.process,
        console,
        Buffer,
        setTimeout,
        clearTimeout,
      }
      vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename })
      return context.module.exports
    }
    api = load(path.resolve('app/main/handlers/upgradeUtil.js'))
    if (prefix) api.registerNewIPC({}, vi.fn(), prefix)
    else api.register({}, vi.fn())
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  const invoke = (name) => handlers.get(prefix + name)({})

  it('detects a raw engine and installs the exact bytes at the existing execution path', async () => {
    const source = path.join(bins, 'yak_linux_amd64')
    const signed = elf('customer-signature')
    fs.writeFileSync(source, signed)
    fs.writeFileSync(path.join(bins, 'engine-version.txt'), ' 1.2.3\n')
    expect(await invoke('GetBuildInEngineVersion')).toBe('1.2.3')
    expect(fs.existsSync(target)).toBe(false)
    await invoke('RestoreEngineAndPlugin')
    expect(api.getLatestYakLocalEngine()).toBe(target)
    expect(fs.readFileSync(target)).toEqual(signed)
    expect(stopped).toHaveBeenCalledOnce()
    expect(writeBuildType).toHaveBeenCalledWith('slim')

    const resigned = elf('replacement-customer-signature')
    fs.writeFileSync(source, resigned)
    await invoke('RestoreEngineAndPlugin')
    expect(fs.readFileSync(target)).toEqual(resigned)
  })

  it('returns no version when the version marker is intentionally omitted', async () => {
    fs.writeFileSync(path.join(bins, 'yak_linux_amd64'), elf('signed'))
    expect(await invoke('GetBuildInEngineVersion')).toBe('')
  })

  it('leaves an existing user engine untouched during version discovery', async () => {
    fs.writeFileSync(target, 'user-selected-engine')
    fs.writeFileSync(path.join(bins, 'yak_linux_amd64'), elf('signed'))
    fs.writeFileSync(path.join(bins, 'engine-version.txt'), '1.2.3')
    await invoke('GetBuildInEngineVersion')
    expect(fs.readFileSync(target, 'utf8')).toBe('user-selected-engine')
    expect(stopped).not.toHaveBeenCalled()
  })

  it('still restores the old ZIP package', async () => {
    const archive = new Zip()
    archive.addFile('bins/yak_linux_amd64', elf('old-package'))
    archive.writeZip(path.join(bins, 'yak.zip'))
    fs.writeFileSync(path.join(bins, 'engine-version.txt'), '1.2.2')
    expect(await invoke('GetBuildInEngineVersion')).toBe('1.2.2')
    await invoke('RestoreEngineAndPlugin')
    expect(fs.readFileSync(target)).toEqual(elf('old-package'))
  })

  it('reports an absent bundle without overwriting an installed engine', async () => {
    fs.writeFileSync(target, 'user-selected-engine')
    expect(await invoke('GetBuildInEngineVersion')).toBe('')
    await expect(invoke('RestoreEngineAndPlugin')).rejects.toThrow()
    expect(fs.readFileSync(target, 'utf8')).toBe('user-selected-engine')
  })
})
