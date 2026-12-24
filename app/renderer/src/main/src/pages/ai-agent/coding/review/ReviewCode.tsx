import { useMemo } from 'react'
import classNames from 'classnames'
import type { ReviewSide } from './model'
import type { InlineRange } from './intentflow/inlineDiff'
import { symbolRanges } from './symbolSearch'
import type { SymbolMatchOptions } from './symbolSearch'
import type { Span } from './intentflow/syntax'
import styles from './CodingReviewPreview.module.scss'

interface ReviewCodeProps {
  text: string
  side: ReviewSide
  line: number
  changes?: InlineRange[]
  tokens?: Span[]
  query: string
  matchOptions: SymbolMatchOptions
  focused: boolean
  onPickSymbol: (word: string) => void
}

export function ReviewCode({
  text,
  side,
  line,
  changes = [],
  tokens = [],
  query,
  matchOptions,
  focused,
  onPickSymbol,
}: ReviewCodeProps) {
  const matches = useMemo(() => symbolRanges(text, query, matchOptions), [text, query, matchOptions])
  // Keep the original identifier intact even if an inline edit or syntax token splits it.
  const words = useMemo(
    () =>
      Array.from(text.matchAll(/[\p{L}\p{N}_$]+/gu), (m) => ({
        start: m.index!,
        end: m.index! + m[0].length,
        word: m[0],
      })).filter(({ word }) => !/^\p{N}/u.test(word)),
    [text],
  )
  const boundaries = [
    ...new Set([
      0,
      text.length,
      ...words.flatMap(({ start, end }) => [start, end]),
      ...tokens.flatMap(({ start, end }) => [start, end]),
      ...changes.flatMap(({ start, end }) => [start, end]),
      ...matches.flatMap(({ start, end }) => [start, end]),
    ]),
  ].sort((a, b) => a - b)
  let changeIndex = 0
  let matchIndex = 0
  let tokenIndex = 0
  let wordIndex = 0
  return (
    <code
      data-review-side={side}
      data-review-line={line}
      className={classNames({ [styles.focusedCode]: focused })}
      onClick={(event) => {
        if (event.detail > 1 || window.getSelection()?.isCollapsed === false) return
        const word = (event.target as HTMLElement).dataset.symbol
        if (word) onPickSymbol(word)
      }}
    >
      {text
        ? boundaries.slice(0, -1).map((start, index) => {
            const end = boundaries[index + 1]
            while (changes[changeIndex]?.end <= start) changeIndex++
            while (matches[matchIndex]?.end <= start) matchIndex++
            while (tokens[tokenIndex]?.end <= start) tokenIndex++
            while (words[wordIndex]?.end <= start) wordIndex++
            const identifier = words[wordIndex]
            const token = tokens[tokenIndex]
            const syntax = token && token.start <= start && token.end >= end ? token.cls : undefined
            const change = changes[changeIndex]
            const match = matches[matchIndex]
            const changed = !!change && start >= change.start && end <= change.end
            const matched = !!match && start >= match.start && end <= match.end
            return (
              <span
                key={start}
                data-symbol={identifier?.start <= start ? identifier.word : undefined}
                data-inline-change={changed ? side : undefined}
                data-symbol-match={matched || undefined}
                className={classNames(syntax && styles[syntax], {
                  [side === 'before' ? styles.inlineRemoved : styles.inlineAdded]: changed,
                  [styles.symbolMatch]: matched,
                })}
              >
                {text.slice(start, end)}
              </span>
            )
          })
        : ' '}
    </code>
  )
}
