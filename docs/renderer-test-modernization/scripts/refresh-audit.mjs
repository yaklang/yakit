import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../../..')
const SRC_PREFIX = 'app/renderer/src/main/src/'

function resolveOutputPath(argv) {
  const idx = argv.indexOf('--out')
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(process.cwd(), argv[idx + 1])
  }
  return path.resolve(SCRIPT_DIR, '../audit-report.html')
}

const OUTPUT_PATH = resolveOutputPath(process.argv.slice(2))

function runGitLsFiles(prefix) {
  return execSync(`git ls-files ${prefix}`, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split(/\r?\n/)
    .filter(Boolean)
}

function escapeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/<\//g, '<\\/')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function buildAdvice(category, subCategory, item) {
  if (category === 'ALREADY_TESTED') {
    if (item.testStatus === 'DIRECT') {
      return item.isSuperMonolith
        ? '已有同目录测试，但文件超过 1000 行，后续迭代建议顺手拆出纯逻辑/控制器。'
        : '已有同目录同名测试，后续按改动增量维护即可。'
    }
    return item.isSuperMonolith
      ? '仅被其他测试间接引用，且超过 1000 行，建议优先补独立拆分与核心单测。'
      : '仅被其他测试间接引用，建议后续为关键分支补独立单测。'
  }
  if (category === 'C_SKIP') {
    switch (subCategory) {
      case 'C1_纯类型定义':
        return '纯类型声明由 tsc 编译期检查覆盖，无需单测。'
      case 'C2_纯导出入口':
        return '纯 barrel 导出文件，由依赖它的调用方与构建检查覆盖。'
      case 'C3_自动生成/Proto':
        return '自动生成代码，不手写单测；通过上游契约或集成测试保障。'
      case 'C4_测试脚手架/Shim':
        return '测试辅助 stub / shim，无需为其单独写测试。'
      case 'C5_纯常量/配置/图标映射':
        return '纯静态数据/常量/图标映射表，无需业务逻辑单测。'
      case 'C6_第三方打包产物(alibaba)':
        return 'vendored 第三方构建产物，整体排除在自研单测范围外。'
      default:
        return '无需单测。'
    }
  }
  if (category === 'A_DIRECT_TESTABLE') {
    switch (subCategory) {
      case 'A1_纯逻辑/工具/解析':
        return '直接新建同目录 __test__/<name>.test.ts，重点测边界输入、异常路径与返回值。'
      case 'A2_轻量Hook/Store/IPC封装':
        return '用 renderHook / Store API + vi.mock(bridge) 直测状态流转、回调与卸载清理。'
      case 'A3_低耦合展示组件':
        return '用 RTL + userEvent 测不同 props/主题/空态/禁用态渲染及基础交互事件。'
      case 'A4_中等耦合组件(Mock Bridge可测)':
        return '复用统一 yakitBridge Mock 或 vi.mock 局部依赖，用 RTL 验证交互与错误兜底。'
      default:
        return '可直接补充 Vitest 单元测试。'
    }
  }
  switch (subCategory) {
    case 'B1_重型控件+业务混写':
      return '把 ECharts option/统计聚合/补全词法/查询构造抽成纯 *.helpers.ts 直测；重型控件挂载壳留薄交由 E2E 或后续 Browser Mode。'
    case 'B2_UI与IPC/gRPC强耦合':
      return '四刀切开：① 参数校验/筛选映射 → *.utils.ts；② IPC/gRPC → 可注入 *.service.ts；③ 弹窗/步骤状态 → useXxxController；④ 表单/卡片 → 受控子组件，分别补测。'
    case 'B3_超大组件/Hook密集':
      return '按子区域拆分为受控子组件与独立校验/转换纯函数，再针对纯函数和子组件写 RTL 交互测试。'
    case 'B4_大体积副作用Hook/Service':
      return '将缓冲队列、批处理合帧、节流调度、重试/断线重连抽离为纯类或状态机，用 vi.useFakeTimers() 确定性测试。'
    default:
      return '建议先拆出纯逻辑与可注入依赖，再补充针对性单测。'
  }
}

function scanRenderer() {
  const allFiles = runGitLsFiles('app/renderer/src/main/src')
  const codeExts = new Set(['.ts', '.tsx', '.js', '.jsx'])
  const testFiles = []
  const srcFiles = []

  for (const f of allFiles) {
    const ext = path.extname(f)
    if (!codeExts.has(ext)) continue
    if (
      /\.(test|spec|bench)\.[cm]?[jt]sx?$/.test(f) ||
      f.includes('/__test__/') ||
      f.includes('/__tests__/')
    ) {
      testFiles.push(f)
    } else {
      srcFiles.push(f)
    }
  }

  const directTested = new Set()
  const importedInTests = new Set()

  for (const tf of testFiles) {
    const dir = path.posix.dirname(tf).replace(/\/__tests?__$/, '')
    const base = path.posix.basename(tf).replace(/\.(test|spec|bench)\.[cm]?[jt]sx?$/, '')
    directTested.add(`${dir}/${base}`)

    try {
      const content = fs.readFileSync(path.join(REPO_ROOT, tf), 'utf8')
      const re = /(?:from|import)\s+['"]([^'"]+)['"]/g
      let m
      while ((m = re.exec(content))) {
        const spec = m[1]
        if (spec.startsWith('@/')) {
          importedInTests.add(SRC_PREFIX + spec.slice(2))
        } else if (spec.startsWith('@renderer/')) {
          importedInTests.add(SRC_PREFIX + spec.slice('@renderer/'.length))
        } else if (spec.startsWith('.')) {
          importedInTests.add(path.posix.normalize(path.posix.join(path.posix.dirname(tf), spec)))
        }
      }
    } catch {
      // ignore unreadable test file
    }
  }

  const readErrors = []
  const records = []

  for (const f of srcFiles) {
    const full = path.join(REPO_ROOT, f)
    let content = ''
    try {
      content = fs.readFileSync(full, 'utf8')
    } catch (err) {
      readErrors.push({ file: f, error: String(err) })
      continue
    }

    const lines = content.split(/\r?\n/)
    const loc = lines.length
    const ext = path.extname(f)
    const rel = f.slice(SRC_PREFIX.length)
    const parts = rel.split('/')
    const topArea = parts.length > 1 ? parts[0] : '(root)'
    const moduleKey =
      (topArea === 'pages' || topArea === 'components') && parts.length > 2
        ? `${topArea}/${parts[1]}`
        : topArea

    const dir = path.posix.dirname(f)
    const stem = path.posix.basename(f, ext)
    const noExt = f.slice(0, -ext.length)

    let testStatus = 'NONE'
    if (directTested.has(`${dir}/${stem}`)) {
      testStatus = 'DIRECT'
    } else if (
      importedInTests.has(noExt) ||
      importedInTests.has(f) ||
      (stem === 'index' && importedInTests.has(dir))
    ) {
      testStatus = 'INDIRECT'
    }

    const isAlibaba = topArea === 'alibaba'
    const isDts = f.endsWith('.d.ts')
    const isGenerated =
      /_pb\.(ts|js)$|protos?\/|generated/i.test(f) ||
      /@generated|DO NOT EDIT/i.test(lines.slice(0, 10).join('\n'))
    const isSetupOrShim = /^setupVitest\.ts$|\/shims\/|Stub\.ts$/.test(rel)

    const stripped = content
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
      .trim()
    const nonEmptyLines = stripped
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)

    const isPureBarrel =
      nonEmptyLines.length > 0 &&
      nonEmptyLines.every(
        (l) =>
          /^export\s+(\*|\{[^}]*\})\s+from\s+['"]/.test(l) ||
          /^export\s+type\s+/.test(l) ||
          /^import\s+/.test(l),
      )

    const isPureTypes =
      isDts ||
      (nonEmptyLines.length > 0 &&
        !/\b(function|class|const|let|var)\b/.test(
          stripped.replace(/\bexport\s+type\b|\binterface\b|\btype\s+\w+\s*=/g, ''),
        ) &&
        /\b(interface|type|enum)\b/.test(stripped))

    const hasLogicSyntax = /(function\s*\w*\s*\(|=>|\bclass\s+)/.test(stripped)
    const isConstantOnly = !isPureTypes && !isPureBarrel && !hasLogicSyntax

    const hasJSX =
      ext === '.tsx' ||
      ext === '.jsx' ||
      /<[A-Z][A-Za-z0-9]*[\s/>]|<\/[a-z]+>/.test(content)
    const ipc = (
      content.match(
        /window\.require|ipcRenderer|yakitBridge|electronBridge|grpc|GetGRPC|callGrpc|useGrpc/g,
      ) || []
    ).length
    const heavy = (
      content.match(
        /monaco-editor|react-monaco-editor|codemirror|xterm|echarts|html2canvas|mermaid|milkdown|yjs|prosemirror|react-dnd|@dnd-kit|react-virtuoso|ali-react-table|rsuite-table|getBoundingClientRect|ResizeObserver|IntersectionObserver/g,
      ) || []
    ).length
    const hooks = (
      content.match(/\buse(State|Effect|Memo|Callback|Ref|Reducer|Context|LayoutEffect)\b/g) || []
    ).length
    const effects = (content.match(/\buse(Effect|LayoutEffect)\b/g) || []).length

    let category = ''
    let subCategory = ''
    const reasons = []

    if (isAlibaba) {
      category = 'C_SKIP'
      subCategory = 'C6_第三方打包产物(alibaba)'
      reasons.push('vendored第三方构建产物')
    } else if (testStatus !== 'NONE') {
      category = 'ALREADY_TESTED'
      subCategory = testStatus === 'DIRECT' ? '已存在直接测试' : '仅被间接引用'
      if (testStatus === 'DIRECT') reasons.push('同目录同名测试')
      else reasons.push('被其他测试文件import')
    } else if (isDts || isPureTypes || isPureBarrel || isGenerated || isSetupOrShim || isConstantOnly) {
      category = 'C_SKIP'
      if (isDts || isPureTypes) {
        subCategory = 'C1_纯类型定义'
        reasons.push(isDts ? '.d.ts声明' : '纯interface/type/enum')
      } else if (isPureBarrel) {
        subCategory = 'C2_纯导出入口'
        reasons.push('纯re-export索引')
      } else if (isGenerated) {
        subCategory = 'C3_自动生成/Proto'
        reasons.push('生成代码或proto')
      } else if (isSetupOrShim) {
        subCategory = 'C4_测试脚手架/Shim'
        reasons.push('stub或垫片')
      } else {
        subCategory = 'C5_纯常量/配置/图标映射'
        reasons.push(loc >= 350 ? `纯静态映射(${loc}行无函数/Hook)` : '无函数/类/箭头函数')
      }
    } else {
      if (loc >= 350) reasons.push(`超大文件(${loc}行)`)
      if (hasJSX && loc >= 200 && (ipc >= 3 || effects >= 4)) {
        reasons.push(`UI与副作用/IPC强耦合(IPC=${ipc},effect=${effects})`)
      }
      if (hasJSX && heavy >= 2 && loc >= 150) {
        reasons.push(`重型DOM/编辑器/图表(${heavy}处)`)
      }
      if (!hasJSX && loc >= 300 && ipc >= 4) {
        reasons.push(`逻辑与IPC/gRPC深耦合(${loc}行,IPC=${ipc})`)
      }
      if (hooks >= 12) {
        reasons.push(`Hook密集(${hooks}个)`)
      }

      if (reasons.length > 0) {
        category = 'B_SPLIT_FIRST'
        if (hasJSX && heavy >= 2) subCategory = 'B1_重型控件+业务混写'
        else if (hasJSX && ipc >= 3) subCategory = 'B2_UI与IPC/gRPC强耦合'
        else if (hasJSX) subCategory = 'B3_超大组件/Hook密集'
        else subCategory = 'B4_大体积副作用Hook/Service'
      } else {
        category = 'A_DIRECT_TESTABLE'
        if (!hasJSX && ipc === 0 && heavy === 0) {
          subCategory = 'A1_纯逻辑/工具/解析'
          reasons.push('纯TS/JS逻辑无DOM/IPC')
        } else if (!hasJSX) {
          subCategory = 'A2_轻量Hook/Store/IPC封装'
          reasons.push(ipc > 0 ? `轻量IPC封装(${ipc}处)` : '轻量Hook/Store')
        } else if (ipc === 0 && heavy === 0) {
          subCategory = 'A3_低耦合展示组件'
          reasons.push('无IPC与重型控件耦合')
        } else {
          subCategory = 'A4_中等耦合组件(Mock Bridge可测)'
          reasons.push(ipc > 0 ? `少量IPC(${ipc}处)` : `少量重型引用(${heavy}处)`)
        }
      }
    }

    const isSuperMonolith = loc >= 1000 && !isAlibaba && category !== 'C_SKIP'
    if (isSuperMonolith && category === 'ALREADY_TESTED') {
      reasons.push(`超级巨石(${loc}行)`)
    }

    const item = {
      p: rel,
      f,
      t: topArea,
      m: moduleKey,
      l: loc,
      i: ipc,
      w: heavy,
      h: hooks,
      e: effects,
      j: hasJSX ? 1 : 0,
      ts: testStatus,
      c: category,
      sc: subCategory,
      sm: isSuperMonolith ? 1 : 0,
      r: reasons,
    }
    item.a = buildAdvice(category, subCategory, { testStatus, isSuperMonolith })
    records.push(item)
  }

  // 统计 Electron & E2E 带有 @vitest-environment node 注解的测试文件数
  const mainE2eTests = [...runGitLsFiles('app/main'), ...runGitLsFiles('e2e')].filter((f) =>
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(f),
  )
  let nodeEnvDirectiveCount = 0
  for (const mf of mainE2eTests) {
    try {
      const txt = fs.readFileSync(path.join(REPO_ROOT, mf), 'utf8')
      if (/@vitest-environment\s+node/.test(txt)) nodeEnvDirectiveCount++
    } catch {
      // ignore
    }
  }

  return {
    generatedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
    totalNonTestSrc: records.length,
    totalExistingTestFiles: testFiles.length,
    mainE2eTestFileCount: mainE2eTests.length,
    nodeEnvDirectiveCount,
    readErrors,
    records,
  }
}

