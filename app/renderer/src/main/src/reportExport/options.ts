import type { EChartsOption } from 'echarts'
import { getPieColorScale } from '../pages/graph/pieColors'
import { resolveReportChartColors, type ReportChartColors } from '../pages/graph/reportChartColors'

export interface ReportItem {
  type: string
  content: string
  direction?: boolean
}

export interface ChartSpec {
  option: EChartsOption
  width: number
  height: number
}

const COLORS = {
  text: '#252a32',
  help: '#697386',
  border: '#e1e5eb',
}

const baseCartesian = (title = ''): EChartsOption => ({
  animation: false,
  backgroundColor: '#fff',
  title: { text: title, left: 'center', textStyle: { color: COLORS.text, fontSize: 16 } },
  tooltip: { show: false },
  grid: { left: 56, right: 30, top: title ? 62 : 30, bottom: 58, containLabel: true },
  xAxis: {
    type: 'category',
    axisLabel: { color: COLORS.help, interval: 0 },
    axisLine: { lineStyle: { color: COLORS.border } },
  },
  yAxis: {
    type: 'value',
    axisLabel: { color: COLORS.help },
    splitLine: { lineStyle: { color: COLORS.border } },
  },
})

const parseJSON = (raw: string) => {
  const value = JSON.parse(raw)
  return typeof value === 'string' ? JSON.parse(value) : value
}

const toFinite = (value: unknown) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

const buildBasicPie = (content: unknown): ChartSpec => {
  const data = Array.isArray(content) ? content : []
  // 与页面预览一致：负值不参与角度，先归零再计算总量和扇区。
  const values = data.map((item) => Math.max(0, toFinite(item?.value)))
  const total = values.reduce((sum, value) => sum + value, 0)
  const hasTotal = total > 0
  const names = data.map((item) => String(item?.key ?? ''))
  // 与页面预览共用分类色板，使相同分类在预览和 Word 图片中保持同色。
  const colorScale = getPieColorScale(names)
  return {
    width: 700,
    height: 430,
    option: {
      animation: false,
      backgroundColor: '#fff',
      color: colorScale.range,
      tooltip: { show: false },
      graphic: hasTotal
        ? undefined
        : {
            type: 'text',
            left: 'center',
            top: 'middle',
            style: { text: '暂无有效数据', fill: COLORS.help, fontSize: 16 },
          },
      series: [
        {
          type: 'pie',
          radius: '62%',
          // 全零数据不绘制误导性的等分圆，改由 graphic 给出明确提示。
          stillShowZeroSum: false,
          itemStyle: { borderColor: '#fff', borderWidth: 1 },
          data: values.map((value, index) => ({
            name: names[index],
            value,
            itemStyle: { color: colorScale.colorByName.get(names[index]) },
          })),
          label: {
            show: hasTotal,
            color: COLORS.text,
            overflow: 'break',
            formatter: (params: any) =>
              `${
                String(params.name)
                  .match(/.{1,12}/g)
                  ?.join('\n') || ''
              }\n${(hasTotal ? (toFinite(params.value) / total) * 100 : 0).toFixed(2)}%`,
          },
          labelLine: { show: hasTotal },
        },
      ],
    },
  }
}

const buildBasicBar = (content: unknown, direction: boolean, colors: ReportChartColors): ChartSpec => {
  const data = Array.isArray(content) ? content : []
  const categories = data.map((item) => String(item?.key ?? ''))
  const values = data.map((item) => toFinite(item?.value))
  const option = baseCartesian('') as any
  if (direction) {
    option.xAxis = {
      type: 'value',
      axisLabel: { color: COLORS.help },
      splitLine: { lineStyle: { color: COLORS.border } },
    }
    option.yAxis = { type: 'category', data: categories, axisLabel: { color: COLORS.help } }
  } else {
    option.xAxis.data = categories
  }
  option.series = [
    {
      type: 'bar',
      data: values,
      itemStyle: { color: colors.primary },
      label: { show: true, position: direction ? 'right' : 'top', color: COLORS.text },
    },
  ]
  return { option, width: 760, height: Math.max(420, categories.length * (direction ? 42 : 24)) }
}

