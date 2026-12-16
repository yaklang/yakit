// Electron-only, scoped to one isolated main window. Hold the real outbound
// frame so assertions run on the two sides of the same committed mutation.
export const holdFinish = () =>
  browser.electron.execute((electron) => {
    const window = electron.BrowserWindow.getAllWindows().find((win) => {
      const url = win.webContents.getURL()
      return url.includes('/renderer/pages/main/') || url.startsWith('http://127.0.0.1:3000/')
    })
    if (!window || globalThis.__wfDelivery) throw new Error('Expected one fresh workspace delivery probe')
    const contents = window.webContents
    const send = contents.send
    const probe = { contents, send, held: null, phases: [] }
    globalThis.__wfDelivery = probe
    contents.send = function (channel, ...args) {
      if (args[0]?.MessageType === 'web_fuzzer_workspace') {
        const frame = JSON.parse(Buffer.from(args[0].Data).toString('utf8'))
        probe.phases.push({ phase: frame.phase, id: frame.operationId })
        if (!probe.held && frame.phase === 'finish') {
          probe.held = [channel, ...args]
          return
        }
      }
      return send.call(this, channel, ...args)
    }
  })

export const restoreDelivery = () =>
  browser.electron.execute(() => {
    const probe = globalThis.__wfDelivery
    if (!probe) return
    delete globalThis.__wfDelivery
    probe.contents.send = probe.send
    if (probe.held) probe.contents.send(...probe.held)
    return probe.phases
  })

const snapshot = () =>
  browser.execute(async () => {
    const state = JSON.parse(await window.yakitBridge.cache.getRemoteProjectKey('web-fuzzer-workspace/snapshot'))
    return { revision: state.workspaceRevision, source: state.changedBy, nodes: JSON.parse(state.cache || '[]') }
  })

export const mask = () =>
  browser.execute(() => {
    const list = document.querySelector('[data-testid="web-fuzzer-tab-list"]')
    const boundary = list?.closest('[inert]')
    const status = document.querySelector('[data-testid="web-fuzzer-workspace-mask"]')
    return { inert: !!boundary, visible: !!status?.getClientRects().length }
  })

// Inspect the rendered overlay while Finish is held. Preview both palettes in
// this document only, leaving the user's saved theme untouched.
const verifyWorkspaceOutline = async (q) => {
  const original = await browser.execute(() => document.documentElement.getAttribute('data-theme'))
  const colors = []
  try {
    for (const theme of ['light', 'dark']) {
      const view = await browser.execute((theme) => {
        document.documentElement.setAttribute('data-theme', theme)
        const overlay = document.querySelector('[data-testid="web-fuzzer-workspace-mask"]')
        const badge = overlay.firstElementChild
        const frame = overlay.getBoundingClientRect()
        const tip = badge.getBoundingClientRect()
        const outline = getComputedStyle(overlay, '::before')
        return {
          transparent: getComputedStyle(overlay).backgroundColor === 'rgba(0, 0, 0, 0)',
          // Chromium may serialize the operation once for each mask layer.
          outlined:
            outline.maskComposite.split(',').every((op) => op.trim() === 'exclude') &&
            outline.backgroundImage.includes('gradient'),
          corner:
            tip.width > 0 &&
            tip.height > 0 &&
            Math.abs(frame.right - tip.right) < 1 &&
            Math.abs(frame.bottom - tip.bottom) < 1,
          label: badge.innerText,
          color: getComputedStyle(badge).backgroundColor,
        }
      }, theme)
      q.assert.ok(view.transparent && view.outlined && view.corner, JSON.stringify(view))
      q.assert.match(view.label, /暂时只读|暫時唯讀|Read-only/)
      colors.push(view.color)
      await q.shot(theme === 'light' ? 'workspace-locked' : 'workspace-locked-dark')
    }
    q.assert.notEqual(colors[0], colors[1])
  } finally {
    await browser.execute((theme) => {
      if (theme === null) document.documentElement.removeAttribute('data-theme')
      else document.documentElement.setAttribute('data-theme', theme)
    }, original)
  }
}

