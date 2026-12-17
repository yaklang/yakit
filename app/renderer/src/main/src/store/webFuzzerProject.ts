import { FuzzerRemoteGV } from '@/enums/fuzzer'
import { setRemoteProjectValue } from '@/utils/kv'
import { createWorkspaceWriter } from './webFuzzerHandoff'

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
