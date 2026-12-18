import { openWebFuzzerProject } from '../webFuzzerProject'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { finishSequenceFocus } from '../webFuzzerSequenceFocus'
import {
  blockWorkspaceSave,
  createWorkspaceHandoff,
  createWorkspaceWriter,
  flushWorkspaceDrafts,
  registerWorkspaceEditor,
  trackWorkspaceHistory,
  workspacePhase,
} from '../webFuzzerHandoff'

const start = { phase: 'prepare', operationId: 'first', projectId: 'one' } as const
const finish = { ...start, phase: 'finish', workspaceRevision: 'one/2' } as const
const snapshot = { projectId: 'one', workspaceRevision: 'one/2', cache: '[]', sequence: '[]' }
const setup = () => {
  const hooks = {
    initialize: vi.fn(async () => {}),
    discard: vi.fn(),
    flush: vi.fn(async () => {}),
    read: vi.fn(async () => snapshot),
    apply: vi.fn(),
    reply: vi.fn(async () => {}),
    report: vi.fn(),
  }
  const session = createWorkspaceHandoff(hooks)
  return { ...hooks, ...session }
}
beforeEach(() => {
  vi.useFakeTimers()
  openWebFuzzerProject('one')
})
afterEach(() => {
  vi.useRealTimers()
})

it('captures pending drafts before waiting for initialization', async () => {
  const op = setup()
  let captured = false
  const dispose = registerWorkspaceEditor(() => {
    expect(blockWorkspaceSave()).toBe(true)
    captured = true
  })
  try {
    const pending = op.receive(start)
    expect(captured).toBe(true)
    await pending
  } finally {
    dispose()
    op.dispose()
  }
})

it('discards a failed write so later drain does not rewrite it', async () => {
  const write = vi.fn()
  write.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
  const writer = createWorkspaceWriter(write)
  await expect(writer.enqueue('stale')).rejects.toThrow('offline')
  writer.discard()
  await writer.drain()
  expect(write).toHaveBeenCalledTimes(1)
  await writer.enqueue('fresh')
  await writer.drain()
  expect(write).toHaveBeenLastCalledWith('fresh')
  expect(write).toHaveBeenCalledTimes(2)
})

it('ignores a late failure after discard so drain stays clean', async () => {
  let reject!: (reason: Error) => void
  const write = vi.fn(
    () =>
      new Promise<void>((_, fail) => {
        reject = fail
      }),
  )
  const writer = createWorkspaceWriter(write)
  const pending = writer.enqueue('stale')
  writer.discard()
  reject(new Error('late offline'))
  await expect(pending).rejects.toThrow('late offline')
  write.mockResolvedValue(undefined)
  await writer.drain()
  expect(write).toHaveBeenCalledTimes(1)
})

it('ignores a discarded in-flight failure while draining', async () => {
  let reject!: (reason: Error) => void
  const write = vi.fn(
    () =>
      new Promise<void>((_, fail) => {
        reject = fail
      }),
  )
  const writer = createWorkspaceWriter(write)
  const pending = writer.enqueue('stale')
  writer.discard()
  const draining = writer.drain()
  reject(new Error('late offline'))
  await expect(pending).rejects.toThrow('late offline')
  await expect(draining).resolves.toBeUndefined()
  await writer.drain()
  expect(write).toHaveBeenCalledTimes(1)
})

it('ignores a discarded retry failure while draining', async () => {
  let reject!: (reason: Error) => void
  const write = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementationOnce(
      () =>
        new Promise<void>((_, fail) => {
          reject = fail
        }),
    )
  const writer = createWorkspaceWriter(write)
  await expect(writer.enqueue('stale')).rejects.toThrow('offline')
  const draining = writer.drain()
  expect(write).toHaveBeenCalledTimes(2)
  writer.discard()
  reject(new Error('late offline'))
  await expect(draining).resolves.toBeUndefined()
  await writer.drain()
  expect(write).toHaveBeenCalledTimes(2)
})

