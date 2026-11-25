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
import { diffSections, hasLine, unitsFor } from './sections'
import styles from './CodingReviewPreview.module.scss'

interface Props {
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
  const [expanded, setExpanded] = useState(new Set<number>())
  const [wrap, setWrap] = useState(true)
  const [horizontal, setHorizontal] = useState(0)
  const list = useRef<VirtuosoHandle>(null)
  const units = useMemo(
    () => (layout === 'split' ? reviewSplitRows(reviewRows(file)) : unitsFor(reviewRows(file))),
    [file, layout],
  )
  const sections = useMemo(
    () => diffSections(units, expanded, focus, annotationLines),
    [units, expanded, focus, annotationLines],
  )
  useEffect(() => setExpanded(new Set()), [file, layout])
  useEffect(() => {
    if (!focus) return
    const index = sections.findIndex((x) => x.kind === 'line' && hasLine(x.unit, focus.side, focus.line))
    if (index >= 0) list.current?.scrollToIndex({ index, align: 'center' })
  }, [sections, focus])
  const width = useMemo(
    () =>
      Math.min(
        100000,
        units.reduce((max, u) => Math.max(max, u.before?.text.length ?? 0, u.after?.text.length ?? 0), 1) * 7.3 + 30,
      ),
    [units],
  )
  const code = (text: string, side: ReviewSide, line: number) => (
    <div className={classNames(styles.codeClip, { [styles.noWrap]: !wrap })}>
      <div style={!wrap ? { transform: `translateX(-${horizontal}px)`, width: `${width}px` } : undefined}>
        {renderCode(text, side, line)}
      </div>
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
    <>
      <div className={styles.documentToolbar}>
        <Checkbox
          checked={wrap}
          onChange={(e) => {
            setWrap(e.target.checked)
            setHorizontal(0)
          }}
        >
          {t('CodingReview.wrap')}
        </Checkbox>
        <button type="button" onClick={() => setExpanded(new Set())}>
          {t('CodingReview.collapseContext')}
        </button>
        {file.before.endsWith('\n') !== file.after.endsWith('\n') && <span>{t('CodingReview.eofChanged')}</span>}
      </div>
      <Virtuoso
        ref={list}
        style={{ flex: 1, minHeight: 100 }}
        data={sections}
        increaseViewportBy={200}
        computeItemKey={(_, section) => section.key}
        itemContent={(_, section) => {
          if (section.kind === 'gap')
            return (
              <button
                className={styles.contextGap}
                type="button"
                onClick={() =>
                  setExpanded((previous) => {
                    const next = new Set(previous)
                    for (let i = section.from; i < Math.min(section.to, section.from + 20); i++) next.add(i)
                    return next
                  })
                }
              >
                {t('CodingReview.expandContext', { count: section.to - section.from })}
              </button>
            )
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
      {!wrap && (
        <div className={styles.horizontalScroll} onScroll={(e) => setHorizontal(e.currentTarget.scrollLeft)}>
          <div style={{ width: `calc(${width}px + ${layout === 'split' ? '50%' : '0%'} + 100px)`, height: 1 }} />
        </div>
      )}
    </>
  )
}
