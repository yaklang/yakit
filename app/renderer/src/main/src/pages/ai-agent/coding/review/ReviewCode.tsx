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
  const boundaries = [
    ...new Set([
      0,
      text.length,
      ...tokens.flatMap(({ start, end }) => [start, end]),
      ...changes.flatMap(({ start, end }) => [start, end]),
      ...matches.flatMap(({ start, end }) => [start, end]),
    ]),
  ].sort((a, b) => a - b)
  let changeIndex = 0
  let matchIndex = 0
  let tokenIndex = 0
  return (
    <code
      data-review-side={side}
      data-review-line={line}
      className={classNames({ [styles.focusedCode]: focused })}
      onDoubleClick={(event) => {
        const selection = window.getSelection()
        if (
          !selection?.anchorNode ||
          !selection.focusNode ||
          !event.currentTarget.contains(selection.anchorNode) ||
          !event.currentTarget.contains(selection.focusNode)
        )
          return
        const word = selection.toString().trim()
        if (/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(word)) onPickSymbol(word)
      }}
    >
      {text
        ? boundaries.slice(0, -1).map((start, index) => {
            const end = boundaries[index + 1]
            while (changes[changeIndex]?.end <= start) changeIndex++
            while (matches[matchIndex]?.end <= start) matchIndex++
            while (tokens[tokenIndex]?.end <= start) tokenIndex++
            const token = tokens[tokenIndex]
            const syntax = token && token.start <= start && token.end >= end ? token.cls : undefined
            const change = changes[changeIndex]
            const match = matches[matchIndex]
            const changed = !!change && start >= change.start && end <= change.end
            const matched = !!match && start >= match.start && end <= match.end
            return (
              <span
                key={start}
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
