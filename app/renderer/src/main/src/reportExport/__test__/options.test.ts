import { describe, expect, it, vi } from 'vitest'
import * as echarts from 'echarts'
import { buildChartSpec } from '../options'

const raw = (content: unknown) => ({ type: 'raw', content: JSON.stringify(content) })

describe('report export chart options', () => {
  it.each(['bar-graph', 'general', 'multi-pie', 'nightingle-rose', 'year-cve', 'e-chart'])(
    'preserves the business title inside the exported %s image',
    (type) => {
      const spec = buildChartSpec(
        raw({
          type,
          title: '风险分布',
          name: '风险分布',
          data: [],
          option: { title: { text: '风险分布' }, series: [] },
        }),
      ) as any
      expect(spec.option.title.text).toBe('风险分布')
    },
  )

  it('does not turn an e-chart internal name into an image title', () => {
    const spec = buildChartSpec(raw({ type: 'e-chart', name: 'bar-graph', option: { series: [] } })) as any
    expect(spec.option.title).toBeUndefined()
  })

  // 这些断言直接约束导出图片配置，避免预览与 Word 的数据和颜色语义分叉。
  it('maps basic pie and horizontal bar data without dropping zero values', () => {
    const pie = buildChartSpec({
      type: 'pie-graph',
      content: JSON.stringify([
        { key: '正常', value: 7 },
        { key: '零值', value: 0 },
        { key: '待复核', value: 3 },
      ]),
    }) as any
    expect(pie.option.series[0].data.map(({ name, value }) => ({ name, value }))).toEqual([
      { name: '正常', value: 7 },
      { name: '零值', value: 0 },
      { name: '待复核', value: 3 },
    ])
    expect(pie.option.series[0].data[0].itemStyle.color).not.toBe(pie.option.series[0].data[2].itemStyle.color)
    expect(pie.option.series[0]).toMatchObject({
      stillShowZeroSum: false,
      itemStyle: { borderColor: '#fff', borderWidth: 1 },
    })

    const bar = buildChartSpec({
      type: 'bar-graph',
      direction: true,
      content: JSON.stringify([
        { key: '严重', value: 2 },
        { key: '低危', value: 0 },
      ]),
    }) as any
    expect(bar.option.yAxis.data).toEqual(['严重', '低危'])
    expect(bar.option.series[0].data).toEqual([2, 0])
  })

  it('keeps all-zero pie data but renders an explicit empty state instead of equal slices', () => {
    const pie = buildChartSpec({
      type: 'pie-graph',
      content: JSON.stringify([
        { key: '一', value: 0 },
        { key: '二', value: 0 },
      ]),
    }) as any
    expect(pie.option.series[0].data.map(({ name, value }) => ({ name, value }))).toEqual([
      { name: '一', value: 0 },
      { name: '二', value: 0 },
    ])
    expect(pie.option.series[0].label.show).toBe(false)
    expect(pie.option.graphic.style.text).toBe('暂无有效数据')
  })

  it('clamps negative pie values to zero before the total and slices', () => {
    const pie = buildChartSpec({
      type: 'pie-graph',
      content: JSON.stringify([
        { key: '负值', value: -3 },
        { key: '正值', value: 5 },
      ]),
    }) as any
    expect(pie.option.series[0].data.map(({ name, value }) => ({ name, value }))).toEqual([
      { name: '负值', value: 0 },
      { name: '正值', value: 5 },
    ])
    const formatter = pie.option.series[0].label.formatter
    expect(formatter({ name: '正值', value: 5 })).toContain('100.00%')
    expect(formatter({ name: '负值', value: 0 })).toContain('0.00%')

    const empty = buildChartSpec({
      type: 'pie-graph',
      content: JSON.stringify([
        { key: '一', value: -4 },
        { key: '二', value: -1 },
      ]),
    }) as any
    expect(empty.option.series[0].data.map((item: { value: number }) => item.value)).toEqual([0, 0])
    expect(empty.option.graphic.style.text).toBe('暂无有效数据')
  })

  it('orders general KV data from complexity_group and inserts missing categories', () => {
    const spec = buildChartSpec(
      raw({
        type: 'general',
        type_verbose: '通用KV',
        name_verbose: '复杂度',
        complexity_group: '简单,中等,困难',
        data: [
          { key_verbose: '困难', value: 3 },
          { key_verbose: '简单', value: 1 },
        ],
      }),
    ) as any
    expect(spec.option.xAxis.data).toEqual(['简单', '中等', '困难'])
    expect(spec.option.series[0].data).toEqual([1, 0, 3])
  })

  it('adapts raw bar rows to the vertical bar name and value arrays', () => {
    const spec = buildChartSpec(
      raw({
        type: 'bar-graph',
        title: '风险分布',
        data: [
          { name: '严重', value: 7 },
          { name: '低危', value: 0 },
        ],
      }),
    ) as any
    expect(spec.option.title.text).toBe('风险分布')
    expect(spec.option.xAxis.data).toEqual(['严重', '低危'])
    expect(spec.option.series[0].data).toEqual([7, 0])
  })

  it('uses the preview color snapshot for bars while keeping explicit palettes first', () => {
    const snapshot = {
      primary: '#123456',
      serious: '#654321',
      high: '#aa3300',
      medium: '#bb8800',
      safe: '#118844',
    }
    const basic = buildChartSpec(
      { type: 'bar-graph', content: JSON.stringify([{ key: '风险', value: 2 }]) },
      snapshot,
    ) as any
    expect(basic.option.series[0].itemStyle.color).toBe('#123456')

    const explicit = buildChartSpec(
      raw({ type: 'bar-graph', name: ['高危', '低危'], value: [2, 1], color: ['#111111', '#222222'] }),
      snapshot,
    ) as any
    expect(explicit.option.series[0].data).toEqual([
      { value: 2, itemStyle: { color: '#111111' } },
      { value: 1, itemStyle: { color: '#222222' } },
    ])
  })

  it('renders the preview snapshot color into the exported ECharts SVG', () => {
    const canvasContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ measureText: (text: string) => ({ width: text.length * 8 }) } as any)
    const spec = buildChartSpec(
      { type: 'bar-graph', direction: false, content: JSON.stringify([{ key: '风险', value: 2 }]) },
      { primary: '#123456' },
    )
    const chart = echarts.init(null, undefined, { renderer: 'svg', ssr: true, width: 760, height: 420 })
    chart.setOption(spec.option)
    expect(chart.renderToSVGString()).toContain('fill="#123456"')
    chart.dispose()
    canvasContext.mockRestore()
  })

  it('maps the raw hollow pie center, colors, values, and visible slices', () => {
    const spec = buildChartSpec(
      raw({
        type: 'pie-graph',
        title: '资产类型',
        data: [
          { name: '资产', value: 10, direction: 'center' },
          { name: '主机', value: 6, color: '#111111' },
          { name: '域名', value: 0, color: '#222222' },
        ],
      }),
    ) as any
    expect(spec.option.title).toMatchObject({ text: '资产', subtext: '10' })
    expect(spec.option.graphic[0].style.text).toBe('资产类型')
    expect(spec.option.series[0].data).toEqual([{ name: '主机', value: 6, itemStyle: { color: '#111111' } }])
  })

  it('maps year CVE severities and preserves a missing severity as null', () => {
    const spec = buildChartSpec(
      raw({
        type: 'year-cve',
        name: '年度风险',
        data: [
          { key: '2025', data: [{ key: 'LOW', value: 4 }] },
          { key: '2026', data: [{ key: 'CRITICAL', value: 2 }] },
        ],
      }),
    ) as any
    expect(spec.option.xAxis.data).toEqual(['2025', '2026'])
    expect(spec.option.series[0].data).toEqual([4, null])
    expect(spec.option.series[3].data).toEqual([null, 2])
  })

  it('uses the preview risk color snapshot for year CVE series', () => {
    const spec = buildChartSpec(raw({ type: 'year-cve', data: [] }), {
      safe: '#100001',
      medium: '#100002',
      high: '#100003',
      serious: '#100004',
    }) as any
    expect(spec.option.series.map((series) => series.itemStyle.color)).toEqual([
      '#100001',
      '#100002',
      '#100003',
      '#100004',
    ])
  })

  it('renders multi-pie data as the three scatter layers used by the report preview', () => {
    const spec = buildChartSpec(
      raw({
        type: 'multi-pie',
        name: '资产规模',
        data: [
          { key: 'a', value: 1 },
          { key: 'b', value: 2 },
          { key: 'c', value: 3 },
          { key: 'ignored', value: 4 },
        ],
      }),
    ) as any
    expect(spec.option.series).toHaveLength(3)
    expect(spec.option.series.map((item) => item.type)).toEqual(['scatter', 'scatter', 'scatter'])
    expect(spec.option.series[2].data[0][2]).toBe(3)
  })

  it('uses hidden filler slices for fewer than six rose categories', () => {
    const spec = buildChartSpec(
      raw({
        type: 'nightingle-rose',
        data: [
          { key: '低危', value: 1 },
          { key_verbose: '高危', value: 3, detail: '第一行\n\n第二行' },
        ],
      }),
    ) as any
    expect(spec.option.series[0].center).toEqual(['30%', '66%'])
    expect(spec.option.series[0]).not.toHaveProperty('startAngle')
    expect(spec.option.series[0].data).toHaveLength(8)
    expect(spec.option.series[0].data[0]).toMatchObject({ name: '高危', value: 3, content: '第一行<br/>第二行' })
    expect(spec.option.series[0].data.filter((item) => item.name === '')).toHaveLength(6)
  })

  it.each([6, 12])('uses a half rose and hidden fillers for %s categories', (count) => {
    const spec = buildChartSpec(
      raw({
        type: 'nightingle-rose',
        data: Array.from({ length: count }, (_, index) => ({ key: `风险${index}`, value: index + 2 })),
      }),
    ) as any
    expect(spec.option.legend.show).toBe(false)
    expect(spec.option.series[0]).toMatchObject({ center: ['50%', '70%'], startAngle: 180 })
    expect(spec.option.series[0].data).toHaveLength(count * 2)
  })

  it('thins excessive value-one rose categories before choosing its layout', () => {
    const spec = buildChartSpec(
      raw({
        type: 'nightingle-rose',
        data: Array.from({ length: 8 }, (_, index) => ({ key: `风险${index}`, value: index < 6 ? 1 : 2 })),
      }),
    ) as any
    const visible = spec.option.series[0].data.filter((item) => item.name)
    expect(visible).toHaveLength(5)
    expect(visible.map((item) => item.value)).toEqual([2, 2, 1, 1, 1])
    expect(spec.option.series[0].center).toEqual(['30%', '66%'])
  })

  it('caps a full rose to twenty entries while preserving classification labels and values', () => {
    const spec = buildChartSpec(
      raw({
        type: 'nightingle-rose',
        data: Array.from({ length: 25 }, (_, index) => ({ key_verbose: `风险${index}`, value: index + 1 })),
      }),
    ) as any
    expect(spec.option.series[0].data).toHaveLength(20)
    expect(spec.option.series[0].radius).toEqual([40, 120])
    expect(spec.option.series[0]).not.toHaveProperty('startAngle')
    expect(spec.option.series[0].data[0]).toMatchObject({ name: '风险19', value: 20 })
    expect(spec.option.series[0].data.at(-1)).toMatchObject({ name: '风险0', value: 1 })
  })

  it('disables animation in arbitrary e-chart options', () => {
    const spec = buildChartSpec(
      raw({ type: 'e-chart', name: 'bar-graph', option: { animation: true, series: [] } }),
    ) as any
    expect(spec.option.animation).toBe(false)
    expect(spec.option.backgroundColor).toBe('#fff')
  })

  it('rejects non-chart report items', () => {
    expect(() => buildChartSpec({ type: 'markdown', content: '# heading' })).toThrow('Unsupported chart item')
  })
})
