import { useEffect, useState } from 'react'
import { getLocalValue, setLocalValue } from '@/utils/kv'
import type { YakitGuideStep } from '../type'
import { useGuideTargetReady } from './useGuideTargetReady'
import { useGuideTurn } from './useGuideTurn'

// 视频介绍和操作引导各自保存完成状态，切换页面时保留当前步骤。
export const useGuideProgress = (cacheKey: string, inViewport: boolean, steps?: YakitGuideStep[]) => {
  const [progress, setProgress] = useState<{ cacheKey: string; index: number | null }>()
  const index = progress?.cacheKey === cacheKey ? progress.index : undefined
  const [failedKey, setFailedKey] = useState<string>()
  const stepTarget = typeof index === 'number' ? steps?.[index]?.target : undefined
  const targetReady = useGuideTargetReady(stepTarget, !!steps && typeof index === 'number')
  if (failedKey !== undefined && (!inViewport || failedKey !== cacheKey)) setFailedKey(undefined)
  const active = useGuideTurn(inViewport && index !== null && failedKey !== cacheKey && targetReady)

  useEffect(() => {
    // 轮到当前实例才读取，避免同一入口在多个输入框中重复提示。
    if (!active || index !== undefined) return
    let cancelled = false
    getLocalValue(cacheKey).then(
      (seen) => {
        if (!cancelled) setProgress({ cacheKey, index: seen === true || seen === 'true' ? null : 0 })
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
      setLocalValue(cacheKey, true)
      goTo(null)
    },
    replay: () => {
      setFailedKey(undefined)
      setLocalValue(cacheKey, false)
      goTo(0)
    },
  }
}
