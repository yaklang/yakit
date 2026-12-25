import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  access,
  chmod,
  constants,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { assertVersion } from './model.mjs'
import { download, hashFile, run } from './io.mjs'

const require = createRequire(import.meta.url)

const elapsedSec = (startedAt) => Math.max(0, Math.round((Date.now() - startedAt) / 1000))
const formatMB = (bytes) => (bytes > 0 ? (bytes / 1048576).toFixed(1) : '0.0')
const formatTag = (label) => (label ? ` [${label}]` : '')

function redactSecrets(text, secrets = []) {
  let result = String(text ?? '')
  for (const secret of secrets) {
    if (secret) result = result.split(secret).join('***REDACTED***')
  }
  return result.replace(/(--password\s+)\S+/gi, '$1***REDACTED***')
}

function redactError(error, secrets = []) {
  if (!error) return error
  error.message = redactSecrets(error.message, secrets)
  if (typeof error.stdout === 'string') error.stdout = redactSecrets(error.stdout, secrets)
  return error
}

function parseTrailingJson(output) {
  const text = String(output ?? '').trim()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {}
  const match = text.match(/\{[\s\S]*\}$/)
  if (!match) return null
  try {
    return JSON.parse(match[0])
  } catch {
    return null
  }
}

async function safeFileSize(filePath) {
  try {
    return (await stat(filePath)).size
  } catch {
    return 0
  }
}

export function engineFile(target, slim = false) {
  const cpu = target.arch === 'arm64' ? 'arm64' : 'amd64'
  const platform = target.platform === 'win32' ? 'windows' : target.platform
  const legacy = target.platform === 'win32' && target.legacy ? 'legacy_' : ''
  return `${slim ? 'yak-slim_' : 'yak_'}${platform}_${legacy}${cpu}${target.platform === 'win32' ? '.exe' : ''}`
}

function parsePositiveInt(value, fallback) {
  const num = Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(num) && num > 0 ? num : fallback
}

function makeTempSuffix() {
  const job = String(process.env.CI_JOB_ID || 'local').replace(/[^0-9A-Za-z_-]/g, '_')
  return `${job}.${process.pid}.${randomBytes(4).toString('hex')}`
}

function runCombinedOutput(command, args, { timeout = 30000 } = {}) {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (code) => {
      if (settled) return
      settled = true
      resolve({ code, stdout, stderr, output: `${stdout}\n${stderr}`.trim() })
    }
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const timer =
      timeout > 0
        ? setTimeout(() => {
            child.kill()
            finish(-1)
          }, timeout)
        : null
    child.stdout?.on('data', (chunk) => (stdout += chunk))
    child.stderr?.on('data', (chunk) => (stderr += chunk))
    child.once('error', (error) => {
      if (timer) clearTimeout(timer)
      stderr += String(error?.message || error)
      finish(-1)
    })
    child.once('close', (code) => {
      if (timer) clearTimeout(timer)
      finish(code ?? -1)
    })
  })
}

export function parseCodesigningIdentity(findIdentityOutput, teamId) {
  if (!teamId) return null
  const lines = String(findIdentityOutput ?? '').split(/\r?\n/)
  const line = lines.find((entry) => entry.includes(teamId))
  if (!line) return null
  const fullMatch = line.match(/^\s*\d+\)\s+([0-9A-Fa-f]{40})\s+"([^"]+)"/)
  if (fullMatch) {
    return { certFingerprint: fullMatch[1].toUpperCase(), identity: fullMatch[2] }
  }
  const quoted = line.match(/"([^"]+)"/)?.[1]
  if (!quoted) return null
  return { certFingerprint: '', identity: quoted }
}

// Copy-only isolation: never hardlink mutable/signed engine binaries from the shared cache.
export async function copyFileReadOnly(src, dst, { platform = process.platform, execute = run } = {}) {
  await mkdir(path.dirname(dst), { recursive: true })
  await rm(dst, { force: true })
  if (platform === 'darwin') {
    try {
      await execute('cp', ['-c', src, dst], { capture: true })
      return 'clone'
    } catch {}
  }
  await copyFile(src, dst)
  return 'copy'
}

