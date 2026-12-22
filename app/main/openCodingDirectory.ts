import { constants } from 'node:fs'
import { access, readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, isAbsolute, join } from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { app, nativeImage, shell } from 'electron'
import { validateOpenPath } from './security'

type Application = {
  id: string
  name: string
  mac?: string[]
  windows?: string
  command?: string
  jetbrains?: boolean
  manager?: boolean
}

const applications: Application[] = [
  {
    id: 'vscode',
    name: 'VS Code',
    mac: ['Visual Studio Code', 'Code'],
    windows: 'Microsoft VS Code/Code.exe',
    command: 'code',
  },
  {
    id: 'insiders',
    name: 'VS Code Insiders',
    mac: ['Visual Studio Code - Insiders'],
    windows: 'Microsoft VS Code Insiders/Code - Insiders.exe',
    command: 'code-insiders',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    mac: ['Cursor', 'Cursor Preview', 'Cursor Nightly'],
    windows: 'Cursor/Cursor.exe',
    command: 'cursor',
  },
  { id: 'windsurf', name: 'Windsurf', mac: ['Windsurf'], windows: 'Windsurf/Windsurf.exe', command: 'windsurf' },
  { id: 'zed', name: 'Zed', mac: ['Zed', 'Zed Preview'], windows: 'Zed/Zed.exe', command: 'zed' },
  {
    id: 'sublime',
    name: 'Sublime Text',
    mac: ['Sublime Text'],
    windows: 'Sublime Text/sublime_text.exe',
    command: 'subl',
  },
  {
    id: 'files',
    name: process.platform === 'darwin' ? 'Finder' : process.platform === 'win32' ? 'Explorer' : 'Files',
    manager: true,
  },
  {
    id: 'terminal',
    name: process.platform === 'win32' ? 'Windows Terminal' : 'Terminal',
    mac: ['/System/Applications/Utilities/Terminal.app'],
    command: process.platform === 'win32' ? 'wt' : 'x-terminal-emulator',
  },
  { id: 'iterm', name: 'iTerm', mac: ['iTerm', 'iTerm2'] },
  { id: 'ghostty', name: 'Ghostty', mac: ['Ghostty'], command: 'ghostty' },
  { id: 'xcode', name: 'Xcode', mac: ['Xcode'] },
  ...[
    ['idea', 'IntelliJ IDEA', 'IntelliJ IDEA CE'],
    ['rider', 'Rider'],
    ['goland', 'GoLand'],
    ['rustrover', 'RustRover'],
    ['pycharm', 'PyCharm', 'PyCharm CE'],
    ['webstorm', 'WebStorm'],
    ['phpstorm', 'PhpStorm'],
    ['clion', 'CLion'],
  ].map(([command, name, ...aliases]) => ({ id: command, name, mac: [name, ...aliases], command, jetbrains: true })),
]

type Target = { id: string; name: string; location: string; icon?: string }

async function subdirectories(root: string) {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(root, entry.name))
    .sort()
    .reverse()
}

// Keep command discovery and launch arguments in the main process. Only IDs,
// display names and icons cross the IPC boundary.
async function discover(): Promise<Target[]> {
  const mac = process.platform === 'darwin'
  const win = process.platform === 'win32'
  const programRoots = [
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs'),
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
  ].filter((dir): dir is string => !!dir && isAbsolute(dir))
  const jetBrains = win
    ? (await Promise.all(programRoots.map((root) => subdirectories(join(root, 'JetBrains'))))).flat()
    : []
  const paths = (process.env.PATH || '').split(delimiter).filter(isAbsolute)
  const macRoots = [
    '/Applications',
    join(homedir(), 'Applications'),
    join(homedir(), 'Library/Application Support/JetBrains/Toolbox/apps'),
  ]
  const candidates = (target: Application) => {
    if (mac)
      return (target.mac || []).flatMap((name) =>
        isAbsolute(name) ? [name] : macRoots.map((root) => join(root, name + '.app')),
      )
    if (!target.command) return []
    const names = win ? [target.command + '.exe'] : [target.command]
    return [
      ...(win && target.windows ? programRoots.map((root) => join(root, target.windows!)) : []),
      ...(win && target.jetbrains
        ? jetBrains.flatMap((root) => [
            join(root, 'bin', target.command + '64.exe'),
            join(root, 'bin', target.command + '.exe'),
          ])
        : []),
      ...paths.flatMap((root) => names.map((name) => join(root, name))),
    ]
  }
  const results = await Promise.all(
    applications.map(async (target): Promise<Target | undefined> => {
      let location = ''
      if (target.manager) {
        location = mac
          ? '/System/Library/CoreServices/Finder.app'
          : win
            ? join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe')
            : ''
      } else {
        for (const path of candidates(target)) {
          try {
            await access(path, constants.X_OK)
            const info = await stat(path)
            if (mac ? info.isDirectory() : info.isFile()) {
              location = path
              break
            }
          } catch {
            /* Application not installed here. */
          }
        }
        if (!location) return
      }
      const icon =
        location &&
        (await (
          mac
            ? nativeImage.createThumbnailFromPath(location, { width: 32, height: 32 })
            : app.getFileIcon(location, { size: 'normal' })
        )
          .then((image) => image.toDataURL())
          .catch(() => undefined))
      return { id: target.id, name: target.name, location, icon }
    }),
  )
  return results.filter((item): item is Target => !!item)
}

let cache: Promise<Target[]> | undefined
let expiresAt = 0
function getTargets() {
  if (!cache || Date.now() >= expiresAt) {
    expiresAt = Date.now() + 60000
    cache = discover().catch((error) => {
      cache = undefined
      throw error
    })
  }
  return cache
}

export async function listDirectoryTargets() {
  return (await getTargets()).map(({ id, name, icon }) => ({ id, name, icon }))
}

export async function openCodingDirectory(id: string, path: string) {
  const directory = validateOpenPath(path)
  if (!(await stat(directory)).isDirectory()) throw new Error('Expected a directory')
  const target = (await getTargets()).find((item) => item.id === id)
  if (!target) throw new Error('Application unavailable')
  if (process.platform === 'darwin') {
    await promisify(execFile)('/usr/bin/open', ['-a', target.location, directory])
    return
  }
  if (id === 'files') {
    const error = await shell.openPath(directory)
    if (error) throw new Error(error)
    return
  }
  const args =
    id === 'terminal'
      ? process.platform === 'win32'
        ? ['-d', directory]
        : []
      : id === 'ghostty'
        ? ['--working-directory=' + directory]
        : [directory]
  await new Promise<void>((resolve, reject) => {
    const child = spawn(target.location, args, { detached: true, stdio: 'ignore', cwd: directory, shell: false })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}
