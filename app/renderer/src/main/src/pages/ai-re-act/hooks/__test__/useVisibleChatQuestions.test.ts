import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useVisibleChatQuestions from '../useVisibleChatQuestions'

class QuestionIntersectionObserver {
  observe = vi.fn()
  unobserve = vi.fn()
  disconnect = vi.fn()

  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    observers.push(this)
  }
}

let observers: QuestionIntersectionObserver[]
let scroller: HTMLDivElement

const intersect = (observer: QuestionIntersectionObserver, entries: [Element, number][]) => {
  act(() => {
    observer.callback(
      entries.map(([target, ratio]) => ({
        target,
        isIntersecting: ratio >= 0,
        intersectionRatio: Math.max(0, ratio),
      })) as IntersectionObserverEntry[],
      observer as unknown as IntersectionObserver,
    )
  })
}

beforeEach(() => {
  observers = []
  vi.stubGlobal('IntersectionObserver', QuestionIntersectionObserver)
  scroller = document.createElement('div')
  scroller.innerHTML = `
    <div data-chat-token="first"><div data-question-item>第一个问题</div></div>
    <div data-chat-token="answer"><div>回答内容</div></div>
    <div data-chat-token="second"><div data-question-item>第二个问题</div></div>
    <div data-chat-token="overscan"><div data-question-item>预渲染的问题</div></div>
  `
  document.body.append(scroller)
})

afterEach(() => {
  cleanup()
  scroller.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('聊天问题实际可见范围', () => {
  it('以聊天滚动容器为根，报告同时相交的问题并排除 overscan 和边缘零面积相交', () => {
    const onChange = vi.fn()
    const hook = renderHook(() => useVisibleChatQuestions(onChange))
    act(() => hook.result.current(scroller))
    const observer = observers[0]
    const [first, second, overscan] = scroller.querySelectorAll('[data-question-item]')
    expect(observer.options?.root).toBe(scroller)
    expect(observer.observe).toHaveBeenCalledTimes(3)
    expect(onChange).toHaveBeenLastCalledWith(new Set())

    intersect(observer, [
      [first, 1],
      [second, 0.25],
      [overscan, -1],
    ])
    expect(onChange).toHaveBeenLastCalledWith(new Set(['first', 'second']))
    const calls = onChange.mock.calls.length
    intersect(observer, [[first, 0.5]])
    expect(onChange).toHaveBeenCalledTimes(calls)
    intersect(observer, [
      [first, 0],
      [second, -1],
    ])
    expect(onChange).toHaveBeenLastCalledWith(new Set())
  })

  it('虚拟列表插入、复用 token 和卸载问题时更新观察对象及可见集合', async () => {
    const onChange = vi.fn()
    const hook = renderHook(() => useVisibleChatQuestions(onChange))
    act(() => hook.result.current(scroller))
    const observer = observers[0]
    const first = scroller.querySelector('[data-question-item]')!
    intersect(observer, [[first, 1]])

    const newItem = document.createElement('div')
    newItem.dataset.chatToken = 'new-question'
    newItem.innerHTML = '<div data-question-item>新问题</div>'
    await act(async () => scroller.append(newItem))
    const newQuestion = newItem.firstElementChild!
    expect(observer.observe).toHaveBeenCalledWith(newQuestion)
    intersect(observer, [[newQuestion, 1]])
    expect(onChange).toHaveBeenLastCalledWith(new Set(['first', 'new-question']))

    await act(async () => {
      newItem.dataset.chatToken = 'reused-question'
    })
    expect(onChange).toHaveBeenLastCalledWith(new Set(['first', 'reused-question']))
    await act(async () => newItem.remove())
    expect(observer.unobserve).toHaveBeenCalledWith(newQuestion)
    expect(onChange).toHaveBeenLastCalledWith(new Set(['first']))
    intersect(observer, [[newQuestion, 1]])
    expect(onChange).toHaveBeenLastCalledWith(new Set(['first']))
  })

  it('流式回答文本追加时不会重复扫描整个聊天列表', async () => {
    const onChange = vi.fn()
    const hook = renderHook(() => useVisibleChatQuestions(onChange))
    act(() => hook.result.current(scroller))
    const query = vi.spyOn(scroller, 'querySelectorAll')
    const answer = scroller.querySelector('[data-chat-token="answer"]')!
    await act(async () => {
      answer.append(document.createTextNode('流式文本'))
      const span = document.createElement('span')
      span.textContent = '后续回答'
      answer.append(span)
    })
    expect(query).not.toHaveBeenCalled()
    expect(observers[0].observe).toHaveBeenCalledTimes(3)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('滚动容器重建后清空旧集合，忽略旧观察器的延迟通知', () => {
    const onChange = vi.fn()
    const hook = renderHook(() => useVisibleChatQuestions(onChange))
    act(() => hook.result.current(scroller))
    const observer = observers[0]
    const first = scroller.querySelector('[data-question-item]')!
    intersect(observer, [[first, 1]])

    act(() => hook.result.current(null))
    expect(observer.disconnect).toHaveBeenCalledOnce()
    expect(onChange).toHaveBeenLastCalledWith(new Set())
    intersect(observer, [[first, 1]])
    expect(onChange).toHaveBeenLastCalledWith(new Set())

    act(() => hook.result.current(scroller))
    expect(observers).toHaveLength(2)
    intersect(observers[1], [[first, 1]])
    expect(onChange).toHaveBeenLastCalledWith(new Set(['first']))
    hook.unmount()
    expect(observers[1].disconnect).toHaveBeenCalledOnce()
    expect(onChange).toHaveBeenLastCalledWith(new Set())
  })

  it('尚未显示的初始加载列表不报告可见问题', () => {
    const onChange = vi.fn()
    const hook = renderHook(({ enabled }) => useVisibleChatQuestions(onChange, enabled), {
      initialProps: { enabled: false },
    })
    act(() => hook.result.current(scroller))
    expect(observers).toHaveLength(0)
    hook.rerender({ enabled: true })
    const first = scroller.querySelector('[data-question-item]')!
    intersect(observers[0], [[first, 1]])
    expect(onChange).toHaveBeenLastCalledWith(new Set(['first']))
    hook.rerender({ enabled: false })
    expect(onChange).toHaveBeenLastCalledWith(new Set())
  })

  it('撤下导航回调时断开两个观察器，恢复回调后重新观察', () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect')
    const onChange = vi.fn()
    const hook = renderHook(({ wide }) => useVisibleChatQuestions(wide ? onChange : undefined), {
      initialProps: { wide: true },
    })
    act(() => hook.result.current(scroller))
    const first = scroller.querySelector('[data-question-item]')!
    intersect(observers[0], [[first, 1]])
    hook.rerender({ wide: false })
    expect(observers[0].disconnect).toHaveBeenCalledOnce()
    expect(disconnect).toHaveBeenCalledOnce()
    hook.rerender({ wide: true })
    expect(observers[1].observe).toHaveBeenCalledWith(first)
    expect(onChange).toHaveBeenLastCalledWith(new Set())
  })
})
