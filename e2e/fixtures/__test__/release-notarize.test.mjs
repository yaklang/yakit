// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import {
  notarizeApp,
  submitNotarization,
  waitNotarization,
  zipAppForNotarization,
} from '../../../scripts/release/engine.mjs'
import { createPlan, sha256 } from '../../../scripts/release/model.mjs'
import { finishFinalizedApp, prepareSignedApp } from '../../../scripts/release/package.mjs'

const require = createRequire(import.meta.url)
const temporary = []
const auth = {
  appleId: 'release@example.com',
  appleIdPassword: 'super-secret-app-password',
  teamId: 'TEAM123',
}

async function directory() {
  const value = await mkdtemp(path.join(os.tmpdir(), 'yakit-notarize-test-'))
  temporary.push(value)
  return value
}

afterEach(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await Promise.all(temporary.splice(0).map((file) => rm(file, { recursive: true, force: true })))
})

describe('white-box macOS notarization helpers', () => {
  it('archives .app with ditto and logs size and duration', async () => {
    const dir = await directory()
    const zipPath = path.join(dir, 'Yakit.app.zip')
    const logs = []
    const execute = vi.fn(async (_cmd, args) => {
      await writeFile(args[args.length - 1], Buffer.alloc(1024 * 1024))
      return ''
    })
    const result = await zipAppForNotarization('/tmp/Yakit.app', zipPath, { execute, log: (m) => logs.push(m) })
    expect(execute).toHaveBeenCalledWith('ditto', ['-c', '-k', '--keepParent', '/tmp/Yakit.app', zipPath], {
      capture: true,
    })
    expect(result.sizeBytes).toBe(1024 * 1024)
    expect(logs[0]).toContain('[NOTARIZE ZIP]')
    expect(logs[0]).toContain('1.0 MB')
  })

  it('holds the uplink lock only during submit and releases immediately after getting submissionId', async () => {
    const events = []
    const execute = vi.fn(async (cmd, args) => {
      events.push(`exec:${cmd}:${args[1]}`)
      return JSON.stringify({ id: 'sub-123', message: 'Successfully uploaded file' })
    })
    const acquireLock = vi.fn(async (fn) => {
      events.push('lock:acquire')
      try {
        return await fn()
      } finally {
        events.push('lock:release')
      }
    })
    const logs = []
    const res = await submitNotarization('/tmp/Yakit.app.zip', auth, {
      execute,
      acquireLock,
      label: 'yakit-darwin-arm64-normal',
      log: (m) => logs.push(m),
    })
    expect(res.submissionId).toBe('sub-123')
    expect(events).toEqual(['lock:acquire', 'exec:xcrun:submit', 'lock:release'])
    expect(execute.mock.calls[0][1]).not.toContain('--wait')
    expect(execute.mock.calls[0][1]).toContain('--output-format')
    expect(logs.some((line) => line.includes('submissionId=sub-123'))).toBe(true)
  })

  it('retries submit on transient network error and never leaks password on failure', async () => {
    const execute = vi
      .fn()
      .mockRejectedValueOnce(new Error('NSURLErrorDomain: The network connection was lost.'))
      .mockResolvedValueOnce(JSON.stringify({ id: 'sub-retry-ok' }))
    const wait = vi.fn().mockResolvedValue()
    const logs = []
    const res = await submitNotarization('/tmp/Yakit.app.zip', auth, {
      execute,
      wait,
      log: (m) => logs.push(m),
    })
    expect(res.submissionId).toBe('sub-retry-ok')
    expect(execute).toHaveBeenCalledTimes(2)
    expect(wait).toHaveBeenCalledWith(5000)

    const authError = vi
      .fn()
      .mockRejectedValue(new Error(`xcrun --password ${auth.appleIdPassword} failed: 401 Invalid credentials`))
    await expect(
      submitNotarization('/tmp/Yakit.app.zip', auth, { execute: authError, wait, log: () => {} }),
    ).rejects.toSatisfy((error) => {
      return !error.message.includes(auth.appleIdPassword) && error.message.includes('***REDACTED***')
    })
    expect(authError).toHaveBeenCalledTimes(1)
  })

  it('backs off outside the upload slot before reacquiring it', async () => {
    const events = []
    const execute = vi
      .fn()
      .mockRejectedValueOnce(new Error('network connection lost'))
      .mockResolvedValueOnce('{"id":"recovered"}')
    const acquireLock = async (fn) => {
      events.push('acquire')
      try {
        return await fn()
      } finally {
        events.push('release')
      }
    }
    const result = await submitNotarization('/tmp/test.zip', auth, {
      execute,
      acquireLock,
      wait: async () => events.push('backoff'),
      log: vi.fn(),
    })
    expect(result.submissionId).toBe('recovered')
    expect(events).toEqual(['acquire', 'release', 'backoff', 'acquire', 'release'])
  })

  it.each([1, 3])('recovers a reported submission on disconnect (maxAttempts=%i)', async (maxAttempts) => {
    const execute = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('NSURLErrorDomain -1005'), { stdout: '{"id":"already-uploaded"}' }))
    const wait = vi.fn()
    const result = await submitNotarization('/tmp/test.zip', auth, { execute, wait, log: vi.fn(), maxAttempts })
    expect(result.submissionId).toBe('already-uploaded')
    expect(execute).toHaveBeenCalledTimes(1)
    expect(wait).not.toHaveBeenCalled()
  })

  it('does not mistake a local lock error for an upload failure', async () => {
    const execute = vi.fn()
    const wait = vi.fn()
    const acquireLock = vi.fn().mockRejectedValue(new Error('NSURLErrorDomain -1005'))
    await expect(
      submitNotarization('/tmp/test.zip', auth, { execute, wait, acquireLock, log: vi.fn() }),
    ).rejects.toThrow('NSURLErrorDomain')
    expect(acquireLock).toHaveBeenCalledTimes(1)
    expect(execute).not.toHaveBeenCalled()
    expect(wait).not.toHaveBeenCalled()
  })

  it('polls In Progress with heartbeats and recovers transient info network errors without re-uploading', async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce(JSON.stringify({ status: 'In Progress', id: 'sub-1' }))
      .mockRejectedValueOnce(new Error('NSURLErrorDomain: timed out'))
      .mockResolvedValueOnce(JSON.stringify({ status: 'Accepted', id: 'sub-1' }))
    const wait = vi.fn().mockResolvedValue()
    const logs = []
    const res = await waitNotarization('sub-1', auth, {
      execute,
      wait,
      pollIntervalMs: 10,
      label: 'yakit-darwin-arm64-normal',
      log: (m) => logs.push(m),
    })
    expect(res.status).toBe('Accepted')
    expect(execute.mock.calls.every((call) => call[1][1] === 'info')).toBe(true)
    expect(logs.some((line) => line.includes('[NOTARIZE WAIT]') && line.includes('In Progress'))).toBe(true)
    expect(logs.some((line) => line.includes('[NOTARIZE WAIT RETRY]'))).toBe(true)
    expect(logs.some((line) => line.includes('status=Accepted'))).toBe(true)
  })

  it('fetches notarytool log when Apple returns Invalid status', async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce(JSON.stringify({ status: 'Invalid', id: 'sub-bad' }))
      .mockResolvedValueOnce(
        JSON.stringify({
          status: 'Invalid',
          issues: [{ severity: 'error', path: 'Yakit.app/Contents/MacOS/Yakit', message: 'Signature invalid' }],
        }),
      )
    const logs = []
    await expect(
      waitNotarization('sub-bad', auth, { execute, wait: vi.fn(), label: 'yakit', log: (m) => logs.push(m) }),
    ).rejects.toThrow('Notarization Invalid for submissionId=sub-bad')
    expect(execute.mock.calls[1][1][1]).toBe('log')
    expect(logs.some((line) => line.includes('Signature invalid'))).toBe(true)
  })

  it('runs default white-box zip -> submit -> wait -> staple flow via notarizeApp', async () => {
    const order = []
    const execute = vi.fn(async (cmd, args) => {
      if (cmd === 'ditto') {
        order.push('zip')
        await writeFile(args[args.length - 1], 'zip-bytes')
        return ''
      }
      if (cmd === 'xcrun' && args[1] === 'submit') {
        order.push('submit')
        return JSON.stringify({ id: 'sub-full' })
      }
      if (cmd === 'xcrun' && args[1] === 'info') {
        order.push('info')
        return JSON.stringify({ status: 'Accepted', id: 'sub-full' })
      }
      if (cmd === 'xcrun' && args[1] === 'staple') {
        order.push('staple')
        return ''
      }
      if (cmd === 'xcrun' && args[1] === 'validate') {
        order.push('validate')
        return ''
      }
      throw new Error(`Unexpected command: ${cmd} ${args.join(' ')}`)
    })
    await notarizeApp('/tmp/Yakit.app', auth, { execute, wait: vi.fn(), log: () => {} })
    expect(order).toEqual(['zip', 'submit', 'info', 'staple', 'validate'])
  })
})

