import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import type { Plugin, PluginOption, UserConfig } from 'vite'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import { iconManifestPath, isRuntimeSourcePath } from '../../../../scripts/icon-migration/source-manifest.mjs'
import { yakitUiIconsPurePlugin } from '../../vite-plugins/yakitUiIconsPurePlugin.mjs'
import { createProcessEnvDefines } from '../../vite-plugins/yakitProcessEnv.mjs'
import { yakitUiButtonPlugin } from './vite.yakitUi.mjs'

/** 本文件与两份 vite 配置同目录，用它推导 theme.css 生成脚本与 public 目录 */
const thisDir = path.dirname(fileURLToPath(import.meta.url))

export const normalizeModuleId = (id: string) => id.replaceAll('\\', '/').split('?')[0]

// 离线图标审计按本次构建的模块检查，避免要求一个版本打入其他版本的专属图标。
export const createIconSourceManifestPlugin = (renderer: 'main' | 'link'): Plugin => ({
  name: 'icon-source-manifest',
  apply: 'build',
  writeBundle({ dir }, bundle) {
    if (!dir) this.error('图标审计缺少构建输出目录')
    const sourcePrefix = `${normalizeModuleId(path.resolve(thisDir, 'src'))}/`
    const sourceFiles = [...this.getModuleIds()]
      .map(normalizeModuleId)
      .filter(
        (id) =>
          (id.startsWith(sourcePrefix) && isRuntimeSourcePath(id)) ||
          id.endsWith('/node_modules/@yakit-libs/yakit-ui/dist/index.js'),
      )
      .sort()
    const jsFiles = Object.keys(bundle)
      .filter((file) => file.endsWith('.js'))
      .sort()
    const manifest = iconManifestPath(dir, renderer)
    fs.mkdirSync(path.dirname(manifest), { recursive: true })
    fs.writeFileSync(manifest, JSON.stringify({ renderer, source_files: sourceFiles, js_files: jsFiles }))
  },
})

export interface RendererCodeSplittingGroup {
  name: string
  test: RegExp
  priority: number
}

export interface RendererConfigOptions {
  rootDir: string
  outDir: string
  mode: string
  command: 'build' | 'serve'
  input: Record<string, string>
  publicDir: string
  base: string
  /** 与主窗 dev server 分开缓存，避免两个 Vite 进程争用同一 optimizeDeps 目录 */
  cacheDir?: string
  /** 仅入口差异的编译期常量（__YAKIT_LINK_ENTRY__） */
  define: Record<string, string>
  /** link 专属重定向；必须排在基础 alias 之前，否则会被 `@` 前缀先匹配 */
  aliasExtra?: Array<{ find: string | RegExp; replacement: string }>
  pluginsBefore: PluginOption[]
  pluginsAfter?: PluginOption[]
  serverPort: number
  warmupClientFiles: string[]
  optimizeDepsEntries: string[]
  optimizeDepsInclude?: string[]
  /** 过滤 dart-sass 颜色关键字插值弃用警告（主窗既有行为） */
  scssWarnFilter?: boolean
  /** dev 预构建注入 esnext target 与 react 绝对路径 alias（主窗既有行为） */
  optimizeDepsEsbuild?: boolean
  cssCodeSplit: boolean
  /** 在共享的 vite-preload / vendor-react 之后追加的分组 */
  codeSplittingGroups?: RendererCodeSplittingGroup[]
}

/**
 * public/theme.css 已从版本库移除，dev/build 启动时重新生成。
 * link 只复制 theme.css 到自己的独立 public 目录，不复制主窗口整套 public 资源。
 */
export const createThemeCssPlugin = (copyTo?: string): Plugin => ({
  name: 'generate-theme-css',
  // 必须早于 initPublicFiles，否则新生成的 theme.css 不在 publicFiles 白名单里
  config() {
    if (process.env.THEME_CSS_PREGENERATED !== '1') {
      execFileSync(process.execPath, [path.resolve(thisDir, 'scripts/generate-theme-css.cjs')], {
        stdio: 'inherit',
        cwd: thisDir,
      })
    }
    if (copyTo) {
      fs.mkdirSync(copyTo, { recursive: true })
      fs.copyFileSync(path.join(thisDir, 'public/theme.css'), path.join(copyTo, 'theme.css'))
    }
  },
})

/**
 * 主窗口与 Link 窗口共用的渲染端配置骨架。
 * 两份配置只在入口、产物目录、alias 收紧、dev 端口与若干构建开关上不同，
 * 其余（alias 基座、css、nodePolyfills、build 公共项、分包基座）统一在这里维护。
 */
