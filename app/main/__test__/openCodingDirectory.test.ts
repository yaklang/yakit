// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { execute, thumbnail } = vi.hoisted(() => ({
  execute: vi.fn((_file: string, _args: string[], done: () => void) => done()),
  thumbnail: vi.fn(async () => ({ toDataURL: () => 'data:image/png;base64,icon' })),
}))
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  execFile: execute,
}))
vi.mock('electron', () => ({ nativeImage: { createThumbnailFromPath: thumbnail } }))
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...fs,
    access: async (path: string) => {
      if (!['/Applications/GoLand.app', '/Applications/Visual Studio Code.app'].includes(path))
        throw new Error('not installed')
    },
    stat: async (path: string) => (path.endsWith('.app') ? { isDirectory: () => true } : fs.stat(path)),
  }
})
const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
let folder: string
beforeEach(async () => {
  vi.resetModules()
  vi.clearAllMocks()
  folder = await mkdtemp(join(tmpdir(), 'memfit demo ; & '))
  Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true })
})
afterEach(async () => {
  Object.defineProperty(process, 'platform', platform)
  await rm(folder, { recursive: true, force: true })
})

it('仅显示已探测的本机应用，不暴露启动命令，复用图标缓存', async () => {
  const { listDirectoryTargets } = await import('../openCodingDirectory')
  const available = await listDirectoryTargets()
  expect(available.map((x) => x.name)).toEqual(['VS Code', 'Finder', 'GoLand'])
  expect(available[0]).not.toHaveProperty('location')
  expect(available[0].icon).toMatch(/^data:image/)
  await listDirectoryTargets()
  expect(thumbnail).toHaveBeenCalledTimes(3)
})

it('只允许已发现的应用与真实目录，特殊字符始终作为一个参数传入', async () => {
  const { openCodingDirectory } = await import('../openCodingDirectory')
  await expect(openCodingDirectory('/bin/sh', folder)).rejects.toThrow('unavailable')
  await expect(openCodingDirectory('idea', folder)).rejects.toThrow('unavailable')
  await expect(openCodingDirectory('goland', 'relative')).rejects.toThrow('absolute')
  const file = join(folder, 'note.txt')
  await writeFile(file, 'example')
  await expect(openCodingDirectory('goland', file)).rejects.toThrow('directory')
  expect(execute).not.toHaveBeenCalled()
  await openCodingDirectory('goland', folder)
  expect(execute).toHaveBeenCalledWith(
    '/usr/bin/open',
    ['-a', '/Applications/GoLand.app', folder],
    expect.any(Function),
  )
})
