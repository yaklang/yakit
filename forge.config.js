const fs = require('node:fs')
const path = require('node:path')
const { FusesPlugin } = require('@electron-forge/plugin-fuses')
const { FuseV1Options, FuseVersion } = require('@electron/fuses')

// 根据环境变量选择产品配置
const platform = process.env.PLATFORM

// 定义不同产品的配置映射
const productConfigs = {
  irify: {
    name: 'IRify',
    productName: 'IRify',
    copyright: 'Copyright © 2021 v1ll4n',
    icon: 'app/assets/yakitsslogo',
    rpmIcon: 'app/assets/yakitsslogo.ico',
    ignore: [/^\/app\/assets\/(?!irify-close\.png$|yakitsslogo.*|yakitlogo\.png$|导入模板\.xlsx$).*$/],
    version: '1.2.2-alpha.424',
  },
  memfit: {
    name: 'MemfitAI',
    productName: 'Memfit AI',
    copyright: 'Copyright © 2021 v1ll4n',
    icon: 'app/assets/memfitlogo',
    rpmIcon: 'app/assets/memfitlogo.ico',
    ignore: [/^\/app\/assets\/(?!memfit-close\.png$|memfitlogo.*|yakitlogo\.png$|导入模板\.xlsx$).*$/],
    version: '1.1.1-alpha.1204',
  },
}

const current = productConfigs[platform]

if (!current) {
  throw new Error(
    `[forge] 未设置有效的 PLATFORM="${platform || ''}"，可选值: ${Object.keys(productConfigs).join(' | ')}`,
  )
}

// packagerConfig 基础配置
const packagerConfig = {
  asar: true,
  // 应用名称
  name: current.name,
  appCopyright: current.copyright,
  // rpm 的 Version 取自根 package.json，这里需要与其保持一致
  appVersion: current.version,
  // 应用图标路径 不带扩展名，Forge 会自动查找 .icns/.ico/.png
  icon: current.icon,
  ignore: [
    ...(current.ignore || []),
    // ========= 忽略其他不需要的文件夹 =========
    /^\/\.github/,
    /^\/multibuilder/,
    /^\/scripts/,
    /^\/buildutil/,
    /^\/buildHooks/,
    /^\/build/,
    /^\/backups/,
    /^\/app\/renderer\/src/,
    /^\/app\/renderer\/vite-plugins/,
    // 新基线主进程入口为 dist/electron/main/index.js，打包前需先构建 dist/electron
    /^\/app\/main/,
    /^\/cli/,
    /^\/packageScript/,
    /^\/e2e/,
    // bins 不进 asar；auto-install-cert.zip 由 packageAfterCopy hook 单独放到应用根目录
    /^\/bins(\/|$)/,
    // report 不进 asar，由 packageAfterCopy hook 放到应用根目录
    /^\/report/,
    /^\/release/,
    // ========= 构建产物排除 =========
    /^\/dist\/electron\/.*\.map$/,
    /^\/dist\/electron\/metafile\.json$/,
    /^\/app\/renderer\/pages\/\.link-module-manifest\.json$/,
    // ========= 文件类型排除 =========
    /\.p12$/,
    /^\/imgs/,
    /\.gitignore$/,
    /^\/yak\.exe$/,
    /^\/nul$/,
    /^\/\.npmrc$/,
    /^\/\.lintstagedrc\.json$/,
    /^\/\.prettierignore$/,
    /^\/\.prettierrc\.js$/,
    /^\/\.agents/,
    /^\/\.zcode/,
    /^\/\.vscode/,
    /^\/\.history/,
    /^\/AGENTS\.md$/,
    /^\/docs/,
    /^\/bots/,
    /vitest\.config\.ts$/,
    /electron-builder\.yaml$/,
    /forge\.config\.js$/,
    /LICENSE\.md$/,
    /package\.json\.pre-commit\.bak$/,
    /prettier\.config\.js$/,
    /ELECTRON_GUIDE\.md$/,
    /^\/README.*/,
  ],
  // sw_64 不在 @electron/packager 的官方 arch 白名单内。
  // 存在 download.mirrorOptions 时 packager 会按自定义 Electron 构建处理，
  // 跳过 arch/platform 组合校验；zip 仍优先从 electronZipDir 读取，不会真正下载。
  download: { mirrorOptions: {} },
  // 指向你本地 electron zip 所在文件夹（zip 需命名为 electron-v<package.json中的electron版本>-linux-sw_64.zip）
  electronZipDir: '/root/electron-cache',
}

/**
 * 运行时资源需要随包发布：
 * - report/：报告模板，主进程通过 loadExtraFilePath('report') 读取
 * - bins/scripts/auto-install-cert.zip：MITM 证书手动安装脚本
 * packageAfterCopy 的 buildPath 是 <staging>/resources/app，写到 ../.. 即应用根目录，
 * 此时 asar 尚未生成，不会被卷进 app.asar。
 */
const BINS_EXTRA_FILES = ['bins/scripts/auto-install-cert.zip']

const copyRuntimeAssets = async (_forgeConfig, buildPath) => {
  const appRoot = path.resolve(buildPath, '../..')

  const reportDir = path.join(__dirname, 'report')
  if (!fs.existsSync(reportDir)) {
    throw new Error(`[forge] 未找到报告模板目录: ${reportDir}`)
  }
  fs.cpSync(reportDir, path.join(appRoot, 'report'), { recursive: true })

  for (const relativePath of BINS_EXTRA_FILES) {
    const source = path.join(__dirname, relativePath)
    if (!fs.existsSync(source)) {
      throw new Error(`[forge] 未找到运行时资源: ${source}`)
    }
    const target = path.join(appRoot, relativePath)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(source, target)
  }
}

module.exports = {
  // 控制打包行为的配置
  packagerConfig,
  rebuildConfig: {},
  hooks: {
    packageAfterCopy: copyRuntimeAssets,
  },
  // 定义安装程序生成器
  makers: [
    // Linux RPM 包（适配申威统信服务器版）
    // 目标架构由 electron-forge make --arch=sw_64 决定（不传则用构建机 host arch）
    {
      name: '@electron-forge/maker-rpm',
      config: {
        options: {
          name: current.name,
          // /usr/bin/<name> 软链默认取包内 package.json 的 name，
          // 显式指定避免 package.json name 与可执行文件名（packagerConfig.name）不一致时打包失败
          bin: current.name,
          productName: current.productName,
          icon: current.rpmIcon,
          maintainer: 'v1ll4n',
          homepage: 'https://yaklang.io',
        },
      },
    },
  ],
  // 集成额外功能插件
  plugins: [
    {
      name: '@electron-forge/plugin-auto-unpack-natives',
      config: {},
    },
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
}