// Observe DOM changes instead of polling, which can miss a single-frame flash.
const observeMask = () =>
  browser.execute(() => {
    const changes = []
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.removedNodes)
          if (node.matches?.('[data-testid="web-fuzzer-workspace-mask"]')) changes.push('hide')
        for (const node of record.addedNodes)
          if (node.matches?.('[data-testid="web-fuzzer-workspace-mask"]')) changes.push('show')
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    window.__wfMaskProbe = { changes, observer }
  })

const stopObservingMask = () =>
  browser.execute(() => {
    const { observer, changes } = window.__wfMaskProbe
    observer.disconnect()
    delete window.__wfMaskProbe
    return changes
  })

export const conflict = async (q, action, expectedRevision) => {
  let rejection
  await q.assert.rejects(action, (error) => {
    rejection = error.value
    return rejection?.code === 'WORKSPACE_CHANGED'
  })
  q.assert.equal(rejection.persisted, false)
  q.assert.equal(rejection.requiresRefresh, true)
  q.assert.equal(rejection.expectedRevision, expectedRevision)
  q.assert.ok(rejection.currentRevision)
  return rejection
}

export async function verifyWorkspaceHandoff(q, u) {
  const a = q.assert
  const id = 'e2e-hand-off'
  const groupId = 'e2e-hand-off-group'
  const tab = (tabId) => ({ tabId, tabName: tabId, request: q.request('/ui/' + tabId), isHttps: false })
  const unlocked = () => u.wait(async () => !(await mask()).inert, 'workspace editor unlocked')
  const callsBefore = q.requests.length

  await q.check('交接期间禁用编辑，提交后丢失确认仍然只写一次', async () => {
    await q.call('create_web_fuzzer_group', {
      groupId,
      groupName: 'E2E 交接',
      expand: true,
      openFlag: true,
      initialTabs: [tab(id)],
    })
    await u.members(groupId, [id])
    await u.select(id)
    const before = await snapshot()
    a.equal(before.revision, q.revision)
    const name = 'E2E 已提交待同步'
    await holdFinish()
    let result, phases
    try {
      const operation = q.call('update_web_fuzzer_tab', { tabId: id, tabName: name }, { uiSync: 'timeout' })
      // Check the editor before the backend's acknowledgement deadline.
      let settled = false
      const done = () => {
        settled = true
      }
      operation.then(done, done)
      await u.wait(
        () => settled || browser.electron.execute(() => !!globalThis.__wfDelivery?.held),
        'Finish held after commit',
      )
      if (settled) {
        await operation
        a.fail('Expected to observe Finish before the acknowledgement deadline')
      }
      a.equal((await mask()).inert, true)
      await u.wait(async () => (await mask()).visible, 'mask visible for slow commit')
      const persisted = await snapshot()
      a.notEqual(persisted.revision, before.revision)
      a.equal(persisted.nodes.find((n) => n.id === id).verbose, name)
      a.equal((await q.readUI()).tabs.find((t) => t.id === id).name, id)
      await verifyWorkspaceOutline(q)
      result = await operation
      // The first commit is durable, but the renderer has not seen Finish.
      // A second operation's Abort must not unlock the first operation.
      await q.expectError('close_web_fuzzer_tabs', { tabIds: [id] }, /workspace busy/)
      await u.wait(
        () => browser.electron.execute(() => globalThis.__wfDelivery?.phases.at(-1)?.phase === 'abort'),
        'busy Abort',
      )
      a.deepEqual(await mask(), { inert: true, visible: true })
      a.deepEqual(await snapshot(), persisted)
    } finally {
      phases = await restoreDelivery()
    }
    a.deepEqual(
      phases.map((f) => f.phase),
      ['prepare', 'finish', 'prepare', 'abort'],
    )
    a.equal(phases[0].id, phases[1].id)
    a.equal(phases[2].id, phases[3].id)
    a.notEqual(phases[0].id, phases[2].id)
    await unlocked()
    await q.waitUI((s) => s.tabs.some((t) => t.id === id && t.name === name), 'delayed Finish applied')
    const after = await snapshot()
    a.equal(after.revision, result.workspaceRevision)
    a.equal(after.source, 'mcp')
    return { phases, revision: after.revision }
  })

  await q.check('人工编辑后立即改名，拒绝过期版本并保留编辑器草稿', async () => {
    const revision = q.revision
    await u.editRequestAndConcurrency(id, q.request('/ui/pending-draft'), 7)
    // No sleep or workspace read between Monaco input and the stale write.
    const stale = await conflict(
      q,
      () => q.call('update_web_fuzzer_tab', { tabId: id, tabName: 'stale-name' }),
      revision,
    )
    a.notEqual(stale.currentRevision, revision)
    a.equal(stale.changedBy, 'user')
    await unlocked()
    await u.request(id, '/ui/pending-draft')
    const fresh = await q.call('get_web_fuzzer_tab', { tabId: id, includeRequest: true })
    a.equal(fresh.workspaceRevision, stale.currentRevision)
    a.equal(fresh.node.concurrent, 7)
    a.match(fresh.node.request, /pending-draft/)
    a.notEqual(fresh.node.name, 'stale-name')
    await q.call('update_web_fuzzer_tab', { tabId: id, tabName: 'fresh-name' })
    await q.waitUI((s) => s.tabs.some((t) => t.id === id && t.name === 'fresh-name'), 'fresh write')
    await u.request(id, '/ui/pending-draft')
    const committed = await snapshot()
    a.equal(committed.nodes.find((n) => n.id === id).pageParams.request, fresh.node.request)
    a.equal(committed.revision, q.revision)
  })

  await q.check('连接编辑器时缺少版本号要拒绝，不能改变存储或遗留遮罩', async () => {
    const before = await snapshot()
    await conflict(q, () => q.call('close_web_fuzzer_tabs', { tabIds: [id] }, { omitRevision: true }), '')
    await unlocked()
    a.deepEqual(await snapshot(), before)
    await u.members(groupId, [id])
  })

  await q.check('同一版本并发追加只有一次提交，重新读取后补齐另一个标签', async () => {
    const revision = q.revision
    const ids = ['e2e-racer-left', 'e2e-racer-right']
    const append = (tabId) =>
      q.call('create_web_fuzzer_tabs', { targetGroupId: groupId, tabs: [tab(tabId)], openFlag: false })
    await observeMask()
    let writes, maskChanges
    try {
      // Make the first commit slow enough to show the mask. Its acknowledgement
      // releases the second writer, which will abort on the stale revision.
      await holdFinish()
      const pending = Promise.allSettled(ids.map(append))
      try {
        await u.wait(() => browser.electron.execute(() => !!globalThis.__wfDelivery?.held), 'concurrent Finish held')
        await u.wait(async () => (await mask()).visible, 'one mask for the write burst')
      } finally {
        await restoreDelivery()
      }
      writes = await pending
      await unlocked()
    } finally {
      maskChanges = await stopObservingMask()
    }
    a.deepEqual(maskChanges, ['show', 'hide'])
    const winner = writes.findIndex((r) => r.status === 'fulfilled')
    a.equal(writes.filter((r) => r.status === 'fulfilled').length, 1, JSON.stringify(writes))
    const loser = 1 - winner
    const stale = await conflict(
      q,
      async () => {
        throw writes[loser].reason
      },
      revision,
    )
    a.equal(stale.currentRevision, writes[winner].value.workspaceRevision)
    a.equal(stale.changedBy, 'mcp')
    await u.members(groupId, [id, ids[winner]])
    const latest = await q.call('list_web_fuzzer_tabs', { scope: 'group', groupId })
    a.equal(latest.workspaceRevision, stale.currentRevision)
    a.deepEqual(
      latest.items.map((t) => t.tabId),
      [id, ids[winner]],
    )
    await append(ids[loser])
    await u.members(groupId, [id, ids[winner], ids[loser]])
    await q.call('close_web_fuzzer_tabs', { tabIds: ids })
    await u.members(groupId, [id])
    await u.absent(ids)
    const saved = await snapshot()
    a.equal(saved.revision, q.revision)
    a.equal(saved.nodes.filter((n) => n.id === groupId).length, 1)
    a.ok(saved.nodes.every((n) => !ids.includes(n.id)))
    return { winner: ids[winner], retried: ids[loser], maskChanges }
  })

  await q.check('序列缓存异常会回滚标签配置，恢复后可复用相同 ID', async () => {
    const retryId = 'e2e-rollback'
    const args = { targetGroupId: groupId, tabs: [tab(retryId)], openFlag: false }
    const before = await snapshot()
    const sequence = await browser.execute(() => window.yakitBridge.cache.getRemoteProjectKey('fuzzer_sequence_cache'))
    const setSequence = (value) =>
      browser.execute((value) => window.yakitBridge.cache.setRemoteProjectKey('fuzzer_sequence_cache', value), value)
    try {
      await setSequence('invalid-json-for-rollback-test')
      // The fixture write itself now advances the shared workspace revision.
      await q.call('get_web_fuzzer_workspace')
      const corrupted = await snapshot()
      await q.expectError('create_web_fuzzer_tabs', args, /invalid Web Fuzzer sequence cache/)
      a.deepEqual(await snapshot(), corrupted)
    } finally {
      await setSequence(sequence)
    }
    await unlocked()
    await u.absent([retryId])
    a.deepEqual((await snapshot()).nodes, before.nodes)
    await q.call('get_web_fuzzer_workspace')
    await q.call('create_web_fuzzer_tabs', args)
    await q.call('close_web_fuzzer_tabs', { tabIds: [retryId] })
    await u.absent([retryId])
    await u.reload(id)
    await u.members(groupId, [id])
    await u.absent([retryId, 'e2e-racer-left', 'e2e-racer-right'])
    await u.request(id, '/ui/pending-draft')
    await u.controls(id, { concurrent: 7 })
    await q.call('close_web_fuzzer_tabs', { tabIds: [id] })
    await u.absent([groupId, id])
    a.equal(q.requests.length, callsBefore)
  })
}

