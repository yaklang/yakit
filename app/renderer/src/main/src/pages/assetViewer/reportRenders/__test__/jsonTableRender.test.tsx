import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FoldTable, JSONTableRender, ReportMergeTable, RiskTable } from '../jsonTableRender'
import { ReportPreviewScope, ReportPreviewStateProvider } from '../previewState'

const virtualRenderLengths = vi.hoisted(() => [] as number[])

vi.mock('@/components/TableVirtualResize/TableVirtualResize', () => ({
  TableVirtualResize: ({ data, columns, renderKey, scrollToIndex, containerClassName }: any) => {
    virtualRenderLengths.push(data.length)
    return (
      <div
        className={containerClassName}
        data-table-virtual-scroll="true"
        data-testid="virtual-table"
        data-total-rows={data.length}
        data-scroll-to-index={scrollToIndex}
      >
        <div data-testid="horizontal-scroll-area" />
        <div>
          {columns.map((column) => (
            <React.Fragment key={column.dataKey}>
              {column.title}
              {column.beforeIconExtra}
            </React.Fragment>
          ))}
        </div>
        {renderKey === '_index' && <span>{JSON.stringify(data)}</span>}
        {data.slice(0, renderKey === '_index' ? data.length : 20).map((row) => (
          <div key={row.key ?? row._index} data-testid="virtual-row">
            {columns.map((column) => (
              <React.Fragment key={column.dataKey}>
                {column.render?.(row[column.dataKey], row, row.key) ?? row[column.dataKey]}
              </React.Fragment>
            ))}
          </div>
        ))}
      </div>
    )
  },
}))

const rows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    目标: { sort: 1, value: '重复目标' },
    详情: { sort: 2, value: `row-${index}` },
  }))

const MountHarness: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [visible, setVisible] = React.useState(true)
  return (
    <ReportPreviewStateProvider revision="report-1">
      <button onClick={() => setVisible(false)}>卸载</button>
      <button onClick={() => setVisible(true)}>恢复</button>
      <ReportPreviewScope id="table">{visible && children}</ReportPreviewScope>
    </ReportPreviewStateProvider>
  )
}

