#!/usr/bin/env node
/**
 * PR 上下文与影响面门禁。
 *
 * 检查：
 *  1) PR 描述必填小节存在且非「待补充 / 空」；「合并方式」三项完整且只勾一项
 *  2) 改动公共契约 / 配置时，影响面清单与上下文增量不得缺失
 *  3) AGENTS.md 行数上限，防止常驻上下文再次膨胀
 *  4) AGENTS.md 路由表中引用的静态文件仍然存在，防止过期规则误导 Agent
 *
 * 输入（环境变量）：
 *  PR_BODY           PR 描述正文（workflow 通过 env 传入，不内插进 shell）
 *  PR_BODY_PATH      本地自测用：从文件读 body，优先于 PR_BODY
 *  PR_BASE_SHA        PR base commit，用于计算变更文件
 *  CHANGED_FILES_PATH 变更清单文件（CI prepare 产物），无 git 时备用
 *  GITHUB_STEP_SUMMARY 可选，写 GitHub job summary
 *
 * 无第三方依赖，退出码 0 通过 / 1 失败。
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const AGENTS_MAX_LINES = 140

const REQUIRED_SECTIONS = [
  '改动类型',
  '关联 Issue / PR',
  '背景与方案',
  '需求与验收',
  '影响范围',
  '影响面清单',
  '操作清单',
  '验证证据',
  '上下文增量',
  '风险与签字',
  '代码评审结论',
  '建议合并前修复的问题',
  '合并方式',
]

const PLACEHOLDERS = new Set(['待补充', '无', '待评审签字', '未执行', '无特殊操作'])
const CONTRACT_PATTERNS = [
  /^package\.json$/,
  /yarn\.lock$/,
  /^app\/main\/ipcModules\.js$/,
  /^app\/main\/runtimePaths\.js$/,
  /^tsconfig[^/]*\.json$/,
  /vite[^/]*\.config\.[cm]?[jt]s$/,
  /^\.github\/workflows\//,
  /^app\/renderer\/src\/main\/src\/components\/yakitUI\//,
  /^scripts\/ci-select-vitest-tests\.js$/,
]

const errors = []
const warnings = []
const passes = []

function readBody() {
  const bodyPath = (process.env.PR_BODY_PATH || '').trim()
  if (bodyPath) return fs.readFileSync(path.resolve(bodyPath), 'utf8')
  return process.env.PR_BODY || ''
}

function stripComments(text) {
  return text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\r/g, '')
    .trim()
}

function parseSections(body) {
  const sections = new Map()
  const re = /^##[ \t]+(.+?)[ \t]*$/gm
  let match
  while ((match = re.exec(body)) !== null) {
    const title = match[1].trim()
    const start = match.index + match[0].length
    const next = re.lastIndex
    const following = re.exec(body)
    const end = following ? following.index : body.length
    sections.set(title, stripComments(body.slice(start, end)))
    re.lastIndex = following ? next : body.length
    if (!following) break
  }
  return sections
}

function findSection(sections, key) {
  for (const [title, content] of sections) {
    if (title.includes(key)) return { title, content }
  }
  return null
}

function isFilled(content) {
  if (!content) return false
  const flat = content
    .replace(/[-*\[\]#`>]/g, '')
    .replace(/\s+/g, '')
    .trim()
  return flat.length > 0
}

function changedFiles() {
  const listed = (process.env.CHANGED_FILES_PATH || '').trim()
  if (listed && fs.existsSync(path.resolve(listed))) {
    return fs
      .readFileSync(path.resolve(listed), 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
  }
  const base = (process.env.PR_BASE_SHA || '').trim()
  if (!base) return null
  try {
    const mergeBase = execSync(`git merge-base "${base}" HEAD`, { cwd: ROOT, encoding: 'utf8' }).trim()
    return execSync(
      'git -c core.quotePath=false diff --name-only "${mergeBase}" HEAD'.replace('${mergeBase}', mergeBase),
      {
        cwd: ROOT,
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      },
    )
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
  } catch {
    return null
  }
}

function checkSections(body) {
  const sections = parseSections(body)
  for (const key of REQUIRED_SECTIONS) {
    const found = findSection(sections, key)
    if (!found) {
      errors.push(`缺少必填小节「${key}」`)
      continue
    }
    if (!isFilled(found.content)) errors.push(`小节「${key}」内容为空（只有模板注释也不算填写）`)
    else if (PLACEHOLDERS.has(found.content.replace(/\s+/g, '')))
      warnings.push(`小节「${key}」仍为占位值：${found.content}`)
    else passes.push(`小节「${key}」已填写`)
  }
  const merge = findSection(sections, '合并方式')
  if (merge) {
    const options = (merge.content.match(/^- \[[ xX]\] /gm) || []).length
    const checked = (merge.content.match(/^- \[[xX]\] /gm) || []).length
    if (options !== 3) errors.push(`「合并方式」应保留三项 checkbox，实际 ${options} 项`)
    if (checked !== 1) errors.push(`「合并方式」应且只应勾选一项，实际 ${checked} 项`)
  }
  return sections
}

function checkContractImpact(sections, files) {
  if (!files) {
    warnings.push('无法计算变更文件，跳过契约改动与上下文增量关联检查')
    return
  }
  const hits = files.filter((f) => CONTRACT_PATTERNS.some((p) => p.test(f)))
  if (hits.length === 0) {
    passes.push('本次无公共契约 / 配置改动')
    return
  }
  const impact = findSection(sections, '影响面清单')
  const context = findSection(sections, '上下文增量')
  if (!impact || !isFilled(impact.content) || impact.content === '待补充') {
    errors.push(
      `改动了公共契约 / 配置（${hits.slice(0, 3).join('、')}${hits.length > 3 ? ' 等' : ''}），但「影响面清单」未填写；请先运行 impact-check`,
    )
  } else passes.push('契约改动已附影响面清单')
  if (!context || !isFilled(context.content) || context.content === '待补充') {
    errors.push('改动了公共契约 / 配置，但「上下文增量」缺失；请按 impact-check 收尾三问填写或明确写「无」')
  } else if (context.content.startsWith('无')) {
    warnings.push('契约改动下「上下文增量」填了无，建议确认是否真的没有代码推不出的知识')
  } else passes.push('契约改动已附上下文增量')
}

function checkAgentsFile() {
  const agents = path.join(ROOT, 'AGENTS.md')
  if (!fs.existsSync(agents)) {
    errors.push('AGENTS.md 不存在')
    return
  }
  const text = fs.readFileSync(agents, 'utf8')
  const lines = text.split(/\r?\n/).length
  if (lines > AGENTS_MAX_LINES)
    errors.push(`AGENTS.md 共 ${lines} 行，超过上限 ${AGENTS_MAX_LINES} 行；详细流程请下沉到按需层`)
  else passes.push(`AGENTS.md ${lines} 行（上限 ${AGENTS_MAX_LINES}）`)

  const tokenRe = /`([^`]+)`/g
  const checked = new Set()
  let m
  while ((m = tokenRe.exec(text)) !== null) {
    const token = m[1]
    if (!/^(docs\/|scripts\/|cli\/|\.github\/|\.agents\/|app\/)/.test(token)) continue
    if (!/\.(md|mjs|js|ts|json|yml|yaml)$/.test(token)) continue
    if (/[\s|<>$\*\[\]]/.test(token) || checked.has(token)) continue
    checked.add(token)
    if (!fs.existsSync(path.join(ROOT, token))) errors.push(`AGENTS.md 引用的文件已不存在：${token}`)
  }
  if (checked.size) passes.push(`已校验 ${checked.size} 个文档 / 脚本引用`)
}

function main() {
  const body = readBody()
  if (!body.trim()) errors.push('PR 描述为空')
  const sections = checkSections(body)
  checkContractImpact(sections, changedFiles())
  checkAgentsFile()

  const lines = []
  lines.push('## PR 上下文与影响面门禁')
  lines.push('')
  for (const p of passes) lines.push(`- ✅ ${p}`)
  for (const w of warnings) lines.push(`- ⚠️ ${w}`)
  for (const e of errors) lines.push(`- ❌ ${e}`)
  lines.push('')
  lines.push(
    `结果：${errors.length ? `不通过（${errors.length} 项错误）` : '通过'}${warnings.length ? `，${warnings.length} 项提醒` : ''}`,
  )
  const report = lines.join('\n')
  console.log(report)
  const summary = (process.env.GITHUB_STEP_SUMMARY || '').trim()
  if (summary) fs.appendFileSync(summary, `${report}\n`)
  if (errors.length) process.exit(1)
}

main()
