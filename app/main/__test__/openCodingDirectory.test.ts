// @vitest-environment node
import { EventEmitter } from 'node:events'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type MockEntry =
  | { kind: 'dir' }
  | { kind: 'file' }
  | { kind: 'msix' }
  | { kind: 'broken-link' }
  | { kind: 'dir-entries'; entries: Array<{ name: string; isDirectory: () => boolean }> }

const mocks = vi.hoisted(() => ({
  execute: vi.fn((_file: string, _args: string[], done: () => void) => done()),
  spawn: vi.fn(),
  thumbnail: vi.fn(async () => ({ toDataURL: () => 'data:image/png;base64,mac-icon' })),
  fileIcon: vi.fn(async () => ({ toDataURL: () => 'data:image/png;base64,file-icon' })),
  openPath: vi.fn(async () => ''),
  fsEntries: new Map<string, MockEntry>(),
}))

vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  execFile: mocks.execute,
  spawn: mocks.spawn,
}))
vi.mock('electron', () => ({
  nativeImage: { createThumbnailFromPath: mocks.thumbnail },
  app: { getFileIcon: mocks.fileIcon },
  shell: { openPath: mocks.openPath },
}))
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...fs,
    access: async (path: string) => {
      const entry = mocks.fsEntries.get(path)
      if (!entry || entry.kind === 'dir-entries') throw Object.assign(new Error('not installed'), { code: 'ENOENT' })
    },
    stat: async (path: string) => {
      const entry = mocks.fsEntries.get(path)
      if (!entry || entry.kind === 'dir-entries') return fs.stat(path)
      if (entry.kind === 'msix') throw Object.assign(new Error('permission denied'), { code: 'EACCES' })
      if (entry.kind === 'broken-link') throw Object.assign(new Error('missing target'), { code: 'ENOENT' })
      return { isDirectory: () => entry.kind === 'dir', isFile: () => entry.kind === 'file' }
    },
    lstat: async (path: string) => {
      const entry = mocks.fsEntries.get(path)
      if (!entry || entry.kind === 'dir-entries') return fs.lstat(path)
      return {
        isDirectory: () => entry.kind === 'dir',
        isFile: () => entry.kind === 'file',
        isSymbolicLink: () => entry.kind === 'msix' || entry.kind === 'broken-link',
      }
    },
    readdir: async (path: string, options?: unknown) => {
      const entry = mocks.fsEntries.get(path)
      if (entry?.kind === 'dir-entries') return entry.entries
      return fs.readdir(path, options as Parameters<typeof fs.readdir>[1])
    },
  }
})

const platformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform')!
const envKeys = ['LOCALAPPDATA', 'ProgramFiles', 'ProgramFiles(x86)', 'PATH', 'SystemRoot'] as const
let savedEnv: Record<(typeof envKeys)[number], string | undefined>
let folder: string

const setPlatform = (value: NodeJS.Platform) => {
  Object.defineProperty(process, 'platform', { value, configurable: true })
}

const mockSpawnSuccess = () => {
  const unref = vi.fn()
  mocks.spawn.mockImplementation(() => {
    const child = Object.assign(new EventEmitter(), { unref })
    queueMicrotask(() => child.emit('spawn'))
    return child
  })
  return unref
}

beforeEach(async () => {
  vi.resetModules()
  vi.clearAllMocks()
  mocks.fsEntries.clear()
  mocks.openPath.mockResolvedValue('')
  savedEnv = {
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    ProgramFiles: process.env.ProgramFiles,
    'ProgramFiles(x86)': process.env['ProgramFiles(x86)'],
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
  }
  folder = await realpath(await mkdtemp(join(tmpdir(), 'memfit demo ; & ')))
})

afterEach(async () => {
  Object.defineProperty(process, 'platform', platformDescriptor)
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key]
    else process.env[key] = savedEnv[key]
  }
  await rm(folder, { recursive: true, force: true })
})

describe('darwin', () => {
  beforeEach(() => {
    setPlatform('darwin')
    mocks.fsEntries.set('/Applications/GoLand.app', { kind: 'dir' })
    mocks.fsEntries.set('/Applications/Visual Studio Code.app', { kind: 'dir' })
  })

  it('仅显示已探测的本机应用，不暴露启动命令，复用图标缓存', async () => {
    const { listDirectoryTargets } = await import('../openCodingDirectory')
    const available = await listDirectoryTargets()
    expect(available.map((x) => x.name)).toEqual(['VS Code', 'Finder', 'GoLand'])
    expect(available[0]).not.toHaveProperty('location')
    expect(available[0].icon).toMatch(/^data:image/)
    await listDirectoryTargets()
    expect(mocks.thumbnail).toHaveBeenCalledTimes(3)
  })

  it('只允许已发现的应用与真实目录，特殊字符始终作为一个参数传入', async () => {
    const { openCodingDirectory } = await import('../openCodingDirectory')
    await expect(openCodingDirectory('/bin/sh', folder)).rejects.toThrow('unavailable')
    await expect(openCodingDirectory('idea', folder)).rejects.toThrow('unavailable')
    await expect(openCodingDirectory('goland', 'relative')).rejects.toThrow('absolute')
    const file = join(folder, 'note.txt')
    await writeFile(file, 'example')
    await expect(openCodingDirectory('goland', file)).rejects.toThrow('directory')
    expect(mocks.execute).not.toHaveBeenCalled()
    await openCodingDirectory('goland', folder)
    expect(mocks.execute).toHaveBeenCalledWith(
      '/usr/bin/open',
      ['-a', '/Applications/GoLand.app', folder],
      expect.any(Function),
    )
  })
})

