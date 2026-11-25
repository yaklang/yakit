import { reviewRows } from './model'
import type { ReviewFile, ReviewRow, ReviewSide } from './model'
import type { InlineRange } from './intentflow/inlineDiff'

export interface SymbolMatchOptions {
  caseSensitive: boolean
  wholeWord: boolean
}
export interface SymbolHit {
  side: ReviewSide
  line: number
  text: string
  kind: ReviewRow['kind']
  ranges: InlineRange[]
}

const identifierCharacter = /[\p{L}\p{N}_$]/u

// Literal, Unicode-aware matching; case folding must not change source offsets.
export function symbolRanges(text: string, query: string, options: SymbolMatchOptions): InlineRange[] {
  if (!query.trim()) return []
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const expression = new RegExp(escaped, options.caseSensitive ? 'gu' : 'giu')
  const ranges: InlineRange[] = []
  for (const match of text.matchAll(expression)) {
    const start = match.index!
    const end = start + match[0].length
    const before = Array.from(text.slice(Math.max(0, start - 2), start)).pop() ?? ''
    const after = Array.from(text.slice(end, end + 2))[0] ?? ''
    if (options.wholeWord && (identifierCharacter.test(before) || identifierCharacter.test(after))) continue
    ranges.push({ start, end })
  }
  return ranges
}

// One result per line. Unchanged context is listed once, on the current side.
export function searchFileSymbols(rows: ReviewRow[], query: string, options: SymbolMatchOptions): SymbolHit[] {
  if (!query.trim()) return []
  return rows.flatMap((row) => {
    const ranges = symbolRanges(row.text, query, options)
    if (!ranges.length) return []
    return [
      {
        side: row.kind === 'removed' ? ('before' as const) : ('after' as const),
        line: (row.kind === 'removed' ? row.before : row.after)!,
        text: row.text,
        kind: row.kind,
        ranges,
      },
    ]
  })
}

export function searchReviewFiles(
  files: ReviewFile[],
  query: string,
  options: SymbolMatchOptions,
): (SymbolHit & { path: string })[] {
  if (!query.trim()) return []
  return files.flatMap((file) =>
    searchFileSymbols(reviewRows(file), query, options).map((hit) => ({ ...hit, path: file.path })),
  )
}
