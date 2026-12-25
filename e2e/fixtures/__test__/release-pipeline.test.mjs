// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { cp, mkdtemp, mkdir, readFile, readlink, rm, stat, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import {
  artifactName,
  assertPlan,
  assertReady,
  assertSourceRun,
  assertVersion,
  createPlan,
  currentElectronVersion,
  legacyElectronVersion,
  sha256,
} from '../../../scripts/release/model.mjs'
import { archive, extract, run } from '../../../scripts/release/io.mjs'
import { dependencyKey, packagingManifest } from '../../../scripts/release/toolchain.mjs'
import {
  downloadEngine,
  engineFile,
  injectEngine,
  notarizeApp,
  signWithTimestampRetry,
  validateStapledTicket,
} from '../../../scripts/release/engine.mjs'
import {
  finalizePackage,
  finishFinalizedApp,
  makeConfig,
  preparePackage,
  signMacApp,
} from '../../../scripts/release/package.mjs'
import { createReleasePlan, setVersion } from '../../../scripts/release/prepare.mjs'
import {
  assertReleaseBinding,
  assertResults,
  rehearsalAssetName,
  testOssObject,
} from '../../../scripts/release/finalize.mjs'
import { ossAuthorization, verifyOssEtag } from '../../../scripts/release/oss.mjs'

const require = createRequire(import.meta.url)
const temporary = []
const plan = (editions = 'yakit,yakitEE') =>
  createPlan({
    editions,
    version: '1.4.9-1030',
    sha: 'a'.repeat(40),
    runId: '123',
    repository: 'yaklang/yakit',
    ref: 'v1.4.9-1030',
    refType: 'tag',
  })
const descriptor = (target) => ({
  target: target.id,
  sha: 'a'.repeat(40),
  version: '1.4.9-1030',
  sha256: 'b'.repeat(64),
})
async function directory() {
  const value = await mkdtemp(path.join(os.tmpdir(), 'yakit-release-'))
  temporary.push(value)
  return value
}
afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(temporary.splice(0).map((file) => rm(file, { recursive: true, force: true })))
})

describe('release package.json version', () => {
  const cwd = process.cwd()
  const manifest = { name: 'yakit', version: '1.0.0' }
  const readManifest = async () => JSON.parse(await readFile('package.json', 'utf8'))

  beforeEach(async () => {
    const root = await directory()
    await writeFile(path.join(root, 'package.json'), JSON.stringify(manifest))
    process.chdir(root)
  })
  afterEach(() => process.chdir(cwd))

  it.each([
    ['v1.4.9-1211', 'yakit,yakitEE', '1.4.9-1211'],
    ['v1.1.2-1211-memfit', 'memfit', '1.1.2-1211'],
    ['v1.2.4-1120-irify', 'irify,irifyEE', '1.2.4-1120'],
  ])('writes the planned version for %s even on a different ref', async (tag, editions, version) => {
    const plan = await createReleasePlan({
      GITHUB_REF_TYPE: 'tag',
      GITHUB_REF_NAME: tag,
      GITHUB_SHA: 'a'.repeat(40),
      GITHUB_RUN_ID: '123',
      RELEASE_EDITIONS: editions,
    })
    vi.stubEnv('CI_COMMIT_TAG', 'v9.9.9')
    vi.stubEnv('GITHUB_REF_TYPE', 'tag')
    vi.stubEnv('GITHUB_REF_NAME', 'v9.9.9')
    await setVersion(plan.version)
    expect(await readManifest()).toEqual({ ...manifest, version })
  })

  it.each([undefined, 'v1.2.3'])('rejects an invalid plan version %s before writing', async (version) => {
    await expect(setVersion(version)).rejects.toThrow('Invalid release version')
    expect(await readManifest()).toEqual(manifest)
  })
})