export async function withEngineFileLock(
  cacheDir,
  lockKey,
  fn,
  {
    pollMs = 200,
    heartbeatMs = 15000,
    staleMs = 120000,
    waitLogMs = 30000,
    timeoutMs = 15 * 60 * 1000,
    log = console.log,
  } = {},
) {
  const safeKey = String(lockKey || 'engine').replace(/[^0-9A-Za-z._-]/g, '_')
  const locksRoot = path.join(cacheDir, '.locks')
  const lockDir = path.join(locksRoot, `${safeKey}.lock`)
  const ownerFile = path.join(lockDir, 'owner.json')
  await mkdir(locksRoot, { recursive: true })

  const startedAt = Date.now()
  let lastWaitLogAt = 0
  const ownerPayload = () =>
    JSON.stringify({
      jobId: process.env.CI_JOB_ID || '',
      pid: process.pid,
      host: os.hostname(),
      lockKey: safeKey,
      acquiredAt: new Date(startedAt).toISOString(),
      updatedAt: new Date().toISOString(),
    })

  while (true) {
    try {
      await mkdir(lockDir)
      await writeFile(ownerFile, ownerPayload(), 'utf8')
      break
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      let ownerInfo = null
      let lastUpdateMs = 0
      try {
        ownerInfo = JSON.parse(await readFile(ownerFile, 'utf8'))
        lastUpdateMs = Date.parse(ownerInfo.updatedAt || ownerInfo.acquiredAt || '') || 0
      } catch {}
      if (!lastUpdateMs) {
        try {
          lastUpdateMs = (await stat(lockDir)).mtimeMs
        } catch {
          continue
        }
      }
      if (Date.now() - lastUpdateMs > staleMs) {
        log(`[ENGINE LOCK] Reclaiming stale lock ${safeKey} (age=${Math.round((Date.now() - lastUpdateMs) / 1000)}s)`)
        await rm(lockDir, { recursive: true, force: true }).catch(() => {})
        continue
      }
      const waitedMs = Date.now() - startedAt
      if (waitedMs > timeoutMs) {
        throw new Error(`Timed out waiting for engine cache lock ${safeKey} after ${Math.round(waitedMs / 1000)}s`)
      }
      if (lastWaitLogAt === 0 || Date.now() - lastWaitLogAt >= waitLogMs) {
        const holder = ownerInfo?.jobId ? `job=#${ownerInfo.jobId}` : `pid=${ownerInfo?.pid || '?'}`
        log(`[ENGINE LOCK] Waiting for ${safeKey} (waited=${Math.round(waitedMs / 1000)}s, held by ${holder})`)
        lastWaitLogAt = Date.now()
      }
      await delay(pollMs)
    }
  }

  let heartbeat = null
  if (heartbeatMs > 0) {
    heartbeat = setInterval(() => {
      writeFile(ownerFile, ownerPayload(), 'utf8').catch(() => {})
    }, heartbeatMs)
    heartbeat.unref?.()
  }

  try {
    return await fn()
  } finally {
    if (heartbeat) clearInterval(heartbeat)
    await rm(lockDir, { recursive: true, force: true }).catch(() => {})
  }
}

async function touchLastUsed(versionDir) {
  const marker = path.join(versionDir, '.last_used')
  const now = new Date()
  try {
    await writeFile(marker, `${now.toISOString()}\n`, 'utf8')
    await utimes(marker, now, now)
  } catch {}
}

async function readLastUsedMs(versionDir) {
  for (const candidate of [path.join(versionDir, '.last_used'), versionDir]) {
    try {
      return (await stat(candidate)).mtimeMs
    } catch {}
  }
  return 0
}

export async function pruneEngineCache(
  cacheDir,
  { keepVersions = 2, protectMinutes = 60, activeVersion = '', now = Date.now(), log = console.log } = {},
) {
  const keepCount = Math.max(1, parsePositiveInt(keepVersions, 2))
  const protectMs = Math.max(0, Number(protectMinutes) || 0) * 60 * 1000
  let entries = []
  try {
    entries = await readdir(cacheDir, { withFileTypes: true })
  } catch {
    return []
  }

  const versions = []
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const dir = path.join(cacheDir, entry.name)
    versions.push({ name: entry.name, dir, lastUsedMs: await readLastUsedMs(dir) })
  }
  versions.sort((a, b) => b.lastUsedMs - a.lastUsedMs)

  const protectedNames = new Set(versions.slice(0, keepCount).map((item) => item.name))
  if (activeVersion) protectedNames.add(activeVersion)

  const removed = []
  for (const item of versions) {
    if (protectedNames.has(item.name)) continue
    if (now - item.lastUsedMs <= protectMs) continue
    await rm(item.dir, { recursive: true, force: true }).catch(() => {})
    removed.push(item.name)
    log(`[ENGINE CACHE PRUNE] Removed old engine cache ${item.name} (keep=${keepCount}, protect=${protectMinutes}m)`)
  }
  return removed
}

async function readChecksumFile(file) {
  const content = (await readFile(file, 'utf8')).trim().split(/\s+/)[0].toLowerCase()
  return /^[a-f0-9]{64}$/.test(content) ? content : ''
}

