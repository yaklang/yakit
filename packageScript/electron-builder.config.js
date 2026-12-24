// app 信息配置
let appInfoOption = null
let files = null
// 需要固定包含在构建包中的文件（不受 files 选项的影响）
let fixedFile = ['app/assets/yakitlogo.png', 'app/assets/导入模板.xlsx']

// 各平台图标配置
let macIcon = null
let linuxIcon = null
let winIcon = null
let nsisInstallerIcon = null
let nsisUninstallerIcon = null

// 生成构建包的自定义配置
const platform = process.env.YAKIT_EDITION
/**
 * @synchronize [IDENTIFIER_NAME]
 * 注意：case的选项必须全局保持一致。
 * 修改选项值时，请务必同步修改另外几处。
 */
switch (platform) {
  case 'yakitEE':
    appInfoOption = {
      appId: 'io.yaklang.enpritrace',
      extraMetadata: { name: 'enpritrace' },
      productName: 'EnpriTrace',
      copyright: 'Copyright © 2021 v1ll4n',
    }
    files = ['!app/assets/**/*', 'app/assets/yakit-close.png', 'app/assets/yakiteelogo*', ...fixedFile]
    macIcon = 'app/assets/yakiteelogo.icns'
    linuxIcon = 'app/assets/yakiteelogo.icns'
    winIcon = 'app/assets/yakiteelogo.ico'
    nsisInstallerIcon = 'app/assets/yakiteelogo.ico'
    nsisUninstallerIcon = 'app/assets/yakiteelogo.ico'
    break
  case 'yakitSE':
    appInfoOption = {
      appId: 'io.yaklang.enpritraceagent',
      extraMetadata: { name: 'enpritraceagent' },
      productName: 'EnpriTraceAgent',
      copyright: 'Copyright © 2021 v1ll4n',
    }
    files = ['!app/assets/**/*', 'app/assets/yakit-close.png', 'app/assets/yakitselogo*', ...fixedFile]
    macIcon = 'app/assets/yakitselogo.icns'
    linuxIcon = 'app/assets/yakitselogo.icns'
    winIcon = 'app/assets/yakitselogo.ico'
    nsisInstallerIcon = 'app/assets/yakitselogo.ico'
    nsisUninstallerIcon = 'app/assets/yakitselogo.ico'
    break
  case 'irify':
    appInfoOption = {
      appId: 'io.yaklang.irify',
      extraMetadata: { name: 'irify' },
      productName: 'IRify',
      copyright: 'Copyright © 2021 v1ll4n',
    }
    files = ['!app/assets/**/*', 'app/assets/irify-close.png', 'app/assets/yakitsslogo*', ...fixedFile]
    macIcon = 'app/assets/yakitsslogo.icns'
    linuxIcon = 'app/assets/yakitsslogo.icns'
    winIcon = 'app/assets/yakitsslogo.ico'
    nsisInstallerIcon = 'app/assets/yakitsslogo.ico'
    nsisUninstallerIcon = 'app/assets/yakitsslogo.ico'
    break
  case 'irifyEE':
    appInfoOption = {
      appId: 'io.yaklang.irifyee',
      extraMetadata: { name: 'irifyee' },
      productName: 'IRifyEnpriTrace',
      copyright: 'Copyright © 2021 v1ll4n',
    }
    files = ['!app/assets/**/*', 'app/assets/irify-close.png', 'app/assets/yakitsslogo*', ...fixedFile]
    macIcon = 'app/assets/yakitsslogo.icns'
    linuxIcon = 'app/assets/yakitsslogo.icns'
    winIcon = 'app/assets/yakitsslogo.ico'
    nsisInstallerIcon = 'app/assets/yakitsslogo.ico'
    nsisUninstallerIcon = 'app/assets/yakitsslogo.ico'
    break
  case 'memfit':
    appInfoOption = {
      appId: 'io.yaklang.memfit',
      extraMetadata: { name: 'memfit' },
      productName: 'Memfit AI',
      copyright: 'Copyright © 2021 v1ll4n',
    }
    files = ['!app/assets/**/*', 'app/assets/memfit-close.png', 'app/assets/memfitlogo*', ...fixedFile]
    macIcon = 'app/assets/memfitlogo.icns'
    linuxIcon = 'app/assets/memfitlogo.icns'
    winIcon = 'app/assets/memfitlogo.ico'
    nsisInstallerIcon = 'app/assets/memfitlogo.ico'
    nsisUninstallerIcon = 'app/assets/memfitlogo.ico'
    break

  default:
    // yakit
    appInfoOption = {
      appId: 'io.yaklang.yakit',
      productName: 'Yakit',
      copyright: 'Copyright © 2024 yaklang.io',
    }
    files = [
      // 先排除整个目录（后面的规则可以“打破前面的排除”）
      '!app/assets/**/*',
      // 再单独放行 assets 目录下的yakit开头的文件
      'app/assets/yakit-close.png',
      'app/assets/yakitlogo*',
      ...fixedFile,
    ]
    macIcon = 'app/assets/yakitlogo.icns'
    linuxIcon = 'app/assets/yakitlogo.icns'
    winIcon = 'app/assets/yakitlogo.ico'
    nsisInstallerIcon = 'app/assets/yakitlogo.ico'
    nsisUninstallerIcon = 'app/assets/yakitlogo.ico'
    break
}

