import { useEffect, useState } from 'react'
import { useMemoizedFn } from 'ahooks'

const questionSelector = '[data-question-bubble]'

// 将返回的 ref 回调绑定到聊天滚动容器，可见问题变化时通知左侧导航更新高亮。
const useVisibleChatQuestions = (onChange?: (tokens: ReadonlySet<string>) => void, enabled = true) => {
  const [scroller, setScroller] = useState<HTMLElement | null>(null)
  const notify = useMemoizedFn((tokens: ReadonlySet<string>) => onChange?.(tokens))
  const active = enabled && Boolean(onChange)

  useEffect(() => {
    if (!scroller || !active || typeof IntersectionObserver === 'undefined') return
    const observed = new Map<Element, string>()
    const visible = new Set<Element>()
    let published = new Set<string>()
    notify(published)

    const publish = () => {
      const tokens = new Set<string>()
      for (const element of visible) {
        const token = observed.get(element)
        if (token) tokens.add(token)
      }
      if (tokens.size === published.size && [...tokens].every((token) => published.has(token))) return
      published = tokens
      notify(tokens)
    }

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!observed.has(entry.target)) continue
          if (entry.isIntersecting && entry.intersectionRatio > 0) visible.add(entry.target)
          else visible.delete(entry.target)
        }
        publish()
      },
      { root: scroller, threshold: [0, Number.EPSILON] },
    )

    const updateQuestion = (element: Element) => {
      const token = element.closest('[data-chat-token]')?.getAttribute('data-chat-token')
      if (!scroller.contains(element) || !element.matches(questionSelector) || !token) {
        intersectionObserver.unobserve(element)
        observed.delete(element)
        visible.delete(element)
        return
      }
      const isObserved = observed.has(element)
      observed.set(element, token)
      if (!isObserved) intersectionObserver.observe(element)
    }

    const updateSubtree = (node: Node) => {
      if (!(node instanceof Element)) return
      if (node.matches(questionSelector) || observed.has(node)) updateQuestion(node)
      node.querySelectorAll(questionSelector).forEach(updateQuestion)
    }

    // 首次只扫描一次，流式文本变化之后仅处理受影响的 DOM 子树。
    scroller.querySelectorAll(questionSelector).forEach(updateQuestion)
    const mutationObserver = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes') updateSubtree(record.target)
        else {
          record.removedNodes.forEach(updateSubtree)
          record.addedNodes.forEach(updateSubtree)
        }
      }
      publish()
    })
    mutationObserver.observe(scroller, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-chat-token', 'data-question-bubble'],
    })

    return () => {
      mutationObserver.disconnect()
      intersectionObserver.disconnect()
      observed.clear()
      visible.clear()
      notify(new Set())
    }
  }, [scroller, active, notify])

  return useMemoizedFn((element: HTMLElement | Window | null) => {
    setScroller(element instanceof HTMLElement ? element : null)
  })
}

export default useVisibleChatQuestions