async function readValidCacheEntry(versionDir, sourceFile) {
  const cacheFile = path.join(versionDir, sourceFile)
  const checksumFile = `${cacheFile}.sha256.txt`
  try {
    const [expected, actual] = await Promise.all([readChecksumFile(checksumFile), hashFile(cacheFile)])
    if (!expected || actual !== expected) return null
    return { cacheFile, checksumFile, sourceSha256: expected }
  } catch {
    return null
  }
}

async function readValidSignedCache(versionDir, sourceFile) {
  const signedFile = path.join(versionDir, `${sourceFile}.signed`)
  const signedShaFile = `${signedFile}.sha256`
  const metaFile = `${signedFile}.meta.json`
  try {
    const [expected, actual] = await Promise.all([readChecksumFile(signedShaFile), hashFile(signedFile)])
    if (!expected || actual !== expected) return null
    let signedMeta = null
    try {
      signedMeta = JSON.parse(await readFile(metaFile, 'utf8'))
    } catch {}
    return { signedFile, signedShaFile, metaFile, signedSha256: expected, signedMeta }
  } catch {
    return null
  }
}

export async function verifyPresignedMacEngine(
  binaryPath,
  { teamId = '', certFingerprint = '', expectedIdentifier = '', signedMeta = null, execute = null } = {},
) {
  if (signedMeta?.certFingerprint && certFingerprint) {
    if (String(signedMeta.certFingerprint).toUpperCase() !== String(certFingerprint).toUpperCase()) {
      return { ok: false, reason: 'certificate fingerprint mismatch' }
    }
  }
  const runCmd = execute || runCombinedOutput
  const verifyRes = await runCmd('codesign', ['--verify', '--strict', '--verbose=2', binaryPath])
  if (verifyRes.code !== 0) {
    return { ok: false, reason: `codesign --verify failed (${verifyRes.code})` }
  }
  const infoRes = await runCmd('codesign', ['-dv', '--verbose=4', binaryPath])
  if (infoRes.code !== 0) {
    return { ok: false, reason: `codesign -dv failed (${infoRes.code})` }
  }
  const details = String(infoRes.output || `${infoRes.stdout || ''}\n${infoRes.stderr || ''}`)
  if (!/^Authority=Developer ID Application:/m.test(details)) {
    return { ok: false, reason: 'missing Developer ID Application authority' }
  }
  if (!/flags=0x[0-9a-f]+\([^)]*\bruntime\b[^)]*\)/i.test(details)) {
    return { ok: false, reason: 'missing hardened runtime flag' }
  }
  if (!/^Timestamp=/m.test(details)) {
    return { ok: false, reason: 'missing secure timestamp' }
  }
  if (teamId) {
    const matchedTeam = details.match(/^TeamIdentifier=(.+)$/m)?.[1]?.trim() || ''
    if (matchedTeam !== teamId) {
      return { ok: false, reason: `team identifier mismatch (got=${matchedTeam || 'none'}, expected=${teamId})` }
    }
  }
  if (expectedIdentifier) {
    const matchedId = details.match(/^Identifier=(.+)$/m)?.[1]?.trim() || ''
    if (matchedId !== expectedIdentifier) {
      return { ok: false, reason: `identifier mismatch (got=${matchedId || 'none'}, expected=${expectedIdentifier})` }
    }
  }
  return { ok: true, reason: 'ok' }
}

async function atomicWriteFile(filePath, content) {
  const tmpPath = `${filePath}.tmp.${makeTempSuffix()}`
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(tmpPath, content, 'utf8')
  await rename(tmpPath, filePath)
}

