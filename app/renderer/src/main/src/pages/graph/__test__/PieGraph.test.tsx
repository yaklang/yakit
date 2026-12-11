import type React from 'react'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PieGraph } from '../PieGraph'

const captured = vi.hoisted(() => ({ props: undefined as any, theme: 'light', width: 760 }))

vi.mock('ahooks', () => ({ useSize: () => ({ width: captured.width }) }))
vi.mock('@/hook/useTheme', () => ({ useTheme: () => ({ theme: captured.theme }) }))
vi.mock('@/utils/tool', () => ({ getCssVar: () => (captured.theme === 'dark' ? '#c4c9d1' : '#252a32') }))

vi.mock('@ant-design/charts', async () => {
  const ReactModule = (await vi.importActual('react')) as typeof React
  return {
    Pie: (props: any) => {
      captured.props = props
      return ReactModule.createElement('div', { 'data-testid': 'pie' })
    },
  }
})

vi.mock('@/components/yakitUI/YakitEmpty/YakitEmpty', async () => {
  const ReactModule = (await vi.importActual('react')) as typeof React
  return { YakitEmpty: () => ReactModule.createElement('div', null, 'EMPTY') }
})

describe('PieGraph', () => {
  // 捕获传给图表库的配置，覆盖 G2 v5 配色接口和全零数据分支。
  beforeEach(() => {
    captured.props = undefined
    captured.theme = 'light'
    captured.width = 760
  })

  it('uses a G2 color scale with distinct stable category colors', () => {
    render(
      <PieGraph
        type="pie"
        data={[
          { key: '正常', value: 7 },
          { key: '零值', value: 0 },
          { key: '待复核', value: 3 },
        ]}
      />,
    )
    expect(screen.getByTestId('pie')).toBeInTheDocument()
    expect(captured.props).not.toHaveProperty('color')
    expect(captured.props.scale.color.domain).toEqual(expect.arrayContaining(['正常', '零值', '待复核']))
    expect(new Set(captured.props.scale.color.range).size).toBeGreaterThan(1)
    expect(captured.props.style).toMatchObject({ stroke: '#fff', lineWidth: 1 })
    expect(captured.props.label.text({ name: '正常', value: 7 })).toBe('正常\n70.00%')
  })

  it('updates theme and constrains long labels while preserving complete tooltip values', () => {
    const data = [{ key: '用于验证超长标签不会越过图表边界的名称', value: '7' }]
    const { rerender } = render(<PieGraph type="pie" data={data} />)
    expect(captured.props.data[0].value).toBe(7)
    expect(captured.props.theme.type).toBe('light')
    expect(captured.props.autoFit).toBe(true)
    captured.theme = 'dark'
    captured.width = 320
    rerender(<PieGraph type="pie" data={data} />)
    expect(captured.props.theme.type).toBe('dark')
    expect(captured.props.label.fill).toBe('#c4c9d1')
    expect(captured.props.label.text(captured.props.data[0])).toBe(data[0].key.slice(0, 6) + '…\n100.00%')
    expect(captured.props.tooltip.items[0](captured.props.data[0])).toEqual({ name: data[0].key, value: '7' })
    expect(captured.props).not.toHaveProperty('tooltip.formatter')
  })

  it('respects an explicit palette and displays an empty state for zero totals', () => {
    const { rerender } = render(<PieGraph type="pie" color={['#111111', '#222222']} data={[{ key: 'a', value: 1 }]} />)
    expect(captured.props.scale.color.range).toEqual(['#111111'])
    rerender(
      <PieGraph
        type="pie"
        color={['#111111', '#222222']}
        data={[
          { key: 'a', value: 0 },
          { key: 'b', value: 0 },
        ]}
      />,
    )
    expect(screen.queryByTestId('pie')).not.toBeInTheDocument()
    expect(screen.getByText('EMPTY')).toBeInTheDocument()
  })
})
