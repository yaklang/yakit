import { FileListTileMenu } from '../type'
import type { FileTreeSystemListWrapperProps, HistoryItem } from '../type'
import { useEffect, useState } from 'react'
import type { FC } from 'react'
import { useControllableValue, useCreation, useMemoizedFn } from 'ahooks'
import classNames from 'classnames'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import styles from './FileTreeSystemListWrapper.module.scss'
import FileTreeSystemList from '../FileTreeSystemList/FileTreeSystemList'
import { ChevronDownOutlined, FolderAddOutlined, SearchOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { countPinnedFiles } from '../countPinnedFiles'
import { mergePathArray } from '../utils'
import { addToCurrentWorkspace } from '../../../aiWorkspace/workspaceSelection'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import FolderDropZone from '../../FolderDropZone/FolderDropZone'

const FileTreeSystemListWrapper: FC<FileTreeSystemListWrapperProps> = ({
  variant,
  path,
  title,
  isOpen,
  fillHeight = true,
  showTitleActions = true,
  onTitleSearch,
  onRootSearch,
  addedFilePaths,
  onRemoveAddedFile,
  selected,
  setSelected,
  onTreeDragStart,
  onTreeDragEnd,
  onOpenFile,
  onOpenFolder,
  onRemoveRoot,
  removeRootLabel,
  ...expandProps
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const showTitleIconBar = !!onTitleSearch || showTitleActions
  const [expanded, setExpanded] = useControllableValue<boolean>(expandProps, {
    defaultValue: true,
    valuePropName: 'expanded',
    trigger: 'onExpandedChange',
  })

  // 当前工作空间的根路径。切换时整表替换，不和上一份列表合并
  const [uniquePaths, setUniquePaths] = useState<HistoryItem[]>([])
  const [resolving, setResolving] = useState(() => !!(path && path.length))
  const showFileCount = variant === 'sidebar' && !isOpen
  const showRootCount = variant === 'sidebar' && !!isOpen
  const fileCount = useCreation(() => {
    if (!showFileCount) return undefined
    return countPinnedFiles(path)
  }, [showFileCount, path])
  const rootCount = useCreation(() => {
    if (!showRootCount) return undefined
    return uniquePaths.filter((item) => item.isFolder !== false).length
  }, [showRootCount, uniquePaths])

  // 多根路径时保持内容自适应 + 外层滚动；仅单根时撑满并启用 Tree 虚拟滚动
  const listFillHeight = fillHeight && uniquePaths.length === 1

  const renderContent = () => {
    return uniquePaths.map((item) => (
      <FileTreeSystemList
        key={item.path}
        path={item.path}
        isOpen={isOpen}
        isFolder={item.isFolder}
        fillHeight={listFillHeight}
        selected={selected}
        setSelected={setSelected}
        onTreeDragStart={onTreeDragStart}
        onTreeDragEnd={onTreeDragEnd}
        onRootSearch={isOpen ? onRootSearch : undefined}
        addedFilePaths={addedFilePaths}
        onRemoveAddedFile={onRemoveAddedFile}
        onRemoveRoot={onRemoveRoot}
        removeRootLabel={removeRootLabel}
      />
    ))
  }

  useEffect(() => {
    if (!path || path.length === 0) {
      setUniquePaths([])
      setResolving(false)
      return
    }

    let cancelled = false
    setResolving(true)

    const run = async () => {
      const next = await mergePathArray([], path)

      if (!cancelled) {
        setUniquePaths(next)
        setResolving(false)
      }
    }

    run()

    return () => {
      cancelled = true
    }
  }, [path])

  // 菜单选择事件
  const menuSelect = useMemoizedFn((key: FileListTileMenu) => {
    switch (key) {
      case FileListTileMenu.OpenFile:
        if (onOpenFile) onOpenFile()
        else addToCurrentWorkspace(false)
        break
      case FileListTileMenu.OpenFolder:
        if (onOpenFolder) onOpenFolder()
        else addToCurrentWorkspace(true)
        break
      default:
        break
    }
  })

  const showFolderDrop = isOpen && (!path?.length || (!resolving && uniquePaths.length === 0))

  return (
    <div
      data-empty-folder-drop={showFolderDrop || undefined}
      className={classNames(styles['file-tree-system'], {
        [styles['file-tree-system-fill']]: fillHeight,
        [styles['file-tree-system-sidebar']]: variant === 'sidebar',
      })}
    >
      <div className={styles['file-tree-system-title']}>
        <div className={styles['file-tree-system-title-toggle']} onClick={() => setExpanded((p) => !p)}>
          <ChevronDownOutlined
            style={{ transform: expanded ? 'rotate(0deg)' : 'rotate(-90deg)' }}
            color="currentColor"
          />
          <span className={styles['file-tree-system-title-text']}>{title}</span>
          {showFileCount && (
            <YakitTag size="small" fullRadius border={false} className={styles['file-tree-system-count']}>
              {fileCount}
            </YakitTag>
          )}
          {showRootCount && (
            <YakitTag size="small" fullRadius border={false} className={styles['file-tree-system-count']}>
              {rootCount}
            </YakitTag>
          )}
        </div>

        {showTitleIconBar && !showFolderDrop && (
          <div className={styles['file-tree-system-title-icon']}>
            {onTitleSearch && (
              <YakitButton
                type="text2"
                title={t('YakitInput.search')}
                aria-label={t('YakitInput.search')}
                data-testid="file-tree-title-search"
                onClick={onTitleSearch}
                icon={<SearchOutlined color="currentColor" />}
              />
            )}
            {showTitleActions && (
              <YakitButton
                hidden={!isOpen}
                type="text2"
                title={t('YakitButton.openFolder')}
                aria-label={t('YakitButton.openFolder')}
                onClick={() => menuSelect(FileListTileMenu.OpenFolder)}
                icon={<FolderAddOutlined color="currentColor" />}
              />
            )}
          </div>
        )}
      </div>
      {expanded && (
        <div
          className={classNames(styles['file-tree-system-body'], {
            [styles['file-tree-system-body-virtual']]: listFillHeight && !showFolderDrop,
            [styles['file-tree-system-empty']]: showFolderDrop,
          })}
        >
          {showFolderDrop ? (
            <FolderDropZone mode="open" onClick={() => menuSelect(FileListTileMenu.OpenFolder)} />
          ) : (
            <YakitSpin spinning={resolving && uniquePaths.length === 0}>
              {resolving && uniquePaths.length === 0 ? (
                <div className={styles['file-tree-system-loading']} />
              ) : (
                renderContent()
              )}
            </YakitSpin>
          )}
        </div>
      )}
    </div>
  )
}

export default FileTreeSystemListWrapper