describe('release identity and native matrix', () => {
  it('prepares both editions for five native targets and two Electron versions without latest', () => {
    const candidate = plan()
    expect(candidate.targets).toHaveLength(20)
    expect(new Set(candidate.targets.map((target) => target.id)).size).toBe(20)
    expect(new Set(candidate.targets.map((target) => target.runner)).size).toBe(5)
    expect(candidate.targets.filter((target) => target.platform === 'darwin')).toHaveLength(8)
    expect(
      candidate.targets.every(
        (target) => target.electronVersion === (target.legacy ? legacyElectronVersion : currentElectronVersion),
      ),
    ).toBe(true)
    expect(assertPlan(candidate)).toBe(candidate)
  })
  it('reads the normal Electron version from package.json before the legacy downgrade', () => {
    const packageVersion = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'))
      .devDependencies.electron
    expect(currentElectronVersion).toBe(packageVersion)
    for (const script of ['electron-builder.sh', 'electron-irify-builder.sh', 'electron-memfit-builder.sh']) {
      const source = readFileSync(new URL(`../../../packageScript/script/${script}`, import.meta.url), 'utf8')
      const readAt = source.indexOf("require('./package.json').devDependencies.electron")
      expect(readAt).toBeGreaterThan(-1)
      expect(source.indexOf('electron@22.3.27')).toBeGreaterThan(readAt)
      expect(source).not.toContain(`electron@${packageVersion}`)
      expect(source).not.toContain('yarn remove electron')
      expect(source).toContain('!= "undefined"')
      expect(source).toContain('node node_modules/electron/install.js')
    }
  })
  it('falls back to workspace package.json in sparse coordinator checkouts and guards createPlan when missing', async () => {
    const originalCwd = process.cwd()
    const workspace = await directory()
    await writeFile(path.join(workspace, 'package.json'), JSON.stringify({ devDependencies: { electron: '44.99.0' } }))
    const coordinatorModel = path.join(workspace, '.release/coordinator/scripts/release/model.mjs')
    await mkdir(path.dirname(coordinatorModel), { recursive: true })
    await cp(new URL('../../../scripts/release/model.mjs', import.meta.url), coordinatorModel)
    process.chdir(workspace)
    try {
      const mod = await import(`${pathToFileURL(coordinatorModel).href}?t=${Date.now()}-fallback`)
      expect(mod.currentElectronVersion).toBe('44.99.0')
    } finally {
      process.chdir(originalCwd)
    }

    const isolated = await directory()
    const isolatedModel = path.join(isolated, 'scripts/release/model.mjs')
    await mkdir(path.dirname(isolatedModel), { recursive: true })
    await cp(new URL('../../../scripts/release/model.mjs', import.meta.url), isolatedModel)
    process.chdir(isolated)
    try {
      const mod = await import(`${pathToFileURL(isolatedModel).href}?t=${Date.now()}-missing`)
      expect(mod.currentElectronVersion).toBeUndefined()
      expect(() =>
        mod.createPlan({
          editions: 'yakit',
          version: '1.4.9-1030',
          sha: 'a'.repeat(40),
          runId: '123',
          repository: 'yaklang/yakit',
          ref: 'v1.4.9-1030',
          refType: 'tag',
        }),
      ).toThrow('Missing package.json devDependencies.electron')
    } finally {
      process.chdir(originalCwd)
    }
  })
  it.each(['latest', '', '1.4', 'dev/1.4.9', '1.4.9/../../latest', '1.4.9;echo x', 'https://host/engine'])(
    'rejects an ambiguous engine version: %s',
    (version) => {
      expect(() => assertVersion(version)).toThrow()
    },
  )
  it.each(['1.4.9-beta5', '1.4.9-1030', '1.4.9'])('accepts an explicit published version: %s', (version) => {
    expect(assertVersion(version)).toBe(version)
  })
  it('rejects unknown or repeated editions and moved version tags', () => {
    expect(() => plan('yakit,yakit')).toThrow()
    expect(() => plan('unknown')).toThrow()
    expect(() => createPlan({ ...plan(), editions: 'yakit', ref: 'v1.4.9-1023', refType: 'tag' })).toThrow()
  })
  it('keeps existing installer names across all products and targets', () => {
    const candidate = createPlan({
      ...plan(),
      editions: 'yakit,yakitEE,irify,irifyEE,memfit',
      ref: 'test-all-products',
      refType: 'branch',
    })
    for (const target of candidate.targets) expect(artifactName(candidate, target)).not.toContain('undefined')
    expect(artifactName(candidate, candidate.targets[0])).toBe('Yakit-1.4.9-1030-windows-amd64.exe')
    const mac = candidate.targets.find(
      (target) =>
        target.edition === 'memfit' && target.platform === 'darwin' && target.arch === 'arm64' && !target.legacy,
    )
    expect(artifactName(candidate, mac)).toBe('MemfitAI-1.4.9-1030-darwin-arm64.dmg')
  })
  it('only seals a candidate when every target is present exactly once and from the same source', () => {
    const candidate = plan()
    const descriptors = candidate.targets.map(descriptor)
    expect(assertReady(candidate, descriptors).prepared).toHaveLength(20)
    expect(() => assertReady(candidate, descriptors.slice(1))).toThrow()
    expect(() => assertReady(candidate, [descriptors[0], ...descriptors.slice(0, -1)])).toThrow()
    expect(() =>
      assertReady(
        candidate,
        descriptors.map((item, index) => (index ? item : { ...item, sha: 'c'.repeat(40) })),
      ),
    ).toThrow()
    expect(() => assertPlan({ ...candidate, targets: candidate.targets.slice(1) })).toThrow()
  })
  it('rejects failed, foreign, PR, and unrelated source workflows', () => {
    const candidate = plan()
    const source = {
      id: 123,
      head_sha: candidate.sha,
      status: 'completed',
      conclusion: 'success',
      event: 'push',
      path: '.github/workflows/build-multi-prod.yml',
    }
    expect(() => assertSourceRun(candidate, source, 'yaklang/yakit')).not.toThrow()
    for (const change of [
      { conclusion: 'failure' },
      { head_sha: 'b'.repeat(40) },
      { event: 'pull_request' },
      { path: '.github/workflows/pull-request-test.yml' },
      { id: 124 },
    ]) {
      expect(() => assertSourceRun(candidate, { ...source, ...change }, 'yaklang/yakit')).toThrow()
    }
    expect(() => assertSourceRun(candidate, source, 'someone/fork')).toThrow()
  })
})

