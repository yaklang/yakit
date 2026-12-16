import { conflict, holdFinish, mask, restoreDelivery } from './workspace-handoff.mjs'

const groupId = 'qa-seq-group'
const page = 'qa-seq-view'
const second = 'qa-seq-second'
const secondName = 'QA next echo'
const secondPath = '/ui/next-echo'
const other = 'qa-other-view'
const tabName = 'QA local echo'
const path = '/ui/sequence-echo'
const view = '[class*="RenderSubPage-module_fuzzer-sequence-list-item"]'
const step = '[data-sequence-step-id]'
const selected = '[class*="fuzzer-sequence-list-item-isSelect"] ' + step
const addButton = '[class*="fuzzer-sequence-left-heard-extra"] button:first-child'
const title = '[class*="fuzzer-sequence-list-item-heard-title"]'
const popup = '[data-testid="web-fuzzer-sequence-name"]'

// Keep-alive views share the document. Assertions must target the visible group.
const visible = async (selector) => {
  for (const node of await $$(selector)) if (await node.isDisplayed()) return node
  throw new Error(`No visible ${selector}`)
}
const label = async () => (await visible(step)).getText()
const openName = async () => {
  if (!(await $(popup).isDisplayed())) await (await visible(`${title} button`)).click()
  await $(popup).waitForDisplayed()
  await (await visible(popup)).click()
  await browser.waitUntil(() => browser.execute((selector) => document.activeElement.matches(selector), popup))
}

// Bypass WebDriver's normal wait for clickability. A click queued until
// unlock would test the opposite of the required behavior.
const clickAt = async ({ x, y }) => browser.action('pointer').move({ x, y, duration: 0 }).down().up().perform()

async function duringHandoff(q, u, write, inspect) {
  await holdFinish()
  const pending = write()
  let settled = false
  const done = () => {
    settled = true
  }
  pending.then(done, done)
  let evidence
  try {
    await u.wait(
      () => settled || browser.electron.execute(() => !!globalThis.__wfDelivery?.held),
      'hold Sequence Finish',
    )
    if (settled) {
      await pending
      q.assert.fail('The write ended before the lock could be checked')
    }
    await u.wait(async () => (await mask()).visible, 'visible workspace lock')
    q.assert.deepEqual(await mask(), { inert: true, visible: true })
    evidence = await inspect()
    q.assert.equal(settled, false)
  } finally {
    await restoreDelivery()
    await pending
    await u.wait(async () => !(await mask()).inert, 'unlock after Sequence handoff')
  }
  return evidence
}

const controls = (id) =>
  browser.execute(
    (id, step, view, popup) => {
      const shown = (selector) => [...document.querySelectorAll(selector)].find((n) => n.getClientRects().length)
      const header = document.querySelector(`[data-testid="web-fuzzer-tab"][data-page-id="${id}"]`)
      header?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      const surface = shown(view)
      const add = surface?.querySelector('[class*="fuzzer-sequence-left-heard-extra"] button')
      const input = shown(popup)
      const locked = (el) => !!el?.closest('[inert]')
      const center = (el) => {
        if (!el) return null
        const rect = el.getBoundingClientRect()
        return { x: Math.floor(rect.left + rect.width / 2), y: Math.floor(rect.top + rect.height / 2) }
      }
      const pane = document.getElementById(id)
      return {
        headerLocked: locked(header),
        paneLocked: locked(pane),
        sequenceLocked: locked(surface),
        popupLocked: !input || locked(input) || input.disabled || input.readOnly,
        value: input?.value,
        steps: [...document.querySelectorAll(step)]
          .filter((item) => item.getClientRects().length)
          .map((item) => item.textContent),
        add: center(add),
        header: center(header?.querySelector('.content-ellipsis')),
      }
    },
    id,
    step,
    view,
    popup,
  )

export const verifySequenceEditLock = (q, u, id, write) =>
  duringHandoff(q, u, write, async () => {
    const active = await u.active()
    const before = await controls(id)
    q.assert.ok(before.headerLocked && before.sequenceLocked, JSON.stringify(before))
    await q.shot(active === id ? 'sequence-draft-locked' : 'sequence-and-tabs-locked')
    await clickAt(before.header)
    await clickAt(before.add)
    q.assert.equal(await u.active(), active)
    q.assert.deepEqual((await controls(id)).steps, before.steps)
    return before
  })

