import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { buildYakitEnv } from '../cli/env.mjs'
import { SPLIT_EDITIONS } from '../app/renderer/src/main/editionAlias.mjs'

const renderer = fileURLToPath(new URL('../app/renderer/src/main/', import.meta.url))
const { values } = parseArgs({ options: { version: { type: 'string', short: 'v' } } })
if (values.version !== undefined && !SPLIT_EDITIONS.includes(values.version)) {
  console.error(`用法：yarn check:editions [-v ${SPLIT_EDITIONS.join('|')}]`)
  process.exit(1)
}
const selected = values.version ? [values.version] : SPLIT_EDITIONS

// 一版一个进程，构建结束即释放内存。专项检查不继承本地调试和 E2E 的构建开关。
const failed = []
for (const edition of selected) {
  console.log(`\n[${edition}] 检查开发入口并构建主窗口和 Link`)
  const env = buildYakitEnv({ edition })
  for (const key of [
    'YAKIT_ANALYZER',
    'YAKIT_DEVTOOLS',
    'YAKIT_REQUIRE_ENTERPRISE_LICENSE',
    'YAKIT_LEGACY',
    'YAKIT_SOURCEMAP',
    'YAKIT_E2E_BOUNDED_BUILD',
    'THEME_CSS_PREGENERATED',
  ]) {
    delete env[key]
  }
  const result = spawnSync(process.execPath, ['--max-old-space-size=8192', 'scripts/check-edition.mjs'], {
    cwd: renderer,
    env,
    stdio: 'inherit',
  })
  if (result.error) throw result.error
  if (result.status !== 0) failed.push(edition)
}

if (failed.length) {
  console.error(`检查失败：${failed.join(', ')}`)
  process.exitCode = 1
} else {
  console.log(`\n${selected.length} 版检查通过，构建产物位于 app/renderer/src/main/build/edition-check/`)
}
