export default function (q, u) {
  const a = q.assert,
    m = q.m,
    steps = []
  const add = (name, fn) => steps.push({ name, run: () => q.check(name, fn) })
  const mk = (id) => ({ tabId: id, tabName: id, request: q.request('/ui/' + id), isHttps: false })
  const focus = (id) => q.waitUI((s) => s.tabs.some((t) => t.id === id && t.active), 'focus ' + id)
  for (const inside of [false, true])
    for (const expanded of [false, true])
      for (const flag of [false, true])
        add(
          '修改分组属性：选中' + (inside ? '组内' : '组外') + ' / expand=' + expanded + ' / openFlag=' + flag,
          async () => {
            await q.call('update_web_fuzzer_group', { groupId: m.A, expand: true, openFlag: false })
            await u.group(m.A, { expanded: true })
            await u.select(inside ? 'e2e-a2' : m.anchor)
            const order = (await q.readUI()).tabs.filter((t) => t.groupId === m.A).map((t) => t.id)
            const name = 'E2E 属性 ' + inside + ' ' + expanded + ' ' + flag
            await q.call('update_web_fuzzer_group', {
              groupId: m.A,
              groupName: name,
              color: '#Aa1234',
              expand: expanded,
              openFlag: flag,
            })
            await u.group(m.A, { name, color: '#AA1234', expanded })
            await u.members(m.A, order)
            await focus(inside ? 'e2e-a2' : flag ? order[0] : m.anchor)
            await u.noDuplicates()
          },
        )
  for (const expanded of [false, true])
    for (const flag of [false, true])
      add('完整成员替换与重排：expand=' + expanded + ' / openFlag=' + flag, async () => {
        await u.select(m.anchor)
        await q.call('update_web_fuzzer_group', { groupId: m.A, expand: expanded, openFlag: false })
        await u.group(m.A, { expanded })
        const old = (await q.readUI()).tabs.filter((t) => t.groupId === m.A).map((t) => t.id),
          ids = ['e2e-a3', 'e2e-a2', 'e2e-batch-false-1']
        await q.call('set_web_fuzzer_group_tabs', { groupId: m.A, tabIds: ids, openFlag: flag })
        await u.members(m.A, ids)
        const s = await q.readUI()
        for (const id of old.filter((id) => !ids.includes(id))) a.equal(s.tabs.find((t) => t.id === id)?.groupId, '0')
        await focus(flag ? ids[0] : m.anchor)
        a.equal(s.groups.find((g) => g.id === m.A).expanded, expanded)
        await q.call('set_web_fuzzer_group_tabs', { groupId: m.A, tabIds: [...ids].reverse(), openFlag: flag })
        await u.members(m.A, [...ids].reverse())
        await focus(flag ? ids.at(-1) : m.anchor)
        return { domOrderVerifiedTwice: true, removedMembersAtRoot: true }
      })
  for (const expanded of [false, true])
    for (const flag of [false, true])
      add('批量移动到分组及根层：expand=' + expanded + ' / openFlag=' + flag, async () => {
        const ids = ['e2e-batch-true-2', 'e2e-batch-true-1']
        await u.select(m.anchor)
        await q.call('update_web_fuzzer_group', { groupId: m.A, expand: expanded, openFlag: false })
        await u.group(m.A, { expanded })
        const old = (await q.readUI()).tabs.filter((t) => t.groupId === m.A).map((t) => t.id)
        await q.call('move_web_fuzzer_tabs', { tabIds: ids, targetGroupId: m.A, openFlag: flag })
        await u.members(m.A, [...old, ...ids])
        await focus(flag ? ids[0] : m.anchor)
        a.equal((await q.readUI()).groups.find((g) => g.id === m.A).expanded, expanded)
        await q.call('move_web_fuzzer_tabs', { tabIds: ids, targetGroupId: '0', openFlag: flag })
        await u.members(m.A, old)
        await q.waitUI((s) => ids.every((id) => s.tabs.find((t) => t.id === id)?.groupId === '0'), 'moved to root')
        await focus(flag ? ids[0] : m.anchor)
        a.equal(
          (await q.readUI()).tabs
            .filter((t) => ids.includes(t.id))
            .map((t) => t.id)
            .join(','),
          ids.join(','),
        )
        await u.noDuplicates()
      })
  add('移动到当前位置：成员顺序/焦点/请求保持不变', async () => {
    await u.select(m.anchor)
    return u.unchangedCall('move_web_fuzzer_tabs', { tabIds: ['e2e-a2'], targetGroupId: m.A, openFlag: false })
  })
  add('sort 修改：根层和组内 DOM 立即按排序值排列', async () => {
    await u.select(m.anchor)
    await q.call('update_web_fuzzer_tab', { tabId: 'e2e-batch-true-1', sort: 999, openFlag: false })
    await q.waitUI((s) => s.tabs.filter((t) => t.groupId === '0').at(-1)?.id === 'e2e-batch-true-1', 'root sort')
    await q.call('update_web_fuzzer_tab', { tabId: 'e2e-a3', sort: 999, openFlag: false })
    await q.waitUI((s) => s.tabs.filter((t) => t.groupId === m.A).at(-1)?.id === 'e2e-a3', 'member sort')
    a.equal(await u.active(), m.anchor)
  })
  for (const active of [false, true])
    add('关闭' + (active ? '当前' : '后台') + '根层 tab：节点移除且选中页有效', async () => {
      const id = 'e2e-close-root-' + active
      await q.call('create_web_fuzzer_tabs', { tabs: [mk(id)], openFlag: false })
      await u.tabs([id])
      await u.select(active ? id : m.anchor)
      await q.call('close_web_fuzzer_tabs', { tabIds: [id] })
      await u.absent([id])
      await q.waitUI((s) => s.tabs.some((t) => t.active), 'active fallback settled')
      const selected = await u.active()
      if (!active) a.equal(selected, m.anchor)
      else {
        a.ok(selected && selected !== id)
        await u.waitPane(selected)
      }
      await u.noDuplicates()
    })
  for (const active of [false, true])
    add('关闭组内' + (active ? '当前' : '后台') + '成员及最后成员', async () => {
      const g = 'e2e-close-' + active + '-group',
        ids = ['e2e-close-' + active + '-1', 'e2e-close-' + active + '-2']
      await q.call('create_web_fuzzer_group', {
        groupId: g,
        groupName: 'E2E 关闭',
        initialTabs: ids.map(mk),
        openFlag: false,
      })
      await u.members(g, ids)
      await u.select(active ? ids[0] : m.anchor)
      await q.call('close_web_fuzzer_tabs', { tabIds: [ids[0]] })
      await u.absent([ids[0]])
      await u.members(g, [ids[1]])
      if (!active) a.equal(await u.active(), m.anchor)
      await u.select(active ? ids[1] : m.anchor)
      await q.call('close_web_fuzzer_tabs', { tabIds: [ids[1]] })
      await u.absent([g, ids[1]])
      await q.waitUI((s) => s.tabs.some((t) => t.active), 'active fallback settled')
      if (!active) a.equal(await u.active(), m.anchor)
      else {
        const selected = await u.active()
        a.ok(selected && !ids.includes(selected))
        await u.waitPane(selected)
      }
      await u.noDuplicates()
    })
  for (const disposition of ['ungroup', 'close'])
    for (const inside of [false, true])
      for (const flag of [false, true])
        add('删除分组 ' + disposition + '：选中' + (inside ? '组内' : '组外') + ' / openFlag=' + flag, async () => {
          const suffix = disposition + '-' + inside + '-' + flag,
            g = 'e2e-delete-' + suffix + '-group',
            ids = ['e2e-delete-' + suffix + '-1', 'e2e-delete-' + suffix + '-2']
          await q.call('create_web_fuzzer_group', {
            groupId: g,
            groupName: 'E2E 删除',
            initialTabs: ids.map(mk),
            openFlag: false,
          })
          await u.members(g, ids)
          await u.select(inside ? ids[1] : m.anchor)
          await q.call('delete_web_fuzzer_group', { groupId: g, tabDisposition: disposition, openFlag: flag })
          await u.absent([g])
          if (disposition === 'ungroup') {
            await q.waitUI((s) => ids.every((id) => s.tabs.find((t) => t.id === id)?.groupId === '0'), 'ungrouped')
            await focus(flag ? ids[0] : inside ? ids[1] : m.anchor)
            for (const id of ids) {
              await u.select(id)
              await u.request(id, '/ui/' + id)
            }
          } else {
            await u.absent(ids)
            await q.waitUI((s) => s.tabs.some((t) => t.active), 'active fallback settled')
            if (!inside) a.equal(await u.active(), m.anchor)
            else {
              const current = await u.active()
              a.ok(current && !ids.includes(current))
              await u.waitPane(current)
            }
          }
          await u.noDuplicates()
        })
  return steps
}