const buildVerticalBar = (content: any, colors: ReportChartColors): ChartSpec => {
  const option = baseCartesian(content?.title || content?.name_verbose || content?.name || '') as any
  let names = Array.isArray(content?.name) ? content.name.map(String) : []
  let values = Array.isArray(content?.value) ? content.value.map((item) => toFinite(item?.value ?? item)) : []
  if (content?.type === 'bar-graph' && Array.isArray(content.data)) {
    names = content.data.map((item) => String(item?.name ?? ''))
    values = content.data.map((item) => toFinite(item?.value))
  }
  if (content?.type_verbose === '通用KV') {
    const rows = Array.isArray(content.data) ? content.data : []
    const rowMap = new Map(rows.map((item) => [String(item?.key_verbose || item?.key || ''), toFinite(item?.value)]))
    names = content.complexity_group
      ? String(content.complexity_group)
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : [...rowMap.keys()]
    values = names.map((name) => rowMap.get(name) || 0)
  }
  option.xAxis.data = names
  // 报告显式色板优先，未配置时使用导出开始时捕获的主题色；白底文字颜色独立保留。
  const explicitColors = (Array.isArray(content?.color) ? content.color : [content?.color]).filter(
    (color): color is string => typeof color === 'string' && color.trim().length > 0,
  )
  const palette = explicitColors.length ? explicitColors : [colors.primary]
  const seriesData =
    palette.length > 1
      ? values.map((value, index) => ({ value, itemStyle: { color: palette[index % palette.length] } }))
      : values
  option.series = [
    {
      type: 'bar',
      data: seriesData,
      itemStyle: { color: palette[0] },
      label: { show: true, position: 'top', color: COLORS.text },
    },
  ]
  return { option, width: Math.max(760, names.length * 72), height: 440 }
}

const buildHollowPie = (content: any): ChartSpec => {
  const source = Array.isArray(content?.data) ? content.data : []
  const center = source.find((item) => item?.direction === 'center') || { name: '总数', value: 0 }
  const data = source.filter((item) => item?.direction !== 'center' && toFinite(item?.value) !== 0)
  return {
    width: 760,
    height: 440,
    option: {
      animation: false,
      backgroundColor: '#fff',
      title: {
        text: String(center?.name ?? ''),
        subtext: String(center?.value ?? 0),
        left: '34%',
        top: '42%',
        textAlign: 'center',
      },
      graphic: [
        { type: 'text', left: 'center', top: 12, style: { text: content?.title || '', fontSize: 18, fontWeight: 600 } },
      ],
      legend: { type: 'scroll', orient: 'vertical', right: 24, top: 'middle' },
      series: [
        {
          type: 'pie',
          radius: ['34%', '62%'],
          center: ['35%', '52%'],
          data: data.map((item) => ({
            name: String(item?.name ?? ''),
            value: toFinite(item?.value),
            itemStyle: { color: item?.color },
          })),
          label: { color: COLORS.text, formatter: '{b}: {c}' },
        },
      ],
    },
  }
}

const buildMultiPie = (content: any): ChartSpec => {
  const rows = Array.isArray(content?.data) ? content.data.slice(0, 3) : []
  const sizes = [118, 197, 270]
  const heights = [0.65, 1.1, 1.5]
  const colors = ['rgba(30,136,207,.7)', 'rgba(30,136,207,.5)', 'rgba(30,136,207,.3)']
  return {
    width: 760,
    height: 440,
    option: {
      animation: false,
      backgroundColor: '#fff',
      title: { text: content?.name_verbose || content?.name || '', left: 'center' },
      tooltip: { show: false },
      grid: { top: 60, bottom: 50 },
      xAxis: { type: 'category', data: ['数据'], axisLabel: { color: COLORS.help } },
      yAxis: { type: 'value', min: 0, max: 3, axisLabel: { show: false } },
      series: rows.map((item, index) => ({
        type: 'scatter',
        name: item?.key_verbose || item?.key,
        symbolSize: sizes[index],
        itemStyle: { color: colors[index] },
        label: {
          show: true,
          position: 'right',
          formatter: `${item?.key_verbose || item?.key || ''}  ${item?.value ?? ''}`,
        },
        data: [[0, heights[index], toFinite(item?.value)]],
      })),
    },
  }
}

