import { act, renderHook } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ReportPreviewStateProvider } from '../previewState'
import { useReportChartState } from '../useReportChartState'

describe('图表预览状态', () => {
  it('重建图表恢复图例选择并释放旧监听，不缓存旧实例', () => {
    const wrapper = ({ children }: PropsWithChildren) => (
      <ReportPreviewStateProvider revision="a">{children}</ReportPreviewStateProvider>
    )
    const { result } = renderHook(useReportChartState, { wrapper })
    const oldChart = {
      on: vi.fn(),
      off: vi.fn(),
      setOption: vi.fn(),
      getOption: () => ({ legend: [{ selected: { 高危: false } }] }),
    }
    const release = result.current(oldChart as any)
    act(() => oldChart.on.mock.calls[0][1]())
    release()
    expect(oldChart.off).toHaveBeenCalledWith('legendselectchanged', oldChart.on.mock.calls[0][1])
    const newChart = { ...oldChart, on: vi.fn(), setOption: vi.fn() }
    result.current(newChart as any)
    expect(newChart.setOption).toHaveBeenCalledWith({ legend: [{ selected: { 高危: false } }] })
  })
})
