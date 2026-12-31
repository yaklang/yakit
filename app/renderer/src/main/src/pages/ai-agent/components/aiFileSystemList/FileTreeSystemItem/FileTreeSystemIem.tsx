import { CodingDirectoryContext } from '../../../coding/directoryMenu'
import { KeyToIcon } from '@/pages/yakRunner/FileTree/icon'
import {
  CheckCheckOutlined,
  XOutlined,
  FolderOpenOutlined,
  FolderOutlined,
  PaperAirplaneOutlined,
  SearchOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { useContext, useEffect, useRef, useState } from 'react'
import type { FC, MouseEvent } from 'react'
import styles from './FileTreeSystemItem.module.scss'
import { onOpenLocalFileByPath } from '@/pages/notepadManage/notepadManage/utils'
import { setClipboardText } from '@/utils/clipboard'
import type { FileTreeSystemItemProps } from '../type'
import type { YakitMenuItemType } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { showByRightContext } from '@/components/yakitUI/YakitMenu/showByRightContext'
import { YakitProtoCheckbox } from '@/components/TableVirtualResize/YakitProtoCheckbox/YakitProtoCheckbox'
import type { AIMentionCommandParams } from '../../aiMilkdownInput/aiMilkdownMention/aiMentionPlugin'
import emiter from '@/utils/eventBus/eventBus'
import { removeFromCurrentWorkspace } from '../../../aiWorkspace/workspaceSelection'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { type InputRef } from '@yakit-libs/yakit-ui'
import { useMemoizedFn } from 'ahooks'
import {
  getPathJoin,
  getPathParent,
  grpcFetchCreateFile,
  grpcFetchCreateFolder,
  grpcFetchRenameFileTree,
} from '@/pages/yakRunner/utils'
import type { FileMonitorProps } from '@/utils/duplex/duplex'
import { yakitNotify } from '@/utils/notification'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { selectCanSendToAIChat } from '@/pages/ai-agent/utils/selectCanSendToAIChat'
import { usePageInfo } from '@/store/pageInfo'

// 检测原始路径分隔符
const detectPathSep = (p: string) => {
  const forward = (p.match(/\//g) || []).length
  const back = (p.match(/\\/g) || []).length
  // 哪个多就用哪个
  return back > forward ? '\\' : '/'
}
// 统一内部计算使用 /
const normalizePath = (p: string) => p.replace(/\\/g, '/')
// 替换前缀路径（适用于 selected 或 tree 子节点）
const replacePathPrefix = (targetPath: string, oldPath: string, newPath: string) => {
  const t = normalizePath(targetPath)
  const o = normalizePath(oldPath)
  const n = normalizePath(newPath)
  const sep = detectPathSep(targetPath) // 保留原始分隔符
  // 完全相等
  if (t === o) {
    return n.split('/').join(sep)
  }
  // 严格子路径（加 / 防止误匹配）
  const base = o.endsWith('/') ? o : o + '/'
  if (t.startsWith(base)) {
    const suffix = t.slice(base.length)
    const result = n + '/' + suffix
    return result.split('/').join(sep)
  }
  // 不相关路径保持原样
  return targetPath
}

const FileTreeSystemItem: FC<FileTreeSystemItemProps> = ({
  watchToken,
  data,
  isOpen,
  expanded,
  onResetTree,
  isShowRightMenu,
  treeMenuData,
  handleTreeDropdown,
  checkable,
  checked,
  setChecked,
  selected,
  setSelected,
  onRootSearch,
  addedFilePaths,
  onRemoveAddedFile,
  onRemoveRoot,
  removeRootLabel,
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const directories = useContext(CodingDirectoryContext)
  const root = data.depth === 1 ? directories?.find(data.path) : undefined
  const inputRef = useRef<InputRef>(null)
  const editingRequested = !!(data.isCreate || data.isRename)
  const [editTarget, setEditTarget] = useState({ isCreate: data.isCreate, isRename: data.isRename, name: data.name })
  // 是否可输入
  const [isInput, setIsInput] = useState(editingRequested)
  const [inputVal, setInputVal] = useState(editingRequested ? data.name : '')
  // 编辑目标变化时同步输入状态，避免在 Effect 中补一次渲染。
  if (editTarget.isCreate !== data.isCreate || editTarget.isRename !== data.isRename || editTarget.name !== data.name) {
    setEditTarget({ isCreate: data.isCreate, isRename: data.isRename, name: data.name })
    if (editingRequested) {
      setIsInput(true)
      setInputVal(data.name)
    }
  }
  useEffect(() => {
    if (!editingRequested || !data.name) return
    const timer = setTimeout(() => {
      inputRef.current?.setSelectionRange(0, data.name.lastIndexOf('.'))
    }, 100)
    return () => clearTimeout(timer)
  }, [editingRequested, data.isCreate, data.isRename, data.name])

  // 创建文件夹或文件
  const onCreateFun = useMemoizedFn(async () => {
    if (!inputVal.length || !data.parent) return

    // 删除旧的临时文件夹或文件
    const event: FileMonitorProps = {
      Id: watchToken,
      CreateEvents: [],
      DeleteEvents: [
        {
          Path: data.path,
          Op: 'delete',
          IsDir: data.isFolder,
        },
      ],
      ChangeEvents: [],
    }
    emiter.emit('onRefreshYakRunnerFileTree', JSON.stringify(event))

    let fileName = inputVal
    const lastDotIndex = inputVal.lastIndexOf('.')
    // 文件路径中没有点号，即没有后缀
    if (lastDotIndex === -1 && !data.isFolder) {
      fileName = `${inputVal}.yak`
    }

    let flag = false
    let currentPath = ''
    await getPathJoin(data.parent, fileName)
      .then(async (path) => {
        currentPath = path
        if (currentPath.length === 0) {
          throw new Error(t('FileTreeSystemItem.joinPathFailed'))
        }
        // 区分新建文件夹 新建文件接口
        const result = data.isFolder
          ? await grpcFetchCreateFolder(currentPath, data.parent)
          : await grpcFetchCreateFile(currentPath, null, data.parent)
        if (result.length === 0) {
          throw new Error(t('YakitNotification.createFailedNoError'))
        }
        flag = true
      })
      .catch((error) => {
        yakitNotify('error', error + '')
      })
      .finally(() => {
        if (flag && currentPath.length) {
          // 新增节点数据
          const event: FileMonitorProps = {
            Id: watchToken,
            CreateEvents: [
              {
                Path: currentPath,
                Op: 'create',
                IsDir: data.isFolder,
              },
            ],
            DeleteEvents: [],
            ChangeEvents: [],
          }
          emiter.emit('onRefreshYakRunnerFileTree', JSON.stringify(event))
          yakitNotify('success', t('YakitNotification.createSuccess'))
        }
        setTimeout(() => {
          setInputVal('')
        }, 300)
      })
  })

  // 重命名
  const onRenameFun = useMemoizedFn(async () => {
    if (!inputVal.length) return
    const oldPath = data.path
    await Promise.resolve()
      .then(async () => {
        if (inputVal === data.name) {
          throw new Error(t('FileTreeSystemItem.renameSame'))
        }
        const parentPath = await getPathParent(oldPath)
        const newPath = await getPathJoin(parentPath, inputVal)
        if (!newPath) throw new Error(t('FileTreeSystemItem.renameJoinPathFailed'))
        // 调接口更新文件/文件夹名字
        const result = await grpcFetchRenameFileTree(oldPath, inputVal, parentPath)
        if (!result.length) throw new Error(t('YakitNotification.renameFailedNoError'))
        // 更新文件树节点数据
        const event: FileMonitorProps = {
          Id: watchToken,
          CreateEvents: [],
          DeleteEvents: [],
          ChangeEvents: [{ Op: 'rename', Path: oldPath, NewPath: newPath, IsDir: data.isFolder }],
        }
        emiter.emit('onRefreshYakRunnerFileTree', JSON.stringify(event))
        if (selected?.path) {
          const updatedPath = replacePathPrefix(selected.path, oldPath, newPath)
          if (updatedPath !== selected.path) {
            const name = selected.path === oldPath ? inputVal : selected.name
            const newSelected = { ...selected, path: updatedPath, name: name }
            setSelected(newSelected)
          }
        }
        yakitNotify('success', t('YakitNotification.renameSuccess'))
      })
      .catch((error) => {
        // 回滚旧文件树节点
        const event: FileMonitorProps = {
          Id: watchToken,
          CreateEvents: [],
          DeleteEvents: [],
          ChangeEvents: [
            {
              Op: 'renameRollback',
              Path: oldPath,
              IsDir: data.isFolder,
            },
          ],
        }
        emiter.emit('onRefreshYakRunnerFileTree', JSON.stringify(event))
        yakitNotify('error', error + '')
      })
      .finally(() => {
        setTimeout(() => {
          setIsInput(false)
          setInputVal('')
        }, 300)
      })
  })

  // input 失去焦点或回车
  const onInputOk = useMemoizedFn(() => {
    if (data.isCreate) {
      onCreateFun()
    } else if (data.isRename) {
      onRenameFun()
    }
  })

  // 文件图标
  const FolderIcon = expanded ? FolderOpenOutlined : FolderOutlined

  // 菜单数据
  const canSendToChat = usePageInfo(selectCanSendToAIChat)
  const getMenuData = () => {
    const showRootActions = data.depth === 1 && isOpen
    const menu = [
      {
        key: 'refreshFolder',
        label: t('YakitButton.refresh'),
        isHide: !showRootActions,
      },
      {
        key: 'sendToChat',
        label: t('FileTreeSystemItem.sendToChat'),
        isHide: !canSendToChat,
      },
      {
        type: 'divider',
        isHide: !showRootActions && !canSendToChat,
      },
      {
        key: 'path',
        label: t('YakitButton.copyPath'),
        isHide: false,
      },
      {
        key: 'openFolder',
        label: t('YakitButton.showInFolder'),
        isHide: false,
      },
      {
        key: 'closeFolder',
        label: (
          <span style={{ color: 'var(--Colors-Use-Error-Primary)' }}>{removeRootLabel || t('YakitButton.remove')}</span>
        ),
        isHide: !showRootActions || !!directories?.paths,
      },
    ]

    const items = menu.filter((item) => !item.isHide) as YakitMenuItemType[]
    const openWith = data.isFolder && directories?.item(data.path)
    if (openWith)
      items.splice(
        items.findIndex((item) => 'key' in item && item.key === 'openFolder'),
        0,
        openWith,
      )
    return items
  }

  // 菜单点击事件
  const handleDropdown = (key: string) => {
    if (handleTreeDropdown) {
      handleTreeDropdown(data, key)
      return
    }
    if (directories?.open(key, data.path)) return
    switch (key) {
      case 'closeFolder':
        if (onRemoveRoot) onRemoveRoot(data.path)
        else removeFromCurrentWorkspace(data.path)
        break
      case 'openFolder':
        onOpenLocalFileByPath(data.path)
        break
      case 'path':
        setClipboardText(data.path)
        break
      case 'refreshFolder':
        onResetTree?.()
        break
      case 'sendToChat':
        {
          const params: AIMentionCommandParams = {
            mentionId: data.path,
            mentionType: data.isFolder ? 'folder' : 'file',
            mentionName: data.path,
          }
          emiter.emit(
            'setAIInputByType',
            JSON.stringify({
              type: 'mention',
              params,
            }),
          )
        }
        break
      default:
        break
    }
  }

  const onContextMenu = useMemoizedFn((e: MouseEvent) => {
    if (isShowRightMenu === false) return
    e.preventDefault()
    e.stopPropagation()
    showByRightContext({
      width: 180,
      data: treeMenuData?.(data) || getMenuData(),
      onClick: ({ key }) => {
        handleDropdown(key)
      },
    })
  })

  const showRootSearch = !!onRootSearch && isOpen && data.isFolder && data.depth === 1 && !isInput
  const isAdded = addedFilePaths?.includes(data.path)

  const onClickRootSearch = useMemoizedFn((e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    onRootSearch?.(data.path)
  })

  return (
    <div className={styles['file-tree-system-item']} onContextMenu={onContextMenu}>
      {checkable && (
        <YakitProtoCheckbox
          wrapperStyle={{ marginBottom: 2 }}
          checked={checked}
          onChange={(e) => {
            e.stopPropagation()
            setChecked?.(e.target.checked)
          }}
          onClick={(e) => {
            e.stopPropagation()
          }}
        />
      )}
      {data.isFolder ? (
        <FolderIcon className={styles['folder-icon']} color="currentColor" />
      ) : (
        <img src={KeyToIcon[data.icon].iconPath} alt="" />
      )}
      {isInput ? (
        <div className={styles['file-tree-input-wrapper']}>
          <YakitInput
            ref={inputRef}
            wrapperClassName={styles['file-tree-input']}
            className={styles['file-tree-input']}
            value={inputVal}
            onChange={(e) => {
              setInputVal(e.target.value)
            }}
            autoFocus
            onBlur={onInputOk}
            onPressEnter={onInputOk}
            size="small"
          />
        </div>
      ) : (
        <>
          <span className={styles['file-tree-name']} title={root ? data.path : undefined}>
            {root?.name || data.name}
          </span>
          {root?.tag && (
            <span className={styles['root-tag']} data-kind={root.kind} title={root.path}>
              {root.tag}
            </span>
          )}
        </>
      )}
      {showRootSearch ? (
        <YakitButton
          type="text2"
          size="small"
          className={styles['hover-action']}
          title={t('YakitInput.search')}
          data-testid="file-tree-root-search"
          icon={<SearchOutlined color="currentColor" />}
          onClick={onClickRootSearch}
        />
      ) : null}
      {isOpen && !isInput && !isAdded && canSendToChat && (
        <YakitButton
          type="text2"
          size="small"
          className={styles['hover-action']}
          title={t('FileTreeSystemItem.sendToChat')}
          aria-label={t('FileTreeSystemItem.sendToChat')}
          icon={<PaperAirplaneOutlined color="currentColor" size={14} />}
          onClick={(event) => {
            event.stopPropagation()
            handleDropdown('sendToChat')
          }}
        />
      )}
      {!isInput && isAdded && (
        <div className={styles['added-file-action']}>
          <span className={styles['added-file-check']} data-testid="added-file-check">
            <CheckCheckOutlined color="currentColor" size={16} />
          </span>
          <YakitButton
            type="text"
            colors="danger"
            size="small"
            className={styles['added-file-cancel']}
            icon={<XOutlined color="currentColor" size={12} />}
            onClick={(event) => {
              event.stopPropagation()
              onRemoveAddedFile?.(data.path)
            }}
          >
            {t('YakitButton.cancel')}
          </YakitButton>
        </div>
      )}
    </div>
  )
}

export default FileTreeSystemItem
