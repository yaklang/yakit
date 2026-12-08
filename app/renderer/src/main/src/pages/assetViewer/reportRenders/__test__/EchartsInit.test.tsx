import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EchartsCard, MultiPie } from '../EchartsInit'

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
  },
}))

vi.mock('ahooks', async () => {
  const actual = await vi.importActual<typeof import('ahooks')>('ahooks')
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
  })

  afterEach(cleanup)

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
