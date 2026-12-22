import { useEffect, useReducer } from 'react'
import type { YakitGuideStep } from '../type'

const resolveTargetElement = (target: YakitGuideStep['target']) => {
  if (typeof target === 'string') {
    try {
      return document.querySelector(target)
    } catch {
      return null
    }
  }
  return target
}

/** 当前步骤目标已挂载且未被样式隐藏 */
export const isGuideTargetReady = (target?: YakitGuideStep['target']) => {
  if (!target || typeof document === 'undefined') return false
  const element = resolveTargetElement(target)
  if (!element || !element.isConnected) return false
  let current: Element | null = element
  while (current && current !== document.body) {
    if (current instanceof HTMLElement) {
      if (current.hidden) return false
      const { display, visibility } = window.getComputedStyle(current)
      if (display === 'none' || visibility === 'hidden') return false
    }
    current = current.parentElement
  }
  return true
}

/** 监听步骤目标挂载/显隐变化，目标不可用时让出引导队列 */
export const useGuideTargetReady = (target?: YakitGuideStep['target'], enabled = true) => {
  const [, forceUpdate] = useReducer((value: number) => value + 1, 0)
  const ready = !enabled || isGuideTargetReady(target)

  useEffect(() => {
    if (!enabled || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return
    let previous = isGuideTargetReady(target)
    const update = () => {
      const next = isGuideTargetReady(target)
      if (next === previous) return
      previous = next
      forceUpdate()
    }
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden'],
    })
    update()
    return () => observer.disconnect()
  }, [target, enabled])

  return ready
}
