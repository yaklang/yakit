import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { build, loadConfigFromFile, normalizePath, resolveConfig } from 'vite'
import { SPLIT_EDITIONS } from '../editionAlias.mjs'

const root = path.resolve(import.meta.dirname, '..')
const relative = (id) => normalizePath(path.relative(root, id.split('?')[0]))
const entryFor = (edition) => `src/editions/${edition}/index.ts`

// 只读取各配置的解析规则，不启动开发服务或测试进程。
async function checkConfigEntry(edition, file, mode) {
  const configFile = path.resolve(root, file)
  const { config } = await loadConfigFromFile({ command: 'serve', mode }, configFile)
  const resolved = await resolveConfig(
    { configFile: false, root: config.root ?? path.dirname(configFile), mode, resolve: config.resolve },
    'serve',
  )
  const entry = await resolved.createResolver()('@/edition')
  assert(entry, `${file} 无法解析 @/edition`)
  assert.equal(relative(entry), entryFor(edition), `${file} 版本入口异常`)
}

// 纯转导出的 index.ts 可能在打包时被消除，因此从模块图核对入口。
export function checkBuildEntries(edition, target, moduleIds) {
  const entries = new Set()
  let hasLinkEntry = false
  for (const id of moduleIds) {
    if (!path.isAbsolute(id)) continue
    const file = relative(id)
    if (/^src\/editions\/[^/]+\/index\.ts$/.test(file)) entries.add(file)
    if (file === 'src/engineLinkStartup/main.tsx') hasLinkEntry = true
  }
  const paths = [...entries]
  assert.deepEqual(paths, target === 'link' ? [] : [entryFor(edition)], `${target} 版本入口异常`)
  if (target === 'link') assert(hasLinkEntry, '缺少 Link 入口')
  return paths
}

async function checkBuild(edition, target, output) {
  const main = target === 'main'
  const outDir = path.join(output, target)
  let entries
  await build({
    configFile: main ? 'vite.config.mts' : 'vite.link.config.mts',
    logLevel: 'warn',
    plugins: [
      {
        name: 'check-edition-entries',
        generateBundle() {
          entries = checkBuildEntries(edition, target, this.getModuleIds())
        },
      },
    ],
    build: { outDir, reportCompressedSize: false },
  })
  assert(entries, `${target} 未检查构建入口`)
  if (main) {
    execFileSync(process.execPath, ['scripts/verify-renderer-build-artifacts.mjs', outDir], { stdio: 'inherit' })
  } else {
    for (const file of ['engine-link.html', 'theme.css']) fs.accessSync(path.join(outDir, file))
  }
  console.log(`[${edition}/${target}] 版本入口 ${entries.join() || '无'}`)
}

if (import.meta.main) {
  const edition = process.env.YAKIT_EDITION
  assert(SPLIT_EDITIONS.includes(edition), '请使用 yarn check:editions 指定版本')
  const output = path.join(root, 'build/edition-check', edition)

  process.env.NODE_ENV = 'development'
  await checkConfigEntry(edition, 'vite.config.mts', 'development')
  process.env.NODE_ENV = 'test'
  await checkConfigEntry(edition, '../../../../vitest.config.ts', 'test')
  await checkConfigEntry(edition, 'vitest.config.mts', 'test')
  console.log(`[${edition}] Vite 开发、根目录 Vitest 和主渲染端 Vitest 入口一致：${entryFor(edition)}`)

  process.env.NODE_ENV = 'production'
  // 只在检查子进程中校验清单，避免覆盖开发中的 catalog.manifest.json。
  process.env.MEMFIT_UI_CATALOG_CHECK_ONLY = '1'
  await checkBuild(edition, 'main', output)
  await checkBuild(edition, 'link', output)
  console.log(`[${edition}] 入口正确，主窗口和 Link 构建通过`)
}
