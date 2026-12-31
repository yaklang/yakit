import { Checkbox } from '@yakit-libs/yakit-ui'
import { useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { GroupedVirtuoso, type GroupedVirtuosoHandle } from 'react-virtuoso'
import classNames from 'classnames'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { reviewRows, reviewSplitRows } from './model'
import type { ReviewFile, ReviewSide } from './model'
import { fileStamp, snapshotKey } from './reviewState'
import type { DiffUnit } from './sections'
import { DiffScroll } from './DiffScroll'
import { diffSections, expandGap, hasLine, unitsFor } from './sections'
import styles from './CodingReviewPreview.module.scss'

export interface ReviewTarget {
  path: string
  side?: ReviewSide
  line?: number
}
const noContext = new Set<number>()

interface Props {
  files: ReviewFile[]
  folds: Record<string, boolean>
  viewed: string[]
  contexts: Record<string, Set<number>>
  onExpand: (key: string, lines: Set<number>) => void
  onCollapseContexts: () => void
  onVisibleFile: (path: string) => void
  controls: ReactNode
  renderHeader: (file: ReviewFile, collapsed: boolean) => ReactNode
  renderFileComments: (file: ReviewFile) => ReactNode
  layout: string
  wrap: boolean
  sync: boolean
  focus?: ReviewTarget
  renderCode: (file: ReviewFile, text: string, side: ReviewSide, line: number) => ReactNode
  gutter: (file: ReviewFile, side: ReviewSide, line?: number) => ReactNode
  annotationLines: Map<string, { side: ReviewSide; line: number }[]>
  viewedHunks: string[]
  onViewHunk: (key: string, checked: boolean) => void
  renderAnnotations: (file: ReviewFile, unit: DiffUnit) => ReactNode
  onAdd: (file: ReviewFile, side: ReviewSide, line: number) => void
}
export function DiffDocument({
  files,
  folds,
  viewed,
  contexts,
  onExpand,
  onCollapseContexts,
  onVisibleFile,
  controls,
  renderHeader,
  renderFileComments,
  layout,
  wrap,
  sync,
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
  const split = layout === 'split'
  const topIndex = useRef(0)
  // Virtuoso's visible range includes overscan and may not move between adjacent changes.
  const navigationIndex = useRef<number | undefined>(undefined)
  const list = useRef<GroupedVirtuosoHandle>(null)
  const documents = useMemo(
    () =>
      files.map((file) => {
        const units = split ? reviewSplitRows(reviewRows(file)) : unitsFor(reviewRows(file))
        return { file, key: snapshotKey(file), units, sections: diffSections(units, noContext) }
      }),
    [files, split],
  )
  // Virtuoso counts items across all groups, excluding sticky file headers.
  // Every group has a footer, even when its diff is collapsed or unavailable.
  const { groups, counts, changes } = useMemo(() => {
    let start = 0
    const changes: number[] = []
    const counts: number[] = []
    const groups = documents.map(({ file, key, units, sections: initial }) => {
      const collapsed = folds[key] ?? viewed.includes(file.path)
      const expanded = contexts[key] ?? noContext
      const target =
        focus?.path === file.path && focus.side && focus.line ? { side: focus.side, line: focus.line } : undefined
      const annotations = annotationLines.get(file.path)
      const sections =
        collapsed || file.notice
          ? []
          : expanded.size || target || annotations
            ? diffSections(units, expanded, target, annotations)
            : initial
      let inChange = false
      sections.forEach((entry, index) => {
        const changed =
          entry.kind === 'line' && (entry.unit.before?.kind === 'removed' || entry.unit.after?.kind === 'added')
        if (changed && !inChange) changes.push(start + index)
        inChange = changed
      })
      const group = { file, key, units, collapsed, expanded, sections, start }
      counts.push(sections.length + 1)
      start += sections.length + 1
      return group
    })
    return { groups, counts, changes }
  }, [documents, folds, viewed, contexts, focus, annotationLines])
  const groupAt = (index: number) => groups.find((group) => index <= group.start + group.sections.length)
  const jump = (index: number, align: 'center' | 'start') => {
    const group = groupAt(index)
    if (!group) return
    navigationIndex.current = index
    onVisibleFile(group.file.path)
    list.current?.scrollToIndex({ index, align })
  }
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
    jump(index, 'start')
  }
  // A layout switch changes the number of preceding rows. Anchor to source
  // coordinates instead of leaving the scroller at the old pixel offset.
  const previous = useRef({ groups, split, focus: undefined as ReviewTarget | undefined })
  useEffect(() => {
    const prev = previous.current
    previous.current = { groups, split, focus }
    navigationIndex.current = undefined
    if (focus && focus !== prev.focus) {
      const group = groups.find((item) => item.file.path === focus.path)
      if (!group) return
      const { side, line } = focus
      const offset =
        side && line ? group.sections.findIndex((x) => x.kind === 'line' && hasLine(x.unit, side, line)) : -1
      jump(group.start + Math.max(0, offset), offset < 0 ? 'start' : 'center')
      return
    }
    const top = topIndex.current
    const old = prev.groups.find((group) => top <= group.start + group.sections.length)
    const group = old && groups.find((item) => item.key === old.key)
    if (!old || !group) return
    if (old.collapsed !== group.collapsed) {
      jump(group.start, 'start')
    } else if (prev.split !== split || old.start !== group.start) {
      const row = old.sections[top - old.start]
      const offset = group.sections.findIndex((item) => {
        if (!row || row.kind !== 'line') return item.key === row?.key
        const { before, after } = row.unit
        return (
          item.kind === 'line' &&
          (after ? item.unit.after?.after === after.after : item.unit.before?.before === before?.before)
        )
      })
      jump(group.start + Math.max(0, offset), 'start')
    }
  }, [groups, split, focus])
  const widths = useMemo(() => {
    const result = { before: 0, after: 0 }
    if (wrap) return result
    for (const file of files)
      for (const row of reviewRows(file)) {
        const width = Math.ceil(row.text.replace(/\t/g, '    ').replace(/[\u0080-\uffff]/g, '  ').length * 7.3) + 16
        if (row.before !== undefined) result.before = Math.max(result.before, width)
        if (row.after !== undefined) result.after = Math.max(result.after, width)
      }
    return result
  }, [files, wrap])
  const code = (file: ReviewFile, text: string, side: ReviewSide, line: number) => (
    <div className={classNames(styles.codeClip, { [styles.noWrap]: !wrap })} data-diff-side={split ? side : 'after'}>
      <div>{renderCode(file, text, side, line)}</div>
    </div>
  )
  const add = (file: ReviewFile, side: ReviewSide, line: number) => (
    <button
      type="button"
      className={styles.lineAdd}
      aria-label={t('CodingReview.addLine', { side: t(`CodingReview.${side}`), line })}
      onClick={() => onAdd(file, side, line)}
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
        if (event.deltaY) {
          navigationIndex.current = undefined
        }
      }}
      onPointerDown={(event) => {
        if (!(event.target as HTMLElement).closest('button')) navigationIndex.current = undefined
      }}
      onKeyDown={(event) => {
        if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) {
          navigationIndex.current = undefined
          return
        }
        event.preventDefault()
        navigate(event.key === 'ArrowUp' ? 'previous' : 'next')
      }}
    >
      <div className={styles.documentToolbar}>
        {controls}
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
        <button type="button" disabled={!Object.keys(contexts).length} onClick={onCollapseContexts}>
          {t('CodingReview.collapseContext')}
        </button>
        <span className={styles.selectionHint}>{t('CodingReview.selectionHint')}</span>
      </div>
      <GroupedVirtuoso
        ref={list}
        style={{ flex: 1, minHeight: 0 }}
        groupCounts={counts}
        groupContent={(index) => {
          const group = groups[index]
          return group && renderHeader(group.file, group.collapsed)
        }}
        rangeChanged={({ startIndex }) => {
          // A reflow can report new indices before we translate the previous top row.
          if (previous.current.groups !== groups) return
          topIndex.current = startIndex
          // Near the end of the list a short target cannot reach the top.
          const group = groupAt(startIndex)
          if (group && navigationIndex.current === undefined) onVisibleFile(group.file.path)
        }}
        increaseViewportBy={{ top: 0, bottom: 200 }}
        itemContent={(index, groupIndex) => {
          if (!groups[groupIndex]) return null
          const { file, key: fileKey, units, expanded, sections, start, collapsed } = groups[groupIndex]
          const section = sections[index - start]
          if (!section)
            return (
              <div className={styles.fileEnd}>
                {!collapsed &&
                  (file.notice ? (
                    <div role="status" className={styles.reviewNotice}>
                      {t(`CodingReview.notice.${file.notice}`, { defaultValue: file.notice })}
                    </div>
                  ) : (
                    file.before.endsWith('\n') !== file.after.endsWith('\n') && (
                      <div className={styles.eofNotice}>{t('CodingReview.eofChanged')}</div>
                    )
                  ))}
                {!collapsed && renderFileComments(file)}
              </div>
            )
          if (section.kind === 'gap') {
            const expand = (direction: 'up' | 'down' | 'all') =>
              onExpand(fileKey, expandGap(units, section, direction, expanded))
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
                        {gutter(file, side, row[side])}
                        {code(file, row.text, side, row[side]!)}
                        {add(file, side, row[side]!)}
                      </div>
                    ) : (
                      <div key={side} className={styles.splitPlaceholder} />
                    )
                  })}
                </div>
                {renderAnnotations(file, pair)}
              </div>
            )
          const row = (pair.after ?? pair.before)!
          const side = row.after !== undefined ? 'after' : 'before'
          return (
            <div>
              <div className={classNames(styles.codeRow, styles[row.kind])}>
                {gutter(file, 'before', row.before)}
                {gutter(file, 'after', row.after)}
                <span className={styles.sign}>{row.kind === 'added' ? '+' : row.kind === 'removed' ? '−' : ' '}</span>
                {code(file, row.text, side, row[side]!)}
                {add(file, side, row[side]!)}
              </div>
              {renderAnnotations(file, pair)}
            </div>
          )
        }}
      />
      {!wrap && <DiffScroll container={container} widths={widths} split={split} sync={sync} />}
    </div>
  )
}
