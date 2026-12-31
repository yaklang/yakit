// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const selector = path.join(repoRoot, 'scripts/ci-select-vitest-tests.js')
const selfTest = 'e2e/fixtures/__test__/ci-vitest-selection.test.mjs'
const editionTest = 'app/renderer/src/main/src/editions/__test__/edition.test.ts'
const mainOperatorTest = 'app/renderer/src/main/src/pages/__test__/MainOperator.test.tsx'
/** 端口 / 等待地址 / 窗口 URL 三条守卫，只在 CI 里靠选测脚本唤起 */
const linkDevTests = [
  'e2e/fixtures/__test__/link-boundary.test.mjs',
  'e2e/fixtures/__test__/start-electron.test.mjs',
  'e2e/fixtures/__test__/window-url.test.mjs',
]

const fixtures = []

afterEach(async () => {
  for (const directory of fixtures.splice(0)) await rm(directory, { recursive: true, force: true })
})

/** 用真实选测脚本跑一次变更清单，返回它写进 GITHUB_OUTPUT 的用例列表 */
async function select(changedFiles) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'yakit-vitest-select-'))
  fixtures.push(root)
  const changedPath = path.join(root, 'changed.txt')
  const outputPath = path.join(root, 'github-output.txt')
  await writeFile(changedPath, changedFiles.join('\n'))
  const env = { ...process.env, CHANGED_FILES_PATH: changedPath, GITHUB_OUTPUT: outputPath }
  delete env.WORKFLOW_INPUT_TESTS
  delete env.CI_VITEST_MANUAL_TESTS
  await execFileAsync(process.execPath, [selector], { cwd: repoRoot, env })
  const line = (await readFile(outputPath, 'utf8')).trim()
  expect(line).toMatch(/^tests=/)
  const tests = line.slice('tests='.length)
  return tests === 'none' ? [] : tests.split(' ')
}

describe('ci-select-vitest-tests', () => {
  // 这条守卫写进选测脚本才有意义：漏配时端口回归在 CI 依旧全绿
  it.each([
    'app/renderer/src/main/vite.link.config.mts',
    'app/renderer/src/main/vite.shared.mts',
    'app/main/index.js',
    'app/main/handlers/userInfo.js',
    'scripts/start-electron.mjs',
  ])('runs the link dev guards when %s changes', async (file) => {
    expect(await select([file])).toEqual(expect.arrayContaining(linkDevTests))
  })

  it.each([
    'cli/env.mjs',
    'app/renderer/src/main/src/editions/memfit/index.ts',
    'app/renderer/src/main/src/editions/base.ts',
    'app/renderer/src/main/editionAlias.mjs',
    'app/renderer/src/main/scripts/check-edition.mjs',
    'app/renderer/src/main/vite.config.mts',
    'app/renderer/src/main/vitest.config.mts',
    'vitest.config.ts',
  ])('selects the edition test when %s changes', async (file) => {
    expect(await select([file])).toContain(editionTest)
  })

  it('selects workspace behavior tests when only the shared layout changes', async () => {
    const tests = await select(['app/renderer/src/main/src/editions/DefaultWorkspaceLayout.tsx'])
    expect(tests).toEqual(expect.arrayContaining([editionTest, mainOperatorTest]))
  })

  it('selects the Memfit sidebar test when only AIAgentSideTabs changes', async () => {
    const tests = await select(['app/renderer/src/main/src/pages/ai-agent/AIAgentSideTabs/AIAgentSideTabs.tsx'])
    expect(tests).toContain('app/renderer/src/main/src/pages/ai-agent/__test__/AIAgentSideList.test.tsx')
  })

  it('does not add workspace behavior tests when only the Yakit entry changes', async () => {
    const tests = await select(['app/renderer/src/main/src/editions/yakit/index.ts'])
    expect(tests).not.toContain(mainOperatorTest)
  })

  it('selects the edition test once alongside existing Link tests', async () => {
    const tests = await select([
      editionTest,
      'app/renderer/src/main/editionAlias.mjs',
      'app/renderer/src/main/vite.link.config.mts',
    ])
    expect(tests).toEqual([editionTest, ...linkDevTests].sort())
  })

  it('does not add the edition test for unrelated renderer or Link changes', async () => {
    const tests = await select([
      'app/renderer/src/main/src/pages/home/Home.tsx',
      'app/renderer/src/main/vite.link.config.mts',
    ])
    expect(tests).not.toContain(editionTest)
  })

  it('runs a changed e2e test file itself', async () => {
    const tests = await select(['e2e/fixtures/__test__/link-boundary.test.mjs'])
    expect(tests).toContain('e2e/fixtures/__test__/link-boundary.test.mjs')
  })

  it('runs its own test when the selector changes', async () => {
    expect(await select(['scripts/ci-select-vitest-tests.js'])).toContain(selfTest)
  })

  it('selects nothing when only docs change', async () => {
    expect(await select(['docs/release-notes.md'])).toEqual([])
  })
})
