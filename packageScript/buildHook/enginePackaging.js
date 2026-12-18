const fs = require('fs')
const path = require('path')

const ENGINE_MODES = ['on', 'off']
const ENGINE_FORMATS = ['zip', 'elf']

const resolveEngineMode = (value = process.env.YAKIT_BUILTIN_ENGINE) => {
  const mode = (value || 'off').toLowerCase()
  if (!ENGINE_MODES.includes(mode)) {
    throw new Error(`YAKIT_BUILTIN_ENGINE must be on or off, got ${value}`)
  }
  return mode
}

const resolveEngineFormat = (value = process.env.YAKIT_BUILTIN_ENGINE_FORMAT) => {
  const format = (value || 'zip').toLowerCase()
  if (!ENGINE_FORMATS.includes(format)) {
    throw new Error(`YAKIT_BUILTIN_ENGINE_FORMAT must be zip or elf, got ${value}`)
  }
  return format
}

const engineArchiveFor = (platform, arch) => {
  if (platform === 'win32') return 'bins/yak_windows_amd64.zip'
  const cpu = arch === 'arm64' ? 'arm64' : 'amd64'
  if (platform === 'linux') return `bins/yak_linux_${cpu}.zip`
  if (platform === 'darwin') return `bins/yak_darwin_${cpu}.zip`
  return ''
}

const enginePayloadFor = (platform, arch, format = resolveEngineFormat()) => {
  if (format === 'elf') {
    if (platform !== 'linux') throw new Error('ELF engine packaging is only supported on Linux')
    const cpu = arch === 'arm64' ? 'arm64' : 'amd64'
    const file = `bins/yak_linux_${cpu}`
    return { source: file, destination: file }
  }
  return { source: engineArchiveFor(platform, arch), destination: 'bins/yak.zip' }
}

const engineSha256For = (archive) => (archive.endsWith('.zip') ? archive.replace(/\.zip$/, '.sha256.txt') : '')

const assertEngineArchive = (archive, { withBuiltinEngine, cwd = process.cwd() } = {}) => {
  if (!withBuiltinEngine || !archive) return
  const target = path.isAbsolute(archive) ? archive : path.resolve(cwd, archive)
  if (!fs.existsSync(target)) {
    throw new Error(`YAKIT_BUILTIN_ENGINE=on but ${archive} is missing; prepare the built-in engine before packing`)
  }
}

module.exports = {
  resolveEngineMode,
  resolveEngineFormat,
  engineArchiveFor,
  enginePayloadFor,
  engineSha256For,
  assertEngineArchive,
}
