export default function (q, u) {
  const a = q.assert,
    m = q.m,
    steps = []
  const add = (name, fn) => steps.push({ name, run: () => q.check(name, fn) })
  const read = async (tool, args) => (await u.unchangedCall(tool, args)).result
  add('只读 get_tab：完整/摘要与可见标签一致、界面不变', async () => {
    await u.select(m.anchor)
    const before = await q.readUI(),
      t = before.tabs.find((t) => t.id === m.anchor)
    for (const includeRequest of [false, true]) {
      const r = await read('get_web_fuzzer_tab', { tabId: t.id, includeRequest })
      a.equal(r.node.name, t.name)
      a.equal(r.node.groupId, t.groupId)
      a.equal(r.node.kind, 'tab')
      a.equal('request' in r.node, includeRequest)
      if (includeRequest) a.match(r.node.request, /e2e-anchor/)
    }
  })
  add('只读 get_group：名称颜色展开成员数与 DOM 一致、界面不变', async () => {
    const s = await q.readUI(),
      g = s.groups.find((g) => g.id === m.A),
      r = await read('get_web_fuzzer_group', { groupId: m.A })
    for (const [key, value] of Object.entries({
      name: g.name,
      color: g.color,
      expand: g.expanded,
      tabCount: s.tabs.filter((t) => t.groupId === g.id).length,
    }))
      a.equal(r.node[key], value)
  })
  add('只读 list_tabs：全部/根层/组内分页、筛选、展示顺序与 DOM 一致', async () => {
    const s = await q.readUI()
    for (const scope of ['all', 'ungrouped', 'group']) {
      let cursor,
        ids = []
      do {
        const r = await read('list_web_fuzzer_tabs', {
          scope,
          ...(scope === 'group' ? { groupId: m.A } : {}),
          limit: 7,
          ...(cursor ? { cursor } : {}),
        })
        ids.push(...r.items.map((t) => t.tabId))
        cursor = r.nextCursor
      } while (cursor)
      a.deepEqual(
        ids,
        s.tabs
          .filter((t) => scope === 'all' || (scope === 'ungrouped' ? t.groupId === '0' : t.groupId === m.A))
          .map((t) => t.id),
      )
    }
    const r = await read('list_web_fuzzer_tabs', {
      nameContains: 'E2E-ANCHOR',
      tabIds: [m.anchor, 'missing'],
      includeRequest: true,
    })
    a.equal(r.total, 1)
    a.equal(r.items[0].tabId, m.anchor)
    a.match(r.items[0].request, /e2e-anchor/)
    a.equal((await read('list_web_fuzzer_tabs', { nameContains: 'no-match-qa3' })).total, 0)
  })
  add('只读 list_groups：分页/筛选/颜色总览与 DOM 一致', async () => {
    const s = await q.readUI()
    let cursor,
      ids = []
    do {
      const r = await read('list_web_fuzzer_groups', { limit: 3, ...(cursor ? { cursor } : {}) })
      ids.push(...r.items.map((g) => g.groupId))
      cursor = r.nextCursor
    } while (cursor)
    a.deepEqual(
      ids,
      s.groups.map((g) => g.id),
    )
    const r = await read('list_web_fuzzer_groups', { groupIds: [m.B] })
    a.equal(r.total, 1)
    a.equal(r.items[0].groupId, m.B)
    a.ok(r.colorOverview)
    a.equal((await read('list_web_fuzzer_groups', { nameContains: 'no-match-qa3' })).total, 0)
  })
  add('只读 workspace depth=1/2：层级、成员与 DOM 一致', async () => {
    const s = await q.readUI()
    for (const depth of [1, 2]) {
      const r = await read('get_web_fuzzer_workspace', { depth })
      a.equal(r.nodes.length, s.groups.length + s.tabs.filter((t) => t.groupId === '0').length)
      for (const n of r.nodes) {
        if (n.kind === 'group') {
          const expected = s.tabs.filter((t) => t.groupId === n.groupId).map((t) => t.id)
          a.equal(n.tabCount, expected.length)
          if (depth === 2)
            a.deepEqual(
              n.tabs.map((t) => t.tabId),
              expected,
            )
          else a.ok(!n.tabs)
        } else a.ok(s.tabs.some((t) => t.id === n.tabId && t.groupId === '0'))
      }
    }
  })
  const bad = [
    ['create_web_fuzzer_tabs', { tabs: [] }, /at least|empty|minItems/],
    ['create_web_fuzzer_tabs', { tabs: [{ request: q.request('/invalid') }] }, /isHttps/],
    [
      'create_web_fuzzer_tabs',
      { tabs: [{ tabId: m.anchor, request: q.request('/invalid'), isHttps: false }] },
      /exists/,
    ],
    [
      'create_web_fuzzer_tabs',
      { targetGroupId: 'missing-group', tabs: [{ request: q.request('/invalid'), isHttps: false }] },
      /not found|does not exist/,
    ],
    ['create_web_fuzzer_group', { groupName: 'QA invalid', tabIds: [] }, /at least|empty|minItems/],
    [
      'create_web_fuzzer_group',
      {
        groupName: 'QA invalid',
        tabIds: [m.anchor],
        initialTabs: [{ request: q.request('/invalid'), isHttps: false }],
      },
      /exactly|oneOf/,
    ],
    ['create_web_fuzzer_group', { groupName: 'QA invalid', groupId: m.A, tabIds: [m.anchor] }, /exists/],
    ['update_web_fuzzer_tab', { tabId: m.anchor, concurrent: 0 }, /concurrent|minimum/],
    ['update_web_fuzzer_tab', { tabId: m.anchor, minDelaySeconds: 2, maxDelaySeconds: 1 }, /delay|Delay/],
    ['update_web_fuzzer_tab', { tabId: m.A, tabName: 'invalid' }, /tab|group/],
    ['update_web_fuzzer_group', { groupId: m.A, color: '#BAD' }, /color|pattern/],
    ['update_web_fuzzer_group', { groupId: m.A, groupName: '' }, /name|Name/],
    ['set_web_fuzzer_group_tabs', { groupId: m.A, tabIds: [] }, /at least|empty|minItems/],
    ['set_web_fuzzer_group_tabs', { groupId: m.A, tabIds: [m.anchor, m.anchor] }, /duplicate|unique/],
    ['move_web_fuzzer_tabs', { tabIds: [m.anchor], targetGroupId: 'missing-group' }, /not found|does not exist/],
    ['move_web_fuzzer_tabs', { tabIds: [m.A], targetGroupId: '0' }, /tab|group/],
    ['close_web_fuzzer_tabs', { tabIds: [m.anchor, 'missing-tab'] }, /not found|does not exist/],
    ['delete_web_fuzzer_group', { groupId: m.A }, /tabDisposition/],
    ['delete_web_fuzzer_group', { groupId: 'missing-group', tabDisposition: 'close' }, /not found|does not exist/],
    ['execute_web_fuzzer_tab', { tabId: m.anchor, minDelaySeconds: 0 }, /both|together/],
    ['execute_web_fuzzer_tab', { tabId: 'missing-tab' }, /not found|does not exist/],
    ['get_web_fuzzer_tab', { tabId: m.A }, /tab|group/],
    ['get_web_fuzzer_group', { groupId: m.anchor }, /tab|group/],
    ['list_web_fuzzer_tabs', { scope: 'group' }, /groupId/],
    ['list_web_fuzzer_groups', { cursor: 'invalid' }, /cursor/],
    ['get_web_fuzzer_workspace', { depth: 3 }, /depth|maximum/],
    ['query_web_fuzzer_execution_result', { taskId: 99999999 }, /not found|does not exist/],
    [
      'http_fuzzer',
      { request: q.request('/invalid'), isHttps: false, fuzzTagMode: 'close', repeatTimes: 2 },
      /requires/,
    ],
  ]
  for (const [tool, args, error] of bad)
    add('拒绝非法参数且 UI/请求流量不变：' + tool + ' ' + JSON.stringify(args).slice(0, 85), () =>
      u.unchangedCall(tool, args, error),
    )
  return steps
}
