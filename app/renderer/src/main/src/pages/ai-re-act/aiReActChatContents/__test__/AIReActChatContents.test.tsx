import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createContext, createRef, useContext } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VirtuosoMockContext } from 'react-virtuoso'
import { createChatStore } from '../../hooks/chatStore'
import type { ReActChatRenderElement } from '../../hooks/aiRender'
import { AIChatQSDataTypeEnum } from '../../hooks/aiRender'
import { AITaskStatus } from '../../hooks/grpcApi'
import type useAutoScrollFn from '../../hooks/useVirtuosoAutoScroll'
import emiter from '@/utils/eventBus/eventBus'
import { AIReActChatContents } from '../AIReActChatContents'
import type { AIReActChatContentsRef } from '../AIReActChatContentsType'
import SessionQuestionNavigation from '@/pages/ai-agent/aiChatContent/session-question-navigation/SessionQuestionNavigation'

vi.mock('../../hooks/aiChatItemHighlight.module.scss', () => ({
  default: { 'item-wrapper-highlighted': 'item-wrapper-highlighted' },
}))

const SessionContext = createContext('session-1')
const AgentContext = createContext<{
  pendingChat?: { streamToken: string }
  activeChat?: { viewKey?: string }
}>({})
const store = createChatStore()
const initialState = store.getState()
const rawData = { contents: new Map(), grpcOffset: 0 }
const { autoScroll, recovery, locate } = vi.hoisted(() => ({
  autoScroll: vi.fn(),
  recovery: vi.fn(),
  locate: vi.fn(),
}))

vi.mock('../../hooks/useCurrentSessionId', () => {
  const useSessionIdMock = () => useContext(SessionContext)
  return { default: useSessionIdMock }
})
vi.mock('@/pages/ai-agent/useContext/useStore', () => ({
  default: function useAgentStoreMock() {
    return useContext(AgentContext)
  },
}))
vi.mock('../../hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => store.renderStore,
  useCurrentRawData: () => rawData,
}))
vi.mock('../../hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: {
    requestRecoveryHistory: recovery,
    getSessionExecute: () => true,
    removeContentsFromMemory: vi.fn(),
    persistGetSessionContents: vi.fn().mockResolvedValue([]),
  },
}))
// 保留真实滚动与前插保护，仅记录调用，避免首次定位被重复自动滚动干扰。
vi.mock('../../hooks/useVirtuosoAutoScroll', async (importOriginal) => {
  const { default: useAutoScroll } = await importOriginal<{ default: typeof useAutoScrollFn }>()
  const useAutoScrollMock = (...args: Parameters<typeof useAutoScroll>) => {
    const result = useAutoScroll(...args)
    return {
      ...result,
      handleTotalListHeightChanged: () => {
        autoScroll()
        result.handleTotalListHeightChanged()
      },
      scrollToItemIndex: (...scrollArgs: Parameters<typeof result.scrollToItemIndex>) => {
        locate(...scrollArgs)
        result.scrollToItemIndex(...scrollArgs)
      },
    }
  }
  return { default: useAutoScrollMock }
})
// 消息内容用固定尺寸文本代替，Virtuoso、加载组件及滚动 hooks 均使用真实实现。
vi.mock('@/pages/ai-agent/components/aiChatListItem/AIChatListItem', () => ({
  AIChatListItem: ({ item }: { item: ReActChatRenderElement }) => (
    <div data-question-item={store.getState().items[item.token]?.type === AIChatQSDataTypeEnum.QUESTION || undefined}>
      消息 {item.token}
    </div>
  ),
}))
vi.mock('@/pages/ai-agent/components/aiMarkdown/AIMarkdown', () => ({ AIMarkdown: () => null }))
vi.mock('@/pages/ai-agent/components/aiStreamChatContent/AIStreamChatContent', () => ({
  AIStreamChatContent: () => null,
}))
vi.mock('@/pages/ai-agent/components/StreamCard', () => ({ default: () => null }))
vi.mock('@/pages/ai-agent/components/aiYaklangCode/AIYaklangCode', () => ({ AIYaklangCode: () => null }))
vi.mock('@/pages/ai-agent/components/aiTextSyntaxFlow/AITextSyntaxFlow', () => ({ default: () => null }))
vi.mock('@/pages/ai-agent/components/aiGroupStreamCard/AIGroupStreamCard', () => ({ Code: () => null }))
vi.mock('@/pages/ai-agent/chatTemplate/TaskLoading/TaskLoading', () => ({
  ScrollText: ({ text }: { text?: string }) => (text ? <>{text}</> : null),
}))

