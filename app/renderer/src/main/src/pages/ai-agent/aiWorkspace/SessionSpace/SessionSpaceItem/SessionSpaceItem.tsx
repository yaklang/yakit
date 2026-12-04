import { useState, useMemo, type FC, type MouseEvent } from 'react'
import classNames from 'classnames'
import { useMemoizedFn } from 'ahooks'
import { useStore } from 'zustand'
import { DotsHorizontalOutlined, MessageCircleDotOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { ChatAlt2Solid } from '@yakit-libs/yakit-ui-icons/solid'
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
import { useCurrentWorkspace, useWorkspaceNames } from '../../currentWorkspace'
import { DEFAULT_WORKSPACE_NAME, isDefaultWorkspaceName, resolveWorkspaceGroupKey } from '../../defaultWorkspace'
import type { SessionItemKind, SessionSpaceView } from '../type'
import styles from './SessionSpaceItem.module.scss'

type SessionChatStore =
  ReturnType<typeof globalSessionEngine.sessionStores.getState> extends Map<string, infer Store> ? Store : never

export interface SessionSpaceItemProps {
  item: SessionSpaceView
  selected?: boolean
  onClick?: (item: SessionSpaceView) => void
  onEdit?: (item: SessionSpaceView) => void
  onDelete?: (item: SessionSpaceView) => Promise<void>
}

const SessionSpaceItem: FC<SessionSpaceItemProps> = ({ item, selected, onClick, onEdit, onDelete }) => {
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

  const iconNode = useMemo(() => {
    switch (kind) {
      case 'running':
        return <span className={styles['dot']} />
      case 'review':
        return (
          <>
            <MessageCircleDotOutlined color="currentColor" size={16} />
            <span className={styles['badge']} />
          </>
        )
      case 'error':
        return (
          <>
            <ChatAlt2Solid color="currentColor" size={16} />
            <span className={styles['error-mark']}>!</span>
          </>
        )
      default:
        return <MessageCircleDotOutlined color="currentColor" size={16} />
    }
  }, [kind])

  const [delLoading, setDelLoading] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const menuVisible = deleteConfirmOpen || delLoading || dropdownOpen

  const handleMenuClick = useMemoizedFn(({ key }: { key: string }) => {
    setDropdownOpen(false)
    if (key === 'delete') {
      setDeleteConfirmOpen(true)
      return
    }
    if (key === 'edit') onEdit?.(item)
  })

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
    <div role="button" className={itemClassName} onClick={() => onClick?.(item)}>
      <span className={classNames(styles['item-icon'], styles[`item-icon-${kind}`])} aria-hidden="true">
        {iconNode}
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
        <YakitDropdownMenu
          dropdown={{
            trigger: ['click'],
            placement: 'bottomRight',
            open: dropdownOpen,
            onOpenChange: setDropdownOpen,
          }}
          menu={{
            data: [
              { key: 'edit', label: t('HistoryChatList.editTitle') },
              { key: 'delete', label: t('HistoryChatList.delete'), type: 'danger' },
            ],
            onClick: handleMenuClick,
          }}
        >
          <YakitButton
            type="text2"
            size="small"
            loading={delLoading}
            icon={<DotsHorizontalOutlined color="currentColor" size={16} />}
            aria-label={t('HistoryChatList.more')}
          />
        </YakitDropdownMenu>
        <YakitPopconfirm
          title={t('HistoryChatList.deleteConfirm')}
          open={deleteConfirmOpen}
          onOpenChange={(open) => {
            if (!open) setDeleteConfirmOpen(false)
          }}
          placement="bottomRight"
          onConfirm={handleConfirmDelete}
          onCancel={(event) => {
            event?.stopPropagation()
            setDeleteConfirmOpen(false)
          }}
        >
          <span className={styles['delete-anchor']} />
        </YakitPopconfirm>
      </div>
    </div>
  )
}

const workspaceNameOf = (
  item: SessionSpaceView,
  names: Record<string, string>,
  currentName: string,
  currentId?: string,
) => {
  const key = resolveWorkspaceGroupKey(item.StartParams?.WorkSpaceId, names)
  if (key === 'default' || isDefaultWorkspaceName(names[key])) return DEFAULT_WORKSPACE_NAME
  return names[key] || (key === currentId ? currentName : '')
}

const SubtitleText: FC<{ text: string }> = ({ text }) => {
  if (!text) return null
  return <span className={classNames(styles['item-subtitle'], 'yakit-content-single-ellipsis')}>{text}</span>
}

const ActiveSessionSubtitle: FC<{ item: SessionSpaceView; kind: SessionItemKind }> = ({ item, kind }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const names = useWorkspaceNames()
  const current = useCurrentWorkspace()
  const sessionStore = useStore(globalSessionEngine.sessionStores, (stores) => stores.get(item.SessionID))
  const rawWorkspaceName = workspaceNameOf(item, names, current?.name ?? '', current?.id)
  const workspaceName = isDefaultWorkspaceName(rawWorkspaceName) ? t('AIWorkspace.defaultName') : rawWorkspaceName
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