// Exercise the failed editor-save path before leaving the disposable source
// project. The next project's first prepare must never retry this draft.
export async function leaveFailedWorkspaceDraft(q, u) {
  const id = 'e2e-previous-project-draft'
  await q.call('get_web_fuzzer_workspace')
  await q.call('create_web_fuzzer_tabs', {
    tabs: [id, 'e2e-switch-anchor'].map((tabId) => ({
      tabId,
      tabName: tabId,
      isHttps: false,
      request: q.request('/ui/before-switch'),
    })),
    openFlag: true,
  })
  await u.tabs([id])
  await u.select(id)
  await u.request(id, '/ui/before-switch')
  const original = await browser.execute(() => window.yakitBridge.cache.getRemoteProjectKey('fuzzer_sequence_cache'))
  const setSequence = (value) =>
    browser.execute((value) => window.yakitBridge.cache.setRemoteProjectKey('fuzzer_sequence_cache', value), value)
  try {
    await setSequence('invalid-json-for-rollback-test')
    await u.editRequestAndConcurrency(id, q.request('/ui/failed-save'), 7)
    await u.request(id, '/ui/failed-save')
    await browser.pause(1600) // Allow the renderer's trailing save to fail before restoring the sequence.
    const before = await snapshot()
    q.assert.match(before.nodes.find((node) => node.id === id).pageParams.request, /before-switch/)
    return before.revision.split('/')[0]
  } finally {
    await setSequence(original)
  }
}