const configOption = {
  ...(appInfoOption || {}),
  /** @description extraFiles 可以在各自平台独立配置 */
  extraFiles: [
    { from: 'bins/scripts/auto-install-cert.zip', to: 'bins/scripts/auto-install-cert.zip' },
    { from: 'bins/scripts/start-engine.zip', to: 'bins/scripts/start-engine.zip' },
    { from: 'bins/scripts/google-chrome-plugin.zip', to: 'bins/scripts/google-chrome-plugin.zip' },
    { from: 'bins/flag.txt', to: 'bins/flag.txt' },
    { from: 'bins/engine-version.txt', to: 'bins/engine-version.txt' },
    { from: 'bins/engine-build-type.txt', to: 'bins/engine-build-type.txt' },
    {
      from: 'bins/resources',
      to: 'bins/resources',
      filter: ['**/*', '*.txt'],
    },
    {
      from: 'bins/database/',
      to: 'bins/database/',
      filter: ['**/*', '*.txt', '*.gzip', '!*.db'],
    },
    {
      from: 'report/template.zip',
      to: 'report/template.zip',
    },
    {
      from: 'report/risk-html.zip',
      to: 'report/risk-html.zip',
    },
  ],
  directories: {
    buildResources: 'resources',
    output: 'release/',
    app: '.',
  },
  files: [
    '**/*',
    '!.mimosa{,/**/*}',
    '!.omx{,/**/*}',
    '!.history{,/**/*}',
    '!app/main/**/*',
    'dist/electron/**/*',
    '!dist/.electron-*/**/*',
    '!dist/electron/**/*.map',
    '!dist/electron/metafile.json',
    '!tsconfig.electron.json',
    '!tsconfig.preload.json',
    '!e2e/**/*',
    '!reports/**/*',
    '!report/**/*',
    ...(files || []),
    '!bins/**/*',
    '!release/**/*',
    '!yak.exe',
    '!nul',
    '!.github/**/*',
    '!.agents/skills{,/**/*}',
    '!.zcode/plans{,/**/*}',
    '!.vscode{,/**/*}',
    '!AGENTS.md',
    '!docs{,/**/*}',
    '!bots{,/**/*}',
    '!packageScript{,/**/*}',
    '!multibuilder/**/*',
    '!scripts/**/*',
    '!buildutil/**/*',
    '!buildHooks/**/*',
    '!build/**/*',
    '!backups/**/*',
    '!app/renderer/src/**/*',
    '!app/renderer/vite-plugins/**/*',
    '!app/renderer/pages/.link-module-manifest.json',
    '!cli/*',
    '!**/*.p12',
    '!imgs/**/*',
    '!vitest.config.ts',
    '!package.json.pre-commit.bak',
    '!.npmrc',
    '!.lintstagedrc.json',
    '!.prettierignore',
    '!.prettierrc.js',
    '!prettier.config.js',
    '!ELECTRON_GUIDE.md',
    '!README*',
    '!node_modules/**/*.{md,markdown,d.ts,d.cts,d.mts,map}',
    '!node_modules/**/{test,tests,__tests__,docs,doc,example,examples,coverage}/**/*',
  ],
  compression: 'normal',
  electronLanguages: ['zh-CN', 'zh-TW', 'zh_CN', 'zh_TW', 'en-US', 'en'],
  asar: true,
  asarUnpack: ['dist/electron/resources/screenshots/*.node', 'dist/electron/resources/vendor/extVendor/**/*'],
  publish: [
    {
      provider: 'generic',
      url: 'https://yaklang.oss-cn-beijing.aliyuncs.com/yak/latest/',
    },
  ],
  mac: {
    // category: "public.app-category.developer-tools",
    compression: 'maximum',
    hardenedRuntime: true,
    gatekeeperAssess: false,
    entitlements: 'packageScript/plist/entitlements.mac.plist',
    entitlementsInherit: 'packageScript/plist/entitlements.mac.plist',
    target: [{ target: 'dmg', arch: ['x64', 'arm64'] }],
    icon: macIcon,
  },
  linux: {
    compression: 'normal',
    target: [{ target: 'AppImage', arch: ['x64', 'arm64'] }],
    icon: linuxIcon,
  },
  appImage: {
    // Static runtime (1.0.3) maps both normal/maximum to heavy zstd-15; use gzip for faster builds.
    compression: 'gzip',
  },
  win: {
    compression: 'normal',
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: winIcon,
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    deleteAppDataOnUninstall: true,
    allowToChangeInstallationDirectory: true,
    installerIcon: nsisInstallerIcon,
    uninstallerIcon: nsisUninstallerIcon,
    unicode: true,
    include: 'build/yakit_build.nsh',
    license: 'LICENSE.md',
    warningsAsErrors: false,
    createDesktopShortcut: false,
    createStartMenuShortcut: true,
    differentialPackage: false,
  },
  beforePack: 'packageScript/buildHook/before-pack.js',
  artifactBuildStarted: 'packageScript/buildHook/nsis-compression-progress.js',
  // 静态 AppImage runtime，无需目标系统安装 libfuse2（Kali / Ubuntu 24.04+ 等）
  toolsets: {
    appimage: '1.0.3',
  },
  releaseInfo: {
    releaseName: '${version}',
    releaseNotes: 'view github release: https://github.com/yaklang/yakit/releases',
  },
}

