import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso'
import classNames from 'classnames'
import { Checkbox } from 'antd'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { reviewRows, reviewSplitRows } from './model'
import type { ReviewFile, ReviewSide } from './model'
import { fileStamp } from './reviewState'
import type { DiffUnit } from './sections'
import { DiffScroll } from './DiffScroll'
import { diffSections, expandGap, hasLine, unitsFor } from './sections'
import styles from './CodingReviewPreview.module.scss'

const syncPreference = 'coding-review.sync-horizontal'

interface Props {
  expanded: Set<number>
  onExpand: (lines: Set<number>) => void
  file: ReviewFile
  layout: string
  focus?: { side: ReviewSide; line: number }
  renderCode: (text: string, side: ReviewSide, line: number) => ReactNode
  gutter: (side: ReviewSide, line?: number) => ReactNode
  annotationLines: { side: ReviewSide; line: number }[]
  viewedHunks: string[]
  onViewHunk: (key: string, checked: boolean) => void
  renderAnnotations: (unit: DiffUnit) => ReactNode
  onAdd: (side: ReviewSide, line: number) => void
}
export function DiffDocument({
  expanded,
  onExpand,
  file,
  layout,
  focus,
  renderCode,
  gutter,
  onAdd,
  annotationLines,
  viewedHunks,
  onViewHunk,
  renderAnnotations,
}: Props) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const container = useRef<HTMLDivElement>(null)
  const [wrap, setWrap] = useState(true)
  const [sync, setSync] = useState(() => localStorage.getItem(syncPreference) === 'true')
  const split = layout === 'split'
  const topIndex = useRef(0)
  // Virtuoso's visible range includes overscan and may not move between adjacent changes.
  const navigationIndex = useRef<number | undefined>(undefined)
  const list = useRef<VirtuosoHandle>(null)
  const units = useMemo(
    () => (layout === 'split' ? reviewSplitRows(reviewRows(file)) : unitsFor(reviewRows(file))),
    [file, layout],
  )
  const sections = useMemo(
    () => diffSections(units, expanded, focus, annotationLines),
    [units, expanded, focus, annotationLines],
  )
  const changes = useMemo(() => {
    const starts: number[] = []
    let inChange = false
    sections.forEach((entry, index) => {
      const changed =
        entry.kind === 'line' && (entry.unit.before?.kind === 'removed' || entry.unit.after?.kind === 'added')
      if (changed && !inChange) starts.push(index)
      inChange = changed
    })
    return starts
  }, [sections])
  const navigate = (direction: 'previous' | 'next') => {
    if (!changes.length) return
    const cursor = navigationIndex.current ?? topIndex.current
    const index =
      direction === 'next'
        ? (changes.find((i) => i > cursor) ?? changes[0])
        : (changes
            .slice()
            .reverse()
            .find((i) => i < cursor) ?? changes[changes.length - 1])
    navigationIndex.current = index
    list.current?.scrollToIndex({ index, align: 'start' })
  }
  useEffect(() => {
    navigationIndex.current = undefined
  }, [units, expanded])
  useEffect(() => {
    if (!focus) {
      list.current?.scrollToIndex({ index: 0 })
      return
    }
    const index = sections.findIndex((x) => x.kind === 'line' && hasLine(x.unit, focus.side, focus.line))
    navigationIndex.current = index
    if (index >= 0) list.current?.scrollToIndex({ index, align: 'center' })
    // Expanding a gap or editing a comment should not move the viewport.
  }, [file, layout, focus?.side, focus?.line])
  const widths = useMemo(() => {
    const result = { before: 0, after: 0 }
    if (wrap) return result
    for (const row of reviewRows(file)) {
      const width = Math.ceil(row.text.replace(/\t/g, '    ').replace(/[^\x00-\x7f]/g, '  ').length * 7.3) + 16
      if (row.before !== undefined) result.before = Math.max(result.before, width)
      if (row.after !== undefined) result.after = Math.max(result.after, width)
    }
    return result
  }, [file, wrap])
  const code = (text: string, side: ReviewSide, line: number) => (
    <div className={classNames(styles.codeClip, { [styles.noWrap]: !wrap })} data-diff-side={split ? side : 'after'}>
      <div>{renderCode(text, side, line)}</div>
    </div>
  )
  const add = (side: ReviewSide, line: number) => (
    <button
      type="button"
      className={styles.lineAdd}
      aria-label={t('CodingReview.addLine', { side: t(`CodingReview.${side}`), line })}
      onClick={() => onAdd(side, line)}
    >
      +
    </button>
  )
  return (
    <div
      ref={container}
      className={styles.diffDocument}
      tabIndex={0}
      onWheel={(event) => {
        if (event.deltaY) navigationIndex.current = undefined
      }}
      onKeyDown={(event) => {
        if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
        event.preventDefault()
        navigate(event.key === 'ArrowUp' ? 'previous' : 'next')
      }}
    >
      <div className={styles.documentToolbar}>
        <button
          type="button"
          disabled={!changes.length}
          title={t('CodingReview.previousChange')}
          onClick={() => navigate('previous')}
        >
          ↑
        </button>
        <button
          type="button"
          disabled={!changes.length}
          title={t('CodingReview.nextChange')}
          onClick={() => navigate('next')}
        >
          ↓
        </button>
        <Checkbox checked={wrap} onChange={(e) => setWrap(e.target.checked)}>
          {t('CodingReview.wrap')}
        </Checkbox>
        {split && (
          <Checkbox
            disabled={wrap}
            checked={sync}
            onChange={(event) => {
              setSync(event.target.checked)
              localStorage.setItem(syncPreference, String(event.target.checked))
            }}
          >
            {t('CodingReview.syncScroll')}
          </Checkbox>
        )}
        <button type="button" disabled={!expanded.size} onClick={() => onExpand(new Set())}>
          {t('CodingReview.collapseContext')}
        </button>
        {file.before.endsWith('\n') !== file.after.endsWith('\n') && <span>{t('CodingReview.eofChanged')}</span>}
      </div>
      <Virtuoso
        ref={list}
        style={{ flex: 1, minHeight: 100 }}
        data={sections}
        rangeChanged={({ startIndex }) => {
          topIndex.current = startIndex
        }}
        increaseViewportBy={200}
        computeItemKey={(_, section) => section.key}
        itemContent={(_, section) => {
          if (section.kind === 'gap') {
            const expand = (direction: 'up' | 'down' | 'all') =>
              onExpand(expandGap(units, section, direction, expanded))
            const count = section.to - section.from
            return (
              <div className={styles.contextGap}>
                {section.from > 0 && (
                  <button
                    type="button"
                    title={t('CodingReview.expandDown', { count: Math.min(count, 5) })}
                    onClick={() => expand('down')}
                  >
                    ↓
                  </button>
                )}
                {section.to < units.length && (
                  <button
                    type="button"
                    title={t('CodingReview.expandUp', { count: Math.min(count, 5) })}
                    onClick={() => expand('up')}
                  >
                    ↑
                  </button>
                )}
                <button type="button" onClick={() => expand('all')}>
                  {t('CodingReview.expandContext', { count })}
                </button>
              </div>
            )
          }
          if (section.kind === 'hunk') {
            const key = `${file.path}:${fileStamp(file)}:${section.key}`
            return (
              <div className={styles.hunkHeader}>
                <span>{section.label}</span>
                <Checkbox checked={viewedHunks.includes(key)} onChange={(e) => onViewHunk(key, e.target.checked)}>
                  {t('CodingReview.viewedHunk')}
                </Checkbox>
              </div>
            )
          }
          const pair = section.unit
          if (layout === 'split')
            return (
              <div>
                <div className={styles.splitPair}>
                  {(['before', 'after'] as const).map((side) => {
                    const row = pair[side]
                    return row ? (
                      <div key={side} className={classNames(styles.splitRow, styles[row.kind])}>
                        {gutter(side, row[side])}
                        {code(row.text, side, row[side]!)}
                        {add(side, row[side]!)}
                      </div>
                    ) : (
                      <div key={side} className={styles.splitPlaceholder} />
                    )
                  })}
                </div>
                {renderAnnotations(pair)}
              </div>
            )
          const row = (pair.after ?? pair.before)!
          const side = row.after !== undefined ? 'after' : 'before'
          return (
            <div>
              <div className={classNames(styles.codeRow, styles[row.kind])}>
                {gutter('before', row.before)}
                {gutter('after', row.after)}
                <span className={styles.sign}>{row.kind === 'added' ? '+' : row.kind === 'removed' ? '−' : ' '}</span>
                {code(row.text, side, row[side]!)}
                {add(side, row[side]!)}
              </div>
              {renderAnnotations(pair)}
            </div>
          )
        }}
      />
      {!wrap && <DiffScroll key={file.path} container={container} widths={widths} split={split} sync={sync} />}
    </div>
  )
}
