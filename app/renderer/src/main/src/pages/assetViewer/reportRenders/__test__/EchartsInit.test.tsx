import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Ahooks from 'ahooks'
import { buildChartSpec } from '../../../../reportExport/options'
import { EchartsCard, EchartsOption, MultiPie, VerticalOptionBar } from '../EchartsInit'

const mocks = vi.hoisted(() => ({
  theme: 'light',
  colors: {
    '--Colors-Use-Neutral-Text-1-Title': '#111111',
    '--Colors-Use-Neutral-Text-4-Help-text': '#444444',
    '--Colors-Use-Basic-Background': '#ffffff',
    '--Colors-Use-Neutral-Border': '#dddddd',
  } as Record<string, string>,
  chart: {
    setOption: vi.fn(),
    dispose: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    getOption: vi.fn(() => ({ legend: [] })),
  },
}))

vi.mock('ahooks', async () => {
  const actual = await vi.importActual<typeof Ahooks>('ahooks')
  return { ...actual, useSize: () => ({ width: 600, height: 400 }) }
})
vi.mock('echarts', () => ({
  init: () => mocks.chart,
  graphic: { RadialGradient: class RadialGradient {} },
}))
vi.mock('@/hook/useTheme', () => ({ useTheme: () => ({ theme: mocks.theme }) }))
vi.mock('@/utils/tool', () => ({ getCssVar: (name: string) => mocks.colors[name] || '' }))

describe('报告图表主题和列表标识', () => {
  beforeEach(() => {
    mocks.theme = 'light'
    Object.assign(mocks.colors, {
      '--Colors-Use-Neutral-Text-1-Title': '#111111',
      '--Colors-Use-Neutral-Text-4-Help-text': '#444444',
      '--Colors-Use-Basic-Background': '#ffffff',
      '--Colors-Use-Neutral-Border': '#dddddd',
    })
    vi.clearAllMocks()
    document.documentElement.style.setProperty('--Colors-Use-Primary-Default', '#123456')
  })

  afterEach(cleanup)

  it('在线柱图与导出柱图使用相同主题色并优先保留显式颜色', () => {
    const content = { type: 'bar-graph', title: '风险', name: ['高危', '低危'], value: [2, 1] }
    const view = render(<VerticalOptionBar content={content} />)
    let previewOption = mocks.chart.setOption.mock.calls.at(-1)?.[0]
    let exportOption = buildChartSpec({ type: 'raw', content: JSON.stringify(content) }, { primary: '#123456' })
      .option as any
    expect(previewOption.series[0].itemStyle.color).toBe(exportOption.series[0].itemStyle.color)

    const explicitContent = { ...content, color: ['#111111', '#222222'] }
    view.rerender(<VerticalOptionBar content={explicitContent} />)
    previewOption = mocks.chart.setOption.mock.calls.at(-1)?.[0]
    exportOption = buildChartSpec({ type: 'raw', content: JSON.stringify(explicitContent) }, { primary: '#123456' })
      .option as any
    expect(previewOption.series[0].data).toEqual(exportOption.series[0].data)
  })

  it('同一预览位置的数据变化后使用新图表配置并释放旧实例', () => {
    const oldOption = { title: { text: '旧报告' }, tooltip: {}, series: [{ type: 'bar' as const, data: [1] }] }
    const newOption = { title: { text: '新报告' }, tooltip: {}, series: [{ type: 'bar' as const, data: [9] }] }
    const view = render(<EchartsOption content={{ type: 'e-chart', name: 'bar-graph', option: oldOption }} />)
    expect(mocks.chart.setOption.mock.calls.at(-1)?.[0].series[0].data).toEqual([1])
    view.rerender(<EchartsOption content={{ type: 'e-chart', name: 'bar-graph', option: newOption }} />)
    expect(mocks.chart.setOption.mock.calls.at(-1)?.[0]).toMatchObject({
      title: { text: '新报告' },
      series: [{ data: [9] }],
    })
    expect(mocks.chart.dispose).toHaveBeenCalledTimes(1)
    expect(oldOption.tooltip).toEqual({})
    expect(newOption.tooltip).toEqual({})
  })

  it('多层统计图跟随主题更新标题、标签和提示框颜色', () => {
    const content = {
      name: 'multi-pie',
      name_verbose: '多层统计',
      reason: '',
      type: 'multi-pie',
      type_verbose: '多层统计',
      data: [{ key: '内层', value: 12 }],
    }
    const view = render(<MultiPie content={content} />)
    let option = mocks.chart.setOption.mock.calls.at(-1)?.[0]
    expect(option.title).toMatchObject({ text: '多层统计', textStyle: { color: '#111111', fontWeight: 'bold' } })
    expect(option.series[0].label.color).toBe('#111111')
    expect(option.tooltip).toMatchObject({
      backgroundColor: '#ffffff',
      borderColor: '#dddddd',
      textStyle: { color: '#111111' },
    })

    mocks.theme = 'dark'
    Object.assign(mocks.colors, {
      '--Colors-Use-Neutral-Text-1-Title': '#f5f5f5',
      '--Colors-Use-Neutral-Text-4-Help-text': '#aaaaaa',
      '--Colors-Use-Basic-Background': '#171717',
      '--Colors-Use-Neutral-Border': '#555555',
    })
    view.rerender(<MultiPie content={content} />)
    option = mocks.chart.setOption.mock.calls.at(-1)?.[0]
    expect(option.title).toMatchObject({ text: '多层统计', textStyle: { color: '#f5f5f5' } })
    expect(option.series[0].label.color).toBe('#f5f5f5')
    expect(option.tooltip).toMatchObject({ backgroundColor: '#171717', textStyle: { color: '#f5f5f5' } })
    expect(mocks.chart.dispose).toHaveBeenCalledTimes(1)

    view.rerender(
      <MultiPie
        content={{
          ...content,
          name_verbose: '更新后的多层统计',
          data: [{ key: '更新层', value: 24 }],
        }}
      />,
    )
    option = mocks.chart.setOption.mock.calls.at(-1)?.[0]
    expect(option.title.text).toBe('更新后的多层统计')
    expect(option.series[0]).toMatchObject({
      name: '更新层',
      data: [{ name: '更新层', value: [1, expect.any(Number), 24] }],
    })
    expect(mocks.chart.dispose).toHaveBeenCalledTimes(2)

    view.unmount()
    expect(mocks.chart.dispose).toHaveBeenCalledTimes(3)
  })

  it('统计卡片使用唯一键渲染重复名称项', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <EchartsCard
        dataTitle="统计卡片"
        dataSource={[
          { key: '重复项', value: 1 },
          { key: '重复项', value: 2 },
        ]}
      />,
    )
    expect(consoleError.mock.calls.flat().join(' ')).not.toContain('unique "key" prop')
    consoleError.mockRestore()
  })
})
