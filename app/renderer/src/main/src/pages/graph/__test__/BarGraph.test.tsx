import type React from 'react'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BarGraph } from '../BarGraph'

const captured = vi.hoisted(() => ({
  bar: undefined as any,
  column: undefined as any,
  theme: 'light',
  colors: {
    '--Colors-Use-Neutral-Text-1-Title': '#111111',
    '--Colors-Use-Neutral-Text-4-Help-text': '#444444',
    '--Colors-Use-Neutral-Border': '#dddddd',
    '--Colors-Use-Primary-Default': '#ff8800',
  } as Record<string, string>,
}))

vi.mock('@ant-design/charts', async () => {
  const ReactModule = (await vi.importActual('react')) as typeof React
  return {
    Bar: (props: any) => {
      captured.bar = props
      return ReactModule.createElement('div', { 'data-testid': 'bar' })
    },
    Column: (props: any) => {
      captured.column = props
      return ReactModule.createElement('div', { 'data-testid': 'column' })
    },
  }
})
vi.mock('@/hook/useTheme', () => ({ useTheme: () => ({ theme: captured.theme }) }))
vi.mock('@/utils/tool', () => ({ getCssVar: (name: string) => captured.colors[name] || '' }))
vi.mock('@/components/yakitUI/YakitEmpty/YakitEmpty', async () => {
  const ReactModule = (await vi.importActual('react')) as typeof React
  return { YakitEmpty: () => ReactModule.createElement('div', null, 'EMPTY') }
})

describe('BarGraph', () => {
  beforeEach(() => {
    captured.bar = undefined
    captured.column = undefined
    captured.theme = 'light'
    document.documentElement.style.setProperty(
      '--Colors-Use-Primary-Default',
      captured.colors['--Colors-Use-Primary-Default'],
    )
  })

  it('uses current G2 fields for horizontal bars and preserves zero values', () => {
    const { container } = render(
      <BarGraph
        type="bar"
        data={[
          { key: '高危', value: 5 },
          { key: '零值', value: 0 },
          { key: '无效值', value: Number.NaN },
        ]}
      />,
    )
    expect(screen.getByTestId('bar')).toBeInTheDocument()
    expect(captured.bar).toMatchObject({
      xField: 'name',
      yField: 'value',
      colorField: 'name',
      autoFit: true,
      theme: { type: 'light' },
      interaction: { tooltip: { shared: false }, elementHighlight: false },
      paddingTop: 24,
      paddingRight: 42,
      paddingBottom: 44,
      paddingLeft: 32,
      scale: { color: { range: ['#ff8800'] } },
    })
    expect(captured.bar.data).toEqual([
      { name: '高危', value: 5 },
      { name: '零值', value: 0 },
      { name: '无效值', value: 0 },
    ])
    expect(captured.bar).not.toHaveProperty('transpose')
    expect(captured.bar).not.toHaveProperty('padding')
    expect(captured.bar.label).toMatchObject({ dx: 8, dy: 0, textAlign: 'left', fillOpacity: 1 })
    expect(captured.bar.axis.x.labelFillOpacity).toBe(1)
    expect(captured.bar.axis.x.labelOpacity).toBe(1)
    expect(captured.bar.axis.y.labelOpacity).toBe(1)
    expect(captured.bar.tooltip.title({ name: '完整分类名称' })).toBe('完整分类名称')
    expect(container.firstChild).toHaveStyle({ width: '100%', maxWidth: '760px', marginInline: 'auto' })
  })

  it('uses Column for vertical direction and responds to theme changes', () => {
    const data = [{ key: '很长的分类名称用于验证坐标文字会被省略但提示框保留完整名称', value: 3 }]
    const view = render(<BarGraph type="bar" direction={false} width={450} height={320} data={data} />)
    expect(screen.getByTestId('column')).toBeInTheDocument()
    expect(captured.column).toMatchObject({ xField: 'name', yField: 'value', width: 450, height: 320, autoFit: false })
    expect(captured.column.axis.x.labelFormatter(data[0].key)).toMatch(/…$/)
    expect(captured.column.paddingBottom).toBe(64)
    expect(captured.column.label).toMatchObject({ dx: 0, dy: -8, textBaseline: 'bottom' })

    captured.theme = 'dark'
    Object.assign(captured.colors, {
      '--Colors-Use-Neutral-Text-1-Title': '#f5f5f5',
      '--Colors-Use-Neutral-Text-4-Help-text': '#aaaaaa',
    })
    view.rerender(<BarGraph type="bar" direction={false} width={450} height={320} data={data} />)
    expect(captured.column.theme).toEqual({ type: 'dark' })
    expect(captured.column.label.fill).toBe('#f5f5f5')
    expect(captured.column.axis.x.labelFill).toBe('#aaaaaa')

    view.rerender(<BarGraph type="bar" direction={false} width={900} height={320} data={data} />)
    expect(captured.column).toMatchObject({ width: 900, autoFit: false })
    expect(view.container.firstChild).toHaveStyle({ width: '900px' })
    expect((view.container.firstChild as HTMLElement).style.maxWidth).toBe('')
  })

  it('renders an empty state when no categories are provided', () => {
    render(<BarGraph type="bar" data={[]} />)
    expect(screen.getByText('EMPTY')).toBeInTheDocument()
    expect(screen.queryByTestId('bar')).not.toBeInTheDocument()
    expect(screen.queryByTestId('column')).not.toBeInTheDocument()
  })
})