async function downloadToCacheWithLock(
  target,
  version,
  cacheDir,
  versionDir,
  source,
  type,
  { base, fetch, optional = false, keepVersions, protectMinutes, log, lockOptions },
) {
  const hit = await readValidCacheEntry(versionDir, source)
  if (hit) {
    await touchLastUsed(versionDir)
    return { status: 'hit', ...hit, type, source, version, cacheDir, versionDir, cacheHit: true }
  }

  const absentFile = path.join(versionDir, `${source}.absent`)
  if (optional) {
    try {
      await access(absentFile, constants.F_OK)
      return { status: 'absent' }
    } catch {}
  }

  return withEngineFileLock(
    cacheDir,
    `${version}-${source}`,
    async () => {
      const hitAfterLock = await readValidCacheEntry(versionDir, source)
      if (hitAfterLock) {
        await touchLastUsed(versionDir)
        return { status: 'hit', ...hitAfterLock, type, source, version, cacheDir, versionDir, cacheHit: true }
      }
      if (optional) {
        try {
          await access(absentFile, constants.F_OK)
          return { status: 'absent' }
        } catch {}
      }

      await mkdir(versionDir, { recursive: true })
      const prefix = `${base}/${version}`
      const finalFile = path.join(versionDir, source)
      const finalShaFile = `${finalFile}.sha256.txt`
      const suffix = makeTempSuffix()
      const tmpFile = `${finalFile}.tmp.${suffix}`
      const tmpShaFile = `${finalShaFile}.tmp.${suffix}`
      const startedAt = Date.now()
      try {
        const fetched = await fetch(`${prefix}/${source}`, tmpFile, optional ? { optional: true } : undefined)
        if (optional && !fetched) {
          await atomicWriteFile(absentFile, `${new Date().toISOString()}\n`)
          return { status: 'absent' }
        }
        await fetch(`${prefix}/${source}.sha256.txt`, tmpShaFile)
        const expected = await readChecksumFile(tmpShaFile)
        if (!expected || (await hashFile(tmpFile)) !== expected) {
          throw new Error(`Engine SHA256 mismatch: ${source}; refusing packaging or execution`)
        }
        if (target.platform !== 'win32') await chmod(tmpFile, 0o755)
        await rename(tmpShaFile, finalShaFile)
        await rename(tmpFile, finalFile)
        await touchLastUsed(versionDir)
        const sizeBytes = await safeFileSize(finalFile)
        log(
          `[ENGINE CACHE MISS] Cached ${source} (v${version}, ${type}) -> ${formatMB(sizeBytes)} MB in ${elapsedSec(startedAt)}s`,
        )
        await pruneEngineCache(cacheDir, { keepVersions, protectMinutes, activeVersion: version, log })
        return {
          status: 'downloaded',
          cacheFile: finalFile,
          checksumFile: finalShaFile,
          sourceSha256: expected,
          type,
          source,
          version,
          cacheDir,
          versionDir,
          cacheHit: false,
        }
      } catch (error) {
        await rm(tmpFile, { force: true }).catch(() => {})
        await rm(tmpShaFile, { force: true }).catch(() => {})
        throw error
      }
    },
    { log, ...(lockOptions || {}) },
  )
}

export const DEFAULT_OSS_ENGINE_BASE = 'https://yaklang.oss-accelerate.aliyuncs.com/yak'

export function resolveEngineBase(env = process.env) {
  return (env.OSS_ENGINE_BASE || DEFAULT_OSS_ENGINE_BASE).trim().replace(/\/+$/, '')
}

export async function ensureEngineCached(
  target,
  version,
  cacheDir,
  {
    base = resolveEngineBase(),
    fetch = download,
    keepVersions = parsePositiveInt(process.env.ENGINE_CACHE_KEEP_VERSIONS, 2),
    protectMinutes = parsePositiveInt(process.env.ENGINE_CACHE_PROTECT_MINUTES, 60),
    log = console.log,
    lockOptions = {},
  } = {},
) {
  assertVersion(version, 'engine version')
  if (!cacheDir) throw new Error('cacheDir is required for ensureEngineCached')
  await mkdir(cacheDir, { recursive: true })
  const versionDir = path.join(path.resolve(cacheDir), version)

  if (target.edition === 'yakit') {
    const slimSource = engineFile(target, true)
    const slimResult = await downloadToCacheWithLock(
      target,
      version,
      path.resolve(cacheDir),
      versionDir,
      slimSource,
      'slim',
      {
        base,
        fetch,
        optional: true,
        keepVersions,
        protectMinutes,
        log,
        lockOptions,
      },
    )
    if (slimResult.status !== 'absent') return slimResult
  }

  const fullSource = engineFile(target, false)
  return downloadToCacheWithLock(target, version, path.resolve(cacheDir), versionDir, fullSource, 'full', {
    base,
    fetch,
    optional: false,
    keepVersions,
    protectMinutes,
    log,
    lockOptions,
  })
}

