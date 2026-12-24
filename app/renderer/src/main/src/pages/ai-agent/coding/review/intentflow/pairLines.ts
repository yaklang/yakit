// Adapted from wlingze/intentflow (51cd1b370789c942a252b6bed82b84cc2e934028).
// Copyright 2026 wlingze. Licensed under Apache-2.0; see ./LICENSE.
// Modified for Memfit review row types and bounded work on long lines.
import type { ReviewRow as DiffLine, ReviewPair } from '../model'

// Words only: punctuation such as `: "` would make unrelated lines look alike.
const WORD = /[\p{L}\p{N}_$]+/gu
/** Every pair earns this, so the alignment never leaves lines unpaired when
 *  the block has room; similarity only decides which lines go together. */
const PAIR = 1
/** Blocks larger than this keep the cheap index pairing. */
const MAX_CELLS = 40000

type BlockPairing = ReviewPair

function tokens(text: string): Set<string> {
  return new Set(text.toLowerCase().match(WORD) ?? [])
}

function dice(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0
  let shared = 0
  for (const token of a) if (b.has(token)) shared++
  return (2 * shared) / (a.size + b.size)
}

/**
 * Pair deleted and added lines of one hunk block by content, not by position.
 * GitHub does the same: a whole-line replacement shows `title` next to `title`,
 * not next to whatever line happens to sit at the same offset.
 */
export function pairBlock(left: DiffLine[], right: DiffLine[]): BlockPairing[] {
  if (!left.length) return right.map((line) => ({ after: line }))
  if (!right.length) return left.map((line) => ({ before: line }))
  if (left.length * right.length > MAX_CELLS) {
    return Array.from({ length: Math.max(left.length, right.length) }, (_, index) => ({
      before: left[index],
      after: right[index],
    }))
  }

  const leftTokens = left.map((line) => tokens(line.text))
  const rightTokens = right.map((line) => tokens(line.text))
  // best[i][j]: total similarity pairing left[i..] with right[j..].
  const width = right.length + 1
  const best = new Float64Array((left.length + 1) * width)
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      const take = PAIR + dice(leftTokens[i], rightTokens[j]) + best[(i + 1) * width + j + 1]
      best[i * width + j] = Math.max(best[(i + 1) * width + j], best[i * width + j + 1], take)
    }
  }

  const out: BlockPairing[] = []
  let i = 0
  let j = 0
  while (i < left.length && j < right.length) {
    const take = PAIR + dice(leftTokens[i], rightTokens[j]) + best[(i + 1) * width + j + 1]
    if (take >= best[(i + 1) * width + j] && take >= best[i * width + j + 1]) {
      out.push({ before: left[i++], after: right[j++] })
    } else if (best[(i + 1) * width + j] >= best[i * width + j + 1]) {
      out.push({ before: left[i++] })
    } else {
      out.push({ after: right[j++] })
    }
  }
  while (i < left.length) out.push({ before: left[i++] })
  while (j < right.length) out.push({ after: right[j++] })
  return out
}
