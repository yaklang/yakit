// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'
import { beforeEach, expect, it, vi } from 'vitest'

const filename = new URL('../ai-agent.js', import.meta.url)
const source = readFileSync(filename, 'utf8')
const require = createRequire(filename)
let handlers
let streams
let discard
let event
let rm
let realpath
let existsSync
let readAIImage

beforeEach(() => {
  handlers = new Map()
  streams = []
  discard = vi.fn().mockResolvedValue(undefined)
  rm = vi.fn().mockResolvedValue(undefined)
  realpath = vi.fn(async (target) => target)
  existsSync = vi.fn(() => true)
  readAIImage = vi.fn()
  event = { sender: { send: vi.fn() } }
  const dependencies = {
    electron: { ipcMain: { handle: (name, callback) => handlers.set(name, callback) } },
    './handleStreamWithContext': { cancelHandler: () => vi.fn() },
    '../filePath': { getAiImageTemp: () => '/test-images' },
    './utils/aiImageDraft': { discardAIImageDraft: discard },
    fs: {
      existsSync: (target) => existsSync(target),
      promises: { rm, readdir: async () => [], realpath: (target) => realpath(target) },
      createWriteStream: () => {
        const stream = new EventEmitter()
        stream.end = vi.fn()
        streams.push(stream)
        return stream
      },
    },
  }
  // handler 使用 CommonJS require，注入 Electron 与文件边界，执行完整注册函数。
  const module = { exports: {} }
  new Function('require', 'module', source)((id) => dependencies[id] ?? require(id), module)
  module.exports({}, () => ({ ReadAIImage: readAIImage }))
})

const save = (draft = 'draft', filename = 'image.png') =>
  handlers.get('save-ai-image')(event, {
    sessionID: draft,
    chatDataStoreKey: 'ai',
    filename,
    buffer: Buffer.from('image'),
  })
const params = { draftId: 'draft', chatDataStoreKey: 'ai' }
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

it('reads image bytes through the active engine with the owning session and scope', async () => {
  const request = { SessionID: 'session', Scope: 'child', ImageID: 'obs-image', Variant: 'original' }
  const response = { Data: Buffer.from('image'), MIMEType: 'image/png' }
  readAIImage.mockImplementation((_params, callback) => callback(null, response))

  await expect(handlers.get('ReadAIImage')(event, request)).resolves.toEqual(response)
  expect(readAIImage).toHaveBeenCalledExactlyOnceWith(request, expect.any(Function))

  readAIImage.mockImplementation((_params, callback) => callback(new Error('image unavailable')))
  await expect(handlers.get('ReadAIImage')(event, request)).rejects.toThrow('image unavailable')
})

it('discard waits for unfinished writes before removing the draft', async () => {
  const writing = save()
  const discarding = handlers.get('discard-ai-image-draft')(event, params)
  await flush()
  expect(discard).not.toHaveBeenCalled()
  streams[0].emit('finish')
  expect(streams[0].end).toHaveBeenCalledExactlyOnceWith(Buffer.from('image'))
  await expect(writing).resolves.toBe(path.join('/test-images', 'ai', 'draft', 'image.png'))
  expect(event.sender.send).not.toHaveBeenCalled()
  await discarding
  expect(discard).toHaveBeenCalledExactlyOnceWith('/test-images', params)
})

it('write failure still allows cleanup and later writes', async () => {
  const error = new Error('disk full')
  const writing = expect(save()).rejects.toThrow('disk full')
  const discarding = handlers.get('discard-ai-image-draft')(event, params)
  streams[0].emit('error', error)
  await Promise.all([writing, discarding])
  expect(discard).toHaveBeenCalledExactlyOnceWith('/test-images', params)
  expect(event.sender.send).not.toHaveBeenCalled()

  // 已失败的写入需从等待集合移除，后续重试不能被旧的 rejected Promise 阻挡。
  const retry = save()
  streams[1].emit('finish')
  await retry
  await handlers.get('discard-ai-image-draft')(event, params)
  expect(discard).toHaveBeenCalledTimes(2)
})

it('rejects a session id that leaves the image directory before deleting', async () => {
  await expect(
    handlers.get('delete-ai-image')(event, { sessionID: ['../escape', 'kept'], chatDataStoreKey: 'ai' }, 'token'),
  ).rejects.toThrow('会话图片目录不合法')
  expect(rm).not.toHaveBeenCalled()
  expect(event.sender.send).toHaveBeenCalledWith('delete-ai-image-err-token', {
    targetPath: '',
    error: '会话图片目录不合法',
  })
})

it('does not clear the source directory when every session id is empty', async () => {
  await expect(
    handlers.get('delete-ai-image')(event, { sessionID: [''], chatDataStoreKey: 'ai' }, 'token'),
  ).rejects.toThrow('会话图片目录不合法')
  expect(rm).not.toHaveBeenCalled()
})

it('rejects a store directory whose real path leaves the image root', async () => {
  const store = path.resolve('/test-images', 'ai')
  realpath.mockImplementation(async (target) => {
    if (target === store || target.startsWith(store + path.sep)) {
      return path.resolve('/outside/ai', path.relative(store, target))
    }
    return target
  })
  await expect(
    handlers.get('delete-ai-image')(event, { sessionID: ['session-a'], chatDataStoreKey: 'ai' }, 'token'),
  ).rejects.toThrow('会话图片目录不合法')
  expect(rm).not.toHaveBeenCalled()
})

it('does not clear the shared root or another source when this source points there', async () => {
  const root = path.resolve('/test-images')
  const store = path.resolve(root, 'ai')
  const sibling = path.resolve(root, 'other')
  realpath.mockImplementation(async (target) => (target === store ? sibling : target))
  await expect(
    handlers.get('delete-ai-image')(event, { sessionID: [], chatDataStoreKey: 'ai' }, 'token'),
  ).rejects.toThrow('会话图片目录不合法')
  expect(rm).not.toHaveBeenCalled()

  realpath.mockImplementation(async (target) => (target === store ? root : target))
  await expect(
    handlers.get('delete-ai-image')(event, { sessionID: [], chatDataStoreKey: 'ai' }, 'token'),
  ).rejects.toThrow('会话图片目录不合法')
  expect(rm).not.toHaveBeenCalled()
})

it('completes without deleting when the image root does not exist', async () => {
  const root = path.resolve('/test-images')
  existsSync.mockImplementation((target) => {
    const value = String(target)
    return value !== root && !value.startsWith(root + path.sep)
  })
  realpath.mockImplementation(async (target) => {
    if (target === root) {
      const error = new Error('missing image root')
      error.code = 'ENOENT'
      throw error
    }
    return target
  })
  await expect(
    handlers.get('delete-ai-image')(event, { sessionID: ['session-a'], chatDataStoreKey: 'ai' }, 'token'),
  ).resolves.toBe(true)
  expect(rm).not.toHaveBeenCalled()
  expect(event.sender.send).not.toHaveBeenCalledWith(
    'delete-ai-image-err-token',
    expect.objectContaining({ error: '会话图片目录不合法' }),
  )
})

it('deletes only the resolved session directory', async () => {
  await handlers.get('delete-ai-image')(event, { sessionID: ['session-a'], chatDataStoreKey: 'ai' }, 'token')
  expect(rm).toHaveBeenCalledExactlyOnceWith(path.resolve('/test-images', 'ai', 'session-a'), {
    recursive: true,
    force: true,
  })
})
