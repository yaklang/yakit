import debounce from 'lodash/debounce'
import type { FuzzerCacheDataProps } from '@/pages/fuzzer/fuzzerCacheData'
import { currentWebFuzzerProject } from './webFuzzerProject'
import { finishSequenceFocus, requestSequenceFocus, type SequenceFocus } from './webFuzzerSequenceFocus'
export { createWorkspaceWriter } from './webFuzzerProject'

// A single renderer owns the editable workspace. Only synchronous draft collection
// and snapshot application may update it between prepare and release.
type Phase = 'idle' | 'preparing' | 'locked' | 'syncing' | 'recovering'
let phase: Phase = 'idle'
const listeners = new Set<() => void>()
const editors = new Set<() => void>()

const drainHistory = () => Promise.allSettled(currentWebFuzzerProject()?.historyWrites ?? [])

export const trackWorkspaceHistory = <T>(write: () => Promise<T>): Promise<T> => {
  if (phase !== 'idle') return Promise.reject(new Error('Workspace is busy'))
  const historyWrites = currentWebFuzzerProject()?.historyWrites
  const job = write()
  if (!historyWrites) return job
  historyWrites.add(job)
  const done = () => historyWrites.delete(job)
  job.then(done, done)
  return job
}
let internalUpdate = false
let validated = false
export const workspacePhase = () => phase
export const isApplyingWorkspaceSnapshot = () => phase === 'syncing' || phase === 'recovering'
export const watchWorkspace = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export const waitForWorkspaceIdle = (expiresAt: number) =>
  new Promise<void>((resolve) => {
    if (workspacePhase() === 'idle' || expiresAt <= Date.now()) return resolve()
    const finish = () => {
      unsubscribe()
      clearTimeout(timer)
      resolve()
    }
    const unsubscribe = watchWorkspace(() => {
      if (workspacePhase() === 'idle') finish()
    })
    const timer = setTimeout(finish, expiresAt - Date.now())
  })

export const registerWorkspaceEditor = (flush: () => void) => {
  editors.add(flush)
  return () => {
    editors.delete(flush)
  }
}
export const flushWorkspaceDrafts = async () => {
  if (phase !== 'idle') throw new Error('Workspace is busy')
  editors.forEach((flush) => flush())
  await drainHistory()
}

export const blockWorkspaceEdit = () => phase !== 'idle' && !internalUpdate
export const blockWorkspaceSave = () => phase !== 'idle'

// 交接时只保留最新草稿。即使旧定时器在校验期间到期，也只能由校验通过后的 flush 提交。
export const debounceWorkspaceSave = <T extends unknown[]>(save: (...args: T) => void) => {
  let pending: T | undefined
  const commit = () => {
    if (!pending) return
    const args = pending
    pending = undefined
    save(...args)
  }
  const schedule = debounce(
    () => {
      if (!blockWorkspaceSave()) commit()
    },
    500,
    { leading: true },
  )
  return Object.assign(
    (...args: T) => {
      if (blockWorkspaceSave() && !(phase === 'preparing' && internalUpdate)) return
      pending = args
      if (!blockWorkspaceSave()) schedule()
    },
    {
      flush: () => {
        if (blockWorkspaceSave() && !validated) throw new Error('Workspace is busy')
        schedule.cancel()
        commit()
      },
      cancel: () => {
        schedule.cancel()
        pending = undefined
      },
    },
  )
}

const transition = (value: Phase) => {
  validated = false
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

export class WorkspaceProjectMismatchError extends Error {}

export interface WorkspaceFrame {
  operationId: string
  projectId: string
  phase: 'prepare' | 'finish' | 'abort'
  workspaceRevision?: string
  focusPageId?: string
  focusSequence?: SequenceFocus
}
export interface WorkspaceSnapshot {
  profile?: FuzzerCacheDataProps
  projectId: string
  workspaceRevision: string
  cache: string
  sequence: string
}
interface Hooks {
  initialize: (projectId: string) => Promise<void>
  flush: () => Promise<void>
  discard?: () => void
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
        await Promise.all([hooks.initialize(frame.projectId), drainHistory()])
        if (active !== frame) return
        validated = true
        await hooks.flush()
        if (active !== frame) return
        transition('locked')
        await reply(frame, 'ready')
      } catch (error) {
        if (active !== frame) return
        // 只有引擎已切到其他项目时才丢弃草稿。普通失败保留待写内容，供下次 flush 重试。
        if (!validated && error instanceof WorkspaceProjectMismatchError) hooks.discard?.()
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
