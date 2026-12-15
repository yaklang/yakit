import { verifySequenceEditLock } from './sequence-ui.mjs'

export async function verifyEngineExecution(q, u, headless) {
  const a = q.assert
  await q.check('Headless 单标签和序列通过引擎执行，保持界面焦点并持久化独立任务', async () => {
    await q.call('get_web_fuzzer_workspace')
    const groupId = 'engine-ui-group'
    const tabId = 'engine-ui-tab'
    const other = 'engine-ui-other'
    await q.call('create_web_fuzzer_group', {
      groupId,
      groupName: 'Engine sequence',
      openFlag: false,
      initialTabs: [{ tabId, tabName: 'Engine tab', request: q.request('/engine/saved'), isHttps: false }],
    })
    await q.call('create_web_fuzzer_tabs', {
      tabs: [{ tabId: other, tabName: 'Keep selected', request: q.request('/engine/other'), isHttps: false }],
      openFlag: true,
    })
    await u.waitPane(other)
    const start = q.requests.length
    const runHeadless = async (tool, args) => {
      const interactive = q.client
      q.client = headless
      try {
        return await q.call(tool, { ...args, expectedRevision: q.revision })
      } finally {
        q.client = interactive
      }
    }
    await a.rejects(headless.callTool('execute_web_fuzzer_tab', { tabId }), /WORKSPACE_CHANGED/)
    a.equal(q.requests.length, start)
    const tab = await runHeadless('execute_web_fuzzer_tab', { tabId })
    a.equal(tab.ok, true)
    a.equal(tab.totalResponses, 1)
    a.equal(await u.active(), other)
    const history = await q.call('query_web_fuzzer_execution_result', { taskId: tab.taskId })
    a.equal(history.returnedResponses, 1)
    a.equal(history.responses[0].statusCode, 200)
    await q.call('set_web_fuzzer_sequence', {
      groupId,
      steps: [
        { tabId, name: 'First' },
        { tabId, name: 'Second' },
      ],
    })
    const saved = await q.call('get_web_fuzzer_sequence', { groupId })
    await q.call('focus_web_fuzzer_sequence', { groupId, stepId: saved.steps[1].stepId })
    let result
    await verifySequenceEditLock(q, u, other, async () => {
      result = await runHeadless('execute_web_fuzzer_sequence', { groupId })
      return result
    })
    a.equal(result.ok, true)
    a.equal(result.totalResponses, 2)
    a.deepEqual(
      result.steps.map((step) => step.stepId),
      saved.steps.map((step) => step.stepId),
    )
    const taskIds = result.steps.flatMap((step) => step.taskIds)
    a.equal(new Set(taskIds).size, 2)
    for (const taskId of taskIds) {
      const stored = await q.call('query_web_fuzzer_execution_result', { taskId })
      a.equal(stored.responses[0].statusCode, 200)
    }
    a.equal(await u.sequenceVisible(), true)
    const selected = await browser.execute(
      () =>
        [...document.querySelectorAll('[class*="fuzzer-sequence-list-item-isSelect"] [data-sequence-step-id]')].find(
          (el) => el.getClientRects().length,
        )?.dataset.sequenceStepId,
    )
    a.equal(selected, saved.steps[1].stepId)
    const interactive = await q.call('execute_web_fuzzer_sequence', { groupId })
    a.equal(interactive.ok, true)
    a.equal(interactive.totalResponses, 2)
    a.notEqual(interactive.executionId, result.executionId)
    a.equal(q.requests.length - start, 5)
    a.equal((await q.call('get_web_fuzzer_sequence', { groupId })).workspaceRevision, saved.workspaceRevision)
    await q.call('close_web_fuzzer_tabs', { tabIds: [tabId, other] })
    await u.absent([tabId, other, groupId])
    return { taskIds, tabTaskId: tab.taskId, requests: 5 }
  })
}