export async function presignCachedMacEngine(
  cached,
  identity,
  keychain,
  {
    teamId = '',
    certFingerprint = '',
    identifier = '',
    verifyExecute = null,
    log = console.log,
    lockOptions = {},
  } = {},
) {
  const resolvedId =
    identifier ||
    engineFile({ platform: 'darwin', arch: cached.source.includes('arm64') ? 'arm64' : 'x64', legacy: false })
  const signedFile = `${cached.cacheFile}.signed`
  const signedShaFile = `${signedFile}.sha256`
  const metaFile = `${signedFile}.meta.json`

  return withEngineFileLock(
    cached.cacheDir,
    `${cached.version}-${cached.source}.signed`,
    async () => {
      const existing = await readValidSignedCache(cached.versionDir, cached.source)
      if (existing) {
        const check = await verifyPresignedMacEngine(existing.signedFile, {
          teamId,
          certFingerprint,
          expectedIdentifier: resolvedId,
          signedMeta: existing.signedMeta,
          execute: verifyExecute,
        })
        if (check.ok) {
          await touchLastUsed(cached.versionDir)
          log(`[ENGINE CACHE HIT] Pre-signed Mac engine ${cached.source} valid -> Reusing`)
          return { ...existing, reused: true, identifier: resolvedId }
        }
        log(`[ENGINE CACHE WARN] Existing pre-signed ${cached.source} invalid (${check.reason}); re-signing`)
      }

      const suffix = makeTempSuffix()
      const tmpSigned = `${signedFile}.tmp.${suffix}`
      const tmpSha = `${signedShaFile}.tmp.${suffix}`
      const tmpMeta = `${metaFile}.tmp.${suffix}`
      try {
        await copyFileReadOnly(cached.cacheFile, tmpSigned)
        await chmod(tmpSigned, 0o755)
        await signMacEngine({ binary: tmpSigned }, identity, keychain, { identifier: resolvedId, log })
        const check = await verifyPresignedMacEngine(tmpSigned, {
          teamId,
          certFingerprint,
          expectedIdentifier: resolvedId,
          execute: verifyExecute,
        })
        if (!check.ok) {
          throw new Error(`Pre-signed Mac engine verification failed for ${cached.source}: ${check.reason}`)
        }
        const signedSha256 = await hashFile(tmpSigned)
        const signedMeta = {
          source: cached.source,
          version: cached.version,
          identifier: resolvedId,
          teamId,
          certFingerprint: String(certFingerprint || '').toUpperCase(),
          sourceSha256: cached.sourceSha256,
          signedSha256,
          signedAt: new Date().toISOString(),
        }
        await writeFile(tmpSha, `${signedSha256}\n`, 'utf8')
        await writeFile(tmpMeta, `${JSON.stringify(signedMeta, null, 2)}\n`, 'utf8')
        await rename(tmpMeta, metaFile)
        await rename(tmpSha, signedShaFile)
        await rename(tmpSigned, signedFile)
        await touchLastUsed(cached.versionDir)
        log(`[ENGINE CACHE] Saved pre-signed Mac engine ${path.basename(signedFile)} (id=${resolvedId})`)
        return { signedFile, signedShaFile, metaFile, signedSha256, signedMeta, reused: false, identifier: resolvedId }
      } catch (error) {
        await rm(tmpSigned, { force: true }).catch(() => {})
        await rm(tmpSha, { force: true }).catch(() => {})
        await rm(tmpMeta, { force: true }).catch(() => {})
        throw error
      }
    },
    { log, ...(lockOptions || {}) },
  )
}

export async function downloadEngine(
  target,
  version,
  directory,
  {
    base = resolveEngineBase(),
    fetch = download,
    log = console.log,
    cacheDir = process.env.YAK_ENGINE_CACHE_DIR,
    keepVersions,
    protectMinutes,
    lockOptions = {},
  } = {},
) {
  assertVersion(version, 'engine version')
  await mkdir(directory, { recursive: true })
  const startedAt = Date.now()
  const binary = path.resolve(directory, engineFile({ ...target, legacy: false }))

  const trimmedCacheDir = String(cacheDir || '').trim()
  if (trimmedCacheDir) {
    let cacheUsable = false
    try {
      await mkdir(trimmedCacheDir, { recursive: true })
      await access(trimmedCacheDir, constants.R_OK | constants.W_OK)
      cacheUsable = true
    } catch (error) {
      log(
        `[ENGINE CACHE WARN] Cache dir ${trimmedCacheDir} unavailable (${error.message}); falling back to direct download`,
      )
    }
    if (cacheUsable) {
      const cached = await ensureEngineCached(target, version, trimmedCacheDir, {
        base,
        fetch,
        keepVersions,
        protectMinutes,
        log,
        lockOptions,
      })
      let presigned = false
      let signedMeta = null
      let srcToCopy = cached.cacheFile
      if (target.platform === 'darwin' && process.platform === 'darwin') {
        const signedEntry = await readValidSignedCache(cached.versionDir, cached.source)
        if (signedEntry) {
          srcToCopy = signedEntry.signedFile
          presigned = true
          signedMeta = signedEntry.signedMeta
        }
      }
      const copyMode = await copyFileReadOnly(srcToCopy, binary)
      if (target.platform !== 'win32') await chmod(binary, 0o755)
      const sizeBytes = await safeFileSize(binary)
      const statusLabel = cached.cacheHit ? 'HIT' : 'MISS'
      const tag = presigned ? ', presigned=true' : ''
      log(
        `[ENGINE CACHE ${statusLabel}] ${cached.source} (v${version}, ${cached.type}${tag}, mode=${copyMode}) -> ${formatMB(sizeBytes)} MB in ${elapsedSec(startedAt)}s`,
      )
      return {
        binary,
        type: cached.type,
        version,
        source: cached.source,
        sourceSha256: cached.sourceSha256,
        presigned,
        signedMeta,
        cacheHit: cached.cacheHit,
      }
    }
  }

  const prefix = `${base}/${version}`
  let type = 'full'
  let source = engineFile(target)
  if (target.edition === 'yakit') {
    source = engineFile(target, true)
    if (await fetch(`${prefix}/${source}`, binary, { optional: true })) type = 'slim'
    else source = engineFile(target)
  }
  if (type === 'full') await fetch(`${prefix}/${source}`, binary)
  const checksumFile = `${binary}.sha256.txt`
  await fetch(`${prefix}/${source}.sha256.txt`, checksumFile)
  const expected = await readChecksumFile(checksumFile)
  if (!expected || (await hashFile(binary)) !== expected) {
    throw new Error(`Engine SHA256 mismatch: ${source}; refusing packaging or execution`)
  }
  if (target.platform !== 'win32') await chmod(binary, 0o755)
  const sizeBytes = await safeFileSize(binary)
  log(`[ENGINE] Downloaded ${source} (v${version}, ${type}) -> ${formatMB(sizeBytes)} MB in ${elapsedSec(startedAt)}s`)
  return { binary, type, version, source, sourceSha256: expected }
}

