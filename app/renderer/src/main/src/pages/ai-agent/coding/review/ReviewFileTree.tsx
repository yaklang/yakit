import { useMemo } from 'react'
import classNames from 'classnames'
import { FolderOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { getFileIconByName, KeyToIcon } from '@/pages/yakRunner/FileTree/icon'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { ReviewFile, ReviewSuggestion } from './model'
import { reviewRows } from './model'
import { reviewTree } from './fileTree'
import type { ReviewTreeNode } from './fileTree'
import styles from './CodingReviewPreview.module.scss'
export function ReviewFileTree({
  files,
  activePath,
  viewed,
  suggestions,
  onSelect,
}: {
  files: ReviewFile[]
  activePath: string
  viewed: string[]
  suggestions: ReviewSuggestion[]
  onSelect: (path: string) => void
}) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const tree = useMemo(() => reviewTree(files), [files])
  const render = (nodes: ReviewTreeNode[]) => (
    <ul className={styles.treeList}>
      {nodes.map((node) => (
        <li key={node.path}>
          {node.file ? (
            (() => {
              const rows = reviewRows(node.file)
              const count = suggestions.filter((x) => x.path === node.path).length
              const status = node.file.status ?? (!node.file.before ? 'A' : !node.file.after ? 'D' : 'M')
              return (
                <button
                  type="button"
                  title={node.path}
                  aria-current={activePath === node.path ? 'true' : undefined}
                  className={classNames(styles.fileItem, { [styles.activeFile]: activePath === node.path })}
                  onClick={() => onSelect(node.path)}
                >
                  <img width={16} height={16} src={KeyToIcon[getFileIconByName(node.name)].iconPath} alt="" />
                  <span className={styles.fileName}>{node.name}</span>
                  <small title={t(`CodingReview.status${status}`)}>{status}</small>
                  <small className={styles.addedText}>+{rows.filter((x) => x.kind === 'added').length}</small>
                  <small className={styles.removedText}>−{rows.filter((x) => x.kind === 'removed').length}</small>
                  {!!count && <small title={t('CodingReview.suggestionCount', { count })}>☷{count}</small>}
                  {viewed.includes(node.path) && <span aria-label={t('CodingReview.viewed')}>✓</span>}
                </button>
              )
            })()
          ) : (
            <details open>
              <summary>
                <FolderOutlined />
                {node.name}
              </summary>
              {render(node.children)}
            </details>
          )}
        </li>
      ))}
    </ul>
  )
  return render(tree)
}