export const createRendererConfig = (options: RendererConfigOptions): UserConfig => {
  const { rootDir } = options
  const resolveFromRoot = (...segments: string[]) => path.resolve(rootDir, ...segments)

  const config: UserConfig = {
    root: rootDir,
    base: options.base,
    publicDir: options.publicDir,
    envPrefix: ['YAKIT_', 'REACT_APP_', 'VITE_'],
    define: { ...createProcessEnvDefines(options.mode, rootDir), ...options.define },
    plugins: [
      ...options.pluginsBefore,
      yakitUiButtonPlugin(),
      yakitUiIconsPurePlugin(),
      react(),
      nodePolyfills({
        include: ['buffer', 'process', 'stream', 'util', 'events', 'path', 'crypto', 'timers', 'vm'],
        globals: {
          Buffer: true,
          global: true,
          // process.env 由 define 注入；勿再全局替换 process 标识符，否则会拆坏 define
          process: false,
        },
        protocolImports: true,
      }),
      ...(options.pluginsAfter ?? []),
    ],
    resolve: {
      dedupe: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'ahooks',
        '@yakit-libs/yakit-ui-icons',
      ],
      alias: [
        ...(options.aliasExtra ?? []),
        { find: '@', replacement: resolveFromRoot('src') },
        // antd / pro-layout less 里的 ~antd 写法
        { find: /^~antd/, replacement: resolveFromRoot('node_modules/antd') },
        { find: /^~/, replacement: '' },
        // 精确匹配，避免字符串前缀误伤 react-dom / react-dnd
        { find: /^react$/, replacement: resolveFromRoot('node_modules/react') },
        { find: /^react-dom$/, replacement: resolveFromRoot('node_modules/react-dom') },
        {
          find: 'react-resize-detector',
          replacement: resolveFromRoot('src/utils/shims/reactResizeDetector.tsx'),
        },
        { find: 'xterm-for-react', replacement: resolveFromRoot('src/utils/shims/xtermForReact.tsx') },
      ],
    },
    css: {
      modules: {
        localsConvention: 'camelCase',
        generateScopedName: '[name]_[local]_[hash:base64:5]',
      },
      preprocessorOptions: {
        scss: {
          // @ts-expect-error Vite 8 类型未收录该字段，但运行时仍支持
          api: 'modern-compiler',
          // sass 1.54 → 1.93 新增的弃用警告刷屏；旧全局函数语法待统一迁移（Dart Sass 3.0 才移除），先静音
          silenceDeprecations: ['legacy-js-api', 'global-builtin', 'import'],
          ...(options.scssWarnFilter
            ? {
                logger: {
                  // 颜色关键字插值警告（aqua→cyan / gray→grey 是 dart-sass 既有行为，CRA 时代相同，非迁移回归）
                  warn(message: string) {
                    if (message.includes("don't mean to use the color value")) return
                    console.warn(message)
                  },
                },
              }
            : {}),
        },
        less: {
          javascriptEnabled: true,
          math: 'always',
        },
      },
    },
    server: {
      host: true,
      port: options.serverPort,
      strictPort: true,
      // Electron 通过 localhost 加载，无需 gzip/brotli 压缩，关闭可省 CPU
      // @ts-expect-error Vite 8 类型未收录该字段，但运行时仍支持
      compress: false,
      warmup: {
        clientFiles: options.warmupClientFiles,
      },
    },
    preview: {
      host: true,
      port: options.serverPort,
      strictPort: true,
    },
    optimizeDeps: {
      // 等静态依赖爬完再对外服务，避免浏览器拿着旧 hash 打到已失效的预构建产物
      holdUntilCrawlEnd: true,
      ...(options.optimizeDepsEsbuild
        ? {
            // 与 build.target 对齐，跳过 down-level 转译，加速预构建
            esbuildOptions: {
              target: 'esnext',
              alias: {
                react: resolveFromRoot('node_modules/react'),
                'react-dom': resolveFromRoot('node_modules/react-dom'),
              },
            },
          }
        : {}),
      entries: options.optimizeDepsEntries,
      ...(options.optimizeDepsInclude ? { include: options.optimizeDepsInclude } : {}),
    },
    build: {
      outDir: options.outDir,
      emptyOutDir: true,
      target: 'esnext',
      // Legacy Electron 22（Chromium 108）不支持原生 CSS 嵌套，单独降低 CSS target。
      cssTarget: 'chrome108',
      // Electron 本地 file:// 加载，不需要 module preload polyfill
      modulePreload: { polyfill: false },
      sourcemap: process.env.YAKIT_SOURCEMAP === 'true',
      // Local/WSL Electron E2E builds keep production React semantics but skip minification,
      // whose minify workers can exceed 10 GiB in this project.
      minify: process.env.YAKIT_E2E_BOUNDED_BUILD === '1' ? false : 'oxc',
      cssCodeSplit: options.cssCodeSplit,
      // milkdown 等包存在非法嵌套 var()，LightningCSS 会炸；回退 esbuild
      cssMinify: 'esbuild',
      chunkSizeWarningLimit: 2000,
      rolldownOptions: {
        input: options.input,
        output: {
          codeSplitting: {
            groups: [
              {
                // aux 静态加载入口只需要动态导入辅助代码，避免它被并入 Monaco 等重型包。
                name: 'vite-preload',
                test: /\0vite\/preload-helper\.js$/,
                priority: 70,
              },
              {
                // react 本体会被 rolldown 合并进 monaco/streamdown 组，导致任何引 react 的 chunk
                // 都必须整包 import 3.5MB 的 vendor-monaco。这里用更高优先级把 react 单独抽出。
                name: 'vendor-react',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler|@babel[\\/]runtime|rc-[a-z-]+|@rc-component)([\\/]|$)/,
                priority: 60,
              },
              ...(options.codeSplittingGroups ?? []),
            ],
          },
        },
      },
    },
    worker: {
      format: 'es',
    },
    json: {
      stringify: true,
    },
  }

  if (options.cacheDir) config.cacheDir = options.cacheDir
  return config
}
