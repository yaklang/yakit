import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ReportPreviewScope, ReportPreviewStateProvider, useReportPreviewState } from '../previewState'

const Counter = () => {
  const [value, setValue] = useReportPreviewState('expanded', 0)
  return <button onClick={() => setValue((previous) => previous + 1)}>{value}</button>
}

describe('报告预览状态', () => {
  it('离屏卸载后恢复状态，其他报告项隔离，报告版本变化时清空', () => {
    const tree = (id: string, visible: boolean, revision = 'report-a') => (
      <ReportPreviewStateProvider revision={revision}>
        <ReportPreviewScope id={id}>{visible && <Counter />}</ReportPreviewScope>
      </ReportPreviewStateProvider>
    )
    const view = render(tree('first', true))
    fireEvent.click(screen.getByRole('button'))
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('button')).toHaveTextContent('2')
    view.rerender(tree('first', false))
    view.rerender(tree('second', true))
    expect(screen.getByRole('button')).toHaveTextContent('0')
    view.rerender(tree('second', false))
    view.rerender(tree('first', true))
    expect(screen.getByRole('button')).toHaveTextContent('2')
    view.rerender(tree('first', true, 'report-b'))
    expect(screen.getByRole('button')).toHaveTextContent('0')
  })

  it('独立使用组件时保持普通状态行为', () => {
    render(<Counter />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('button')).toHaveTextContent('1')
  })
})