const VIEWPORT_HEIGHT = 400
const ITEM_HEIGHT = 80
const createItems = (count: number, start = 0): ReActChatRenderElement[] =>
  Array.from({ length: count }, (_, index) => {
    const token = `${start + index}`
    rawData.contents.set(token, { stageSettled: true })
    return { token, kind: 'item', chatType: 'reAct', isHistory: true }
  })
const originalScrollTo = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo')
const originalScrollBy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollBy')
const scrollTo = vi.fn(function (this: HTMLElement, options: ScrollToOptions) {
  this.scrollTop = options.top ?? 0
  this.dispatchEvent(new Event('scroll'))
})

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.useFakeTimers()
  vi.clearAllMocks()
  store.setState(initialState, true)
  rawData.contents.clear()
  rawData.grpcOffset = 0
  recovery.mockImplementation(() => {
    store.setState({ grpcLoadMoreLoading: true })
    return true
  })
  // jsdom 无布局，使用 Virtuoso 官方尺寸上下文并模拟滚动容器几何信息。
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(VIEWPORT_HEIGHT)
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(
    () => store.renderStore.getState().chatElements.length * ITEM_HEIGHT,
  )
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    height: VIEWPORT_HEIGHT,
    width: 800,
    top: 0,
    bottom: VIEWPORT_HEIGHT,
    left: 0,
    right: 800,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scrollTo })
  Object.defineProperty(HTMLElement.prototype, 'scrollBy', {
    configurable: true,
    value(this: HTMLElement, options: ScrollToOptions) {
      scrollTo.call(this, { top: this.scrollTop + (options.top ?? 0) })
    },
  })
})

afterEach(() => {
  cleanup()
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  if (originalScrollTo) Object.defineProperty(HTMLElement.prototype, 'scrollTo', originalScrollTo)
  else Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo')
  if (originalScrollBy) Object.defineProperty(HTMLElement.prototype, 'scrollBy', originalScrollBy)
  else Reflect.deleteProperty(HTMLElement.prototype, 'scrollBy')
})

const chatElement = (sessionId = 'session-1', ref = createRef<AIReActChatContentsRef>()) => (
  <SessionContext.Provider value={sessionId}>
    <VirtuosoMockContext.Provider value={{ viewportHeight: VIEWPORT_HEIGHT, itemHeight: ITEM_HEIGHT }}>
      <AIReActChatContents ref={ref} />
    </VirtuosoMockContext.Provider>
  </SessionContext.Provider>
)
const getScroller = () => document.querySelector<HTMLElement>('[data-virtuoso-scroller]')!
const isSpinning = () => document.querySelector('.yakit-spin-spinning') !== null
const finishPositioning = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000)
  })
}

