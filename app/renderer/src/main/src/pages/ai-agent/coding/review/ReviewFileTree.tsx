import { useEffect, useImperativeHandle, type Ref, useMemo, useRef, useState, type CSSProperties } from 'react'
import classNames from 'classnames'
import {
  ChatOutlined,
  ChevronDoubleDownOutlined,
  ChevronDoubleUpOutlined,
  ChevronRightOutlined,
  FolderOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { getFileIconByName, KeyToIcon } from '@/pages/yakRunner/FileTree/icon'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { ReviewFile, ReviewSuggestion } from './model'
import { reviewRows } from './model'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { reviewTree } from './fileTree'
import type { ReviewTreeNode } from './fileTree'
import styles from './CodingReviewPreview.module.scss'
export function ReviewFileTree({
  tree,
  directories,
  ref,
  files,
  activePath,
  viewed,
  suggestions,
  onSelect,
}: {
  tree: ReviewTreeNode[]
  directories: string[]
  ref: Ref<{ revealPath: (path: string) => void }>
  files: ReviewFile[]
  activePath: string
  viewed: string[]
  suggestions: ReviewSuggestion[]
  onSelect: (path: string) => void
}) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [filter, setFilter] = useState('')
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const list = useRef<HTMLDivElement>(null)
  const { totals, stats } = useMemo(() => {
    const totals = { added: 0, removed: 0 }
    const stats = new Map<ReviewFile, { added: number; removed: number }>()
    for (const file of files) {
      let added = 0
      let removed = 0
      for (const row of reviewRows(file)) {
        if (row.kind === 'added') added++
        if (row.kind === 'removed') removed++
      }
      stats.set(file, { added, removed })
      totals.added += added
      totals.removed += removed
    }
    return { totals, stats }
  }, [files])
  const visible = useMemo(() => {
    if (!filter) return tree
    const term = filter.toLowerCase()
    return reviewTree(files.filter((file) => file.path.toLowerCase().includes(term)))
  }, [files, tree, filter])
  const allOpen = directories.every((path) => !closed.has(path))
  const toggleLabel = t(allOpen ? 'CodingReview.collapseFolders' : 'CodingReview.expandFolders')

  // Only explicit jumps open ancestors. Scrolling the diff respects manual folds.
  useImperativeHandle(
    ref,
    () => ({
      revealPath(path: string) {
        setClosed((previous) => {
          const next = new Set(previous)
          for (const folder of previous) if (path.startsWith(folder + '/')) next.delete(folder)
          return next.size === previous.size ? previous : next
        })
        setFilter((value) => (path.toLowerCase().includes(value.toLowerCase()) ? value : ''))
      },
    }),
    [],
  )
  useEffect(() => {
    const root = list.current
    const current = root?.querySelector<HTMLElement>('[aria-current]')
    if (!root || !current || current.closest('details:not([open])')) return
    const bounds = root.getBoundingClientRect()
    const row = current.getBoundingClientRect()
    if (row.top < bounds.top) root.scrollTop += row.top - bounds.top
    else if (row.bottom > bounds.bottom) root.scrollTop += row.bottom - bounds.bottom
  }, [activePath, closed, visible])

  const render = (nodes: ReviewTreeNode[], depth = 0) => (
    <ul className={styles.treeList} style={{ '--tree-depth': depth } as CSSProperties}>
      {nodes.map(({ name, path, file, children, fileCount }) => {
        if (!file) {
          return (
            <li key={path}>
              <details open={!!filter || !closed.has(path)}>
                <summary
                  title={path}
                  onClick={(event) => {
                    event.preventDefault()
                    if (filter) return
                    setClosed((previous) => {
                      const next = new Set(previous)
                      if (!next.delete(path)) next.add(path)
                      return next
                    })
                  }}
                  className={classNames(styles.directory, {
                    [styles.activeDirectory]: activePath.startsWith(path + '/'),
                  })}
                >
                  <ChevronRightOutlined className={styles.chevron} />
                  <FolderOutlined className={styles.folder} />
                  <span className={styles.fileName}>{name}</span>
                  <small className={styles.fileCount}>{fileCount}</small>
                </summary>
                {render(children, depth + 1)}
              </details>
            </li>
          )
        }
        const { added, removed } = stats.get(file)!
        const count = suggestions.filter((x) => x.path === path).length
        const done = viewed.includes(path)
        const status = file.status ?? (!file.before ? 'A' : !file.after ? 'D' : 'M')
        return (
          <li key={path}>
            <button
              type="button"
              title={path}
              aria-current={activePath === path ? 'true' : undefined}
              className={classNames(styles.fileItem, { [styles.viewedFile]: done })}
              onClick={() => onSelect(path)}
            >
              <img width={14} height={14} src={KeyToIcon[getFileIconByName(name)].iconPath} alt="" />
              <span className={styles.fileName}>{name}</span>
              <small className={styles.fileStatus} data-status={status} title={t(`CodingReview.status${status}`)}>
                {status}
              </small>
              <span className={styles.fileStats}>
                {count > 0 && (
                  <span className={styles.commentCount} title={t('CodingReview.suggestionCount', { count })}>
                    <ChatOutlined />
                    {count}
                  </span>
                )}
                {added > 0 && <span className={styles.addedText}>+{added}</span>}
                {removed > 0 && <span className={styles.removedText}>−{removed}</span>}
                {done && (
                  <span className={styles.addedText} aria-label={t('CodingReview.viewed')}>
                    ✓
                  </span>
                )}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
  return (
    <>
      <div className={styles.sectionTitle}>
        {t('CodingReview.changedFiles')}
        <span>{files.length}</span>
        <small className={styles.addedText}>+{totals.added}</small>
        <small className={styles.removedText}>−{totals.removed}</small>
        {!filter && directories.length > 0 && (
          <button
            type="button"
            className={styles.foldTree}
            title={toggleLabel}
            aria-pressed={allOpen}
            aria-label={toggleLabel}
            onClick={() => setClosed(new Set(allOpen ? directories : []))}
          >
            {allOpen ? <ChevronDoubleUpOutlined /> : <ChevronDoubleDownOutlined />}
          </button>
        )}
      </div>
      <YakitInput
        wrapperClassName={styles.fileSearch}
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        placeholder={t('CodingReview.filterFiles')}
        allowClear
      />
      <div className={styles.fileList} ref={list}>
        {visible.length ? render(visible) : <div className={styles.empty}>{t('CodingReview.noFiles')}</div>}
      </div>
    </>
  )
}
