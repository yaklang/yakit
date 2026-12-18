import { useEffect, useId, useSyncExternalStore } from 'react'
import { createExternalStore } from '@/utils/createExternalStore'

const queue = createExternalStore<string[]>([])

// 同屏只展示一个引导。目标隐藏、卸载或引导完成时，让出位置。
export const useGuideTurn = (ready: boolean) => {
  const id = useId()
  const active = useSyncExternalStore(queue.subscribe, () => queue.getSnapshot()[0] === id)
  useEffect(() => {
    if (!ready) return
    queue.setSnapshot((ids) => [...ids, id])
    return () => queue.setSnapshot((ids) => ids.filter((item) => item !== id))
  }, [ready, id])
  return ready && active
}
