import type { FC, MouseEvent } from 'react'
import { useMemo, useState } from 'react'
import classNames from 'classnames'
import { useMemoizedFn } from 'ahooks'
import { useStore } from 'zustand'
import { Tooltip } from 'antd'
import { FolderAddOutlined, PencilOutlined, TrashOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { SessionStatusIcon } from '../SessionStatusIcon'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import { getSessionDisplayTitle } from '@/pages/ai-agent/historyChat/source'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import {
  isSessionSnapshotClockActive,
  useSessionSnapshotExecutionDuration,
} from '@/pages/ai-re-act/hooks/useSessionSnapshotExecutionDuration'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { useSessionWorkspace } from '../useAISessionStatus'
import { getSessionWorkspaceAction, useSessionMenu, type OpenWorkspaceDialog } from '../useSessionMenu'
import type { SessionItemKind, SessionSpaceView } from '../type'
import styles from './SessionSpaceItem.module.scss'

type SessionChatStore =
  ReturnType<typeof globalSessionEngine.sessionStores.getState> extends Map<string, infer Store> ? Store : never

export interface SessionSpaceItemProps {
  item: SessionSpaceView
  selected?: boolean
  onClick?: (item: SessionSpaceView) => void
  onEdit?: (item: SessionSpaceView) => void
  onWorkspaceDialog: OpenWorkspaceDialog
  onDelete?: (item: SessionSpaceView) => Promise<void>
}

const SessionSpaceItem: FC<SessionSpaceItemProps> = ({
  item,
  selected,
  onClick,
  onEdit,
  onDelete,
  onWorkspaceDialog,
}) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const kind: SessionItemKind = item.kind || 'idle'
  const title = getSessionDisplayTitle(item) || t('AIChatContent.newChatTitle')

  const itemClassName = useMemo(
    () =>
      classNames(styles['item'], {
        [styles['item-active']]: selected,
        [styles['item-review']]: kind === 'review',
        [styles['item-error']]: kind === 'error',
      }),
    [kind, selected],
  )

  const [delLoading, setDelLoading] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const {
    menu,
    open: dropdownOpen,
    setOpen: setDropdownOpen,
  } = useSessionMenu(item, {
    edit: () => onEdit?.(item),
    confirmDelete: () => setDeleteConfirmOpen(true),
    openWorkspaceDialog: onWorkspaceDialog,
  })
  const menuVisible = deleteConfirmOpen || delLoading || dropdownOpen
  const workspaceAction = getSessionWorkspaceAction(item)

  const handleConfirmDelete = useMemoizedFn(async (event?: MouseEvent<HTMLElement>) => {
    event?.stopPropagation()
    setDeleteConfirmOpen(false)
    setDelLoading(true)
    try {
      await onDelete?.(item)
    } catch {
      // 父级负责提示和恢复列表
    } finally {
      setDelLoading(false)
    }
  })

  return (
    <YakitDropdownMenu
      dropdown={{ trigger: ['contextMenu'], open: dropdownOpen, onOpenChange: setDropdownOpen }}
      menu={menu}
    >
      <div
        role="button"
        className={itemClassName}
        onClick={() => onClick?.(item)}
        onContextMenu={(event) => event.stopPropagation()}
      >
        <span className={styles['item-icon']} aria-hidden="true">
          <SessionStatusIcon kind={kind} />
        </span>
        <span className={styles['item-body']}>
          <span className={classNames(styles['item-title'], 'yakit-content-single-ellipsis')} title={title}>
            {title}
          </span>
          <ActiveSessionSubtitle item={item} kind={kind} />
        </span>
        <div
          className={classNames(styles['item-more'], { [styles['item-more-visible']]: menuVisible })}
          onClick={(event) => event.stopPropagation()}
        >
          <Tooltip title={t('HistoryChatList.editTitle')}>
            <YakitButton
              type="text2"
              className={styles['item-action']}
              aria-label={t('HistoryChatList.editTitle')}
              onClick={() => onEdit?.(item)}
            >
              <PencilOutlined size={14} color="currentColor" />
            </YakitButton>
          </Tooltip>
          {workspaceAction && (
            <Tooltip title={t(workspaceAction)}>
              <YakitButton
                type="text2"
                className={styles['item-action']}
                aria-label={t(workspaceAction)}
                onClick={() => onWorkspaceDialog(item)}
              >
                <FolderAddOutlined size={14} color="currentColor" />
              </YakitButton>
            </Tooltip>
          )}
          <Tooltip title={t('HistoryChatList.delete')}>
            <span className={styles['item-action-trigger']}>
              <YakitPopconfirm
                title={t('HistoryChatList.deleteConfirm')}
                open={deleteConfirmOpen}
                onOpenChange={setDeleteConfirmOpen}
                placement="bottomRight"
                onConfirm={handleConfirmDelete}
                onCancel={(event) => {
                  event?.stopPropagation()
                  setDeleteConfirmOpen(false)
                }}
              >
                <YakitButton
                  type="text2"
                  className={classNames(styles['item-action'], styles['item-action-danger'])}
                  loading={delLoading}
                  aria-label={t('HistoryChatList.delete')}
                >
                  <TrashOutlined size={14} color="currentColor" />
                </YakitButton>
              </YakitPopconfirm>
            </span>
          </Tooltip>
        </div>
      </div>
    </YakitDropdownMenu>
  )
}