describe('engine-free preassembly', () => {
  beforeEach(() => {
    vi.stubEnv('YAKIT_EDITION', '')
    vi.stubEnv('YAKIT_LEGACY', '')
    vi.stubEnv('CSC_IDENTITY_AUTO_DISCOVERY', '')
  })
  it('uses a local Electron distribution only when supplied', () => {
    const candidate = plan()
    const target = candidate.targets.find((item) => item.platform === 'darwin')
    vi.stubEnv('ELECTRON_DIST', '/tmp/Electron dist')
    expect(makeConfig(candidate, target).electronDist).toBe('/tmp/Electron dist')
    vi.stubEnv('ELECTRON_DIST', '')
    expect(makeConfig(candidate, target).electronDist).toBeUndefined()
  })
  it('clears cached asar paths even when a packaging stage fails', async () => {
    const clear = vi.spyOn(require('@electron/asar'), 'uncacheAll')
    try {
      const candidate = { ...plan(), targets: [] }
      for (const stage of [preparePackage, finalizePackage]) {
        await expect(stage(candidate, {})).rejects.toThrow('Candidate target matrix')
      }
      expect(clear).toHaveBeenCalledTimes(2)
    } finally {
      clear.mockRestore()
    }
  })
  it('keeps runtime and application files, removes engine placeholders, and uses explicit Electron versions', () => {
    const candidate = plan()
    for (const target of candidate.targets) {
      const config = makeConfig(candidate, target)
      const platform = { win32: 'win', darwin: 'mac', linux: 'linux' }[target.platform]
      expect(config.electronVersion).toBe(target.electronVersion)
      expect(config.extraFiles.some((file) => file.to.startsWith('bins/engine-'))).toBe(false)
      expect(config[platform].extraFiles.some((file) => file.to === 'bins/yak.zip')).toBe(false)
      expect(config[platform].artifactName).toBe(artifactName(candidate, target))
      expect(config.files).toContain('dist/electron/**/*')
      expect(config.files).toContain('!.release{,/**/*}')
      expect(config.afterSign).toBeNull()
    }
  })
  it('retains executable permissions and framework symlinks in the archive', async () => {
    const temporary = await directory()
    const source = path.join(temporary, 'source')
    await mkdir(source)
    await writeFile(path.join(source, 'binary'), 'engine-free application', { mode: 0o755 })
    await symlink('binary', path.join(source, 'framework-current'))
    const file = path.join(temporary, 'app.tgz')
    await archive(source, file)
    const restored = path.join(temporary, 'restored')
    await extract(file, restored)
    expect(await readFile(path.join(restored, 'binary'), 'utf8')).toBe('engine-free application')
    expect((await stat(path.join(restored, 'binary'))).mode & 0o111).toBe(0o111)
    expect(await readlink(path.join(restored, 'framework-current'))).toBe('binary')
  })
})

describe('release dependency caches', () => {
  const manifest = {
    version: '1.4.9-1030',
    dependencies: { '@grpc/grpc-js': '^1.3.6' },
    devDependencies: {
      '@electron/notarize': '^2.5.0',
      electron: '27.0.0',
      'electron-builder': '26.15.3',
      esbuild: '0.28.1',
      typescript: '6.0.3',
      webdriverio: '9.30.0',
    },
    resolutions: { 'some-transitive-dependency': '1.0.0' },
  }
  it('preserves production dependencies and pinned packaging tools without test and compiler packages', () => {
    const tools = packagingManifest(manifest)
    expect(tools.dependencies).toEqual({
      ...manifest.dependencies,
      '@electron/notarize': '^2.5.0',
      electron: '27.0.0',
      'electron-builder': '26.15.3',
      esbuild: '0.28.1',
    })
    expect(tools.resolutions).toEqual(manifest.resolutions)
    expect(tools).not.toHaveProperty('scripts')
    expect(manifest.devDependencies).toHaveProperty('webdriverio')
  })
  it('reuses installed dependencies across software version bumps', () => {
    expect(dependencyKey({ ...manifest, version: '1.4.9-1106' }, 'locked bytes')).toBe(
      dependencyKey(manifest, 'locked bytes'),
    )
  })
  it('invalidates dependencies when direct versions, resolutions, or lockfile bytes change', () => {
    const key = dependencyKey(manifest, 'locked bytes')
    expect(dependencyKey({ ...manifest, dependencies: { '@grpc/grpc-js': '^1.4.0' } }, 'locked bytes')).not.toBe(key)
    expect(dependencyKey({ ...manifest, resolutions: {} }, 'locked bytes')).not.toBe(key)
    expect(dependencyKey(manifest, 'new locked bytes')).not.toBe(key)
  })
  it('gives full build tools and packaging-only tools different identities', () => {
    expect(dependencyKey(packagingManifest(manifest), 'locked bytes')).not.toBe(dependencyKey(manifest, 'locked bytes'))
  })
})

