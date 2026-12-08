import { useCallback, useRef } from 'react'
import type { ECharts } from 'echarts'
import { useReportPreviewState } from './previewState'

type ChartSelection = { legend?: { selected: Record<string, boolean> }[] }

export const useReportChartState = () => {
  const [selection, setSelection] = useReportPreviewState<ChartSelection>('chart-selection', {})
  const current = useRef(selection)
  current.current = selection
  return useCallback(
    (chart: ECharts) => {
      // 只缓存用户图例选择，不保留画布或实例；主题、尺寸变化后也恢复同一份轻量状态。
      if (current.current.legend) chart.setOption(current.current)
      const onLegendChange = () => {
        const option = chart.getOption()
        const legend = (option.legend as { selected: Record<string, boolean> }[] | undefined)?.map((entry) => ({
          selected: { ...entry.selected },
        }))
        setSelection({ legend })
      }
      chart.on('legendselectchanged', onLegendChange)
      return () => chart.off('legendselectchanged', onLegendChange)
    },
    [setSelection],
  )
}
