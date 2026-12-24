import { access, chmod, constants, cp, mkdir, mkdtemp, rename, rm, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { artifactName, assertPlan, products, readJson, targetFromEnv, writeJson } from './model.mjs'
import { archive, extract, hashFile, run } from './io.mjs'
import {
  downloadEngine,
  injectEngine,
  notarizeApp,
  parseCodesigningIdentity,
  signMacEngine,
  stapleNotarization,
  submitNotarization,
  verifyEngineVersion,
  verifyPresignedMacEngine,
  waitNotarization,
  zipAppForNotarization,
} from './engine.mjs'
import { buildGitLabDmg } from './dmg.mjs'
import { setVersion } from './prepare.mjs'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const BANNER = '='.repeat(80)
const elapsedSec = (startedAt) => Math.max(0, Math.round((Date.now() - startedAt) / 1000))

function beginStep(step, total, label, title) {
  console.log(`\n${BANNER}`)
  console.log(`>>> [STEP ${step}/${total}] [${label}] ${title}`)
  return Date.now()
}

function endStep(step, total, startedAt, timings, key) {
  const dur = elapsedSec(startedAt)
  if (timings && key) timings[key] = dur
  console.log(`[OK] [STEP ${step}/${total}] DONE (${dur}s)`)
  return dur
}

function failStep(step, total, startedAt) {
  console.log(`[FAIL] [STEP ${step}/${total}] (${elapsedSec(startedAt)}s)`)
}

function printStepSummary(label, timings, totalSec) {
  const parts = Object.entries(timings).map(([key, value]) => `${key}=${value}s`)
  parts.push(`TOTAL=${totalSec}s`)
  console.log(`\n[SUMMARY] ${label}: ${parts.join(' | ')}`)
}

async function runEngineVerify(binaryPath) {
  const startedAt = Date.now()
  let stdout
  try {
    stdout = await run(process.execPath, ['scripts/engine-startup/verify-real-engine.cjs', path.resolve(binaryPath)], {
      timeout: 180000,
      capture: true,
    })
  } catch (error) {
    if (error.stdout) console.error(error.stdout)
    if (error.stderr) console.error(error.stderr)
    throw error
  }
  const dur = elapsedSec(startedAt)
  try {
    const parsed = typeof stdout === 'string' && stdout.trim() ? JSON.parse(stdout) : null
    const first = parsed?.results?.[0]
    if (first) {
      const auth = Array.isArray(first.auth) ? first.auth : []
      const passed = auth.filter((entry) =>
        entry.credential === 'correct' ? entry.code === 0 : entry.code !== 0,
      ).length
      const sha = typeof first.sha256 === 'string' ? first.sha256.slice(0, 16) : 'n/a'
      console.log(
        `[ENGINE VERIFY OK] ${path.basename(binaryPath)} (sha256=${sha}, auth=${passed}/${auth.length} passed, ${dur}s)`,
      )
      return
    }
  } catch {}
  console.log(`[ENGINE VERIFY OK] ${path.basename(binaryPath)} (${dur}s)`)
}

export function makeConfig(plan, target) {
  process.env.YAKIT_EDITION = target.edition
  process.env.YAKIT_LEGACY = String(target.legacy)
  process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false'
  const configFile = require.resolve('../../packageScript/electron-builder.config.js')
  delete require.cache[configFile]
  const base = require(configFile)
  const platformKey = { win32: 'win', darwin: 'mac', linux: 'linux' }[target.platform]
  const config = {
    ...base,
    electronVersion: target.electronVersion,
    directories: { ...base.directories, output: '.release/output' },
    files: [...base.files, '!.release{,/**/*}'],
    extraFiles: base.extraFiles.filter((file) => !file.to.startsWith('bins/engine-')),
    beforePack: async () => validatePrebuilt(plan, target),
    afterSign: null,
    publish: null,
    [platformKey]: {
      ...base[platformKey],
      extraFiles: [
        {
          from: `bins/flag.${target.platform === 'win32' ? 'windows' : target.platform}.txt`,
          to: `bins/flag.${target.platform === 'win32' ? 'windows' : target.platform}.txt`,
        },
        ...(target.platform === 'darwin' ? [] : [{ from: 'LICENSE.md', to: 'LICENSE.md' }]),
      ],
      artifactName: artifactName(plan, target),
    },
  }
  if (process.env.ELECTRON_DIST) config.electronDist = process.env.ELECTRON_DIST
  // Final signing is explicit: prepackaged skips beforePack, afterPack and app signing.
  if (target.platform === 'darwin') {
    config.mac.identity = null
    config.mac.notarize = false
  }
  if (target.platform === 'win32') {
    // Windows installers are signed once externally via AzureSignTool; skip electron-builder's
    // internal signtool pass while keeping rcedit icon and metadata editing enabled.
    config.win.signExecutable = false
  }
  return config
}

export async function validatePrebuilt(plan, target) {
  const { validateRendererArtifacts } = await import('../build-electron.mjs')
  await validateRendererArtifacts()
  await stat('bins/scripts/google-chrome-plugin.zip')
  const info = await readJson('dist/electron/build-info.json')
  if (info.mode !== 'production' || info.version !== plan.version) throw new Error('Stale Electron build metadata')
  for (const file of ['main/index.js', 'preload/main.js', 'preload/engine-link.js', 'preload/screenshots.js']) {
    if ((await hashFile(path.join('dist/electron', file))) !== info.hashes[file])
      throw new Error(`Stale Electron entry: ${file}`)
  }
  if (['win32', 'darwin'].includes(target.platform)) {
    const suffix = target.platform === 'win32' ? '-msvc' : ''
    await stat(`dist/electron/resources/screenshots/node-screenshots.${target.platform}-${target.arch}${suffix}.node`)
  }
}

export function appPaths(plan, target, directory = '.release/app') {
  const product = products[target.edition]
  const app = target.platform === 'darwin' ? path.join(directory, `${product.name}.app`) : directory
  const contents = target.platform === 'darwin' ? path.join(app, 'Contents') : app
  return {
    app,
    contents,
    resources: path.join(contents, target.platform === 'darwin' ? 'Resources' : 'resources'),
  }
}

// Successive editions in one process reuse the same app.asar path.
function clearAsarCache() {
  require('@electron/asar').uncacheAll?.()
}

export function preparePackage(plan, target) {
  return prepareApplication(plan, target).finally(clearAsarCache)
}

async function prepareApplication(plan, target) {
  assertPlan(plan)
  await setVersion(plan.version)
  const { build, Platform, Arch } = require('electron-builder')
  const platform = { win32: Platform.WINDOWS, linux: Platform.LINUX, darwin: Platform.MAC }[target.platform]
  const config = makeConfig(plan, target)
  await build({ targets: platform.createTarget(['dir'], Arch[target.arch]), config, publish: 'never' })
  const outputName =
    target.platform === 'darwin'
      ? `mac${target.arch === 'arm64' ? '-arm64' : ''}`
      : `${target.platform === 'win32' ? 'win' : 'linux'}${target.arch === 'arm64' ? '-arm64' : ''}-unpacked`
  await rm('.release/app', { recursive: true, force: true })
  await rename(path.join(config.directories.output, outputName), '.release/app')
  const paths = appPaths(plan, target)
  const { extractFile } = require('@electron/asar')
  const appManifest = JSON.parse(extractFile(path.join(paths.resources, 'app.asar'), 'package.json').toString())
  if (appManifest.version !== plan.version) throw new Error('Preassembled application version differs')
  for (const file of [
    appManifest.main,
    'dist/electron/preload/main.js',
    'dist/electron/preload/engine-link.js',
    'app/renderer/pages/main/index.html',
    'app/renderer/pages/link/engine-link.html',
    'app/renderer/pages/link/theme.css',
  ]) {
    if (!extractFile(path.join(paths.resources, 'app.asar'), path.normalize(file)).length)
      throw new Error(`Missing packaged runtime entry: ${file}`)
  }
  await writeJson('.release/app/prepared.json', {
    schema: 1,
    sha: plan.sha,
    version: plan.version,
    target: target.id,
    asarSha256: await hashFile(path.join(paths.resources, 'app.asar')),
  })
  const file = `.release/${target.id}.tgz`
  await archive('.release/app', file)
  const descriptor = { target: target.id, sha: plan.sha, version: plan.version, sha256: await hashFile(file) }
  await writeJson(`.release/prepared-${target.id}.json`, descriptor)
  return descriptor
}

export async function restorePackage(plan, target, { appDir = '.release/app' } = {}) {
  const descriptor = plan.prepared?.find((item) => item.target === target.id)
  if (!descriptor || (await hashFile(`.release/${target.id}.tgz`)) !== descriptor.sha256)
    throw new Error('Prepared archive checksum mismatch')
  await extract(`.release/${target.id}.tgz`, appDir)
}

// @electron/osx-sign runs codesign once per file. Retrying signAsync would re-sign the whole app.
export async function signMacApp(options) {
  const { signAsync } = require('@electron/osx-sign')
  const bin = path.join(root, 'scripts/release/mac-sign-bin')
  await access(path.join(bin, 'codesign'), constants.X_OK)
  const originalPath = process.env.PATH
  process.env.PATH = `${bin}${path.delimiter}${originalPath}`
  try {
    await signAsync(options)
  } finally {
    process.env.PATH = originalPath
  }
}

export function finalizePackage(plan, target, options = {}) {
  return buildInstaller(plan, target, options).finally(clearAsarCache)
}

async function cleanupMacSigning(keychain, certFile, signingSucceeded) {
  const results = await Promise.allSettled([
    run('security', ['delete-keychain', keychain]),
    rm(certFile, { force: true }),
  ])
  const errors = results.filter((result) => result.status === 'rejected').map((result) => result.reason)
  if (!signingSucceeded) {
    // Preserve the original failure while reporting any credentials that may remain.
    for (const error of errors) console.warn('macOS signing cleanup failed:', error)
  } else if (errors.length === 1) {
    throw errors[0]
  } else if (errors.length > 1) {
    throw new AggregateError(errors, 'macOS signing cleanup failed')
  }
}

export async function prepareSignedApp(
  plan,
  target,
  {
    signed = true,
    appDir = '.release/app',
    engineDir = '.release/engine',
    deferNotarizeWait = false,
    acquireUplinkLock,
  } = {},
) {
  assertPlan(plan)
  await setVersion(plan.version)
  const paths = appPaths(plan, target, appDir)
  const preparedPath = path.join(appDir, 'prepared.json')
  const prepared = await readJson(preparedPath)
  if (prepared.sha !== plan.sha || prepared.version !== plan.version || prepared.target !== target.id)
    throw new Error('Prepared application identity differs')
  if ((await hashFile(path.join(paths.resources, 'app.asar'))) !== prepared.asarSha256)
    throw new Error('Prepared app.asar changed')
  await rm(preparedPath)

  const macSigning = signed && target.platform === 'darwin'
  const needsNotarize = macSigning && !target.legacy
  const totalSteps = needsNotarize ? 6 : macSigning ? 4 : 3
  const label = target.id
  const overallStartedAt = Date.now()
  const timings = {}

  let stepStart = beginStep(1, totalSteps, label, 'Download & verify engine')
  let engine
  try {
    engine = await downloadEngine(target, process.env.ENGINE_VERSION, engineDir)
    await verifyEngineVersion(engine)
    endStep(1, totalSteps, stepStart, timings, 'STEP1')
  } catch (error) {
    failStep(1, totalSteps, stepStart)
    throw error
  }

  const keychain = process.env.MAC_SIGN_KEYCHAIN || 'build.keychain'
  const certFile = process.env.MAC_SIGN_CERT_FILE || 'cert.p12'
  stepStart = beginStep(2, totalSteps, label, macSigning ? 'Import cert & sign engine / app' : 'Inject & verify engine')
  let receipt
  let signingSucceeded = false
  try {
    if (macSigning) {
      for (const name of ['APPLE_ID', 'APPLE_TEAM_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'CERT_BASE64', 'CERT_PASSWORD']) {
        if (!process.env[name]) throw new Error(`Missing signing credential: ${name}`)
      }
      await run('bash', ['packageScript/script/signature.sh', 'build'])
    }
    try {
      let identity
      if (macSigning) {
        const identities = await run('security', ['find-identity', '-v', '-p', 'codesigning', keychain], {
          capture: true,
        })
        const parsedIdentity = parseCodesigningIdentity(identities, process.env.APPLE_TEAM_ID)
        if (!parsedIdentity) throw new Error('No Apple signing identity matched the configured team')
        identity = parsedIdentity.identity
        const certFingerprint = parsedIdentity.certFingerprint
        if (engine.presigned === true) {
          const check = await verifyPresignedMacEngine(engine.binary, {
            teamId: process.env.APPLE_TEAM_ID,
            certFingerprint,
            expectedIdentifier: path.basename(engine.binary),
            signedMeta: engine.signedMeta,
          })
          if (check.ok) {
            console.log(
              `[MAC SIGN] Verified pre-signed engine ${path.basename(engine.binary)} (team=${process.env.APPLE_TEAM_ID}, fp=${(certFingerprint || 'n/a').slice(0, 8)}...) -> Skipping re-sign`,
            )
          } else {
            console.log(`[MAC SIGN] Pre-signed engine check failed (${check.reason}) -> Re-signing fresh`)
            await signMacEngine(engine, identity, keychain, { identifier: path.basename(engine.binary) })
          }
        } else {
          await signMacEngine(engine, identity, keychain)
        }
      }
      receipt = await injectEngine(engine, paths.contents, target)
      // Exercise the selected engine on the target's native runner before shipping it.
      await runEngineVerify(engine.binary)
      if (macSigning) {
        const appSignStarted = Date.now()
        console.log(
          `[MAC SIGN] Signing ${path.basename(paths.app)} (arch=${target.arch}, electron=${target.electronVersion}) ...`,
        )
        await signMacApp({
          app: path.resolve(paths.app),
          identity,
          keychain,
          platform: 'darwin',
          arch: target.arch,
          version: target.electronVersion,
          gatekeeperAssess: false,
          optionsForFile: () => ({
            hardenedRuntime: true,
            entitlements: path.resolve('packageScript/plist/entitlements.mac.plist'),
          }),
        })
        console.log(`[MAC SIGN] ${path.basename(paths.app)} -> Signed (${elapsedSec(appSignStarted)}s)`)
        signingSucceeded = true
      }
    } finally {
      if (macSigning) await cleanupMacSigning(keychain, certFile, signingSucceeded)
    }
    endStep(2, totalSteps, stepStart, timings, 'STEP2')
  } catch (error) {
    failStep(2, totalSteps, stepStart)
    throw error
  }

  const config = makeConfig(plan, target)
  const auth = macSigning
    ? {
        appBundleId: config.appId,
        appleId: process.env.APPLE_ID,
        appleIdPassword: process.env.APPLE_APP_SPECIFIC_PASSWORD,
        teamId: process.env.APPLE_TEAM_ID,
      }
    : null

  let submissionId = null
  if (needsNotarize && deferNotarizeWait) {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'yak-notarize-'))
    const zipPath = path.join(tempDir, `${path.basename(paths.app)}.zip`)
    try {
      stepStart = beginStep(3, totalSteps, label, 'Archive .app for notarization')
      try {
        await zipAppForNotarization(path.resolve(paths.app), zipPath)
        endStep(3, totalSteps, stepStart, timings, 'STEP3')
      } catch (error) {
        failStep(3, totalSteps, stepStart)
        throw error
      }

      stepStart = beginStep(4, totalSteps, label, 'Acquire uplink lock & submit to Apple')
      try {
        const result = await submitNotarization(zipPath, auth, {
          acquireLock: acquireUplinkLock,
          label,
        })
        submissionId = result.submissionId
        endStep(4, totalSteps, stepStart, timings, 'STEP4')
      } catch (error) {
        failStep(4, totalSteps, stepStart)
        throw error
      }
    } finally {
      await rm(tempDir, { recursive: true, force: true })
    }
  }

  return {
    plan,
    target,
    signed,
    appDir,
    engineDir,
    paths,
    prepared,
    receipt,
    config,
    macSigning,
    needsNotarize,
    auth,
    submissionId,
    timings,
    overallStartedAt,
    totalSteps,
  }
}