const buildNightingale = (content: any): ChartSpec => {
  const data = Array.isArray(content?.data) ? content.data : []
  let source = [...data]
  if (data.length >= 6 && data.filter((item) => item?.value === 1).length > data.length / 3) {
    let keep = true
    source = data.filter((item) => {
      if (item?.value > 1) return true
      keep = !keep
      return keep
    })
  }

  let center = ['50%', '50%']
  let radius: (number | string)[] = [50, 150]
  let startAngle: number | undefined
  let showLegend = true
  if (source.length < 6) {
    center = ['30%', '66%']
    source = source.concat(Array.from({ length: source.length * 3 }, () => ({ isHide: true })))
  } else if (source.length <= 12) {
    center = ['50%', '70%']
    startAngle = 180
    showLegend = false
    source = source.concat(Array.from({ length: source.length }, () => ({ isHide: true })))
  } else {
    radius = [40, 120]
    showLegend = false
    source = source.slice(0, 20)
  }

  const chartData = source
    .map((item) =>
      item?.isHide
        ? { value: 0, name: '', label: { show: false }, labelLine: { show: false } }
        : {
            name: String(item?.key_verbose ?? item?.key ?? item?.name ?? ''),
            value: toFinite(item?.value),
            content: String(item?.detail ?? '').replace(/\n+/g, '<br/>'),
          },
    )
    .sort((left, right) => right.value - left.value)

  return {
    width: 760,
    height: 480,
    option: {
      animation: false,
      backgroundColor: '#fff',
      title: { text: content?.name_verbose || content?.name || content?.title || '', left: 'center' },
      legend: { show: showLegend, bottom: 4 },
      series: [
        {
          type: 'pie',
          roseType: 'area',
          radius,
          center,
          ...(startAngle === undefined ? {} : { startAngle }),
          data: chartData,
          label: { color: COLORS.text, formatter: '{b}: {c}' },
        },
      ],
    },
  }
}

const buildYearCve = (content: any, chartColors: ReportChartColors): ChartSpec => {
  const rows = Array.isArray(content?.data) ? content.data : []
  const severities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
  const labels = { LOW: '低危', MEDIUM: '中危', HIGH: '高危', CRITICAL: '严重' }
  const colors = {
    LOW: chartColors.safe,
    MEDIUM: chartColors.medium,
    HIGH: chartColors.high,
    CRITICAL: chartColors.serious,
  }
  const option = baseCartesian(content?.name_verbose || content?.name || '') as any
  option.xAxis.data = rows.map((row) => String(row?.key_verbose || row?.key || ''))
  option.legend = { data: severities.map((severity) => labels[severity]), right: 10, top: 45 }
  option.series = severities.map((severity) => ({
    name: labels[severity],
    type: 'bar',
    stack: 'total',
    itemStyle: { color: colors[severity] },
    label: { show: true, color: COLORS.text },
    data: rows.map((row) => {
      const found = (Array.isArray(row?.data) ? row.data : []).find((entry) => entry?.key === severity)
      return found ? toFinite(found.value) : null
    }),
  }))
  return { option, width: Math.max(760, rows.length * 80), height: 460 }
}

const buildEChart = (content: any): ChartSpec => {
  const option = JSON.parse(JSON.stringify(content?.option || {})) as any
  option.animation = false
  option.backgroundColor = option.backgroundColor || '#fff'
  option.tooltip = { ...(option.tooltip || {}), show: false }
  if (content?.name === 'nightingale-rose' && option.series?.[0]) {
    option.series[0].label = {
      ...(option.series[0].label || {}),
      formatter: (params: any) => `${params.name}\n${toFinite(params.data?.realPercent).toFixed(2)}%`,
    }
  }
  return { option, width: content?.name === 'nightingale-rose' ? 760 : 900, height: 480 }
}

export const buildChartSpec = (item: ReportItem, chartColors?: Partial<ReportChartColors>): ChartSpec => {
  const colors = resolveReportChartColors(chartColors)
  // 顶层图表和 raw 图表的数据结构不同，在此收敛为资源页可直接渲染的 ECharts 配置。
  if (item.type === 'pie-graph') return buildBasicPie(parseJSON(item.content))
  if (item.type === 'bar-graph') {
    return buildBasicBar(parseJSON(item.content), item.direction !== false, colors)
  }
  if (item.type !== 'raw') throw new Error(`Unsupported chart item: ${item.type}`)
  const content = parseJSON(item.content)
  switch (content?.type) {
    case 'bar-graph':
    case 'general':
      return buildVerticalBar(content, colors)
    case 'pie-graph':
      return buildHollowPie(content)
    case 'multi-pie':
      return buildMultiPie(content)
    case 'nightingle-rose':
      return buildNightingale(content)
    case 'year-cve':
      return buildYearCve(content, colors)
    case 'e-chart':
      return buildEChart(content)
    default:
      throw new Error(`Unsupported raw chart type: ${content?.type || 'empty'}`)
  }
}