export async function verifyProjectIsolation(q, previousProject) {
  const read = () =>
    browser.execute(async () => {
      const state = JSON.parse(await window.yakitBridge.cache.getRemoteProjectKey('web-fuzzer-workspace/snapshot'))
      return {
        projectId: state.projectId,
        ids: JSON.parse(state.cache)
          .map((node) => node.id)
          .sort(),
        sequence: state.sequence,
      }
    })
  const before = await read()
  q.assert.notEqual(before.projectId, previousProject)
  const tab = (await q.readUI()).tabs[0]
  q.assert.ok(tab)
  // Exercise the real preload -> IPC -> gRPC metadata guard. Use the current
  // cache as the value so that a broken guard never destroys the test fixture.
  const rejected = await browser.execute(async (previousProject) => {
    const cache = window.yakitBridge.cache
    const value = await cache.getRemoteProjectKey('fuzzer-list-cache')
    try {
      await cache.setRemoteProjectKey('fuzzer-list-cache', value, previousProject)
      return false
    } catch (error) {
      return String(error).includes('project changed')
    }
  }, previousProject)
  q.assert.equal(rejected, true)
  await q.call('get_web_fuzzer_workspace')
  await q.call('update_web_fuzzer_tab', { tabId: tab.id, openFlag: false })
  q.assert.deepEqual(await read(), before)
  return { nodes: before.ids.length, groupsWithSequences: JSON.parse(before.sequence || '[]').length }
}
