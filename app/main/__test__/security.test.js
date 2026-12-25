// @vitest-environment node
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
})