beforeEach(() => {
  virtualRenderLengths.length = 0
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  const getComputedStyle = window.getComputedStyle.bind(window)
  // jsdom 不实现伪元素布局，保留真实元素样式读取供表格测量滚动条。
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element))
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() })),
  )
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('report preview tables', () => {
  it.each([FoldTable, RiskTable, ReportMergeTable])(
    '短表隐藏占位，内容溢出或缩回时重新判断并释放监听：%p',
    (Component) => {
      const observers: { callback: () => void; targets: Element[]; disconnect: () => void }[] = []
      vi.stubGlobal(
        'ResizeObserver',
        class {
          entry: (typeof observers)[number]
          constructor(callback: () => void) {
            this.entry = { callback, targets: [], disconnect: vi.fn() }
            observers.push(this.entry)
          }
          observe(target: Element) {
            this.entry.targets.push(target)
          }
          unobserve() {}
          disconnect() {
            this.entry.disconnect()
          }
        },
      )
      const view = render(<Component data={{ type: 'test', data: rows(2) }} />)
      const body = view.container.querySelector<HTMLElement>('.ant-table-body')!
      const wrapper = body.closest('[data-report-scrollable]')!
      const observer = observers.find((entry) => entry.targets.includes(body))!
      Object.defineProperty(body, 'clientHeight', { configurable: true, value: 100 })
      Object.defineProperty(body, 'scrollHeight', { configurable: true, value: 100 })
      act(() => observer.callback())
      expect(wrapper).toHaveAttribute('data-report-scrollable', 'false')
      Object.defineProperty(body, 'scrollHeight', { configurable: true, value: 500 })
      act(() => observer.callback())
      expect(wrapper).toHaveAttribute('data-report-scrollable', 'true')
      Object.defineProperty(body, 'scrollHeight', { configurable: true, value: 100 })
      act(() => observer.callback())
      expect(wrapper).toHaveAttribute('data-report-scrollable', 'false')
      view.unmount()
      expect(observer.disconnect).toHaveBeenCalledTimes(1)
    },
  )

  it('bounds virtual table height without truncating rows and shrinks for short reports', () => {
    const item = (count: number) => ({
      type: 'json-table',
      content: JSON.stringify({
        header: ['详情'],
        data: Array.from({ length: count }, (_, i) => [`row-${i}`]),
      }),
    })
    const { rerender } = render(<JSONTableRender item={item(65)} />)
    expect(virtualRenderLengths[0]).toBe(65)
    expect(screen.getByTestId('virtual-table').parentElement).toHaveStyle({ height: '400px' })
    expect(screen.getByTestId('virtual-table')).toHaveTextContent('row-64')
    rerender(<JSONTableRender item={item(2)} />)
    const height = Number.parseFloat(screen.getByTestId('virtual-table').parentElement!.style.height)
    expect(height).toBeGreaterThan(56)
    expect(height).toBeLessThan(400)
    rerender(<JSONTableRender item={item(0)} />)
    expect(screen.getByTestId('virtual-table')).toHaveTextContent('[]')
    rerender(<JSONTableRender item={{ type: 'json-table', content: 'invalid-json' }} />)
    expect(screen.getByTestId('virtual-table')).toHaveAttribute('data-total-rows', '0')
  })

  it.each([FoldTable, RiskTable])('keeps unique row identities and refreshes report data', (Component) => {
    const error = vi.spyOn(console, 'error')
    const { container, rerender } = render(
      <React.StrictMode>
        <Component data={{ type: 'test', data: rows(30) }} />
      </React.StrictMode>,
    )
    const keys = [...container.querySelectorAll('tr[data-row-key]')].map((row) => row.getAttribute('data-row-key'))
    expect(keys).toHaveLength(30)
    expect(new Set(keys).size).toBe(30)
    expect(container.querySelector('.ant-table-body')).toHaveStyle({ maxHeight: '360px', overflowY: 'scroll' })
    expect(screen.getByText('row-29')).toBeInTheDocument()
    expect(error.mock.calls.flat().join(' ')).not.toMatch(/unique.*key|same key/)
    rerender(
      <React.StrictMode>
        <Component data={{ type: 'test', data: rows(1) }} />
      </React.StrictMode>,
    )
    expect(container.querySelectorAll('tr[data-row-key]')).toHaveLength(1)
  })

  it.each([FoldTable, RiskTable])('virtualizes large %p datasets without dropping source rows', (Component) => {
    const { container } = render(<Component data={{ type: 'test', data: rows(80) }} />)
    expect(screen.getByTestId('virtual-table')).toHaveAttribute('data-total-rows', '80')
    expect(screen.getAllByTestId('virtual-row')).toHaveLength(20)
    expect(container.querySelectorAll('tr[data-row-key]')).toHaveLength(0)
    expect(screen.getByText('row-19')).toBeInTheDocument()
    expect(screen.queryByText('row-79')).not.toBeInTheDocument()
  })

  it('keeps a large fold table collapsible while using virtual rows', () => {
    const { container } = render(<FoldTable data={{ type: 'test', data: rows(80) }} />)
    fireEvent.click(screen.getByLabelText('收起表格'))
    expect(screen.queryByTestId('virtual-table')).not.toBeInTheDocument()
    expect(container.querySelectorAll('tr[data-row-key]')).toHaveLength(0)
    fireEvent.click(screen.getAllByText('目标')[0])
    expect(screen.getByTestId('virtual-table')).toHaveAttribute('data-total-rows', '80')
  })

  it.each([
    ['ordinary', <RiskTable data={{ type: 'test', data: rows(80) }} />],
    [
      'json',
      <JSONTableRender
        item={{
          type: 'json-table',
          content: JSON.stringify({ header: ['详情'], data: rows(80).map((_, index) => [`row-${index}`]) }),
        }}
      />,
    ],
  ])('restores the %s virtual table position after remounting', (_name, table) => {
    render(<MountHarness>{table}</MountHarness>)
    const viewport = screen.getByTestId('virtual-table')
    viewport.scrollTop = 196
    fireEvent.scroll(viewport)
    const horizontalArea = screen.getByTestId('horizontal-scroll-area')
    horizontalArea.scrollTop = 0
    fireEvent.scroll(horizontalArea)
    fireEvent.click(screen.getByText('卸载'))
    fireEvent.click(screen.getByText('恢复'))
    expect(screen.getByTestId('virtual-table')).toHaveAttribute('data-scroll-to-index', '7')
  })

  it('collapses and expands without duplicating rows', () => {
    const { container } = render(<FoldTable data={{ type: 'test', data: rows(2) }} />)
    fireEvent.click(screen.getAllByText('目标')[0])
    expect(container.querySelectorAll('tr[data-row-key]')).toHaveLength(0)
    fireEvent.click(screen.getAllByText('目标')[0])
    expect(container.querySelectorAll('tr[data-row-key]')).toHaveLength(2)
  })

  it('preserves grouped cells and zero values without deprecated render props', () => {
    const error = vi.spyOn(console, 'error')
    const row = (host: string, value: number) => ({ 主机: { sort: 1, value: host }, 数值: { sort: 2, value } })
    const { container } = render(<ReportMergeTable data={{ data: [row('a', 0), row('b', 2), row('a', 3)] }} />)
    expect(screen.getByText('a').closest('td')).toHaveAttribute('rowspan', '2')
    expect(screen.getByText('0')).toBeInTheDocument()
    expect(container.querySelectorAll('tr[data-row-key]')).toHaveLength(3)
    expect(error.mock.calls.flat().join(' ')).not.toMatch(/deprecated|unique.*key/)
    expect(container.querySelector('.ant-table-body')).toHaveStyle({ maxHeight: '360px' })
  })

  it('pages merged rows only at group boundaries and keeps every row reachable', () => {
    const row = (host: string, value: number) => ({ 主机: { sort: 1, value: host }, 数值: { sort: 2, value } })
    const data = [
      ...Array.from({ length: 60 }, (_, index) => row('a', index)),
      ...Array.from({ length: 60 }, (_, index) => row('b', index + 60)),
    ]
    const { container } = render(<ReportMergeTable data={{ data }} />)
    expect(container.querySelectorAll('tr[data-row-key]')).toHaveLength(60)
    expect(screen.getByText('a').closest('td')).toHaveAttribute('rowspan', '60')
    fireEvent.click(screen.getByTitle('2'))
    expect(container.querySelectorAll('tr[data-row-key]')).toHaveLength(60)
    expect(screen.getByText('b').closest('td')).toHaveAttribute('rowspan', '60')
    expect(screen.getByText('119')).toBeInTheDocument()
  })

  it('restores a merged table scroll position after remounting', () => {
    const row = (host: string, value: number) => ({ 主机: { sort: 1, value: host }, 数值: { sort: 2, value } })
    render(
      <MountHarness>
        <ReportMergeTable data={{ data: Array.from({ length: 20 }, (_, index) => row('a', index)) }} />
      </MountHarness>,
    )
    const body = document.querySelector<HTMLElement>('.ant-table-body')!
    body.scrollTop = 120
    fireEvent.scroll(body)
    fireEvent.click(screen.getByText('卸载'))
    fireEvent.click(screen.getByText('恢复'))
    expect(document.querySelector<HTMLElement>('.ant-table-body')).toHaveProperty('scrollTop', 120)
  })

  it('exposes complete virtual cell content through a tooltip', async () => {
    const longValue = `long-${'content-'.repeat(20)}`
    const data = rows(80)
    data[0].详情.value = longValue
    render(<RiskTable data={{ type: 'test', data }} />)
    fireEvent.mouseOver(screen.getByText(longValue))
    expect(await screen.findByRole('tooltip')).toHaveTextContent(longValue)
  })
})