describe('pinned engine download and offline payload', () => {
  const target = { edition: 'yakit', platform: 'linux', arch: 'x64', legacy: false }
  const bytes = Buffer.from('verified engine bytes')
  function mockFetch({ missingSlim = false, corrupt = false, unavailable = false } = {}) {
    return vi.fn(async (url, file, options) => {
      if (unavailable) throw new Error('HTTP 503')
      if (missingSlim && url.includes('yak-slim_') && options?.optional) return false
      await writeFile(file, url.endsWith('.sha256.txt') ? (corrupt ? '0'.repeat(64) : sha256(bytes)) : bytes)
      return true
    })
  }
  it('pins slim bytes and their own SHA256 without resolving latest', async () => {
    const fetch = mockFetch()
    const engine = await downloadEngine(target, '1.4.9-beta5', await directory(), { fetch })
    expect(engine.type).toBe('slim')
    expect(engine.sourceSha256).toBe(sha256(bytes))
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'https://yaklang.oss-accelerate.aliyuncs.com/yak/1.4.9-beta5/yak-slim_linux_amd64',
      'https://yaklang.oss-accelerate.aliyuncs.com/yak/1.4.9-beta5/yak-slim_linux_amd64.sha256.txt',
    ])
  })
  it('records full when a slim artifact is genuinely missing', async () => {
    const fetch = mockFetch({ missingSlim: true })
    const engine = await downloadEngine(target, '1.4.9-beta5', await directory(), { fetch })
    expect(engine.type).toBe('full')
    expect(fetch.mock.calls[2][0]).toMatch(/yak_linux_amd64.sha256.txt$/)
  })
  it('does not silently fall back on network failure and refuses corrupt bytes', async () => {
    await expect(
      downloadEngine(target, '1.4.9-beta5', await directory(), { fetch: mockFetch({ unavailable: true }) }),
    ).rejects.toThrow('503')
    await expect(
      downloadEngine(target, '1.4.9-beta5', await directory(), { fetch: mockFetch({ corrupt: true }) }),
    ).rejects.toThrow('SHA256 mismatch')
  })
  it('uses Windows legacy upstream names but retains the runtime ZIP entry name', async () => {
    const windows = { ...target, platform: 'win32', legacy: true }
    expect(engineFile(windows, true)).toBe('yak-slim_windows_legacy_amd64.exe')
    const engine = await downloadEngine(windows, '1.4.9-beta5', await directory(), {
      fetch: mockFetch({ missingSlim: true }),
    })
    const app = await directory()
    await injectEngine(engine, app, windows)
    const zip = new (require('adm-zip'))(path.join(app, 'bins/yak.zip'))
    expect(zip.getEntries().map((entry) => entry.entryName)).toEqual(['bins/yak_windows_amd64.exe'])
    expect(zip.readFile('bins/yak_windows_amd64.exe')).toEqual(bytes)
    expect(await readFile(path.join(app, 'bins/engine-version.txt'), 'utf8')).toBe('1.4.9-beta5\n')
    expect(await readFile(path.join(app, 'bins/engine-build-type.txt'), 'utf8')).toBe('full\n')
  })
  it('retains the macOS upstream checksum alongside signed-byte provenance', async () => {
    const mac = { ...target, platform: 'darwin', arch: 'arm64' }
    const engine = await downloadEngine(mac, '1.4.9-beta5', await directory(), { fetch: mockFetch() })
    await writeFile(engine.binary, 'signed engine bytes')
    const app = await directory()
    const receipt = await injectEngine(engine, app, mac)
    expect(receipt.sha256).toBe(sha256('signed engine bytes'))
    expect(await readFile(path.join(app, 'bins/engine-sha256.txt'), 'utf8')).toBe(`${sha256(bytes)}\n`)
  })
})

describe('publish gate', () => {
  it('reserves a release version for one candidate, engine and finalize run before platform uploads', () => {
    const candidate = plan()
    const binding = {
      candidate: candidate.candidate,
      sha: candidate.sha,
      version: candidate.version,
      engineVersion: '1.4.9-beta5',
      finalizeRunId: '456',
    }
    expect(() => assertReleaseBinding(candidate, binding, '1.4.9-beta5', '456')).not.toThrow()
    for (const change of [
      { candidate: 'ci-release-124' },
      { sha: 'b'.repeat(40) },
      { version: '1.4.9-1103' },
      { engineVersion: '1.4.9-beta6' },
      { finalizeRunId: '789' },
      { finalizeRunId: undefined },
    ]) {
      expect(() => assertReleaseBinding(candidate, { ...binding, ...change }, '1.4.9-beta5', '456')).toThrow()
    }
  })
  const environment = { GITHUB_RUN_ID: '456', ENGINE_VERSION: '1.4.9-beta5', RELEASE_PUBLISH: 'true' }
  function receipts(candidate) {
    return candidate.targets.map((target) => ({
      target: target.id,
      sha: candidate.sha,
      version: candidate.version,
      signed: true,
      finalizeRunId: '456',
      engine: { version: environment.ENGINE_VERSION, sha256: 'd'.repeat(64) },
      files: [
        artifactName(candidate, target),
        ...(target.edition === 'yakitEE' && target.platform === 'linux' && target.legacy
          ? [artifactName(candidate, target).replace(/\.AppImage$/, '.run')]
          : []),
      ].map((name) => ({ name, sha256: 'e'.repeat(64) })),
    }))
  }
  it('requires receipts for every signed platform from this finalization and this engine', () => {
    const candidate = plan()
    const valid = receipts(candidate)
    expect(() => assertResults(candidate, valid, environment)).not.toThrow()
    expect(() => assertResults(candidate, valid.slice(1), environment)).toThrow()
    for (const change of [
      { signed: false },
      { finalizeRunId: 'old-run' },
      { engine: { version: '1.4.9-beta4' } },
      { files: [] },
    ]) {
      expect(() => assertResults(candidate, [{ ...valid[0], ...change }, ...valid.slice(1)], environment)).toThrow()
    }
  })
  it('requires matching isolated OSS receipts when exercising real test uploads', () => {
    const candidate = { ...plan(), tag: null }
    const env = { ...environment, RELEASE_PUBLISH: 'false', RELEASE_TEST_OSS: 'true' }
    const valid = receipts(candidate)
    for (const result of valid) for (const file of result.files) file.assetName = `rehearsal-456-${file.name}`
    expect(() => assertResults(candidate, valid, env)).toThrow('OSS verification receipt missing')
    for (const [index, result] of valid.entries()) {
      result.testObjects = result.files.map((file) => ({
        object: testOssObject(candidate, candidate.targets[index], file.name, env),
        etag: 'a'.repeat(32),
      }))
    }
    expect(() => assertResults(candidate, valid, env)).not.toThrow()
    valid[0].testObjects[0].object = 'yak/latest/yakit-version.txt'
    expect(() => assertResults(candidate, valid, env)).toThrow('OSS verification receipt missing')
  })
  it.each([undefined, 'installer.exe', 'rehearsal-789-installer.exe'])(
    'rejects a rehearsal receipt without its own run asset: %s',
    (assetName) => {
      const candidate = { ...plan(), tag: null }
      const env = { ...environment, RELEASE_PUBLISH: 'false' }
      const valid = receipts(candidate)
      for (const result of valid) for (const file of result.files) file.assetName = `rehearsal-456-${file.name}`
      expect(() => assertResults(candidate, valid, env)).not.toThrow()
      valid[0].files[0].assetName = assetName
      expect(() => assertResults(candidate, valid, env)).toThrow('Rehearsal asset does not belong')
    },
  )
  it('constructs OSS authorization with the content checksum and exact versioned object path', () => {
    const value = ossAuthorization({
      keyId: 'test-key',
      keySecret: 'test-secret',
      object: 'yak/1.4.9-1030/Yakit.exe',
      md5: '1B2M2Y8AsgTpgAmY7PhCfg==',
      date: 'Tue, 03 Nov 2026 00:00:00 GMT',
    })
    expect(value).toBe('OSS test-key:nJ1kelCMeB2QwMaFyGRkfSsjgro=')
  })
})

