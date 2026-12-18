export default function (q, u) {
  const a = q.assert,
    steps = []
  const add = (name, fn) => steps.push({ name, run: () => q.check(name, fn) })
  const tab = (id) => ({ tabId: id, tabName: id, request: q.request('/ui/' + id), isHttps: false })
  for (const flag of [false, true])
    add(`首页组织操作 openFlag=${flag}`, async () => {
      const id = `e2e-home-${flag}`,
        other = id + '-other',
        group = id + '-group'
      const run = async (tool, args) => {
        await u.goHome()
        await q.call(tool, { ...args, openFlag: flag })
        await u.wait(async () => (await u.atHome()) === !flag, 'home focus')
      }
      await run('create_web_fuzzer_tabs', { tabs: [tab(id), tab(other)] })
      await u.tabs([id, other])
      await run('create_web_fuzzer_group', { groupId: group, groupName: 'E2E 首页', tabIds: [id] })
      await u.members(group, [id])
      await run('update_web_fuzzer_tab', { tabId: id, tabName: 'E2E 首页改名' })
      await run('update_web_fuzzer_group', { groupId: group, groupName: 'E2E 首页改组名', color: 'orange' })
      await u.group(group, { name: 'E2E 首页改组名', color: 'orange' })
      await run('move_web_fuzzer_tabs', { tabIds: [other], targetGroupId: group })
      await u.members(group, [id, other])
      await run('set_web_fuzzer_group_tabs', { groupId: group, tabIds: [other, id] })
      await u.members(group, [other, id])
      await run('delete_web_fuzzer_group', { groupId: group, tabDisposition: 'ungroup' })
      await u.absent([group])
      await u.goHome()
      await q.call('close_web_fuzzer_tabs', { tabIds: [id, other] })
      await u.absent([id, other])
      a.equal(await u.atHome(), true)
    })
  add('首页执行切到对应tab并展示本次响应', async () => {
    await q.call('update_web_fuzzer_tab', { tabId: 'e2e-exec', request: q.request('/ui/from-home') })
    await u.goHome()
    const count = q.requests.length
    await q.call('execute_web_fuzzer_tab', { tabId: 'e2e-exec', timeoutSeconds: 15 })
    await u.response('e2e-exec', '/ui/from-home')
    a.equal(await u.active(), 'e2e-exec')
    a.equal(q.requests.length, count + 1)
  })
  for (const mode of ['序列', '组并发'])
    for (const flag of [false, true])
      add(`${mode}改分组保留视图 openFlag=${flag}`, async () => {
        await q.call('update_web_fuzzer_group', { groupId: 'e2e-exec-group', expand: true })
        await u.group('e2e-exec-group', { expanded: true })
        await u.enterSequence('e2e-exec', mode)
        const name = `E2E ${mode} ${flag}`
        await q.call('update_web_fuzzer_group', {
          groupId: 'e2e-exec-group',
          groupName: name,
          color: flag ? 'green' : 'orange',
          openFlag: flag,
        })
        await u.group('e2e-exec-group', { name })
        for (let i = 0; i < 6; i++) {
          a.equal(await u.sequenceVisible(), true)
          await browser.pause(100)
        }
        await u.members('e2e-exec-group', ['e2e-exec', 'e2e-exec-other'])
        await u.leaveSequence()
      })
  add('序列管理保留分组，拒绝过期改名并同步已打开的视图', async () => {
    const groupId = 'e2e-exec-group'
    const stepId = 'saved-label'
    const count = q.requests.length
    await u.enterSequence('e2e-exec', '序列')
    const initial = await q.call('get_web_fuzzer_sequence', { groupId })
    a.equal(initial.stepCount, 0)
    // Simulate an independent editor save after the agent read the empty view.
    await browser.execute(
      async (groupId, stepId) => {
        const key = 'fuzzer_sequence_cache'
        const cache = window.yakitBridge.cache
        const rows = JSON.parse((await cache.getRemoteProjectKey(key)) || '[]')
        rows.push({
          groupId,
          cacheData: [{ id: stepId, name: 'User label', pageId: 'e2e-exec', pageGroupId: groupId, pageName: 'Draft' }],
        })
        await cache.setRemoteProjectKey(key, JSON.stringify(rows))
      },
      groupId,
      stepId,
    )
    const rename = { groupId, stepId, name: 'Updated label' }
    await q.expectError('rename_web_fuzzer_sequence_step', rename, /WORKSPACE_CHANGED/)
    const list = await q.call('list_web_fuzzer_sequences')
    a.equal(list.items.find((item) => item.groupId === groupId)?.stepCount, 1)
    const saved = await q.call('get_web_fuzzer_sequence', { groupId })
    a.deepEqual(saved.steps, [{ stepId, name: 'User label', tabId: 'e2e-exec' }])
    a.equal(saved.changedBy, 'user')
    const label = () =>
      browser.execute(
        () =>
          [...document.querySelectorAll('[data-sequence-step-id="saved-label"]')].find(
            (node) => node.getClientRects().length,
          )?.textContent,
      )
    await q.call('rename_web_fuzzer_sequence_step', rename)
    await u.wait(async () => (await label()) === rename.name, 'saved Sequence label')
    const renamed = await q.call('get_web_fuzzer_sequence', { groupId })
    a.equal(renamed.steps[0].name, rename.name)
    a.equal(renamed.changedBy, 'mcp')
    await q.expectError('clear_web_fuzzer_sequence', { groupId, confirm: false }, /confirm/)
    await q.call('clear_web_fuzzer_sequence', { groupId, confirm: true })
    await u.wait(async () => !(await label()), 'sequence cleared')
    a.equal(await u.sequenceVisible(), true)
    await browser.pause(650)
    a.deepEqual((await q.call('get_web_fuzzer_sequence', { groupId })).steps, [])
    await u.members(groupId, ['e2e-exec', 'e2e-exec-other'])
    await u.leaveSequence()
    a.equal(q.requests.length, count)
  })
  const rounds = Number(process.env.YAKIT_E2E_WEB_FUZZER_ROUNDS || 3)
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 20)
    throw new Error('YAKIT_E2E_WEB_FUZZER_ROUNDS must be 1..20')
  for (let i = 0; i < rounds; i++)
    add(`恢复与首次执行回归 ${i + 1}`, async () => {
      const before = await q.readUI()
      await u.reload()
      const restored = await q.readUI()
      a.deepEqual(restored.tabs.map((t) => t.id).sort(), before.tabs.map((t) => t.id).sort())
      a.deepEqual(restored.groups.map((g) => g.id).sort(), before.groups.map((g) => g.id).sort())
      const id = `e2e-reload-${i}`,
        token = `/ui/first-execution-${i}`
      await q.call('create_web_fuzzer_tabs', { tabs: [tab(id)], openFlag: true })
      await u.tabs([id])
      // 不等保存防抖；原缺陷在这一步返回 tab does not exist。
      await q.call('move_web_fuzzer_tabs', { tabIds: [id], targetGroupId: q.m.A })
      await q.waitUI((s) => s.tabs.some((t) => t.id === id && t.groupId === q.m.A), 'move after restore')
      await q.call('move_web_fuzzer_tabs', { tabIds: [id], targetGroupId: '0' })
      await q.waitUI((s) => s.tabs.some((t) => t.id === id && t.groupId === '0'), 'move to root')
      await q.call('update_web_fuzzer_tab', { tabId: 'e2e-exec', request: q.request(token) })
      const count = q.requests.length
      await q.call('execute_web_fuzzer_tab', { tabId: 'e2e-exec', timeoutSeconds: 15 })
      await u.response('e2e-exec', token)
      a.equal(q.requests.length, count + 1)
      for (let sample = 0; sample < 16; sample++) {
        a.equal(await u.active(), 'e2e-exec')
        await browser.pause(200)
      }
      await q.call('close_web_fuzzer_tabs', { tabIds: [id] })
      await u.absent([id])
    })
  return steps
}

