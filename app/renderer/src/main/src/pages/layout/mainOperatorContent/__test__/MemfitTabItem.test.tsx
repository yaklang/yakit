import type { ReactNode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GitMergeOutlined,
  LogoOutlined,
  MessageCircleTextOutlined,
  MessageCircleWarningOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { YakitRoute } from '@/enums/yakitRoute'
import tagStyles from '@/components/yakitUI/YakitTag/YakitTag.module.scss'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { setWorkspaceNames } from '@/pages/ai-agent/aiWorkspace/currentWorkspace'
import { rememberSessionWorkSpaces } from '@/pages/ai-agent/sessionWorkSpaceIndex'
import type { AISession } from '@/pages/ai-agent/type/aiChat'
import type { PageCache } from '../MainOperatorContentType'
import MemfitTabItem from '../MemfitTabItem/MemfitTabItem'
import styles from '../MemfitTabItem/MemfitTabItem.module.scss'
import tabStyles from '../MainOperatorContent.module.scss'

let language = 'en'
const translate = (key: string) => {
  if (key === 'knowledge') return language === 'en' ? 'Knowledge Base' : '知识库'
  return key
}
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: translate, i18nRefresh: language }),
}))
// 根 Vitest 配置将所有 SCSS 模块解析到同一个样式替身。
vi.mock('../MainOperatorContent.module.scss', () => ({
  default: {
    'toolTip-overlay': 'shared-tab-tooltip',
    'yakit-tag-yellow': 'tag-yellow',
    'yakit-tag-blue': 'tag-blue',
    tagSlot: 'tag-slot',
    'tab-menu-first-bar': 'tab-bar',
  },
}))
vi.mock('@hello-pangea/dnd', () => ({
  Draggable: ({ children, draggableId }: { children: (...args: unknown[]) => ReactNode; draggableId: string }) =>
    children(
      {
        innerRef: undefined,
        draggableProps: { 'data-draggable-id': draggableId, style: { transform: 'translate(20px, 30px)' } },
        dragHandleProps: { tabIndex: 0, 'data-drag-handle': true },
      },
      { isDragging: true },
    ),
}))

const setup = (fixed: boolean, route = YakitRoute.AI_REPOSITORY, multipleNode: PageCache['multipleNode'] = []) => {
  const item: PageCache = {
    route,
    menuName: 'AI',
    singleNode: true,
    routeKey: 'custom-tab',
    verbose: route === YakitRoute.HTTPFuzzer ? 'Web Fuzzer' : 'title',
    verboseKey: route === YakitRoute.HTTPFuzzer ? undefined : 'knowledge',
    multipleNode,
  }
  const onSelect = vi.fn()
  const onRemove = vi.fn()
  const onContextMenu = vi.fn()
  const props = {
    className: 'shared-tab-size',
    index: 0,
    item,
    currentTabKey: item.routeKey,
    isFixed: fixed,
    onSelect,
    onRemove,
    onContextMenu,
  }
  const result = render(<MemfitTabItem {...props} />)
  return { ...result, props, item, onSelect, onRemove, onContextMenu }
}

