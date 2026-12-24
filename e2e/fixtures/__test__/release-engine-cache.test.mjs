import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  downloadEngine,
  ensureEngineCached,
  parseCodesigningIdentity,
  pruneEngineCache,
  verifyPresignedMacEngine,
} from '../../../scripts/release/engine.mjs'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const dirs = []

async function tempDir(prefix = 'yak-engine-cache-test-') {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  while (dirs.length) {
    await rm(dirs.pop(), { recursive: true, force: true })
  }
})

describe('engine cache', () => {
  it('isolates yakit slim and yakitEE full cache entries by real upstream filename', async () => {
    const cacheDir = await tempDir()
    const slimBytes = Buffer.from('slim-engine-bytes')
    const fullBytes = Buffer.from('full-engine-bytes')
    const fetch = vi.fn(async (url, file) => {
      const payload = url.includes('yak-slim_') ? slimBytes : fullBytes
      await writeFile(file, url.endsWith('.sha256.txt') ? sha256(payload) : payload)
      return true
    })

    const ceTarget = { edition: 'yakit', platform: 'linux', arch: 'x64', legacy: false }
    const eeTarget = { edition: 'yakitEE', platform: 'linux', arch: 'x64', legacy: false }

    const firstCe = await downloadEngine(ceTarget, '1.4.9-beta20', await tempDir(), { cacheDir, fetch, log: () => {} })
    const secondCe = await downloadEngine(ceTarget, '1.4.9-beta20', await tempDir(), { cacheDir, fetch, log: () => {} })
    const firstEe = await downloadEngine(eeTarget, '1.4.9-beta20', await tempDir(), { cacheDir, fetch, log: () => {} })

    expect(firstCe.type).toBe('slim')
    expect(firstCe.cacheHit).toBe(false)
    expect(secondCe.type).toBe('slim')
    expect(secondCe.cacheHit).toBe(true)
    expect(firstEe.type).toBe('full')
    expect(firstEe.cacheHit).toBe(false)
    expect(await readFile(secondCe.binary)).toEqual(slimBytes)
    expect(await readFile(firstEe.binary)).toEqual(fullBytes)
    // Only 2 fetches for slim + 2 fetches for full; second CE run hits cache with 0 fetches.
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it('records negative .absent marker when slim artifact returns 404 and reuses full on next run', async () => {
    const cacheDir = await tempDir()
    const fullBytes = Buffer.from('win-full-bytes')
    const fetch = vi.fn(async (url, file, options) => {
      if (url.includes('yak-slim_') && options?.optional) return false
      await writeFile(file, url.endsWith('.sha256.txt') ? sha256(fullBytes) : fullBytes)
      return true
    })
    const target = { edition: 'yakit', platform: 'linux', arch: 'arm64', legacy: false }

    const first = await downloadEngine(target, '1.4.9-beta21', await tempDir(), { cacheDir, fetch, log: () => {} })
    const second = await downloadEngine(target, '1.4.9-beta21', await tempDir(), { cacheDir, fetch, log: () => {} })

    expect(first.type).toBe('full')
    expect(first.cacheHit).toBe(false)
    expect(second.type).toBe('full')
    expect(second.cacheHit).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(3)
    const absentStat = await stat(path.join(cacheDir, '1.4.9-beta21', 'yak-slim_linux_arm64.absent'))
    expect(absentStat.isFile()).toBe(true)
  })

  it('caches Windows normal and legacy separately by upstream name and copies both as yak_windows_amd64.exe', async () => {
    const cacheDir = await tempDir()
    const normalBytes = Buffer.from('win-slim-normal')
    const legacyBytes = Buffer.from('win-full-legacy')
    const fetch = vi.fn(async (url, file, options) => {
      if (url.includes('yak-slim_windows_legacy_') && options?.optional) return false
      const payload = url.includes('legacy_') ? legacyBytes : normalBytes
      await writeFile(file, url.endsWith('.sha256.txt') ? sha256(payload) : payload)
      return true
    })

    const normalTarget = { edition: 'yakit', platform: 'win32', arch: 'x64', legacy: false }
    const legacyTarget = { edition: 'yakit', platform: 'win32', arch: 'x64', legacy: true }

    const [normal, legacy] = await Promise.all([
      downloadEngine(normalTarget, '1.4.9-beta22', await tempDir(), { cacheDir, fetch, log: () => {} }),
      downloadEngine(legacyTarget, '1.4.9-beta22', await tempDir(), { cacheDir, fetch, log: () => {} }),
    ])

    expect(path.basename(normal.binary)).toBe('yak_windows_amd64.exe')
    expect(path.basename(legacy.binary)).toBe('yak_windows_amd64.exe')
    expect(normal.source).toBe('yak-slim_windows_amd64.exe')
    expect(legacy.source).toBe('yak_windows_legacy_amd64.exe')
    expect(await readFile(normal.binary)).toEqual(normalBytes)
    expect(await readFile(legacy.binary)).toEqual(legacyBytes)
  })

  it('serializes concurrent downloads of the same engine file with a single-file lock', async () => {
    const cacheDir = await tempDir()
    const bytes = Buffer.from('shared-engine')
    let downloadCount = 0
    const fetch = vi.fn(async (url, file) => {
      if (!url.endsWith('.sha256.txt')) {
        downloadCount++
        await delay(120)
      }
      await writeFile(file, url.endsWith('.sha256.txt') ? sha256(bytes) : bytes)
      return true
    })
    const target = { edition: 'yakitEE', platform: 'linux', arch: 'x64', legacy: false }

    const [a, b] = await Promise.all([
      downloadEngine(target, '1.4.9-beta23', await tempDir(), {
        cacheDir,
        fetch,
        log: () => {},
        lockOptions: { pollMs: 20 },
      }),
      downloadEngine(target, '1.4.9-beta23', await tempDir(), {
        cacheDir,
        fetch,
        log: () => {},
        lockOptions: { pollMs: 20 },
      }),
    ])

    expect(downloadCount).toBe(1)
    expect([a.cacheHit, b.cacheHit].sort()).toEqual([false, true])
    expect(await readFile(a.binary)).toEqual(bytes)
    expect(await readFile(b.binary)).toEqual(bytes)
  })

  it('does not block different engine files under concurrent downloads', async () => {
    const cacheDir = await tempDir()
    const bytesA = Buffer.from('engine-arm64')
    const bytesB = Buffer.from('engine-amd64')
    let active = 0
    let maxActive = 0
    const fetch = vi.fn(async (url, file) => {
      if (!url.endsWith('.sha256.txt')) {
        active++
        maxActive = Math.max(maxActive, active)
        await delay(120)
        active--
      }
      const payload = url.includes('arm64') ? bytesA : bytesB
      await writeFile(file, url.endsWith('.sha256.txt') ? sha256(payload) : payload)
      return true
    })

    await Promise.all([
      ensureEngineCached(
        { edition: 'yakitEE', platform: 'linux', arch: 'arm64', legacy: false },
        '1.4.9-beta24',
        cacheDir,
        {
          fetch,
          log: () => {},
          lockOptions: { pollMs: 20 },
        },
      ),
      ensureEngineCached(
        { edition: 'yakitEE', platform: 'linux', arch: 'x64', legacy: false },
        '1.4.9-beta24',
        cacheDir,
        {
          fetch,
          log: () => {},
          lockOptions: { pollMs: 20 },
        },
      ),
    ])

    expect(maxActive).toBe(2)
  })

  it('isolates copied workspace binaries from the shared cache (no hardlink mutation)', async () => {
    const cacheDir = await tempDir()
    const bytes = Buffer.from('immutable-cache-bytes')
    const fetch = vi.fn(async (url, file) => {
      await writeFile(file, url.endsWith('.sha256.txt') ? sha256(bytes) : bytes)
      return true
    })
    const target = { edition: 'yakitEE', platform: 'linux', arch: 'x64', legacy: false }
    const engine = await downloadEngine(target, '1.4.9-beta25', await tempDir(), { cacheDir, fetch, log: () => {} })

    await writeFile(engine.binary, Buffer.from('mutated-workspace-bytes'))
    const cachedBytes = await readFile(path.join(cacheDir, '1.4.9-beta25', 'yak_linux_amd64'))
    expect(cachedBytes).toEqual(bytes)
  })

  it('returns presigned Mac engine while keeping upstream sourceSha256 intact', async () => {
    if (process.platform !== 'darwin') return
    const cacheDir = await tempDir()
    const rawBytes = Buffer.from('raw-darwin-bytes')
    const signedBytes = Buffer.from('signed-darwin-bytes')
    const versionDir = path.join(cacheDir, '1.4.9-beta26')
    await mkdir(versionDir, { recursive: true })
    await writeFile(path.join(versionDir, 'yak-slim_darwin_arm64'), rawBytes)
    await writeFile(path.join(versionDir, 'yak-slim_darwin_arm64.sha256.txt'), `${sha256(rawBytes)}\n`)
    await writeFile(path.join(versionDir, 'yak-slim_darwin_arm64.signed'), signedBytes)
    await writeFile(path.join(versionDir, 'yak-slim_darwin_arm64.signed.sha256'), `${sha256(signedBytes)}\n`)
    await writeFile(
      path.join(versionDir, 'yak-slim_darwin_arm64.signed.meta.json'),
      JSON.stringify({ certFingerprint: 'AABBCCDD' }),
    )

    const fetch = vi.fn()
    const target = { edition: 'yakit', platform: 'darwin', arch: 'arm64', legacy: false }
    const engine = await downloadEngine(target, '1.4.9-beta26', await tempDir(), { cacheDir, fetch, log: () => {} })

    expect(fetch).not.toHaveBeenCalled()
    expect(engine.presigned).toBe(true)
    expect(engine.sourceSha256).toBe(sha256(rawBytes))
    expect(engine.signedMeta?.certFingerprint).toBe('AABBCCDD')
    expect(await readFile(engine.binary)).toEqual(signedBytes)
  })

  it('verifies codesigning identity parsing and offline 4-point presigned Mac checks', async () => {
    const sampleList = [
      '  1) 0123456789ABCDEF0123456789ABCDEF01234567 "Developer ID Application: Example Corp (TEAM12345)"',
      '     1 valid identities found',
    ].join('\n')
    expect(parseCodesigningIdentity(sampleList, 'TEAM12345')).toEqual({
      certFingerprint: '0123456789ABCDEF0123456789ABCDEF01234567',
      identity: 'Developer ID Application: Example Corp (TEAM12345)',
    })
    expect(parseCodesigningIdentity(sampleList, 'OTHER')).toBeNull()

    const validDetails = [
      'Identifier=yak_darwin_arm64',
      'CodeDirectory v=20500 size=100 flags=0x10000(runtime) hashes=1+2 location=embedded',
      'Authority=Developer ID Application: Example Corp (TEAM12345)',
      'Timestamp=Dec 22, 2026 at 12:00:00',
      'TeamIdentifier=TEAM12345',
    ].join('\n')
    const mockExec =
      (details, verifyCode = 0) =>
      async (_cmd, args) =>
        args.includes('--verify')
          ? { code: verifyCode, stdout: '', stderr: '', output: '' }
          : { code: 0, stdout: '', stderr: details, output: details }

    expect(
      await verifyPresignedMacEngine('yak', {
        teamId: 'TEAM12345',
        certFingerprint: '0123456789ABCDEF0123456789ABCDEF01234567',
        expectedIdentifier: 'yak_darwin_arm64',
        signedMeta: { certFingerprint: '0123456789abcdef0123456789abcdef01234567' },
        execute: mockExec(validDetails),
      }),
    ).toEqual({ ok: true, reason: 'ok' })

    expect(
      (
        await verifyPresignedMacEngine('yak', {
          teamId: 'TEAM12345',
          certFingerprint: 'NEWFP',
          signedMeta: { certFingerprint: 'OLDFP' },
          execute: mockExec(validDetails),
        })
      ).ok,
    ).toBe(false)

    expect(
      (
        await verifyPresignedMacEngine('yak', {
          teamId: 'TEAM12345',
          execute: mockExec(validDetails.replace('runtime', 'adhoc')),
        })
      ).ok,
    ).toBe(false)
    expect(
      (
        await verifyPresignedMacEngine('yak', {
          teamId: 'TEAM12345',
          execute: mockExec(validDetails.replace(/^Timestamp=.*\n/m, '')),
        })
      ).ok,
    ).toBe(false)
    expect((await verifyPresignedMacEngine('yak', { teamId: 'WRONGTM', execute: mockExec(validDetails) })).ok).toBe(
      false,
    )
  })

  it('prunes only stale versions outside keepVersions and protectMinutes window', async () => {
    const cacheDir = await tempDir()
    const now = Date.now()
    const makeVer = async (name, ageMinutes) => {
      const dir = path.join(cacheDir, name)
      await mkdir(dir, { recursive: true })
      const marker = path.join(dir, '.last_used')
      const ts = new Date(now - ageMinutes * 60 * 1000)
      await writeFile(marker, `${ts.toISOString()}\n`)
      await utimes(marker, ts, ts)
    }
    await makeVer('1.4.9-v4', 5)
    await makeVer('1.4.9-v3', 15)
    await makeVer('1.4.9-v2-recent', 30)
    await makeVer('1.4.9-v1-stale', 120)

    const removed = await pruneEngineCache(cacheDir, {
      keepVersions: 2,
      protectMinutes: 60,
      activeVersion: '1.4.9-v4',
      now,
      log: () => {},
    })
    expect(removed).toEqual(['1.4.9-v1-stale'])
    await expect(stat(path.join(cacheDir, '1.4.9-v4'))).resolves.toBeTruthy()
    await expect(stat(path.join(cacheDir, '1.4.9-v3'))).resolves.toBeTruthy()
    await expect(stat(path.join(cacheDir, '1.4.9-v2-recent'))).resolves.toBeTruthy()
    await expect(stat(path.join(cacheDir, '1.4.9-v1-stale'))).rejects.toThrow()
  })

  it('falls back to direct workspace download when cacheDir is unwritable', async () => {
    const blockerFile = path.join(await tempDir(), 'not-a-dir')
    await writeFile(blockerFile, 'blocker')
    const bytes = Buffer.from('direct-fallback-bytes')
    const fetch = vi.fn(async (url, file) => {
      await writeFile(file, url.endsWith('.sha256.txt') ? sha256(bytes) : bytes)
      return true
    })
    const logs = []
    const target = { edition: 'yakitEE', platform: 'linux', arch: 'x64', legacy: false }
    const engine = await downloadEngine(target, '1.4.9-beta27', await tempDir(), {
      cacheDir: path.join(blockerFile, 'engines'),
      fetch,
      log: (line) => logs.push(line),
    })

    expect(await readFile(engine.binary)).toEqual(bytes)
    expect(logs.some((l) => l.includes('ENGINE CACHE WARN'))).toBe(true)
  })

  it('reads OSS_ENGINE_BASE from environment and strips trailing slashes', async () => {
    const prevBase = process.env.OSS_ENGINE_BASE
    process.env.OSS_ENGINE_BASE = 'https://yaklang.oss-cn-beijing.aliyuncs.com/yak/'
    try {
      const cacheDir = await tempDir()
      const bytes = Buffer.from('beijing-engine-bytes')
      const fetch = vi.fn(async (url, file) => {
        await writeFile(file, url.endsWith('.sha256.txt') ? sha256(bytes) : bytes)
        return true
      })
      const target = { edition: 'yakitEE', platform: 'win32', arch: 'x64', legacy: false }
      const engine = await downloadEngine(target, '1.4.9-beta28', await tempDir(), { cacheDir, fetch, log: () => {} })

      expect(await readFile(engine.binary)).toEqual(bytes)
      expect(fetch.mock.calls.map(([url]) => url)).toEqual([
        'https://yaklang.oss-cn-beijing.aliyuncs.com/yak/1.4.9-beta28/yak_windows_amd64.exe',
        'https://yaklang.oss-cn-beijing.aliyuncs.com/yak/1.4.9-beta28/yak_windows_amd64.exe.sha256.txt',
      ])
    } finally {
      if (prevBase === undefined) delete process.env.OSS_ENGINE_BASE
      else process.env.OSS_ENGINE_BASE = prevBase
    }
  })
})
