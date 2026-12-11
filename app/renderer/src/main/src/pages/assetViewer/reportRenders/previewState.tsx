import { createContext, useCallback, useContext, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Dispatch, PropsWithChildren, SetStateAction } from 'react'

type PreviewStore = {
  values: Map<string, unknown>
  listeners: Map<string, Set<() => void>>
}

const PreviewContext = createContext<{ store: PreviewStore; path: string } | null>(null)

export const ReportPreviewStateProvider = ({ children, revision }: PropsWithChildren<{ revision: unknown }>) => {
  // 状态只随当前报告数据存活；虚拟项卸载不丢失状态，切换报告则释放整份缓存。
  const value = useMemo(
    () => ({ store: { values: new Map(), listeners: new Map() } as PreviewStore, path: '' }),
    [revision],
  )
  return <PreviewContext.Provider value={value}>{children}</PreviewContext.Provider>
}

export const ReportPreviewScope = ({ id, children }: PropsWithChildren<{ id: string }>) => {
  const parent = useContext(PreviewContext)
  const value = useMemo(() => (parent ? { store: parent.store, path: `${parent.path}/${id}` } : null), [parent, id])
  return <PreviewContext.Provider value={value}>{children}</PreviewContext.Provider>
}

export function useReportPreviewState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const context = useContext(PreviewContext)
  const initialRef = useRef(initial)
  const [local, setLocal] = useState(initial)
  const store = context?.store
  const path = `${context?.path || ''}/${key}`
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!store) return () => {}
      const listeners = store.listeners.get(path) || new Set<() => void>()
      listeners.add(listener)
      store.listeners.set(path, listeners)
      return () => {
        listeners.delete(listener)
        if (!listeners.size) store.listeners.delete(path)
      }
    },
    [store, path],
  )
  const snapshot = useCallback(
    () => (store ? (store.values.has(path) ? (store.values.get(path) as T) : initialRef.current) : local),
    [store, path, local],
  )
  const value = useSyncExternalStore(subscribe, snapshot, snapshot)
  const setValue = useCallback<Dispatch<SetStateAction<T>>>(
    (next) => {
      if (!store) return setLocal(next)
      const previous = store.values.has(path) ? (store.values.get(path) as T) : initialRef.current
      const updated = typeof next === 'function' ? (next as (value: T) => T)(previous) : next
      if (Object.is(previous, updated)) return
      store.values.set(path, updated)
      store.listeners.get(path)?.forEach((listener) => listener())
    },
    [store, path],
  )
  return [value, setValue]
}
