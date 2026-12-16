import { FuzzerRemoteGV } from '@/enums/fuzzer'
import { setRemoteProjectValue } from '@/utils/kv'
import { createWorkspaceWriter } from './webFuzzerHandoff'

// Capture the binding once, before edits. Each mounted project owns both queues,
// including pending IPC and any value that must be retried after a failed save.
export const openWebFuzzerProject = (identity: string | Promise<string>) => {
  const writer = (key: string) =>
    createWorkspaceWriter(async (value) => {
      const id = typeof identity === 'string' ? identity : await identity
      if (active !== project) return
      if (!id) throw new Error('Web Fuzzer project identity unavailable')
      await setRemoteProjectValue(key, value, id)
    })
  const project = {
    identity,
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
