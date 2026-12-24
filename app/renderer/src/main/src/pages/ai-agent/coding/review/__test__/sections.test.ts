import { describe, expect, it } from 'vitest'
import { reviewRows, reviewSplitRows } from '../model'
import { diffSections, expandGap, hasLine, unitsFor } from '../sections'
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
    const [gap] = diffSections(units, new Set())
    if (gap.kind !== 'gap') throw new Error('missing gap')
    const shown = expandGap(units, gap, 'all', new Set())
    expect(diffSections(units, shown).filter((x) => x.kind === 'line')).toHaveLength(3)
  })
})

it('expands five real lines from either edge and preserves coordinates in split layout', () => {
  const rows = reviewRows({ path: 'large.ts', before, after })
  const units = unitsFor(rows)
  const sections = diffSections(units, new Set())
  const last = sections[sections.length - 1]
  if (last.kind !== 'gap') throw new Error('missing gap')
  const down = expandGap(units, last, 'down', new Set())
  const both = expandGap(units, last, 'up', down)
  expect(down.size).toBe(5)
  expect(both.size).toBe(10)
  expect([...both].slice(-5)).toEqual([9997, 9998, 9999, 10000, 10001])
  for (const layout of [units, reviewSplitRows(rows)]) {
    const initial = diffSections(layout, new Set()).filter((x) => x.kind === 'line')
    const expanded = diffSections(layout, both).filter((x) => x.kind === 'line')
    expect(expanded.length).toBe(initial.length + 10)
    for (const n of both) {
      expect(expanded.some((x) => x.kind === 'line' && x.unit.after?.after === n && x.unit.after.text)).toBe(true)
    }
  }
})
