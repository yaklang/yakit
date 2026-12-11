export default function (q, u) {
  const a = q.assert,
    steps = []
  const add = (name, fn) => steps.push({ name, run: () => q.check(name, fn) })
  for (const inside of [true, false])
    for (const expanded of [true, false]) {
      add(`执行：当前=${inside} / 展开=${expanded}`, async () => {
        await q.call('update_web_fuzzer_group', { groupId: 'e2e-exec-group', expand: true })
        await u.group('e2e-exec-group', { expanded: true })
        await u.select(inside ? 'e2e-exec' : q.m.anchor)
        await q.call('update_web_fuzzer_group', { groupId: 'e2e-exec-group', expand: expanded })
        const token = `/ui/execute-${inside}-${expanded}`
        await q.call('update_web_fuzzer_tab', {
          tabId: 'e2e-exec',
          request: q.request(token),
          proxy: '',
          actualAddr: '',
          hotPatchCode: '',
          isHttps: false,
        })
        const count = q.requests.length
        const result = await q.call('execute_web_fuzzer_tab', { tabId: 'e2e-exec', timeoutSeconds: 15 })
        a.equal(result.totalResponses, 1)
        a.equal(q.requests.length, count + 1)
        a.equal(q.requests.at(-1).url, token)
        await q.waitUI((s) => s.tabs.some((t) => t.id === 'e2e-exec' && t.active), 'execute focus')
        await u.response('e2e-exec', token)
      })
    }
  add('临时延迟覆盖不修改配置，历史查询不重发', async () => {
    await q.call('update_web_fuzzer_tab', { tabId: 'e2e-exec', request: q.request('/ui/temporary-delay') })
    const count = q.requests.length
    const result = await q.call('execute_web_fuzzer_tab', {
      tabId: 'e2e-exec',
      minDelaySeconds: 0,
      maxDelaySeconds: 0,
      timeoutSeconds: 15,
    })
    await u.response('e2e-exec', '/ui/temporary-delay')
    await u.controls('e2e-exec', { minDelaySeconds: 0.15, maxDelaySeconds: 0.15 })
    a.equal(q.requests.length, count + 1)
    const history = (await u.unchangedCall('query_web_fuzzer_execution_result', { taskId: result.taskId, limit: 1 }))
      .result
    a.equal(history.totalResponses, 1)
    a.equal(history.responses[0].statusCode, 200)
  })
  add('多响应：3个Fuzztag请求与实际表格、历史分页一致', async () => {
    await q.call('update_web_fuzzer_tab', { tabId: 'e2e-exec', request: q.request('/ui/multi/{{int(1-3)}}') })
    const count = q.requests.length
    const result = await q.call('execute_web_fuzzer_tab', {
      tabId: 'e2e-exec',
      minDelaySeconds: 0,
      maxDelaySeconds: 0,
      timeoutSeconds: 15,
    })
    a.equal(result.totalResponses, 3)
    a.equal(q.requests.length, count + 3)
    const rows = await u.multiResponseRows('e2e-exec')
    a.deepEqual(rows[0], ['1', '2', '3'])
    a.deepEqual(rows[2], ['200', '200', '200'])
    const history = (await u.unchangedCall('query_web_fuzzer_execution_result', { taskId: result.taskId, limit: 2 }))
      .result
    a.equal(history.returnedResponses, 2)
    a.equal(history.totalResponses, 3)
  })
  add('503响应可见', async () => {
    await q.call('update_web_fuzzer_tab', { tabId: 'e2e-exec', request: q.request('/failure/503') })
    await q.call('execute_web_fuzzer_tab', { tabId: 'e2e-exec', timeoutSeconds: 15 })
    await u.response('e2e-exec', '/failure/503', 503)
  })
  add('等待超时后UI继续完成一次请求，没有隐式重发', async () => {
    await q.call('update_web_fuzzer_tab', { tabId: 'e2e-exec', request: q.request('/slow/timeout') })
    const count = q.requests.length
    await q.expectError(
      'execute_web_fuzzer_tab',
      { tabId: 'e2e-exec', timeoutSeconds: 1 },
      /timeout|timed out|did not finish/,
    )
    await u.response('e2e-exec', '/slow/timeout')
    a.equal(q.requests.length, count + 1)
  })
  for (const mode of ['close', 'standard'])
    add(`http_fuzzer ${mode}：真实发包、不改变UI`, async () => {
      const before = await u.state(),
        count = q.requests.length
      const result = await q.call('http_fuzzer', {
        request: q.request(`/ui/direct-${mode}/{{int(1-2)}}`),
        isHttps: false,
        fuzzTagMode: mode,
        repeatTimes: 1,
        concurrent: 1,
        noSystemProxy: true,
      })
      a.equal(q.requests.length, count + (mode === 'close' ? 1 : 2))
      await u.same(before)
      for (const response of Array.isArray(result) ? result : [result]) a.ok(response.response.includes('200 OK'))
    })
  add('8种预设颜色与自定义颜色的实际背景同步', async () => {
    const rendered = new Set()
    for (const color of ['purple', 'blue', 'lakeBlue', 'green', 'red', 'orange', 'bluePurple', 'grey', '#Ab1234']) {
      await q.call('update_web_fuzzer_group', { groupId: q.m.B, color })
      const s = await u.group(q.m.B, { color: color[0] === '#' ? color.toUpperCase() : color })
      const actual = s.groups.find((g) => g.id === q.m.B).renderedColor
      // 命名色随主题变化，至少必须有实际非透明颜色；自定义色在默认浅色主题下校验变换结果。
      a.ok(actual && actual !== 'rgba(0, 0, 0, 0)')
      a.ok(!rendered.has(actual), `Color ${color} did not produce a distinct visible background`)
      rendered.add(actual)
      if (color[0] === '#') a.equal(actual, 'rgb(179, 42, 72)')
    }
  })
  return steps
}
