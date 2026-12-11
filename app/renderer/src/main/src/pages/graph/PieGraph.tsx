import type React from 'react'
import { useMemo, useRef } from 'react'
import { useSize } from 'ahooks'
import { Pie } from '@ant-design/charts'
import type { PieConfig } from '@ant-design/charts'
import { YakitEmpty } from '@/components/yakitUI/YakitEmpty/YakitEmpty'
import type { GraphProps } from './base'
import { getPieColorScale } from './pieColors'
import { useTheme } from '@/hook/useTheme'
import { getCssVar } from '@/utils/tool'

export interface PieGraphProps extends GraphProps {
  hideLabel?: boolean
  onClick?: (node: string) => any
}

export const PieGraph: React.FC<PieGraphProps> = (graph) => {
  const { color, data = [], height = 400, hideLabel, onClick, width = '100%' } = graph
  const { theme } = useTheme()
  const containerRef = useRef<HTMLDivElement>(null)
  const size = useSize(containerRef)
  const compact = (size?.width ?? (typeof width === 'number' ? width : 760)) < 480
  const textColor = getCssVar('--Colors-Use-Neutral-Text-1-Title') || (theme === 'dark' ? '#c4c9d1' : '#252a32')
  const containerStyle = { width, height, maxWidth: graph.width === undefined ? 760 : '100%', marginInline: 'auto' }
  const onClickRef = useRef(onClick)
  onClickRef.current = onClick

  const pieData = useMemo(
    () =>
      data.map((item) => ({
        name: String(item.key ?? ''),
        value: Number.isFinite(Number(item.value)) ? Math.max(0, Number(item.value)) : 0,
      })),
    [data],
  )
  const total = useMemo(() => pieData.reduce((acc, item) => acc + item.value, 0), [pieData])
  const colorScale = useMemo(
    () =>
      getPieColorScale(
        pieData.map((item) => item.name),
        color,
      ),
    [color, pieData],
  )

  if (total <= 0) {
    // 全零数据没有有效角度，直接展示空状态，避免图表库生成看似有占比的扇区。
    return (
      <div
        ref={containerRef}
        data-type="echarts-box"
        data-echart-type="hollow-pie"
        style={{ ...containerStyle, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <YakitEmpty imageStyle={{ width: 80, height: 80, margin: '0 auto' }} />
      </div>
    )
  }

  const config: PieConfig = {
    data: pieData,
    angleField: 'value',
    colorField: 'name',
    // @ant-design/charts 2.x 使用 G2 v5 的 scale.color 配置分类色板。
    scale: { color: { domain: colorScale.domain, range: colorScale.range } },
    style: { stroke: '#fff', lineWidth: 1 },
    theme: { type: theme },
    radius: compact ? 0.6 : 0.8,
    padding: 24,
    height,
    width: typeof width === 'number' ? width : undefined,
    autoFit: true,
    legend: false,
    label: hideLabel
      ? false
      : {
          position: 'outside',
          offset: 8,
          fill: textColor,
          fillOpacity: 1,
          // 窄窗缩短标签并分行显示占比，完整名称保留在提示框内。
          // G2 v5 通过 label.text 取数据；旧 formatter 在实际渲染时拿不到 datum。
          text: (datum: any) => {
            const name = String(datum?.name ?? '')
            const limit = compact ? 6 : 14
            return `${name.length > limit ? name.slice(0, limit) + '…' : name}\n${(((Number(datum?.value) || 0) / total) * 100).toFixed(2)}%`
          },
        },
    tooltip: {
      title: (datum: any) => datum.name,
      items: [
        (datum: any) => ({
          name: datum.name,
          value: String(datum.value),
        }),
      ],
    },
    onReady: (chart) => {
      chart.on('element:click', (event: any) => {
        const name = event?.data?.data?.name
        if (name) {
          onClickRef.current?.(name)
        }
      })
    },
  }

  return (
    <div ref={containerRef} data-type="echarts-box" data-echart-type="hollow-pie" style={containerStyle}>
      <Pie {...config} />
    </div>
  )
}
