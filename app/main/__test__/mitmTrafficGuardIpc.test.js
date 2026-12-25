// @vitest-environment node
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const loadHandler = (url, requireOverrides = {}) => {
  const source = readFileSync(url, 'utf8')
  const requireFromHandler = createRequire(url)
  const handlers = new Map()
  const ipcMain = { handle: (channel, handler) => handlers.set(channel, handler) }
  const module = { exports: {} }
  runInNewContext(source, {
    module,
    require: (id) => {
      if (id === 'electron') return { ipcMain }
      if (Object.prototype.hasOwnProperty.call(requireOverrides, id)) return requireOverrides[id]
      return requireFromHandler(id)
    },
    setTimeout,
    clearTimeout,
  })
  return { module, handlers }
}

const waitForWrite = async (writes, predicate) => {
  const deadline = Date.now() + 1000
  while (Date.now() < deadline) {
    if (writes.some(predicate)) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`expected stream write not observed: ${JSON.stringify(writes)}`)
}

const createMitmHandler = () => {
  const { module, handlers } = loadHandler(new URL('../handlers/mitm.js', import.meta.url))
  const stream = new EventEmitter()
  const writes = []
  stream.write = (message) => {
    writes.push(message)
    return true
  }
  stream.cancel = vi.fn()
  const win = { webContents: { send: vi.fn() } }
  module.exports(win, () => ({ MITM: () => stream }))
  const event = { sender: win.webContents }
  handlers.get('mitm-start-call')(event, { host: '127.0.0.1', port: 8083, extra: {}, DisableTrafficGuard: false })
  return { handlers, writes, event }
}

const createMitmV2Handler = () => {
  const { module, handlers } = loadHandler(new URL('../handlers/mitmV2.js', import.meta.url), {
    '../logFile': { engineLogOutputFile: vi.fn(), getFormattedDateTime: () => '' },
  })
  const stream = new EventEmitter()
  const writes = []
  stream.write = (message, callback) => {
    writes.push(message)
    callback?.()
    return true
  }
  stream.cancel = vi.fn()
  const win = { webContents: { send: vi.fn() } }
  module.exports(win, () => ({ MITMV2: () => stream }))
  const event = { sender: win.webContents }
  handlers.get('mitmV2-start-call')(event, { Host: '127.0.0.1', Port: 8083, extra: {} })
  return { handlers, writes, event }
}

describe('MITM TrafficGuard IPC', () => {
  it.each([false, true])('V1 sends the explicit update trigger with value %s', (disable) => {
    const { handlers, writes, event } = createMitmHandler()
    handlers.get('mitm-disableTrafficGuard')(event, { DisableTrafficGuard: disable })
    expect(writes.at(-1)).toEqual({
      DisableTrafficGuard: disable,
      UpdateDisableTrafficGuard: true,
    })
  })

  it.each([false, true])('V2 sends the explicit update trigger with value %s', async (disable) => {
    const { handlers, writes, event } = createMitmV2Handler()
    handlers.get('mitmV2-disableTrafficGuard')(event, { DisableTrafficGuard: disable })
    const expected = { DisableTrafficGuard: disable, UpdateDisableTrafficGuard: true }
    await waitForWrite(writes, (write) => {
      return write.DisableTrafficGuard === expected.DisableTrafficGuard && write.UpdateDisableTrafficGuard === true
    })
    handlers.get('mitmV2-stop-call')(event)
  })
})
