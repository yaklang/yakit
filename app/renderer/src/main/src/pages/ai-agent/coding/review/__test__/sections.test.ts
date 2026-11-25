import { describe, expect, it } from 'vitest'
import { reviewRows, reviewSplitRows } from '../model'
import { diffSections, hasLine, unitsFor } from '../sections'
const before = Array.from({ length: 10000 }, (_, i) => `line ${i}`).join('\n')
const after = before.replace('line 4000\n', 'replacement one\nreplacement two\n')
describe('folded and virtual navigation', () => {
  it('folds large context while preserving replacement alignment', () => {
    const pairs = reviewSplitRows(reviewRows({ path: 'large.ts', before, after }))
    const sections = diffSections(pairs, new Set())
    expect(sections.filter((x) => x.kind === 'line').length).toBeLessThan(12)
    expect(sections.filter((x) => x.kind === 'gap')).toHaveLength(2)
    expect(sections.some((x) => x.kind === 'hunk' && x.label.includes('@@ -3998,7 +3998,8 @@'))).toBe(true)
  })
  it('reveals a folded search target with correct original coordinates in either layout', () => {
    const rows = reviewRows({ path: 'large.ts', before, after })
    for (const units of [unitsFor(rows), reviewSplitRows(rows)]) {
      const sections = diffSections(units, new Set(), { side: 'after', line: 9000 })
      expect(sections.some((x) => x.kind === 'line' && hasLine(x.unit, 'after', 9000))).toBe(true)
    }
  })
  it('expands a gap without changing line numbers', () => {
    const units = unitsFor(reviewRows({ path: 'a', before: 'a\nb\nc', after: 'a\nb\nc' }))
    expect(diffSections(units, new Set())[0].kind).toBe('gap')
    expect(diffSections(units, new Set([1])).filter((x) => x.kind === 'line')).toHaveLength(3)
  })
})
