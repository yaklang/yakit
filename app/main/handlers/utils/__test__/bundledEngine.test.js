const fsp = require('fs/promises')
const os = require('os')
const path = require('path')
const { bundledEngineEntry, resolveBundledEngineSource, readBundledEngineVersion } = require('../bundledEngine')

describe('bundled engine source', () => {
  let root
  const loadExtraFilePath = (file) => path.join(root, file)

  beforeEach(async () => {
    root = await fsp.mkdtemp(path.join(os.tmpdir(), 'yakit-bundled-engine-test-'))
    await fsp.mkdir(path.join(root, 'bins'))
  })

  afterEach(async () => {
    await fsp.rm(root, { recursive: true, force: true })
  })

  it('maps runtime platform and architecture to the packaged entry', () => {
    expect(bundledEngineEntry('linux', 'x64')).toBe('bins/yak_linux_amd64')
    expect(bundledEngineEntry('linux', 'arm64')).toBe('bins/yak_linux_arm64')
    expect(bundledEngineEntry('win32', 'x64')).toBe('bins/yak_windows_amd64.exe')
  })

  it('prefers a valid Linux ELF over the legacy archive', async () => {
    const elfPath = loadExtraFilePath('bins/yak_linux_amd64')
    await fsp.writeFile(elfPath, Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x01]))
    await fsp.writeFile(loadExtraFilePath('bins/yak.zip'), 'legacy')

    expect(resolveBundledEngineSource({ loadExtraFilePath, platform: 'linux', arch: 'x64' })).toEqual({
      kind: 'elf',
      path: elfPath,
      entry: 'bins/yak_linux_amd64',
    })
  })

  it('falls back to the legacy archive when the ELF is absent', async () => {
    const zipPath = loadExtraFilePath('bins/yak.zip')
    await fsp.writeFile(zipPath, 'legacy')

    expect(resolveBundledEngineSource({ loadExtraFilePath, platform: 'linux', arch: 'arm64' })).toEqual({
      kind: 'zip',
      path: zipPath,
      entry: 'bins/yak_linux_arm64',
    })
  })

  it('rejects an invalid ELF instead of falling back to the archive', async () => {
    await fsp.writeFile(loadExtraFilePath('bins/yak_linux_amd64'), 'not-elf')
    await fsp.writeFile(loadExtraFilePath('bins/yak.zip'), 'legacy')

    expect(() => resolveBundledEngineSource({ loadExtraFilePath, platform: 'linux', arch: 'x64' })).toThrow(
      'Bundled engine ELF is invalid',
    )
  })

  it.each([
    ['empty file', async (file) => fsp.writeFile(file, '')],
    ['directory', async (file) => fsp.mkdir(file)],
  ])('rejects an ELF %s instead of falling back to the archive', async (_case, createInvalidSource) => {
    await createInvalidSource(loadExtraFilePath('bins/yak_linux_amd64'))
    await fsp.writeFile(loadExtraFilePath('bins/yak.zip'), 'legacy')

    expect(() => resolveBundledEngineSource({ loadExtraFilePath, platform: 'linux', arch: 'x64' })).toThrow(
      'Bundled engine ELF is invalid',
    )
  })

  it('ignores a raw engine on non-Linux platforms and uses the archive', async () => {
    await fsp.writeFile(loadExtraFilePath('bins/yak_darwin_amd64'), Buffer.from([0x7f, 0x45, 0x4c, 0x46]))
    const zipPath = loadExtraFilePath('bins/yak.zip')
    await fsp.writeFile(zipPath, 'legacy')

    expect(resolveBundledEngineSource({ loadExtraFilePath, platform: 'darwin', arch: 'x64' })).toEqual({
      kind: 'zip',
      path: zipPath,
      entry: 'bins/yak_darwin_amd64',
    })
  })

  it('returns no source when neither packaged form exists', () => {
    expect(resolveBundledEngineSource({ loadExtraFilePath, platform: 'linux', arch: 'x64' })).toBeNull()
  })

  it('reads a trimmed version and tolerates an omitted version marker', async () => {
    const source = { kind: 'elf', path: 'engine', entry: 'bins/yak_linux_amd64' }
    expect(readBundledEngineVersion({ source, loadExtraFilePath })).toBe('')
    await fsp.writeFile(loadExtraFilePath('bins/engine-version.txt'), ' 1.2.3\r\n')
    expect(readBundledEngineVersion({ source, loadExtraFilePath })).toBe('1.2.3')
    expect(readBundledEngineVersion({ source: null, loadExtraFilePath })).toBe('')
  })
})
