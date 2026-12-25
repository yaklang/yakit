import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const guard = fileURLToPath(new URL('./dmg-guard.mjs', import.meta.url))

export function dmgBuildTimeoutSeconds() {
  const raw = process.env.YAK_DMGBUILD_TIMEOUT_SECONDS?.trim()
  const seconds = Number(raw || 120)
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 360) {
    throw new Error('[DMG] Expected an integer time limit between 1 and 360 seconds')
  }
  return seconds
}

// Match dmg-builder 26.15.3's pinned tool and use the same verified cache.
// Resolve before acquiring electron-builder's shared toolset lock.
async function vendorTool() {
  const { downloadBuilderToolset } = require('app-builder-lib/out/util/electronGet')
  const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
  const dir = await downloadBuilderToolset({
    releaseName: 'dmg-builder@1.2.5',
    filenameWithExt: `dmgbuild-bundle-${arch}-75c8a6c.tar.gz`,
    checksums: {
      'dmgbuild-bundle-arm64-75c8a6c.tar.gz': '793404d0c96687e27d5ee40a668d498c92e36a64d6c2906df511031adb33cbeb',
      'dmgbuild-bundle-x86_64-75c8a6c.tar.gz': '1664972f9cc2d6e8fce3b63e42cd30078aff602669c5856939c4519921200433',
    },
  })
  return path.join(dir, 'dmgbuild')
}

// dmg-builder reads the tool path before taking its lock, but copies process.env
// only after taking it. Keep both overrides alive for queued builds too.
let activeGuard
async function installGuard(resolveTool) {
  const tool = await resolveTool()
  const oldTool = process.env.YAK_DMGBUILD_TOOL
  const oldCustom = process.env.CUSTOM_DMGBUILD_PATH
  process.env.YAK_DMGBUILD_TOOL = tool
  process.env.CUSTOM_DMGBUILD_PATH = guard
  return () => {
    if (oldCustom == null) delete process.env.CUSTOM_DMGBUILD_PATH
    else process.env.CUSTOM_DMGBUILD_PATH = oldCustom
    if (oldTool == null) delete process.env.YAK_DMGBUILD_TOOL
    else process.env.YAK_DMGBUILD_TOOL = oldTool
  }
}

// This callback only wraps the DMG build. Signing, notarization and
// stapling have already completed and must not be repeated on a lock timeout.
export async function buildGitLabDmg(config, build, resolveTool = vendorTool) {
  const format = process.env.YAK_DMG_FORMAT || 'ULFO'
  if (!['ULFO', 'UDBZ', 'UDZO'].includes(format)) throw new Error('Unsupported YAK_DMG_FORMAT')
  const settings = { ...config, dmg: { ...config.dmg, format } }
  if (!activeGuard && process.env.CUSTOM_DMGBUILD_PATH?.trim()) return build(settings)

  const budget = dmgBuildTimeoutSeconds()
  activeGuard ??= { users: 0, ready: installGuard(resolveTool) }
  const scope = activeGuard
  scope.users++
  let restore
  try {
    restore = await scope.ready
    console.log(`[DMG] format=${format} guard=${budget}s`)
    return await build(settings)
  } finally {
    if (--scope.users === 0) {
      activeGuard = undefined
      restore?.()
    }
  }
}
