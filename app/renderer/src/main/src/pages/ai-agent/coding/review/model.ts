import { diffLines } from './intentflow/diff'
import { pairBlock } from './intentflow/pairLines'
import { fileStamp } from './reviewState'

export type ReviewScope = 'line' | 'file' | 'overall'
export type ReviewSide = 'before' | 'after'
export interface ReviewHunk {
  BeforeOffset: number
  BeforeCount: number
  AfterOffset: number
  AfterCount: number
}
export interface ReviewFile {
  version?: string
  status?: 'A' | 'M' | 'D' | 'R' | '?'
  oldPath?: string
  notice?: string
  path: string
  before: string
  after: string
  hunks?: ReviewHunk[]
}
export interface ReviewAnchor {
  scope: ReviewScope
  path?: string
  side?: ReviewSide
  start?: number
  end?: number
  snippet?: string
  fileVersion?: string
  comparisonVersion?: string
}
export interface ReviewSuggestion extends ReviewAnchor {
  id: string
  text: string
  selected: boolean
  resolved?: boolean
}
export interface ReviewRow {
  kind: 'context' | 'added' | 'removed'
  before?: number
  after?: number
  text: string
}

export interface ReviewPair {
  before?: ReviewRow
  after?: ReviewRow
}

export function reviewSplitRows(rows: ReviewRow[]): ReviewPair[] {
  const pairs: ReviewPair[] = []
  let removed: ReviewRow[] = []
  let added: ReviewRow[] = []
  const flush = () => {
    pairs.push(...pairBlock(removed, added))
    removed = []
    added = []
  }
  for (const row of rows) {
    if (row.kind === 'context') {
      flush()
      pairs.push({ before: row, after: row })
    } else if (row.kind === 'removed') removed.push(row)
    else added.push(row)
  }
  flush()
  return pairs
}

// Git chooses which repeated lines belong to the change. Retain that alignment
// for the gutter, symbol search and suggestions, including zero-length inserts.
function gitRows(file: ReviewFile, hunks: ReviewHunk[]): ReviewRow[] {
  const before = file.before ? file.before.replace(/\n$/, '').split('\n') : []
  const after = file.after ? file.after.replace(/\n$/, '').split('\n') : []
  const rows: ReviewRow[] = []
  let a = 0
  let b = 0
  const contextUntil = (offset: number) => {
    while (a < offset) {
      rows.push({ kind: 'context', text: before[a], before: a + 1, after: b + 1 })
      a++
      b++
    }
  }
  for (const h of hunks) {
    contextUntil(h.BeforeOffset)
    for (; a < h.BeforeOffset + h.BeforeCount; a++) rows.push({ kind: 'removed', text: before[a], before: a + 1 })
    for (; b < h.AfterOffset + h.AfterCount; b++) rows.push({ kind: 'added', text: after[b], after: b + 1 })
  }
  contextUntil(before.length)
  return rows
}

// Comparison files are immutable snapshots; the tree, search and diff share alignment.
const rowCache = new WeakMap<ReviewFile, ReviewRow[]>()
export function reviewRows(file: ReviewFile): ReviewRow[] {
  let rows = rowCache.get(file)
  if (!rows) {
    rows = file.hunks?.length
      ? gitRows(file, file.hunks)
      : diffLines(file.before, file.after).map(
          (row): ReviewRow => ({
            kind: row.type === 'equal' ? 'context' : row.type === 'add' ? 'added' : 'removed',
            before: 'a' in row ? row.a.n : undefined,
            after: 'b' in row ? row.b.n : undefined,
            text: 'b' in row ? row.b.text : row.a.text,
          }),
        )
    rowCache.set(file, rows)
  }
  return rows
}

export function lineAnchor(file: ReviewFile, side: ReviewSide, from: number, to: number): ReviewAnchor {
  const start = Math.min(from, to)
  const end = Math.max(from, to)
  const source = side === 'before' ? file.before : file.after
  return {
    scope: 'line',
    path: file.path,
    fileVersion: fileStamp(file),
    side,
    start,
    end,
    snippet: source
      .split('\n')
      .slice(start - 1, end)
      .join('\n'),
  }
}

export function reviewFeedback(
  suggestions: ReviewSuggestion[],
  labels: Record<ReviewScope | ReviewSide, string>,
): string {
  return suggestions
    .filter((item) => item.selected && !item.resolved)
    .map((item, index) => {
      const location = item.scope === 'overall' ? labels.overall : `${labels[item.scope]} · ${item.path}`
      const range =
        item.scope === 'line'
          ? ` · ${labels[item.side!]} L${item.start}${item.end !== item.start ? `–${item.end}` : ''}`
          : ''
      const quote = item.snippet
        ? `\n${item.snippet
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n')}\n`
        : ''
      return `${index + 1}. ${location}${range}\n${quote}\n${item.text}`
    })
    .join('\n\n')
}
