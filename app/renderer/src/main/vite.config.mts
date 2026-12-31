import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { visualizer } from 'rollup-plugin-visualizer'
import checker from 'vite-plugin-checker'
import { createEditionAlias } from './editionAlias.mjs'
import { createIconSourceManifestPlugin, createRendererConfig, createThemeCssPlugin } from './vite.shared.mjs'
import { devMainPort } from '../../../main/devPorts.js'

const rootDir = path.dirname(fileURLToPath(import.meta.url))
const outDir = path.resolve(rootDir, '../../pages/main')

/** 构建分析：YAKIT_ANALYZER=true */
function analyzerPlugin(): Plugin | null {
  if (process.env.YAKIT_ANALYZER !== 'true') return null
  return visualizer({
    filename: path.resolve(outDir, 'stats.html'),
    open: true,
    gzipSize: true,
  }) as unknown as Plugin
}

/**
 * pro-layout 是 barrel 全量导出，其组件（如 SettingDrawer）会 import 'antd/es/xxx/style'
 * ——antd 逐组件 less 源（实际解析到 pro-layout 下嵌套的 node_modules/antd 副本）。
 * dev 无 tree-shaking，这些裸 .ant-xxx 默认样式随懒加载页面很晚才注入 <style>，
 * 把组件 module 样式整体覆盖（YakitButton 失效即由此导致）。
 * 入口已全局引入 antd/dist/antd.css（含全部组件样式），per-component 样式纯属冗余，
 * 统一替换为空模块（dev / build 同时生效）。CRA 时代靠 webpack tree-shaking 丢弃而未暴露。
 * 注意要同时匹配裸说明符与已解析绝对路径——optimizeDeps chunk 里保存的是后者。
 */
const ANTD_COMPONENT_STYLE_RE = /(^|[\\/])antd[\\/](es|lib)[\\/][\w-]+[\\/]style([\\/](index\.(less|css)|css(\.js)?))?$/

function noopAntdComponentStylePlugin(): Plugin {
  return {
    name: 'noop-antd-component-style',
    enforce: 'pre',
    resolveId(source) {
      if (ANTD_COMPONENT_STYLE_RE.test(source)) {
        return '\0virtual:noop-antd-style'
      }
      return null
    },
    load(id) {
      if (id === '\0virtual:noop-antd-style') return 'export default {}'
      return null
    },
  }
}

