// @vitest-environment node

import { it, expect, vi, afterEach, onTestFinished } from 'vitest'
import { buildGitLabDmg } from '../../../scripts/release/dmg.mjs'
import { createPlan, sha256 } from '../../../scripts/release/model.mjs'
import { finishFinalizedApp, makeConfig } from '../../../scripts/release/package.mjs'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile, access } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const yakit = fileURLToPath(new URL('../../../', import.meta.url))
const test = it.skipIf(process.platform === 'win32')
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
const guard = fileURLToPath(new URL('../../../scripts/release/dmg-guard.mjs', import.meta.url))
const fake = `#!/usr/bin/env node
const fs = require('node:fs')
const { spawn } = require('node:child_process')
const [flag, settings, name, file] = process.argv.slice(2)
if (flag !== '-s' || JSON.parse(fs.readFileSync(settings)).title !== name) process.exit(6)
if (name === 'fail') process.exit(17)
if (name.startsWith('hang')) {
  // An unresponsive helper can outlive its parent.
  spawn(process.execPath, ['-e', "process.on('SIGTERM', () => {}); require('fs').writeFileSync(process.argv[1], String(process.pid)); setInterval(() => {}, 200)", file + '.pid'], { stdio: 'inherit' })
} else {
  fs.writeFileSync(file, name)
}
`

async function waitForPid(file) {
  for (let i = 0; i < 100; i++) {
    const pid = Number(await readFile(file, 'utf8').catch(() => ''))
    if (pid > 1) return pid
    await delay(50)
  }
  throw Error('Test helper did not start')
}
const gone = (pid) => assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })

test('a blocked dmgbuild releases the actual toolset lock for sibling builds', { timeout: 30000 }, async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dmg test '))
  const tool = path.join(dir, 'fake.cjs')
  const previous = { ...process.env }
  t.onTestFinished(async () => {
    for (const name of ['TMPDIR', 'CUSTOM_DMGBUILD_PATH', 'YAK_DMGBUILD_TOOL', 'YAK_DMGBUILD_TIMEOUT_SECONDS']) {
      if (previous[name] == null) delete process.env[name]
      else process.env[name] = previous[name]
    }
    await rm(dir, { recursive: true, force: true })
  })
  await writeFile(tool, fake, { mode: 0o700 })
  Object.assign(process.env, {
    TMPDIR: dir,
    CUSTOM_DMGBUILD_PATH: guard,
    YAK_DMGBUILD_TOOL: tool,
    YAK_DMGBUILD_TIMEOUT_SECONDS: '1',
  })
  // Use Yakit's installed dependency, never a real disk image or signing tool.
  const require = createRequire(path.resolve(yakit, 'package.json'))
  const { customizeDmg } = require('dmg-builder')
  const run = (name) =>
    customizeDmg({
      appPath: dir,
      artifactPath: path.join(dir, name),
      volumeName: name,
      specification: {},
      packager: {
        getResource: () => null,
        info: { getWorkspaceRoot: () => dir },
        getTempFile: () => path.join(dir, name + '.json'),
        packagerOptions: {},
      },
    })
  const blocked = assert.rejects(run('hang'), /dmgbuild exceeded its time limit/)
  const pid = await waitForPid(path.join(dir, 'hang.pid'))
  const lock = path.join(dir, '.electron-builder-toolset.lock.lock')
  await access(lock)
  await Promise.all([blocked, run('sibling A'), run('sibling B')])
  gone(pid)
  for (const name of ['sibling A', 'sibling B']) assert.equal(await readFile(path.join(dir, name), 'utf8'), name)
  await assert.rejects(access(lock), { code: 'ENOENT' })
  await assert.rejects(run('fail'), /Exit code: 17/)
  await run('after failure')
  assert.equal(await readFile(path.join(dir, 'after failure'), 'utf8'), 'after failure')
})

test.each([
  ['SIGTERM', 143],
  ['SIGINT', 130],
])('repeated %s still terminates only the guarded process group', { timeout: 15000 }, async (signal, expected) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dmg cancel '))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const tool = path.join(dir, 'fake.cjs')
  const file = path.join(dir, 'hang')
  await writeFile(tool, fake, { mode: 0o700 })
  await writeFile(file + '.json', '{"title":"hang"}')
  const sibling = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 15000)'])
  onTestFinished(() => sibling.kill())
  const worker = spawn(guard, ['-s', file + '.json', 'hang', file], {
    env: { ...process.env, YAK_DMGBUILD_TOOL: tool, YAK_DMGBUILD_TIMEOUT_SECONDS: '8' },
  })
  const pid = await waitForPid(file + '.pid')
  const exiting = once(worker, 'exit')
  const closed = once(worker, 'close')
  // Wait for the guard to start its grace period so the signals cannot coalesce.
  const stopping = once(worker.stderr, 'data')
  worker.kill(signal)
  await stopping
  worker.kill(signal)
  try {
    assert.deepEqual(await exiting, [expected, null])
  } catch (error) {
    // A regressed guard can leave the fake helper holding the stdio pipes open.
    process.kill(pid, 'SIGKILL')
    throw error
  }
  await closed
  gone(pid)
  assert.equal(process.kill(sibling.pid, 0), true)
})

