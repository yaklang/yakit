import { finishSequenceFocus, requestSequenceFocus, type SequenceFocus } from './webFuzzerSequenceFocus'

// A single renderer owns the editable workspace. Only synchronous draft collection
// and snapshot application may update it between prepare and release.
type Phase = 'idle' | 'preparing' | 'locked' | 'syncing' | 'recovering'
let phase: Phase = 'idle'
const listeners = new Set<() => void>()
const editors = new Set<() => void>()
const historyWrites = new Set<Promise<unknown>>()
export const trackWorkspaceHistory = <T>(write: () => Promise<T>): Promise<T> => {
  if (phase !== 'idle') return Promise.reject(new Error('Workspace is busy'))
  const job = write()
  historyWrites.add(job)
  const done = () => historyWrites.delete(job)
  job.then(done, done)
  return job
}
let internalUpdate = false
export const workspacePhase = () => phase
export const watchWorkspace = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export const registerWorkspaceEditor = (flush: () => void) => {
  editors.add(flush)
  return () => {
    editors.delete(flush)
  }
}
export const flushWorkspaceDrafts = async () => {
  if (phase !== 'idle') throw new Error('Workspace is busy')
  editors.forEach((flush) => flush())
  await Promise.all(historyWrites)
}

export const blockWorkspaceEdit = () => phase !== 'idle' && !internalUpdate
export const blockWorkspaceSave = () => phase !== 'idle' && !(phase === 'preparing' && internalUpdate)

const transition = (value: Phase) => {
  phase = value
  listeners.forEach((fn) => fn())
}
const update = (fn: () => void) => {
  internalUpdate = true
  try {
    fn()
  } finally {
    internalUpdate = false
  }
}

// Keep the leading write synchronous. Later IPC requests for this key must
// complete in submission order, even when the first one is still in flight.
export const createWorkspaceWriter = (write: (value: string) => Promise<unknown>) => {
  let pending: Promise<void> | undefined
  let pendingGeneration = 0
  let failed: string | undefined
  // Bump when a remote snapshot supersedes local drafts so a late failure cannot
  // requeue the discarded value, and drain() will not rewrite it.
  let generation = 0
  const enqueue = (value: string) => {
    const gen = generation
    const run = async () => {
      try {
        await write(value)
        if (gen === generation) failed = undefined
      } catch (error) {
        if (gen === generation) failed = value
        throw error
      }
    }
    const job = pending ? pending.then(run, run) : run()
    pending = job
    pendingGeneration = gen
    const done = () => {
      if (pending === job) pending = undefined
    }
    job.then(done, done)
    return job
  }
  return {
    enqueue,
    discard: () => {
      generation++
      failed = undefined
    },
    drain: async () => {
      if (!pending && failed !== undefined) enqueue(failed)
      while (pending) {
        const job = pending
        const gen = pendingGeneration
        try {
          await job
        } catch (error) {
          if (gen === generation) throw error
        }
      }
    },
  }
}

export interface WorkspaceFrame {
  operationId: string
  projectId: string
  phase: 'prepare' | 'finish' | 'abort'
  workspaceRevision?: string
  focusPageId?: string
  focusSequence?: SequenceFocus
}
export interface WorkspaceSnapshot {
  projectId: string
  workspaceRevision: string
  cache: string
  sequence: string
}
interface Hooks {
  initialize: (projectId: string) => Promise<void>
  flush: () => Promise<void>
  read: () => Promise<WorkspaceSnapshot>
  apply: (snapshot: WorkspaceSnapshot, focus?: string, sequence?: SequenceFocus) => void
  reply: (ack: {
    operationId: string
    projectId: string
    phase: 'ready' | 'synced'
    error?: string
    focusSequence?: SequenceFocus
    workspaceRevision?: string
  }) => Promise<unknown>
  report: (error: unknown, source: 'flush' | 'refresh' | 'recover' | 'reply') => void
}

const MAX_RECOVERY_RETRIES = 5

