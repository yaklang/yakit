import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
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

export async function downloadEngine(
  target,
  version,
  directory,
  { base = 'https://yaklang.oss-accelerate.aliyuncs.com/yak', fetch = download, log = console.log } = {},
) {
  assertVersion(version, 'engine version')
  await mkdir(directory, { recursive: true })
  const startedAt = Date.now()
  const binary = path.resolve(directory, engineFile({ ...target, legacy: false }))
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
  const expected = (await readFile(checksumFile, 'utf8')).trim().split(/\s+/)[0].toLowerCase()
  if (!/^[a-f0-9]{64}$/.test(expected) || (await hashFile(binary)) !== expected) {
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

export async function signMacEngine(engine, identity, keychain, { log = console.log } = {}) {
  const startedAt = Date.now()
  await signWithTimestampRetry(() =>
    run(
      'codesign',
      ['--force', '--timestamp', '--options', 'runtime', '--keychain', keychain, '--sign', identity, engine.binary],
      { capture: true },
    ),
  )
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
  return String(rawLog ?? '').trim().slice(0, 1500)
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

  const doSubmit = async () => {
    const startedAt = Date.now()
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      log(`[NOTARIZE SUBMIT]${tag} Uploading ${sizeMB} MB to Apple (attempt ${attempt}/${maxAttempts}) ...`)
      let stdout
      try {
        stdout = await execute(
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
      } catch (rawError) {
        const error = redactError(rawError, secrets)
        if (!isTransientNotarizeNetworkError(error) || attempt === maxAttempts) throw error
        const delayMs = 5000 * attempt
        log(
          `[NOTARIZE SUBMIT RETRY ${attempt}/${maxAttempts - 1}]${tag} transient network error; retrying in ${Math.round(delayMs / 1000)}s`,
        )
        await wait(delayMs)
        continue
      }
      const parsed = parseTrailingJson(stdout)
      const submissionId = parsed?.id
      if (!submissionId) {
        throw new Error(`notarytool submit returned no submissionId: ${redactSecrets(stdout, secrets).slice(0, 400)}`)
      }
      const durationSec = elapsedSec(startedAt)
      const rate = sizeBytes > 0 && durationSec > 0 ? (sizeBytes / 1048576 / durationSec).toFixed(2) : 'n/a'
      log(
        `[NOTARIZE SUBMIT OK]${tag} submissionId=${submissionId} (${sizeMB} MB in ${durationSec}s, avg ${rate} MB/s)`,
      )
      return { submissionId, durationSec, sizeBytes }
    }
  }

  return acquireLock ? await acquireLock(doSubmit) : await doSubmit()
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
        [
          'notarytool',
          'log',
          submissionId,
          '--apple-id',
          appleId,
          '--password',
          appleIdPassword,
          '--team-id',
          teamId,
        ],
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
