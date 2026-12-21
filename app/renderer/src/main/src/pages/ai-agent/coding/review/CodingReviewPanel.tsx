import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { v4 as uuid } from 'uuid'
import classNames from 'classnames'
import { Checkbox } from 'antd'
import { DocumentTextOutlined, PlusOutlined, XOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { YakitSegmented } from '@/components/yakitUI/YakitSegmented/YakitSegmented'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { lineAnchor, reviewFeedback, reviewRows, reviewSplitRows } from './model'
import type { ReviewAnchor, ReviewSide, ReviewSuggestion } from './model'
import { inlineMarks } from './intentflow/inlineDiff'
import { syntaxLines } from './intentflow/syntax'
import { fileStamp, staleSuggestion, emptyReviewDraft, type ReviewDraft } from './reviewState'
import { ReviewFileTree } from './ReviewFileTree'
import { DiffDocument } from './DiffDocument'
import { exportReview } from './exportReview'
import { ReviewCode } from './ReviewCode'
import { searchReviewFiles } from './symbolSearch'
import type { ReviewFile } from './model'
import type { ReactNode } from 'react'
import styles from './CodingReviewPreview.module.scss'

const emptyFile: ReviewFile = { path: '', before: '', after: '' }
const noContext = new Set<number>()

export interface CodingReviewPanelProps {
  files: ReviewFile[]
  onClose: () => void
  toolbar?: ReactNode
  comparisonVersion?: string
  draftState?: ReviewDraft
  onDraftChange?: (change: (draft: ReviewDraft) => ReviewDraft) => void
  draftToolbar?: ReactNode
  onSend?: (ids: string[]) => Promise<void>
  sending?: boolean
}
export default function CodingReviewPanel({
  files,
  onClose,
  toolbar,
  comparisonVersion,
  draftState,
  onDraftChange,
  draftToolbar,
  onSend,
  sending,
}: CodingReviewPanelProps) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const totals = useMemo(() => {
    let added = 0
    let removed = 0
    for (const file of files) {
      for (const row of reviewRows(file)) {
        if (row.kind === 'added') added++
        if (row.kind === 'removed') removed++
      }
    }
    return { added, removed }
  }, [files])
  const [activePath, setActivePath] = useState(files[0]?.path ?? '')
  const [filter, setFilter] = useState('')
  const [layout, setLayout] = useState('unified')
  const [localDraft, setLocalDraft] = useState(emptyReviewDraft)
  const reviewDraft = draftState ?? localDraft
  const updateDraft = onDraftChange ?? setLocalDraft
  const { viewedVersions, viewedHunks, suggestions } = reviewDraft
  const setSuggestions = (change: (items: ReviewSuggestion[]) => ReviewSuggestion[]) =>
    updateDraft((draft) => ({ ...draft, suggestions: change(draft.suggestions) }))
  const setViewedVersions = (change: (items: Record<string, string>) => Record<string, string>) =>
    updateDraft((draft) => ({ ...draft, viewedVersions: change(draft.viewedVersions) }))
  const setViewedHunks = (change: (items: string[]) => string[]) =>
    updateDraft((draft) => ({ ...draft, viewedHunks: change(draft.viewedHunks) }))
  const viewed = files.filter((f) => viewedVersions[f.path] === fileStamp(f)).map((f) => f.path)
  const [showSuggestions, setShowSuggestions] = useState(suggestions.length > 0)
  const [editor, setEditor] = useState<(ReviewAnchor & { id?: string }) | null>(null)
  const [draft, setDraft] = useState('')
  const [selection, setSelection] = useState<ReviewAnchor | null>(null)
  const [preview, setPreview] = useState(false)
  const [previewFeedback, setPreviewFeedback] = useState('')
  const [exportResult, setExportResult] = useState('')
  const searchRef = useRef<HTMLDivElement>(null)
  const [searchScope, setSearchScope] = useState('file')
  const [symbolOpen, setSymbolOpen] = useState(false)
  const [symbolQuery, setSymbolQuery] = useState('')
  const [symbolOptions, setSymbolOptions] = useState({ caseSensitive: true, wholeWord: true })
  const [symbolIndex, setSymbolIndex] = useState(0)
  const [symbolLimit, setSymbolLimit] = useState(100)
  const deferredSymbol = useDeferredValue(symbolQuery.trim())
  const diffRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ side: ReviewSide; start: number } | null>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const file = files.find((item) => item.path === activePath) ?? files[0] ?? emptyFile
  const [folds, setFolds] = useState<Record<string, boolean>>({})
  const [contexts, setContexts] = useState<Record<string, Set<number>>>({})
  const snapshot = (item: ReviewFile) => JSON.stringify([item.path, fileStamp(item)])
  const key = snapshot(file)
  const collapsed = folds[key] ?? viewed.includes(file.path)
  const reveal = (path: string) => {
    const target = files.find((item) => item.path === path)
    if (!target) return
    setActivePath(path)
    setFolds((prev) => ({ ...prev, [snapshot(target)]: false }))
  }
  useEffect(() => {
    if (!files.some((f) => f.path === activePath)) setActivePath(files[0]?.path ?? '')
  }, [files, activePath])
  const syntax = useMemo(
    () => ({ before: syntaxLines(file.before, file.path), after: syntaxLines(file.after, file.path) }),
    [file],
  )
  const rows = useMemo(() => reviewRows(file), [file])
  const pairs = useMemo(() => reviewSplitRows(rows), [rows])
  const changes = useMemo(() => inlineMarks(pairs), [pairs])
  const searchFiles = useMemo(() => (searchScope === 'file' ? [file] : files), [file, files, searchScope])
  const symbolHits = useMemo(
    () => searchReviewFiles(searchFiles, symbolOpen ? deferredSymbol : '', symbolOptions),
    [searchFiles, symbolOpen, deferredSymbol, symbolOptions],
  )
  const symbolHit = symbolHits[symbolIndex]
  useEffect(() => {
    setSymbolIndex(0)
    setSymbolLimit(100)
  }, [symbolHits])
  useEffect(() => {
    if (symbolHit) reveal(symbolHit.path)
  }, [symbolHit])
  useEffect(() => {
    if (symbolOpen) searchRef.current?.querySelector('input')?.focus()
  }, [symbolOpen, searchScope])
  const labels = {
    line: t('CodingReview.line'),
    file: t('CodingReview.file'),
    overall: t('CodingReview.overall'),
    before: t('CodingReview.before'),
    after: t('CodingReview.after'),
  }
  const isStale = (item: ReviewSuggestion) => staleSuggestion(item, files, comparisonVersion)
  const eligible = suggestions.filter((item) => !isStale(item))
  const feedback = reviewFeedback(eligible, labels)
  const selectedCount = eligible.filter((item) => item.selected && !item.resolved).length
  const fileSuggestions = suggestions.filter((item) => item.path === activePath && item.scope === 'file')

  useEffect(() => {
    const stop = () => {
      drag.current = null
    }
    window.addEventListener('mouseup', stop)
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('mouseup', stop)
      window.removeEventListener('blur', stop)
    }
  }, [])

  const pickSymbol = (word: string) => {
    setSearchScope('file')
    setSymbolQuery(word)
    setSymbolOpen(true)
  }
  const renderCode = (text: string, side: ReviewSide, line: number) => (
    <ReviewCode
      text={text}
      side={side}
      line={line}
      changes={changes[side].get(line)}
      tokens={syntax[side][line - 1]}
      query={symbolOpen ? deferredSymbol : ''}
      matchOptions={symbolOptions}
      focused={symbolHit?.path === activePath && symbolHit.side === side && symbolHit.line === line}
      onPickSymbol={pickSymbol}
    />
  )
  const describe = (anchor: ReviewAnchor) => {
    if (anchor.scope === 'overall') return labels.overall
    if (anchor.scope === 'file') return `${labels.file} · ${anchor.path}`
    return `${anchor.path} · ${labels[anchor.side!]} · L${anchor.start}${
      anchor.end !== anchor.start ? `–${anchor.end}` : ''
    }`
  }
  const openEditor = (anchor: ReviewAnchor & { id?: string }, text = '') => {
    setEditor(anchor)
    setDraft(text)
    setPreview(false)
    if (anchor.path) reveal(anchor.path)
    requestAnimationFrame(() => editorRef.current?.scrollIntoView({ block: 'nearest' }))
  }
  const saveSuggestion = () => {
    if (!editor || !draft.trim()) return
    if (editor.id)
      setSuggestions((items) => items.map((item) => (item.id === editor.id ? { ...item, text: draft.trim() } : item)))
    else
      setSuggestions((items) => [
        ...items,
        {
          ...editor,
          id: uuid(),
          text: draft.trim(),
          selected: true,
          comparisonVersion,
          fileVersion: editor.path ? fileStamp(files.find((f) => f.path === editor.path)!) : undefined,
        },
      ])
    setShowSuggestions(true)
    setEditor(null)
    setDraft('')
    setSelection(null)
  }
  const changeFile = (path: string) => {
    reveal(path)
    if (searchScope === 'comparison') setSymbolOpen(false)
    setSelection(null)
    drag.current = null
  }
  const toggleResolved = (id: string) =>
    setSuggestions((items) => items.map((item) => (item.id === id ? { ...item, resolved: !item.resolved } : item)))
  const remove = (id: string) => {
    setSuggestions((items) => items.filter((item) => item.id !== id))
    if (editor?.id === id) {
      setEditor(null)
      setDraft('')
    }
  }
  const gutter = (side: ReviewSide, line?: number) =>
    line === undefined ? (
      <span />
    ) : (
      <button
        type="button"
        className={classNames(styles.lineNumber, {
          [styles.selectedLine]:
            selection?.path === activePath &&
            selection.side === side &&
            line >= selection.start! &&
            line <= selection.end!,
        })}
        aria-label={t('CodingReview.selectLine', { side: labels[side], line })}
        onMouseDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          const start =
            event.shiftKey && selection?.path === activePath && selection.side === side ? selection.start! : line
          drag.current = { side, start }
          setSelection(lineAnchor(file, side, start, line))
        }}
        onMouseEnter={() => {
          if (drag.current?.side === side) setSelection(lineAnchor(file, side, drag.current.start, line))
        }}
        onClick={(event) => {
          if (event.detail === 0) setSelection(lineAnchor(file, side, line, line))
        }}
      >
        {line}
      </button>
    )

  return (
    <section
      onKeyDown={(event) => {
        if (
          (event.metaKey || event.ctrlKey) &&
          event.key.toLowerCase() === 'f' &&
          !(event.target as HTMLElement).closest('[role="dialog"]')
        ) {
          event.preventDefault()
          setSearchScope('comparison')
          setSymbolOpen(true)
          searchRef.current?.querySelector('input')?.focus()
        }
      }}
      className={styles.page}
      aria-label={t('CodingReview.title')}
      data-testid="coding-review-preview"
    >
      <header className={styles.header}>
        <div className={styles.title}>
          <DocumentTextOutlined />
          <strong>{t('CodingReview.title')}</strong>
        </div>
        <div className={styles.comparisonToolbar}>{toolbar}</div>
        <YakitButton
          type={showSuggestions ? 'outline1' : 'outline2'}
          aria-expanded={showSuggestions}
          onClick={() => setShowSuggestions((open) => !open)}
        >
          {t('CodingReview.suggestions')} · {suggestions.length}
        </YakitButton>
        <YakitButton type="text2" icon={<XOutlined />} aria-label={t('CodingReview.close')} onClick={onClose} />
      </header>
      <div className={classNames(styles.content, { [styles.focusDiff]: !showSuggestions })}>
        <aside className={styles.files}>
          <div className={styles.sectionTitle}>
            {t('CodingReview.changedFiles')}
            <span>{files.length}</span>
            <small className={styles.addedText}>+{totals.added}</small>
            <small className={styles.removedText}>−{totals.removed}</small>
          </div>
          <YakitInput
            wrapperClassName={styles.fileSearch}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder={t('CodingReview.filterFiles')}
            allowClear
          />
          <div className={styles.fileList}>
            <ReviewFileTree
              files={files.filter((item) => item.path.toLowerCase().includes(filter.toLowerCase()))}
              activePath={activePath}
              viewed={viewed}
              suggestions={suggestions}
              onSelect={changeFile}
            />
            {!files.some((item) => item.path.toLowerCase().includes(filter.toLowerCase())) && (
              <div className={styles.empty}>{t('CodingReview.noFiles')}</div>
            )}
          </div>
          <div className={styles.fileProgress}>
            {t('CodingReview.viewedCount', { count: viewed.length, total: files.length })}
          </div>
        </aside>
        <main className={styles.diff}>
          <div className={styles.diffToolbar}>
            <span>{t('CodingReview.baseline')}</span>
            {!showSuggestions && (
              <YakitButton type="text2" icon={<PlusOutlined />} onClick={() => openEditor({ scope: 'overall' })}>
                {t('CodingReview.addOverall')}
              </YakitButton>
            )}
            <YakitButton type="text2" aria-expanded={symbolOpen} onClick={() => setSymbolOpen((value) => !value)}>
              {t('CodingReview.symbolSearch')}
            </YakitButton>
            <YakitSegmented
              size="small"
              value={layout}
              onChange={(value) => setLayout(String(value))}
              options={[
                { value: 'unified', label: t('CodingReview.unified') },
                { value: 'split', label: t('CodingReview.split') },
              ]}
            />
          </div>
          {symbolOpen && (
            <section ref={searchRef} className={styles.symbolPanel} aria-label={t('CodingReview.symbolSearch')}>
              <div className={styles.symbolToolbar}>
                <YakitSegmented
                  size="small"
                  value={searchScope}
                  onChange={(value) => setSearchScope(String(value))}
                  options={[
                    { value: 'file', label: t('CodingReview.currentFile') },
                    { value: 'comparison', label: t('CodingReview.comparisonFiles') },
                  ]}
                />
                <YakitInput
                  wrapperClassName={styles.symbolInput}
                  aria-label={t('CodingReview.symbolQuery')}
                  placeholder={t('CodingReview.symbolPlaceholder')}
                  value={symbolQuery}
                  allowClear
                  maxLength={200}
                  onChange={(event) => setSymbolQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setSymbolOpen(false)
                    if (event.key === 'Enter' && symbolHits.length) {
                      event.preventDefault()
                      setSymbolIndex(
                        (index) => (index + (event.shiftKey ? symbolHits.length - 1 : 1)) % symbolHits.length,
                      )
                    }
                  }}
                />
                <Checkbox
                  checked={symbolOptions.caseSensitive}
                  onChange={(event) =>
                    setSymbolOptions((options) => ({ ...options, caseSensitive: event.target.checked }))
                  }
                >
                  {t('CodingReview.caseSensitive')}
                </Checkbox>
                <Checkbox
                  checked={symbolOptions.wholeWord}
                  onChange={(event) => setSymbolOptions((options) => ({ ...options, wholeWord: event.target.checked }))}
                >
                  {t('CodingReview.wholeWord')}
                </Checkbox>
                <span aria-live="polite">
                  {t('CodingReview.symbolCount', {
                    current: symbolHit ? symbolIndex + 1 : 0,
                    total: symbolHits.length,
                  })}
                </span>
                <YakitButton
                  type="text2"
                  aria-label={t('CodingReview.previousMatch')}
                  disabled={!symbolHits.length}
                  onClick={() => setSymbolIndex((index) => (index + symbolHits.length - 1) % symbolHits.length)}
                >
                  ↑
                </YakitButton>
                <YakitButton
                  type="text2"
                  aria-label={t('CodingReview.nextMatch')}
                  disabled={!symbolHits.length}
                  onClick={() => setSymbolIndex((index) => (index + 1) % symbolHits.length)}
                >
                  ↓
                </YakitButton>
              </div>
              <div className={styles.symbolScope}>
                {searchScope === 'file'
                  ? t('CodingReview.symbolScope', { file: activePath.split('/').pop() })
                  : t('CodingReview.comparisonScope')}
              </div>
              <div className={styles.symbolResults}>
                {symbolHits.slice(0, symbolLimit).map((hit, index) => (
                  <button
                    type="button"
                    key={`${hit.path}:${hit.side}:${hit.line}`}
                    className={classNames(styles.symbolResult, { [styles.activeSymbol]: symbolIndex === index })}
                    onClick={() => {
                      reveal(hit.path)
                      setSymbolIndex(index)
                    }}
                  >
                    <span>
                      {searchScope === 'comparison' && `${hit.path} · `}
                      {labels[hit.side]} L{hit.line}
                    </span>
                    <code>{hit.text.slice(Math.max(0, hit.ranges[0].start - 30), hit.ranges[0].end + 70)}</code>
                  </button>
                ))}
                {symbolHits.length > symbolLimit && (
                  <YakitButton type="text2" onClick={() => setSymbolLimit((limit) => limit + 100)}>
                    {t('CodingReview.moreMatches')}
                  </YakitButton>
                )}
                {!symbolHits.length && (
                  <p>{symbolQuery.trim() ? t('CodingReview.noSymbols') : t('CodingReview.symbolHint')}</p>
                )}
              </div>
            </section>
          )}
          <div className={styles.diffScroll} ref={diffRef}>
            <div className={styles.fileHeader}>
              <button
                type="button"
                className={styles.fileToggle}
                aria-expanded={!collapsed}
                disabled={!file.path}
                title={file.path}
                onClick={() => setFolds((prev) => ({ ...prev, [key]: !collapsed }))}
              >
                <span aria-hidden="true">{collapsed ? '▸' : '▾'}</span>
                <strong>{file.path}</strong>
              </button>
              <YakitButton
                type="text2"
                disabled={!file.path}
                onClick={() => openEditor({ scope: 'file', path: activePath })}
              >
                {t('CodingReview.addFile')}
              </YakitButton>
              <Checkbox
                checked={viewed.includes(activePath)}
                disabled={!file.path}
                onChange={(event) => {
                  const checked = event.target.checked
                  setFolds((prev) => ({ ...prev, [key]: checked }))
                  setViewedVersions((items) => ({ ...items, [file.path]: checked ? fileStamp(file) : '' }))
                }}
              >
                {t('CodingReview.viewed')}
              </Checkbox>
            </div>
            {file.path && !collapsed && !file.notice && (
              <div className={styles.selectionHint}>{t('CodingReview.selectionHint')}</div>
            )}
            {!collapsed && file.notice && (
              <div role="status" className={styles.reviewNotice}>
                {t(`CodingReview.notice.${file.notice}`, { defaultValue: file.notice })}
              </div>
            )}
            {!file.path && <div className={styles.empty}>{t('CodingReview.noChanges')}</div>}
            {file.path && !collapsed && !file.notice && (
              <DiffDocument
                expanded={contexts[key] ?? noContext}
                onExpand={(lines) => setContexts((prev) => ({ ...prev, [key]: lines }))}
                file={file}
                layout={layout}
                focus={
                  (symbolHit?.path === activePath ? symbolHit : undefined) ??
                  (selection?.path === activePath && selection.side
                    ? { side: selection.side, line: selection.start! }
                    : undefined)
                }
                renderCode={renderCode}
                gutter={gutter}
                annotationLines={suggestions
                  .filter((x) => x.scope === 'line' && x.path === activePath && !isStale(x))
                  .map((x) => ({ side: x.side!, line: x.end! }))}
                viewedHunks={viewedHunks}
                onViewHunk={(key, checked) =>
                  setViewedHunks((items) => (checked ? [...new Set([...items, key])] : items.filter((x) => x !== key)))
                }
                renderAnnotations={(unit) =>
                  suggestions
                    .filter(
                      (item) =>
                        item.scope === 'line' &&
                        !isStale(item) &&
                        item.path === activePath &&
                        item.side &&
                        unit[item.side]?.[item.side] === item.end,
                    )
                    .map((item) => (
                      <article
                        key={item.id}
                        data-testid="inline-review-suggestion"
                        className={classNames(styles.inlineSuggestion, { [styles.resolvedSuggestion]: item.resolved })}
                      >
                        <div className={styles.commentHeading}>
                          <span>{describe(item)}</span>
                          <YakitButton type="text2" size="small" onClick={() => openEditor(item, item.text)}>
                            {t('CodingReview.edit')}
                          </YakitButton>
                          <YakitButton type="text2" size="small" onClick={() => toggleResolved(item.id)}>
                            {t(item.resolved ? 'CodingReview.reopen' : 'CodingReview.resolve')}
                          </YakitButton>
                        </div>
                        <p>{item.text}</p>
                      </article>
                    ))
                }
                onAdd={(side, line) => openEditor(lineAnchor(file, side, line, line))}
              />
            )}
            {!collapsed && selection?.path === activePath && (
              <div className={styles.rangeBar}>
                <span>{describe(selection)}</span>
                <YakitButton size="small" onClick={() => openEditor(selection)}>
                  {t('CodingReview.addRange')}
                </YakitButton>
                <YakitButton size="small" type="text2" onClick={() => setSelection(null)}>
                  {t('CodingReview.cancel')}
                </YakitButton>
              </div>
            )}
            {editor && (
              <div className={styles.editor} ref={editorRef}>
                <div className={styles.sectionTitle}>
                  {editor.id ? t('CodingReview.edit') : t('CodingReview.newSuggestion')}
                  <span>{describe(editor)}</span>
                </div>
                {editor.snippet && <pre>{editor.snippet}</pre>}
                <YakitInput.TextArea
                  autoFocus
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  aria-label={t('CodingReview.suggestionContent')}
                  placeholder={t('CodingReview.placeholder')}
                  autoSize={{ minRows: 3, maxRows: 7 }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                      event.preventDefault()
                      saveSuggestion()
                    }
                  }}
                />
                <div className={styles.editorActions}>
                  <span>⌘ / Ctrl + Enter</span>
                  <YakitButton
                    type="text2"
                    onClick={() => {
                      setEditor(null)
                      setDraft('')
                    }}
                  >
                    {t('CodingReview.cancel')}
                  </YakitButton>
                  <YakitButton disabled={!draft.trim()} onClick={saveSuggestion}>
                    {t('CodingReview.save')}
                  </YakitButton>
                </div>
              </div>
            )}
            {fileSuggestions.length > 0 && (
              <div className={styles.fileComments}>
                <div className={styles.sectionTitle}>
                  {t('CodingReview.fileSuggestions')}
                  <span>{fileSuggestions.length}</span>
                </div>
                {fileSuggestions.map((item) => (
                  <article key={item.id} className={styles.inlineSuggestion}>
                    <div className={styles.commentHeading}>
                      <span>{describe(item)}</span>
                      <YakitButton type="text2" size="small" onClick={() => openEditor(item, item.text)}>
                        {t('CodingReview.edit')}
                      </YakitButton>
                    </div>
                    <p>{item.text}</p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </main>
        <aside className={styles.suggestions} hidden={!showSuggestions}>
          <div className={styles.sectionTitle}>
            {t('CodingReview.suggestions')}
            <span>{suggestions.length}</span>
          </div>
          <YakitButton type="outline2" icon={<PlusOutlined />} onClick={() => openEditor({ scope: 'overall' })}>
            {t('CodingReview.addOverall')}
          </YakitButton>
          <div className={styles.suggestionList}>
            {!suggestions.length && (
              <div className={styles.empty}>
                <DocumentTextOutlined />
                <strong>{t('CodingReview.emptyTitle')}</strong>
                <p>{t('CodingReview.emptyHint')}</p>
              </div>
            )}
            {suggestions.map((item) => (
              <article key={item.id} className={styles.suggestion}>
                <Checkbox
                  checked={item.selected && !item.resolved && !isStale(item)}
                  disabled={item.resolved || isStale(item)}
                  onChange={(event) =>
                    setSuggestions((items) =>
                      items.map((value) =>
                        value.id === item.id ? { ...value, selected: event.target.checked } : value,
                      ),
                    )
                  }
                >
                  {labels[item.scope]}
                </Checkbox>
                {item.path && (
                  <button
                    className={styles.location}
                    disabled={isStale(item)}
                    type="button"
                    onClick={() => {
                      changeFile(item.path!)
                      if (item.scope === 'line') setSelection(item)
                    }}
                  >
                    {item.path.split('/').pop()}
                    {item.scope === 'line' ? ` · L${item.start}${item.end !== item.start ? `–${item.end}` : ''}` : ''}
                  </button>
                )}
                {isStale(item) && (
                  <div role="status" className={styles.reviewNotice}>
                    {t('CodingReview.stale')}
                  </div>
                )}
                <p>{item.text}</p>
                <div className={styles.suggestionActions}>
                  {isStale(item) && (
                    <YakitButton
                      size="small"
                      type="text2"
                      onClick={() =>
                        setSuggestions((items) =>
                          items.map((value) =>
                            value.id === item.id
                              ? {
                                  ...value,
                                  scope: 'overall',
                                  path: undefined,
                                  side: undefined,
                                  start: undefined,
                                  end: undefined,
                                  snippet: undefined,
                                  fileVersion: undefined,
                                  comparisonVersion,
                                }
                              : value,
                          ),
                        )
                      }
                    >
                      {t('CodingReview.reconfirm')}
                    </YakitButton>
                  )}
                  <YakitButton size="small" type="text2" onClick={() => toggleResolved(item.id)}>
                    {t(item.resolved ? 'CodingReview.reopen' : 'CodingReview.resolve')}
                  </YakitButton>
                  <YakitButton size="small" type="text2" onClick={() => openEditor(item, item.text)}>
                    {t('CodingReview.edit')}
                  </YakitButton>
                  <YakitButton size="small" type="text2" onClick={() => remove(item.id)}>
                    {t('CodingReview.delete')}
                  </YakitButton>
                </div>
              </article>
            ))}
          </div>
          <div className={styles.sendBar}>
            {draftToolbar}
            <div className={styles.suggestionActions}>
              {(['md', 'json'] as const).map((format) => (
                <YakitButton
                  key={format}
                  type="text2"
                  onClick={() => {
                    const content =
                      format === 'json'
                        ? JSON.stringify({ comparisonVersion, ...reviewDraft }, null, 2)
                        : reviewFeedback(
                            suggestions.map((item) => ({
                              ...item,
                              selected: true,
                              resolved: false,
                              text: `${isStale(item) ? '[STALE] ' : ''}${item.resolved ? '[RESOLVED] ' : ''}${item.text}`,
                            })),
                            labels,
                          )
                    void exportReview(content, format)
                      .then((path) => {
                        if (path) setExportResult(path)
                      })
                      .catch((error) => setExportResult(String(error)))
                  }}
                >
                  {t('CodingReview.export')} {format.toUpperCase()}
                </YakitButton>
              ))}
            </div>
            {exportResult && <small role="status">{exportResult}</small>}
            <span>{t('CodingReview.selectedCount', { count: selectedCount })}</span>
            <YakitButton
              disabled={!selectedCount || sending}
              onClick={() => {
                setPreviewFeedback(feedback)
                setPreview(true)
              }}
            >
              {t('CodingReview.previewFeedback')}
            </YakitButton>
            <small>{t('CodingReview.sendHint')}</small>
          </div>
        </aside>
      </div>
      <YakitModal
        open={preview}
        title={t('CodingReview.nextTurn')}
        subTitle={t('CodingReview.sendHint')}
        width={760}
        centered
        onCancel={() => setPreview(false)}
        footer={
          <>
            <YakitButton type="outline2" onClick={() => setPreview(false)}>
              {t('CodingReview.back')}
            </YakitButton>
            {onSend && (
              <YakitButton
                loading={sending}
                disabled={!selectedCount}
                onClick={() => {
                  void onSend(eligible.filter((item) => item.selected && !item.resolved).map((item) => item.id))
                }}
              >
                {t('CodingReview.send')}
              </YakitButton>
            )}
          </>
        }
      >
        <div className={styles.feedback}>
          {draftToolbar}
          <p>{t('CodingReview.feedbackHint')}</p>
          <pre data-testid="review-feedback">{previewFeedback}</pre>
        </div>
      </YakitModal>
    </section>
  )
}