export default defineConfig(({ mode, command }) =>
  createRendererConfig({
    rootDir,
    outDir,
    mode,
    command,
    input: {
      main: path.resolve(rootDir, 'index.html'),
      aux: path.resolve(rootDir, 'yakit-aux.html'),
    },
    publicDir: 'public',
    base: './',
    define: { __YAKIT_LINK_ENTRY__: 'false' },
    aliasExtra: [createEditionAlias()],
    pluginsBefore: [
      {
        name: 'memfit-ui-catalog',
        buildStart() {
          const args = [path.resolve(rootDir, '../../../../scripts/export-memfit-ui-catalog.mjs')]
          if (process.env.MEMFIT_UI_CATALOG_CHECK_ONLY === '1') args.push('--check')
          execFileSync(process.execPath, args)
        },
      },
      createThemeCssPlugin(),
      createIconSourceManifestPlugin('main'),
      noopAntdComponentStylePlugin(),
    ],
    pluginsAfter: [
      analyzerPlugin(),
      checker({
        // 仅 dev 模式启用（build 时跳过，避免与 type-check 脚本重复）
        enableBuild: false,
        // overlay 配置：仅 error 时自动展开面板
        overlay: {
          initialIsOpen: 'error',
        },
        // TypeScript 检查：使用 checker 专用配置（加 assumeChangesOnlyAffectDirectDependencies 加速增量）
        // tsconfig.app.json 保持给 CI/build 用，不污染其配置
        typescript: {
          root: rootDir,
          tsconfigPath: 'tsconfig.checker.json',
          buildMode: false,
        },
      }),
    ].filter((plugin): plugin is Plugin => Boolean(plugin)),
    serverPort: devMainPort(),
    warmupClientFiles: [
      // HTML / 入口壳层（显式 entries 会覆盖默认 html 推断，须保留）
      './index.html',
      './yakit-aux.html',
      './src/index.tsx',
      './src/auxWindow/aux-entry.tsx',
      './src/newApp/NewApp.tsx',
      './src/components/layout/UILayout.tsx',
      // 已有动态边界：NewApp lazy MainOperator；UILayout lazy SoftwareSettings
      './src/pages/MainOperator.tsx',
      './src/pages/softwareSettings/SoftwareSettings.tsx',
      // 多窗口入口：index.tsx 按 ?window= 首次渲染直接触发
      './src/newApp/ChildNewApp.tsx',
      './src/pages/irifyAiCodeAudit/MarkdownPdfPrint/MarkdownPdfPrintPage.tsx',
      // 主窗模块初始化无条件动态 import
      './src/pages/ai-agent/components/ConcurrentStreamCard/concurrentStream/concurrentStreamMainBridge.ts',
      // UILayout lazy 化后启动即触发的动态边界（无条件挂载，visible=false 仍会初始化 lazy 模块）：
      // 顶部状态条 PerformanceDisplay、项目导出弹窗、一键下载插件、带参插件弹窗
      './src/components/layout/PerformanceDisplay.tsx',
      './src/pages/softwareSettings/ProjectManage.tsx',
      './src/pages/mitm/MITMServerHijacking/MITMPluginOnline.tsx',
      './src/components/pluginHasParamsDrawer/PluginHasParamsDrawer.tsx',
      // 发行版启动状态机自动选择的主体（inactive 页签 hasMounted=false，不预热）
      './src/pages/EnterpriseJudgeLogin.tsx',
      './src/pages/home/Home.tsx',
      './src/pages/irifyHome/IRifyHome.tsx',
      './src/pages/mitm/MITMHacker/MITMHacker.tsx',
      './src/pages/ai-agent/AIAgent.tsx',
      // Aux 并发流：frame 到达后才挂载，冷开窗与卡片 chunk 并行
      './src/pages/ai-agent/components/ConcurrentStreamCard/aiChildWindowConcurrentStreamCard/AIChildWindowConcurrentStreamCard.tsx',
    ],
    optimizeDepsEntries: [
      'index.html',
      'yakit-aux.html',
      'src/**/*.{ts,tsx}',
      '!src/**/*.d.ts', // 核心：排除声明文件
      '!src/editions/**', // 只沿 @/edition 的实际引用扫描，避免把六个版本都当成入口
      '!src/engineLinkStartup/**', // Link 入口由独立服务与配置扫描，避免主窗预构建混入 Link 依赖
      '!src/**/__test__/**',
      '!src/**/__tests__/**',
      '!src/alibaba/ali-react-table-dist/**', // 第三方 dist 仅含 .d.ts，无需 crawl
    ],
    optimizeDepsInclude: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'react-dnd',
      'react-dnd-html5-backend',
      '@hello-pangea/dnd',
      'antd',
      'antd/es/date-picker/locale/zh_CN',
      'antd/es/date-picker/locale/zh_TW',
      'antd/es/date-picker/locale/en_US',
      '@ant-design/icons',
      'monaco-editor',
      'react-monaco-editor',
      'buffer',
      'ahooks',
      'lodash',
      'lodash/omit',
      'lodash/has',
      'lodash/isArray',
      'lodash/debounce',
      'lodash/cloneDeep',
      'zustand',
      'zustand/middleware',
      'zustand/traditional',
      'copy-to-clipboard',
      'react-copy-to-clipboard',
      '@ant-design/icons/es/icons/CheckOutlined',
      '@ant-design/icons/lib/icons/CheckOutlined',
      'uuid',
      'moment',
      'moment/locale/zh-cn',
      'moment/locale/zh-tw',
      'moment/locale/en-gb',
      're-resizable',
      'react-draggable',
      'react-sparklines',
      'react-codemirror2',
      'codemirror',
      'codemirror/mode/javascript/javascript',
      'codemirror/mode/xml/xml',
      'codemirror/mode/css/css',
      'codemirror/mode/python/python',
      'codemirror/mode/markdown/markdown',
      'codemirror/mode/php/php',
      'codemirror/mode/ruby/ruby',
      'codemirror/mode/shell/shell',
      'codemirror/mode/sql/sql',
      'codemirror/mode/yaml/yaml',
      'codemirror/mode/dockerfile/dockerfile',
      'codemirror/mode/htmlmixed/htmlmixed',
      'codemirror/mode/clike/clike',
      'codemirror/addon/hint/show-hint',
      'codemirror/addon/hint/javascript-hint',
      'codemirror/addon/selection/active-line',
      'codemirror/addon/edit/matchbrackets',
      '@uiw/react-md-editor',
      'rehype-sanitize',
      'streamdown',
      '@streamdown/code',
      '@streamdown/math',
      '@streamdown/mermaid',
      'prop-types',
    ],
    // 主窗既有 dev 行为：过滤 sass 弃用警告、预构建对齐 esnext
    scssWarnFilter: true,
    optimizeDepsEsbuild: true,
    cssCodeSplit: false,
    codeSplittingGroups: [
      {
        name: 'vendor-monaco',
        test: /[\\/]node_modules[\\/](monaco-editor|react-monaco-editor)([\\/]|$)/,
        priority: 50,
      },
      {
        name: 'vendor-streamdown',
        test: /[\\/]node_modules[\\/](streamdown|@streamdown|mermaid|katex|@uiw[\\/]react-md-editor)([\\/]|$)/,
        priority: 50,
      },
      {
        name: 'vendor-milkdown',
        test: /[\\/]node_modules[\\/](@milkdown|prosemirror-)([\\/]|$)/,
        priority: 49,
      },
    ],
  }),
)