test('blank timeout settings use the same 120s default in the log and guard', async () => {
  vi.stubEnv('CUSTOM_DMGBUILD_PATH', undefined)
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  for (const value of [undefined, '', '   ', ' 120 ']) {
    vi.stubEnv('YAK_DMGBUILD_TIMEOUT_SECONDS', value)
    await buildGitLabDmg(
      {},
      async () => {
        const worker = spawn(guard, ['--version'])
        assert.equal((await once(worker, 'close'))[0], 0)
      },
      async () => process.execPath,
    )
    expect(log).toHaveBeenLastCalledWith(expect.stringContaining('guard=120s'))
  }
})

test('spawn errors keep exit code 1 when close reports a negative errno', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dmg spawn '))
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }))
  for (const [error, mode] of [
    ['EACCES', 0o600],
    ['ENOENT', 0o700],
  ]) {
    const tool = path.join(dir, error)
    await writeFile(tool, '#!/missing-dmg-interpreter\n', { mode })
    const worker = spawn(guard, [], {
      env: { ...process.env, YAK_DMGBUILD_TOOL: tool, YAK_DMGBUILD_TIMEOUT_SECONDS: '10' },
    })
    let stderr = ''
    worker.stderr.on('data', (chunk) => (stderr += chunk))
    assert.deepEqual(await once(worker, 'close'), [1, null])
    expect(stderr).toContain('Cannot start dmgbuild ' + error)
  }
})

it('keeps the guard installed until the last overlapping build finishes', async () => {
  vi.stubEnv('CUSTOM_DMGBUILD_PATH', '')
  vi.stubEnv('YAK_DMGBUILD_TOOL', '/previous/tool')
  const resolve = vi.fn(async () => '/fake/tool')
  const started = Promise.withResolvers()
  const finish = Promise.withResolvers()
  const first = buildGitLabDmg(
    {},
    async () => {
      started.resolve()
      await finish.promise
    },
    resolve,
  )
  await started.promise
  await buildGitLabDmg(
    {},
    async () => {
      finish.resolve()
      await first
      expect(process.env.CUSTOM_DMGBUILD_PATH).toBe(guard)
      expect(process.env.YAK_DMGBUILD_TOOL).toBe('/fake/tool')
    },
    resolve,
  )
  expect(resolve).toHaveBeenCalledTimes(1)
  expect(process.env.CUSTOM_DMGBUILD_PATH).toBe('')
  expect(process.env.YAK_DMGBUILD_TOOL).toBe('/previous/tool')
})

test('invalid configuration fails without running a tool', async () => {
  for (const [tool, budget] of [
    [guard, '1'],
    ['relative', '1'],
    [process.execPath, '0'],
    [process.execPath, 'NaN'],
  ]) {
    const worker = spawn(guard, ['--version'], {
      env: { ...process.env, YAK_DMGBUILD_TOOL: tool, YAK_DMGBUILD_TIMEOUT_SECONDS: budget },
    })
    assert.equal((await once(worker, 'close'))[0], 1)
  }
})

it('selects ULFO only for the supplied config, restoring the environment on errors', async () => {
  vi.stubEnv('YAK_DMG_FORMAT', undefined)
  vi.stubEnv('YAK_DMGBUILD_TOOL', undefined)
  vi.stubEnv('CUSTOM_DMGBUILD_PATH', undefined)
  const config = { dmg: { title: 'test' } }
  await expect(
    buildGitLabDmg(
      config,
      async (value) => {
        expect(value.dmg).toEqual({ title: 'test', format: 'ULFO' })
        expect(process.env.CUSTOM_DMGBUILD_PATH).toBe(guard)
        throw Error('simulated failure')
      },
      async () => '/fake/tool',
    ),
  ).rejects.toThrow('simulated failure')
  expect(process.env.CUSTOM_DMGBUILD_PATH).toBeUndefined()
  expect(process.env.YAK_DMGBUILD_TOOL).toBeUndefined()
  expect(config.dmg.format).toBeUndefined()
})
it('honors explicit overrides and rejects unknown formats', async () => {
  vi.stubEnv('CUSTOM_DMGBUILD_PATH', '/existing/tool')
  vi.stubEnv('YAK_DMG_FORMAT', 'UDBZ')
  const resolve = vi.fn()
  expect(await buildGitLabDmg({}, (c) => c.dmg.format, resolve)).toBe('UDBZ')
  expect(resolve).not.toHaveBeenCalled()
  vi.stubEnv('YAK_DMG_FORMAT', 'invalid')
  await expect(buildGitLabDmg({}, vi.fn(), resolve)).rejects.toThrow('Unsupported')
})

