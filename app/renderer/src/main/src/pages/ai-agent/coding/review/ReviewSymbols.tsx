import { Fragment, useMemo, useRef, useState } from 'react'
import { useLocalStorageState } from 'ahooks'
import { ChevronRightOutlined, DocumentTextOutlined, XOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { ReviewFile } from './model'
import { searchReviewFiles, type ReferenceHit, type SymbolMatchOptions } from './symbolSearch'
import styles from './ReviewSymbols.module.scss'

interface Props {
  files: ReviewFile[]
  word: string
  active?: ReferenceHit
  match: SymbolMatchOptions
  onMatch: (options: SymbolMatchOptions) => void
  onClear: () => void
  onSelect: (hit: ReferenceHit) => void
}

function snippet({ text, ranges }: ReferenceHit) {
  const start = Math.max(text.length - text.trimStart().length, ranges[0].start - 10)
  const parts = ranges.map((range, index) => (
    <Fragment key={range.start}>
      {text.slice(index ? ranges[index - 1].end : start, range.start)}
      <mark>{text.slice(range.start, range.end)}</mark>
    </Fragment>
  ))
  return (
    <code>
      {text.slice(0, start).trim() && '…'}
      {parts}
      {text.slice(ranges[ranges.length - 1].end)}
    </code>
  )
}

const batch = 200
const defaultHeight = 300

export function ReviewSymbols({ files, word, active, match, onMatch, onClear, onSelect }: Props) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [open, setOpen] = useState(true)
  const [limit, setLimit] = useState(batch)
  const [height, setHeight] = useLocalStorageState('coding-review.symbol-height', { defaultValue: defaultHeight })
  const panel = useRef<HTMLElement>(null)
  const drag = useRef(0)
  const resize = (size: number) => {
    const available = (panel.current?.parentElement?.clientHeight ?? 640) - 184
    return Math.max(120, Math.min(size, available))
  }
  const groups = useMemo(() => {
    const byPath = new Map<string, ReferenceHit[]>()
    const hits = searchReviewFiles(files, word, match)
    for (const hit of hits) {
      const group = byPath.get(hit.path)
      if (group) group.push(hit)
      else byPath.set(hit.path, [hit])
    }
    return { total: hits.length, files: Array.from(byPath) }
  }, [files, word, match])
  let remaining = limit
  return (
    <section
      className={styles.symbols}
      ref={panel}
      aria-label={t('CodingReview.symbols')}
      style={{ height: open ? height : undefined }}
    >
      {open && (
        <div
          className={styles.handle}
          role="separator"
          aria-orientation="horizontal"
          aria-label={t('CodingReview.resizeSymbols')}
          tabIndex={0}
          onDoubleClick={() => setHeight(defaultHeight)}
          onPointerDown={(event) => {
            if (event.button !== 0 || !panel.current) return
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = event.clientY + panel.current.offsetHeight
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId) && panel.current)
              panel.current.style.height = resize(drag.current - event.clientY) + 'px'
          }}
          onPointerUp={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) setHeight(resize(drag.current - event.clientY))
          }}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
            event.preventDefault()
            setHeight(resize((panel.current?.offsetHeight ?? height) + (event.key === 'ArrowUp' ? 16 : -16)))
          }}
        />
      )}
      <div className={styles.head}>
        <button type="button" className={styles.toggle} aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronRightOutlined />
          {t('CodingReview.symbols')}
          {word && (
            <>
              <code title={word}>{word}</code>
              <small>{groups.total}</small>
            </>
          )}
        </button>
        {(['caseSensitive', 'wholeWord'] as const).map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={match[key]}
            title={t('CodingReview.' + key)}
            aria-label={t('CodingReview.' + key)}
            onClick={() => onMatch({ ...match, [key]: !match[key] })}
          >
            {key === 'caseSensitive' ? 'Aa' : '\\b'}
          </button>
        ))}
        {word && (
          <button
            type="button"
            onClick={onClear}
            aria-label={t('CodingReview.clearSymbol')}
            title={t('CodingReview.clearSymbol')}
          >
            <XOutlined />
          </button>
        )}
      </div>
      <div className={styles.results} hidden={!open}>
        {!word && <p>{t('CodingReview.referenceHint')}</p>}
        {word && !groups.total && <p>{t('CodingReview.noSymbols')}</p>}
        {groups.files.map(([path, hits]) => {
          if (remaining <= 0) return null
          const visible = hits.slice(0, remaining)
          remaining -= visible.length
          return (
            <details key={path} open>
              <summary title={path}>
                <ChevronRightOutlined />
                <DocumentTextOutlined />
                <code dir="rtl">
                  <bdi dir="ltr">{path}</bdi>
                </code>
                <small>{hits.length}</small>
              </summary>
              {visible.map((hit) => (
                <button
                  type="button"
                  key={hit.side + hit.line}
                  title={hit.text.trim()}
                  data-kind={hit.kind}
                  aria-current={active === hit ? 'location' : undefined}
                  onClick={() => onSelect(hit)}
                >
                  <span>{hit.line}</span>
                  <small>{t('CodingReview.referenceKind.' + hit.kind)}</small>
                  {snippet(hit)}
                </button>
              ))}
            </details>
          )
        })}
        {groups.total > limit && (
          <button type="button" className={styles.more} onClick={() => setLimit(limit + batch)}>
            {t('CodingReview.moreMatches')}
          </button>
        )}
      </div>
    </section>
  )
}