it('tracks pending history writes and rejects new writes while a handoff is preparing', async () => {
  const op = setup()
  let resolveHistory!: (value: string) => void
  const history = trackWorkspaceHistory(
    () =>
      new Promise<string>((resolve) => {
        resolveHistory = resolve
      }),
  )
  const pending = op.receive(start)
  await vi.advanceTimersByTimeAsync(0)
  expect(workspacePhase()).toBe('preparing')
  expect(op.reply).not.toHaveBeenCalled()
  await expect(trackWorkspaceHistory(async () => 'late')).rejects.toThrow('Workspace is busy')
  resolveHistory('saved')
  await expect(history).resolves.toBe('saved')
  await pending
  expect(op.reply).toHaveBeenCalledWith(expect.objectContaining({ phase: 'ready' }))
  expect(workspacePhase()).toBe('locked')
  op.dispose()
})

it('waits for failed history writes without rejecting a valid prepare', async () => {
  const op = setup()
  const history = trackWorkspaceHistory(async () => {
    throw new Error('history failed')
  })
  const ready = op.receive(start)
  await expect(history).rejects.toThrow('history failed')
  await ready
  expect(op.flush).toHaveBeenCalledOnce()
  expect(workspacePhase()).toBe('locked')
  op.dispose()
})

it.each(['abort', 'timeout'])('preserves pending drafts on %s during initialization', async (reason) => {
  const op = setup()
  op.initialize.mockReturnValueOnce(new Promise<void>(() => {}))
  void op.receive(start)
  if (reason === 'abort') await op.receive({ ...start, phase: 'abort' })
  else await vi.advanceTimersByTimeAsync(30000)
  expect(op.discard).not.toHaveBeenCalled()
  expect(op.flush).not.toHaveBeenCalled()
  expect(workspacePhase()).toBe('idle')
})

it('flushes registered editors and drains in-flight history writes before project switch', async () => {
  let resolveHistory!: (value: string) => void
  const history = trackWorkspaceHistory(
    () =>
      new Promise<string>((resolve) => {
        resolveHistory = resolve
      }),
  )
  const flush = vi.fn()
  const dispose = registerWorkspaceEditor(flush)
  let settled = false
  const drained = flushWorkspaceDrafts().then(() => {
    settled = true
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(flush).toHaveBeenCalledTimes(1)
  expect(settled).toBe(false)
  resolveHistory('saved')
  await expect(history).resolves.toBe('saved')
  await drained
  expect(settled).toBe(true)
  dispose()
})

it('rejects flushWorkspaceDrafts while the workspace is busy and propagates editor flush errors', async () => {
  const op = setup()
  op.initialize.mockReturnValueOnce(new Promise<void>(() => {}))
  void op.receive(start)
  expect(workspacePhase()).toBe('preparing')
  await expect(flushWorkspaceDrafts()).rejects.toThrow('Workspace is busy')
  op.dispose()
  const dispose = registerWorkspaceEditor(() => {
    throw new Error('invalid step name')
  })
  await expect(flushWorkspaceDrafts()).rejects.toThrow('invalid step name')
  dispose()
})

it('recovers a stalled IPC read and ignores its late response', async () => {
  const op = setup()
  let resolve!: (value: typeof snapshot) => void
  op.read.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done
    }),
  )
  await op.receive(start)
  const pending = op.receive(finish)
  await vi.advanceTimersByTimeAsync(6001)
  await pending
  expect(workspacePhase()).toBe('recovering')
  await vi.advanceTimersByTimeAsync(2001)
  resolve(snapshot)
  await vi.advanceTimersByTimeAsync(1)
  expect(op.apply).toHaveBeenCalledTimes(1)
  expect(workspacePhase()).toBe('idle')
})

