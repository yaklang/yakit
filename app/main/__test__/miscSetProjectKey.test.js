// @vitest-environment node
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import vm from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const source = readFileSync(path.resolve('app/main/handlers/misc.js'), 'utf8')

function loadMisc() {
  const handlers = new Map()
  const setProjectKey = vi.fn((_params, _metadata, callback) => callback(null, {}))
  const Metadata = vi.fn(function Metadata() {
    this.map = new Map()
    this.set = (key, value) => this.map.set(key, value)
  })
  const stubs = {
    electron: {
      ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    },
    '@grpc/grpc-js': { Metadata },
    '../filePath.js': {
      getLocalYaklangEngine: vi.fn(),
      loadExtraFilePath: vi.fn(),
      getYakitHome: () => '/tmp',
    },
    fs: require('fs'),
    path: require('path'),
    crypto: require('crypto'),
    './uploadToTemporaryFile': { uploadLocalFileToEngine: vi.fn() },
    '../yakitScreenshot': { attachYakitScreenshot: vi.fn() },
    './handleStreamWithContext': {
      cancelHandler: () => vi.fn(),
      registerHandler: vi.fn(),
      bindWindowLifecycle: vi.fn(),
    },
  }
  const context = {
    module: { exports: {} },
    exports: {},
    require: (id) => stubs[id] ?? require(id),
    console,
    Promise,
    Error,
    Buffer,
    setTimeout,
    clearTimeout,
    TextEncoder,
    TextDecoder,
  }
  vm.runInNewContext(source, context)
  const win = {
    once: vi.fn(),
    webContents: { once: vi.fn(), on: vi.fn() },
  }
  context.module.exports(win, () => ({ SetProjectKey: setProjectKey }))
  return { handlers, setProjectKey }
}

describe('SetProjectKey workspace metadata', () => {
  it('injects x-yak-web-fuzzer-project when workspaceProject is provided', async () => {
    const { handlers, setProjectKey } = loadMisc()
    const params = { Key: 'FuzzerCache', Value: '[]' }
    await handlers.get('SetProjectKey')({}, params, 'project-a')
    expect(setProjectKey).toHaveBeenCalledTimes(1)
    const [, metadata] = setProjectKey.mock.calls[0]
    expect(metadata.map.get('x-yak-web-fuzzer-project')).toBe('project-a')
    expect(setProjectKey.mock.calls[0][0]).toEqual(params)
  })

  it('omits x-yak-web-fuzzer-project when workspaceProject is empty', async () => {
    const { handlers, setProjectKey } = loadMisc()
    await handlers.get('SetProjectKey')({}, { Key: 'FuzzerCache', Value: '[]' }, '')
    await handlers.get('SetProjectKey')({}, { Key: 'FuzzerCache', Value: '[]' })
    expect(setProjectKey).toHaveBeenCalledTimes(2)
    for (const [, metadata] of setProjectKey.mock.calls) {
      expect(metadata.map.has('x-yak-web-fuzzer-project')).toBe(false)
    }
  })
})