it('routes finishFinalizedApp through buildGitLabDmg only for darwin on GitLab CI', async () => {
  const previousCwd = process.cwd()
  const dir = await mkdtemp(path.join(tmpdir(), 'yakit-dmg-route-'))
  process.chdir(dir)
  try {
    const candidate = createPlan({
      editions: 'yakit',
      version: '1.4.9-1220',
      sha: 'a'.repeat(40),
      runId: '123',
      repository: 'yaklang/yakit',
      ref: 'v1.4.9-1220',
      refType: 'tag',
    })
    const mac = candidate.targets.find((item) => item.platform === 'darwin' && item.arch === 'arm64' && !item.legacy)
    const win = candidate.targets.find((item) => item.platform === 'win32' && !item.legacy)
    const require = createRequire(path.resolve(yakit, 'package.json'))
    const electronGet = require('app-builder-lib/out/util/electronGet')
    const downloadSpy = vi.spyOn(electronGet, 'downloadBuilderToolset').mockResolvedValue('/fake/dmgbuild-dir')
    const observed = []
    vi.spyOn(require('electron-builder'), 'build').mockImplementation(async ({ config }) => {
      observed.push({
        format: config.dmg?.format,
        customDmgbuild: process.env.CUSTOM_DMGBUILD_PATH,
        tool: process.env.YAK_DMGBUILD_TOOL,
      })
      await mkdir('.release/output', { recursive: true })
      const name = config.mac?.artifactName || config.win?.artifactName
      await writeFile(path.join('.release/output', name), 'installer-bytes')
    })

    const makeContext = async (target, bundleDir) => {
      const appDir = `.release/app-${target.id}`
      const resources = path.join(appDir, bundleDir)
      await mkdir(resources, { recursive: true })
      await writeFile(path.join(resources, 'app.asar'), 'asar-content')
      return {
        plan: candidate,
        target,
        signed: false,
        appDir,
        engineDir: `.release/engine-${target.id}`,
        paths: { app: appDir, resources },
        prepared: { asarSha256: sha256('asar-content') },
        receipt: { version: '1.4.9-beta13', sha256: 'd'.repeat(64) },
        config: makeConfig(candidate, target),
        macSigning: false,
        needsNotarize: false,
        auth: null,
        submissionId: null,
        timings: {},
        overallStartedAt: Date.now(),
        totalSteps: 3,
      }
    }

    vi.stubEnv('YAKIT_EDITION', '')
    vi.stubEnv('YAKIT_LEGACY', '')
    vi.stubEnv('CSC_IDENTITY_AUTO_DISCOVERY', '')
    vi.stubEnv('ELECTRON_BUILDER_COMPRESSION_LEVEL', undefined)
    vi.stubEnv('YAK_DMG_FORMAT', undefined)
    vi.stubEnv('CUSTOM_DMGBUILD_PATH', undefined)
    vi.stubEnv('YAK_DMGBUILD_TOOL', undefined)
    vi.stubEnv('GITLAB_CI', 'true')

    const macCtx = await makeContext(mac, 'Yakit.app/Contents/Resources')
    await finishFinalizedApp(macCtx)
    expect(downloadSpy).toHaveBeenCalledTimes(1)
    expect(observed[0]).toEqual({
      format: 'ULFO',
      customDmgbuild: guard,
      tool: path.join('/fake/dmgbuild-dir', 'dmgbuild'),
    })
    expect(process.env.CUSTOM_DMGBUILD_PATH).toBeUndefined()
    expect(process.env.YAK_DMGBUILD_TOOL).toBeUndefined()

    const winCtx = await makeContext(win, 'resources')
    await finishFinalizedApp(winCtx)
    expect(downloadSpy).toHaveBeenCalledTimes(1)
    expect(observed[1]).toEqual({
      format: undefined,
      customDmgbuild: undefined,
      tool: undefined,
    })

    vi.stubEnv('GITLAB_CI', '')
    await finishFinalizedApp(macCtx)
    expect(downloadSpy).toHaveBeenCalledTimes(1)
    expect(observed[2]).toEqual({
      format: undefined,
      customDmgbuild: undefined,
      tool: undefined,
    })
  } finally {
    process.chdir(previousCwd)
    await rm(dir, { recursive: true, force: true })
  }
})
