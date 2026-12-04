import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LogoOutlined, MessageCircleTextOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitRoute } from '@/enums/yakitRoute'
import type { PageCache } from '../MainOperatorContentType'
import MemfitTabItem from '../MemfitTabItem/MemfitTabItem'
import tabStyles from '../MainOperatorContent.module.scss'

let language = 'en'
const translate = (key: string) => {
  if (key === 'knowledge') return language === 'en' ? 'Knowledge Base' : '知识库'
  return key
}
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: translate, i18nRefresh: language }),
}))
vi.mock('../MainOperatorContent.module.scss', () => ({ default: { 'toolTip-overlay': 'shared-tab-tooltip' } }))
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

  it('切换语言时刷新已缓存的页签标题', () => {
    const { rerender, props } = setup(true)
    expect(screen.getByText('Knowledge Base')).toBeInTheDocument()
    language = 'zh'
    rerender(<MemfitTabItem {...props} />)
    expect(screen.getByText('知识库')).toBeInTheDocument()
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