export async function signWithTimestampRetry(sign, { wait = delay } = {}) {
  const attempts = 4
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await sign()
    } catch (error) {
      // execFile includes the codesign command (and --timestamp) even for certificate errors.
      const message = error.message.replace(/--timestamp\S*/gi, '')
      if (error.code !== 1 || !/timestamp|timed out|network|connection/i.test(message) || attempt === attempts)
        throw error
      console.warn('Apple timestamp service unavailable; retrying signing')
      await wait(2000 * attempt)
    }
  }
}

export async function signMacEngine(engine, identity, keychain, { identifier = '', log = console.log } = {}) {
  const startedAt = Date.now()
  const args = ['--force', '--timestamp', '--options', 'runtime']
  if (identifier) args.push('--identifier', identifier)
  args.push('--keychain', keychain, '--sign', identity, engine.binary)
  await signWithTimestampRetry(() => run('codesign', args, { capture: true }))
  await run('codesign', ['--verify', '--strict', engine.binary])
  log(`[MAC SIGN] Signing engine ${path.basename(engine.binary)} -> Verified (${elapsedSec(startedAt)}s)`)
}

export async function injectEngine(engine, appRoot, target) {
  const bins = path.join(appRoot, 'bins')
  await mkdir(bins, { recursive: true })
  const archive = new (require('adm-zip'))()
  archive.addLocalFile(engine.binary, 'bins')
  archive.writeZip(path.join(bins, 'yak.zip'))
  await writeFile(path.join(bins, 'engine-version.txt'), `${engine.version}\n`)
  await writeFile(path.join(bins, 'engine-build-type.txt'), `${engine.type}\n`)
  if (target.platform === 'darwin') {
    // Preserve the existing runtime's upstream checksum convention; record signed bytes separately in the receipt.
    await writeFile(path.join(bins, 'engine-sha256.txt'), `${engine.sourceSha256}\n`)
  }
  return { ...engine, sha256: await hashFile(engine.binary) }
}

export async function verifyEngineVersion(engine) {
  const output = await run(engine.binary, ['version'], { capture: true, timeout: 30000 })
  const escaped = engine.version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!new RegExp(`(?:^|[^0-9A-Za-z.-])v?${escaped}(?:$|[^0-9A-Za-z.-])`).test(output)) {
    throw new Error(`Downloaded engine does not report requested version ${engine.version}: ${output}`)
  }
}

const appleNetworkError = (error) => /NSURLErrorDomain|network connection/i.test(error.message + error.stdout)

function isTransientNotarizeNetworkError(error) {
  const text = `${error?.message || ''}\n${error?.stdout || ''}`
  if (/401|403|invalid credentials|app-specific password|bad request|unauthorized/i.test(text)) return false
  return /NSURLErrorDomain|network connection|timed out|connection reset|connection lost|offline|could not connect|\b5\d\d\b|service unavailable|temporarily unavailable|try again/i.test(
    text,
  )
}

