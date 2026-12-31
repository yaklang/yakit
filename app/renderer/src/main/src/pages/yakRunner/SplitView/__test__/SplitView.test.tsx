import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SplitView } from '../SplitView'

const elements = [{ element: <div>上栏</div> }, { element: <input aria-label="下栏" /> }]

const CollapsibleSplit = ({ firstPaneCollapsedHeight }: { firstPaneCollapsedHeight?: number }) => {
  const [hidden, setHidden] = useState(false)
  return (
    <SplitView
      isVertical
      firstPaneCollapsedHeight={firstPaneCollapsedHeight}
      isLastHidden={hidden}
      lastPaneToggle={{ expandLabel: '展开', collapseLabel: '收起', onChange: setHidden }}
      elements={elements}
      sashClassName="test-sash"
      defaultSizes={[240, undefined]}
    />
  )
}

describe('SplitView 下栏折叠', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 801, 601))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('拖动后收起隐藏分隔线，展开恢复拖动高度和下栏内容', () => {
    const { container } = render(<CollapsibleSplit />)
    const wrapper = container.querySelector('[data-split-view-id]')!
    const upper = screen.getByText('上栏').parentElement!
    const lower = screen.getByRole('textbox')
    fireEvent.change(lower, { target: { value: '保留输入' } })
    expect(upper.style.height).toBe('240px')
    fireEvent.mouseDown(container.querySelector('.test-sash')!, { clientY: 240 })
    fireEvent.mouseMove(wrapper, { clientY: 300 })
    fireEvent.mouseUp(document)
    expect(upper.style.height).toBe('300px')
    const button = screen.getByRole('button', { name: '收起' })
    expect(button.style.top).toBe('300px')
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(container.querySelector('.test-sash')).toBeNull()
    expect(lower).not.toBeVisible()
    expect(upper.style.height).toBe('calc(100% - 36px)')
    fireEvent.click(screen.getByRole('button', { name: '展开' }))
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(upper.style.height).toBe('300px')
    expect(container.querySelector<HTMLElement>('.test-sash')?.style.top).toBe('300px')
    expect(screen.getByRole('textbox')).toHaveValue('保留输入')
  })

  it('上栏折叠时分隔线不可拖动，展开恢复上次拖动高度', () => {
    const { container, rerender } = render(<CollapsibleSplit />)
    const wrapper = container.querySelector('[data-split-view-id]')!
    const upper = screen.getByText('上栏').parentElement!
    const divider = container.querySelector<HTMLElement>('.test-sash')!
    const drag = (from: number, to: number) => {
      fireEvent.mouseDown(divider, { clientY: from })
      fireEvent.mouseMove(wrapper, { clientY: to })
      fireEvent.mouseUp(document)
    }
    drag(240, 300)
    rerender(<CollapsibleSplit firstPaneCollapsedHeight={44} />)
    expect(upper.style.height).toBe('44px')
    expect(divider.style.top).toBe('44px')
    drag(44, 120)
    rerender(<CollapsibleSplit />)
    expect(upper.style.height).toBe('300px')
    expect(divider.style.top).toBe('300px')
  })

  it('收起时容器变高，重新展开按原分栏比例恢复', () => {
    let resize!: (height: number) => void
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private callback: ResizeObserverCallback) {}
        observe(target: Element) {
          resize = (height) =>
            this.callback(
              [{ target, contentRect: new DOMRect(0, 0, 801, height) } as ResizeObserverEntry],
              this as ResizeObserver,
            )
        }
        unobserve() {}
        disconnect() {}
      },
    )
    render(<CollapsibleSplit />)
    fireEvent.click(screen.getByRole('button', { name: '收起' }))
    act(() => resize(801))
    const button = screen.getByRole('button', { name: '展开' })
    expect(button.style.top).toBe('')
    fireEvent.click(button)
    expect(screen.getByText('上栏').parentElement!.style.height).toBe('320px')
    expect(button.style.top).toBe('320px')
  })

  it.each([true, false])('未配置按钮时保留原有隐藏行为，isVertical=%s', (isVertical) => {
    const { container } = render(<SplitView isVertical={isVertical} elements={elements} isLastHidden />)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('上栏').parentElement!.style[isVertical ? 'height' : 'width']).toBe('100%')
    expect(container.querySelector('input')).not.toBeVisible()
  })

  it.each([
    { layout: '横向两栏', isVertical: false, panes: elements },
    { layout: '纵向三栏', isVertical: true, panes: [elements[0], { element: <div>中栏</div> }, elements[1]] },
  ])('$layout 忽略 lastPaneToggle 并保留原有隐藏行为', async ({ isVertical, panes }) => {
    const props = {
      isVertical,
      elements: panes,
      lastPaneToggle: { expandLabel: '展开', collapseLabel: '收起', onChange: vi.fn() },
    }
    const { rerender } = render(<SplitView {...props} isLastHidden={false} />)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByLabelText('下栏')).toBeVisible()

    rerender(<SplitView {...props} isLastHidden />)
    await waitFor(() => expect(screen.getByLabelText('下栏')).not.toBeVisible())
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('上栏').parentElement!.style[isVertical ? 'height' : 'width']).toBe('100%')
    if (panes.length === 3) expect(screen.getByText('中栏')).toBeVisible()
  })
})
