import { FuzzerRemoteGV } from '@/enums/fuzzer'
import { setRemoteProjectValue } from '@/utils/kv'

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

// Capture the binding once, before edits. Each mounted project owns both queues,
// including pending IPC and any value that must be retried after a failed save.
export const openWebFuzzerProject = (identity: string | Promise<string> | (() => Promise<string>)) => {
  let pending: Promise<string> | undefined
  let resolved: string | undefined = typeof identity === 'string' ? identity : undefined
  const resolveIdentity = (): Promise<string> => {
    if (resolved !== undefined) return Promise.resolve(resolved)
    if (!pending) {
      const load = typeof identity === 'function' ? identity() : (identity as Promise<string>)
      pending = load.then(
        (id) => {
          resolved = id || ''
          pending = undefined
          return resolved
        },
        (error) => {
          pending = undefined
          throw error
        },
      )
    }
    return pending
  }
  const writer = (key: string) =>
    createWorkspaceWriter(async (value) => {
      const id = resolved !== undefined ? resolved : await resolveIdentity()
      if (active !== project) return
      // 旧引擎未预置 web-fuzzer-workspace/project 时返回空值，回退无 metadata 的旧写入路径。
      await setRemoteProjectValue(key, value, id || undefined)
    })
  const project = {
    get identity() {
      return resolveIdentity()
    },
    async confirmIdentity(current: string): Promise<boolean> {
      if (!current) return false
      if (resolved === undefined) await resolveIdentity()
      if (active !== project) return false
      // 启动时可能先读到空值，只允许用引擎确认的项目补绑一次。
      if (resolved === '') resolved = current
      return resolved === current
    },
    historyWrites: new Set<Promise<unknown>>(),
    inheritedSettings: new Map<string, Map<string, unknown>>(),
    tabs: writer(FuzzerRemoteGV.FuzzerCache),
    sequence: writer(FuzzerRemoteGV.FuzzerSequenceCache),
  }
  active = project
  return project
}

export type WebFuzzerProject = ReturnType<typeof openWebFuzzerProject>
let active: WebFuzzerProject | undefined
export const currentWebFuzzerProject = () => active

export const closeWebFuzzerProject = (project: WebFuzzerProject) => {
  if (active === project) active = undefined
}