it('does not apply an old operation to another project', async () => {
  const op = setup()
  op.read.mockResolvedValueOnce({ ...snapshot, projectId: 'new-project' })
  await op.receive(start)
  await op.receive(finish)
  expect(op.apply).not.toHaveBeenCalled()
  expect(op.reply).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'synced', error: 'project changed' }))
  expect(workspacePhase()).toBe('idle')
})

it('never acknowledges an aborted prepare that resolves late', async () => {
  const op = setup()
  let resolve!: () => void
  op.flush.mockReturnValueOnce(
    new Promise<void>((done) => {
      resolve = done
    }),
  )
  const ready = op.receive(start)
  await vi.advanceTimersByTimeAsync(0)
  await op.receive({ ...start, phase: 'abort' })
  resolve()
  await ready
  expect(op.discard).not.toHaveBeenCalled()
  expect(op.reply).not.toHaveBeenCalled()
  expect(workspacePhase()).toBe('idle')
})

it('rejects a failed flush without losing the local view', async () => {
  const op = setup()
  op.flush.mockRejectedValueOnce(new Error('offline'))
  await op.receive(start)
  expect(op.discard).not.toHaveBeenCalled()
  expect(op.report).toHaveBeenCalledWith(expect.any(Error), 'flush')
  expect(op.reply).toHaveBeenCalledWith(expect.objectContaining({ phase: 'ready', error: 'flush failed' }))
  expect(op.read).not.toHaveBeenCalled()
  expect(blockWorkspaceSave()).toBe(false)
})

it('reports a revision mismatch once while retrying, even if the error acknowledgement fails', async () => {
  const op = setup()
  await op.receive(start)
  op.read.mockResolvedValueOnce({ ...snapshot, workspaceRevision: 'one/1' }).mockRejectedValueOnce(new Error('offline'))
  const replyError = new Error('ack failed')
  op.reply.mockRejectedValueOnce(replyError)
  await op.receive(finish)
  await vi.advanceTimersByTimeAsync(2000)
  expect(workspacePhase()).toBe('recovering')
  expect(op.report).toHaveBeenNthCalledWith(1, expect.any(Error), 'refresh')
  expect(op.report).toHaveBeenNthCalledWith(2, replyError, 'reply')
  await vi.advanceTimersByTimeAsync(2000)
  expect(workspacePhase()).toBe('idle')
  expect(op.report).toHaveBeenCalledTimes(2)
})

it('ignores stale and cross-project messages, then recovers a lost Finish from storage', async () => {
  const op = setup()
  await op.receive(start)
  await op.receive({ ...finish, projectId: 'two' })
  await op.receive({ ...start, operationId: 'other', phase: 'abort' })
  expect(workspacePhase()).toBe('locked')
  await vi.advanceTimersByTimeAsync(30001)
  expect(op.apply).toHaveBeenCalledTimes(1)
  expect(workspacePhase()).toBe('idle')
})

it('prevents stale saves until a failed refresh has recovered', async () => {
  const op = setup()
  op.read.mockRejectedValueOnce(new Error('offline'))
  await op.receive(start)
  await op.receive(finish)
  expect(op.reply).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'synced', error: 'refresh failed' }))
  expect(blockWorkspaceSave()).toBe(true)
  await vi.advanceTimersByTimeAsync(2001)
  expect(op.apply).toHaveBeenCalledTimes(1)
  expect(workspacePhase()).toBe('idle')
})

it('waits for the visible step to confirm this exact selection before unlocking', async () => {
  const op = setup()
  await op.receive(start)
  const focusSequence = { groupId: 'group', stepId: 'step' }
  const job = op.receive({ ...finish, focusSequence })
  await vi.advanceTimersByTimeAsync(0)
  expect(op.apply).toHaveBeenCalledWith(snapshot, undefined, focusSequence)
  finishSequenceFocus({ ...focusSequence }, true)
  await vi.advanceTimersByTimeAsync(0)
  expect(workspacePhase()).toBe('syncing')
  expect(blockWorkspaceSave()).toBe(true)
  expect(op.reply).toHaveBeenCalledTimes(1)
  finishSequenceFocus(focusSequence, true)
  await job
  expect(op.reply).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'synced', focusSequence }))
  expect(workspacePhase()).toBe('idle')
})