describe('isolated branch upload boundaries', () => {
  it('names rehearsal installers and manifests with the finalize run, preserving the original extension', () => {
    const env = { GITHUB_RUN_ID: '456' }
    expect(rehearsalAssetName('Yakit-1.4.9-windows-amd64.exe', env)).toBe('rehearsal-456-Yakit-1.4.9-windows-amd64.exe')
    expect(rehearsalAssetName('release-manifest.json', env)).toBe('rehearsal-456-release-manifest.json')
  })
  it.each(['', '../456', '456/789', '456x'])('rejects an invalid rehearsal run ID: %s', (id) => {
    expect(() => rehearsalAssetName('release-manifest.json', { GITHUB_RUN_ID: id })).toThrow()
  })
  it.each(['../installer.exe', 'a/b.dmg', 'a\\b.exe', '.hidden'])('rejects an unsafe rehearsal asset: %s', (name) => {
    expect(() => rehearsalAssetName(name, { GITHUB_RUN_ID: '456' })).toThrow()
  })
  it('places CE and EE files under run-specific test directories', () => {
    const candidate = { ...plan(), tag: null }
    const env = { GITHUB_RUN_ID: '456', RELEASE_PUBLISH: 'false' }
    const ce = candidate.targets[0]
    const ee = candidate.targets.find((target) => target.edition === 'yakitEE')
    expect(testOssObject(candidate, ce, artifactName(candidate, ce), env)).toBe(
      'yak/ci-release-tests/456/Yakit-1.4.9-1030-windows-amd64.exe',
    )
    expect(testOssObject(candidate, ee, artifactName(candidate, ee), env)).toBe(
      'vip/ci-release-tests/456/EnpriTrace-1.4.9-1030-windows-amd64.exe',
    )
  })
  it('rejects test writes from production tags or with production publishing enabled', () => {
    const candidate = plan()
    const env = { GITHUB_RUN_ID: '456' }
    expect(() => testOssObject(candidate, candidate.targets[0], 'Yakit.exe', env)).toThrow()
    candidate.tag = null
    expect(() =>
      testOssObject(candidate, candidate.targets[0], 'Yakit.exe', { ...env, RELEASE_PUBLISH: 'true' }),
    ).toThrow()
    expect(() => testOssObject(candidate, candidate.targets[0], 'Yakit.exe', { GITHUB_RUN_ID: '../latest' })).toThrow()
  })
  it.each(['../latest/yakit-version.txt', 'a/b.exe', 'a\\b.exe', '.hidden'])(
    'rejects an unsafe test filename: %s',
    (name) => {
      const candidate = { ...plan(), tag: null }
      expect(() => testOssObject(candidate, candidate.targets[0], name, { GITHUB_RUN_ID: '456' })).toThrow()
    },
  )
})

describe('OSS remote object checksums', () => {
  const md5 = '1B2M2Y8AsgTpgAmY7PhCfg=='
  it('validates a quoted ETag from a CRLF HTTP HEAD response', () => {
    expect(verifyOssEtag('HTTP/1.1 200 OK\r\nETag: "D41D8CD98F00B204E9800998ECF8427E"\r\n\r\n', md5)).toBe(
      'd41d8cd98f00b204e9800998ecf8427e',
    )
  })
  it.each(['', 'ETag: "invalid"', `ETag: "${'0'.repeat(32)}"`])(
    'refuses absent or corrupt remote checksums: %s',
    (headers) => {
      expect(() => verifyOssEtag(headers, md5)).toThrow('checksum differs')
    },
  )
})

