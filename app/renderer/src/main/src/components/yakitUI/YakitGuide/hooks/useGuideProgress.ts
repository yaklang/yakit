import { useEffect, useState } from 'react'
import { getLocalValue, setLocalValue } from '@/utils/kv'

// 视频介绍和操作引导各自保存完成状态，切换页面时保留当前步骤。
export const useGuideProgress = (cacheKey: string, inViewport: boolean) => {
  const [progress, setProgress] = useState<{ cacheKey: string; index: number | null }>()
  const index = progress?.cacheKey === cacheKey ? progress.index : undefined

  useEffect(() => {
    if (!inViewport || index !== undefined) return
    let cancelled = false
    getLocalValue(cacheKey).then(
      (seen) => {
        if (!cancelled) setProgress({ cacheKey, index: seen === true || seen === 'true' ? null : 0 })
      },
      () => {
        // 读取失败时保持未初始化，等页面再次可见时重试。
      },
    )
    return () => {
      cancelled = true
    }
  }, [cacheKey, inViewport, index])

  const goTo = (index: number | null) => setProgress({ cacheKey, index })
  return {
    index: index ?? 0,
    visible: inViewport && index != null,
    finished: index === null,
    goTo,
    finish: () => {
      setLocalValue(cacheKey, true)
      goTo(null)
    },
    replay: () => {
      setLocalValue(cacheKey, false)
      goTo(0)
    },
  }
}
