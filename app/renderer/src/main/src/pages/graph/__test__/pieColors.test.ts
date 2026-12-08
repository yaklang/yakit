import { describe, expect, it } from 'vitest'
import { getPieColorScale } from '../pieColors'

describe('pie category colors', () => {
  // 分类配色必须与数据顺序无关，显式色板则保留调用方的顺序语义。
  it('assigns stable category colors independent of row order and repeats duplicate names', () => {
    const first = getPieColorScale(['正常', '零值', '待复核', '正常'])
    const reordered = getPieColorScale(['待复核', '正常', '零值'])
    expect(first.domain).toEqual([...new Set(first.domain)])
    expect(first.colorByName.get('正常')).toBe(reordered.colorByName.get('正常'))
    expect(first.colorByName.get('待复核')).toBe(reordered.colorByName.get('待复核'))
    expect(first.colorByName.get('正常')).not.toBe(first.colorByName.get('待复核'))
  })

  it('preserves an explicit palette in category appearance order and cycles when needed', () => {
    const scale = getPieColorScale(['b', 'a', 'b', 'c'], ['#111111', '#222222'])
    expect(scale.domain).toEqual(['b', 'a', 'c'])
    expect(scale.range).toEqual(['#111111', '#222222', '#111111'])
  })
})