describe.skipIf(process.platform === 'win32')('macOS signing setup', () => {
  const script = path.resolve('packageScript/script/signature.sh')
  async function setup() {
    const cwd = await directory()
    await writeFile(
      path.join(cwd, 'security'),
      `#!/bin/bash
echo "$*" >> commands
if [ "$1" = "$FAIL_AT" ]; then exit 1; fi
if [ "$1" = find-identity ]; then echo '1) ABC "Developer ID (TEAM)"'; fi
`,
      { mode: 0o755 },
    )
    const env = {
      PATH: `${cwd}:${process.env.PATH}`,
      CERT_BASE64: Buffer.from('test certificate').toString('base64'),
      CERT_PASSWORD: 'test password',
      APPLE_TEAM_ID: 'TEAM',
    }
    return {
      cwd,
      start: (options = {}) => run('bash', [script, 'build'], { cwd, env: { ...env, ...options }, capture: true }),
      commands: () => readFile(path.join(cwd, 'commands'), 'utf8'),
    }
  }
  it('preserves the default keychain for legacy workflows', async () => {
    const job = await setup()
    await job.start()
    expect(await job.commands()).toContain('default-keychain -s build.keychain')
    expect(await readFile(path.join(job.cwd, 'cert.p12'), 'utf8')).toBe('test certificate')
  })
  it('keeps concurrent jobs off the default keychain and the shared search list', async () => {
    const job = await setup()
    const paths = Array.from({ length: 4 }, (_, id) => path.join(job.cwd, `job ${id}`))
    await Promise.all(
      paths.map((base) => job.start({ MAC_SIGN_KEYCHAIN: `${base}.keychain-db`, MAC_SIGN_CERT_FILE: `${base}.p12` })),
    )
    const commands = await job.commands()
    expect(commands).not.toMatch(/default-keychain|list-keychains|build\.keychain|delete-keychain/)
    for (const base of paths) {
      expect(commands).toContain(`import ${base}.p12 -k ${base}.keychain-db`)
      expect(commands).toContain(`find-identity -v -p codesigning ${base}.keychain-db`)
    }
  })
  it('uses only job paths and cleans up a failed import', async () => {
    const job = await setup()
    const keychain = path.join(job.cwd, 'job 42.keychain-db')
    const cert = path.join(job.cwd, 'job 42.p12')
    await expect(
      job.start({ MAC_SIGN_KEYCHAIN: keychain, MAC_SIGN_CERT_FILE: cert, FAIL_AT: 'import' }),
    ).rejects.toThrow('bash failed')
    const commands = await job.commands()
    expect(commands).not.toContain('default-keychain')
    expect(commands).toContain(`import ${cert} -k ${keychain}`)
    expect(commands).toContain(`delete-keychain ${keychain}`)
    await expect(stat(cert)).rejects.toMatchObject({ code: 'ENOENT' })
  })
  it('does not delete a keychain it failed to create', async () => {
    const job = await setup()
    await expect(job.start({ MAC_SIGN_KEYCHAIN: 'taken.keychain-db', FAIL_AT: 'create-keychain' })).rejects.toThrow()
    expect(await job.commands()).not.toContain('delete-keychain')
  })
  it('preserves an existing certificate file on a path collision', async () => {
    const job = await setup()
    const cert = path.join(job.cwd, 'taken.p12')
    await writeFile(cert, 'another job')
    await expect(job.start({ MAC_SIGN_KEYCHAIN: 'new.keychain-db', MAC_SIGN_CERT_FILE: cert })).rejects.toThrow()
    expect(await readFile(cert, 'utf8')).toBe('another job')
    expect(await job.commands()).toContain('delete-keychain new.keychain-db')
  })
})