function summarizeNotarizeLog(rawLog) {
  const parsed = parseTrailingJson(rawLog)
  if (parsed && Array.isArray(parsed.issues)) {
    const items = parsed.issues.slice(0, 5).map((issue) => {
      const severity = issue.severity || 'issue'
      const target = issue.path || issue.architecture || ''
      return `  - [${severity}] ${target}: ${issue.message || ''}`
    })
    const suffix = parsed.issues.length > 5 ? `\n  ... (+${parsed.issues.length - 5} more issues)` : ''
    return `status=${parsed.status || 'Invalid'}, issues=${parsed.issues.length}\n${items.join('\n')}${suffix}`
  }
  return String(rawLog ?? '')
    .trim()
    .slice(0, 1500)
}

// Retry only the Apple ticket operation that lost its connection. Neither an invalid
// ticket nor a rejected submission may pass, and accepted apps are never resubmitted.
async function runStapler(action, app, { execute = run, wait = delay } = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await execute('xcrun', ['stapler', action, app], { capture: true })
      return
    } catch (error) {
      if (error.code !== 68 || !appleNetworkError(error) || attempt === 2) throw error
      await wait(2000 * (attempt + 1))
    }
  }
}

export const validateStapledTicket = (app, options) => runStapler('validate', app, options)

export async function zipAppForNotarization(appPath, zipPath, { execute = run, log = console.log } = {}) {
  const startedAt = Date.now()
  await mkdir(path.dirname(zipPath), { recursive: true })
  await rm(zipPath, { force: true })
  await execute('ditto', ['-c', '-k', '--keepParent', appPath, zipPath], { capture: true })
  const sizeBytes = await safeFileSize(zipPath)
  const durationSec = elapsedSec(startedAt)
  log(
    `[NOTARIZE ZIP] Archiving ${path.basename(appPath)} -> ${path.basename(zipPath)} (${formatMB(sizeBytes)} MB, ${durationSec}s)`,
  )
  return { archivePath: zipPath, sizeBytes, durationSec }
}

export async function submitNotarization(
  archivePath,
  authorization,
  { execute = run, wait = delay, acquireLock, label = '', log = console.log, maxAttempts = 3 } = {},
) {
  const { appleId, appleIdPassword, teamId } = authorization
  const tag = formatTag(label)
  const sizeBytes = await safeFileSize(archivePath)
  const sizeMB = formatMB(sizeBytes)
  const secrets = [appleIdPassword]

  let uploadMs = 0
  let queueMs = 0
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const queuedAt = Date.now()
    let started = false
    const upload = async () => {
      started = true
      const startedAt = Date.now()
      queueMs += startedAt - queuedAt
      log(
        `[NOTARIZE SUBMIT]${tag} Uploading ${sizeMB} MB to Apple (attempt ${attempt}/${maxAttempts}, queued ${elapsedSec(queuedAt)}s) ...`,
      )
      try {
        return await execute(
          'xcrun',
          [
            'notarytool',
            'submit',
            archivePath,
            '--apple-id',
            appleId,
            '--password',
            appleIdPassword,
            '--team-id',
            teamId,
            '--output-format',
            'json',
          ],
          { capture: true },
        )
      } finally {
        uploadMs += Date.now() - startedAt
      }
    }

    // Backoff, status polling and ticket stapling must never block other uploads.
    let stdout
    try {
      stdout = acquireLock ? await acquireLock(upload) : await upload()
    } catch (rawError) {
      const error = redactError(rawError, secrets)
      if (!started || !isTransientNotarizeNetworkError(error)) throw error
      // A reported submission may already be processing. Do not duplicate it.
      const submitted = parseTrailingJson(error.stdout)?.id
      if (typeof submitted === 'string' && submitted.trim()) {
        log(`[NOTARIZE SUBMIT]${tag} Recovering existing submission after a disconnect`)
        return { submissionId: submitted, durationSec: Math.round(uploadMs / 1000), sizeBytes }
      }
      if (attempt === maxAttempts) throw error
      const delayMs = 5000 * attempt
      log(
        `[NOTARIZE SUBMIT RETRY ${attempt}/${maxAttempts - 1}]${tag} transient network error; retrying in ${Math.round(delayMs / 1000)}s`,
      )
      await wait(delayMs)
      continue
    }
    const submissionId = parseTrailingJson(stdout)?.id
    if (!submissionId) {
      throw new Error(`notarytool submit returned no submissionId: ${redactSecrets(stdout, secrets).slice(0, 400)}`)
    }
    const durationSec = Math.round(uploadMs / 1000)
    const rate = sizeBytes > 0 && uploadMs > 0 ? (((sizeBytes / 1048576) * 1000) / uploadMs).toFixed(2) : 'n/a'
    log(
      `[NOTARIZE SUBMIT OK]${tag} submissionId=${submissionId} (${sizeMB} MiB in ${durationSec}s, avg ${rate} MiB/s, queued ${Math.round(queueMs / 1000)}s)`,
    )
    return { submissionId, durationSec, sizeBytes }
  }
}