// extraFiles 是否配置-构建兼容旧平台的扩展文件
const isLegacy = process.env.YAKIT_LEGACY == 'true'
if (isLegacy) {
  configOption.extraFiles.push({
    from: 'bins/yakit-system-mode.txt',
    to: 'bins/yakit-system-mode.txt',
  })
}

// 内置引擎开关：off 时不打包引擎元数据；本地默认 off，CI 的打包 workflow 按 engine 输入设置 on
// （正式发版由 release-finalize 的 finalize 阶段注入引擎，不走 before-pack 的这个开关）
const builtinEngineMode = (process.env.YAKIT_BUILTIN_ENGINE || 'off').toLowerCase()
if (builtinEngineMode === 'off') {
  configOption.extraFiles = configOption.extraFiles.filter(
    (file) => file.to !== 'bins/engine-version.txt' && file.to !== 'bins/engine-build-type.txt',
  )
}

// 是否执行公证流程
const autoDiscoveryIdentity = process.env.CSC_IDENTITY_AUTO_DISCOVERY
if (autoDiscoveryIdentity == 'true') {
  /** 提取公证关键信息，判断是否有执行公证的环境 */
  const { APPLE_ID, APPLE_TEAM_ID, APPLE_APP_SPECIFIC_PASSWORD, CERT_BASE64, CERT_PASSWORD } = process.env
  if (APPLE_ID && APPLE_TEAM_ID && APPLE_APP_SPECIFIC_PASSWORD && CERT_BASE64 && CERT_PASSWORD) {
    configOption.afterSign = 'packageScript/buildHook/after-sign.js'
  }
}

module.exports = { ...configOption }