const SubtitleText: FC<{ text: string }> = ({ text }) => {
  if (!text) return null
  return (
    <span className={classNames(styles['item-subtitle'], 'yakit-content-single-ellipsis')} title={text}>
      {text}
    </span>
  )
}

const ActiveSessionSubtitle: FC<{ item: SessionSpaceView; kind: SessionItemKind }> = ({ item, kind }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const { workspaceName } = useSessionWorkspace(item.SessionID, item.WorkSpaceId)
  const sessionStore = useStore(globalSessionEngine.sessionStores, (stores) => stores.get(item.SessionID))
  if (kind === 'review') {
    return <SubtitleText text={[t('SessionSpace.waitingReview'), workspaceName].filter(Boolean).join(' · ')} />
  }
  if (kind !== 'running') return null
  if (!sessionStore) return <SubtitleText text={workspaceName} />
  return <RunningSubtitle item={item} store={sessionStore} workspaceName={workspaceName} />
}

const RunningSubtitle: FC<{ item: SessionSpaceView; store: SessionChatStore; workspaceName: string }> = ({
  item,
  store,
  workspaceName,
}) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const snapshot = useStore(store, (state) => state.sessionSnapshot)
  const execute = useStore(store, (state) => state.execute)
  const pendingReply = useStore(store, (state) => state.pendingReply)
  const chatStatus = useStore(store, (state) => state.currentChatStatus.status)
  const questionID = useStore(store, (state) => state.currentChatStatus.questionID)
  const taskDetailsUpdate = useStore(store, (state) => state.taskDetailsUpdate)
  const execution = useMemo(() => {
    const taskExecution = questionID
      ? globalSessionEngine.getSession(item.SessionID)?.rawData.taskDetailsMap.get(questionID)?.execution
      : undefined
    return taskExecution ?? snapshot?.execution
  }, [item.SessionID, questionID, snapshot, taskDetailsUpdate])
  const duration = useSessionSnapshotExecutionDuration(
    execution,
    { empty: '', running: t('AIRightPanel.running') },
    `${item.SessionID}:${questionID}:${execution?.started_at ?? ''}:${execution?.execution_seconds ?? ''}`,
    isSessionSnapshotClockActive({ execute, pendingReply, chatStatus }),
  )
  const text = [
    typeof snapshot?.current_round === 'number' ? t('AIRunningStatus.round', { round: snapshot.current_round }) : '',
    duration,
    workspaceName,
  ]
    .filter(Boolean)
    .join(' · ')
  return <SubtitleText text={text} />
}

export default SessionSpaceItem