describe('MemfitTabItem', () => {
  afterEach(() => {
    language = 'en'
  })

  it('绑定空间后在标题和关闭按钮之间显示 Tag，解除绑定后移除整个 tagSlot', () => {
    const { container, props, rerender } = setup(false, YakitRoute.AI_Agent)
    act(() => setWorkspaceNames([{ id: '11', name: 'Workspace' }]))
    const session = { SessionID: 'width-test', WorkSpaceId: 11 } as AISession
    const item = { ...props.item, pageParams: { id: props.item.routeKey, aiAgentPageInfo: { session } } }
    rerender(<MemfitTabItem {...props} item={item} />)
    const slot = container.querySelector(`.${styles.tagSlot}`)
    expect(slot).toHaveTextContent('Workspace')
    expect(slot?.nextElementSibling).toBe(screen.getByRole('button'))
    rerender(<MemfitTabItem {...props} />)
    expect(slot).not.toBeInTheDocument()
  })

  it('可用宽度变化时，标签依次隐藏、仅显示图标、恢复文字', async () => {
    const { container, props, rerender } = setup(false, YakitRoute.AI_Agent)
    container.className = tabStyles['tab-menu-first-bar']
    act(() => setWorkspaceNames([{ id: '11', name: 'Workspace' }]))
    const session = { SessionID: 'narrow-tab', WorkSpaceId: 11 } as AISession
    const item = { ...props.item, pageParams: { id: props.item.routeKey, aiAgentPageInfo: { session } } }
    rerender(<MemfitTabItem {...props} item={item} />)
    const slot = container.querySelector<HTMLElement>(`.${styles.tagSlot}`)!
    const neighbor = document.createElement('div')
    let width = 27.75
    vi.spyOn(slot, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(0, 0, slot.hidden || slot.hasAttribute('data-icon-only') ? 0 : width, 16),
    )
    container.append(neighbor)
    await Promise.resolve()
    expect(slot.hidden).toBe(true)
    width = 28 // 24px 标签加 4px 左边距
    neighbor.remove()
    await Promise.resolve()
    expect(slot.hidden).toBe(false)
    expect(slot).toHaveAttribute('data-icon-only')
    width = 32 // 剩余 4px 只够图文间距
    container.classList.add('compact')
    await Promise.resolve()
    expect(slot).toHaveAttribute('data-icon-only')
    width = 32.25
    container.classList.add('wide')
    await Promise.resolve()
    expect(slot.hidden).toBe(false)
    expect(slot).not.toHaveAttribute('data-icon-only')
  })

  it('同栏会话共享监听，最后一个页签卸载时才断开', ({ onTestFinished }) => {
    const { container, props, rerender } = setup(false, YakitRoute.AI_Agent)
    container.className = tabStyles['tab-menu-first-bar']
    act(() => setWorkspaceNames([{ id: '11', name: 'Workspace' }]))

    const barResizes = vi.fn<(notify: () => void, observer: ResizeObserver) => void>()
    vi.stubGlobal(
      'ResizeObserver',
      class extends ResizeObserver {
        constructor(private readonly notify: ResizeObserverCallback) {
          super(notify)
        }
        observe(target: Element) {
          super.observe(target)
          if (target === container) barResizes(() => this.notify([], this), this)
        }
      },
    )
    const observeChanges = vi.spyOn(MutationObserver.prototype, 'observe')
    onTestFinished(() => {
      vi.unstubAllGlobals()
      observeChanges.mockRestore()
    })

    const renderTabs = (...ids: string[]) =>
      rerender(
        <>
          {ids.map((id, index) => {
            const session = { SessionID: id, WorkSpaceId: 11 } as AISession
            const item = { ...props.item, routeKey: id, pageParams: { id, aiAgentPageInfo: { session } } }
            return <MemfitTabItem key={id} {...props} index={index} item={item} />
          })}
        </>,
      )
    renderTabs('first', 'second')
    expect(barResizes).toHaveBeenCalledTimes(1)
    const [notifyResize, resizeObserver] = barResizes.mock.calls[0]
    const mutations = observeChanges.mock.contexts.filter(
      (observer, index): observer is MutationObserver =>
        observer instanceof MutationObserver && observeChanges.mock.calls[index][0] === container,
    )
    expect(mutations).toHaveLength(1)
    const stopResize = vi.spyOn(resizeObserver, 'disconnect')
    const stopChanges = vi.spyOn(mutations[0], 'disconnect')
    const [first, second] = container.querySelectorAll<HTMLElement>(`.${styles.tagSlot}`)
    const measureFirst = vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 28, 16))
    const measureSecond = vi.spyOn(second, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 27, 16))
    notifyResize()
    expect(first.hidden).toBe(false)
    expect(second.hidden).toBe(true)

    renderTabs('second')
    expect(first).not.toBeInTheDocument()
    expect(second).toBeInTheDocument()
    expect(stopResize).not.toHaveBeenCalled()
    expect(stopChanges).not.toHaveBeenCalled()
    measureFirst.mockClear()
    measureSecond.mockReturnValue(new DOMRect(0, 0, 28, 16))
    notifyResize()
    expect(second.hidden).toBe(false)
    expect(measureFirst).not.toHaveBeenCalled()

    renderTabs()
    expect(stopResize).toHaveBeenCalledTimes(1)
    expect(stopChanges).toHaveBeenCalledTimes(1)
  })

  it('切换语言时刷新已缓存的页签标题', () => {
    const { rerender, props } = setup(true)
    expect(screen.getByText('Knowledge Base')).toBeInTheDocument()
    language = 'zh'
    rerender(<MemfitTabItem {...props} />)
    expect(screen.getByText('知识库')).toBeInTheDocument()
  })

  it('带 error 标记的页签仅在空闲时显示错误图标，运行和审阅时跟随实时状态', () => {
    const { container, props, rerender } = setup(false, YakitRoute.AI_Agent)
    const session = {
      Id: 'failed-session',
      SessionID: 'failed-session',
      Title: '测试会话',
      question: '',
      CreatedAt: 0,
      UpdatedAt: 0,
      LastUsedAt: 0,
      TitleInitialized: true,
      Source: 'ai',
      kind: 'error',
    } as const
    const { store } = globalSessionEngine.ensureSession(session.SessionID)
    const item = { ...props.item, pageParams: { id: props.item.routeKey, aiAgentPageInfo: { session } } }
    rerender(<MemfitTabItem {...props} item={item} />)
    const expected = render(<MessageCircleWarningOutlined size={16} />).container.querySelector('svg')
    expect(container.querySelector('[data-session-status="error"] svg')).toEqual(expected)

    act(() => store.getState().updateState({ execute: true, pendingReply: true }))
    expect(container.querySelector('[data-session-status="running"]')).toBeInTheDocument()

    act(() => store.getState().updateState({ currentReviewDetail: { token: 'review', renderNum: 1 } }))
    expect(container.querySelector('[data-session-status="review"]')).toBeInTheDocument()
  })

  it('Web Fuzzer 页签优先排列路由图标，其后是标题和子页签数量', () => {
    const nodes = ['a', 'b', 'c'].map((id) => ({ id, verbose: id, groupId: '0', sortFieId: 1 }))
    setup(false, YakitRoute.HTTPFuzzer, nodes)
    const badge = screen.getByText('3')
    const title = screen.getByText('Web Fuzzer')
    expect(title.nextElementSibling).toBe(badge)
    expect(title.previousElementSibling?.querySelector('svg')).toHaveAttribute('width', '16')
  })

  it.each([
    ['固定 AI Agent 主页显示 Logo', true, <LogoOutlined />],
    ['独立 AI 会话显示对话气泡', false, <MessageCircleTextOutlined />],
  ] as const)('%s，切换选中状态后图标保持一致', (_, fixed, expectedIcon) => {
    const { container, props, rerender } = setup(fixed, YakitRoute.AI_Agent)
    const iconPaths = (root: HTMLElement) =>
      Array.from(root.querySelector('svg')!.querySelectorAll('path'), (path) => path.getAttribute('d'))
    const expected = iconPaths(render(expectedIcon).container)
    expect(iconPaths(container)).toEqual(expected)
    rerender(<MemfitTabItem {...props} currentTabKey="other-tab" />)
    expect(iconPaths(container)).toEqual(expected)
  })

  it('工作树路由页签显示 GitMergeOutlined 路由图标', () => {
    const { container } = setup(false, YakitRoute.AI_Worktrees)
    const iconPaths = (root: HTMLElement) =>
      Array.from(root.querySelector('svg')!.querySelectorAll('path'), (path) => path.getAttribute('d'))
    expect(iconPaths(container)).toEqual(iconPaths(render(<GitMergeOutlined />).container))
  })

  it('只订阅绑定会话，场景优先于工作区，场景清空后恢复最新工作区名', async () => {
    setWorkspaceNames([
      { id: '11', name: 'Yak 联调开发' },
      { id: '12', name: '新工作区' },
    ])
    const { container, props, rerender } = setup(false, YakitRoute.AI_Agent)
    const bind = (id: string) => {
      const session = { SessionID: id, WorkSpaceId: 11 } as AISession
      const item = { ...props.item, pageParams: { id: props.item.routeKey, aiAgentPageInfo: { session } } }
      rerender(<MemfitTabItem {...props} item={item} />)
    }
    bind('tab-a')
    expect(globalSessionEngine.getSession('tab-a')).toBeUndefined()
    expect(screen.getByText('Yak 联调开发')).toBeInTheDocument()
    act(() => {
      const { store } = globalSessionEngine.ensureSession('tab-a')
      store.getState().updateState({ execute: true, pendingReply: true, focusMode: '场景 A' })
    })
    expect(container.querySelector('[data-session-status="running"]')).toBeInTheDocument()
    expect(screen.getByText('场景 A').closest('.ant-tag')).toHaveClass(tagStyles['yakit-tag-yellow'])
    expect(screen.queryByText('Yak 联调开发')).toBeNull()
    fireEvent.mouseEnter(container.firstElementChild!)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/^Knowledge Base · 场景 A$/)
    const { store } = globalSessionEngine.ensureSession('tab-a')
    act(() => {
      rememberSessionWorkSpaces([{ SessionID: 'tab-a', WorkSpaceId: 12 }])
      store.getState().updateState({ focusMode: '  ', currentReviewDetail: { token: 'review', renderNum: 0 } })
    })
    expect(screen.getByText('新工作区').closest('.ant-tag')).toHaveClass(tagStyles['yakit-tag-blue'])
    expect(container.querySelector('[data-session-status="review"]')).toBeInTheDocument()
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/^Knowledge Base · 新工作区$/)
    bind('tab-b')
    act(() => store.getState().updateState({ focusMode: '旧会话' }))
    expect(screen.queryByText('旧会话')).toBeNull()
    expect(screen.getByText('Yak 联调开发')).toBeInTheDocument()
    expect(container.querySelector('[data-session-status="idle"]')).toBeInTheDocument()
  })

  it('审阅期间断流且未收到 review_release 时，当前页签退出等待审阅状态', async () => {
    const session = { SessionID: 'tab-review-disconnect' } as AISession
    const { store } = globalSessionEngine.ensureSession(session.SessionID)
    store.getState().updateState({ execute: true, currentReviewDetail: { token: 'review-1', renderNum: 1 } })
    const { container, props, rerender } = setup(false, YakitRoute.AI_Agent)
    const item = { ...props.item, pageParams: { id: props.item.routeKey, aiAgentPageInfo: { session } } }
    rerender(<MemfitTabItem {...props} item={item} />)
    expect(container.querySelector('[data-session-status="review"]')).toBeInTheDocument()

    await act(() => globalSessionEngine.handleSessionEnd(session.SessionID))

    expect(container.querySelector('[data-session-status="idle"]')).toBeInTheDocument()
  })

  it('固定页显示路由图标与翻译标题，点击可选中', () => {
    const { container, item, onSelect } = setup(true)
    expect(container.firstElementChild).toHaveClass('shared-tab-size')
    expect(container.querySelector('svg')).not.toBeNull()
    fireEvent.click(screen.getByText('Knowledge Base'))
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(item, item.routeKey)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(container.querySelector('[data-draggable-id]')).toBeNull()
  })

  it.each([true, false])('固定页签为 %s 时悬停显示完整标题并使用统一的提示样式', async (fixed) => {
    const { container } = setup(fixed)
    fireEvent.mouseEnter(container.firstElementChild!)
    const tooltip = await screen.findByRole('tooltip')
    expect(tooltip).toHaveTextContent('Knowledge Base')
    expect(tooltip.closest('.ant-tooltip')).toHaveClass(tabStyles['toolTip-overlay'])
    expect(tooltip.closest('.ant-tooltip')).toHaveStyle({ maxWidth: '50vw' })
    expect(tooltip).toHaveStyle({ whiteSpace: 'normal', overflowWrap: 'anywhere' })
  })

  it('额外 AI 页签保留拖动、右键与独立关闭操作', () => {
    const { container, item, onSelect, onRemove, onContextMenu } = setup(false, YakitRoute.AI_Agent)
    const tab = container.querySelector('[data-draggable-id]')!
    expect(tab).toHaveClass('shared-tab-size')
    expect(tab).toHaveAttribute('tabindex', '0')
    expect(tab).toHaveStyle({ transform: 'translate(20px,0px)' })
    fireEvent.contextMenu(tab)
    expect(onContextMenu).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'MainOperatorContent.closeCurrentTab' }))
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(item)
    expect(onSelect).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Knowledge Base'))
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(item, item.routeKey)
  })
})
