import type { ReviewRow, ReviewPair, ReviewSide } from './model'

export type DiffUnit = ReviewPair
export type DiffSection =
  | { kind: 'line'; key: string; unit: DiffUnit }
  | { kind: 'gap'; key: string; from: number; to: number }
  | { kind: 'hunk'; key: string; label: string }

export function unitsFor(rows: ReviewRow[]): DiffUnit[] {
  return rows.map((row) => ({
    before: row.before === undefined ? undefined : row,
    after: row.after === undefined ? undefined : row,
  }))
}

export function hasLine(unit: DiffUnit, side: ReviewSide, line: number) {
  return unit[side]?.[side] === line
}

export function expandGap(
  units: DiffUnit[],
  gap: Extract<DiffSection, { kind: 'gap' }>,
  direction: 'up' | 'down' | 'all',
  expanded: Set<number>,
) {
  // Only context can be folded. Its new-file line number survives layout changes.
  const from = direction === 'up' ? Math.max(gap.from, gap.to - 5) : gap.from
  const to = direction === 'down' ? Math.min(gap.to, gap.from + 5) : gap.to
  const next = new Set(expanded)
  for (let i = from; i < to; i++) next.add(units[i].after!.after!)
  return next
}

/** Context is folded in aligned units so replacements can never be split apart. */
export function diffSections(
  units: DiffUnit[],
  expanded: Set<number>,
  target?: { side: ReviewSide; line: number },
  annotations: { side: ReviewSide; line: number }[] = [],
): DiffSection[] {
  const pinned = new Set(annotations.map((x) => `${x.side}:${x.line}`))
  const visible = new Uint8Array(units.length)
  for (let i = 0; i < units.length; i++) {
    const unit = units[i]
    const changed = unit.before?.kind === 'removed' || unit.after?.kind === 'added'
    if (unit.after?.after && expanded.has(unit.after.after)) visible[i] = 1
    if (
      changed ||
      pinned.has(`before:${unit.before?.before}`) ||
      pinned.has(`after:${unit.after?.after}`) ||
      (target && hasLine(unit, target.side, target.line))
    ) {
      for (let j = Math.max(0, i - 3); j <= Math.min(units.length - 1, i + 3); j++) visible[j] = 1
    }
  }
  const result: DiffSection[] = []
  let index = 0
  while (index < units.length) {
    const from = index
    const show = visible[index]
    while (index < units.length && visible[index] === show) index++
    if (!show) {
      result.push({ kind: 'gap', key: `gap:${from}`, from, to: index })
      continue
    }
    let anchor = from
    while (anchor < index && units[anchor].after?.kind === 'context') anchor++
    const first = units[anchor < index ? anchor : from]
    const range = (side: ReviewSide) => {
      let start: number | undefined
      let count = 0
      for (let i = from; i < index; i++) {
        const n = units[i][side]?.[side]
        if (n !== undefined) {
          start ??= n
          count++
        }
      }
      // Unified context has one unit, split has one per pair: both preserve source coordinates.
      return `${start ?? 0},${count}`
    }
    result.push({
      kind: 'hunk',
      key: `hunk:${first.before?.before ?? '-'}:${first.after?.after ?? '-'}`,
      label: `@@ -${range('before')} +${range('after')} @@`,
    })
    for (let i = from; i < index; i++) result.push({ kind: 'line', key: `line:${i}`, unit: units[i] })
  }
  return result
}
