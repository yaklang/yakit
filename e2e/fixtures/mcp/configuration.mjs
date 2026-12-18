export async function verifyConfiguration(q, u) {
  await q.check('变量、匹配器、热加载和高级配置在前端与序列执行中一致，详情查询不重发', async () => {
    const a = q.assert
    const groupId = 'configuration-e2e-group'
    const tabId = 'configuration-e2e-tab'
    const pair = (Key, Value) => [{ Key, Value }]
    await q.call('get_web_fuzzer_workspace')
    const request =
      q
        .request('/{{params(route)}}')
        .replace('GET ', 'POST ')
        .replace(
          'Connection: close',
          'Content-Type: application/x-www-form-urlencoded\r\nContent-Length: 3\r\nConnection: close',
        ) + 'x=1'
    await q.call('create_web_fuzzer_group', {
      groupId,
      groupName: 'Configuration checks',
      openFlag: true,
      initialTabs: [
        {
          tabId,
          tabName: 'Configured request',
          request,
          isHttps: false,
          params: [{ Key: 'route', Value: 'configured', Type: 'raw' }],
          extractors: [{ Name: 'token', Type: 'json', Groups: ['.qa'] }],
          matchers: [
            {
              filterMode: 'onlyMatch',
              HitColor: 'red',
              SubMatchers: [{ MatcherType: 'word', Scope: 'body', Group: ['webfuzzer-local'] }],
            },
          ],
          hotPatchCode:
            'beforeRequest = func(isHttps, originReq, req) { return poc.ReplaceHTTPPacketHeader(req, "X-Hot-Patch", "enabled") }',
          settings: {
            disableHotPatch: false,
            noSystemProxy: true,
            timeout: 5,
            dialTimeoutSeconds: 3,
            noFollowRedirect: true,
            methodGet: pair('query', 'get'),
            methodPost: pair('form', 'post'),
            headers: pair('X-Config', 'header'),
            cookie: pair('session', 'cookie'),
          },
        },
      ],
    })
    await u.waitPane(tabId)
    const read = async () =>
      (
        await q.call('get_web_fuzzer_tab', {
          tabId,
          includeRequest: false,
          includeParams: true,
          includeMatchers: true,
          includeExtractors: true,
          includeSettings: true,
        })
      ).node
    const original = await read()
    a.equal(original.params[0].Value, 'configured')
    a.equal(original.matchers[0].SubMatchers[0].Group[0], 'webfuzzer-local')
    a.equal(original.settings.disableHotPatch, false)
    await q.call('update_web_fuzzer_tab', { tabId, settings: { maxRetryTimes: 1 } })
    const updated = await read()
    a.deepEqual(updated.params, original.params)
    a.deepEqual(updated.matchers, original.matchers)
    a.equal(updated.settings.timeout, 5)
    await q.expectError('update_web_fuzzer_tab', { tabId, settings: { timeout: -1 } }, /timeout/)
    a.equal((await read()).settings.timeout, 5)
    await u.reload(tabId)
    const restored = await read()
    a.deepEqual(restored.params, original.params)
    a.deepEqual(restored.matchers, original.matchers)
    for (const key of Object.keys(original.settings)) a.deepEqual(restored.settings[key], original.settings[key], key)

    const checkDetail = async (taskId) => {
      const count = q.requests.length
      const list = await q.call('query_web_fuzzer_execution_result', { taskId })
      a.equal(list.returnedResponses, 5)
      const responseId = list.responses[0].responseId
      const result = await q.call('get_web_fuzzer_response', { taskId, responseId })
      a.equal(result.matchedByMatcher, true)
      a.equal(result.matcherMarkFail, false)
      a.equal(result.hitColor, 'red')
      a.ok(result.extractedResults.some((item) => item.Key === 'token' && item.Value === 'webfuzzer-local'))
      a.ok(result.data.includes('webfuzzer-local'))
      const packet = await q.call('get_web_fuzzer_response', { taskId, responseId, packet: 'request' })
      a.ok(packet.data.includes('POST /configured'))
      a.ok(packet.data.includes('X-Hot-Patch: enabled'))
      a.equal(q.requests.length, count)
    }
    const start = q.requests.length
    const single = await q.call('execute_web_fuzzer_tab', { tabId })
    await checkDetail(single.taskId)
    await q.call('get_web_fuzzer_workspace')
    await q.call('set_web_fuzzer_sequence', { groupId, steps: [{ tabId }] })
    const sequence = await q.call('execute_web_fuzzer_sequence', { groupId })
    a.equal(sequence.ok, true)
    await checkDetail(sequence.steps[0].taskIds[0])
    const actual = q.requests.slice(start)
    a.equal(actual.length, 10)
    const summarize = (req) =>
      [
        req.url,
        new URLSearchParams(req.body).get('form') || '',
        req.headers['x-config'] || '',
        req.headers.cookie || '',
        req.headers['x-hot-patch'] || '',
      ].join('|')
    const expected = [
      '/configured||||enabled',
      '/configured?query=get||||enabled',
      '/configured|post|||enabled',
      '/configured||header||enabled',
      '/configured|||session=cookie|enabled',
    ].sort()
    a.deepEqual(actual.slice(0, 5).map(summarize).sort(), expected)
    a.deepEqual(actual.slice(5).map(summarize).sort(), expected)
    await q.call('get_web_fuzzer_workspace')
    await q.call('update_web_fuzzer_tab', { tabId, params: [], matchers: [], settings: { disableHotPatch: true } })
    const cleared = await read()
    a.deepEqual(cleared.params, [])
    a.deepEqual(cleared.matchers, [])
    a.equal(cleared.settings.disableHotPatch, true)
    await q.call('update_web_fuzzer_tab', { tabId, tabName: 'Rules cleared' })
    a.deepEqual((await read()).matchers, [])
    await q.call('close_web_fuzzer_tabs', { tabIds: [tabId] })
    await u.absent([tabId, groupId])
    return { taskIds: [single.taskId, ...sequence.steps[0].taskIds], requests: 10 }
  })
}