describe('win32', () => {
  const vscodeExe = 'C:\\Users\\dev\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe'
  const golandExe = 'C:\\Program Files\\JetBrains\\GoLand 2025.2\\bin\\goland64.exe'
  const wtAlias = 'C:\\Users\\dev\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe'
  const brokenZed = 'C:\\Tools\\zed.exe'
  const dirSubl = 'C:\\Tools\\subl.exe'

  beforeEach(() => {
    setPlatform('win32')
    process.env.LOCALAPPDATA = 'C:\\Users\\dev\\AppData\\Local'
    process.env.ProgramFiles = 'C:\\Program Files'
    delete process.env['ProgramFiles(x86)']
    process.env.SystemRoot = 'C:\\Windows'
    process.env.PATH = 'C:\\Users\\dev\\AppData\\Local\\Microsoft\\WindowsApps;C:\\Tools;relative\\bin'

    mocks.fsEntries.set('C:\\Program Files\\JetBrains', {
      kind: 'dir-entries',
      entries: [
        { name: 'GoLand 2024.3', isDirectory: () => true },
        { name: 'GoLand 2025.2', isDirectory: () => true },
        { name: 'readme.txt', isDirectory: () => false },
      ],
    })
    mocks.fsEntries.set(vscodeExe, { kind: 'file' })
    mocks.fsEntries.set(golandExe, { kind: 'file' })
    mocks.fsEntries.set(wtAlias, { kind: 'msix' })
    mocks.fsEntries.set(brokenZed, { kind: 'broken-link' })
    mocks.fsEntries.set(dirSubl, { kind: 'dir' })
  })

  it('探测 Programs、JetBrains 与 MSIX 执行别名，过滤断链与目录', async () => {
    const { listDirectoryTargets } = await import('../openCodingDirectory')
    const available = await listDirectoryTargets()
    expect(available.map((x) => ({ id: x.id, name: x.name }))).toEqual([
      { id: 'vscode', name: 'VS Code' },
      { id: 'files', name: 'Explorer' },
      { id: 'terminal', name: 'Windows Terminal' },
      { id: 'goland', name: 'GoLand' },
    ])
    expect(mocks.fileIcon).toHaveBeenCalledWith(wtAlias, { size: 'normal' })
    expect(mocks.fileIcon).toHaveBeenCalledWith('C:\\Windows\\explorer.exe', { size: 'normal' })
  })

  it('使用 shell.openPath 打开资源管理器，并用 -d 启动 Windows Terminal 与 IDE', async () => {
    const unref = mockSpawnSuccess()
    const { openCodingDirectory } = await import('../openCodingDirectory')

    await openCodingDirectory('files', folder)
    expect(mocks.openPath).toHaveBeenCalledWith(folder)
    expect(mocks.spawn).not.toHaveBeenCalled()

    await openCodingDirectory('terminal', folder)
    expect(mocks.spawn).toHaveBeenLastCalledWith(wtAlias, ['-d', folder], {
      detached: true,
      stdio: 'ignore',
      cwd: folder,
      shell: false,
    })

    await openCodingDirectory('goland', folder)
    expect(mocks.spawn).toHaveBeenLastCalledWith(golandExe, [folder], {
      detached: true,
      stdio: 'ignore',
      cwd: folder,
      shell: false,
    })
    expect(unref).toHaveBeenCalledTimes(2)

    mocks.openPath.mockResolvedValueOnce('Access is denied')
    await expect(openCodingDirectory('files', folder)).rejects.toThrow('Access is denied')
  })
})

describe('linux', () => {
  beforeEach(() => {
    setPlatform('linux')
    delete process.env.LOCALAPPDATA
    delete process.env.ProgramFiles
    delete process.env['ProgramFiles(x86)']
    process.env.PATH = '/usr/local/bin:/usr/bin:relative'

    mocks.fsEntries.set('/usr/bin/code', { kind: 'file' })
    mocks.fsEntries.set('/usr/bin/x-terminal-emulator', { kind: 'file' })
    mocks.fsEntries.set('/usr/local/bin/ghostty', { kind: 'file' })
  })

  it('按 PATH 探测应用并按终端 / Ghostty / IDE 约定传参启动', async () => {
    const unref = mockSpawnSuccess()
    const { listDirectoryTargets, openCodingDirectory } = await import('../openCodingDirectory')
    const available = await listDirectoryTargets()
    expect(available.map((x) => ({ id: x.id, name: x.name }))).toEqual([
      { id: 'vscode', name: 'VS Code' },
      { id: 'files', name: 'Files' },
      { id: 'terminal', name: 'Terminal' },
      { id: 'ghostty', name: 'Ghostty' },
    ])
    expect(available.find((x) => x.id === 'files')?.icon).toBe('')

    await openCodingDirectory('files', folder)
    expect(mocks.openPath).toHaveBeenCalledWith(folder)

    await openCodingDirectory('terminal', folder)
    expect(mocks.spawn).toHaveBeenLastCalledWith('/usr/bin/x-terminal-emulator', [], {
      detached: true,
      stdio: 'ignore',
      cwd: folder,
      shell: false,
    })

    await openCodingDirectory('ghostty', folder)
    expect(mocks.spawn).toHaveBeenLastCalledWith('/usr/local/bin/ghostty', [`--working-directory=${folder}`], {
      detached: true,
      stdio: 'ignore',
      cwd: folder,
      shell: false,
    })

    await openCodingDirectory('vscode', folder)
    expect(mocks.spawn).toHaveBeenLastCalledWith('/usr/bin/code', [folder], {
      detached: true,
      stdio: 'ignore',
      cwd: folder,
      shell: false,
    })
    expect(unref).toHaveBeenCalledTimes(3)
  })
})
