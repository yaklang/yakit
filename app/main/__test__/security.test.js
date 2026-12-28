// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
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

describe('validateOpenPath', () => {
  it('blocks symlinks whose real target has a blocked executable extension', () => {
    const { validateOpenPath } = loadSecurity()
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yakit-sec-'))
    try {
      const targetExe = path.join(tempDir, 'payload.sh')
      const safeLink = path.join(tempDir, 'report.txt')
      fs.writeFileSync(targetExe, '#!/bin/sh\necho hi\n')
      try {
        fs.symlinkSync(targetExe, safeLink)
      } catch (err) {
        if (err && (err.code === 'EPERM' || err.code === 'EACCES')) {
          return
        }
        throw err
      }

      expect(() => validateOpenPath(safeLink)).toThrow('opening .sh files is blocked')
      expect(validateOpenPath(safeLink, { allowBlockedExtensions: true })).toBe(fs.realpathSync(targetExe))
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true })
    }
  })

  it('blocks alternate data stream paths and trailing dot/space extension obfuscation', () => {
    const { validateOpenPath } = loadSecurity()
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yakit-sec-'))
    try {
      const safeFile = path.join(tempDir, 'notes.txt')
      fs.writeFileSync(safeFile, 'ok')
      expect(validateOpenPath(safeFile)).toBe(fs.realpathSync(safeFile))

      const exeFile = path.join(tempDir, 'payload.bat')
      fs.writeFileSync(exeFile, '@echo off\r\n')
      expect(() => validateOpenPath(exeFile)).toThrow('opening .bat files is blocked')
      expect(() => validateOpenPath(`${exeFile}::$DATA`)).toThrow('alternate data streams are not allowed')
      if (process.platform !== 'win32') {
        const dottedExe = path.join(tempDir, 'payload.sh.')
        fs.writeFileSync(dottedExe, '#!/bin/sh\n')
        expect(() => validateOpenPath(dottedExe)).toThrow('opening .sh files is blocked')
      }
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true })
    }
  })
})