describe('macOS signing cleanup', () => {
  const cwd = process.cwd()
  const cleanupError = new Error('delete-keychain failed')

  afterEach(() => {
    process.chdir(cwd)
    vi.restoreAllMocks()
  })

  async function setup() {
    const candidate = plan()
    const target = candidate.targets.find((item) => item.platform === 'darwin')
    process.chdir(await directory())
    await writeFile('package.json', JSON.stringify({ version: candidate.version }))
    const resources = '.release/app/Yakit.app/Contents/Resources'
    await mkdir(resources, { recursive: true })
    await writeFile(`${resources}/app.asar`, 'app')
    await writeFile('.release/app/prepared.json', JSON.stringify({ ...descriptor(target), asarSha256: sha256('app') }))
    for (const name of ['APPLE_ID', 'APPLE_TEAM_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'CERT_BASE64', 'CERT_PASSWORD']) {
      vi.stubEnv(name, 'TEST')
    }
    vi.stubEnv('MAC_SIGN_KEYCHAIN', path.resolve('job.keychain-db'))
    vi.stubEnv('MAC_SIGN_CERT_FILE', path.resolve('job.p12'))
    await writeFile('job.p12', 'test')
    const engine = await import('../../../scripts/release/engine.mjs')
    vi.spyOn(engine, 'downloadEngine').mockResolvedValue({ binary: 'yak' })
    vi.spyOn(engine, 'signMacEngine').mockResolvedValue()
    vi.spyOn(engine, 'verifyEngineVersion').mockResolvedValue()
    vi.spyOn(engine, 'injectEngine').mockResolvedValue({})
    vi.spyOn(engine, 'notarizeApp').mockRejectedValue(new Error('Unexpected notarization'))
    vi.spyOn(await import('../../../scripts/release/io.mjs'), 'run').mockImplementation(async (command, args) => {
      if (command !== 'security') return
      if (args[0] === 'find-identity') return '1) ABC "Developer ID (TEST)"'
      if (args[0] === 'delete-keychain') throw cleanupError
    })
    const sign = vi.spyOn(require('@electron/osx-sign'), 'signAsync').mockResolvedValue()
    return { sign, finalize: () => finalizePackage(candidate, target) }
  }

  it('preserves the signing error and reports the cleanup failure', async () => {
    const { sign, finalize } = await setup()
    const signingError = new Error('codesign failed')
    sign.mockRejectedValueOnce(signingError)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(finalize()).rejects.toBe(signingError)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('cleanup'), cleanupError)
    await expect(stat('job.p12')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('fails on cleanup errors after successful signing', async () => {
    const { sign, finalize } = await setup()
    await expect(finalize()).rejects.toBe(cleanupError)
    expect(sign).toHaveBeenCalledOnce()
    await expect(stat('job.p12')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('reports both cleanup errors when the certificate cannot be removed either', async () => {
    const { finalize } = await setup()
    await rm('job.p12')
    await mkdir('job.p12')
    await expect(finalize()).rejects.toMatchObject({
      name: 'AggregateError',
      errors: [cleanupError, expect.objectContaining({ path: path.resolve('job.p12') })],
    })
  })
})

describe.skipIf(process.platform === 'win32')('per-file macOS signing retries', () => {
  async function setup(message, failures) {
    const cwd = await directory()
    const app = path.join(cwd, 'Test App.app')
    const contents = path.join(app, 'Contents')
    await mkdir(path.join(contents, 'Resources'), { recursive: true })
    // osx-sign signs the deepest files first.
    await writeFile(path.join(contents, 'Resources', 'first.pak'), Buffer.alloc(32))
    await writeFile(path.join(contents, 'second.zip'), Buffer.alloc(32))
    await writeFile(
      path.join(cwd, 'codesign'),
      `#!/bin/bash
file="\${!#}"
echo "$1 \${file##*/}" >> "$LOG"
if [[ "$file" == */second.zip && $(grep -c second.zip "$LOG") -le ${failures} ]]; then
  echo "$file: ${message}" >&2
  exit 1
fi
exit 0
`,
      { mode: 0o755 },
    )
    await writeFile(path.join(cwd, 'sleep'), '#!/bin/bash\necho "sleep $1" >> "$LOG"\n', { mode: 0o755 })
    const log = path.join(cwd, 'commands')
    const originalPath = `${cwd}:${process.env.PATH}`
    vi.stubEnv('LOG', log)
    vi.stubEnv('PATH', originalPath)
    return {
      sign: () =>
        signMacApp({
          app,
          platform: 'darwin',
          identity: 'Test Identity',
          identityValidation: false,
          preEmbedProvisioningProfile: false,
          preAutoEntitlements: false,
          gatekeeperAssess: false,
        }),
      commands: async () => {
        expect(process.env.PATH).toBe(originalPath)
        return (await readFile(log, 'utf8')).trim().split('\n')
      },
    }
  }

  it('resumes at the failed file and verifies the signed app', async () => {
    const job = await setup('The timestamp service is not available.', 1)
    await job.sign()
    expect(await job.commands()).toEqual([
      '--sign first.pak',
      '--sign second.zip',
      'sleep 2',
      '--sign second.zip',
      '--sign Test App.app',
      '--verify Test App.app',
      '--display Test App.app',
    ])
  })

  it('stops after four attempts without restarting the app', async () => {
    const job = await setup('A timestamp was expected but was not found.', 4)
    await expect(job.sign()).rejects.toThrow('A timestamp was expected')
    expect(await job.commands()).toEqual([
      '--sign first.pak',
      '--sign second.zip',
      'sleep 2',
      '--sign second.zip',
      'sleep 4',
      '--sign second.zip',
      'sleep 6',
      '--sign second.zip',
    ])
  })

  it('propagates certificate errors immediately', async () => {
    const job = await setup('No keychain item found.', 1)
    await expect(job.sign()).rejects.toThrow('No keychain item found')
    expect(await job.commands()).toEqual(['--sign first.pak', '--sign second.zip'])
  })
})

describe('Apple signing timestamps', () => {
  const unavailable = Object.assign(new Error('codesign: The timestamp service is not available.'), { code: 1 })
  it('retries temporary timestamp failures while preserving the signing result', async () => {
    const sign = vi
      .fn()
      .mockRejectedValueOnce(unavailable)
      .mockRejectedValueOnce(unavailable)
      .mockResolvedValue('signed')
    const wait = vi.fn().mockResolvedValue()
    expect(await signWithTimestampRetry(sign, { wait })).toBe('signed')
    expect(sign).toHaveBeenCalledTimes(3)
    expect(wait.mock.calls).toEqual([[2000], [4000]])
  })
  it('retries missing timestamps and network errors up to the fourth attempt', async () => {
    const sign = vi.fn()
    for (const message of ['A timestamp was expected but was not found', 'Operation timed out', 'Connection reset']) {
      sign.mockRejectedValueOnce(Object.assign(new Error(message), { code: 1 }))
    }
    sign.mockResolvedValue('signed')
    const wait = vi.fn()
    expect(await signWithTimestampRetry(sign, { wait })).toBe('signed')
    expect(wait.mock.calls).toEqual([[2000], [4000], [6000]])
  })
  it('fails certificate or signature errors immediately', async () => {
    const invalid = Object.assign(new Error('Command failed: codesign --timestamp app\nNo keychain item found.'), {
      code: 1,
    })
    const sign = vi.fn().mockRejectedValue(invalid)
    const wait = vi.fn()
    await expect(signWithTimestampRetry(sign, { wait })).rejects.toBe(invalid)
    expect(sign).toHaveBeenCalledOnce()
    expect(wait).not.toHaveBeenCalled()
  })
  it('fails closed when the timestamp service stays unavailable', async () => {
    const sign = vi.fn().mockRejectedValue(unavailable)
    await expect(signWithTimestampRetry(sign, { wait: vi.fn().mockResolvedValue() })).rejects.toBe(unavailable)
    expect(sign).toHaveBeenCalledTimes(4)
  })
})

describe('Apple ticket validation', () => {
  it('retries a transient network disconnect without resubmitting notarization', async () => {
    const network = Object.assign(new Error('NSURLErrorDomain: network connection was lost'), { code: 68 })
    const execute = vi.fn().mockRejectedValueOnce(network).mockRejectedValueOnce(network).mockResolvedValue('valid')
    const wait = vi.fn().mockResolvedValue()
    await validateStapledTicket('/Yakit.app', { execute, wait })
    expect(execute).toHaveBeenCalledTimes(3)
    expect(execute).toHaveBeenLastCalledWith('xcrun', ['stapler', 'validate', '/Yakit.app'], { capture: true })
    expect(wait.mock.calls).toEqual([[2000], [4000]])
  })
  it('does not retry or ignore an invalid ticket', async () => {
    const invalid = Object.assign(new Error('Invalid ticket'), { code: 65 })
    const execute = vi.fn().mockRejectedValue(invalid)
    const wait = vi.fn()
    await expect(validateStapledTicket('/Yakit.app', { execute, wait })).rejects.toBe(invalid)
    expect(execute).toHaveBeenCalledTimes(1)
    expect(wait).not.toHaveBeenCalled()
  })
  it('fails closed after three failed Apple network lookups', async () => {
    const network = Object.assign(new Error('NSURLErrorDomain: network connection was lost'), { code: 68 })
    const execute = vi.fn().mockRejectedValue(network)
    await expect(validateStapledTicket('/Yakit.app', { execute, wait: vi.fn().mockResolvedValue() })).rejects.toBe(
      network,
    )
    expect(execute).toHaveBeenCalledTimes(3)
  })
})

it('recovers a staple disconnect after acceptance without resubmitting to Apple', async () => {
  const submit = vi
    .fn()
    .mockRejectedValue(
      new Error('Failed to staple your application with code: 68\nNSURLErrorDomain: network connection lost'),
    )
  const execute = vi.fn().mockResolvedValue('success')
  await notarizeApp('/Yakit.app', { appleId: 'example' }, { submit, execute, wait: vi.fn() })
  expect(submit).toHaveBeenCalledOnce()
  expect(execute.mock.calls.map((call) => call[1])).toEqual([
    ['stapler', 'staple', '/Yakit.app'],
    ['stapler', 'validate', '/Yakit.app'],
  ])
})

it('fails a rejected notarization without attempting to staple an unaccepted app', async () => {
  const rejected = new Error('Notarization status Invalid')
  const submit = vi.fn().mockRejectedValue(rejected)
  const execute = vi.fn()
  await expect(notarizeApp('/Yakit.app', {}, { submit, execute })).rejects.toBe(rejected)
  expect(execute).not.toHaveBeenCalled()
})

describe('platform-specific installer compression', () => {
  it('uses maximum for macOS DMG, normal for Windows, and gzip for Linux static AppImage', () => {
    const candidate = plan('yakit')
    const mac = candidate.targets.find((t) => t.platform === 'darwin' && !t.legacy)
    const win = candidate.targets.find((t) => t.platform === 'win32' && !t.legacy)
    const linux = candidate.targets.find((t) => t.platform === 'linux' && !t.legacy)

    expect(makeConfig(candidate, mac).mac.compression).toBe('maximum')
    const winConfig = makeConfig(candidate, win)
    expect(winConfig.compression).toBe('normal')
    expect(winConfig.win.compression).toBe('normal')
    expect(winConfig.win.signExecutable).toBe(false)
    expect(winConfig.win.signAndEditExecutable).not.toBe(false)
    const linuxConfig = makeConfig(candidate, linux)
    expect(linuxConfig.linux.compression).toBe('normal')
    expect(linuxConfig.appImage.compression).toBe('gzip')
  })

  it('scopes ELECTRON_BUILDER_COMPRESSION_LEVEL=5 strictly to win32 builds and cleans up afterwards', async () => {
    vi.stubEnv('GITLAB_CI', '')
    const previousCwd = process.cwd()
    const root = await directory()
    process.chdir(root)
    try {
      const candidate = plan('yakit')
      const win = candidate.targets.find((t) => t.platform === 'win32' && !t.legacy)
      const mac = candidate.targets.find((t) => t.platform === 'darwin' && !t.legacy)
      const observedLevels = {}

      const buildSpy = vi.spyOn(require('electron-builder'), 'build').mockImplementation(async ({ config }) => {
        const key = config.win?.artifactName ? 'win32' : 'darwin'
        observedLevels[key] = process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL
        await mkdir('.release/output', { recursive: true })
        const name = config.win?.artifactName || config.mac?.artifactName
        await writeFile(path.join('.release/output', name), 'bytes')
      })

      const setupTarget = async (target, bundleDir) => {
        const appDir = `.release/app-${target.id}`
        const resources = path.join(appDir, bundleDir)
        await mkdir(resources, { recursive: true })
        await writeFile(path.join(resources, 'app.asar'), 'asar-content')
        return {
          plan: candidate,
          target,
          config: makeConfig(candidate, target),
          paths: { app: appDir, resources },
          prepared: { asarSha256: sha256('asar-content') },
          receipt: { version: '1.4.9-beta13', sha256: 'd'.repeat(64) },
          appDir,
          engineDir: `.release/engine-${target.id}`,
          label: target.id,
          totalSteps: 3,
          timings: [],
          overallStartedAt: Date.now(),
          signed: false,
        }
      }

      delete process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL
      const winCtx = await setupTarget(win, 'resources')
      await finishFinalizedApp(winCtx)
      expect(observedLevels.win32).toBe('5')
      expect(process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL).toBeUndefined()

      const macCtx = await setupTarget(mac, 'Yakit.app/Contents/Resources')
      await finishFinalizedApp(macCtx)
      expect(observedLevels.darwin).toBeUndefined()
      expect(process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL).toBeUndefined()

      buildSpy.mockRestore()
    } finally {
      process.chdir(previousCwd)
    }
  })
})
