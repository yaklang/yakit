export default function (q, u) {
  const a = q.assert,
    steps = []
  q.m = { anchor: 'e2e-anchor', config: 'e2e-config', A: 'e2e-A-group', B: 'e2e-B-group' }
  const m = q.m
  const add = (name, fn) => steps.push({ name, run: () => q.check(name, fn) })
  const mk = (id, fields = {}) => ({
    tabId: id,
    tabName: id,
    request: q.request('/ui/' + id),
    isHttps: false,
    ...fields,
  })
  const focus = async (id) => {
    await q.waitUI((s) => s.tabs.some((t) => t.id === id && t.active), 'focus ' + id)
    await u.waitPane(id)
  }
  add('更新当前 tab：所有高级控件、请求和热加载实时改变', async () => {
    await q.call('update_web_fuzzer_tab', {
      tabId: m.config,
      tabName: 'E2E 修改当前页',
      request: q.request('/ui/active-update'),
      isHttps: false,
      concurrent: 4,
      minDelaySeconds: 0.5,
      maxDelaySeconds: 1.5,
      proxy: 'http://127.0.0.1:18889',
      actualAddr: '127.0.0.1:18890',
      hotPatchCode: '// E2E-HOT-PATCH-B',
      openFlag: false,
    })
    await focus(m.config)
    const fields = await u.controls(m.config, {
      actualHost: '127.0.0.1:18890',
      proxy: 'http://127.0.0.1:18889',
      concurrent: 4,
      minDelaySeconds: 0.5,
      maxDelaySeconds: 1.5,
      isHttps: false,
    })
    await u.hotPatch(m.config, '// E2E-HOT-PATCH-B')
    await u.request(m.config, '/ui/active-update')
    return { fields }
  })
  add('只改名称：真实控件、请求和热加载保留省略值', async () => {
    await q.call('update_web_fuzzer_tab', { tabId: m.config, tabName: 'E2E 仅改名' })
    await q.waitUI((s) => s.tabs.some((t) => t.id === m.config && t.name === 'E2E 仅改名'), 'rename')
    await u.controls(m.config, {
      actualHost: '127.0.0.1:18890',
      proxy: 'http://127.0.0.1:18889',
      concurrent: 4,
      minDelaySeconds: 0.5,
      maxDelaySeconds: 1.5,
      isHttps: false,
    })
    await u.hotPatch(m.config, '// E2E-HOT-PATCH-B')
    await u.request(m.config, '/ui/active-update')
  })
  add('清空参数：代理/真实Host标签消失、延迟归零、热加载编辑器清空', async () => {
    await q.call('update_web_fuzzer_tab', {
      tabId: m.config,
      proxy: '',
      actualAddr: '',
      hotPatchCode: '',
      minDelaySeconds: 0,
      maxDelaySeconds: 0,
    })
    await u.controls(m.config, {
      actualHost: '',
      proxy: '',
      concurrent: 4,
      minDelaySeconds: 0,
      maxDelaySeconds: 0,
      isHttps: false,
    })
    await u.hotPatch(m.config, '')
    a.ok(!(await u.paneText(m.config)).includes('代理：http://'))
    a.ok(!(await u.paneText(m.config)).includes('真实Host：'))
    await q.shot('05-cleared-controls')
  })
  add('创建后台单 tab：节点出现且当前页和编辑器不切换', async () => {
    const active = await u.active()
    await q.call('create_web_fuzzer_tabs', { tabs: [mk(m.anchor)], openFlag: false })
    await u.tabs([m.anchor])
    a.equal(await u.active(), active)
    await u.waitPane(active)
  })
  for (const flag of [false, true])
    add('修改后台 tab，openFlag=' + flag + '：焦点和全部控件', async () => {
      await u.select(m.anchor)
      await q.call('update_web_fuzzer_tab', {
        tabId: m.config,
        request: q.request('/ui/background-' + flag),
        isHttps: flag,
        concurrent: flag ? 9 : 8,
        minDelaySeconds: 0.25,
        maxDelaySeconds: 0.5,
        proxy: 'http://127.0.0.1:18891',
        actualAddr: '127.0.0.1:18892',
        hotPatchCode: '// BACKGROUND-' + flag,
        openFlag: flag,
      })
      await focus(flag ? m.config : m.anchor)
      if (!flag) await u.select(m.config)
      await u.controls(m.config, {
        actualHost: '127.0.0.1:18892',
        proxy: 'http://127.0.0.1:18891',
        concurrent: flag ? 9 : 8,
        minDelaySeconds: 0.25,
        maxDelaySeconds: 0.5,
        isHttps: flag,
      })
      await u.hotPatch(m.config, '// BACKGROUND-' + flag)
      await u.request(m.config, '/ui/background-' + flag)
    })
  for (const flag of [false, true])
    add('批量创建根层 tab，openFlag=' + flag + '：节点/顺序/焦点', async () => {
      await u.select(m.anchor)
      const ids = ['e2e-batch-' + flag + '-1', 'e2e-batch-' + flag + '-2']
      await q.call('create_web_fuzzer_tabs', { tabs: ids.map((id) => mk(id)), openFlag: flag })
      const s = await u.tabs(ids)
      a.equal(
        s.tabs
          .filter((t) => ids.includes(t.id))
          .map((t) => t.id)
          .join(','),
        ids.join(','),
      )
      if (flag) a.ok(ids.includes(await u.active()))
      else a.equal(await u.active(), m.anchor)
      await u.noDuplicates()
    })
  add('initialTabs 建组：成员精确顺序与初始完整控件', async () => {
    await u.select(m.anchor)
    await q.call('create_web_fuzzer_group', {
      groupId: m.A,
      groupName: 'E2E A',
      color: '#654321',
      expand: true,
      openFlag: false,
      initialTabs: [
        mk('e2e-a1', {
          isHttps: true,
          concurrent: 6,
          minDelaySeconds: 0.2,
          maxDelaySeconds: 0.6,
          proxy: 'http://127.0.0.1:18893',
          actualAddr: '127.0.0.1:18894',
          hotPatchCode: '// INITIAL-GROUP-CODE',
        }),
        mk('e2e-a2'),
        mk('e2e-a3'),
      ],
    })
    await u.group(m.A, { expanded: true, color: '#654321', name: 'E2E A' })
    await u.members(m.A, ['e2e-a1', 'e2e-a2', 'e2e-a3'])
    a.equal(await u.active(), m.anchor)
    await u.select('e2e-a1')
    await u.controls('e2e-a1', {
      actualHost: '127.0.0.1:18894',
      proxy: 'http://127.0.0.1:18893',
      concurrent: 6,
      minDelaySeconds: 0.2,
      maxDelaySeconds: 0.6,
      isHttps: true,
    })
    await u.hotPatch('e2e-a1', '// INITIAL-GROUP-CODE')
  })
  add('现有 tab 建组：成员 ID/顺序保持，后台不抢焦点', async () => {
    await u.select(m.anchor)
    const ids = ['e2e-batch-false-1', 'e2e-batch-false-2']
    await q.call('create_web_fuzzer_group', {
      groupId: m.B,
      groupName: 'E2E B',
      color: 'green',
      expand: true,
      openFlag: false,
      tabIds: ids,
    })
    await u.group(m.B, { expanded: true })
    await u.members(m.B, ids)
    a.equal(await u.active(), m.anchor)
  })
  for (const expand of [false, true])
    for (const flag of [false, true])
      add('追加到' + (expand ? '展开' : '折叠') + '分组，openFlag=' + flag, async () => {
        await q.call('update_web_fuzzer_group', { groupId: m.A, expand, openFlag: false })
        await u.group(m.A, { expanded: expand })
        await u.select(m.anchor)
        const before = await q.readUI(),
          ids = before.tabs.filter((t) => t.groupId === m.A).map((t) => t.id),
          id = 'e2e-append-' + expand + '-' + flag
        await q.call('create_web_fuzzer_tabs', { targetGroupId: m.A, tabs: [mk(id)], openFlag: flag })
        await u.members(m.A, [...ids, id])
        const s = await q.readUI()
        a.equal(s.groups.find((g) => g.id === m.A).expanded, expand)
        if (flag) await focus(id)
        else a.equal(await u.active(), m.anchor)
        await u.noDuplicates()
        return { expanded: expand, focused: await u.active(), expectedFocus: flag ? id : m.anchor }
      })
  for (const expand of [false, true])
    for (const flag of [false, true])
      add('新分组 initialTabs：expand=' + expand + ' / openFlag=' + flag, async () => {
        await u.select(m.anchor)
        const g = 'e2e-new-' + expand + '-' + flag + '-group',
          id = 'e2e-new-' + expand + '-' + flag
        await q.call('create_web_fuzzer_group', {
          groupId: g,
          groupName: 'E2E 新组',
          color: 'bluePurple',
          expand,
          openFlag: flag,
          initialTabs: [mk(id)],
        })
        await u.group(g, { expanded: expand })
        await u.members(g, [id])
        if (flag) {
          const current = await u.active()
          a.ok(current === id, 'openFlag=true must focus the created group member')
          await u.waitPane(id)
        } else a.equal(await u.active(), m.anchor)
      })
  for (const expand of [false, true])
    for (const flag of [false, true])
      add('新分组 tabIds：expand=' + expand + ' / openFlag=' + flag, async () => {
        await u.select(m.anchor)
        const suffix = String(expand) + '-' + flag,
          id = 'e2e-existing-' + suffix,
          g = 'e2e-existing-' + suffix + '-group'
        await q.call('create_web_fuzzer_tabs', { tabs: [mk(id)], openFlag: false })
        await u.tabs([id])
        a.equal(await u.active(), m.anchor)
        await q.call('create_web_fuzzer_group', {
          groupId: g,
          groupName: 'E2E 已有成员',
          expand,
          openFlag: flag,
          tabIds: [id],
        })
        await u.group(g, { expanded: expand })
        await u.members(g, [id])
        if (flag) await focus(id)
        else a.equal(await u.active(), m.anchor)
      })
  return steps
}