export async function waitNotarization(
  submissionId,
  authorization,
  {
    execute = run,
    wait = delay,
    pollIntervalMs = 25000,
    timeoutMs = 45 * 60 * 1000,
    maxConsecutiveNetworkErrors = 10,
    label = '',
    log = console.log,
  } = {},
) {
  const { appleId, appleIdPassword, teamId } = authorization
  const tag = formatTag(label)
  const secrets = [appleIdPassword]
  const startedAt = Date.now()
  let consecutiveErrors = 0

  while (true) {
    const elapsed = elapsedSec(startedAt)
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`Notarization wait timed out after ${elapsed}s for submissionId=${submissionId}`)
    }
    let stdout
    try {
      stdout = await execute(
        'xcrun',
        [
          'notarytool',
          'info',
          submissionId,
          '--apple-id',
          appleId,
          '--password',
          appleIdPassword,
          '--team-id',
          teamId,
          '--output-format',
          'json',
        ],
        { capture: true },
      )
      consecutiveErrors = 0
    } catch (rawError) {
      const error = redactError(rawError, secrets)
      if (!isTransientNotarizeNetworkError(error)) throw error
      consecutiveErrors++
      if (consecutiveErrors > maxConsecutiveNetworkErrors) {
        throw new Error(
          `Notarization polling failed after ${consecutiveErrors} consecutive network errors for submissionId=${submissionId}: ${error.message}`,
        )
      }
      log(
        `[NOTARIZE WAIT RETRY]${tag} submissionId=${submissionId} transient network error (${consecutiveErrors}/${maxConsecutiveNetworkErrors}); retrying without re-uploading`,
      )
      await wait(pollIntervalMs)
      continue
    }

    const parsed = parseTrailingJson(stdout)
    const status = String(parsed?.status || '').trim()
    const normalized = status.toLowerCase()
    const waitSec = elapsedSec(startedAt)

    if (normalized === 'accepted') {
      log(`[NOTARIZE RESULT]${tag} submissionId=${submissionId} status=Accepted (wait=${waitSec}s)`)
      return { submissionId, status: 'Accepted', waitSec }
    }
    if (normalized === 'in progress') {
      log(`[NOTARIZE WAIT]${tag} submissionId=${submissionId} status=In Progress (elapsed=${waitSec}s)`)
      await wait(pollIntervalMs)
      continue
    }

    log(`[NOTARIZE RESULT]${tag} submissionId=${submissionId} status=${status || 'Unknown'} (wait=${waitSec}s)`)
    try {
      const logOutput = await execute(
        'xcrun',
        ['notarytool', 'log', submissionId, '--apple-id', appleId, '--password', appleIdPassword, '--team-id', teamId],
        { capture: true, timeout: 30000 },
      )
      log(`[NOTARIZE LOG]${tag} ${summarizeNotarizeLog(redactSecrets(logOutput, secrets))}`)
    } catch (rawLogError) {
      const logError = redactError(rawLogError, secrets)
      log(`[NOTARIZE LOG]${tag} failed to fetch rejection log: ${logError.message}`)
    }
    throw new Error(`Notarization ${status || 'Unknown'} for submissionId=${submissionId}`)
  }
}

export async function stapleNotarization(appPath, { execute = run, wait = delay, log = console.log } = {}) {
  const startedAt = Date.now()
  await runStapler('staple', appPath, { execute, wait })
  await validateStapledTicket(appPath, { execute, wait })
  log(`[NOTARIZE STAPLE] Stapling & validating ticket -> Passed (${elapsedSec(startedAt)}s)`)
}

export async function waitAndStapleNotarization(appPath, submissionId, authorization, options = {}) {
  const result = await waitNotarization(submissionId, authorization, options)
  await stapleNotarization(appPath, options)
  return result
}

export async function notarizeApp(app, authorization, options = {}) {
  if (typeof options.submit === 'function') {
    const { submit, ...staplerOptions } = options
    try {
      await submit({ ...authorization, appPath: app })
    } catch (error) {
      // The SDK has already obtained acceptance when it reaches its staple step.
      // Recover that specific network failure without repeating signing or submission.
      if (!/Failed to staple your application with code: 68\b/.test(error.message) || !appleNetworkError(error))
        throw error
      await runStapler('staple', app, staplerOptions)
    }
    await validateStapledTicket(app, staplerOptions)
    return
  }

  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'yak-notarize-'))
  const zipPath = path.join(tempDir, `${path.basename(app)}.zip`)
  try {
    await zipAppForNotarization(app, zipPath, options)
    const { submissionId } = await submitNotarization(zipPath, authorization, options)
    return await waitAndStapleNotarization(app, submissionId, authorization, options)
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
}
