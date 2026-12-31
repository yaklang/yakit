// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { afterEach, describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const securityPath = require.resolve('../security.js')
const isDevPath = require.resolve('electron-is-dev')

const loadSecurity = ({ isDev } = {}) => {
  delete require.cache[securityPath]
  if (isDev !== undefined) {
    require.cache[isDevPath] = { id: isDevPath, filename: isDevPath, loaded: true, exports: isDev }
  }
  return require('../security.js')
}

const senderAt = (url) => ({ senderFrame: { url } })

afterEach(() => {
  delete require.cache[securityPath]
  delete require.cache[isDevPath]
  vi.unstubAllEnvs()
})

describe('dev IPC sender ports', () => {
  it('trusts main and default Link dev ports', () => {
    const { isTrustedAppSender } = loadSecurity()

    expect(isTrustedAppSender(senderAt('http://127.0.0.1:3000/'))).toBe(true)
    expect(isTrustedAppSender(senderAt('http://localhost:5173/engine-link.html'))).toBe(true)
  })

  it('rejects other local ports', () => {
    const { isTrustedAppSender } = loadSecurity()

    expect(isTrustedAppSender(senderAt('http://127.0.0.1:3101/engine-link.html'))).toBe(false)
    expect(isTrustedAppSender(senderAt('http://127.0.0.1:3102/engine-link.html'))).toBe(false)
  })

  it('trusts normalized override ports in dev only', () => {
    vi.stubEnv('YAKIT_DEV_MAIN_PORT', '03001')
    vi.stubEnv('YAKIT_DEV_LINK_PORT', '80')

    const dev = loadSecurity({ isDev: true })
    expect(dev.isTrustedAppSender(senderAt('http://127.0.0.1:3001/'))).toBe(true)
    expect(dev.isTrustedAppSender(senderAt('http://127.0.0.1:80/engine-link.html'))).toBe(true)
    expect(dev.isTrustedAppSender(senderAt('https://127.0.0.1/engine-link.html'))).toBe(false)
    expect(dev.isTrustedAppSender(senderAt('http://127.0.0.1:3002/'))).toBe(false)

    const packaged = loadSecurity({ isDev: false })
    expect(packaged.isTrustedAppSender(senderAt('http://127.0.0.1:3001/'))).toBe(false)
    expect(packaged.isTrustedAppSender(senderAt('http://127.0.0.1:80/engine-link.html'))).toBe(false)
  })

  it.each(['', 'abc', '0', '-1', '3001.5', '65536'])('ignores the invalid override port "%s"', (value) => {
    vi.stubEnv('YAKIT_DEV_MAIN_PORT', value)
    const { isTrustedAppSender } = loadSecurity({ isDev: true })

    expect(isTrustedAppSender(senderAt('http://127.0.0.1:3000/'))).toBe(true)
    expect(isTrustedAppSender(senderAt(`http://127.0.0.1:${value}/`))).toBe(false)
  })

  it('rejects non-http protocols even on trusted dev hosts and ports', () => {
    const { isTrustedAppSender } = loadSecurity({ isDev: true })

    expect(isTrustedAppSender(senderAt('https://127.0.0.1:3000/'))).toBe(false)
    expect(isTrustedAppSender(senderAt('ws://127.0.0.1:3000/'))).toBe(false)
    expect(isTrustedAppSender(senderAt('ftp://localhost:5173/'))).toBe(false)
  })
})