export async function verifySequenceUI(q, u) {
  const a = q.assert
  const count = q.requests.length
  const read = () => q.call('get_web_fuzzer_sequence', { groupId })
  const focus = async (id) => {
    await q.waitUI((s) => s.tabs.some((t) => t.id === id && t.active), 'focused tab ' + id)
    await u.waitPane(id)
  }
  const enter = async () => {
    await (await u.label(page, '序列')).click()
    await u.wait(() => u.sequenceVisible(), 'Sequence visible')
    await u.wait(async () => (await $$(step)).length > 0, 'Sequence step mounted')
  }
  const choose = async (name) => {
    const list = await visible(view)
    const selects = await list.$$('[class*="fuzzer-sequence-list-item-body"] .ant-select')
    const select = selects[selects.length - 1]
    await (await select.$('.ant-select-selector')).click()
    const option = await select.$(`.ant-select-item-option[title="${name}"]`)
    await option.waitForClickable()
    await option.click()
  }
  let stepId, secondId
  const selectedId = async () => (await visible(selected)).getAttribute('data-sequence-step-id')
  const rename = (name) => q.call('rename_web_fuzzer_sequence_step', { groupId, stepId, name })

  await q.check('从界面执行两个本机回显步骤，按顺序各执行一次并逐项核对 200 和响应内容', async () => {
    await q.call('get_web_fuzzer_workspace')
    await q.call('create_web_fuzzer_group', {
      groupId,
      groupName: 'QA Sequence',
      expand: true,
      openFlag: true,
      initialTabs: [
        { tabId: page, tabName, request: q.request(path), isHttps: false },
        { tabId: second, tabName: secondName, request: q.request(secondPath), isHttps: false },
      ],
    })
    await u.members(groupId, [page, second])
    await u.select(page)
    await u.request(page, path)
    await enter()
    await choose(tabName)
    await (await visible(addButton)).click()
    await u.wait(async () => (await (await visible(view)).$$(step)).length === 2, 'second step added')
    await choose(secondName)
    await u.wait(async () => (await read()).stepCount === 2, 'saved local steps')
    const saved = await read()
    stepId = saved.steps[0].stepId
    secondId = saved.steps[1].stepId
    a.deepEqual(
      saved.steps.map((s) => s.tabId),
      [page, second],
    )
    a.equal(await (await visible(step)).getAttribute('data-sequence-step-id'), stepId)
    a.equal(q.requests.length, count)
    await (await visible('[class*="fuzzer-sequence-left-heard-extra"] button:last-child')).click()
    await u.wait(() => q.requests.length >= count + 2, 'both local echoes received')
    // The server sees the second request before Electron handles the end
    // event. Until then the step click handler deliberately ignores selection.
    await u.wait(
      async () =>
        (await (await visible(addButton)).isEnabled()) && (await (await visible(`${title} button`)).isEnabled()),
      'Sequence has finished and step selection is enabled',
    )
    a.deepEqual(
      q.requests.slice(count).map(({ method, url, body }) => ({ method, url, body })),
      [path, secondPath].map((url) => ({ method: 'GET', url, body: '' })),
    )
    for (const [id, expectedPath] of [
      [stepId, path],
      [secondId, secondPath],
    ]) {
      await (await visible(`[data-sequence-step-id="${id}"]`)).click()
      await u.wait(async () => (await selectedId()) === id, 'active step ' + id)
      await u.wait(
        () =>
          browser.execute(
            (view, expectedPath) =>
              [...document.querySelectorAll(view + ' .monaco-editor .view-lines')].some((el) => {
                const text = el.textContent.replaceAll('\u00a0', ' ')
                return (
                  el.getClientRects().length &&
                  text.includes('HTTP/1.1 200') &&
                  text.includes('webfuzzer-local') &&
                  text.includes(expectedPath)
                )
              }),
            view,
            expectedPath,
          ),
        'Sequence response ' + expectedPath,
      )
      await q.shot(id === stepId ? 'sequence-loopback-result' : 'sequence-second-result')
    }
    a.equal((await read()).workspaceRevision, saved.workspaceRevision, 'running a step is not a manual edit')
    return { stepId, secondId, requestCount: q.requests.length - count, paths: [path, secondPath], status: 200 }
  })

  await q.check('改名输入未失焦时先保存人工修改，拒绝过期写入', async () => {
    const { workspaceRevision } = await read()
    await openName()
    await browser.keys('Q')
    const draft = await (await visible(popup)).getValue()
    a.ok(draft.includes('Q'))
    const stale = await conflict(q, () => rename('outdated'), workspaceRevision)
    a.equal(stale.changedBy, 'user')
    await u.wait(async () => !(await mask()).inert, 'unlock after user edit')
    const saved = await read()
    a.equal(saved.steps[0].name, draft)
    a.equal(saved.steps[0].tabId, page)
    a.equal(await label(), draft)
    return { draft, code: stale.code }
  })

  await q.check('序列前台改名时锁住步骤、改名浮层和标签栏，解锁后保留当前步骤', async () => {
    await openName()
    const locked = await duringHandoff(
      q,
      u,
      () => rename('QA saved'),
      async () => {
        const before = await controls(page)
        await q.shot('sequence-locked')
        a.ok(before.headerLocked && before.sequenceLocked, JSON.stringify(before))
        a.ok(before.value?.includes('Q'), 'the pending editor remains mounted under the lock')
        await browser.keys('X')
        const typed = await controls(page)
        a.equal(typed.value, before.value, 'pending popover must not accept keyboard input')
        a.equal(before.popupLocked, true, 'the open edit popover is also read-only')
        await clickAt(before.add)
        a.deepEqual((await controls(page)).steps, before.steps)
        return before
      },
    )
    await u.wait(async () => (await label()) === 'QA saved', 'renamed active step')
    a.equal(await u.active(), page)
    a.equal(await (await visible(step)).getAttribute('data-sequence-step-id'), stepId)
    a.equal((await read()).steps[0].name, 'QA saved')
    a.equal(await selectedId(), secondId, 'renaming the first step must not select it')
    await browser.keys('Escape')
    return locked
  })

  await q.check('序列和独立标签共存时后台更新不抢焦点，锁内无法切页或添加步骤', async () => {
    await q.call('create_web_fuzzer_tabs', {
      openFlag: false,
      tabs: [{ tabId: other, tabName: 'QA separate', request: q.request('/ui/other-draft'), isHttps: false }],
    })
    await u.tabs([other])
    a.equal(await u.active(), page)
    a.equal(await label(), 'QA saved')
    const locked = await verifySequenceEditLock(q, u, other, () =>
      q.call('update_web_fuzzer_tab', { tabId: other, tabName: 'QA changed', openFlag: false }),
    )
    await q.waitUI((s) => s.tabs.some((t) => t.id === other && t.name === 'QA changed'), 'background tab renamed')
    a.equal(await u.active(), page)
    a.equal(await label(), 'QA saved')
    return locked
  })

  await q.check('序列和独立标签同版本并发修改时仅一次提交，重读后重试保留两处修改', async () => {
    const revision = (await read()).workspaceRevision
    const writes = [
      () => rename('QA parallel'),
      () => q.call('update_web_fuzzer_tab', { tabId: other, tabName: 'QA updated', openFlag: false }),
    ]
    const results = await Promise.allSettled(writes.map((write) => write()))
    a.equal(results.filter((r) => r.status === 'fulfilled').length, 1, JSON.stringify(results))
    const winner = results.findIndex((r) => r.status === 'fulfilled')
    const stale = await conflict(q, () => Promise.reject(results[1 - winner].reason), revision)
    a.equal(stale.currentRevision, results[winner].value.workspaceRevision)
    a.equal(stale.changedBy, 'mcp')
    const verify = async (stepName, otherName) => {
      const sequence = await read()
      const tab = await q.call('get_web_fuzzer_tab', { tabId: other, includeRequest: true })
      a.equal(sequence.workspaceRevision, tab.workspaceRevision)
      a.deepEqual(
        sequence.steps.map((s) => s.tabId),
        [page, second],
      )
      a.equal(sequence.steps[0].name, stepName)
      a.equal(tab.node.name, otherName)
      a.match(tab.node.request, /other-draft/)
      a.equal(await u.active(), page)
      a.equal(await label(), stepName)
      a.equal(await selectedId(), secondId)
      return sequence.workspaceRevision
    }
    const revisionAfterRace = await verify(
      winner === 0 ? 'QA parallel' : 'QA saved',
      winner === 1 ? 'QA updated' : 'QA changed',
    )
    a.equal(revisionAfterRace, stale.currentRevision)
    await writes[1 - winner]()
    await verify('QA parallel', 'QA updated')
    return { firstCommit: winner === 0 ? 'sequence' : 'tab', conflict: stale.code }
  })

  await q.check('显式聚焦切回标签，后台序列改名锁住当前编辑器且不抢焦点', async () => {
    await q.call('update_web_fuzzer_tab', { tabId: other, openFlag: true })
    await focus(other)
    await u.request(other, '/ui/other-draft')
    a.equal(await u.sequenceVisible(), false)
    const request = (await q.readUI()).activeRequestText
    a.match(request, /other-draft/)
    await (await visible(`[id="${other}"] .monaco-editor .view-lines`)).click()
    await u.wait(
      () =>
        browser.execute(
          (id) =>
            document.getElementById(id).contains(document.activeElement) &&
            !!document.activeElement.closest('.monaco-editor'),
          other,
        ),
      'request editor focused before handoff',
    )
    const locked = await duringHandoff(
      q,
      u,
      () => rename('QA background'),
      async () => {
        const before = await controls(other)
        a.ok(before.headerLocked && before.paneLocked, JSON.stringify(before))
        await q.shot('tab-and-sequence-locked')
        await browser.keys('X')
        await clickAt((await controls(page)).header)
        a.equal(await u.active(), other)
        a.equal((await q.readUI()).activeRequestText, request)
        return before
      },
    )
    a.equal(await u.active(), other)
    await u.request(other, '/ui/other-draft')
    a.equal((await q.readUI()).activeRequestText, request)
    await u.select(page)
    await enter()
    await u.wait(async () => (await label()) === 'QA background', 'mounted Sequence receives background rename')
    await q.call('update_web_fuzzer_tab', { tabId: page, openFlag: true })
    await focus(page)
    await u.request(page, path)
    a.equal(await u.sequenceVisible(), false)
    await enter()
    a.equal(await label(), 'QA background')
    a.equal(q.requests.length, count + 2)
    await u.leaveSequence()
    await q.call('close_web_fuzzer_tabs', { tabIds: [page, second, other] })
    await u.absent([groupId, page, second, other])
    return locked
  })
}
