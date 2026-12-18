import { useSyncExternalStore } from 'react'

export interface SequenceFocus {
  groupId: string
  stepId: string
}

// The editor may mount lazily. Keep the selection until the visible step
// acknowledges this exact object, or the handoff is cancelled.
interface Pending {
  target: SequenceFocus
  finish: (visible: boolean) => void
}
let pending: Pending | undefined
const listeners = new Set<() => void>()
const subscribe = (notify: () => void) => {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}
const current = () => pending?.target
export const useSequenceFocus = () => useSyncExternalStore(subscribe, current, current)

export function requestSequenceFocus(target: SequenceFocus) {
  pending?.finish(false)
  return new Promise<boolean>((resolve) => {
    const finish = (visible: boolean) => {
      if (pending?.finish !== finish) return
      clearTimeout(deadline)
      pending = undefined
      listeners.forEach((notify) => notify())
      resolve(visible)
    }
    const deadline = setTimeout(() => finish(false), 4500)
    pending = { target, finish }
    listeners.forEach((notify) => notify())
  })
}

export function finishSequenceFocus(target: SequenceFocus, visible: boolean) {
  if (pending?.target === target) pending.finish(visible)
}
