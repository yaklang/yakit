const fs = require('fs')
const path = require('path')

const engineArch = (arch) => (arch === 'arm64' ? 'arm64' : 'amd64')

const bundledEngineEntry = (platform, arch) => {
  const targetPlatform = platform === 'win32' ? 'windows' : platform
  return `bins/yak_${targetPlatform}_${engineArch(arch)}${platform === 'win32' ? '.exe' : ''}`
}

const assertLinuxElf = (file) => {
  const stat = fs.statSync(file)
  if (!stat.isFile() || stat.size < 4) throw new Error(`Bundled engine ELF is invalid: ${file}`)
  const descriptor = fs.openSync(file, 'r')
  try {
    const magic = Buffer.alloc(4)
    if (
      fs.readSync(descriptor, magic, 0, magic.length, 0) !== magic.length ||
      !magic.equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))
    ) {
      throw new Error(`Bundled engine ELF is invalid: ${file}`)
    }
  } finally {
    fs.closeSync(descriptor)
  }
}

const resolveBundledEngineSource = ({ loadExtraFilePath, platform = process.platform, arch = process.arch }) => {
  const entry = bundledEngineEntry(platform, arch)
  if (platform === 'linux') {
    const elfPath = loadExtraFilePath(entry)
    if (fs.existsSync(elfPath)) {
      assertLinuxElf(elfPath)
      return { kind: 'elf', path: elfPath, entry }
    }
  }

  const zipPath = loadExtraFilePath(path.join('bins', 'yak.zip'))
  if (fs.existsSync(zipPath)) return { kind: 'zip', path: zipPath, entry }
  return null
}

const readBundledEngineVersion = ({ source, loadExtraFilePath }) => {
  if (!source) return ''
  const versionPath = loadExtraFilePath(path.join('bins', 'engine-version.txt'))
  if (!fs.existsSync(versionPath)) return ''
  return `${fs.readFileSync(versionPath, 'utf8')}`.trim()
}

module.exports = { bundledEngineEntry, resolveBundledEngineSource, readBundledEngineVersion }