it('releases an unconfirmed selection without claiming focus or replaying it', async () => {
  const op = setup()
  await op.receive(start)
  const focusSequence = { groupId: 'group', stepId: 'step' }
  const job = op.receive({ ...finish, focusSequence })
  await vi.advanceTimersByTimeAsync(5000)
  await job
  expect(op.reply).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'synced', error: expect.any(String) }))
  expect(op.reply).not.toHaveBeenCalledWith(expect.objectContaining({ focusSequence }))
  expect(workspacePhase()).toBe('idle')
  finishSequenceFocus(focusSequence, true)
  await vi.advanceTimersByTimeAsync(30000)
  expect(op.reply).toHaveBeenCalledTimes(2)
  expect(op.apply).toHaveBeenCalledTimes(1)
})

it('cancels a pending selection when the editor unmounts', async () => {
  const op = setup()
  await op.receive(start)
  const job = op.receive({ ...finish, focusSequence: { groupId: 'group', stepId: 'step' } })
  await vi.advanceTimersByTimeAsync(0)
  op.dispose()
  await job
  expect(op.reply).toHaveBeenCalledTimes(1)
  expect(workspacePhase()).toBe('idle')
})

it('does not replay tab or sequence navigation on a later recovery snapshot', async () => {
  const op = setup()
  op.read.mockRejectedValueOnce(new Error('offline'))
  await op.receive(start)
  await op.receive({ ...finish, focusPageId: 'old-tab', focusSequence: { groupId: 'old-group', stepId: 'old-step' } })
  const latest = { ...snapshot, workspaceRevision: 'one/3' }
  op.read.mockResolvedValueOnce(latest)
  await vi.advanceTimersByTimeAsync(2001)
  expect(op.apply).toHaveBeenCalledExactlyOnceWith(latest, undefined, undefined)
  expect(workspacePhase()).toBe('idle')
})

it('releases and reports after repeated recovery failures so new operations can proceed', async () => {
  const op = setup()
  op.read.mockRejectedValue(new Error('corrupt snapshot'))
  await op.receive(start)
  await op.receive(finish)
  expect(workspacePhase()).toBe('recovering')
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(2000)
  }
  expect(workspacePhase()).toBe('idle')
  expect(op.report).toHaveBeenCalledWith(expect.any(Error), 'refresh')
  expect(op.report).toHaveBeenLastCalledWith(expect.any(Error), 'recover')

  // 超限释放后不再无限重试，且新 prepare 能正常进入而非返回 workspace busy。
  const callsAfterRelease = op.read.mock.calls.length
  await vi.advanceTimersByTimeAsync(10000)
  expect(op.read).toHaveBeenCalledTimes(callsAfterRelease)
  await op.receive({ ...start, operationId: 'second' })
  expect(op.reply).toHaveBeenLastCalledWith(expect.objectContaining({ operationId: 'second', phase: 'ready' }))
  op.dispose()
})

it('allows abort to release a recovering handoff and ignores any late snapshot', async () => {
  const op = setup()
  let resolveLate!: (value: typeof snapshot) => void
  op.read.mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(
    new Promise((done) => {
      resolveLate = done
    }),
  )
  await op.receive(start)
  await op.receive(finish)
  expect(workspacePhase()).toBe('recovering')
  await vi.advanceTimersByTimeAsync(2000)
  await op.receive({ ...start, phase: 'abort' })
  expect(workspacePhase()).toBe('idle')
  resolveLate(snapshot)
  await vi.advanceTimersByTimeAsync(1)
  expect(op.apply).not.toHaveBeenCalled()
})