describe('isolated multi-edition prepareSignedApp & finishFinalizedApp', () => {
  const cwd = process.cwd()

  afterEach(() => {
    process.chdir(cwd)
  })

  it('keeps two editions isolated in separate appDir and engineDir without clobbering', async () => {
    const root = await directory()
    process.chdir(root)
    const candidate = createPlan({
      editions: 'yakit,yakitEE',
      version: '1.4.9-1220',
      sha: 'a'.repeat(40),
      runId: '123',
      repository: 'yaklang/yakit',
      ref: 'v1.4.9-1220',
      refType: 'tag',
    })
    const targets = candidate.targets.filter(
      (item) => item.platform === 'darwin' && item.arch === 'arm64' && !item.legacy,
    )
    expect(targets).toHaveLength(2)

    await writeFile('package.json', JSON.stringify({ version: candidate.version }))
    for (const target of targets) {
      const appDir = `.release/app-${target.id}`
      const bundleName = target.edition === 'yakitEE' ? 'EnpriTrace.app' : 'Yakit.app'
      const resources = path.join(appDir, bundleName, 'Contents/Resources')
      await mkdir(resources, { recursive: true })
      const asarContent = `asar-${target.edition}`
      await writeFile(path.join(resources, 'app.asar'), asarContent)
      await writeFile(
        path.join(appDir, 'prepared.json'),
        JSON.stringify({
          schema: 1,
          sha: candidate.sha,
          version: candidate.version,
          target: target.id,
          asarSha256: sha256(asarContent),
        }),
      )
    }

    vi.stubEnv('ENGINE_VERSION', '1.4.9-beta13')
    vi.stubEnv('GITLAB_CI', '')
    const engineMod = await import('../../../scripts/release/engine.mjs')
    const ioMod = await import('../../../scripts/release/io.mjs')
    vi.spyOn(engineMod, 'downloadEngine').mockImplementation(async (target, _ver, dir) => ({
      binary: path.join(dir, `yak-${target.edition}`),
      type: 'slim',
      version: '1.4.9-beta13',
      source: `yak-${target.edition}`,
      sourceSha256: 'c'.repeat(64),
    }))
    vi.spyOn(engineMod, 'verifyEngineVersion').mockResolvedValue()
    vi.spyOn(engineMod, 'injectEngine').mockImplementation(async (engine) => ({ ...engine, sha256: 'd'.repeat(64) }))
    vi.spyOn(ioMod, 'run').mockResolvedValue(
      '{"results":[{"sha256":"abcd","auth":[{"credential":"correct","code":0}]}]}',
    )
    vi.spyOn(require('electron-builder'), 'build').mockImplementation(async ({ config }) => {
      await mkdir('.release/output', { recursive: true })
      const key = config.mac.artifactName
      await writeFile(path.join('.release/output', key), 'dmg-bytes')
    })

    const contexts = []
    for (const target of targets) {
      contexts.push(
        await prepareSignedApp(candidate, target, {
          signed: false,
          appDir: `.release/app-${target.id}`,
          engineDir: `.release/engine-${target.id}`,
          deferNotarizeWait: false,
        }),
      )
    }
    expect(contexts[0].appDir).not.toBe(contexts[1].appDir)
    expect(contexts[0].engineDir).not.toBe(contexts[1].engineDir)

    const outputs = []
    for (const ctx of contexts) {
      outputs.push(await finishFinalizedApp(ctx))
    }
    expect(outputs).toEqual([
      path.join('.release/output', 'Yakit-1.4.9-1220-darwin-arm64.dmg'),
      path.join('.release/output', 'EnpriTrace-1.4.9-1220-darwin-arm64.dmg'),
    ])
  })
})