export async function verifyManualPersistence(q, u) {
  const a = q.assert
  return q.check('手动编辑在MCP应用之后仍保存，重载保持请求与并发', async () => {
    const id = 'e2e-manual'
    const anchor = 'e2e-manual-anchor'
    const tab = (tabId) => ({ tabId, tabName: tabId, request: q.request('/ui/' + tabId), isHttps: false })
    await q.call('create_web_fuzzer_tabs', { tabs: [tab(id), tab(anchor)], openFlag: true })
    await u.tabs([id])
    await u.editRequestAndConcurrency(id, q.request('/ui/manual-edited'), 7)
    await u.request(id, '/ui/manual-edited')
    await browser.pause(1600) // 明确等待 UI 草稿保存防抖；不是与 MCP 同时编辑。
    const saved = await q.call('get_web_fuzzer_tab', { tabId: id, includeRequest: true })
    a.equal(saved.node.concurrent, 7)
    a.ok(saved.node.request.includes('/ui/manual-edited'))
    const before = await q.readUI()
    await u.reload(anchor)
    await u.select(id)
    await u.controls(id, { concurrent: 7 })
    await u.request(id, '/ui/manual-edited')
    a.deepEqual((await q.readUI()).tabs.map((t) => t.id).sort(), before.tabs.map((t) => t.id).sort())
  })
}