export function createWorkspaceHandoff(hooks: Hooks) {
  let active: WorkspaceFrame | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const release = () => {
    clearTimeout(timer)
    if (active?.focusSequence) finishSequenceFocus(active.focusSequence, false)
    active = undefined
    transition('idle')
  }
  const reply = (frame: WorkspaceFrame, phase: 'ready' | 'synced', error?: string) =>
    hooks
      .reply({
        operationId: frame.operationId,
        projectId: frame.projectId,
        phase,
        workspaceRevision: frame.workspaceRevision,
        ...(phase === 'synced' && !error && frame.focusSequence ? { focusSequence: frame.focusSequence } : {}),
        error,
      })
      .catch((error) => hooks.report(error, 'reply'))

  const readSnapshot = async () => {
    let deadline: ReturnType<typeof setTimeout> | undefined
    try {
      const timeout = new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new Error('Workspace reload timed out')), 6000)
      })
      return await Promise.race([hooks.read(), timeout])
    } finally {
      clearTimeout(deadline)
    }
  }
  // A lost Finish/abort is ambiguous. Never write the old view back on timeout.
  const refresh = async (frame: WorkspaceFrame, recovering = false, retries = 0) => {
    transition(recovering ? 'recovering' : 'syncing')
    clearTimeout(timer)
    try {
      const snapshot = await readSnapshot()
      if (active !== frame) return
      if (snapshot.projectId !== frame.projectId) {
        release()
        if (!recovering) await reply(frame, 'synced', 'project changed')
        return
      }
      if (!recovering && snapshot.workspaceRevision !== frame.workspaceRevision)
        throw new Error('Workspace revision mismatch')
      // Recovery may be much later. Never replay a stale navigation request.
      const focus = recovering ? undefined : frame.focusSequence
      update(() => hooks.apply(snapshot, recovering ? undefined : frame.focusPageId, focus))
      if (focus) {
        const selected = await requestSequenceFocus(focus)
        if (active !== frame) return
        if (!selected) {
          release()
          await reply(frame, 'synced', 'sequence selection was not confirmed')
          return
        }
      }
      release()
      if (!recovering) await reply(frame, 'synced')
    } catch (error) {
      if (active !== frame) return
      if (!recovering) {
        hooks.report(error, 'refresh')
        void reply(frame, 'synced', 'refresh failed')
      }
      if (retries >= MAX_RECOVERY_RETRIES) {
        release()
        hooks.report(error, 'recover')
        return
      }
      transition('recovering')
      timer = setTimeout(() => void refresh(frame, true, retries + 1), 2000)
    }
  }
  const receive = async (frame: WorkspaceFrame) => {
    if (!frame?.operationId || !frame.projectId) return
    if (frame.phase === 'prepare') {
      if (active) {
        if (active.operationId !== frame.operationId) await reply(frame, 'ready', 'workspace busy')
        return
      }
      active = frame
      transition('preparing')
      timer = setTimeout(() => {
        if (phase === 'preparing') release()
        else void refresh(frame, true)
      }, 30000)
      try {
        // Collect the drafts before the first await. Otherwise a pending editor
        // debounce can run during the identity check and be rejected by the lock.
        update(() => editors.forEach((flush) => flush()))
        await Promise.all([hooks.initialize(frame.projectId), ...historyWrites])
        if (active !== frame) return
        await hooks.flush()
        if (active !== frame) return
        transition('locked')
        await reply(frame, 'ready')
      } catch (error) {
        if (active !== frame) return
        release()
        hooks.report(error, 'flush')
        await reply(frame, 'ready', 'flush failed')
      }
      return
    }
    if (active?.operationId !== frame.operationId || active.projectId !== frame.projectId) return
    if (frame.phase === 'abort' && (phase === 'preparing' || phase === 'locked' || phase === 'recovering')) release()
    if (frame.phase === 'finish' && phase === 'locked') {
      active = frame
      await refresh(frame)
    }
  }
  return { receive, dispose: release }
}
