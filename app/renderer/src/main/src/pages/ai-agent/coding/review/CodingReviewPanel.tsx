import { Checkbox, type InputRef } from '@yakit-libs/yakit-ui'
import { startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { v4 as uuid } from 'uuid'
import classNames from 'classnames'
import { useLocalStorageState, useSize } from 'ahooks'
import {
  ArrowLeftOutlined,
  DocumentTextOutlined,
  ChevronDoubleLeftOutlined,
  ChevronDoubleRightOutlined,
  PlusOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { YakitSegmented } from '@/components/yakitUI/YakitSegmented/YakitSegmented'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { lineAnchor, reviewFeedback, reviewRows, reviewSplitRows } from './model'
import type { ReviewAnchor, ReviewSide, ReviewSuggestion } from './model'
import { inlineMarks } from './intentflow/inlineDiff'
import { syntaxLines } from './intentflow/syntax'
import { snapshotKey, fileStamp, staleSuggestion, emptyReviewDraft, type ReviewDraft } from './reviewState'
import { ReviewFileTree } from './ReviewFileTree'
import { indexReviewTree, reviewTree } from './fileTree'
import { DiffDocument, type ReviewTarget } from './DiffDocument'
import { exportReview } from './exportReview'
import { ReviewCode } from './ReviewCode'
import { ReviewSymbols } from './ReviewSymbols'
import { searchReviewFiles, type ReferenceHit, type SymbolMatchOptions } from './symbolSearch'
import type { ReviewFile } from './model'
import type { ReactNode } from 'react'
import styles from './CodingReviewPreview.module.scss'

// Tokenize only files whose code has actually entered the virtual viewport.
const highlights = new WeakMap<ReviewFile, ReturnType<typeof highlightFile>>()
function highlightFile(file: ReviewFile) {
  return {
    before: syntaxLines(file.before, file.path),
    after: syntaxLines(file.after, file.path),
    changes: inlineMarks(reviewSplitRows(reviewRows(file))),
  }
}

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
  files: sourceFiles,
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
  const tree = useMemo(() => reviewTree(sourceFiles), [sourceFiles])
  const { files, directories } = useMemo(() => indexReviewTree(tree), [tree])
  const treeRef = useRef<{ revealPath: (path: string) => void }>(null)
  const [activePath, setActivePath] = useState(files[0]?.path ?? '')
  const [destination, setDestination] = useState<ReviewTarget>()
  const [layout, setLayout] = useLocalStorageState('coding-review.layout', {
    defaultValue: 'split',
    listenStorageChange: true,
  })
  const [wrap, setWrap] = useLocalStorageState('coding-review.wrap', { defaultValue: false, listenStorageChange: true })
  const [sync, setSync] = useLocalStorageState('coding-review.sync-horizontal', {
    defaultValue: false,
    listenStorageChange: true,
  })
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
  const viewed = useMemo(
    () => files.filter((f) => viewedVersions[f.path] === fileStamp(f)).map((f) => f.path),
    [files, viewedVersions],
  )
  const pageRef = useRef<HTMLElement>(null)
  const compact = (useSize(pageRef)?.width || window.innerWidth) < 1100
  const [filesOpen, setFilesOpen] = useState<boolean>()
  const [showSuggestions, setShowSuggestions] = useState(suggestions.length > 0)
  const showFiles = (filesOpen ?? !compact) && !(compact && showSuggestions)
  useEffect(() => {
    pageRef.current?.focus({ preventScroll: true })
  }, [])
  const [editor, setEditor] = useState<(ReviewAnchor & { id?: string }) | null>(null)
  const [draft, setDraft] = useState('')
  const [selection, setSelection] = useState<(ReviewAnchor & { id?: string }) | null>(null)
  const [preview, setPreview] = useState(false)
  const [exportResult, setExportResult] = useState('')
  const [word, setWord] = useState('')
  const [reference, setReference] = useState<ReferenceHit>()
  const [match, setMatch] = useLocalStorageState<SymbolMatchOptions>('coding-review.symbol-match', {
    defaultValue: { caseSensitive: true, wholeWord: true },
  })
  const searchRef = useRef<InputRef>(null)
  const [searchScope, setSearchScope] = useState('file')
  const [symbolOpen, setSymbolOpen] = useState(false)
  const [symbolQuery, setSymbolQuery] = useState('')
  const [symbolOptions, setSymbolOptions] = useState({ caseSensitive: true, wholeWord: true })
  const [symbolIndex, setSymbolIndex] = useState(0)
  const [symbolLimit, setSymbolLimit] = useState(100)
  const deferredSymbol = useDeferredValue(symbolQuery.trim())
  const [searchPath, setSearchPath] = useState(activePath)
  const drag = useRef<{ path: string; side: ReviewSide; start: number } | null>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const [folds, setFolds] = useState<Record<string, boolean>>({})
  const [contexts, setContexts] = useState<Record<string, Set<number>>>({})
  const reveal = (path: string, location?: { side?: ReviewSide; line?: number }) => {
    const target = files.find((item) => item.path === path)
    if (!target) return
    treeRef.current?.revealPath(path)
    setActivePath(path)
    setDestination({ path, side: location?.side, line: location?.line })
    setFolds((prev) => ({ ...prev, [snapshotKey(target)]: false }))
  }
  useEffect(() => {
    if (!files.some((f) => f.path === activePath)) setActivePath(files[0]?.path ?? '')
  }, [files, activePath])
  const searchFiles = useMemo(
    () => (searchScope === 'file' ? files.filter((f) => f.path === searchPath) : files),
    [searchPath, files, searchScope],
  )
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
    if (symbolHit) reveal(symbolHit.path, symbolHit)
  }, [symbolHit])
  useEffect(() => {
    if (symbolOpen) searchRef.current?.focus()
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
  const annotationLines = useMemo(() => {
    const lines = new Map<string, { side: ReviewSide; line: number }[]>()
    for (const item of suggestions) {
      if (
        item.scope !== 'line' ||
        !item.path ||
        !item.side ||
        !item.end ||
        staleSuggestion(item, files, comparisonVersion)
      )
        continue
      const entries = lines.get(item.path) ?? []
      entries.push({ side: item.side, line: item.end })
      lines.set(item.path, entries)
    }
    return lines
  }, [suggestions, files, comparisonVersion])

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

  const pickSymbol = (next: string) => {
    setSymbolOpen(false)
    startTransition(() => setWord(next === word ? '' : next))
    setReference(undefined)
    if (compact) setShowSuggestions(false)
    setFilesOpen(true)
  }
  const activeHit = symbolOpen ? symbolHit : reference
  const renderCode = (file: ReviewFile, text: string, side: ReviewSide, line: number) => {
    let syntax = highlights.get(file)
    if (!syntax) {
      syntax = highlightFile(file)
      highlights.set(file, syntax)
    }
    return (
      <ReviewCode
        text={text}
        side={side}
        line={line}
        changes={syntax.changes[side].get(line)}
        tokens={syntax[side][line - 1]}
        query={symbolOpen ? (searchScope === 'file' && searchPath !== file.path ? '' : deferredSymbol) : word}
        matchOptions={symbolOpen ? symbolOptions : match}
        focused={activeHit?.path === file.path && activeHit.side === side && activeHit.line === line}
        onPickSymbol={pickSymbol}
      />
    )
  }
  const describe = (anchor: ReviewAnchor) => {
    if (anchor.scope === 'overall') return labels.overall
    if (anchor.scope === 'file') return `${labels.file} · ${anchor.path}`
    return `${anchor.path} · ${labels[anchor.side!]} · L${anchor.start}${
      anchor.end !== anchor.start ? `–${anchor.end}` : ''
    }`
  }
  const openEditor = (anchor: ReviewAnchor & { id?: string }, text = '') => {
    // 刷新可能移除文件或替换其内容，建议始终绑定用户选中时的代码。
    setEditor({ comparisonVersion, ...anchor })
    setDraft(text)
    setPreview(false)
    if (anchor.id && anchor.path) reveal(anchor.path, { side: anchor.side, line: anchor.start })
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
        },
      ])
    setShowSuggestions(true)
    setEditor(null)
    setDraft('')
    setSelection(null)
  }
  const changeFile = (path: string, location?: { side?: ReviewSide; line?: number }) => {
    reveal(path, location)
    setReference(undefined)
    setSymbolOpen(false)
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
  const gutter = (file: ReviewFile, side: ReviewSide, line?: number) =>
    line === undefined ? (
      <span />
    ) : (
      <button
        type="button"
        className={classNames(styles.lineNumber, {
          [styles.selectedLine]:
            selection?.path === file.path &&
            selection.side === side &&
            line >= selection.start! &&
            line <= selection.end!,
        })}
        aria-label={t('CodingReview.selectLine', { side: labels[side], line })}
        onMouseDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          const start =
            event.shiftKey && selection?.path === file.path && selection.side === side ? selection.start! : line
          drag.current = { path: file.path, side, start }
          setSelection(lineAnchor(file, side, start, line))
        }}
        onMouseEnter={(event) => {
          if (event.buttons === 1 && drag.current?.path === file.path && drag.current.side === side) {
            setSelection(lineAnchor(file, side, drag.current.start, line))
          }
        }}
        onClick={(event) => {
          if (event.detail === 0) setSelection(lineAnchor(file, side, line, line))
        }}
      >
        {line}
      </button>
    )

  const renderHeader = (file: ReviewFile, collapsed: boolean) => {
    const nameStart = file.path.lastIndexOf('/') + 1
    const toggle = (next: boolean) => {
      setFolds((prev) => ({ ...prev, [snapshotKey(file)]: next }))
      if (next && selection?.path === file.path) setSelection(null)
    }
    return (
      <div className={styles.fileHeader} data-review-file={file.path}>
        <button
          type="button"
          className={styles.fileToggle}
          aria-expanded={!collapsed}
          title={file.path}
          onClick={() => toggle(!collapsed)}
        >
          <span aria-hidden="true">{collapsed ? '▸' : '▾'}</span>
          <span className={styles.filePath}>
            {nameStart > 0 && <span>{file.path.slice(0, nameStart)}</span>}
            <strong>{file.path.slice(nameStart)}</strong>
          </span>
        </button>
        <YakitButton
          type="text2"
          onClick={() => openEditor({ scope: 'file', path: file.path, fileVersion: fileStamp(file) })}
        >
          {t('CodingReview.addFile')}
        </YakitButton>
        <Checkbox
          checked={viewed.includes(file.path)}
          onChange={(event) => {
            const checked = event.target.checked
            toggle(checked)
            setViewedVersions((items) => ({ ...items, [file.path]: checked ? fileStamp(file) : '' }))
          }}
        >
          {t('CodingReview.viewed')}
        </Checkbox>
        <YakitButton
          type="text2"
          aria-expanded={symbolOpen && searchPath === file.path}
          onClick={() => {
            setSearchPath(file.path)
            setSearchScope('file')
            setSymbolOpen(!symbolOpen || searchPath !== file.path)
          }}
        >
          {t('CodingReview.symbolSearch')}
        </YakitButton>
      </div>
    )
  }
  const renderFileComments = (file: ReviewFile) => {
    const fileSuggestions = suggestions.filter(
      (item) => item.path === file.path && item.scope === 'file' && !isStale(item),
    )
    if (!fileSuggestions.length) return null
    return (
      <div className={styles.fileComments}>
        <div className={styles.sectionTitle}>
          {t('CodingReview.fileSuggestions')}
          <span>{fileSuggestions.length}</span>
        </div>
        {fileSuggestions.map((item) => (
          <article
            key={item.id}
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
        ))}
      </div>
    )
  }
  return (
    <section
      ref={pageRef}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (
          event.key === 'Escape' &&
          !event.defaultPrevented &&
          !editor &&
          !preview &&
          !(event.target as HTMLElement).closest('input, textarea, [role="dialog"], .ant-select')
        ) {
          if (symbolOpen) setSymbolOpen(false)
          else onClose()
          return
        }
        if (
          (event.metaKey || event.ctrlKey) &&
          event.key.toLowerCase() === 'f' &&
          !(event.target as HTMLElement).closest('[role="dialog"]')
        ) {
          event.preventDefault()
          setSearchPath(activePath)
          setSearchScope('comparison')
          setSymbolOpen(true)
          searchRef.current?.focus()
        }
      }}
      className={styles.page}
      aria-label={t('CodingReview.title')}
      data-testid="coding-review-preview"
    >
      <header className={styles.header}>
        <YakitButton type="text2" icon={<ArrowLeftOutlined />} onClick={onClose}>
          {t('CodingReview.close')}
        </YakitButton>
        <div className={styles.title}>
          <strong>{t('CodingReview.title')}</strong>
        </div>
        <div className={styles.comparisonToolbar}>{toolbar}</div>
        <div className={styles.viewOptions} role="group" aria-label={t('CodingReview.viewOptions')}>
          <YakitSegmented
            size="small"
            value={layout}
            onChange={(value) => setLayout(String(value))}
            options={[
              { value: 'split', label: t('CodingReview.split') },
              { value: 'unified', label: t('CodingReview.unified') },
            ]}
          />
          <button type="button" aria-pressed={wrap} onClick={() => setWrap(!wrap)} title={t('CodingReview.wrapAll')}>
            {t('CodingReview.wrap')}
          </button>
          {layout === 'split' && (
            <button
              type="button"
              disabled={wrap}
              aria-pressed={sync}
              title={t(wrap ? 'CodingReview.syncDisabled' : 'CodingReview.syncScroll')}
              onClick={() => setSync(!sync)}
            >
              {t('CodingReview.syncScroll')}
            </button>
          )}
        </div>
        {!showSuggestions && (
          <YakitButton type="text2" icon={<PlusOutlined />} onClick={() => openEditor({ scope: 'overall' })}>
            {t('CodingReview.addOverall')}
          </YakitButton>
        )}
        <YakitButton
          type={showSuggestions ? 'outline1' : 'outline2'}
          aria-expanded={showSuggestions}
          onClick={() => setShowSuggestions((open) => !open)}
        >
          {t('CodingReview.suggestions')} · {suggestions.length}
        </YakitButton>
      </header>
      <div className={styles.content}>
        <aside className={styles.files} hidden={!showFiles} aria-label={t('CodingReview.changedFiles')}>
          <ReviewFileTree
            tree={tree}
            files={files}
            directories={directories}
            ref={treeRef}
            activePath={activePath}
            viewed={viewed}
            suggestions={suggestions}
            onSelect={changeFile}
          />
          <div className={styles.fileProgress}>
            {t('CodingReview.viewedCount', { count: viewed.length, total: files.length })}
          </div>
          <ReviewSymbols
            key={word}
            files={files}
            word={word}
            active={reference}
            match={match}
            onMatch={(next) => {
              setReference(undefined)
              setMatch(next)
            }}
            onClear={() => pickSymbol('')}
            onSelect={(hit) => {
              changeFile(hit.path, hit)
              setReference(hit)
            }}
          />
        </aside>
        <main className={styles.diff}>
          {symbolOpen && (
            <section className={styles.symbolPanel} aria-label={t('CodingReview.symbolSearch')}>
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
                  ref={searchRef}
                  wrapperClassName={styles.symbolInput}
                  aria-label={t('CodingReview.symbolQuery')}
                  placeholder={t('CodingReview.symbolPlaceholder')}
                  value={symbolQuery}
                  allowClear
                  maxLength={200}
                  onChange={(event) => setSymbolQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.stopPropagation()
                      setSymbolOpen(false)
                      pageRef.current?.focus({ preventScroll: true })
                    }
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
                  ? t('CodingReview.symbolScope', { file: searchPath.split('/').pop() })
                  : t('CodingReview.comparisonScope')}
              </div>
              <div className={styles.symbolResults}>
                {symbolHits.slice(0, symbolLimit).map((hit, index) => (
                  <button
                    type="button"
                    key={`${hit.path}:${hit.side}:${hit.line}`}
                    className={classNames(styles.symbolResult, { [styles.activeSymbol]: symbolIndex === index })}
                    onClick={() => {
                      reveal(hit.path, hit)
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
          <div className={styles.diffScroll}>
            {!files.length && <div className={styles.empty}>{t('CodingReview.noChanges')}</div>}
            {files.length > 0 && (
              <DiffDocument
                files={files}
                folds={folds}
                viewed={viewed}
                contexts={contexts}
                onExpand={(key, lines) => setContexts((prev) => ({ ...prev, [key]: lines }))}
                onCollapseContexts={() => setContexts({})}
                onVisibleFile={setActivePath}
                controls={
                  <YakitButton
                    type="text2"
                    title={t(showFiles ? 'CodingReview.hideFiles' : 'CodingReview.showFiles')}
                    aria-label={t(showFiles ? 'CodingReview.hideFiles' : 'CodingReview.showFiles')}
                    aria-expanded={showFiles}
                    onClick={() => {
                      if (compact) setShowSuggestions(false)
                      setFilesOpen(!showFiles)
                    }}
                    icon={showFiles ? <ChevronDoubleLeftOutlined /> : <ChevronDoubleRightOutlined />}
                  />
                }
                renderHeader={renderHeader}
                renderFileComments={renderFileComments}
                layout={layout}
                wrap={wrap}
                sync={sync}
                focus={destination}
                renderCode={renderCode}
                gutter={gutter}
                annotationLines={annotationLines}
                viewedHunks={viewedHunks}
                onViewHunk={(key, checked) =>
                  setViewedHunks((items) => (checked ? [...new Set([...items, key])] : items.filter((x) => x !== key)))
                }
                renderAnnotations={(file, unit) =>
                  suggestions
                    .filter(
                      (item) =>
                        item.scope === 'line' &&
                        !isStale(item) &&
                        item.path === file.path &&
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
                onAdd={(file, side, line) => openEditor(lineAnchor(file, side, line, line))}
              />
            )}
            {selection && !editor && (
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
                      changeFile(item.path!, { side: item.side, line: item.start })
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
            <YakitButton disabled={!selectedCount || sending} onClick={() => setPreview(true)}>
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
          <pre data-testid="review-feedback">{feedback}</pre>
        </div>
      </YakitModal>
    </section>
  )
}
