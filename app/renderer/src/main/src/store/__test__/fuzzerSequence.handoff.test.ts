import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { SequenceProps } from '@/pages/fuzzer/FuzzerSequence/FuzzerSequenceType'
import { FuzzerRemoteGV } from '@/enums/fuzzer'
import {
  applyRemoteFuzzerSequenceCache,
  flushFuzzerSequenceCache,
  useFuzzerSequence,
  watchSequenceSnapshot,
} from '../fuzzerSequence'
import { openWebFuzzerProject } from '../webFuzzerProject'
import { createWorkspaceHandoff } from '../webFuzzerHandoff'

const write = vi.hoisted(() => vi.fn(async (_key: string, _value: string) => {}))
vi.mock('@/utils/kv', () => ({ setRemoteProjectValue: write }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/i18n/i18n', () => ({ default: { getFixedT: () => (key: string) => key } }))

const step = (id: string, pageId = id): SequenceProps => ({
  id,
  name: id,
  pageId,
  pageName: pageId,
  pageGroupId: 'group',
  inheritCookies: false,
  inheritVariables: true,
})
const store = useFuzzerSequence.getState
const edit = (steps: SequenceProps[]) => store().updateFuzzerSequenceCacheData('group', steps)

beforeEach(async () => {
  vi.useFakeTimers()
  openWebFuzzerProject('project')
  store().clearFuzzerSequence()
  await flushFuzzerSequenceCache()
  write.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
})

it('keeps transient disabled flags out of project revisions and restored steps', async () => {
  const item = step('a')
  store().setFuzzerSequenceCacheData([{ groupId: 'group', cacheData: [{ ...item, disabled: true }] }])
  await flushFuzzerSequenceCache()
  expect(store().queryFuzzerSequenceCacheDataByGroupId('group')).toEqual([item])
  write.mockClear()
  for (const disabled of [true, false]) {
    edit([{ ...item, disabled }])
    await flushFuzzerSequenceCache()
  }
  expect(write).not.toHaveBeenCalled()
  edit([{ ...item, name: 'edited', disabled: true }])
  await flushFuzzerSequenceCache()
  expect(write).toHaveBeenCalledWith(
    FuzzerRemoteGV.FuzzerSequenceCache,
    JSON.stringify([{ groupId: 'group', cacheData: [{ ...item, name: 'edited' }] }]),
    'project',
  )
})

it('saves the first step even when the last snapshot omitted an empty group', async () => {
  store().addFuzzerSequenceList({ groupId: 'group' })
  edit([step('a')])
  await flushFuzzerSequenceCache()
  expect(write).toHaveBeenCalledWith(
    FuzzerRemoteGV.FuzzerSequenceCache,
    JSON.stringify([{ groupId: 'group', cacheData: [step('a')] }]),
    'project',
  )
  write.mockClear()
  edit([step('a')])
  await flushFuzzerSequenceCache()
  expect(write).not.toHaveBeenCalled()
  edit([])
  await flushFuzzerSequenceCache()
  expect(write).toHaveBeenCalledWith(FuzzerRemoteGV.FuzzerSequenceCache, '[]', 'project')
  expect(store().fuzzerSequenceList).toEqual([{ groupId: 'group' }])
})

it('flushes the latest ordered steps before ready and never echoes a pruned snapshot', async () => {
  const steps = [step('second', 'b'), step('first', 'a'), step('again', 'b')]
  const snapshot = [{ groupId: 'group', cacheData: [step('first', 'a')] }]
  const frame = { operationId: 'op', projectId: 'project', workspaceRevision: 'rev' }
  const sync = vi.fn()
  const other = vi.fn()
  const unsubscribe = watchSequenceSnapshot('group', sync)
  const unsubscribeOther = watchSequenceSnapshot('other', other)
  const reply = vi.fn(async () => {})
  const op = createWorkspaceHandoff({
    initialize: async () => {},
    flush: flushFuzzerSequenceCache,
    read: async () => ({ ...frame, cache: '[]', sequence: JSON.stringify(snapshot) }),
    apply: () => store().setFuzzerSequenceCacheData(snapshot),
    reply,
    report: vi.fn(),
  })
  try {
    edit([step('first')])
    edit(steps)
    await op.receive({ ...frame, phase: 'prepare' })
    expect(reply).toHaveBeenCalledWith(expect.objectContaining({ phase: 'ready' }))
    expect(write).toHaveBeenLastCalledWith(
      FuzzerRemoteGV.FuzzerSequenceCache,
      JSON.stringify([{ groupId: 'group', cacheData: steps }]),
      'project',
    )
    expect(write.mock.invocationCallOrder.at(-1)!).toBeLessThan(reply.mock.invocationCallOrder[0])
    write.mockClear()
    edit([step('stale')])
    expect(store().queryFuzzerSequenceCacheDataByGroupId('group')).toEqual(steps)
    await op.receive({ ...frame, phase: 'finish' })
    await vi.advanceTimersByTimeAsync(1000)
    expect(sync).toHaveBeenCalledExactlyOnceWith(snapshot[0].cacheData)
    expect(other).not.toHaveBeenCalled()
    expect(store().fuzzerSequenceCacheData).toEqual(snapshot)
    expect(write).not.toHaveBeenCalled()
  } finally {
    unsubscribe()
    unsubscribeOther()
    op.dispose()
  }
})

it('never writes an empty or stale sequence while restoring a project cache', async () => {
  edit([step('old')])
  edit([step('pending')])
  write.mockClear()
  const snapshot = [{ groupId: 'group', cacheData: [step('saved')] }]
  await applyRemoteFuzzerSequenceCache(async () => {
    store().clearFuzzerSequence()
    // The database read can outlive the debounce; clearing UI state must not erase it.
    await vi.advanceTimersByTimeAsync(1000)
    expect(write).not.toHaveBeenCalled()
    store().setFuzzerSequenceList([{ groupId: 'group' }])
    store().setFuzzerSequenceCacheData(snapshot)
  })
  await flushFuzzerSequenceCache()
  expect(store().fuzzerSequenceCacheData).toEqual(snapshot)
  expect(write).not.toHaveBeenCalled()
  edit([step('manual')])
  await flushFuzzerSequenceCache()
  expect(write).toHaveBeenCalledExactlyOnceWith(
    FuzzerRemoteGV.FuzzerSequenceCache,
    JSON.stringify([{ groupId: 'group', cacheData: [step('manual')] }]),
    'project',
  )
})

it('allows manual saves after a failed cache restore', async () => {
  await expect(
    applyRemoteFuzzerSequenceCache(async () => {
      store().clearFuzzerSequence()
      throw new Error('read failed')
    }),
  ).rejects.toThrow('read failed')
  edit([step('manual')])
  await flushFuzzerSequenceCache()
  expect(write).toHaveBeenCalledTimes(1)
})

it('isolates a failed sequence save from the next project', async () => {
  write.mockRejectedValueOnce(new Error('offline'))
  edit([step('old')])
  await vi.advanceTimersByTimeAsync(600)
  expect(write).toHaveBeenCalledTimes(1)
  openWebFuzzerProject('other-project')
  await applyRemoteFuzzerSequenceCache(async () => {
    store().setFuzzerSequenceCacheData([{ groupId: 'group', cacheData: [step('new')] }])
  })
  await flushFuzzerSequenceCache()
  expect(write).toHaveBeenCalledTimes(1)
  expect(store().queryFuzzerSequenceCacheDataByGroupId('group')).toEqual([step('new')])
})

it('does not rewrite a failed sequence value after a same-project remote snapshot', async () => {
  write.mockRejectedValueOnce(new Error('offline'))
  edit([step('stale-failed')])
  await vi.advanceTimersByTimeAsync(600)
  expect(write).toHaveBeenCalledTimes(1)
  write.mockClear()
  write.mockResolvedValue(undefined)
  await applyRemoteFuzzerSequenceCache(async () => {
    store().setFuzzerSequenceCacheData([{ groupId: 'group', cacheData: [step('remote')] }])
  })
  await flushFuzzerSequenceCache()
  expect(write).not.toHaveBeenCalled()
  expect(store().queryFuzzerSequenceCacheDataByGroupId('group')).toEqual([step('remote')])
})
