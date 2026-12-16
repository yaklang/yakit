import { verifySequenceEditLock } from './sequence-ui.mjs'

// Read the actual visible selection, ignoring hidden keep-alive instances.
const visibleRows = () =>
  browser.execute(() =>
    [...document.querySelectorAll('[data-sequence-step-id]')]
      .filter((row) => row.getClientRects().length)
      .map((row) => ({
        id: row.dataset.sequenceStepId,
        name: row.textContent.trim(),
        selected: !!row.closest('[class*="fuzzer-sequence-list-item-isSelect"]'),
      })),
  )

export async function verifySequenceDrafts(q, u) {
  const a = q.assert
  const groupId = 'qa-draft-group'
  const tabId = 'qa-draft-view'
  const other = 'qa-draft-other'
  const read = () => q.call('get_web_fuzzer_sequence', { groupId })
  const focus = async (stepId, expected = stepId) => {
    const result = await q.call('focus_web_fuzzer_sequence', { groupId, stepId })
    a.equal(result.stepId, expected)
    a.equal(result.groupId, groupId)
    a.equal((await visibleRows()).find((row) => row.selected)?.id, expected)
  }
  await q.check('保存空白草稿，从独立标签定位指定步骤，重排和改名时保留选择', async () => {
    const requests = q.requests.length
    await q.call('get_web_fuzzer_workspace')
    await q.call('create_web_fuzzer_group', {
      groupId,
      groupName: 'Draft review',
      expand: true,
      openFlag: true,
      initialTabs: [{ tabId, tabName: 'Draft editor', request: q.request('/ui/unsubmitted'), isHttps: false }],
    })
    await u.members(groupId, [tabId])
    await q.call('create_web_fuzzer_tabs', {
      tabs: [{ tabId: other, tabName: 'Other editor', request: q.request('/ui/other'), isHttps: false }],
      openFlag: true,
    })
    await u.waitPane(other)
    const { stepId: first } = await q.call('edit_web_fuzzer_sequence_draft', { groupId, action: 'add', name: 'First' })
    const oldRevision = q.revision
    const { stepId: second } = await q.call('edit_web_fuzzer_sequence_draft', {
      groupId,
      action: 'add',
      name: 'Second',
    })
    a.notEqual(first, second)
    const { steps, structureStatus, draftCount, tabsById } = await read()
    a.equal(structureStatus, 'draft')
    a.equal(draftCount, 2)
    a.deepEqual(tabsById, {})
    a.deepEqual(
      steps.map((s) => s.stepId),
      [first, second],
    )
    a.ok(steps.every((s) => s.draft === true && s.tabId === ''))
    const { stepId: middle } = await q.call('edit_web_fuzzer_sequence_draft', {
      groupId,
      action: 'add',
      name: 'Middle',
      beforeStepId: second,
    })
    a.deepEqual(
      (await read()).steps.map((s) => s.stepId),
      [first, middle, second],
    )
    await q.call('remove_web_fuzzer_sequence_step', { groupId, stepId: middle, confirm: true })
    a.equal(await u.active(), other)
    a.equal(await u.sequenceVisible(), false)
    await q.expectError(
      'focus_web_fuzzer_sequence',
      { groupId, stepId: first, expectedRevision: oldRevision },
      /WORKSPACE_CHANGED/,
    )
    a.equal(await u.active(), other)
    a.equal(await u.sequenceVisible(), false)
    await focus(second)
    await q.call('edit_web_fuzzer_sequence_draft', { groupId, action: 'move', stepId: second, beforeStepId: first })
    await verifySequenceEditLock(q, u, other, () =>
      q.call('rename_web_fuzzer_sequence_step', { groupId, stepId: second, name: 'Revised' }),
    )
    await u.wait(async () => (await visibleRows())[0]?.name === 'Revised', 'visible renamed draft')
    a.deepEqual(await visibleRows(), [
      { id: second, name: 'Revised', selected: true },
      { id: first, name: 'First', selected: false },
    ])
    a.deepEqual(
      (await read()).steps.map((s) => s.stepId),
      [second, first],
    )
    await u.reload(other)
    a.deepEqual(
      (await read()).steps.map((s) => [s.stepId, s.name, s.draft]),
      [
        [second, 'Revised', true],
        [first, 'First', true],
      ],
    )
    await focus(first)
    await focus(undefined, second)
    await q.shot('saved-draft-focus')
    await q.expectError('remove_web_fuzzer_sequence_step', { groupId, stepId: second }, /confirm/)
    a.equal((await read()).stepCount, 2)
    await q.call('close_web_fuzzer_tabs', { tabIds: [other] })
    await u.absent([other])
    await verifySequenceEditLock(q, u, tabId, () =>
      q.call('rename_web_fuzzer_sequence_step', { groupId, stepId: first, name: 'Survivor' }),
    )
    for (const stepId of [second, first]) {
      await q.call('remove_web_fuzzer_sequence_step', { groupId, stepId, confirm: true })
      if (stepId === second) {
        await u.wait(async () => (await visibleRows()).find((row) => row.selected)?.id === first, 'surviving draft')
      }
    }
    const cleared = await read()
    a.equal(cleared.stepCount, 0)
    a.equal(cleared.structureStatus, 'empty')
    await u.members(groupId, [tabId])
    await q.call('close_web_fuzzer_tabs', { tabIds: [tabId] })
    await u.absent([groupId, other, tabId])
    a.equal(q.requests.length, requests)
    return { first, second, sent: 0 }
  })
}
