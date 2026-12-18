export async function verifyExtractors(q, u) {
  await q.check('MCP 配置提取器并经交互执行和序列继承验证实际变量值', async () => {
    const a = q.assert
    const groupId = 'extractor-e2e-group'
    const source = 'extractor-e2e-source'
    const next = 'extractor-e2e-next'
    await q.call('get_web_fuzzer_workspace')
    const rules = [{ Name: 'token', Type: 'json', Scope: 'body', Groups: ['.qa'] }]
    await q.call('create_web_fuzzer_group', {
      groupId,
      groupName: 'Extractor checks',
      openFlag: true,
      initialTabs: [
        {
          tabId: source,
          tabName: 'Extract JSON',
          request: q.request('/extract-source'),
          isHttps: false,
          extractors: rules,
        },
        {
          tabId: next,
          tabName: 'Use token',
          request: q.request('/extract-next?token={{params(token)}}'),
          isHttps: false,
        },
      ],
    })
    await u.waitPane(source)
    const get = async () =>
      (await q.call('get_web_fuzzer_tab', { tabId: source, includeRequest: false, includeExtractors: true })).node
    let node = await get()
    a.equal(node.extractors[0].Name, 'token')
    a.deepEqual(node.extractors[0].Groups, ['.qa'])
    a.equal(node.ruleCounts.extractors, 1)
    const canonical = node.extractors
    await q.call('update_web_fuzzer_tab', { tabId: source, tabName: 'Extractor preserved' })
    a.deepEqual((await get()).extractors, canonical)
    await q.expectError(
      'update_web_fuzzer_tab',
      {
        tabId: source,
        extractors: [{ Name: 'token', Type: 'json', Groups: ['['] }],
      },
      /extractors/,
    )
    a.deepEqual((await get()).extractors, canonical)
    // The interactive executor uses the live editor, which must have reloaded the rules.
    const single = await q.call('execute_web_fuzzer_tab', { tabId: source })
    a.ok(single.taskId)
    await q.call('get_web_fuzzer_workspace')
    await q.call('set_web_fuzzer_sequence', {
      groupId,
      steps: [{ tabId: source }, { tabId: next, inheritVariables: true }],
    })
    const start = q.requests.length
    const result = await q.call('execute_web_fuzzer_sequence', { groupId })
    a.equal(result.ok, true)
    a.equal(result.totalResponses, 2)
    a.deepEqual(
      q.requests.slice(start).map((r) => r.url),
      ['/extract-source', '/extract-next?token=webfuzzer-local'],
    )
    // Replacement is visible in Yakit and persists through another complete UI flush.
    await q.call('get_web_fuzzer_workspace')
    await q.call('update_web_fuzzer_tab', { tabId: source, extractors: [] })
    a.deepEqual((await get()).extractors, [])
    await q.call('update_web_fuzzer_tab', { tabId: source, tabName: 'Cleared' })
    a.equal((await get()).ruleCounts.extractors, 0)
    await q.call('close_web_fuzzer_tabs', { tabIds: [source, next] })
    await u.absent([source, next, groupId])
    return { taskIds: result.steps.flatMap((s) => s.taskIds), inheritedValue: 'webfuzzer-local' }
  })
}