function buildHtml(data) {
  const { records } = data
  const counts = {
    ALREADY_TESTED: 0,
    DIRECT: 0,
    INDIRECT: 0,
    A_DIRECT_TESTABLE: 0,
    B_SPLIT_FIRST: 0,
    C_SKIP: 0,
    C_SKIP_SELF: 0,
    C_ALIBABA: 0,
    SUPER_MONOLITH: 0,
  }
  const subCounts = {}
  const areaMap = new Map()
  const moduleMap = new Map()

  for (const r of records) {
    counts[r.c] = (counts[r.c] || 0) + 1
    if (r.ts === 'DIRECT') counts.DIRECT++
    if (r.ts === 'INDIRECT') counts.INDIRECT++
    if (r.c === 'C_SKIP') {
      if (r.t === 'alibaba') counts.C_ALIBABA++
      else counts.C_SKIP_SELF++
    }
    if (r.sm) counts.SUPER_MONOLITH++
    subCounts[r.sc] = (subCounts[r.sc] || 0) + 1

    if (!areaMap.has(r.t)) {
      areaMap.set(r.t, { name: r.t, total: 0, tested: 0, direct: 0, indirect: 0, A: 0, B: 0, C: 0, maxLoc: 0 })
    }
    const a = areaMap.get(r.t)
    a.total++
    if (r.c === 'ALREADY_TESTED') a.tested++
    else if (r.c === 'A_DIRECT_TESTABLE') a.A++
    else if (r.c === 'B_SPLIT_FIRST') a.B++
    else a.C++
    if (r.ts === 'DIRECT') a.direct++
    if (r.ts === 'INDIRECT') a.indirect++
    if (r.l > a.maxLoc) a.maxLoc = r.l

    if (r.t !== 'alibaba') {
      if (!moduleMap.has(r.m)) {
        moduleMap.set(r.m, { name: r.m, total: 0, tested: 0, direct: 0, indirect: 0, A: 0, B: 0, C: 0, maxLoc: 0, sm: 0 })
      }
      const m = moduleMap.get(r.m)
      m.total++
      if (r.c === 'ALREADY_TESTED') m.tested++
      else if (r.c === 'A_DIRECT_TESTABLE') m.A++
      else if (r.c === 'B_SPLIT_FIRST') m.B++
      else m.C++
      if (r.ts === 'DIRECT') m.direct++
      if (r.ts === 'INDIRECT') m.indirect++
      if (r.l > m.maxLoc) m.maxLoc = r.l
      if (r.sm) m.sm++
    }
  }

  const areas = [...areaMap.values()].sort((a, b) => b.total - a.total)
  const modules = [...moduleMap.values()].sort((a, b) => b.A + b.B - (a.A + a.B))
  const monoliths = records
    .filter((r) => r.sm)
    .sort((a, b) => b.l - a.l)
    .slice(0, 20)

  const payload = {
    meta: {
      generatedAt: data.generatedAt,
      totalNonTestSrc: data.totalNonTestSrc,
      totalExistingTestFiles: data.totalExistingTestFiles,
      mainE2eTestFileCount: data.mainE2eTestFileCount,
      nodeEnvDirectiveCount: data.nodeEnvDirectiveCount,
      counts,
      subCounts,
    },
    areas,
    modules,
    monoliths,
    records,
  }

  return `<!doctype html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Yakit 渲染端测试审计与 Vitest 拆分方案</title>
<style>
  :root {
    --bg: #f5f7fb;
    --bg-card: #ffffff;
    --bg-subtle: #f0f3f9;
    --bg-hover: #f7f9fd;
    --border: #e2e8f0;
    --border-strong: #cbd5e1;
    --text: #1e293b;
    --text-muted: #64748b;
    --text-soft: #94a3b8;
    --primary: #2563eb;
    --primary-soft: #dbeafe;
    --green: #16a34a;
    --green-soft: #dcfce7;
    --green-text: #166534;
    --blue: #2563eb;
    --blue-soft: #dbeafe;
    --blue-text: #1e40af;
    --orange: #ea580c;
    --orange-soft: #ffedd5;
    --orange-text: #9a3412;
    --red: #dc2626;
    --red-soft: #fee2e2;
    --red-text: #991b1b;
    --purple: #7c3aed;
    --purple-soft: #ede9fe;
    --purple-text: #5b21b6;
    --gray: #64748b;
    --gray-soft: #e2e8f0;
    --gray-text: #475569;
    --shadow: 0 1px 3px rgba(15, 23, 42, 0.06), 0 1px 2px rgba(15, 23, 42, 0.04);
    --shadow-lg: 0 12px 32px rgba(15, 23, 42, 0.14);
    --radius: 12px;
    --radius-sm: 8px;
    --code-bg: #0f172a;
    --code-text: #e2e8f0;
  }

  [data-theme="dark"] {
    --bg: #0b1120;
    --bg-card: #111a2e;
    --bg-subtle: #18233c;
    --bg-hover: #1d2a47;
    --border: #24324f;
    --border-strong: #33456b;
    --text: #e2e8f0;
    --text-muted: #94a3b8;
    --text-soft: #64748b;
    --primary: #60a5fa;
    --primary-soft: rgba(59, 130, 246, 0.18);
    --green: #22c55e;
    --green-soft: rgba(34, 197, 94, 0.16);
    --green-text: #86efac;
    --blue: #60a5fa;
    --blue-soft: rgba(59, 130, 246, 0.18);
    --blue-text: #93c5fd;
    --orange: #fb923c;
    --orange-soft: rgba(249, 115, 22, 0.18);
    --orange-text: #fdba74;
    --red: #f87171;
    --red-soft: rgba(239, 68, 68, 0.18);
    --red-text: #fca5a5;
    --purple: #a78bfa;
    --purple-soft: rgba(139, 92, 246, 0.18);
    --purple-text: #c4b5fd;
    --gray: #94a3b8;
    --gray-soft: rgba(148, 163, 184, 0.16);
    --gray-text: #cbd5e1;
    --shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    --shadow-lg: 0 16px 40px rgba(0, 0, 0, 0.55);
    --code-bg: #070b14;
    --code-text: #dbeafe;
  }

  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    font-size: 14px;
    line-height: 1.6;
  }
  code, pre, .mono {
    font-family: "JetBrains Mono", "Cascadia Code", Consolas, ui-monospace, SFMono-Regular, monospace;
  }
  a { color: var(--primary); text-decoration: none; }
  a:hover { text-decoration: underline; }

  /* Sticky header */
  .topbar {
    position: sticky;
    top: 0;
    z-index: 50;
    background: var(--bg-card);
    border-bottom: 1px solid var(--border);
    backdrop-filter: blur(8px);
  }
  .topbar-inner {
    max-width: 1440px;
    margin: 0 auto;
    padding: 12px 24px 0;
  }
  .brand-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 10px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .brand-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: linear-gradient(135deg, var(--primary), var(--purple));
    flex-shrink: 0;
  }
  .brand h1 {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .brand-meta {
    font-size: 12px;
    color: var(--text-muted);
  }
  .header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .btn {
    border: 1px solid var(--border);
    background: var(--bg-card);
    color: var(--text);
    border-radius: var(--radius-sm);
    padding: 6px 12px;
    font-size: 13px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    transition: background 0.15s, border-color 0.15s, color 0.15s;
  }
  .btn:hover { background: var(--bg-subtle); border-color: var(--border-strong); }
  .btn-primary {
    background: var(--primary);
    color: #fff;
    border-color: var(--primary);
  }
  .btn-primary:hover { opacity: 0.92; background: var(--primary); }
  .btn-xs { padding: 3px 8px; font-size: 12px; border-radius: 6px; }

  .tabs {
    display: flex;
    gap: 4px;
    overflow-x: auto;
    padding-bottom: 0;
  }
  .tab {
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 14px;
    font-weight: 500;
    padding: 10px 14px;
    cursor: pointer;
    border-bottom: 2px solid transparent;
    white-space: nowrap;
    transition: color 0.15s, border-color 0.15s;
  }
  .tab:hover { color: var(--text); }
  .tab.active {
    color: var(--primary);
    border-bottom-color: var(--primary);
    font-weight: 600;
  }

  /* Layout */
  .container {
    max-width: 1440px;
    margin: 0 auto;
    padding: 20px 24px 60px;
  }
  .tab-panel { display: none; }
  .tab-panel.active { display: block; animation: fadeIn 0.18s ease; }
  @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }

  .card {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 18px 20px;
    box-shadow: var(--shadow);
    margin-bottom: 18px;
  }
  .card-title {
    margin: 0 0 6px;
    font-size: 16px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .card-sub {
    margin: 0 0 14px;
    font-size: 13px;
    color: var(--text-muted);
  }

  /* KPI Grid */
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
    gap: 14px;
    margin-bottom: 18px;
  }
  .kpi {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 16px 18px;
    box-shadow: var(--shadow);
    position: relative;
    overflow: hidden;
  }
  .kpi::before {
    content: "";
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 4px;
    background: var(--kpi-color, var(--primary));
  }
  .kpi-label { font-size: 12px; color: var(--text-muted); font-weight: 500; }
  .kpi-val { font-size: 28px; font-weight: 800; line-height: 1.25; margin: 4px 0 2px; font-variant-numeric: tabular-nums; }
  .kpi-desc { font-size: 12px; color: var(--text-muted); }

  /* Two-column layout */
  .grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px;
  }
  .grid-3 {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }
  @media (max-width: 1024px) {
    .grid-2, .grid-3 { grid-template-columns: 1fr; }
  }

  /* Stacked bar */
  .stack-bar {
    display: flex;
    height: 18px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--bg-subtle);
    border: 1px solid var(--border);
  }
  .stack-bar-sm { height: 10px; }
  .seg-tested { background: var(--green); }
  .seg-a { background: var(--blue); }
  .seg-b { background: var(--orange); }
  .seg-c { background: var(--gray-soft); }
  [data-theme="dark"] .seg-c { background: #334155; }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 12px;
    font-size: 12px;
    color: var(--text-muted);
  }
  .legend-item { display: inline-flex; align-items: center; gap: 6px; }
  .swatch { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }

  /* Area bars */
  .area-row {
    display: grid;
    grid-template-columns: 160px 1fr 220px;
    gap: 12px;
    align-items: center;
    padding: 7px 0;
    border-bottom: 1px dashed var(--border);
    font-size: 13px;
  }
  .area-row:last-child { border-bottom: none; }
  .area-nums { font-size: 12px; color: var(--text-muted); text-align: right; font-variant-numeric: tabular-nums; }
  @media (max-width: 720px) {
    .area-row { grid-template-columns: 120px 1fr; }
    .area-nums { grid-column: 1 / -1; text-align: left; }
  }

  /* Badges */
  .badge {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }
  .b-green { background: var(--green-soft); color: var(--green-text); }
  .b-blue { background: var(--blue-soft); color: var(--blue-text); }
  .b-orange { background: var(--orange-soft); color: var(--orange-text); }
  .b-red { background: var(--red-soft); color: var(--red-text); }
  .b-purple { background: var(--purple-soft); color: var(--purple-text); }
  .b-gray { background: var(--gray-soft); color: var(--gray-text); }

  /* Tables */
  .table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  th, td {
    padding: 9px 12px;
    text-align: left;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  th {
    background: var(--bg-subtle);
    font-weight: 600;
    color: var(--text);
    white-space: nowrap;
    position: sticky;
    top: 0;
  }
  tbody tr:hover { background: var(--bg-hover); }
  tbody tr:last-child td { border-bottom: none; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .clickable-row { cursor: pointer; }
  .sortable { cursor: pointer; user-select: none; }
  .sortable:hover { color: var(--primary); }

  /* Callout */
  .callout {
    border-left: 4px solid var(--primary);
    background: var(--bg-subtle);
    padding: 12px 16px;
    border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
    margin: 12px 0;
    font-size: 13px;
  }
  .callout-warn { border-left-color: var(--orange); }
  .callout-good { border-left-color: var(--green); }

  /* Code blocks */
  pre {
    background: var(--code-bg);
    color: var(--code-text);
    padding: 14px 16px;
    border-radius: var(--radius-sm);
    overflow-x: auto;
    font-size: 12.5px;
    line-height: 1.55;
    margin: 10px 0;
  }

  /* Architecture diagram */
  .arch-box {
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    padding: 14px 16px;
    background: var(--bg-subtle);
  }
  .arch-box h4 {
    margin: 0 0 6px;
    font-size: 14px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .arch-arrow {
    text-align: center;
    font-size: 18px;
    color: var(--text-muted);
    margin: 8px 0;
  }

  /* Filter pills */
  .filter-bar {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-bottom: 14px;
  }
  .pill-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .pill {
    border: 1px solid var(--border);
    background: var(--bg-card);
    color: var(--text-muted);
    border-radius: 999px;
    padding: 4px 11px;
    font-size: 12px;
    cursor: pointer;
    font-weight: 500;
    transition: all 0.15s;
  }
  .pill:hover { border-color: var(--primary); color: var(--primary); }
  .pill.active {
    background: var(--primary);
    color: #fff;
    border-color: var(--primary);
  }
  .pill-count { opacity: 0.8; margin-left: 3px; font-variant-numeric: tabular-nums; }
  .control-row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  input[type="search"], select {
    border: 1px solid var(--border);
    background: var(--bg-card);
    color: var(--text);
    border-radius: var(--radius-sm);
    padding: 7px 10px;
    font-size: 13px;
    outline: none;
  }
  input[type="search"]:focus, select:focus { border-color: var(--primary); }
  input[type="search"] { min-width: 260px; flex: 1; }

  .reason-tag {
    display: inline-block;
    background: var(--bg-subtle);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 1px 5px;
    font-size: 11px;
    color: var(--text-muted);
    margin: 0 4px 3px 0;
  }
  .path-cell { max-width: 380px; word-break: break-all; }
  .advice-cell { max-width: 320px; font-size: 12.5px; color: var(--text-muted); }

  /* Pagination */
  .pager {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 12px;
    font-size: 13px;
    color: var(--text-muted);
  }

  /* Modal */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.55);
    display: none;
    align-items: center;
    justify-content: center;
    z-index: 100;
    padding: 20px;
  }
  .modal-backdrop.open { display: flex; }
  .modal {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    width: 100%;
    max-width: 820px;
    max-height: 85vh;
    display: flex;
    flex-direction: column;
    box-shadow: var(--shadow-lg);
    overflow: hidden;
  }
  .modal-head {
    padding: 14px 18px;
    border-bottom: 1px solid var(--border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-weight: 700;
  }
  .modal-body {
    padding: 14px 18px;
    overflow: auto;
    flex: 1;
  }
  .modal textarea {
    width: 100%;
    height: 360px;
    border: 1px solid var(--border);
    background: var(--bg-subtle);
    color: var(--text);
    border-radius: var(--radius-sm);
    padding: 10px;
    font-family: ui-monospace, Consolas, monospace;
    font-size: 12px;
  }
  .toast {
    position: fixed;
    bottom: 24px;
    right: 24px;
    background: #0f172a;
    color: #fff;
    padding: 8px 14px;
    border-radius: 8px;
    font-size: 13px;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.2s;
    z-index: 200;
  }
  .toast.show { opacity: 1; }

  .pattern-card {
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 16px;
    background: var(--bg-card);
    box-shadow: var(--shadow);
  }
  .pattern-card h4 { margin: 0 0 8px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .pattern-card ul { margin: 8px 0 0; padding-left: 18px; font-size: 13px; }
  .pattern-card li { margin-bottom: 4px; }
  .roadmap-step {
    display: flex;
    gap: 14px;
    padding: 14px 16px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-subtle);
    margin-bottom: 10px;
  }
  .step-num {
    min-width: 58px;
    height: 28px;
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 12px;
    color: #fff;
    background: var(--primary);
    flex-shrink: 0;
  }
  .step-num.p1 { background: var(--blue); }
  .step-num.p2 { background: var(--orange); }
  .step-num.p0 { background: var(--green); }
  .step-body h4 { margin: 0 0 4px; font-size: 14px; }
  .step-body p { margin: 0; font-size: 13px; color: var(--text-muted); }
  .sub-pill-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
  }
</style>
</head>
<body>

<header class="topbar">
  <div class="topbar-inner">
    <div class="brand-row">
      <div class="brand">
        <span class="brand-dot"></span>
        <div>
          <h1>Yakit 渲染端测试审计与 Vitest 拆分方案</h1>
          <div class="brand-meta" id="headerMeta">离线交互式审阅报告 · 刷新：node docs/renderer-test-modernization/scripts/refresh-audit.mjs</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="btn" id="themeToggle" type="button">🌙 暗色模式</button>
      </div>
    </div>
    <nav class="tabs" role="tablist">
      <button class="tab active" data-tab="overview" role="tab">1. 总览与业界对比</button>
      <button class="tab" data-tab="vitest" role="tab">2. Vitest 拆开方案</button>
      <button class="tab" data-tab="modules" role="tab">3. 按模块分布</button>
      <button class="tab" data-tab="files" role="tab">4. 全量文件清单</button>
      <button class="tab" data-tab="roadmap" role="tab">5. 拆分模式与落地路线</button>
    </nav>
  </div>
</header>

<main class="container">
  <!-- TAB 1: 总览与业界对比 -->
  <section class="tab-panel active" id="panel-overview">
    <div class="kpi-grid" id="kpiGrid"></div>

    <div class="card">
      <div class="card-title">
        <span>渲染端源码测试分类占比</span>
        <span class="badge b-gray" id="totalLabel"></span>
      </div>
      <div class="stack-bar" id="overallStack"></div>
      <div class="legend" id="overallLegend"></div>
      <div class="sub-pill-grid" id="subSummaryPills"></div>
    </div>

    <div class="card">
      <div class="card-title">按顶层目录分布（点击任意行可跳转至全量清单）</div>
      <p class="card-sub">覆盖 <code>app/renderer/src/main/src</code> 下的全部 <code>.ts/.tsx/.js/.jsx</code> 非测试源码文件（<code>alibaba/</code> 为 vendored 第三方构建产物，单独标灰排除）。</p>
      <div id="areaBars"></div>
    </div>

    <div class="card">
      <div class="card-title">超级巨石预警（≥ 1,000 行，不含 alibaba 与纯静态映射）</div>
      <p class="card-sub">哪怕标注为“已有直接/间接测试”，这些超千行文件依然难以维护和做细粒度回归。点击行可在「全量文件清单」中定位。</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>文件路径</th>
              <th>分类</th>
              <th>测试状态</th>
              <th class="num">行数</th>
              <th class="num">IPC</th>
              <th class="num">重型控件</th>
              <th class="num">Hook</th>
              <th>建议</th>
            </tr>
          </thead>
          <tbody id="monolithTbody"></tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-title">热门开源 Electron 项目渲染端测试实践速查</div>
      <p class="card-sub">主流方案已高度收敛为「分层解耦」：纯逻辑与 UI 组件跑 Vitest，真实桌面进程与 IPC 交由 Playwright/WDIO。</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>项目</th>
              <th>技术栈</th>
              <th>单元 / 组件测试</th>
              <th>真实 Electron E2E / 冒烟</th>
              <th>特色实践</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>Cherry Studio</strong></td><td>Electron + React + Vite</td><td>Vitest + RTL / user-event</td><td>Playwright（普通 + regression）</td><td>现代 Vite + Vitest + Playwright 标准组合</td></tr>
            <tr><td><strong>AFFiNE</strong></td><td>Electron + React + BlockSuite</td><td>Vitest（hooks / 状态 / 数据）</td><td>Playwright（Web + Electron）</td><td>Storybook 独立验证设计系统与复杂编辑器</td></tr>
            <tr><td><strong>Insomnia</strong></td><td>Electron + React</td><td>Vitest（同目录 + vi.mock）</td><td>Playwright（独立 smoke 包）</td><td>轻量 Smoke 套件防打包与启动回归</td></tr>
            <tr><td><strong>Bruno</strong></td><td>Electron + React</td><td>Jest + jsdom（bruno-app）</td><td>Playwright（多 project）</td><td>E2E 拉起本地 mock server 测完整协议栈</td></tr>
            <tr><td><strong>Beekeeper Studio</strong></td><td>Electron + Vue</td><td>已迁至 Vitest（unit / integration）</td><td>Playwright（test:e2e）</td><td>Vue + Electron 从 Jest 转向 Vitest 代表</td></tr>
            <tr><td><strong>MarkText</strong></td><td>Electron + Vue + Muya</td><td>轻量逻辑单测</td><td>Playwright（_electron）为主</td><td>富文本/公式/快捷键依赖真实 Chromium 验证</td></tr>
            <tr><td><strong>Electron Fiddle</strong></td><td>Electron + React</td><td>Vitest + RTL（从 Enzyme 迁移）</td><td>打包构建 E2E 校验</td><td>Vitest 多 project，部分用 ELECTRON_RUN_AS_NODE=1</td></tr>
            <tr><td><strong>Signal Desktop</strong></td><td>Electron + React</td><td>Storybook + @storybook/test</td><td>桌面端集成校验</td><td>重度组件驱动，Story 直接作为可执行用例</td></tr>
            <tr><td><strong>VS Code</strong></td><td>Electron + 自研 TS/DOM</td><td>Playwright 跑真浏览器单测</td><td>Playwright 跑 test/smoke</td><td>一套冒烟用例同时测 Electron 与 Web</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Yakit 现状 vs 主流项目对比（我们有什么 / 我们缺什么）</div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>测试维度</th>
              <th>主流开源做法</th>
              <th>Yakit 现状</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>静态与边界守卫</strong></td><td>TS + ESLint + Prettier</td><td>TSC + ESLint + Prettier + i18n 三语对齐 + Link/Main 边界构建 + 媒体体积门禁</td><td><span class="badge b-green">领先</span></td></tr>
            <tr><td><strong>渲染端单元 &amp; 组件</strong></td><td>Vitest + Testing Library</td><td>已有 700 个测试/bench 文件，覆盖偏重 ai-agent / ai-re-act / components，半数老页面为空白</td><td><span class="badge b-blue">数量多但偏科</span></td></tr>
            <tr><td><strong>真浏览器组件层</strong></td><td>Vitest Browser Mode / Storybook</td><td>仅 memfit-ui 单独有一套 WDIO 真 Electron 沙箱页（43 项），全仓其他组件无法复用</td><td><span class="badge b-orange">局部亮点</span></td></tr>
            <tr><td><strong>真实 Electron E2E</strong></td><td>Playwright (_electron)</td><td>WDIO v9 + @wdio/electron-service（smoke / real-engine / recovery / web-fuzzer-mcp），未接主线 PR CI</td><td><span class="badge b-orange">缺 PR 门禁</span></td></tr>
            <tr><td><strong>渲染性能与剖析</strong></td><td>少数项目做基础 benchmark</td><td>Vitest Bench + MITM 流量矩阵 + Long Task / CDP Renderer Trace + A/B 回归对比 CLI</td><td><span class="badge b-green">大幅领先</span></td></tr>
            <tr><td><strong>Vitest 进程隔离</strong></td><td>Node 与 jsdom/Browser 分 project</td><td>根 vitest.config.ts 混跑 jsdom，导致大量纯 Node 测试被迫手写指令，且与渲染端配置分裂漂移</td><td><span class="badge b-red">待拆分</span></td></tr>
            <tr><td><strong>视觉回归 / 无障碍 / 前端堆泄漏</strong></td><td>toMatchScreenshot / axe-core / CDP Heap</td><td>仅保存人工截图无自动 diff；axe 用例 0；缺渲染进程 JS Heap 与监听器泄漏巡检</td><td><span class="badge b-red">缺失</span></td></tr>
            <tr><td><strong>覆盖率与 Mock 体系</strong></td><td>覆盖率门禁 + 统一 Mock / MSW</td><td>配置了 v8 coverage 但无上报/门禁；全局 yakitBridge 为空 Proxy，无 MSW</td><td><span class="badge b-orange">偏弱</span></td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <!-- TAB 2: Vitest 拆开方案 -->
  <section class="tab-panel" id="panel-vitest">
    <div class="callout callout-warn">
      <strong>现状核心痛点：</strong>根目录 <code>vitest.config.ts</code> 把 <code>app/main</code>、<code>e2e</code> 与 <code>app/renderer/src/main/src</code> 揉在同一个 <code>environment: 'jsdom'</code> 配置中，且强制加载渲染端 <code>setupVitest.ts</code>、CSS/Monaco/i18n stub。经实测扫描：<code>app/main</code> 和 <code>e2e</code> 下 <strong id="mainE2eCount"></strong> 个测试文件没有任何 DOM 依赖，却被迫在 <strong id="nodeDirectiveCount"></strong> 个文件顶部手写 <code>// @vitest-environment node</code>；同时根目录与 <code>app/renderer/src/main/vitest.config.mts</code> 两套配置漂移，容易出现“渲染端目录过、根目录 CI 挂”的问题。
    </div>

    <div class="card">
      <div class="card-title">目标架构：彻底解耦 + 单一真相源（Vitest 4 Projects）</div>
      <div class="arch-box">
        <h4><span class="badge b-purple">聚合入口</span> <code>vitest.config.ts</code>（根目录精简）</h4>
        <p style="margin:0;font-size:13px;color:var(--text-muted)">仅通过 Vitest 4 的 <code>test.projects</code> 聚合下面两份独立配置，保留 <code>yarn test:vitest &lt;任意路径&gt;</code> 的向下兼容能力。</p>
      </div>
      <div class="arch-arrow">↙ &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ↘</div>
      <div class="grid-2">
        <div class="arch-box">
          <h4><span class="badge b-green">Electron / Node</span> <code>vitest.electron.config.ts</code>（新增）</h4>
          <ul style="margin:6px 0 0;padding-left:18px;font-size:13px">
            <li><strong>范围</strong>：<code>app/main/**/__test__/**</code>、<code>e2e/**/__test__/**</code></li>
            <li><strong>环境</strong>：纯 <code>node</code>（无需手写 <code>@vitest-environment node</code>）</li>
            <li><strong>依赖隔离</strong>：<strong>零渲染端依赖</strong>，不加载 <code>setupVitest.ts</code>、React、CSS、Monaco 或 i18n alias</li>
            <li><strong>可选保留</strong>：<code>scripts/engine-startup</code>、<code>icon-migration</code>、<code>release</code> 三个专项配置保持独立</li>
          </ul>
        </div>
        <div class="arch-box">
          <h4><span class="badge b-blue">Renderer / DOM</span> <code>app/renderer/src/main/vitest.config.mts</code>（唯一真相源）</h4>
          <ul style="margin:6px 0 0;padding-left:18px;font-size:13px">
            <li><strong>范围</strong>：<code>app/renderer/src/main/src/**</code>（含 <code>engineLinkStartup</code>）</li>
            <li><strong>环境</strong>：<code>jsdom</code>（后续可在此直接扩展 Vitest Browser Mode）</li>
            <li><strong>合并配置</strong>：把根配置现有的 <code>stub-style-modules</code>、<code>resolve-at-monorepo</code>、i18n/Monaco/bridge stub、<code>setupVitest.ts</code>、JUnit 与 v8 coverage 全量收敛到这里</li>
          </ul>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">推荐根 <code>vitest.config.ts</code> 示意</div>
        <pre>import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      './vitest.electron.config.ts',
      './app/renderer/src/main/vitest.config.mts',
    ],
  },
})</pre>
      </div>
      <div class="card">
        <div class="card-title"><code>package.json</code> 脚本拆分示意</div>
        <pre>"test:vitest": "vitest",
"test:electron": "vitest run --config vitest.electron.config.ts",
"test:renderer": "vitest run --config app/renderer/src/main/vitest.config.mts",
"test:e2e:preflight": "vitest run --config vitest.electron.config.ts app/main/__test__/e2eEnvironment.test.js e2e/fixtures/__test__ e2e/reporters/__test__",
"test:e2e:fixture": "vitest run --config vitest.electron.config.ts e2e/fixtures/__test__/yak-engine-fixture.test.js",
"test:electron-build": "vitest run --config vitest.electron.config.ts e2e/fixtures/__test__/electron-build.test.mjs e2e/fixtures/__test__/cli-build.test.mjs --maxWorkers=1"</pre>
      </div>
    </div>

    <div class="card">
      <div class="card-title">完整改造文件清单与 CI 联动</div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>文件</th>
              <th>动作</th>
              <th>改造要点</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><code>vitest.electron.config.ts</code></td><td><span class="badge b-green">新增</span></td><td>专管 <code>app/main</code> 与 <code>e2e</code> 单测，纯 <code>node</code> 环境，零渲染端 stub。</td></tr>
            <tr><td><code>app/renderer/src/main/vitest.config.mts</code></td><td><span class="badge b-blue">升级</span></td><td>成为渲染端唯一配置，吸收根配置中的 <code>stub-style-modules</code>、<code>resolve-at-monorepo</code>、i18n/Monaco/bridge stub、JUnit/coverage 与排除项。</td></tr>
            <tr><td><code>vitest.config.ts</code></td><td><span class="badge b-blue">精简</span></td><td>改用 Vitest 4 <code>test.projects</code> 聚合上面两份配置，删除重复插件与 alias。</td></tr>
            <tr><td><code>package.json</code></td><td><span class="badge b-blue">修改</span></td><td>新增 <code>test:electron</code> / <code>test:renderer</code>，preflight/fixture/electron-build 切到 <code>vitest.electron.config.ts</code>。</td></tr>
            <tr><td><code>scripts/ci-select-vitest-tests.js</code></td><td><span class="badge b-orange">修改</span></td><td>增量选测输出从单一 <code>tests</code> 拆分为 <code>electron_tests</code> 与 <code>renderer_tests</code>。</td></tr>
            <tr><td><code>.github/workflows/pull-request-test.yml</code></td><td><span class="badge b-orange">修改</span></td><td>将单个 <code>ci-vitest</code> 拆为并行的 <code>ci-vitest-electron</code> 与 <code>ci-vitest-renderer</code> 两个 job，汇总评论分别展示结果。</td></tr>
            <tr><td><code>e2e/fixtures/__test__/ci-vitest-selection.test.mjs</code></td><td><span class="badge b-blue">同步更新</span></td><td>同步验证拆分后的双路选测输出。</td></tr>
            <tr><td><code>app/main</code> / <code>e2e</code> 下 <span id="nodeDirectiveCount2"></span> 个测试文件</td><td><span class="badge b-gray">可选清理</span></td><td>拆完后顶部的 <code>// @vitest-environment node</code> 可按需移除，非阻断项。</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <!-- TAB 3: 按模块分布 -->
  <section class="tab-panel" id="panel-modules">
    <div class="card">
      <div class="card-title">
        <span>各业务模块与基础目录测试分布（不含 alibaba）</span>
        <span class="badge b-gray" id="moduleCountBadge"></span>
      </div>
      <p class="card-sub">点击任意表头排序；<strong>点击任意模块行</strong>可直接跳转到「全量文件清单」并自动按该模块筛选。</p>
      <div class="control-row" style="margin-bottom:12px">
        <input type="search" id="moduleSearch" placeholder="搜索模块名，如 fuzzer、mitm、plugins、store、yakitUI..." />
        <select id="moduleSort">
          <option value="untested">按未测业务数 (A+B) 降序</option>
          <option value="B">按需先拆分 (B) 降序</option>
          <option value="A">按可直接测 (A) 降序</option>
          <option value="maxLoc">按最大文件行数降序</option>
          <option value="rateAsc">按测试覆盖率升序（最薄弱优先）</option>
          <option value="rateDesc">按测试覆盖率降序</option>
          <option value="name">按模块名字母序</option>
        </select>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>模块</th>
              <th class="num">总文件</th>
              <th class="num">已测 (直/间)</th>
              <th class="num">A 直接测</th>
              <th class="num">B 先拆后测</th>
              <th class="num">C 跳过</th>
              <th class="num">最大行数</th>
              <th style="min-width:150px">覆盖分布</th>
              <th class="num">业务测试率</th>
            </tr>
          </thead>
          <tbody id="moduleTbody"></tbody>
        </table>
      </div>
    </div>
  </section>

  <!-- TAB 4: 全量文件清单 -->
  <section class="tab-panel" id="panel-files">
    <div class="card">
      <div class="card-title">
        <span>全量渲染端源码文件检索（实时筛选）</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-xs" id="exportCsvBtn" type="button">导出当前 CSV</button>
          <button class="btn btn-xs" id="exportMdBtn" type="button">导出当前 Markdown</button>
        </div>
      </div>
      <div class="filter-bar">
        <div class="pill-row" id="quickPills"></div>
        <div class="control-row">
          <input type="search" id="fileSearch" placeholder="按文件路径、原因或建议模糊搜索，如 newPayload、shortcut、store..." />
          <select id="moduleFilter"><option value="">全部模块</option></select>
          <select id="fileSort">
            <option value="loc_desc">按行数降序</option>
            <option value="loc_asc">按行数升序</option>
            <option value="ipc_desc">按 IPC 数降序</option>
            <option value="heavy_desc">按重型控件数降序</option>
            <option value="hooks_desc">按 Hook 数降序</option>
            <option value="path_asc">按路径升序</option>
          </select>
          <button class="btn" id="resetFiltersBtn" type="button">重置</button>
        </div>
      </div>

      <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:8px" id="filterSummary"></div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>相对路径（相对于 <code>app/renderer/src/main/src/</code>）</th>
              <th>子分类</th>
              <th class="num">行数</th>
              <th class="num">IPC</th>
              <th class="num">重型</th>
              <th class="num">Hook</th>
              <th>判定原因</th>
              <th>建议测试 / 拆分方案</th>
            </tr>
          </thead>
          <tbody id="fileTbody"></tbody>
        </table>
      </div>
      <div class="pager" id="pager"></div>
    </div>
  </section>

  <!-- TAB 5: 拆分模式与落地路线 -->
  <section class="tab-panel" id="panel-roadmap">
    <div class="card">
      <div class="card-title">B 类文件的 4 种标准拆分模式</div>
      <p class="card-sub">不要为了单测强行 Mock 几十个内部依赖。先按以下四种模式切出纯逻辑/可注入边界，再为切出的部分编写稳定、低维护成本的测试用例。</p>
      <div class="grid-2">
        <div class="pattern-card">
          <h4><span>B1 · 重型控件 + 业务混写</span> <span class="badge b-red" id="b1Count"></span></h4>
          <p style="margin:0;font-size:13px;color:var(--text-muted)">Monaco / CodeMirror / Xterm / ECharts / 虚拟表 与数据聚合、查询构建、补全规则混在同一文件中。</p>
          <ul>
            <li><strong>怎么拆</strong>：将 ECharts <code>option</code> 生成、统计聚合、查询构造、词法/补全纯计算抽到 <code>*.helpers.ts</code>，控件挂载壳留薄。</li>
            <li><strong>拆完测什么</strong>：纯函数高覆盖 Vitest 单测；控件真实渲染/滚动/布局交给 E2E 或后续 Browser Mode。</li>
            <li><strong>典型文件</strong>：<code>DataStatistics.tsx</code>、<code>HTTPHistoryAnalysis.tsx</code>、<code>ForgeEditor.tsx</code>、<code>utils/monacoSpec/yakEditor.ts</code></li>
          </ul>
        </div>
        <div class="pattern-card">
          <h4><span>B2 · UI 与 IPC / gRPC 强耦合</span> <span class="badge b-orange" id="b2Count"></span></h4>
          <p style="margin:0;font-size:13px;color:var(--text-muted)">超大页面直接调用 <code>ipcRenderer</code> / <code>yakitBridge</code> / gRPC，同时塞进几十个 <code>useState</code> 与 <code>useEffect</code>。</p>
          <ul>
            <li><strong>怎么拆（四刀法）</strong>：① 参数校验/筛选映射 → <code>*.utils.ts</code>；② IPC/gRPC → 可注入 <code>*.service.ts</code>；③ 弹窗/步骤/Tab 状态机 → <code>useXxxController.ts</code>；④ 独立表单/卡片 → 受控子组件。</li>
            <li><strong>拆完测什么</strong>：纯转换单测 + Adapter 错误/重试单测 + <code>renderHook</code> 状态机测试 + 子组件 RTL 交互测试。</li>
            <li><strong>典型文件</strong>：<code>newPayload.tsx</code> (4598L)、<code>chatCS.tsx</code> (3361L)、<code>AuditCode.tsx</code> (3283L)、<code>YakRunnerCodeScan.tsx</code> (2957L)、<code>ruleManagement/template.tsx</code> (2708L)</li>
          </ul>
        </div>
        <div class="pattern-card">
          <h4><span>B3 · 超大组件 / Hook 密集</span> <span class="badge b-orange" id="b3Count"></span></h4>
          <p style="margin:0;font-size:13px;color:var(--text-muted)">虽无强 IPC 或重型编辑器依赖，但单文件行数 ≥ 350 或 Hook ≥ 12，职责过多导致用例脆弱。</p>
          <ul>
            <li><strong>怎么拆</strong>：按视觉/业务区块拆出受控子组件，表单校验规则和数据结构变换外提为纯函数。</li>
            <li><strong>拆完测什么</strong>：校验规则纯单测 + 受控子组件 RTL + <code>userEvent</code> 交互断言。</li>
            <li><strong>典型文件</strong>：<code>AccountAdminPage.tsx</code> (1559L)、<code>pluginHubList/funcTemplate.tsx</code> (1480L)、<code>utils/inputUtil.tsx</code> (944L)、<code>RemoteEngine.tsx</code> (449L)</li>
          </ul>
        </div>
        <div class="pattern-card">
          <h4><span>B4 · 大体积副作用 Hook / Service</span> <span class="badge b-purple" id="b4Count"></span></h4>
          <p style="margin:0;font-size:13px;color:var(--text-muted)">长流式订阅、批处理合帧、节流调度、导出/提取工具逻辑与 React 生命周期或文件 IO 纠缠。</p>
          <ul>
            <li><strong>怎么拆</strong>：把队列缓冲、批处理合帧、节流/重试状态机、格式转换抽成不依赖 React/IPC 的纯类或函数，Hook 仅负责绑定订阅与清理。</li>
            <li><strong>拆完测什么</strong>：配合 <code>vi.useFakeTimers()</code> 确定性验证乱序、背压、超时、取消订阅与内存清理。</li>
            <li><strong>典型文件</strong>：<code>useHoldGRPCStream.ts</code> (486L)、<code>useHttpVirtualTableHook.ts</code> (438L)、<code>useHoldBatchGRPCStream.ts</code> (359L)、<code>utils/exporter.tsx</code>、<code>utils/extractor.tsx</code></li>
          </ul>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">三阶段推荐落地路线图</div>
      <div class="roadmap-step">
        <span class="step-num p0">P0 基础</span>
        <div class="step-body">
          <h4>拆开 Electron 与渲染端 Vitest 配置 + 接通 PR 冒烟</h4>
          <p>落地 <code>vitest.electron.config.ts</code>、升级 <code>app/renderer/src/main/vitest.config.mts</code> 为唯一渲染端配置，并用根 <code>vitest.config.ts</code> 的 <code>projects</code> 聚合；同步拆分 <code>ci-select-vitest-tests.js</code> 与 <code>pull-request-test.yml</code> 的双路并行 job。同时可顺手把现成的 <code>test:e2e:electron:smoke</code> 接进主线 PR CI。</p>
        </div>
      </div>
      <div class="roadmap-step">
        <span class="step-num p1">P1 快赢</span>
        <div class="step-body">
          <h4>优先给 A 类公共基础设施补测（零重构、立刻见效）</h4>
          <p>推荐顺序：<code>store/</code>（14 个短小未测文件全覆盖）→ <code>utils/globalShortcutKey/</code>（整套纯逻辑未测）→ <code>services/yakChat.ts</code>、<code>i18n/namespaces.ts</code>、<code>utils/pluginUsageCache.ts</code>、轻量 <code>hook/</code>（<code>useRafPolling</code>、<code>useGetSetState</code>、<code>useLogger</code> 等）→ <code>engineLinkStartup/</code> 与 <code>components/yakitUI/</code> 低耦合组件。点击下方按钮可直接跳转筛出对应清单。</p>
          <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-xs btn-primary" type="button" data-jump-filter="A1">看 A1 纯逻辑清单</button>
            <button class="btn btn-xs" type="button" data-jump-filter="A2">看 A2 Store/Hook 清单</button>
            <button class="btn btn-xs" type="button" data-jump-module="store">看 store/ 未测文件</button>
            <button class="btn btn-xs" type="button" data-jump-module="engineLinkStartup">看 engineLinkStartup/</button>
          </div>
        </div>
      </div>
      <div class="roadmap-step">
        <span class="step-num p2">P2 攻坚</span>
        <div class="step-body">
          <h4>B 类按业务模块渐进「先拆后测」，不做大爆炸重构</h4>
          <p>每次只选 1~2 个高频模块（例如 <code>hook/useHold*GRPCStream</code>、<code>mitm</code>、<code>fuzzer</code>、<code>plugins</code> 或 <code>payloadManager</code>），保持原组件对外 props / 导出不变，先抽离纯计算/控制器/可注入 Service 并补足单测，配合回归测试小步交付。</p>
          <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-xs" type="button" data-jump-filter="B_SPLIT_FIRST">看全部 B 类待拆分</button>
            <button class="btn btn-xs" type="button" data-jump-filter="SUPER_MONOLITH">看全部超级巨石 (&gt;1000L)</button>
            <button class="btn btn-xs" type="button" data-jump-filter="INDIRECT">看仅被间接引用文件</button>
          </div>
        </div>
      </div>
    </div>
  </section>
</main>

<!-- Export Modal -->
<div class="modal-backdrop" id="exportModal">
  <div class="modal">
    <div class="modal-head">
      <span id="exportModalTitle">导出结果</span>
      <div style="display:flex;gap:8px">
        <button class="btn btn-xs btn-primary" id="copyExportBtn" type="button">复制全部</button>
        <button class="btn btn-xs" id="closeExportBtn" type="button">关闭</button>
      </div>
    </div>
    <div class="modal-body">
      <textarea id="exportTextarea" readonly></textarea>
    </div>
  </div>
</div>

<div class="toast" id="toast"></div>

<!-- prettier-ignore -->
<script id="audit-data" type="application/json">${escapeJsonForScript(payload)}</script>
<script>
(() => {
  const DATA = JSON.parse(document.getElementById('audit-data').textContent);
  const { meta, areas, modules, monoliths, records } = DATA;
  const { counts, subCounts } = meta;

  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const pct = (n, d) => d > 0 ? ((n / d) * 100).toFixed(1) + '%' : '0%';

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 1800);
  }

  function copyText(text, label = '已复制到剪贴板') {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(label)).catch(() => fallbackCopy(text, label));
    } else {
      fallbackCopy(text, label);
    }
  }
  function fallbackCopy(text, label) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(label); } catch { showToast('复制失败，请手动选中复制'); }
    document.body.removeChild(ta);
  }

  function catBadge(cat, ts) {
    if (cat === 'ALREADY_TESTED') {
      return ts === 'DIRECT'
        ? '<span class="badge b-green">已测 · 直接</span>'
        : '<span class="badge b-purple">已测 · 间接</span>';
    }
    if (cat === 'A_DIRECT_TESTABLE') return '<span class="badge b-blue">A · 直接可测</span>';
    if (cat === 'B_SPLIT_FIRST') return '<span class="badge b-orange">B · 先拆后测</span>';
    return '<span class="badge b-gray">C · 跳过</span>';
  }

  function subBadge(sc) {
    if (sc.startsWith('A1') || sc.startsWith('A2')) return \`<span class="badge b-blue">\${esc(sc)}</span>\`;
    if (sc.startsWith('A3') || sc.startsWith('A4')) return \`<span class="badge b-blue">\${esc(sc)}</span>\`;
    if (sc.startsWith('B1')) return \`<span class="badge b-red">\${esc(sc)}</span>\`;
    if (sc.startsWith('B2')) return \`<span class="badge b-orange">\${esc(sc)}</span>\`;
    if (sc.startsWith('B3')) return \`<span class="badge b-orange">\${esc(sc)}</span>\`;
    if (sc.startsWith('B4')) return \`<span class="badge b-purple">\${esc(sc)}</span>\`;
    if (sc === '已存在直接测试') return \`<span class="badge b-green">\${esc(sc)}</span>\`;
    if (sc === '仅被间接引用') return \`<span class="badge b-purple">\${esc(sc)}</span>\`;
    return \`<span class="badge b-gray">\${esc(sc)}</span>\`;
  }

  function stackBarHtml(tested, a, b, c, total, sm = false) {
    const cls = sm ? 'stack-bar stack-bar-sm' : 'stack-bar';
    const pT = total ? (tested / total) * 100 : 0;
    const pA = total ? (a / total) * 100 : 0;
    const pB = total ? (b / total) * 100 : 0;
    const pC = total ? (c / total) * 100 : 0;
    return \`<div class="\${cls}" title="已测 \${tested} / A \${a} / B \${b} / C \${c}">
      <div class="seg-tested" style="width:\${pT}%"></div>
      <div class="seg-a" style="width:\${pA}%"></div>
      <div class="seg-b" style="width:\${pB}%"></div>
      <div class="seg-c" style="width:\${pC}%"></div>
    </div>\`;
  }

  // Theme toggle
  const themeBtn = document.getElementById('themeToggle');
  themeBtn.addEventListener('click', () => {
    const root = document.documentElement;
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    themeBtn.textContent = next === 'dark' ? '☀️ 浅色模式' : '🌙 暗色模式';
    try { localStorage.setItem('yakit_audit_theme', next); } catch {}
  });
  try {
    const saved = localStorage.getItem('yakit_audit_theme');
    if (saved === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      themeBtn.textContent = '☀️ 浅色模式';
    }
  } catch {}

  // Tabs
  const tabs = document.querySelectorAll('.tab');
  const panels = document.querySelectorAll('.tab-panel');
  function switchTab(name) {
    tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    panels.forEach((p) => p.classList.toggle('active', p.id === 'panel-' + name));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  tabs.forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));

  // Header & Vitest tab meta
  document.getElementById('headerMeta').textContent =
    \`生成于 \${meta.generatedAt} · 扫描 \${meta.totalNonTestSrc} 个非测试源码文件 · 刷新：node docs/renderer-test-modernization/scripts/refresh-audit.mjs\`;
  document.getElementById('mainE2eCount').textContent = meta.mainE2eTestFileCount;
  document.getElementById('nodeDirectiveCount').textContent = meta.nodeEnvDirectiveCount;
  const nd2 = document.getElementById('nodeDirectiveCount2');
  if (nd2) nd2.textContent = meta.nodeEnvDirectiveCount;

  // Tab 1: KPI
  const kpiItems = [
    { label: '非测试源码总数', val: meta.totalNonTestSrc, desc: \`另有 \${meta.totalExistingTestFiles} 个测试/bench文件\`, color: 'var(--primary)' },
    { label: '已有测试覆盖', val: counts.ALREADY_TESTED, desc: \`直接 \${counts.DIRECT} · 仅间接 \${counts.INDIRECT} (\${pct(counts.ALREADY_TESTED, meta.totalNonTestSrc)})\`, color: 'var(--green)' },
    { label: 'A 类 · 可直接写测试', val: counts.A_DIRECT_TESTABLE, desc: \`占比 \${pct(counts.A_DIRECT_TESTABLE, meta.totalNonTestSrc)}（零拆分成本）\`, color: 'var(--blue)' },
    { label: 'B 类 · 需先拆分再测', val: counts.B_SPLIT_FIRST, desc: \`占比 \${pct(counts.B_SPLIT_FIRST, meta.totalNonTestSrc)}（含 \${counts.SUPER_MONOLITH} 个超级巨石）\`, color: 'var(--orange)' },
    { label: 'C 类 · 无需单测/跳过', val: counts.C_SKIP, desc: \`自研静态/类型 \${counts.C_SKIP_SELF} · alibaba \${counts.C_ALIBABA}\`, color: 'var(--gray)' },
    { label: '超级巨石 (≥1000行)', val: counts.SUPER_MONOLITH, desc: '不含 alibaba 与纯静态映射', color: 'var(--red)' },
  ];
  document.getElementById('kpiGrid').innerHTML = kpiItems.map((k) => \`
    <div class="kpi" style="--kpi-color:\${k.color}">
      <div class="kpi-label">\${esc(k.label)}</div>
      <div class="kpi-val">\${k.val}</div>
      <div class="kpi-desc">\${esc(k.desc)}</div>
    </div>
  \`).join('');

  document.getElementById('totalLabel').textContent = \`总计 \${meta.totalNonTestSrc} 个文件\`;
  document.getElementById('overallStack').innerHTML =
    \`<div class="seg-tested" style="width:\${(counts.ALREADY_TESTED / meta.totalNonTestSrc) * 100}%"></div>
     <div class="seg-a" style="width:\${(counts.A_DIRECT_TESTABLE / meta.totalNonTestSrc) * 100}%"></div>
     <div class="seg-b" style="width:\${(counts.B_SPLIT_FIRST / meta.totalNonTestSrc) * 100}%"></div>
     <div class="seg-c" style="width:\${(counts.C_SKIP / meta.totalNonTestSrc) * 100}%"></div>\`;
  document.getElementById('overallLegend').innerHTML = [
    ['var(--green)', \`已有测试 \${counts.ALREADY_TESTED} (\${pct(counts.ALREADY_TESTED, meta.totalNonTestSrc)})\`],
    ['var(--blue)', \`A 类直接可测 \${counts.A_DIRECT_TESTABLE} (\${pct(counts.A_DIRECT_TESTABLE, meta.totalNonTestSrc)})\`],
    ['var(--orange)', \`B 类先拆后测 \${counts.B_SPLIT_FIRST} (\${pct(counts.B_SPLIT_FIRST, meta.totalNonTestSrc)})\`],
    ['var(--gray-soft)', \`C 类跳过/静态 \${counts.C_SKIP} (\${pct(counts.C_SKIP, meta.totalNonTestSrc)})\`],
  ].map(([c, t]) => \`<span class="legend-item"><span class="swatch" style="background:\${c}"></span>\${esc(t)}</span>\`).join('');

  document.getElementById('subSummaryPills').innerHTML = Object.entries(subCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => \`<span class="reason-tag"><strong>\${esc(k)}</strong>: \${v}</span>\`)
    .join('');

  // Area bars
  document.getElementById('areaBars').innerHTML = areas.map((a) => \`
    <div class="area-row clickable-row" data-area-jump="\${esc(a.name)}">
      <div><strong>\${esc(a.name)}</strong> <span style="color:var(--text-soft);font-size:12px">(\${a.total})</span></div>
      <div>\${stackBarHtml(a.tested, a.A, a.B, a.C, a.total, true)}</div>
      <div class="area-nums">测 \${a.tested} · A \${a.A} · B \${a.B} · C \${a.C}</div>
    </div>
  \`).join('');
  document.querySelectorAll('[data-area-jump]').forEach((el) => {
    el.addEventListener('click', () => {
      const area = el.dataset.areaJump;
      state.filter = 'ALL';
      state.module = '';
      state.search = area === '(root)' ? '' : area + '/';
      document.getElementById('fileSearch').value = state.search;
      document.getElementById('moduleFilter').value = '';
      state.page = 1;
      renderQuickPills();
      renderFiles();
      switchTab('files');
    });
  });

  // Super monoliths table
  document.getElementById('monolithTbody').innerHTML = monoliths.map((m) => \`
    <tr class="clickable-row" data-mono-jump="\${esc(m.p)}">
      <td class="path-cell mono" style="font-size:12px">\${esc(m.p)}</td>
      <td>\${catBadge(m.c, m.ts)}</td>
      <td>\${m.ts === 'DIRECT' ? '直接' : m.ts === 'INDIRECT' ? '仅间接' : '未测'}</td>
      <td class="num"><strong>\${m.l}</strong></td>
      <td class="num">\${m.i}</td>
      <td class="num">\${m.w}</td>
      <td class="num">\${m.h}</td>
      <td class="advice-cell">\${esc(m.a)}</td>
    </tr>
  \`).join('');
  document.querySelectorAll('[data-mono-jump]').forEach((el) => {
    el.addEventListener('click', () => {
      state.filter = 'SUPER_MONOLITH';
      state.module = '';
      state.search = el.dataset.monoJump;
      document.getElementById('fileSearch').value = state.search;
      document.getElementById('moduleFilter').value = '';
      state.page = 1;
      renderQuickPills();
      renderFiles();
      switchTab('files');
    });
  });

  // B counts in roadmap
  document.getElementById('b1Count').textContent = (subCounts['B1_重型控件+业务混写'] || 0) + ' 个';
  document.getElementById('b2Count').textContent = (subCounts['B2_UI与IPC/gRPC强耦合'] || 0) + ' 个';
  document.getElementById('b3Count').textContent = (subCounts['B3_超大组件/Hook密集'] || 0) + ' 个';
  document.getElementById('b4Count').textContent = (subCounts['B4_大体积副作用Hook/Service'] || 0) + ' 个';

  // Tab 3: Modules
  const modSearch = document.getElementById('moduleSearch');
  const modSort = document.getElementById('moduleSort');
  document.getElementById('moduleCountBadge').textContent = \`共 \${modules.length} 个模块\`;

  function renderModules() {
    const q = modSearch.value.trim().toLowerCase();
    const s = modSort.value;
    let list = modules.filter((m) => !q || m.name.toLowerCase().includes(q));
    list.sort((a, b) => {
      const rateA = (a.tested + a.A + a.B) ? a.tested / (a.tested + a.A + a.B) : 1;
      const rateB = (b.tested + b.A + b.B) ? b.tested / (b.tested + b.A + b.B) : 1;
      switch (s) {
        case 'untested': return (b.A + b.B) - (a.A + a.B) || b.B - a.B;
        case 'B': return b.B - a.B || b.maxLoc - a.maxLoc;
        case 'A': return b.A - a.A || (b.A + b.B) - (a.A + a.B);
        case 'maxLoc': return b.maxLoc - a.maxLoc;
        case 'rateAsc': return rateA - rateB || (b.A + b.B) - (a.A + a.B);
        case 'rateDesc': return rateB - rateA || b.tested - a.tested;
        case 'name': return a.name.localeCompare(b.name);
        default: return 0;
      }
    });
    document.getElementById('moduleTbody').innerHTML = list.map((m) => {
      const bizTotal = m.tested + m.A + m.B;
      const rate = bizTotal ? ((m.tested / bizTotal) * 100).toFixed(1) + '%' : '-';
      return \`<tr class="clickable-row" data-mod-row="\${esc(m.name)}">
        <td><strong>\${esc(m.name)}</strong>\${m.sm ? \` <span class="badge b-red" style="font-size:11px;padding:1px 6px">巨石 \${m.sm}</span>\` : ''}</td>
        <td class="num">\${m.total}</td>
        <td class="num">\${m.tested} <span style="color:var(--text-soft);font-size:12px">(\${m.direct}/\${m.indirect})</span></td>
        <td class="num" style="color:var(--blue-text);font-weight:600">\${m.A}</td>
        <td class="num" style="color:var(--orange-text);font-weight:600">\${m.B}</td>
        <td class="num" style="color:var(--text-muted)">\${m.C}</td>
        <td class="num">\${m.maxLoc}</td>
        <td>\${stackBarHtml(m.tested, m.A, m.B, m.C, m.total, true)}</td>
        <td class="num">\${rate}</td>
      </tr>\`;
    }).join('');
    document.querySelectorAll('[data-mod-row]').forEach((el) => {
      el.addEventListener('click', () => {
        jumpToModule(el.dataset.modRow);
      });
    });
  }
  modSearch.addEventListener('input', renderModules);
  modSort.addEventListener('change', renderModules);
  renderModules();

  // Populate module filter dropdown
  const moduleFilter = document.getElementById('moduleFilter');
  modules.slice().sort((a, b) => a.name.localeCompare(b.name)).forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m.name;
    opt.textContent = \`\${m.name} (A:\${m.A} / B:\${m.B})\`;
    moduleFilter.appendChild(opt);
  });

  // Tab 4: Files explorer
  const PAGE_SIZE = 50;
  const state = { filter: 'ALL', module: '', search: '', sort: 'loc_desc', page: 1 };
  let lastFiltered = [];

  const FILTERS = [
    { id: 'ALL', label: '全部', fn: () => true },
    { id: 'A_DIRECT_TESTABLE', label: 'A类 直接测', fn: (r) => r.c === 'A_DIRECT_TESTABLE' },
    { id: 'A1', label: 'A1 纯逻辑', fn: (r) => r.sc.startsWith('A1') },
    { id: 'A2', label: 'A2 Hook/Store', fn: (r) => r.sc.startsWith('A2') },
    { id: 'A3', label: 'A3 展示组件', fn: (r) => r.sc.startsWith('A3') },
    { id: 'A4', label: 'A4 中等耦合', fn: (r) => r.sc.startsWith('A4') },
    { id: 'B_SPLIT_FIRST', label: 'B类 先拆后测', fn: (r) => r.c === 'B_SPLIT_FIRST' },
    { id: 'B1', label: 'B1 重型控件', fn: (r) => r.sc.startsWith('B1') },
    { id: 'B2', label: 'B2 IPC强耦合', fn: (r) => r.sc.startsWith('B2') },
    { id: 'B3', label: 'B3 超大组件', fn: (r) => r.sc.startsWith('B3') },
    { id: 'B4', label: 'B4 副作用Hook', fn: (r) => r.sc.startsWith('B4') },
    { id: 'SUPER_MONOLITH', label: '超级巨石(>1000L)', fn: (r) => r.sm === 1 },
    { id: 'INDIRECT', label: '仅间接引用', fn: (r) => r.ts === 'INDIRECT' },
    { id: 'DIRECT', label: '直接已测', fn: (r) => r.ts === 'DIRECT' },
    { id: 'C_SKIP', label: 'C类 跳过', fn: (r) => r.c === 'C_SKIP' },
  ];
  const filterCounts = Object.fromEntries(FILTERS.map((f) => [f.id, records.filter(f.fn).length]));

  function renderQuickPills() {
    document.getElementById('quickPills').innerHTML = FILTERS.map((f) => \`
      <button type="button" class="pill \${state.filter === f.id ? 'active' : ''}" data-pill="\${f.id}">
        \${esc(f.label)}<span class="pill-count">(\${filterCounts[f.id]})</span>
      </button>
    \`).join('');
    document.querySelectorAll('[data-pill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filter = btn.dataset.pill;
        state.page = 1;
        renderQuickPills();
        renderFiles();
      });
    });
  }

  function getFiltered() {
    const fObj = FILTERS.find((x) => x.id === state.filter) || FILTERS[0];
    const q = state.search.trim().toLowerCase();
    const list = records.filter((r) => {
      if (!fObj.fn(r)) return false;
      if (state.module && r.m !== state.module) return false;
      if (q) {
        const hay = (r.p + ' ' + r.sc + ' ' + r.r.join(' ') + ' ' + r.a).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    list.sort((a, b) => {
      switch (state.sort) {
        case 'loc_desc': return b.l - a.l || a.p.localeCompare(b.p);
        case 'loc_asc': return a.l - b.l || a.p.localeCompare(b.p);
        case 'ipc_desc': return b.i - a.i || b.l - a.l;
        case 'heavy_desc': return b.w - a.w || b.l - a.l;
        case 'hooks_desc': return b.h - a.h || b.l - a.l;
        case 'path_asc': return a.p.localeCompare(b.p);
        default: return 0;
      }
    });
    return list;
  }

  function renderFiles() {
    const filtered = getFiltered();
    lastFiltered = filtered;
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    const start = (state.page - 1) * PAGE_SIZE;
    const slice = filtered.slice(start, start + PAGE_SIZE);

    document.getElementById('filterSummary').textContent =
      \`共命中 \${filtered.length} 个文件，当前显示第 \${filtered.length ? start + 1 : 0}–\${Math.min(start + PAGE_SIZE, filtered.length)} 条（第 \${state.page} / \${totalPages} 页）\`;

    document.getElementById('fileTbody').innerHTML = slice.length
      ? slice.map((r) => \`
        <tr>
          <td class="path-cell">
            <div style="display:flex;align-items:flex-start;gap:6px;justify-content:space-between">
              <span class="mono" style="font-size:12px">\${esc(r.p)}\${r.sm ? ' <span class="badge b-red" style="font-size:10px;padding:0 5px">巨石</span>' : ''}</span>
              <button type="button" class="btn btn-xs" data-copy-path="\${esc(r.f)}" title="复制完整相对路径">复制</button>
            </div>
          </td>
          <td>\${subBadge(r.sc)}</td>
          <td class="num">\${r.l}</td>
          <td class="num">\${r.i || '-'}</td>
          <td class="num">\${r.w || '-'}</td>
          <td class="num">\${r.h || '-'}</td>
          <td>\${r.r.map((x) => \`<span class="reason-tag">\${esc(x)}</span>\`).join('')}</td>
          <td class="advice-cell">\${esc(r.a)}</td>
        </tr>
      \`).join('')
      : '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:32px">没有匹配的文件，试试放宽筛选条件。</td></tr>';

    document.querySelectorAll('[data-copy-path]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        copyText(btn.dataset.copyPath, '已复制路径：' + btn.dataset.copyPath);
      });
    });

    const pager = document.getElementById('pager');
    pager.innerHTML = \`
      <div>每页 \${PAGE_SIZE} 条 · 共 \${totalPages} 页</div>
      <div style="display:flex;gap:6px;align-items:center">
        <button class="btn btn-xs" id="pgFirst" \${state.page <= 1 ? 'disabled' : ''}>首页</button>
        <button class="btn btn-xs" id="pgPrev" \${state.page <= 1 ? 'disabled' : ''}>上一页</button>
        <span style="padding:0 6px">\${state.page} / \${totalPages}</span>
        <button class="btn btn-xs" id="pgNext" \${state.page >= totalPages ? 'disabled' : ''}>下一页</button>
        <button class="btn btn-xs" id="pgLast" \${state.page >= totalPages ? 'disabled' : ''}>末页</button>
      </div>
    \`;
    document.getElementById('pgFirst')?.addEventListener('click', () => { state.page = 1; renderFiles(); });
    document.getElementById('pgPrev')?.addEventListener('click', () => { if (state.page > 1) { state.page--; renderFiles(); } });
    document.getElementById('pgNext')?.addEventListener('click', () => { if (state.page < totalPages) { state.page++; renderFiles(); } });
    document.getElementById('pgLast')?.addEventListener('click', () => { state.page = totalPages; renderFiles(); });
  }

  function jumpToModule(modName) {
    state.filter = 'ALL';
    state.module = modName;
    state.search = '';
    state.page = 1;
    document.getElementById('moduleFilter').value = modName;
    document.getElementById('fileSearch').value = '';
    renderQuickPills();
    renderFiles();
    switchTab('files');
  }

  document.getElementById('fileSearch').addEventListener('input', (e) => {
    state.search = e.target.value;
    state.page = 1;
    renderFiles();
  });
  moduleFilter.addEventListener('change', (e) => {
    state.module = e.target.value;
    state.page = 1;
    renderFiles();
  });
  document.getElementById('fileSort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    state.page = 1;
    renderFiles();
  });
  document.getElementById('resetFiltersBtn').addEventListener('click', () => {
    state.filter = 'ALL';
    state.module = '';
    state.search = '';
    state.sort = 'loc_desc';
    state.page = 1;
    document.getElementById('fileSearch').value = '';
    moduleFilter.value = '';
    document.getElementById('fileSort').value = 'loc_desc';
    renderQuickPills();
    renderFiles();
  });

  document.querySelectorAll('[data-jump-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.jumpFilter;
      state.module = '';
      state.search = '';
      state.page = 1;
      moduleFilter.value = '';
      document.getElementById('fileSearch').value = '';
      renderQuickPills();
      renderFiles();
      switchTab('files');
    });
  });
  document.querySelectorAll('[data-jump-module]').forEach((btn) => {
    btn.addEventListener('click', () => jumpToModule(btn.dataset.jumpModule));
  });

  // Export modal
  const exportModal = document.getElementById('exportModal');
  const exportTextarea = document.getElementById('exportTextarea');
  const exportModalTitle = document.getElementById('exportModalTitle');

  function openExport(title, text) {
    exportModalTitle.textContent = title;
    exportTextarea.value = text;
    exportModal.classList.add('open');
  }
  document.getElementById('closeExportBtn').addEventListener('click', () => exportModal.classList.remove('open'));
  exportModal.addEventListener('click', (e) => { if (e.target === exportModal) exportModal.classList.remove('open'); });
  document.getElementById('copyExportBtn').addEventListener('click', () => copyText(exportTextarea.value, '已复制导出内容'));

  document.getElementById('exportCsvBtn').addEventListener('click', () => {
    const csvCell = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const header = ['path', 'category', 'subCategory', 'testStatus', 'loc', 'ipc', 'heavy', 'hooks', 'superMonolith', 'reasons', 'advice'].join(',');
    const rows = lastFiltered.map((r) => [
      r.f, r.c, r.sc, r.ts, r.l, r.i, r.w, r.h, r.sm, r.r.join('; '), r.a,
    ].map(csvCell).join(','));
    openExport(\`导出 CSV（共 \${lastFiltered.length} 条）\`, [header, ...rows].join('\\n'));
  });

  document.getElementById('exportMdBtn').addEventListener('click', () => {
    const mdCell = (v) => String(v ?? '').replace(/\|/g, '\\\\|').replace(/\\r?\\n/g, ' ');
    const header = '| 路径 | 子分类 | 状态 | 行数 | IPC | 重型 | Hook | 原因 | 建议 |\\n| :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- | :--- |';
    const rows = lastFiltered.map((r) =>
      \`| \${mdCell(r.p)} | \${mdCell(r.sc)} | \${mdCell(r.ts)} | \${r.l} | \${r.i} | \${r.w} | \${r.h} | \${mdCell(r.r.join('；'))} | \${mdCell(r.a)} |\`,
    );
    openExport(\`导出 Markdown（共 \${lastFiltered.length} 条）\`, [header, ...rows].join('\\n'));
  });

  renderQuickPills();
  renderFiles();
})();
</script>
</body>
</html>`
}

const data = scanRenderer()
fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true })
const html = buildHtml(data)
fs.writeFileSync(OUTPUT_PATH, html, 'utf8')

const summary = {}
const subSummary = {}
let superMonoliths = 0
for (const r of data.records) {
  summary[r.c] = (summary[r.c] || 0) + 1
  subSummary[r.sc] = (subSummary[r.sc] || 0) + 1
  if (r.sm) superMonoliths++
}
console.log('Generated:', OUTPUT_PATH)
console.log('Size (bytes):', fs.statSync(OUTPUT_PATH).size)
console.log('Total non-test source files:', data.totalNonTestSrc)
console.log('Total existing test files:', data.totalExistingTestFiles)
console.log('Main/E2E test files:', data.mainE2eTestFileCount, 'with @vitest-environment node:', data.nodeEnvDirectiveCount)
console.log('Read errors:', data.readErrors.length)
console.log('Category counts:', summary)
console.log('SubCategory counts:', subSummary)
console.log('Super monoliths (>=1000L, non-alibaba, non-C):', superMonoliths)
