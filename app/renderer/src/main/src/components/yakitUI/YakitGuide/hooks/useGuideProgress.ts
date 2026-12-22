import { useEffect, useRef, useState } from 'react'
import { getLocalValue, setLocalValue } from '@/utils/kv'
import type { YakitGuideStep } from '../type'
import { useGuideTargetReady } from './useGuideTargetReady'
import { useGuideTurn } from './useGuideTurn'

// 同窗口多实例共享完成态，避免暂停实例恢复时重复展示已完成引导。
const completedCacheKeys = new Set<string>()
const isSeenValue = (seen: unknown) => seen === true || seen === 'true'

// 视频介绍和操作引导各自保存完成状态，切换页面时保留当前步骤。
export const useGuideProgress = (cacheKey: string, inViewport: boolean, steps?: YakitGuideStep[]) => {
  const [progress, setProgress] = useState<{ cacheKey: string; index: number | null }>()
  const index = progress?.cacheKey === cacheKey ? progress.index : undefined
  const [failedKey, setFailedKey] = useState<string>()
  const validatedRef = useRef(false)
  const skipValidationRef = useRef(false)
  const stepTarget = typeof index === 'number' ? steps?.[index]?.target : undefined
  const targetReady = useGuideTargetReady(stepTarget, !!steps && typeof index === 'number')
  const completed = typeof index === 'number' && completedCacheKeys.has(cacheKey)
  if (failedKey !== undefined && (!inViewport || failedKey !== cacheKey)) setFailedKey(undefined)
  const active = useGuideTurn(inViewport && index !== null && failedKey !== cacheKey && targetReady && !completed)

  useEffect(() => {
    if (!active) {
      validatedRef.current = false
      return
    }
    // 每次恢复 active 都校验一次缓存，跳过进行中的重复读取。
    if (validatedRef.current && index !== undefined) return
    validatedRef.current = true
    if (skipValidationRef.current) {
      skipValidationRef.current = false
      return
    }
    let cancelled = false
    getLocalValue(cacheKey).then(
      (seen) => {
        if (cancelled) return
        if (isSeenValue(seen)) {
          completedCacheKeys.add(cacheKey)
          setProgress({ cacheKey, index: null })
          return
        }
        if (index === undefined) {
          completedCacheKeys.delete(cacheKey)
          setProgress({ cacheKey, index: 0 })
        }
      },
      () => {
        if (!cancelled) setFailedKey(cacheKey)
      },
    )
    return () => {
      cancelled = true
    }
  }, [cacheKey, active, index])

  const goTo = (index: number | null) => setProgress({ cacheKey, index })
  return {
    index: index ?? 0,
    visible: active && index != null,
    finished: index === null,
    goTo,
    finish: () => {
      completedCacheKeys.add(cacheKey)
      setLocalValue(cacheKey, true)
      goTo(null)
    },
    replay: () => {
      completedCacheKeys.delete(cacheKey)
      validatedRef.current = true
      skipValidationRef.current = true
      setFailedKey(undefined)
      setLocalValue(cacheKey, false)
      goTo(0)
    },
  }
}