describe('AIReActChatContents 首屏加载', () => {
  it('历史消息前插后点击导航，按当前索引滚动并高亮所选问题', async () => {
    const ref = createRef<AIReActChatContentsRef>()
    const elements = createItems(20)
    const items = Object.fromEntries(
      ['3', '8', '15'].map((token) => {
        rawData.contents.set(token, { type: AIChatQSDataTypeEnum.QUESTION, data: `问题 ${token}` })
        return [token, { token, kind: 'item' as const, type: AIChatQSDataTypeEnum.QUESTION, nodeId: '', renderNum: 0 }]
      }),
    )
    store.setState({ chatElements: elements, items })
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body)
    const observed: { target: Element; callback: IntersectionObserverCallback }[] = []
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          observed.push({ target, callback: this.callback })
        }
        unobserve() {}
        disconnect() {}
      },
    )
    render(
      <>
        <SessionQuestionNavigation
          visibleQuestions={new Set()}
          scrollToItemIndex={(index, behavior) => ref.current?.scrollToItemIndex(index, behavior)}
        />
        {chatElement('session-1', ref)}
      </>,
    )
    await finishPositioning()
    scrollTo.mockClear()
    act(() => store.setState({ chatElements: [...createItems(5, -5), ...elements] }))
    fireEvent.click(screen.getByRole('button', { name: '问题 8' }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    const targetIndex = store.renderStore.getState().chatElements.findIndex((item) => item.token === '8')
    expect(targetIndex).toBe(13)
    expect(getScroller().scrollTop).toBe(targetIndex * ITEM_HEIGHT - (VIEWPORT_HEIGHT - ITEM_HEIGHT) / 2)
    const target = getScroller().querySelector('[data-chat-token="8"]')!
    const watcher = observed.find((entry) => entry.target === target)!
    expect(watcher).toBeDefined()
    act(() =>
      watcher.callback(
        [{ target, isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      ),
    )
    expect(target).toHaveClass('item-wrapper-highlighted')
    expect(getScroller().querySelectorAll('.item-wrapper-highlighted')).toHaveLength(1)
  })

  it('首屏定位完成后以真实 scroller 观察问题气泡，并回调消息 token', async () => {
    let notifyIntersection!: IntersectionObserverCallback
    let observedRoot: Element | Document | null | undefined
    const observe = vi.fn()
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
          notifyIntersection = callback
          observedRoot = options?.root
        }
        observe = observe
        unobserve = vi.fn()
        disconnect = vi.fn()
      },
    )
    store.setState({
      chatElements: createItems(1),
      items: { '0': { token: '0', kind: 'item', type: AIChatQSDataTypeEnum.QUESTION, nodeId: '', renderNum: 0 } },
    })
    const onVisibleQuestionsChange = vi.fn()
    const { unmount } = render(
      <VirtuosoMockContext.Provider value={{ viewportHeight: VIEWPORT_HEIGHT, itemHeight: ITEM_HEIGHT }}>
        <AIReActChatContents ref={null} onVisibleQuestionsChange={onVisibleQuestionsChange} />
      </VirtuosoMockContext.Provider>,
    )
    expect(observe).not.toHaveBeenCalled()
    await finishPositioning()
    const question = screen.getByText('消息 0')
    expect(observedRoot).toBe(getScroller())
    expect(observe).toHaveBeenCalledWith(question)
    act(() => {
      notifyIntersection(
        [
          {
            target: question,
            isIntersecting: true,
            intersectionRatio: 1,
            boundingClientRect: question.getBoundingClientRect(),
            intersectionRect: question.getBoundingClientRect(),
            rootBounds: getScroller().getBoundingClientRect(),
            time: performance.now(),
          },
        ],
        {} as IntersectionObserver,
      )
    })
    expect(onVisibleQuestionsChange).toHaveBeenLastCalledWith(new Set(['0']))
    unmount()
    expect(onVisibleQuestionsChange).toHaveBeenLastCalledWith(new Set())
  })

  it('pending 绑定正式 ID 时保留列表与滚动位置，切到其他会话时才重新挂载', async () => {
    store.setState({ chatElements: createItems(20) })
    const result = render(
      <AgentContext.Provider value={{ pendingChat: { streamToken: 'transport' } }}>
        {chatElement('')}
      </AgentContext.Provider>,
    )
    await finishPositioning()
    const scroller = getScroller()
    fireEvent.wheel(scroller, { deltaY: -100 })
    fireEvent.scroll(scroller, { target: { scrollTop: 400 } })

    result.rerender(
      <AgentContext.Provider value={{ activeChat: { viewKey: 'transport' } }}>
        {chatElement('backend-session')}
      </AgentContext.Provider>,
    )
    expect(getScroller()).toBe(scroller)
    expect(getScroller().scrollTop).toBe(400)
    expect(isSpinning()).toBe(false)
    expect(emiter.all.get('onAITreeLocatePlanningList')).toHaveLength(1)

    result.rerender(
      <AgentContext.Provider value={{ activeChat: { viewKey: 'other-transport' } }}>
        {chatElement('other-session')}
      </AgentContext.Provider>,
    )
    expect(getScroller()).not.toBe(scroller)
    expect(isSpinning()).toBe(true)
    await finishPositioning()
    expect(emiter.all.get('onAITreeLocatePlanningList')).toHaveLength(1)
  })

  it.each([1, 20])('已有 %s 条消息时先显示 loading，定位完成后显示消息', async (count) => {
    store.setState({ chatElements: createItems(count) })
    render(chatElement())
    expect(isSpinning()).toBe(true)
    expect(getScroller()).toHaveStyle({ visibility: 'hidden' })
    expect(screen.queryByText('当前会话已停止')).not.toBeInTheDocument()
    expect(autoScroll).not.toHaveBeenCalled()

    await finishPositioning()
    expect(isSpinning()).toBe(false)
    expect(screen.getByText(`消息 ${count - 1}`)).toBeVisible()
    expect(getScroller().scrollTop).toBe(Math.max(0, count * ITEM_HEIGHT - VIEWPORT_HEIGHT))
    expect(autoScroll).not.toHaveBeenCalled()
  })

  it('空会话不空转，首批消息晚到时等待列表定位完成', async () => {
    render(chatElement())
    expect(isSpinning()).toBe(false)
    act(() => store.setState({ initLoading: true }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(isSpinning()).toBe(false)
    act(() => store.setState({ chatElements: createItems(20), initLoading: false }))
    expect(getScroller()).toHaveStyle({ visibility: 'hidden' })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(isSpinning()).toBe(true)
    await finishPositioning()
    expect(isSpinning()).toBe(false)
    expect(screen.getByText('消息 19')).toBeVisible()
  })

  it.each([0, 20])('会话恢复期间由外层显示 loading，列表不重复转圈（消息数：%s）', async (count) => {
    store.setState({ initLoading: true, chatElements: createItems(count) })
    render(chatElement())
    expect(getScroller()).toBeNull()
    expect(isSpinning()).toBe(false)
    await finishPositioning()
    expect(isSpinning()).toBe(false)
    act(() => store.setState({ initLoading: false }))
    await finishPositioning()
    expect(isSpinning()).toBe(false)
    expect(getScroller()).not.toHaveStyle({ visibility: 'hidden' })
  })

  it('就绪后新增消息继续自动跟随，用户上滑时不抢滚动位置', async () => {
    store.setState({ chatElements: createItems(20) })
    render(chatElement())
    await finishPositioning()
    act(() => store.setState({ chatElements: createItems(21) }))
    expect(isSpinning()).toBe(false)
    await finishPositioning()
    expect(autoScroll).toHaveBeenCalled()
    expect(getScroller().scrollTop).toBe(21 * ITEM_HEIGHT - VIEWPORT_HEIGHT)

    fireEvent.wheel(getScroller(), { deltaY: -100 })
    fireEvent.scroll(getScroller(), { target: { scrollTop: 400 } })
    act(() => store.setState({ chatElements: createItems(22) }))
    await finishPositioning()
    expect(getScroller().scrollTop).toBe(400)
    expect(isSpinning()).toBe(false)
  })

  it('切换会话重新等待首屏，清理旧定位监听，并保持 ref 定位可用', async () => {
    store.setState({ chatElements: createItems(20) })
    const ref = createRef<AIReActChatContentsRef>()
    const result = render(chatElement('session-1', ref))
    const scrollToItemIndex = ref.current?.scrollToItemIndex
    await finishPositioning()
    result.rerender(chatElement('session-2', ref))
    expect(isSpinning()).toBe(true)
    expect(getScroller()).toHaveStyle({ visibility: 'hidden' })
    await finishPositioning()
    expect(isSpinning()).toBe(false)
    expect(emiter.all.get('onAITreeLocatePlanningList')).toHaveLength(1)

    expect(ref.current?.scrollToItemIndex).toBe(scrollToItemIndex)
    act(() => scrollToItemIndex?.(3, 'auto'))
    expect(locate).toHaveBeenLastCalledWith(3, 'auto')
    rawData.contents.set('2', { type: AIChatQSDataTypeEnum.TASK_NODE_GROUP, data: { taskId: 'task-2' } })
    act(() => emiter.emit('onAITreeLocatePlanningList', 'task-2'))
    expect(locate).toHaveBeenLastCalledWith(2, 'auto')
    expect(locate).toHaveBeenCalledTimes(2)
    result.unmount()
    expect(emiter.all.get('onAITreeLocatePlanningList') ?? []).toHaveLength(0)
  })

  it('未加载更旧历史时不占顶部高度，加载中才出现转圈', async () => {
    store.setState({ chatElements: createItems(20) })
    render(chatElement())
    await finishPositioning()
    expect(isSpinning()).toBe(false)
    expect(getScroller().querySelector('[style*="height: 20px"]')).toBeNull()

    act(() => store.setState({ grpcLoadMoreLoading: true }))
    expect(isSpinning()).toBe(true)
    expect(getScroller().querySelector('[style*="height: 20px"]')).toHaveStyle({ height: '20px' })
  })

  it('向上加载历史时只使用顶部 loading，前插后保留阅读位置', async () => {
    store.setState({ chatElements: createItems(20) })
    render(chatElement())
    await finishPositioning()
    rawData.grpcOffset = 1
    fireEvent.wheel(getScroller(), { deltaY: -100 })
    fireEvent.scroll(getScroller(), { target: { scrollTop: 0 } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(recovery).toHaveBeenCalledWith('session-1')
    expect(getScroller()).not.toHaveStyle({ visibility: 'hidden' })
    expect(screen.getByText('消息 0')).toBeVisible()
    expect(isSpinning()).toBe(true)

    rawData.grpcOffset = 0
    act(() => store.setState({ chatElements: [...createItems(5, -5), ...createItems(20)], grpcLoadMoreLoading: false }))
    await finishPositioning()
    expect(isSpinning()).toBe(false)
    expect(screen.getByText('消息 0')).toBeVisible()
    expect(getScroller().scrollTop).toBeLessThan(25 * ITEM_HEIGHT - VIEWPORT_HEIGHT)
  })

  it('第一项进入预渲染范围但尚未触顶时，不请求更旧历史', async () => {
    store.setState({ chatElements: createItems(20) })
    render(chatElement())
    await finishPositioning()
    rawData.grpcOffset = 1
    fireEvent.wheel(getScroller(), { deltaY: -100 })
    fireEvent.scroll(getScroller(), { target: { scrollTop: 400 } })
    await finishPositioning()
    expect(screen.getByText('消息 0')).toBeInTheDocument()
    expect(recovery).not.toHaveBeenCalled()
  })

  it('分批到达的历史只在收尾时前插一次，等待期间保持已有消息和测量属性', async () => {
    store.setState({ chatElements: createItems(20) })
    render(chatElement())
    await finishPositioning()
    rawData.grpcOffset = 1
    fireEvent.wheel(getScroller(), { deltaY: -100 })
    fireEvent.scroll(getScroller(), { target: { scrollTop: 0 } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(recovery).toHaveBeenCalledTimes(1)
    scrollTo.mockClear()

    for (let count = 1; count <= 5; count++) {
      act(() => store.setState({ chatElements: [...createItems(count, -count), ...createItems(20)] }))
      await finishPositioning()
      expect(store.renderStore.getState().chatElements).toHaveLength(20)
      expect(scrollTo).not.toHaveBeenCalled()
      expect(screen.getByText('消息 0')).toBeVisible()
    }

    rawData.grpcOffset = 0
    act(() => store.setState({ grpcLoadMoreLoading: false }))
    await finishPositioning()
    expect(store.renderStore.getState().chatElements).toHaveLength(25)
    expect(getScroller().scrollTop).toBe(5 * ITEM_HEIGHT)
    const item = getScroller().querySelector('[data-chat-token="0"]')
    // token 用于补载锚定，数组下标仍供任务树定位高亮；测量属性也必须透传。
    expect(item).toHaveAttribute('data-index', '5')
    expect(item).toHaveAttribute('data-item-index', '1000000')
    expect(item).toHaveAttribute('data-known-size', String(ITEM_HEIGHT))
  })
})

describe('AIReActChatContents Footer loading 文案', () => {
  it('双标题皆空时不渲染 Footer', async () => {
    store.setState({
      chatElements: createItems(1),
      currentLoadingTitle: { casualTitle: '', planTitle: '' },
    })
    render(chatElement())
    await finishPositioning()
    expect(screen.queryByText('当前会话已结束')).not.toBeInTheDocument()
    expect(screen.queryByText('当前会话已停止')).not.toBeInTheDocument()
  })

  it('任务规划中 planTitle 为空时回退显示 casualTitle', async () => {
    store.setState({
      chatElements: createItems(1),
      currentLoadingTitle: { casualTitle: '加载中', planTitle: '' },
      currentChatStatus: {
        questionID: '',
        coordinatorId: 'coord-1',
        status: AITaskStatus.inProgress,
      },
    })
    render(chatElement())
    await finishPositioning()
    expect(screen.getByText('加载中')).toBeVisible()
  })

  it('自由对话中 casualTitle 为空时回退显示 planTitle', async () => {
    store.setState({
      chatElements: createItems(1),
      currentLoadingTitle: { casualTitle: '', planTitle: '规划中' },
    })
    render(chatElement())
    await finishPositioning()
    expect(screen.getByText('规划中')).toBeVisible()
  })
})
