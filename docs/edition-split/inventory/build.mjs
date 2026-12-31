import fs from 'node:fs'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const dir = dirname(fileURLToPath(import.meta.url))

if (import.meta.main) {
  const data = JSON.parse(fs.readFileSync(resolve(dir, 'pages.json'), 'utf8'))
  const { html, sourceCount } = buildInventory(data)
  fs.writeFileSync(resolve(dir, 'index.html'), html)
  console.log(
    data.routes.length,
    '个路由实现，',
    data.implementationAudit.reconciliation.unresolved.length,
    '个待核实功能，',
    sourceCount,
    '个当前源码文件',
  )
}

function validateInventory(data) {
  const audit = data.implementationAudit
  const editions = Object.keys(data.editions)
  const rows = [...data.routes, ...audit.directViews]
  const files = new Map()
  function checkSource(ref) {
    const file = typeof ref === 'string' ? ref : ref?.file
    assert(
      typeof file === 'string' && /^(app|cli)\/[\w.@/-]+$/.test(file) && !file.split('/').includes('..'),
      '无效的源码路径 ' + file,
    )
    if (!files.has(file)) files.set(file, fs.readFileSync(resolve(dir, '../../..', file), 'utf8'))
    if (typeof ref === 'string') return

    assert(Array.isArray(ref.keywords) && ref.keywords.length, file + ' 缺少源码关键字')
    for (const keyword of ref.keywords) {
      assert(typeof keyword === 'string' && keyword.trim(), file + ' 源码关键字不能为空')
      assert(files.get(file).includes(keyword), file + ' 找不到源码关键字 ' + keyword)
    }
  }

  // 旧清单的 original 只用于追溯，不能作为当前源码证据。
  function checkSources(record) {
    for (const [key, value] of Object.entries(record)) {
      if (key === 'original') continue
      if (key === 'sources' || key === 'evidence') {
        assert(Array.isArray(value), key + ' 必须是源码引用数组')
        value.forEach(checkSource)
      } else if (value && typeof value === 'object') {
        checkSources(value)
      }
    }
  }
  for (const row of data.routes) checkSource(row.source)
  checkSources(data)
  assert.equal(editions.length, 6)
  for (const row of data.startup) {
    for (const e of editions) {
      const cell = row.editions[e]
      const label = row.name + ' / ' + e
      assert(['行为已核实', '待核实'].includes(cell?.status), label)
      if (cell.status === '行为已核实') {
        assert(cell.review?.sources?.length && (cell.review.description || cell.original?.description), label)
      }
    }
  }
  for (const [items, field] of [
    [data.routes, 'route'],
    [audit.directViews, 'identifier'],
  ]) {
    for (const row of items) {
      for (const key of [field, 'component', 'path']) {
        assert(typeof row[key] === 'string' && row[key].trim(), (row[field] || row.name) + ' 缺少有效的 ' + key)
      }
    }
  }
  for (const row of [...rows, ...data.startup]) {
    assert.deepEqual(Object.keys(row.editions).sort(), [...editions].sort(), row.name)
    if (row.component) assert(fs.existsSync(resolve(dir, '../../..', row.path)), row.path)
  }
  // 先把每条待核实记录定位到唯一的实现和版本格，再逐格核对状态，避免漏项和多余记录。
  const pendingCells = new Set()
  for (const item of audit.reconciliation.unresolved) {
    const label = '待核实 ' + item.identifier + ' / ' + item.component
    const matches = rows.filter(
      (row) => (row.route || row.identifier) === item.identifier && row.component === item.component,
    )
    assert.equal(matches.length, 1, label + ' 无法唯一定位页面')
    assert(Array.isArray(item.editions) && item.editions.length, label + ' 缺少版本')
    assert(Array.isArray(item.missing) && item.missing.length, label + ' 缺少待核实说明')
    for (const e of item.editions) {
      const cell = matches[0].editions[e]
      assert(editions.includes(e) && !pendingCells.has(cell), label + ' 版本无效或重复 ' + e)
      pendingCells.add(cell)
    }
  }
  for (const e of editions) {
    const known = new Set(['工作区', '消息中心', '引擎'])
    for (let i = 0; i < data.routes.length; i++) {
      const before = known.size
      for (const row of data.routes) {
        if (row.paths.some((p) => p.editions.includes(e) && p.status === '已核实' && known.has(p.from)))
          known.add(row.route)
      }
      if (known.size === before) break
    }
    for (const row of rows) {
      const label = (row.route || row.identifier) + ' / ' + e
      const c = row.editions[e]
      assert(c && ['可达', '不可达', '待核实'].includes(c.status), label)
      assert.equal(pendingCells.has(c), c.status === '待核实', label + ' 与待核实记录不一致')
      if (row.route) {
        const verified = row.paths.filter((p) => p.status === '已核实' && p.editions.includes(e))
        assert.equal(verified.length > 0, c.status === '可达', label)
        assert(
          verified.every((p) => known.has(p.from) && p.sources.length),
          label,
        )
      } else if (c.status === '可达') {
        assert(
          c.entries?.length && c.entries.every((id) => row.entries.some((x) => x.id === id && x.sources.length)),
          label,
        )
      }
      if (c.status === '不可达') assert(c.reason && c.sources?.length, label)
      if (c.status === '待核实' && !row.route) assert(c.gap && c.sources?.length, label)
    }
  }
  // 核对说明中的汇总必须与实际展示的版本格一致。
  const merged = audit.reconciliation.merged
  for (const [rows, totals, pending] of [
    [data.routes, merged.routeCells, merged.pendingRouteCells],
    [audit.directViews, merged.directViewCells, merged.pendingDirectViewCells],
  ]) {
    const counts = { 可达: 0, 待核实: 0, 不可达: 0 }
    for (const row of rows) {
      for (const cell of Object.values(row.editions)) counts[cell.status]++
    }
    assert.deepEqual(totals, counts, '请同步 pages.json 的版本格汇总')
    assert.equal(pending, counts.待核实, '请同步 pages.json 的待核实版本格数量')
  }
  assert.equal(
    data.routes.flatMap((row) => row.paths.filter((z) => !z.resolution && z.status === '待核实')).length,
    merged.pendingPathItems,
    '请同步 pages.json 的待查路径数量',
  )
  for (const [row, cells] of reviewIndex(data)) {
    checkEntryGroups(row.entryGroups, Object.keys(row.editions), row.name)
    for (const [e, c] of Object.entries(row.editions)) {
      const rule = cells[e]
      const label = row.name + ' / ' + e
      const decision = c.review?.decision?.match(/SCOPE-\d+/)?.[0]
      if (decision) assert(rule?.basis.includes(decision), '缺少排除依据 ' + label)
      if (!rule) continue
      assert(['待移除', '缺少入口', '其他调整', '回归验证', '需要确认'].includes(rule.kind), label)
      assert(rule.requirement && rule.action && rule.basis && (c.review?.sources?.length || c.sources?.length), label)
      if (rule.kind === '待移除') assert(decision && c.status === '不可达', label)
      if (!rule.current) assert(rule.kind === '回归验证' && c.status === '可达', label)
      checkEntryGroups(rule.entryGroups, rule.editions, label)
    }
  }
  return files.size
}

// 复用原盘点的证据。路由有多种实现时，必须指定组件，不能按数组位置匹配。
function reviewIndex(p) {
  const subjects = [...p.routes, ...p.implementationAudit.directViews, ...p.startup]
  const index = new Map(subjects.map((x) => [x, {}]))
  for (const rule of p.splitReview) {
    for (const target of rule.targets) {
      const matches = subjects.filter(
        (x) =>
          (x.route || (x.entries ? x.identifier : x.name)) === target &&
          (!rule.component || rule.component === x.component),
      )
      if (matches.length !== 1) throw new Error('无法唯一定位拆版对照项 ' + target)
      const cells = index.get(matches[0])
      for (const e of rule.editions) {
        if (!p.editions[e] || cells[e]) throw new Error('拆版对照版本无效或重复 ' + target + ' / ' + e)
        cells[e] = rule
      }
    }
  }
  return index
}

