import type React from 'react'
import { useMemo } from 'react'
import { Bar, Column } from '@ant-design/charts'
import type { BarConfig, ColumnConfig } from '@ant-design/charts'
import { YakitEmpty } from '@/components/yakitUI/YakitEmpty/YakitEmpty'
import { useTheme } from '@/hook/useTheme'
import { getCssVar } from '@/utils/tool'
import type { GraphProps } from './base'
import { readReportChartColors } from './reportChartColors'

const finiteNumber = (value: unknown) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

const shortenedLabel = (value: unknown) => {
  const label = String(value ?? '')
  return label.length > 10 ? label.slice(0, 10) + '…' : label
}

export const BarGraph: React.FC<GraphProps> = (graph) => {
  const { theme } = useTheme()
  const { data = [], color = [], height = 400, direction = true, width } = graph
  const barData = useMemo(
    () => data.map((item) => ({ name: String(item.key ?? ''), value: finiteNumber(item.value) })),
    [data],
  )
  const textColor = getCssVar('--Colors-Use-Neutral-Text-1-Title')
  const helpColor = getCssVar('--Colors-Use-Neutral-Text-4-Help-text')
  const borderColor = getCssVar('--Colors-Use-Neutral-Border')
  const primaryColor = readReportChartColors().primary
  const palette = color.length ? color : [primaryColor]
  const categoryAxis = {
    title: false,
    labelFill: helpColor,
    labelFillOpacity: 1,
    labelOpacity: 1,
    labelFormatter: shortenedLabel,
    lineStroke: borderColor,
    tickStroke: borderColor,
  }
  const valueAxis = {
    title: false,
    labelFill: helpColor,
    labelFillOpacity: 1,
    labelOpacity: 1,
    lineStroke: borderColor,
    gridStroke: borderColor,
  }

  if (!barData.length) {
    return (
      <div
        data-type="echarts-box"
        data-echart-type="vertical-bar"
        style={{
          width: width ?? '100%',
          maxWidth: width === undefined ? 760 : undefined,
          height,
          marginInline: 'auto',
        }}
      >
        <YakitEmpty imageStyle={{ width: 80, height: 80, margin: '0 auto' }} />
      </div>
    )
  }

  // Bar 与 Column 在 2.x 都以分类字段作为 xField、数值字段作为 yField，由图表类型决定是否转置。
  const config: BarConfig | ColumnConfig = {
    data: barData,
    xField: 'name',
    yField: 'value',
    colorField: 'name',
    scale: { color: { domain: barData.map((item) => item.name), range: palette } },
    theme: { type: theme },
    height,
    width: typeof width === 'number' ? width : undefined,
    autoFit: typeof width !== 'number',
    paddingTop: 24,
    paddingRight: 42,
    paddingBottom: direction ? 44 : 64,
    paddingLeft: 32,
    legend: false,
    axis: { x: categoryAxis, y: valueAxis },
    label: {
      text: 'value',
      position: direction ? 'right' : 'top',
      dx: direction ? 8 : 0,
      dy: direction ? 0 : -8,
      textAlign: direction ? 'left' : 'center',
      textBaseline: direction ? 'middle' : 'bottom',
      fill: textColor,
      fillOpacity: 1,
    },
    tooltip: {
      title: (datum: any) => datum.name,
      items: [(datum: any) => ({ name: datum.name, value: String(datum.value) })],
    },
    // 默认高亮会绘制覆盖整块绘图区的灰色背景，报告浏览只保留 tooltip。
    interaction: { tooltip: { shared: false }, elementHighlight: false },
  }
  const Chart = direction ? Bar : Column

  return (
    <div
      data-type="echarts-box"
      data-echart-type="vertical-bar"
      style={{ width: width ?? '100%', maxWidth: width === undefined ? 760 : undefined, height, marginInline: 'auto' }}
    >
      <Chart {...(config as any)} />
    </div>
  )
}