export async function finishFinalizedApp(context, { acquireUplinkLock, notarizationAlreadyAccepted = false } = {}) {
  const { plan, target, signed, paths, prepared, receipt, config, macSigning, needsNotarize, auth, timings } = context
  const { overallStartedAt, totalSteps } = context
  const label = target.id
  try {
    if (macSigning) {
      if (needsNotarize) {
        if (notarizationAlreadyAccepted) {
          const stepStart = beginStep(5, totalSteps, label, 'Staple ticket & verify signature')
          try {
            await stapleNotarization(path.resolve(paths.app))
            const verifyStart = Date.now()
            await run('codesign', ['--verify', '--deep', '--strict', path.resolve(paths.app)])
            console.log(`[MAC VERIFY] codesign --verify --deep --strict -> Passed (${elapsedSec(verifyStart)}s)`)
            endStep(5, totalSteps, stepStart, timings, 'STEP5')
          } catch (error) {
            failStep(5, totalSteps, stepStart)
            throw error
          }
        } else if (context.submissionId) {
          let stepStart = beginStep(4, totalSteps, label, 'Wait for Apple notarization')
          try {
            await waitNotarization(context.submissionId, auth, { label })
            endStep(4, totalSteps, stepStart, timings, 'STEP4')
          } catch (error) {
            failStep(4, totalSteps, stepStart)
            throw error
          }
          stepStart = beginStep(5, totalSteps, label, 'Staple ticket & verify signature')
          try {
            await stapleNotarization(path.resolve(paths.app))
            const verifyStart = Date.now()
            await run('codesign', ['--verify', '--deep', '--strict', path.resolve(paths.app)])
            console.log(`[MAC VERIFY] codesign --verify --deep --strict -> Passed (${elapsedSec(verifyStart)}s)`)
            endStep(5, totalSteps, stepStart, timings, 'STEP5')
          } catch (error) {
            failStep(5, totalSteps, stepStart)
            throw error
          }
        } else {
          const stepStart = beginStep(3, totalSteps, label, 'Notarize, staple & verify signature')
          try {
            await notarizeApp(path.resolve(paths.app), auth, {
              acquireLock: acquireUplinkLock,
              label,
            })
            const verifyStart = Date.now()
            await run('codesign', ['--verify', '--deep', '--strict', path.resolve(paths.app)])
            console.log(`[MAC VERIFY] codesign --verify --deep --strict -> Passed (${elapsedSec(verifyStart)}s)`)
            endStep(3, totalSteps, stepStart, timings, 'STEP3_5')
          } catch (error) {
            failStep(3, totalSteps, stepStart)
            throw error
          }
        }
      } else {
        const stepStart = beginStep(3, totalSteps, label, 'Verify macOS signature')
        try {
          const verifyStart = Date.now()
          await run('codesign', ['--verify', '--deep', '--strict', path.resolve(paths.app)])
          console.log(`[MAC VERIFY] codesign --verify --deep --strict -> Passed (${elapsedSec(verifyStart)}s)`)
          endStep(3, totalSteps, stepStart, timings, 'STEP3')
        } catch (error) {
          failStep(3, totalSteps, stepStart)
          throw error
        }
      }
    }

    const buildStep = totalSteps
    const stepStart = beginStep(buildStep, totalSteps, label, `Build installer (${target.platform})`)
    let output
    try {
      const { build, Platform, Arch } = require('electron-builder')
      const platform = { win32: Platform.WINDOWS, linux: Platform.LINUX, darwin: Platform.MAC }[target.platform]
      const format = { win32: 'nsis', linux: 'AppImage', darwin: 'dmg' }[target.platform]
      // Scope the 7-Zip compression level to Windows. DMG format is selected independently.
      const prevCompressionLevel = process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL
      const overrideWinCompression = target.platform === 'win32' && prevCompressionLevel == null
      if (overrideWinCompression) process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL = '5'
      try {
        const packageApp = (options) =>
          build({
            targets: platform.createTarget([format], Arch[target.arch]),
            config: options,
            prepackaged: path.resolve(paths.app),
            publish: 'never',
          })
        if (target.platform === 'darwin' && process.env.GITLAB_CI === 'true') {
          await buildGitLabDmg(config, packageApp)
        } else {
          await packageApp(config)
        }
      } finally {
        if (overrideWinCompression) delete process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL
      }
      output = path.join('.release/output', artifactName(plan, target))
      if ((await stat(output)).size === 0) throw new Error('Empty installer')
      if ((await hashFile(path.join(paths.resources, 'app.asar'))) !== prepared.asarSha256)
        throw new Error('Finalization rebuilt app.asar')
      // Keep the EE Linux legacy self-extracting installers supported by the existing release.
      if (target.edition === 'yakitEE' && target.platform === 'linux' && target.legacy) {
        const folder = path.resolve('.release/run', path.basename(output, '.AppImage'))
        await mkdir(folder, { recursive: true })
        await cp(output, path.join(folder, path.basename(output)))
        await cp('packageScript/script/uos-legacy-arm.sh', path.join(folder, 'uos-legacy-arm.sh'))
        await chmod(path.join(folder, path.basename(output)), 0o755)
        await chmod(path.join(folder, 'uos-legacy-arm.sh'), 0o755)
        await run('makeself', [
          '--gzip',
          folder,
          `${output.slice(0, -9)}.run`,
          path.basename(folder),
          './uos-legacy-arm.sh',
        ])
      }
      await writeJson(`.release/result-${target.id}.json`, {
        target: target.id,
        sha: plan.sha,
        version: plan.version,
        engine: { ...receipt, binary: undefined },
        installer: path.basename(output),
        asarSha256: prepared.asarSha256,
        signed,
      })
      endStep(buildStep, totalSteps, stepStart, timings, `STEP${buildStep}`)
    } catch (error) {
      failStep(buildStep, totalSteps, stepStart)
      throw error
    }
    printStepSummary(label, timings, elapsedSec(overallStartedAt))
    return output
  } finally {
    clearAsarCache()
  }
}

async function buildInstaller(plan, target, options = {}) {
  const { signed = true, appDir = '.release/app', engineDir = '.release/engine', acquireUplinkLock } = options
  const context = await prepareSignedApp(plan, target, {
    signed,
    appDir,
    engineDir,
    deferNotarizeWait: false,
    acquireUplinkLock,
  })
  return finishFinalizedApp(context, { acquireUplinkLock })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  process.chdir(root)
  const plan = await readJson('.release/plan.json')
  const target = targetFromEnv(plan)
  const command = process.argv[2]
  if (command === 'prepare') await preparePackage(plan, target)
  else if (command === 'restore') await restorePackage(plan, target)
  else if (command === 'finalize')
    await finalizePackage(plan, target, { signed: process.env.RELEASE_UNSIGNED !== 'true' })
  else throw new Error('Usage: package.mjs prepare|restore|finalize')
}
