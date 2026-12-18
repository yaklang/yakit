import assert from 'node:assert/strict'
import path from 'node:path'
import { access, copyFile, writeFile } from 'node:fs/promises'
import { readWebFuzzerTabState } from './web-fuzzer.driver.mjs'

const visibleText = async (text) => {
  let found
  await browser.waitUntil(
    async () => {
      for (const item of await $$(`//*[text()=${JSON.stringify(text)}]`)) {
        if (await item.isDisplayed()) {
          found = item
          return true
        }
      }
      return false
    },
    { timeout: 15_000, timeoutMsg: `Missing visible text ${text}` },
  )
  return found
}
const fillText = async (element, value) => {
  await element.click()
  await browser.keys([process.platform === 'darwin' ? 'Meta' : 'Control', 'a'])
  await browser.keys('Backspace')
  // A single WebDriver sendKeys can outrun this controlled input's renders.
  // Wait for each actual keystroke, then verify exactly what will be submitted.
  for (const character of value) await element.addValue(character)
  assert.equal(await element.getValue(), value)
}
const projectManager = async () => {
  await $('[data-testid="ui-op-setting-trigger"]').click()
  await (await visibleText('项目管理')).moveTo()
  await (await visibleText('切换项目')).click()
  await $('[class*="yakit-hint-wrapper"]').$('button=确定').click()
  await $('[data-testid="project-manage"]').waitForDisplayed()
}

/** Optional local regression input; never checks a user's project/database into the repository. */
export const verifyFreshProjectImport = async (projectFile) => {
  const absolutePath = path.resolve(projectFile)
  await access(absolutePath)
  // Keep a byte-for-byte copy alongside the disposable databases; never
  // import or modify the user's original file in place.
  const importPath = path.join(path.dirname(process.env.YAKIT_E2E_USER_DATA), 'web-fuzzer-regression.yakitproject')
  await copyFile(absolutePath, importPath)
  const name = `MCP-import-${Date.now()}`
  const rowSelector = `[data-testid="project-open"][data-project-name="${name}"]`
  const expectedTabs = Number(process.env.YAKIT_E2E_WEB_FUZZER_PROJECT_TABS || 28)
  const expectedGroups = Number(process.env.YAKIT_E2E_WEB_FUZZER_PROJECT_GROUPS || 6)
  await projectManager()
  const importProject = async () => {
    await (await visibleText('导入')).click()
    await fillText(await $('input[placeholder="请输入绝对路径"]'), importPath)
    await fillText(await $('input[placeholder="请输入项目名"]'), name)
    await $('button=导入').click()
    await $(rowSelector).waitForDisplayed({ timeout: 30_000 })
  }
  await importProject()
  // 删除本 suite 刚导入的隔离副本及其数据库，再次导入；原 .yakitproject 不变。
  const projectRow = await $(rowSelector).$('./ancestor::div[contains(@class, "table-opt")][1]')
  await projectRow.$('[class*="del-style"]').click()
  await $('button=清除').click()
  await $(rowSelector).waitForExist({ reverse: true })
  await importProject()
  // Startup restores WF only if it was the last selected route. Do not
  // depend on another spec having already visited it in this isolated profile.
  await browser.execute(() => window.yakitBridge.cache.setRemoteKey('select-first-menu-tab-key', 'httpFuzzer'))
  const frames = []
  await Promise.all([
    (async () => {
      await $(rowSelector).click()
      // Wait for restoration to register the existing top-level page. Home
      // can flash briefly during mount and must not be clicked in that gap.
      const existing = await $('span.content-ellipsis=Web Fuzzer')
      await existing.waitForDisplayed({ timeout: 30_000 })
      if (!(await readWebFuzzerTabState()).visible) await existing.click()
      await $('[data-testid="web-fuzzer-tab-list"]').waitForDisplayed()
    })(),
    (async () => {
      for (let i = 0; i < 160; i++) {
        const state = await readWebFuzzerTabState()
        frames.push({ tabs: state.tabs.map((t) => t.id), groups: state.groups.map((g) => g.id) })
        await browser.pause(50)
      }
    })(),
  ])
  await browser.waitUntil(
    async () => {
      const state = await readWebFuzzerTabState()
      return state.visible && state.tabs.length === expectedTabs && state.groups.length === expectedGroups
    },
    { timeout: 20_000, timeoutMsg: 'Fresh import did not restore expected Web Fuzzer nodes' },
  )
  for (const frame of frames) {
    assert.equal(new Set(frame.tabs).size, frame.tabs.length)
    assert.equal(new Set(frame.groups).size, frame.groups.length)
  }
  const dir = path.join(process.env.YAKIT_E2E_ARTIFACTS_DIR, 'web-fuzzer-mcp')
  await writeFile(path.join(dir, 'fresh-import-frames.json'), JSON.stringify(frames, null, 2))
  return { tabs: expectedTabs, groups: expectedGroups, frames: frames.length }
}