function checkEntryGroups(groups, editions, label) {
  for (const group of groups || []) {
    assert(['待移除', '保留', '当前行为'].includes(group.kind) && group.title && group.items?.length, label)
    if (group.editions) assert(group.editions.length && group.editions.every((k) => editions.includes(k)), label)
  }
}

export function buildInventory(data) {
  const sourceCount = validateInventory(data)
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Yakit · 六版页面清单</title>
<style>
:root{color-scheme:dark;--bg:#17181c;--panel:#1e2025;--rail:#1b1c21;--line:#32343b;--hover:#272930;--fg:#f3f4f6;--text:#d4d6dc;--muted:#a4a8b5;--accent:#ff9c64;--sel:#392b25;--ok:#63d6ad;--amb:#f7c16b;--blue:#91baff;--violet:#c8acff}
:root.light{color-scheme:light;--bg:#fff;--panel:#f6f7fa;--rail:#f7f8fa;--line:#e0e3ea;--hover:#eff1f5;--fg:#191c24;--text:#353c49;--muted:#646c7a;--accent:#b4400c;--sel:#ffede2;--ok:#087451;--amb:#955706;--blue:#225cad;--violet:#7a44ad}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif}
button,input,select{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 11px;min-width:0}
input{width:100%}button,select,summary{cursor:pointer}button:hover,summary:hover{color:var(--fg);background:var(--hover)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
button.on,.sel{background:var(--sel);color:var(--accent)}button.on{border-color:var(--accent)}
aside{position:fixed;inset:0 auto 0 0;background:var(--rail);width:233px;border-right:1px solid var(--line);padding:19px 14px;overflow:auto;z-index:4}
.brand{font-weight:700;font-size:17px;display:flex;align-items:center;gap:10px;color:var(--fg);margin:1px 9px 24px}
.brand svg{width:30px;height:30px}
nav button{background:none;border:0;display:flex;align-items:center;gap:10px;text-align:left;width:100%;margin:2px 0;padding:8px 11px}
nav button.on{font-weight:600}
nav b{margin-left:auto;font-size:12px;font-variant-numeric:tabular-nums;font-weight:500}
nav .group{font-size:12px;color:var(--muted);margin:22px 11px 6px}
.dot{width:8px;height:8px;border-radius:50%;flex:none;background:var(--color)}
svg{width:17px;height:17px;vertical-align:middle;flex-shrink:0}
main{margin-left:233px}
header,.row,.toolbar,.spread{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header{justify-content:space-between;padding:13px clamp(18px,3.3vw,56px);border-bottom:1px solid var(--line);color:var(--muted);font-size:13px}
header button{padding:5px 10px;background:none}
article{max-width:1580px;padding:26px clamp(18px,3.3vw,56px) 60px;margin:auto}
.spread{justify-content:space-between}
h1,h2,h3,strong{color:var(--fg)}h1{font-size:26px;letter-spacing:.01em;margin:0 0 4px}h2{font-size:17px;margin:22px 0 9px}h3{font-size:15px;margin:10px 0}p{margin:5px 0 12px}
.sub,small{color:var(--muted);font-size:13px}
.toolbar{margin:18px 0 12px}.toolbar input{flex:1 1 185px}.toolbar select{max-width:100%}
.report{background:var(--panel);border-radius:10px;padding:13px 17px;margin:16px 0;border-left:3px solid var(--accent)}
.report p{margin:3px 0}
.box{border:1px solid var(--line);border-radius:11px;overflow:auto;margin:10px 0;max-height:84vh}
.box th{position:sticky;top:0;z-index:1}
.box .matrix th:first-child{z-index:2}
.matrix td:last-child small{display:block;font-size:11px;max-width:112px;margin:3px auto 0}
table{border-collapse:separate;border-spacing:0;width:100%;font-size:13px}
th,td{text-align:left;border-bottom:1px solid var(--line);padding:11px 13px;vertical-align:middle}
th{font-size:12px;color:var(--muted);font-weight:500;background:var(--panel);white-space:nowrap}
tr:last-child td{border-bottom:0}
.data{cursor:pointer}.data:hover td,.data:focus-within td{background:var(--hover)}
td strong{font-size:14px}code{font:12px/1.5 Consolas,monospace;overflow-wrap:anywhere;color:var(--muted)}
.matrix{min-width:816px}.matrix td,.matrix th{text-align:center;padding:9px 4px}
.matrix :is(th,td):first-child{text-align:left;position:sticky;left:0;background:var(--bg);padding-left:14px;min-width:168px;max-width:215px;box-shadow:1px 0 var(--line)}
.matrix th:first-child{background:var(--panel)}.matrix th button{border:none;background:none;padding:3px;font-size:12px}.matrix th button:hover{color:var(--accent)}
.matrix .dot{display:inline-block;margin-right:4px}
td .link{padding:0;background:none;border:0;font-weight:600;text-align:left;color:var(--fg);font-size:14px}
.link:hover{color:var(--accent)}
.pill{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;font-size:12px;line-height:21px;color:var(--ink,var(--muted));background:color-mix(in srgb,currentColor 10%,transparent);border-radius:5px;padding:1px 7px;border:0}
.yes{--ink:var(--ok)}.maybe{--ink:var(--amb)}.blue{--ink:var(--blue)}.violet{--ink:var(--violet)}
.matrix .pill{padding:2px 8px}.matrix .pill:hover{outline:1px solid currentColor}
.row{gap:7px}.compact button{padding:5px 10px;font-size:13px}
.tag{display:inline-block;font-size:12px;color:var(--muted);margin-right:10px}
.counts{display:flex;gap:7px;flex-wrap:wrap;margin:17px 0}
.counts button{flex:1;min-width:116px;text-align:left;padding:10px 12px;line-height:1.4;font-size:13px}
.counts b{font-size:21px;display:block;margin-bottom:3px;font-weight:600}
.counts small{font-size:12px;display:block;margin-top:3px}
.checklist{table-layout:fixed}
.checklist th:first-child{width:26%}.checklist th:nth-child(2){width:32%}
.checklist td{vertical-align:top}.checklist p{margin:5px 0 0}
.checklist small{display:block;font-size:12px;margin-top:5px}
.checklist .row{font-size:12px;color:var(--muted);margin-bottom:4px}
.filters{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-top:16px}
.filters button{text-align:left;font-size:13px;padding:10px 12px}
.filters b{display:block;font-size:22px;line-height:1.35;font-variant-numeric:tabular-nums}
.filters button.on b{color:var(--accent)}
.context{display:flex;gap:14px;margin:6px 0}.context strong{white-space:nowrap}
@media(max-width:1150px){.filters{grid-template-columns:repeat(3,1fr)}}
@media(max-width:720px){
  .filters{grid-template-columns:repeat(2,1fr)}
  .filters button{padding:7px 9px;font-size:12px}.filters b{font-size:18px}
  .checklist,.checklist tbody,.checklist tr,.checklist td{display:block}
  .checklist thead{display:none}.checklist td{padding:6px 12px;border:0}
  .checklist td:first-child{background:var(--panel);padding:10px 12px}
  .checklist td:last-child{padding-bottom:13px;border-bottom:1px solid var(--line)}
  .checklist td[data-label]::before{content:attr(data-label);color:var(--muted);font-size:12px;display:block;margin-bottom:3px}
}
.list{border:1px solid var(--line);border-radius:10px;margin:11px 0}
.list>details,.item{padding:13px 16px;border-bottom:1px solid var(--line)}
.list>details:last-child,.item:last-child{border:0}
summary{font-weight:500;color:var(--fg);overflow-wrap:anywhere}
details[open]>summary{margin-bottom:9px}
.item .row{margin-bottom:6px}
pre,.source{font:12px/1.6 Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;padding:10px;background:var(--panel);border-radius:7px}
.sources summary{font-size:12px;color:var(--muted)}
.empty{padding:32px;text-align:center;color:var(--muted)}
dialog{background:var(--bg);color:var(--text);border:0;border-left:1px solid var(--line);width:min(690px,96vw);max-width:100%;height:100dvh;max-height:100dvh;margin:0 0 0 auto;padding:0;overflow-wrap:anywhere}
dialog::backdrop{background:#090b1099}
dialog header{position:sticky;top:0;background:var(--bg);z-index:1;padding:15px 22px}
dialog section{padding:19px 22px 44px}
.entry-group ul{margin:6px 0 0;padding-left:20px}.entry-group li+li{margin-top:5px}
body:has(dialog[open]){overflow:hidden}
#openNav{display:none}
#veil{display:none}
.comp{min-width:540px;table-layout:fixed}.comp td{vertical-align:top;overflow-wrap:anywhere}.comp td:first-child{width:25%}
.comp .hint{margin:7px 0;color:var(--muted)}
#results{overflow-wrap:anywhere}
@media(max-width:1040px){aside{transform:translateX(-100%)}main{margin:0}#openNav{display:inline-block}.navOpen aside{transform:none}.navOpen #veil{display:block;position:fixed;inset:0;background:#08091288;z-index:3}}
@media(max-width:640px){article{padding:18px 12px}header{padding:10px 12px;gap:5px}header .crumb{display:none}h1{font-size:22px}.counts button{min-width:30%;padding:7px}.counts small{display:none}.toolbar{gap:6px}.toolbar input{flex-basis:100%}.matrix :is(th,td):first-child{min-width:124px;max-width:132px}.box{font-size:12px}td,th{padding:9px}.hideSmall{display:none}.item{padding:12px}}
</style>
</head>
<body>
<div id="veil" data-action="nav"></div>
<aside><div class="brand"><svg viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="8" fill="#ff9254"/><path d="m6 11 10-5 10 5-10 5zM6 16l10 5 10-5M6 21l10 5 10-5" stroke="#241a15" stroke-width="2.1" stroke-linejoin="round"/></svg>Yakit 页面清单</div><nav id="nav"></nav></aside>
<main>
<header><div class="row"><button data-action="nav" id="openNav">目录</button><span class="crumb">拆版盘点　/　<span id="crumb"></span></span></div>
<div class="row"><code>${data.baseline.projectCommit}</code><button data-action="sources" id="source">显示源码</button><button data-action="theme" id="theme">浅色</button></div></header>
<article><div id="intro"></div><div id="controls"></div><div id="results" aria-live="polite"></div></article>
</main>
<dialog id="detail"></dialog>
<script type="application/json" id="inventory">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>
<script>(${app.toString()})(${reviewIndex.toString()})</script>
</body>
</html>
`
  return { html, sourceCount }
}

function app(reviewIndex) {
  const $ = (id) => document.getElementById(id)
  const p = JSON.parse($('inventory').textContent)
  const a = p.implementationAudit,
    review = a.reconciliation
  const E = ['yakit', 'yakitEE', 'yakitSE', 'irify', 'irifyEE', 'memfit']
  const names = ['Yakit', 'Yakit EE', 'Yakit SE', 'IRify', 'IRify EE', 'Memfit']
  const colors = ['#f28a45', '#e76964', '#d7a640', '#a48bfa', '#768cea', '#56b1e8']
  const short = (e) => names[E.indexOf(e)] || '全部版本'
  const esc = (v) =>
    String(v ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  const dot = (e) => '<i class="dot" style="--color:' + colors[E.indexOf(e)] + '"></i>'
  const pill = (txt, c = '') => '<span class="pill ' + c + '">' + esc(txt) + '</span>'
  const tone = (s) => (s === '可达' ? 'yes' : s === '待核实' || s === '待移除' ? 'maybe' : '')
  const badge = (s) => pill(s, tone(s))
  const yes = '可达',
    wait = '待核实',
    no = '不可达'
  const rows = [...p.routes, ...a.directViews]
  const key = (x) => x.route || x.identifier || x.name
  const displayNames = {
    DB_HTTPHistory: 'HTTP History',
    MITMHacker: 'MITM V2（交互式劫持）',
    YakRunner_Project_Manager: '审计项目管理',
    Irify_AI_Code_Audit: 'AI 代码审计',
    AI_Agent: '独立 AI 会话（AIAgent）',
    Ssa_Result_Diff: 'SSA 结果对比',
    SSA_Compile_History: 'SSA 项目编译历史',
    MCP_History: 'MCP 调用历史',
  }
  const displayName = (x) => displayNames[x.route] || x.name
  const status = (x, e) => x.editions[e].status
  const rules = reviewIndex(p)
  const subjects = [...rules.keys()]
  const needsWork = ['缺少入口', '待移除', '其他调整']
  const kindOf = (x, e) => {
    if (status(x, e) === wait) return '需要确认'
    return rules.get(x)[e]?.kind || '沿用盘点'
  }
  const displayStatus = (x, e) => (kindOf(x, e) === '待移除' ? '待移除' : status(x, e))
  const pageStates = [yes, '待移除', no]
  const checks = subjects.flatMap((x) => E.map((e) => ({ x, e, kind: kindOf(x, e) })))
  const inGroup = (item, group) => !group || (group === '待处理' ? needsWork.includes(item.kind) : item.kind === group)
  const workCount = checks.filter((item) => inGroup(item, '待处理')).length
  const keys = (x, s) => E.filter((e) => status(x, e) === s)
  const todo = (x, e) =>
    review.unresolved.find((u) => u.identifier === key(x) && u.component === x.component && u.editions.includes(e))
  const paths = (x, e) =>
    x.route
      ? x.paths.filter((z) => z.editions.includes(e) && !z.resolution)
      : x.entries
          .filter((z) => x.editions[e].entries?.includes(z.id))
          .map((z) => ({ ...z, kind: x.kind, status: '已核实' }))
  const verified = (x, e) => paths(x, e).filter((z) => z.status === '已核实')
  const unresolved = (x, e) => paths(x, e).filter((z) => z.status === wait)
  function ownership(x) {
    const n = keys(x, yes).length
    if (keys(x, no).length === E.length) return '六版均排除'
    return n === E.length ? '六版共有' : n === 1 && !keys(x, wait).length ? '单版独有' : n > 1 ? '部分共用' : '未定'
  }
  function trigger(x, e) {
    if (status(x, e) !== yes) return status(x, e)
    const v = verified(x, e),
      m = v.some((z) => z.kind === '菜单'),
      n = v.some((z) => z.kind !== '菜单')
    if (m && n) return '两者都有'
    if (unresolved(x, e).some((z) => (z.kind === '菜单') !== m)) return '入口未定'
    return m ? '仅菜单' : '仅非菜单'
  }
  const symbols = {
    review: 'M5 3h14v18H5zM8 8l2 2 5-5M8 14h8M8 17h5',
    all: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    compare: 'M3 7h17l-4-4M21 17H4l4 4',
    pending: 'M4 4h16v17H4zM8 9h8M8 13h5M8 17h3',
    side: 'M4 5h16v14H4zM4 10h16M10 10v9',
    startup: 'M6 4v16l14-8z',
    windows: 'M3 4h18v16H3zM3 9h18',
    notes: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4',
  }
  const icon = (k) =>
    '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    symbols[k] +
    '"/></svg>'
  const sidePaths = p.routes.flatMap((row) =>
    row.paths.filter((z) => !z.resolution && z.status === wait).map((z) => ({ row, z })),
  )
  const titles = {
    review: '拆版对照',
    all: '六版总览',
    compare: '两版对比',
    pending: '页面待核实',
    side: '弹窗与直接视图',
    startup: '启动与工作区',
    windows: '独立窗口',
    notes: '核对说明',
  }
  const groups = ['实际运行', '账号权限', '旧版数据', '开发排查', '产品确认']
  const isEdition = () => E.includes(page)
  const choosePage = () => location.hash.slice(1)
  const reviewPage = () => (edition ? 'review-' + edition : 'review')
  let page = 'all',
    edition = '',
    left = 'yakit',
    right = 'yakitEE',
    diff = true,
    source = false,
    query = '',
    state = '',
    type = '',
    owner = '',
    side = review.unresolved.length === 0,
    active = null
  const label = (x, e) => p.editions[e]?.name || x
  const navItem = (k, n) =>
    '<button data-go="' +
    k +
    '" class="' +
    (page === k ? 'on' : '') +
    '">' +
    (E.includes(k) ? dot(k) : icon(k)) +
    (titles[k] || label(k, k)) +
    '<b>' +
    (n ?? '') +
    '</b></button>'
  const byStatus = (list, s, e) => list.filter((x) => displayStatus(x, e) === s).length
  const editionStates = (list, e) => (byStatus(list, wait, e) ? [...pageStates, wait] : pageStates)
  const group = (t) => '<div class="group">' + t + '</div>'
  function navigation() {
    $('nav').innerHTML =
      navItem('all', p.routes.length) +
      navItem('review', workCount) +
      navItem('compare') +
      navItem('pending', review.unresolved.length + sidePaths.length) +
      group('版本清单 · 可达页面') +
      E.map((e) => navItem(e, byStatus(p.routes, yes, e))).join('') +
      group('补充资料') +
      navItem('side', a.directViews.length) +
      navItem('startup', p.startup.length) +
      navItem('windows', a.windows.length) +
      navItem('notes')
    $('crumb').textContent = titles[page] || p.editions[page].name
  }
  const select = (id, options, selected, caption) =>
    '<select id="' +
    id +
    '" aria-label="' +
    caption +
    '">' +
    options
      .map((v) => {
        const [k, t] = Array.isArray(v) ? v : [v, v]
        return '<option value="' + esc(k) + '" ' + (selected === k ? 'selected' : '') + '>' + esc(t) + '</option>'
      })
      .join('') +
    '</select>'
  const versionOptions = E.map((e) => [e, p.editions[e].name])
  const editionPick = () => select('edition', [['', '全部版本'], ...versionOptions], edition, '发行版')
  const btn = (name, value, txt, on = false) =>
    '<button data-' + name + '="' + esc(value) + '" class="' + (on ? 'on' : '') + '">' + txt + '</button>'
  const taglist = (v) => v.map((e) => pill(short(e), 'blue')).join(' ')
  const bar = (options) =>
    '<div class="toolbar"><input id="search" type="search" placeholder="搜索功能、路由、入口或组件" aria-label="搜索" value="' +
    esc(query) +
    '">' +
    options +
    btn('action', 'reset', '重置') +
    '</div>'
  const title = (t, sub) => '<h1>' + esc(t) + '</h1><p class="sub">' + esc(sub) + '</p>'
  const counts = (items) =>
    '<div class="counts">' +
    items
      .map(([k, n, t, d]) =>
        btn('state', k, '<b>' + n + '</b>' + t + (d ? '<small>' + d + '</small>' : ''), state === k),
      )
      .join('') +
    '</div>'
  const pendingEdition = (u) => !edition || u.editions.includes(edition)
  const startupGaps = (editions) => p.startup.flatMap((x) => editions.filter((e) => status(x, e) === wait).map(() => x))
  const hasStatus = (x, s) => E.some((e) => displayStatus(x, e) === s)
  function matrixFilter(pool, label) {
    const options = [...pageStates, wait]
      .filter((s) => pool.some((x) => hasStatus(x, s)))
      .map((s) => [s, '含「' + s + '」'])
    return select('state', [['', label], ...options], state, '状态')
  }
  function toolbar() {
    const name = titles[page] || p.editions[page].name
    const owners = select(
      'owner',
      [['', '全部归属'], '单版独有', '部分共用', '六版共有', '六版均排除', '未定'],
      owner,
      '实现归属',
    )
    const triggers = select('type', [['', '全部入口'], '仅菜单', '仅非菜单', '两者都有', '入口未定'], type, '触发方式')
    let intro = '',
      controls = ''
    if (isEdition()) {
      const statuses = editionStates(p.routes, page).map((s) => [s, byStatus(p.routes, s, page), s])
      intro =
        title(name, p.editions[page].intro) +
        btn('go', 'review-' + page, '本版拆版对照 →') +
        counts([['', p.routes.length, '全部页面'], ...statuses])
      controls = bar(owners + (!state || state === yes ? triggers : ''))
    } else if (page === 'review') {
      intro = title(name, '按版本核对产品要求和拆版处理。点击记录查看源码现状与依据。')
      controls = bar(
        editionPick() + select('type', [['', '全部类型'], '独立页面', '直接视图', '启动与工作区'], type, '记录类型'),
      )
    } else if (page === 'all') {
      intro =
        title('六版页面对照', '按拆版目标展示归属。点击版本名看打开方式，点击状态查看具体原因和依据。') +
        '<div class="spread row"><span class="row">' +
        badge(yes) +
        ' 页面保留，页内操作可能调整　' +
        badge('待移除') +
        ' 已确认去掉，入口待处理　' +
        badge(no) +
        ' 拆版后没有入口</span>' +
        btn('go', 'review', '拆版对照 · 待处理合计 ' + workCount + ' →', true) +
        '</div><p><strong>产品复核请看「拆版对照」里的「待处理合计」。</strong>除了「待移除」，也请核对「已要求但缺入口」和「其他调整」。</p>'
      controls = bar(owners + matrixFilter(p.routes, '全部页面'))
    } else if (page === 'compare') {
      intro = title(name, '对比两个版本的状态、入口类型和操作路径。点击状态查看具体原因和依据。')
      controls =
        '<div class="row">' +
        select('left', versionOptions, left, '左侧版本') +
        btn('action', 'swap', '⇄') +
        select('right', versionOptions, right, '右侧版本') +
        btn('action', 'diff', diff ? '✓ 仅看差异' : '仅看差异', diff) +
        '</div>' +
        bar('')
    } else if (page === 'pending') {
      const us = review.unresolved.filter(pendingEdition)
      const ps = sidePaths.filter(({ z }) => pendingEdition(z))
      intro =
        title('页面待核实', '这里统计路由、直接视图和打开路径。启动与工作区行为单独核对。') +
        (!us.length && !ps.length
          ? '<div class="report"><strong>页面归属和打开路径已全部判定</strong><p>已确认的范围仍可能需要改代码。查看拆版对照可筛选这些差异。</p>' +
            btn('go', 'review', '查看拆版对照 →') +
            '</div>'
          : '<div class="report"><strong>当前处理建议</strong><p>按下方原因分别确认产品范围或核查入口。</p></div>')
      controls =
        '<div class="row compact">' +
        btn('action', 'main', '功能归属 ' + us.length, !side) +
        btn('action', 'extra', '待查路径 ' + ps.length, side) +
        btn(
          'go',
          'startup',
          startupGaps(E).length ? '启动与工作区待核实 · ' + startupGaps(E).length + ' 格' : '启动与工作区已全部核实',
        ) +
        '</div>' +
        (!side
          ? counts([
              ['', us.length, '全部功能', '每个功能计一次'],
              ...groups.map((g, j) => [
                g,
                us.filter((u) => u.category === g).length,
                g,
                ['开发自测', '需测试账号', '需历史样本', '继续查调用', '需确认功能取舍'][j],
              ]),
            ])
          : '<p class="sub">这里单独记录未证实的打开方式。页面可能已有其他可用入口，这里的数量不与功能数相加。</p>') +
        bar(editionPick())
    } else if (page === 'side') {
      intro = title(name, '弹窗和直接视图按版本核对。页内工具单列已核实的入口，不计入独立路由。')
      const filter = edition
        ? select('state', [['', '全部状态'], ...editionStates(a.directViews, edition)], state, '状态')
        : matrixFilter(a.directViews, '全部视图')
      controls = bar(editionPick() + filter)
    } else if (page === 'startup') {
      const gaps = startupGaps(edition ? [edition] : E)
      intro = title(
        name,
        gaps.length
          ? '当前版本范围有 ' +
              new Set(gaps).size +
              ' 项行为、' +
              gaps.length +
              ' 个版本格待核实。缺少记录不能推断为不可达。'
          : '当前范围共 ' +
              p.startup.length +
              ' 项行为、' +
              p.startup.length * (edition ? 1 : E.length) +
              ' 个版本格，已全部核实。各版是否提供入口及适用条件见下方说明。',
      )
      controls = bar(editionPick() + select('state', [['', '全部行为'], '行为已核实', wait], state, '行为状态'))
    } else if (page === 'windows') {
      intro = title(name, '查看主进程如何创建窗口、如何进入对应视图。')
    } else
      intro = title(
        name,
        `六版完整复核基线 ${p.baseline.projectCommit}，旧清单基线 ${p.baseline.sourceCommit}。${p.baseline.scope || ''}`,
      )
    $('intro').innerHTML = intro
    $('controls').innerHTML = controls
  }
  const match = (...v) => !query || v.join(' ').toLowerCase().includes(query.trim().toLowerCase())
  const matches = (x, editions) =>
    match(key(x), x.name, displayName(x), x.component, x.path) ||
    editions.some((e) => verified(x, e).some((z) => match(z.action, z.from, z.via, z.condition)))
  const id = (x) => subjects.indexOf(x)
  const openButton = (x, e = '', txt = displayName(x)) =>
    '<button class="link" data-open="' + id(x) + '" data-e="' + e + '">' + esc(txt) + '</button>'
  function unavailableReason(x, e) {
    if (x.editions[e].review?.decision) return '按已确认的拆版范围，该版本不提供这个页面。'
    if (rules.get(x)[e]) return '原来能打开它的页面将被移除，入口也会随之消失。'
    return '在该版本的正常使用流程中未发现入口。'
  }
  function cell(x, e) {
    const s = displayStatus(x, e)
    const hint = [displayName(x), short(e), s].join(' · ')
    return (
      '<button title="' +
      esc(hint) +
      '" class="pill ' +
      tone(s) +
      '" data-open="' +
      id(x) +
      '" data-e="' +
      e +
      '">' +
      s +
      '</button>'
    )
  }
  const rowName = (x, e = '') =>
    openButton(x, e) + '<br><code>' + esc(key(x)) + '</code>' + (source ? '<br><code>' + esc(x.path) + '</code>' : '')
  const empty = '<div class="empty">没有匹配的记录　' + btn('action', 'reset', '重置筛选') + '</div>'
  const table = (head, body, c = '') =>
    body
      ? '<div class="box"><table class="' +
        c +
        '"><thead><tr>' +
        head.map((x) => '<th>' + x + '</th>').join('') +
        '</tr></thead><tbody>' +
        body +
        '</tbody></table></div>'
      : empty
  const resultCount = (n, tip = '点击页面查看详情') =>
    '<div class="spread sub"><span>共 ' + n + ' 项</span><span>' + tip + '</span></div>'
  const family = (x, es) =>
    [
      ...new Set(
        es.map(
          (e) =>
            ({
              yakit: 'Yakit',
              yakitEE: 'Yakit',
              yakitSE: 'Yakit',
              irify: 'IRify',
              irifyEE: 'IRify',
              memfit: 'Memfit',
            })[e],
        ),
      ),
    ].join(' · ') || '无'
  function matrix(list) {
    const header = E.map((e) => '<button data-go="' + e + '">' + dot(e) + short(e) + '</button>')
    return table(
      ['功能', ...header, '归属 / 可达家族'],
      list
        .map(
          (x) =>
            '<tr class="data" data-open="' +
            id(x) +
            '"><td>' +
            rowName(x) +
            '</td>' +
            E.map((e) => '<td>' + cell(x, e) + '</td>').join('') +
            '<td>' +
            pill(ownership(x)) +
            '<small>' +
            esc(family(x, keys(x, yes))) +
            '</small></td></tr>',
        )
        .join(''),
      'matrix',
    )
  }
  function summary(x, e) {
    const c = x.editions[e],
      ps = verified(x, e)
    if (c.status === no) return c.reason
    if (c.status === wait) return c.review?.gap || c.gap || todo(x, e)?.missing[0]
    const z = ps[0]
    return (z.from && z.from !== '工作区' ? z.from + ' → ' : '') + z.action
  }
  function sample(x, e) {
    if (status(x, e) !== yes) return ''
    const n = verified(x, e).length
    return (
      '<div class="hint">' + esc(summary(x, e)) + (n > 1 ? '　' + openButton(x, e, '共 ' + n + ' 条') : '') + '</div>'
    )
  }
  const recordType = (x) => (x.route ? '独立页面' : x.entries ? '直接视图' : '启动与工作区')
  const behavior = (c) => c.review?.description || c.review?.gap || c.original?.description || '缺少行为证据'
  function comparison(x, e) {
    const c = x.editions[e]
    const rule = rules.get(x)[e]
    const kind = kindOf(x, e)
    const pending = kind === '需要确认'
    const current =
      rule?.current || (p.startup.includes(x) ? behavior(c) : c.status === no ? '未发现正常入口。' : summary(x, e))
    return {
      kind,
      basis: rule?.basis,
      requirement: rule?.requirement || (pending && todo(x, e)?.category === '产品确认' ? '待产品确认' : '未单独约定'),
      current,
      action: pending
        ? todo(x, e)?.nextStep || rule?.action || '补查行为和入口证据。'
        : rule?.action || (c.status === yes ? '按原入口回归。' : '沿用盘点结论，变更时复核。'),
    }
  }
  function reviewNote(x, e) {
    const v = comparison(x, e)
    const row = (label, text) =>
      '<div class="context"><strong>' + label + '</strong><span>' + esc(text) + '</span></div>'
    return (
      '<div class="report">' +
      pill(v.kind, needsWork.includes(v.kind) ? 'maybe' : 'blue') +
      ' <small>' +
      esc(v.basis) +
      '</small>' +
      row('产品要求', v.requirement) +
      row('当前源码', v.current) +
      row('拆版处理', v.action) +
      '</div>'
    )
  }
  function checklist() {
    const groups = [
      ['', '全部记录'],
      ['待处理', '待处理合计'],
      ['待移除', '待移除'],
      ['缺少入口', '已要求但缺入口'],
      ['其他调整', '其他调整'],
      ['需要确认', '需要确认'],
    ]
    const filtered = checks.filter(({ x, e }) => {
      if ((edition && edition !== e) || (type && type !== recordType(x))) return false
      if (!query.trim()) return true
      const v = comparison(x, e)
      return (
        match(
          x.name,
          displayName(x),
          key(x),
          x.component,
          x.path,
          p.editions[e].name,
          short(e),
          e,
          e === 'yakitSE' ? '简易版 便携版' : '',
          ...Object.values(v),
        ) ||
        entryGroups(x, e).some((g) => match(g.title, ...g.items)) ||
        (!p.startup.includes(x) && verified(x, e).some((z) => match(z.from, z.action, z.via, z.condition)))
      )
    })
    const count = (k) => filtered.filter((item) => inGroup(item, k)).length
    const cards = groups.map(([k, text]) => btn('state', k, '<b>' + count(k) + '</b>' + text, state === k)).join('')
    const ordered = [...needsWork, '需要确认', '回归验证', '沿用盘点']
    const items = filtered
      .filter((item) => inGroup(item, state))
      .sort((a, b) => ordered.indexOf(a.kind) - ordered.indexOf(b.kind))
    const body = items
      .map(({ x, e, kind }) => {
        const v = comparison(x, e)
        return (
          '<tr class="data" data-open="' +
          id(x) +
          '" data-e="' +
          e +
          '"><td>' +
          '<div class="row">' +
          dot(e) +
          esc(p.editions[e].name) +
          '</div>' +
          openButton(x, e) +
          '<small>' +
          recordType(x) +
          '</small>' +
          (source ? '<code>' + esc(key(x)) + '</code>' : '') +
          '</td><td data-label="产品要求">' +
          esc(v.requirement) +
          (v.basis ? '<small>' + esc(v.basis) + '</small>' : '') +
          '</td><td data-label="拆版处理">' +
          pill(kind, needsWork.includes(kind) ? 'maybe' : kind === '需要确认' ? 'violet' : 'blue') +
          '<p>' +
          esc(v.action) +
          '</p></td></tr>'
        )
      })
      .join('')
    return (
      '<div class="filters">' +
      cards +
      '</div>' +
      '<p class="sub">每个功能在一个版本计一条。待处理合计包含待移除、缺少入口和其他调整。' +
      '仅需回归的记录单列，未单独约定的功能沿用盘点。</p>' +
      '<div class="row compact">' +
      btn('state', '回归验证', '回归验证 ' + count('回归验证'), state === '回归验证') +
      btn('state', '沿用盘点', '沿用盘点 ' + count('沿用盘点'), state === '沿用盘点') +
      '</div>' +
      resultCount(items.length, '点击记录查看原判定与依据') +
      (!body && state === '需要确认'
        ? '<div class="empty">当前筛选范围没有需要确认的记录。已确认的差异请看“待处理合计”。</div>'
        : !body && filtered.length
          ? '<div class="empty">当前分类无匹配记录。' + btn('state', '', '查看全部匹配 · ' + filtered.length) + '</div>'
          : table(['版本 / 功能', '产品要求', '拆版处理'], body, 'checklist'))
    )
  }
  function results() {
    if (page === 'review') {
      $('results').innerHTML = checklist()
      return
    }
    const pool = page === 'side' ? a.directViews : p.routes
    const e = isEdition() ? page : edition
    const searchEditions = page === 'compare' ? [left, right] : e ? [e] : E
    const term = query.trim().toLowerCase()
    let list = pool
    if (term) {
      const exact = pool.filter((x) =>
        [key(x), x.component].some((s) => typeof s === 'string' && s.toLowerCase() === term),
      )
      list = exact.length ? exact : pool.filter((x) => matches(x, searchEditions))
    }
    if (owner) list = list.filter((x) => owner === ownership(x))
    let content = ''
    if (page === 'all' || page === 'side' || isEdition()) {
      if (state) list = list.filter((x) => (e ? displayStatus(x, e) === state : hasStatus(x, state)))
      if (type) list = list.filter((x) => trigger(x, e) === type)
      const showEntries = e && list.some((x) => status(x, e) === yes)
      content =
        resultCount(list.length, '点击状态查看详情') +
        (!e
          ? matrix(list)
          : table(
              showEntries ? ['功能', '状态', '入口与条件', '归属'] : ['功能', '状态', '归属'],
              list
                .map(
                  (x) =>
                    '<tr class="data" data-open="' +
                    id(x) +
                    '" data-e="' +
                    e +
                    '"><td>' +
                    rowName(x, e) +
                    '</td><td>' +
                    cell(x, e) +
                    (showEntries
                      ? '</td><td>' +
                        (x.route && status(x, e) === yes ? pill(trigger(x, e), 'blue') : '') +
                        sample(x, e)
                      : '') +
                    '</td><td>' +
                    pill(ownership(x)) +
                    '</td></tr>',
                )
                .join(''),
            ))
      if (page === 'side' || (query.trim() && (page === 'all' || isEdition()) && !owner && !type)) {
        const embedded = p.otherPaths.filter(
          (z) =>
            z.status === '已核实' &&
            (!state || state === yes) &&
            (!e || z.editions.includes(e)) &&
            match(z.target, z.action, z.from, z.via),
        )
        if (embedded.length) {
          const cards = embedded.map(
            (z) =>
              '<div class="item"><strong>' +
              esc(z.target) +
              '</strong>　' +
              taglist(e ? [e] : z.editions) +
              '<p>' +
              esc(z.action) +
              '</p>' +
              evidence(z.sources) +
              '</div>',
          )
          content =
            '<h2>页内工具与视图 · 已核实入口</h2><div class="list">' +
            cards.join('') +
            '</div>' +
            (list.length ? '<h2>' + (page === 'side' ? '弹窗与直接视图' : '独立页面') + '</h2>' + content : '')
        }
      }
    } else if (page === 'compare') {
      const signature = (x, e) =>
        JSON.stringify([
          displayStatus(x, e),
          ...[verified(x, e), unresolved(x, e)].map((paths) =>
            paths.map((z) => [z.kind, z.from, z.action, z.condition]).sort(),
          ),
        ])
      list = list.filter((x) => !diff || signature(x, left) !== signature(x, right))
      content =
        resultCount(list.length) +
        table(
          ['功能', short(left), short(right)],
          list
            .map(
              (x) =>
                '<tr class="data" data-open="' +
                id(x) +
                '"><td>' +
                rowName(x) +
                '</td>' +
                [left, right]
                  .map((e) => '<td data-open="' + id(x) + '" data-e="' + e + '">' + cell(x, e) + sample(x, e) + '</td>')
                  .join('') +
                '</tr>',
            )
            .join(''),
          'comp',
        )
    } else if (page === 'pending') {
      if (side) {
        const items = sidePaths.filter(
          ({ row, z }) => pendingEdition(z) && match(row.name, row.route, z.action, z.gap, z.from),
        )
        content =
          resultCount(items.length, '一条路径可涉及多个版本') +
          items
            .map(
              ({ row, z }) =>
                '<div class="list"><div class="item">' +
                openButton(row, e) +
                '　' +
                taglist(e ? [e] : z.editions) +
                '<p>' +
                esc(z.action) +
                '</p>' +
                pill('缺少证据', 'maybe') +
                ' ' +
                esc(z.gap) +
                evidence(z.sources) +
                '</div></div>',
            )
            .join('') +
          (items.length ? '' : empty)
      } else {
        const pendingRow = (u) => rows.find((x) => key(x) === u.identifier && x.component === u.component)
        const items = review.unresolved.filter(
          (u) =>
            pendingEdition(u) &&
            (!state || u.category === state) &&
            match(u.topic, u.identifier, u.component, u.category, ...u.missing, u.nextStep, pendingRow(u)?.name),
        )
        content = resultCount(items.length, '按共同原因分组，点击功能查看源码依据')
        for (const topic of [
          ...new Set(items.sort((x, y) => groups.indexOf(x.category) - groups.indexOf(y.category)).map((u) => u.topic)),
        ]) {
          const pack = items.filter((u) => u.topic === topic),
            u = pack[0]
          content +=
            '<h2>' +
            pill(u.category, 'maybe') +
            ' ' +
            esc(topic) +
            ' <small> ' +
            pack.length +
            ' 项</small></h2><p>' +
            esc(u.missing[0]) +
            '</p><p class="sub">下一步　' +
            esc(u.nextStep) +
            '</p><div class="list">' +
            pack
              .map((v) => {
                const x = pendingRow(v)
                if (!x) return '<div class="item">未找到对应页面　' + esc(v.identifier) + '</div>'
                const account = v.category === '账号权限' && x.paths?.find((z) => z.status === '已核实')
                return (
                  '<div class="item spread"><div>' +
                  openButton(x, e || v.editions[0]) +
                  '　<code>' +
                  esc(key(x)) +
                  '</code>' +
                  (account ? '<div class="sub">对照条件　' + esc(account.action) + '</div>' : '') +
                  '</div><div class="row">' +
                  (e ? [e] : v.editions)
                    .map((k) => '<button data-open="' + id(x) + '" data-e="' + k + '">' + short(k) + '</button>')
                    .join('') +
                  '</div></div>'
                )
              })
              .join('') +
            '</div>'
        }
        if (!items.length) content += empty
      }
    } else if (page === 'startup') {
      content =
        p.startup
          .map((x) => {
            const lines = (edition ? [edition] : E)
              .map((k) => {
                const c = x.editions[k],
                  s =
                    c.review?.description ||
                    c.review?.gap ||
                    c.original?.description ||
                    (c.status === wait ? '原清单未登记，需核对该版的入口和显示条件。' : '')
                return (!state || c.status === state) && s && match(x.name, x.identifier, s)
                  ? '<div class="item">' +
                      pill(short(k), 'blue') +
                      ' ' +
                      (c.status === wait ? badge(wait) : '') +
                      ' ' +
                      (rules.get(x)[k] ? reviewNote(x, k) + fold('原盘点说明', esc(s)) : esc(s)) +
                      evidence(c.review?.sources) +
                      '</div>'
                  : ''
              })
              .join('')
            return lines ? '<h2>' + esc(x.name) + '</h2><div class="list">' + lines + '</div>' : ''
          })
          .join('') || empty
    } else content = reference()
    $('results').innerHTML = content
  }

  function evidence(refs) {
    if (!refs?.length) return ''
    const files = new Map()
    for (const ref of refs) {
      const file = typeof ref === 'string' ? ref : ref.file
      if (!files.has(file)) files.set(file, new Set())
      for (const keyword of ref.keywords || []) files.get(file).add(keyword)
    }
    return (
      '<details class="sources" ' +
      (source ? 'open' : '') +
      '><summary>源码依据 · ' +
      files.size +
      ' 个文件</summary><div class="source">' +
      [...files]
        .map(([file, keywords]) => esc(file) + (keywords.size ? '　' + [...keywords].map(esc).join(' · ') : ''))
        .join('<br>') +
      '</div></details>'
    )
  }
  const fold = (name, body) => '<details><summary>' + esc(name) + '</summary>' + body + '</details>'
  const raw = (v) => '<pre>' + esc(JSON.stringify(v, null, 2)) + '</pre>'
  function reference() {
    const extras = p.extras.map((x) =>
      fold(
        x.title,
        '<p>' +
          esc(x.notes.join(' ')) +
          '</p>' +
          x.rows.map((v) => '<p>' + v.map(esc).join('　') + '</p>').join('') +
          evidence(x.review?.sources || x.sources),
      ),
    )
    if (page === 'windows')
      return (
        '<div class="list">' +
        a.windows
          .map((w) =>
            fold(
              w.name,
              '<p>入口　' +
                esc(w.entry) +
                '</p><p>过渡视图　' +
                esc(w.placeholder || '无') +
                '</p>' +
                w.views
                  .map(
                    (v) =>
                      '<p>' + esc(v.view) + '<br><code>' + esc(v.implementation) + '</code></p>' + evidence(v.sources),
                  )
                  .join('') +
                '<p>' +
                esc(w.notes) +
                '</p>' +
                evidence(w.sources) +
                fold('创建与分发', raw([w.creation, w.dispatcher])),
            ),
          )
          .join('') +
        '</div><h2>其他窗口和附表</h2><div class="list">' +
        extras.slice(0, 4).join('') +
        fold('其他创建点', raw(a.otherWindowCreators)) +
        '</div>'
      )
    return (
      '<div class="report">' +
      esc(review.recheck.scope) +
      ' ' +
      esc(review.recheck.policy) +
      '</div>' +
      '<h2>如何看清单</h2><p>拆版对照列出产品要求和拆版处理。点击记录查看当前源码和依据。未单独约定表示没有单列产品要求，不代表产品已逐项确认。待处理统计差异，不能用来推算开发进度。</p>' +
      '<p>总表、单版清单和两版对比使用相同的状态。“可达”表示至少有一个入口，可能需要特定角色、数据或设置。“待移除”表示已确认去掉，开发还需处理入口。“不可达”表示拆版后没有入口。点击状态查看具体原因。单版清单分别计数，按拆版后的归属统计时，“待移除”也计入不可达。</p>' +
      '<p>按实现分行，同一个路由可以有不同首页。存在未知版本时不推断单版独有。已确认至少两版、少于六版时列为部分共用，以各版本格为准。六版均排除的页面保留在总览，供核对旧入口。入口未定表示另一种打开方式尚未查清。</p>' +
      '<p>版本清单默认只显示可达页，切换到全部页面可看每一项。菜单含顶栏和自定义菜单，其他方式含启动、恢复、业务操作和事件。归属按实际发行版计算，家族仅作参考。</p>' +
      '<h2>争议项</h2><div class="list">' +
      review.disputes
        .map((u) =>
          fold(
            u.topic,
            pill(u.status) + '<p>' + esc(u.finding) + '</p><p>' + esc(u.nextStep) + '</p>' + evidence(u.evidence),
          ),
        )
        .join('') +
      '</div>' +
      '<h2>盘点依据</h2><div class="list">' +
      extras.slice(4).join('') +
      fold('本次复核', raw(review.recheck.corrections) + raw(review.merged)) +
      fold('枚举与实现差异', raw(a.routeEnums)) +
      fold('兼容与合并', raw(review.mergedDuplicates)) +
      fold('已覆盖的候选', raw(a.coveredByExisting)) +
      fold(
        '排除项',
        a.exclusions
          .map((v) => '<p>' + esc(v.identifier) + '　' + esc(v.reason) + '</p>' + evidence(v.sources))
          .join(''),
      ) +
      fold('页内视图', raw(p.otherPaths)) +
      fold(
        '数据字段',
        '<p>pages.json 是数据源。splitReview 记录专项对照。routes 按实现列出路径 paths，editions 是各版当前判断，original 保留原盘点记录，review 为复核信息。源码依据列出仓库路径，复杂文件附可在文件内搜索的关键字。implementationAudit 包含直接视图、窗口及复核结果。</p>',
      ) +
      '</div>'
    )
  }
  function entryGroups(x, e) {
    return [...(x.entryGroups || []), ...(rules.get(x)[e]?.entryGroups || [])].filter(
      (g) => !g.editions || g.editions.includes(e),
    )
  }
  function entryNotes(x, e) {
    const c = x.editions[e]
    const notes = [c.reason, c.review?.condition]
      .filter(Boolean)
      .map((s) => '<p>' + esc(s) + '</p>')
      .join('')
    const groups = entryGroups(x, e)
    if (!groups.length) return notes
    const items = groups.map(
      (g) =>
        '<div class="item entry-group"><div class="row">' +
        pill(g.kind, { 保留: 'yes', 待移除: 'maybe', 当前行为: 'blue' }[g.kind]) +
        '<strong>' +
        esc(g.title) +
        '</strong></div><ul>' +
        g.items.map((s) => '<li>' + esc(s) + '</li>').join('') +
        '</ul></div>',
    )
    return '<div class="list">' + items.join('') + '</div>' + (notes ? fold('原判定和回归说明', notes) : '')
  }
  function detail(x, e) {
    active = x
    const version = e === 'all' ? '' : e || edition || (isEdition() ? page : page === 'compare' ? left : '')
    const choices = version ? [version] : E
    const title = esc(displayName(x))
    const startup = p.startup.includes(x)
    $('detail').innerHTML =
      '<header><strong>' +
      title +
      '</strong><button data-action="close" aria-label="关闭详情">关闭 ×</button></header><section>' +
      (startup
        ? '<p>启动与工作区</p>'
        : '<p><code>' +
          esc(key(x)) +
          '　' +
          esc(x.component) +
          '</code></p><div class="row">' +
          pill(ownership(x), 'blue') +
          ' 可达家族　' +
          esc(family(x, keys(x, yes))) +
          '</div>') +
      '<p class="sub">六版完整复核基线 ' +
      p.baseline.projectCommit +
      '，实际运行及安装包需另行验证。点击版本切换依据。</p><div class="row compact">' +
      E.map((k) => {
        const marker = startup ? { 行为已核实: '✓', 待核实: '?' }[status(x, k)] : badge(displayStatus(x, k))
        return btn('pick', k, short(k) + ' ' + marker, version === k)
      }).join('') +
      btn('pick', '*', '全部', !version) +
      '</div>' +
      (startup
        ? ''
        : source
          ? '<code>' + esc(x.path) + '</code>'
          : fold('实现文件', '<code>' + esc(x.path) + '</code>')) +
      choices
        .map((k) => {
          const c = x.editions[k]
          if (startup) {
            return (
              '<h2>' +
              esc(p.editions[k].name) +
              '　' +
              badge(c.status) +
              '</h2>' +
              reviewNote(x, k) +
              fold('原盘点说明', esc(behavior(c))) +
              evidence(c.review?.sources)
            )
          }
          const note = todo(x, k)
          const s = displayStatus(x, k)
          const ps = verified(x, k),
            ls = unresolved(x, k)
          const example = c.status === wait && x.paths?.find((z) => z.status === '已核实')
          const routeCard = (z) => {
            const upstream = rows.find((t) => t.route === z.from && status(t, k) === yes)
            return (
              '<div class="item">' +
              pill(z.kind, z.status === wait ? 'maybe' : 'blue') +
              ' ' +
              (upstream && upstream !== x ? openButton(upstream, k, upstream.name) + ' → ' : '') +
              esc(z.action) +
              (z.condition ? '<p>' + esc(z.condition) + '</p>' : '') +
              (z.gap ? '<p>' + esc(z.gap) + '</p>' : '') +
              (z.via ? '<br><code>' + esc(z.via) + '</code>' : '') +
              evidence(z.sources) +
              '</div>'
            )
          }
          return (
            '<h2>' +
            p.editions[k].name +
            '　' +
            badge(s) +
            '</h2>' +
            (s === no ? '<p class="sub">不可达原因　' + unavailableReason(x, k) + '</p>' : '') +
            reviewNote(x, k) +
            (c.status === wait
              ? '<div class="report">' +
                pill(note.category, 'maybe') +
                ' ' +
                esc(c.review?.gap || c.gap || note.missing[0]) +
                '<p>下一步　' +
                esc(note.nextStep) +
                '</p></div>'
              : '') +
            entryNotes(x, k) +
            (c.status !== yes || rules.get(x)[k]
              ? evidence([...(c.review?.sources || []), ...(c.sources || [])])
              : '') +
            (example
              ? '<h3>其他版本的已知入口</h3>' +
                openButton(x, example.editions[0], short(example.editions[0]) + ' → ' + example.action) +
                '<p class="sub">仅供对照，还需确认本版也满足入口条件。</p>' +
                evidence(example.sources)
              : '') +
            (ps.length ? '<div class="list">' + ps.map(routeCard).join('') + '</div>' : '') +
            (ls.length
              ? fold('另有 ' + ls.length + ' 条待查路径', '<div class="list">' + ls.map(routeCard).join('') + '</div>')
              : '') +
            (x.paths || [])
              .filter((z) => z.resolution && z.editions.includes(k))
              .map((z) =>
                fold('已处理 · ' + z.resolution.conclusion, esc(z.resolution.reason) + evidence(z.resolution.sources)),
              )
              .join('')
          )
        })
        .join('') +
      '</section>'
    if (!$('detail').open) $('detail').showModal()
    $('detail').scrollTop = 0
  }
  function render() {
    navigation()
    toolbar()
    results()
  }
  function reset(initialEdition = '') {
    state = isEdition() ? yes : page === 'review' ? '待处理' : ''
    type = owner = edition = query = ''
    if (page === 'review') edition = initialEdition
    diff = true
    side = review.unresolved.length === 0
    render()
  }
  function load() {
    const h = choosePage()
    const initialEdition = E.find((e) => h === 'review-' + e)
    page = initialEdition ? 'review' : Object.hasOwn(titles, h) || E.includes(h) ? h : 'all'
    if ($('detail').open) $('detail').close()
    document.body.classList.remove('navOpen')
    reset(initialEdition)
    window.scrollTo(0, 0)
  }
  document.addEventListener('input', (evt) => {
    if (evt.target.id === 'search') {
      query = evt.target.value
      results()
    }
  })
  document.addEventListener('change', (evt) => {
    const { id, value } = evt.target
    // 搜索已在 input 时更新。失焦时重绘会打断用户对结果的第一次点击。
    if (id === 'search') return
    if (id === 'left') {
      if (value === right) right = left
      left = value
    }
    if (id === 'right') {
      if (value === left) left = right
      right = value
    }
    if (id === 'edition') {
      edition = value
      if (page !== 'startup' && page !== 'review') state = ''
      if (page === 'review') location.replace('#' + reviewPage())
    }
    if (id === 'state') state = value
    if (id === 'owner') {
      owner = value
      if (owner === '六版均排除') {
        if (state === yes || state === wait) state = ''
        type = ''
      }
    }
    if (id === 'type') type = value
    toolbar()
    results()
  })
  document.addEventListener('click', (evt) => {
    const t = evt.target.closest('button,[data-open],[data-action]')
    if (!t) return
    const d = t.dataset
    if (d.go) {
      if (choosePage() === d.go) load()
      else location.hash = d.go
      return
    }
    if (d.open != null) {
      detail(subjects[+d.open], d.e)
      return
    }
    if (d.pick) {
      detail(active, d.pick === '*' ? 'all' : d.pick)
      return
    }
    if (d.state != null) {
      state = d.state
      if (isEdition() && state && state !== yes) type = ''
    }
    if (d.action === 'close') {
      $('detail').close()
      return
    }
    if (d.action === 'reset') {
      reset()
      if (page === 'review') location.replace('#review')
      return
    }
    if (d.action === 'nav') {
      document.body.classList.toggle('navOpen')
      return
    }
    if (d.action === 'theme') {
      $('theme').textContent = document.documentElement.classList.toggle('light') ? '深色' : '浅色'
      return
    }
    if (d.action === 'sources') {
      source = !source
      $('source').textContent = source ? '隐藏源码' : '显示源码'
    }
    if (d.action === 'swap') [left, right] = [right, left]
    if (d.action === 'diff') diff = !diff
    if (d.action === 'main' || d.action === 'extra') {
      side = d.action === 'extra'
      state = ''
      query = ''
    }
    toolbar()
    results()
  })
  $('detail').addEventListener('click', (evt) => {
    if (evt.target === $('detail') && evt.clientX < $('detail').getBoundingClientRect().left) $('detail').close()
  })
  window.addEventListener('hashchange', () => {
    // 本地文件也能分享版本链接，切换筛选时保留当前查询和分类。
    if (page === 'review' && choosePage() === reviewPage()) return
    load()
  })
  load()
}
