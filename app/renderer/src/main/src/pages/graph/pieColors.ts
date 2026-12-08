export const DEFAULT_PIE_COLORS = [
  '#4E79A7',
  '#F28E2B',
  '#59A14F',
  '#E15759',
  '#B07AA1',
  '#76B7B2',
  '#EDC948',
  '#FF9DA7',
  '#9C755F',
  '#BAB0AC',
]

const unique = (names: string[]) => [...new Set(names)]

// 分类名称经过稳定哈希后获得固定颜色，数据顺序变化不会导致同一分类变色。
const hashName = (name: string) => {
  let hash = 2166136261
  for (const character of name) {
    hash ^= character.codePointAt(0) || 0
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export const getPieColorScale = (names: string[], explicitPalette?: string[]) => {
  const categoryNames = unique(names.map(String))
  if (explicitPalette?.length) {
    // 显式色板按展示顺序循环使用，兼容调用方已有的定制配色。
    const range = categoryNames.map((_, index) => explicitPalette[index % explicitPalette.length])
    return {
      domain: categoryNames,
      range,
      colorByName: new Map(categoryNames.map((name, index) => [name, range[index]])),
    }
  }

  const domain = [...categoryNames].sort()
  const occupied = new Set<number>()
  const range = domain.map((name) => {
    let index = hashName(name) % DEFAULT_PIE_COLORS.length
    if (occupied.size < DEFAULT_PIE_COLORS.length) {
      // 色板尚未用尽时主动避开冲突；类别超过色板长度后才允许复用。
      while (occupied.has(index)) index = (index + 1) % DEFAULT_PIE_COLORS.length
      occupied.add(index)
    }
    return DEFAULT_PIE_COLORS[index]
  })
  return {
    domain,
    range,
    colorByName: new Map(domain.map((name, index) => [name, range[index]])),
  }
}
