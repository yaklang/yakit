const packageJson = require('../../package.json')
const writeEngineBuildTypeFile = require('./write-engine-build-type')
const {
  resolveEngineMode,
  resolveEngineFormat,
  enginePayloadFor,
  engineSha256For,
  assertEngineArchive,
} = require('./enginePackaging')

const ENGINE_MODE = resolveEngineMode()
const ENGINE_FORMAT = resolveEngineFormat()
const withBuiltinEngine = ENGINE_MODE === 'on'

module.exports = async function (context) {
  const { prepareElectronPack } = await import('../../scripts/build-electron.mjs')
  await prepareElectronPack(context)

  const isLegacy = process.env.YAKIT_LEGACY == 'true'

  const archMap = {
    1: 'x64',
    3: 'arm64',
  }
  const arch = archMap[context.arch]
  const enginePayload = enginePayloadFor(context.electronPlatformName, arch, ENGINE_FORMAT)
  const engineSha256 = context.electronPlatformName === 'darwin' ? engineSha256For(enginePayload.source) : ''
  assertEngineArchive(enginePayload.source, { withBuiltinEngine })
  assertEngineArchive(engineSha256, { withBuiltinEngine })

  if (withBuiltinEngine) {
    writeEngineBuildTypeFile({
      platform: context.electronPlatformName,
      arch,
      isLegacy,
    })
  }

  const baseInfo = context.packager.appInfo
  let productVersion = packageJson.version || baseInfo.version
  // CE
  if (productVersion.endsWith('-ce')) {
    productVersion = productVersion.replace('-ce', '')
  }
  // EE
  if (productVersion.endsWith('-ee')) {
    productVersion = productVersion.replace('-ee', '')
  }

  const productName = baseInfo.productName

  const artifactName = productName === 'Memfit AI' ? 'MemfitAI' : productName

  /** win32 */
  const win32Config = context.electronPlatformName === 'win32' ? context.packager.config.win : null
  if (win32Config) {
    const win32ExtraFiles = [
      {
        from: 'bins/flag.windows.txt',
        to: 'bins/flag.windows.txt',
      },
      {
        from: 'LICENSE.md',
        to: 'LICENSE.md',
      },
    ]
    if (withBuiltinEngine) {
      win32ExtraFiles.push({
        from: enginePayload.source,
        to: enginePayload.destination,
      })
    }
    win32Config.extraFiles = win32ExtraFiles
    win32Config.artifactName = `${artifactName}-${productVersion}-windows${isLegacy ? '-legacy' : ''}-amd64.${'${ext}'}`
    context.packager.config.win = win32Config
  }

  /**linux */
  /** 1:x64 3:arm64 */
  const linuxConfig = context.electronPlatformName === 'linux' ? context.packager.config.linux : null
  if (linuxConfig) {
    const linuxExtraFiles = [
      {
        from: 'bins/flag.linux.txt',
        to: 'bins/flag.linux.txt',
      },
      {
        from: 'LICENSE.md',
        to: 'LICENSE.md',
      },
    ]
    if (withBuiltinEngine) {
      linuxExtraFiles.push({
        from: enginePayload.source,
        to: enginePayload.destination,
      })
    }
    switch (arch) {
      case 'arm64':
        linuxConfig.artifactName = `${artifactName}-${productVersion}-linux${
          isLegacy ? '-legacy' : ''
        }-arm64.${'${ext}'}`
        linuxConfig.extraFiles = linuxExtraFiles
        break
      case 'x64':
        linuxConfig.artifactName = `${artifactName}-${productVersion}-linux${
          isLegacy ? '-legacy' : ''
        }-amd64.${'${ext}'}`
        linuxConfig.extraFiles = linuxExtraFiles
        break

      default:
        break
    }
    context.packager.config.linux = linuxConfig
  }

  /**mac */
  /** 1:x64 3:arm64 */
  const macConfig = context.electronPlatformName === 'darwin' ? context.packager.config.mac : null
  if (macConfig) {
    const darwinExtraFiles = [
      {
        from: 'bins/flag.darwin.txt',
        to: 'bins/flag.darwin.txt',
      },
    ]
    if (withBuiltinEngine) {
      darwinExtraFiles.push({
        from: enginePayload.source,
        to: enginePayload.destination,
      })
      darwinExtraFiles.push({
        from: engineSha256,
        to: 'bins/engine-sha256.txt',
      })
    }
    macConfig.artifactName = `${artifactName}-${productVersion}-darwin${
      isLegacy ? '-legacy' : ''
    }-${'${arch}'}.${'${ext}'}`
    switch (arch) {
      case 'arm64':
        macConfig.extraFiles = darwinExtraFiles
        break
      case 'x64':
        macConfig.extraFiles = darwinExtraFiles
        break

      default:
        break
    }
    context.packager.config.mac = macConfig
  }
}
