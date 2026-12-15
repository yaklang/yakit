import assert from 'node:assert/strict'
import { readWebFuzzerTabState } from './web-fuzzer.driver.mjs'
import { replaceInputValue } from './application.driver.mjs'

const paneSelector = (id) => `[id="${id}"]`
const textSelector = (text) => `//*[text()=${JSON.stringify(text)}]`
const visibleText = async (text) => {
  for (const element of await $$(textSelector(text))) if (await element.isDisplayed()) return element
  throw new Error(`Visible UI text not found: ${text}`)
}
export const createWebFuzzerAcceptanceUI = (q) => {
  const u = {}
  u.wait = (fn, label) => browser.waitUntil(fn, { timeout: 15_000, interval: 100, timeoutMsg: label })
  u.active = async () => (await q.readUI()).tabs.find((tab) => tab.active)?.id || ''
  u.waitPane = async (id) => $(paneSelector(id)).waitForDisplayed()
  u.paneText = async (id) => $(paneSelector(id)).getText()
  u.select = async (id) => {
    const header = await $(`[data-testid="web-fuzzer-tab"][data-page-id="${id}"]`)
    // WebDriver wheel-based scrolling does not reliably reveal tabs in the
    // nested horizontal strip. Scroll the DOM element, then click its label
    // through WebDriver (rather than dispatching a synthetic click).
    await browser.execute(
      (element) => element.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' }),
      header,
    )
    await header.$('.content-ellipsis').click()
    await q.waitUI((s) => s.tabs.some((t) => t.id === id && t.active), `select ${id}`)
    await u.waitPane(id)
  }
  u.label = (id, text) =>
    $(paneSelector(id)).$(`.//span[contains(@class,"web-fuzzer-tab-label") and text()=${JSON.stringify(text)}]`)
  u.controls = async (id, expected) => {
    await u.waitPane(id)
    const config = await u.label(id, '配置')
    await config.waitForDisplayed()
    // 配置页本身允许折叠；避免挂载尚未完成时根据 input 可见性误点成折叠。
    const state = await config.$('..').getAttribute('class')
    if (!state.includes('item-active') || state.includes('advanced-config-unShow')) await config.click()
    await $(paneSelector(id)).$('input[id="actualHost"]').waitForDisplayed()
    if (!(await $(paneSelector(id)).$('input[id="concurrent"]').isDisplayed())) {
      // The accordion can still move while the request controls mount. Keep
      // the click away from the adjacent batch-target button during layout.
      const section = await $(paneSelector(id)).$(`.//*[text()="并发配置"]`)
      await section.scrollIntoView({ block: 'center', behavior: 'instant' })
      await section.waitForClickable()
      await section.waitForStable()
      await section.click()
    }
    let values
    await u.wait(
      async () => {
        values = await browser.execute((id) => {
          const pane = document.getElementById(id)
          return {
            actualHost: pane.querySelector('input[id="actualHost"]')?.value,
            concurrent: pane.querySelector('input[id="concurrent"]')?.value,
            minDelaySeconds: pane.querySelector('input[id="minDelaySeconds"]')?.value,
            maxDelaySeconds: pane.querySelector('input[id="maxDelaySeconds"]')?.value,
            isHttps: pane.querySelector('[id="isHttps"]')?.getAttribute('aria-checked'),
            proxy: [
              ...(pane.querySelector('[id="proxy"]')?.closest('.ant-form-item')?.querySelectorAll('.ant-tag[label]') ||
                []),
            ].map((e) => e.getAttribute('label')),
          }
        }, id)
        return Object.entries(expected).every(([key, value]) =>
          key === 'proxy'
            ? value === ''
              ? values.proxy.length === 0
              : values.proxy.includes(value)
            : values[key] === String(value),
        )
      },
      `controls ${id}: ${JSON.stringify(expected)}`,
    )
    return values
  }
  u.request = (id, token) =>
    u.wait(
      () =>
        browser.execute(
          (id, token) =>
            [...(document.getElementById(id)?.querySelectorAll('.monaco-editor .view-lines') || [])].some(
              (e) => e.getClientRects().length && e.textContent.replaceAll('\u00a0', ' ').includes(token),
            ),
          id,
          token,
        ),
      `request ${id}: ${token}`,
    )
  u.hotPatch = async (id, expected) => {
    const label = await u.label(id, '热加载')
    if (!(await label.$('..').getAttribute('class')).includes('item-active')) await label.click()
    await u.wait(
      () =>
        browser.execute(
          (id, expected) => {
            const editor = [...(document.getElementById(id)?.querySelectorAll('.monaco-editor') || [])].find(
              (e) => e.getClientRects().length,
            )
            return (
              !!editor &&
              [...editor.querySelectorAll('.view-line')]
                .map((e) => e.textContent.replaceAll('\u00a0', ' '))
                .join('\n')
                .trim() === expected
            )
          },
          id,
          expected,
        ),
      `hot patch ${id}`,
    )
  }
  u.members = (id, ids) =>
    q.waitUI(
      (s) =>
        s.groups.some((g) => g.id === id) &&
        JSON.stringify(s.tabs.filter((t) => t.groupId === id).map((t) => t.id)) === JSON.stringify(ids),
      `members ${id}`,
    )
  u.group = (id, props) =>
    q.waitUI(
      (s) => s.groups.some((g) => g.id === id && Object.entries(props).every(([k, v]) => g[k] === v)),
      `group ${id}`,
    )
  u.tabs = (ids) => q.waitUI((s) => ids.every((id) => s.tabs.some((t) => t.id === id)), 'tabs present')
  u.absent = (ids) =>
    q.waitUI(
      (s) => ids.every((id) => !s.tabs.some((t) => t.id === id) && !s.groups.some((g) => g.id === id)),
      'nodes absent',
    )
  u.noDuplicates = async () => {
    const s = await q.readUI()
    assert.equal(new Set(s.tabs.map((t) => t.id)).size, s.tabs.length)
    assert.equal(new Set(s.groups.map((g) => g.id)).size, s.groups.length)
    assert.equal(s.tabs.filter((t) => t.active).length, 1)
  }
  u.state = async () => ({
    ...(await q.readUI()),
    ...(await browser.execute(() => ({
      editors: [...document.querySelectorAll('.monaco-editor .view-lines')]
        .filter((e) => e.getClientRects().length)
        .map((e) => e.textContent),
      inputs: [...document.querySelectorAll('input')]
        .filter((e) => e.getClientRects().length)
        .map((e) => ({ id: e.id, value: e.value, checked: e.checked })),
    }))),
  })
  u.same = async (before) => assert.deepEqual(await u.state(), before, 'UI and visible editors must remain unchanged')
  u.unchangedCall = async (tool, args, negative) => {
    const before = await u.state(),
      count = q.requests.length
    const result = negative ? await q.expectError(tool, args, negative) : await q.call(tool, args)
    await u.same(before)
    assert.equal(q.requests.length, count)
    return { tool, uiUnchanged: true, result }
  }
  u.response = (id, token, status = 200) =>
    u.wait(
      () =>
        browser.execute(
          (id, token, status) =>
            [...(document.getElementById(id)?.querySelectorAll('.monaco-editor .view-lines') || [])].some((e) => {
              const text = e.textContent.replaceAll('\u00a0', ' ')
              return (
                e.getClientRects().length &&
                text.includes(token) &&
                text.includes('webfuzzer-local') &&
                text.includes(String(status))
              )
            }),
          id,
          token,
          status,
        ),
      `response ${id}: ${token}`,
    )
  u.multiResponseRows = async (id) => {
    await u.wait(async () => (await u.paneText(id)).includes('成功[3]'), 'three responses')
    return browser.execute(
      (id) =>
        [...document.getElementById(id).querySelectorAll('[class*="virtual-table-row-content"]')].map((e) =>
          [...e.children].map((c) => c.textContent),
        ),
      id,
    )
  }
  u.goHome = async () => {
    await (await visibleText('首页')).click()
    await u.wait(async () => (await visibleText('WebFuzzer')).isDisplayed(), 'home visible')
  }
  u.atHome = () =>
    browser.execute(() =>
      [...document.querySelectorAll('*')].some(
        (e) => e.childElementCount === 0 && e.textContent === 'WebFuzzer' && e.getClientRects().length,
      ),
    )
  u.reload = async (anchor = q.m.anchor) => {
    await browser.refresh()
    // Saved workspaces can restore directly into Web Fuzzer, with Home hidden.
    let opening = false
    await u.wait(async () => {
      if ((await q.readUI()).exists || (await $('[data-testid="home-open-mitm-v2"]').isDisplayed())) return true
      // Project Management can briefly appear before auto-restore. Do not
      // wait for Home inside this poll when the editor may open directly.
      const project = await $('[data-testid="project-open"][data-project-name="[default]"]')
      if (!opening && (await project.isClickable())) {
        await project.click()
        opening = true
      }
      return false
    }, 'project restored after reload')
    // A reload starts a new editor session. Observe its committed state before requesting focus.
    await q.call('get_web_fuzzer_workspace')
    // 重载后先通过 MCP 打开已有页，避免首页入口额外创建一个空白标签。
    await q.call('update_web_fuzzer_tab', { tabId: anchor, openFlag: true })
    await q.waitUI((s) => s.tabs.some((t) => t.id === anchor && t.active), 'workspace restored')
  }
  u.sequenceVisible = () =>
    browser.execute(() =>
      [...document.querySelectorAll('[class*="RenderSubPage-module_fuzzer-sequence-list-item"]')].some(
        (e) => e.getClientRects().length,
      ),
    )
  u.leaveSequence = async () => {
    if (!(await u.sequenceVisible())) return
    await $('[class*="RenderSubPage-module_fuzzer-sequence-list-item"]')
      .$(`.//span[contains(@class,"web-fuzzer-tab-label") and text()="配置"]`)
      .click()
    await u.wait(async () => !(await u.sequenceVisible()), 'sequence hidden')
  }
  u.enterSequence = async (id, mode) => {
    await u.leaveSequence()
    await u.select(q.m.anchor)
    await u.select(id)
    await (await u.label(id, mode)).click()
    await u.wait(() => u.sequenceVisible(), mode)
  }
  u.editRequestAndConcurrency = async (id, request, concurrent) => {
    await u.select(id)
    await u.controls(id, {})
    const input = await $(paneSelector(id)).$('input[id="concurrent"]')
    await input.scrollIntoView({ block: 'center', inline: 'nearest' })
    await input.waitForClickable()
    await replaceInputValue(input, String(concurrent), 'concurrent')
    await browser.keys('Tab')
    const editor = await $(paneSelector(id)).$('.monaco-editor textarea')
    // Monaco's textarea is covered by rendered token spans; focus the
    // visible editor surface as a user would, then type into its input.
    await $(paneSelector(id)).$('.monaco-editor .view-lines').click()
    await browser.keys([process.platform === 'darwin' ? 'Meta' : 'Control', 'a'])
    await browser.keys('Backspace')
    await editor.addValue(request)
  }
  return u
}

export { readWebFuzzerTabState }
