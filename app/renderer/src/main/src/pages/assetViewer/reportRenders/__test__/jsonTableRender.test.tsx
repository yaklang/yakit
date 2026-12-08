import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FoldTable, JSONTableRender, ReportMergeTable, RiskTable } from '../jsonTableRender'

vi.mock('@/components/TableVirtualResize/TableVirtualResize', () => ({
  TableVirtualResize: ({ data }: any) => <div data-testid="virtual-table">{JSON.stringify(data)}</div>,
}))

const rows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    目标: { sort: 1, value: '重复目标' },
    详情: { sort: 2, value: `row-${index}` },
  }))

beforeEach(() => {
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
  it('bounds virtual table height without truncating rows and shrinks for short reports', () => {
    const item = (count: number) => ({
      type: 'json-table',
      content: JSON.stringify({
        header: ['详情'],
        data: Array.from({ length: count }, (_, i) => [`row-${i}`]),
      }),
    })
    const { rerender } = render(<JSONTableRender item={item(65)} />)
    expect(screen.getByTestId('virtual-table').parentElement).toHaveStyle({ height: '400px' })
    expect(screen.getByTestId('virtual-table')).toHaveTextContent('row-64')
    rerender(<JSONTableRender item={item(2)} />)
    const height = Number.parseFloat(screen.getByTestId('virtual-table').parentElement!.style.height)
    expect(height).toBeGreaterThan(56)
    expect(height).toBeLessThan(400)
    rerender(<JSONTableRender item={item(0)} />)
    expect(screen.getByTestId('virtual-table')).toHaveTextContent('[]')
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
})