const withTempDir = (run) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yakit-sec-'))
  try {
    return run(tempDir)
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

describe('validateOpenPath and validateRevealPath', () => {
  it('opens normal files and directories and reveals installers without opening them', () => {
    const { validateOpenPath, validateRevealPath } = loadSecurity()
    withTempDir((dir) => {
      const note = path.join(dir, 'notes.txt')
      const installer = path.join(dir, 'sample.BAT')
      fs.writeFileSync(note, 'ok')
      fs.writeFileSync(installer, 'test fixture only')
      expect(validateOpenPath(note)).toBe(fs.realpathSync(note))
      expect(validateOpenPath(dir)).toBe(fs.realpathSync(dir))
      expect(validateRevealPath(dir)).toBe(path.resolve(dir))
      expect(() => validateOpenPath(installer)).toThrow('opening .bat files is blocked')
      expect(validateRevealPath(installer)).toBe(path.resolve(installer))
      for (const validate of [validateOpenPath, validateRevealPath]) {
        expect(() => validate('relative.txt')).toThrow('absolute path is required')
        expect(() => validate(path.join(dir, 'missing.txt'))).toThrow()
      }
    })
  })

  it('checks the real file target of a symlink and preserves the link when revealing', ({ skip }) => {
    const { validateOpenPath, validateRevealPath } = loadSecurity()
    withTempDir((dir) => {
      const target = path.join(dir, 'sample.sh')
      const link = path.join(dir, 'report.txt')
      fs.writeFileSync(target, 'test fixture only')
      try {
        fs.symlinkSync(target, link, 'file')
      } catch (err) {
        if (err && (err.code === 'EPERM' || err.code === 'EACCES')) return skip('File symlinks require OS permission')
        throw err
      }
      expect(() => validateOpenPath(link)).toThrow('opening .sh files is blocked')
      expect(validateRevealPath(link)).toBe(path.resolve(link))
    })
  })

  it('resolves ordinary directory aliases for opening but preserves them for revealing', () => {
    const { validateOpenPath, validateRevealPath } = loadSecurity()
    withTempDir((dir) => {
      const target = path.join(dir, 'project')
      const alias = path.join(dir, 'workspace')
      fs.mkdirSync(target)
      fs.symlinkSync(target, alias, process.platform === 'win32' ? 'junction' : 'dir')
      const note = path.join(alias, 'notes.txt')
      fs.writeFileSync(path.join(target, 'notes.txt'), 'ok')
      expect(validateOpenPath(alias)).toBe(fs.realpathSync(target))
      expect(validateOpenPath(note)).toBe(fs.realpathSync(path.join(target, 'notes.txt')))
      expect(validateRevealPath(alias)).toBe(path.resolve(alias))
      expect(validateRevealPath(note)).toBe(path.resolve(note))
    })
  })

  it.runIf(process.platform === 'win32')('rejects NTFS streams and accepts normal Windows drive paths', () => {
    const { validateOpenPath, validateRevealPath } = loadSecurity()
    withTempDir((dir) => {
      const note = path.join(dir, 'notes.txt')
      fs.writeFileSync(note, 'ok')
      const namespaced = path.toNamespacedPath(note)
      expect(validateOpenPath(note)).toBe(fs.realpathSync(note))
      expect(validateOpenPath(namespaced)).toBe(fs.realpathSync.native(namespaced))
      expect(validateRevealPath(namespaced)).toBe(path.resolve(namespaced))
      for (const validate of [validateOpenPath, validateRevealPath]) {
        expect(() => validate(note + '::$DATA')).toThrow('alternate data streams are not allowed')
        expect(() => validate(namespaced + '::$DATA')).toThrow('alternate data streams are not allowed')
      }
    })
  })

  it.runIf(process.platform === 'win32')(
    'rejects trailing-dot and space variants on the real Windows filesystem',
    () => {
      const { validateOpenPath } = loadSecurity()
      withTempDir((dir) => {
        const file = path.join(dir, 'sample.bat')
        fs.writeFileSync(file, 'test fixture only')
        expect(() => validateOpenPath(file + '.')).toThrow()
        expect(() => validateOpenPath(file + ' ')).toThrow('opening .bat files is blocked')
      })
    },
  )

  it.runIf(process.platform === 'win32')(
    'checks a Windows-normalized extension even if stat accepts a trailing dot',
    () => {
      const { validateOpenPath } = loadSecurity()
      withTempDir((dir) => {
        const file = path.join(dir, 'sample.bat')
        fs.writeFileSync(file, 'test fixture only')
        // Some Windows filesystems normalize trailing dots; others reject them.
        // Exercise the extension check independently of the filesystem response.
        const actualStats = fs.statSync(file)
        const stat = vi.spyOn(fs, 'statSync').mockReturnValueOnce(actualStats)
        try {
          expect(() => validateOpenPath(file + '.')).toThrow('opening .bat files is blocked')
        } finally {
          stat.mockRestore()
        }
      })
    },
  )

  it.runIf(process.platform !== 'win32')('accepts real POSIX paths with colons and trailing dots', () => {
    const { validateOpenPath, validateRevealPath } = loadSecurity()
    withTempDir((dir) => {
      const folder = path.join(dir, 'reports:2026')
      fs.mkdirSync(folder)
      const file = path.join(folder, 'report:final.sh.')
      fs.writeFileSync(file, 'ok')
      expect(validateOpenPath(file)).toBe(fs.realpathSync(file))
      expect(validateRevealPath(file)).toBe(path.resolve(file))
    })
  })

  it('does not apply NTFS filename rules to POSIX path validation', () => {
    const file = '/reports:2026/report:final.sh.'
    const stats = { isFile: () => true, isDirectory: () => false }
    const fakeFs = { statSync: vi.fn(() => stats), realpathSync: vi.fn((value) => value) }
    const context = {
      module: { exports: {} },
      require: (id) =>
        ({ fs: fakeFs, path: path.posix, './devPorts': { devMainPort: () => 3000, devLinkPort: () => 5173 } })[id],
      process: { platform: 'linux' },
    }
    vm.runInNewContext(fs.readFileSync(securityPath, 'utf8'), context)
    expect(context.module.exports.validateOpenPath(file)).toBe(file)
    expect(context.module.exports.validateRevealPath(file)).toBe(file)
    expect(fakeFs.statSync).toHaveBeenCalledWith(file)
  })
})

describe('file IPC path selection', () => {
  it('opens canonical paths and reveals selected paths in both Main and Link', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yakit-sec-ipc-'))
    try {
      const target = path.join(tempDir, 'project')
      const alias = path.join(tempDir, 'workspace')
      fs.mkdirSync(target)
      fs.symlinkSync(target, alias, process.platform === 'win32' ? 'junction' : 'dir')
      const note = path.join(alias, 'notes.txt')
      fs.writeFileSync(note, 'ok')
      const handlers = new Map()
      const shell = { openPath: vi.fn(async () => ''), showItemInFolder: vi.fn() }
      const electron = { ipcMain: { handle: (name, handler) => handlers.set(name, handler), on: vi.fn() }, shell }
      const security = loadSecurity()
      const loadHandler = (name) => {
        const context = {
          module: { exports: {} },
          require: (id) => {
            if (id === 'electron') return electron
            if (id === '../security') return security
            if (id === 'events') return require('node:events')
            if (id === 'process') return process
            return {}
          },
          console,
        }
        vm.runInNewContext(fs.readFileSync(path.join(path.dirname(securityPath), 'handlers', name), 'utf8'), context)
        return context.module.exports
      }
      loadHandler('openWebsiteByChrome.js')({}, () => {})
      const upgrade = loadHandler('upgradeUtil.js')
      upgrade.register({}, () => {})
      upgrade.registerNewIPC({}, () => {}, 'EngineLink:')
      const sender = senderAt('file:///app/index.html')
      await handlers.get('shell-open-abs-file')(sender, note)
      expect(shell.openPath).toHaveBeenCalledWith(fs.realpathSync(note))
      for (const name of ['open-specified-file', 'EngineLink:open-specified-file']) {
        await handlers.get(name)(sender, note)
      }
      expect(shell.showItemInFolder.mock.calls).toEqual([[path.resolve(note)], [path.resolve(note)]])
      await expect(handlers.get('open-specified-file')(senderAt('https://example.invalid'), note)).rejects.toThrow(
        'untrusted IPC sender',
      )
      expect(shell.showItemInFolder).toHaveBeenCalledTimes(2)
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true })
    }
  })
})
