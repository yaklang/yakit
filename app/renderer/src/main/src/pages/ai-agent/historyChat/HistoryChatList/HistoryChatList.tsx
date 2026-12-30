import { restoreCodingSession } from '../../coding/binding'
import { memo, useMemo, useRef, useState, type FC, type MouseEvent } from 'react'
import { Virtuoso } from 'react-virtuoso'
import styles from './HistoryChatList.module.scss'
import {
  ChevronDownOutlined,
  FolderAddOutlined,
  MessageCircleTextOutlined,
  PencilOutlined,
  TrashOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { ChatAlt2Solid, UserSolid, UsersSolid } from '@yakit-libs/yakit-ui-icons/solid'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import { Tooltip } from 'antd'
import classNames from 'classnames'
import { EditChatNameModal } from '../../UtilModals'
import type { AISession } from '../../type/aiChat'
import { useCreation, useInfiniteScroll, useMemoizedFn } from 'ahooks'
import { grpcUpdateAISessionTitle } from '../../grpc'
import useAIAgentStore from '../../useContext/useStore'
import useAIAgentDispatcher from '../../useContext/useDispatcher'
import { yakitNotify } from '@/utils/notification'
import { onNewChat, openAIAgentChatTab } from '../HistoryChat'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { UNBOUND_WORKSPACE_ID, resolveWorkspaceGroupKey } from '@/pages/ai-agent/aiWorkspace/defaultWorkspace'
import type { SessionListDispatcher } from './hook/useSessionList'
import { AITaskStatus, type AISource } from '@/pages/ai-re-act/hooks/grpcApi'
import { getHistorySessionIconMeta, getSessionDisplayTitle } from '../source'
import { handAIHistoryChatRemove, AISessionDeleteCancelledError } from '../utils'
import { idleSessionStore } from '../idleSessionStore'
import useGetChatDataStoreKey, { AI_AGENT_HISTORY_AI_SOURCES } from '@/pages/ai-re-act/hooks/useGetChatDataStoreKey'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import type { HistoryChatListItemProps } from './type'
import { useSidebarSession } from '../../hooks/useSidebarSession'
import { useStore } from 'zustand'
import { YakitSolidLoading } from '@/components/yakitUI/YakitSolidLoading/YakitSolidLoading'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { syncAIAgentPageInfo } from '../../utils/syncAIAgentPageInfo'
import emiter from '@/utils/eventBus/eventBus'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import {
  getSessionWorkspaceAction,
  useSessionMenu,
  type OpenWorkspaceDialog,
} from '../../aiWorkspace/SessionSpace/useSessionMenu'

export const HOUR_MS = 60 * 60 * 1000
export const DAY_MS = 24 * HOUR_MS
export const WEEK_MS = 7 * DAY_MS
export const THIRTY_DAYS_MS = 30 * DAY_MS

const CHAT_GROUPS = [
  { key: 'justNow', label: 'HistoryChatList.justNow' },
  { key: 'oneHour', label: 'HistoryChatList.oneHour' },
  { key: 'oneDay', label: 'HistoryChatList.oneDay' },
  { key: 'oneWeek', label: 'HistoryChatList.oneWeek' },
  { key: 'thirtyDays', label: 'HistoryChatList.thirtyDays' },
] as const

type ChatGroupKey = (typeof CHAT_GROUPS)[number]['key']

type HistoryRow =
  | {
      type: 'group'
      key: string
      groupKey: string
      label: string
      translate: boolean
      first: boolean
      collapsible: boolean
      collapsed: boolean
    }
  | { type: 'session'; key: string; session: AISession }

export const normalizeTimestamp = (timestamp?: number | string) => {
  if (!timestamp) return 0
  const value = Number(timestamp)
  if (Number.isNaN(value)) return 0
  return value < 1e12 ? value * 1000 : value
}

export const getChatTimestamp = (item: AISession) => {
  // UpdatedAt 等 int64 经主进程 longs:String 后，零值可能是 '0'（真值），需先归一化再回退
  return normalizeTimestamp(item.UpdatedAt) || normalizeTimestamp(item.CreatedAt)
}

const getChatGroupKey = (timestamp?: number | string): ChatGroupKey => {
  const time = normalizeTimestamp(timestamp)
  const diff = Math.max(Date.now() - time, 0)

  if (diff <= HOUR_MS) return 'justNow'
  if (diff <= DAY_MS) return 'oneHour'
  if (diff <= WEEK_MS) return 'oneDay'
  if (diff <= THIRTY_DAYS_MS) return 'oneWeek'
  return 'thirtyDays'
}

const updateChatTitle = (list: AISession[], info: AISession) => {
  return list.map((item) => {
    if (item.SessionID === info.SessionID) {
      return info
    }
    return item
  })
}

const HistorySessionIcon: FC<{
  item: AISession
  getPopupContainer?: () => HTMLElement
  overlayClassName?: string
}> = ({ item, getPopupContainer, overlayClassName }) => {
  const iconMeta = getHistorySessionIconMeta(item)
  const Icon = iconMeta.isIM ? (iconMeta.isGroupLike ? UsersSolid : UserSolid) : MessageCircleTextOutlined

  return (
    <Tooltip
      title={iconMeta.label}
      placement="top"
      classNames={{ root: classNames(styles['history-item-extra-tooltip'], overlayClassName) }}
      getPopupContainer={getPopupContainer}
    >
      <div
        className={classNames(
          styles['item-icon'],
          styles[`item-icon-${iconMeta.source}`],
          styles[`item-icon-${iconMeta.chatKind}`],
        )}
      >
        <Icon color="currentColor" />
      </div>
    </Tooltip>
  )
}

const HistoryChatList: FC<{
  search: string
  sessionList: AISession[]
  openChatInNewTab?: boolean
  aiSource: AISource[]
  getSessions?: SessionListDispatcher['getSessions']
  setSessions?: SessionListDispatcher['setSessions']
  loadHistoryData?: SessionListDispatcher['loadHistoryData']
  getPopupContainer?: () => HTMLElement
  overlayClassName?: string
  embedded?: boolean
  /** 与外部列表共用滚动容器，不再单独出滚动条 */
  scrollParent?: HTMLElement | null
  /** 全部会话按工作空间分组；默认仍按时间分组 */
  groupBy?: 'time' | 'workspace'
  workspaceNames?: Record<string, string>
  currentWorkspaceId?: string
  onOpenSession?: (session: AISession) => void
  /** 工作区侧栏刷新时会临时卸载整个历史列表，弹窗交给外层持有。 */
  onWorkspaceDialog?: OpenWorkspaceDialog
}> = ({
  search,
  sessionList,
  openChatInNewTab,
  aiSource,
  getSessions,
  setSessions,
  loadHistoryData,
  getPopupContainer,
  overlayClassName,
  embedded,
  scrollParent,
  groupBy = 'time',
  workspaceNames,
  currentWorkspaceId,
  onOpenSession,
  onWorkspaceDialog,
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const { activeChat, pageId } = useAIAgentStore()
  const { sessionId: sidebarSessionId } = useSidebarSession()
  const highlightedSessionId = embedded ? activeChat?.SessionID || sidebarSessionId : sidebarSessionId
  const { setActiveChat, setSetting } = useAIAgentDispatcher()
  const listRef = useRef<HTMLDivElement | null>(null)
  const chatTotalRef = useRef(0)
  const editInfo = useRef<AISession>()
  const [editShow, setEditShow] = useState(false)
  const [collapsedWorkspaces, setCollapsedWorkspaces] = useState<Record<string, boolean>>({})

  const chatDataStoreKey = useGetChatDataStoreKey()

  const activeSessionId = useMemo(() => {
    return activeChat?.SessionID || ''
  }, [activeChat])

  const { loading } = useInfiniteScroll(
    async () => {
      const total = await loadHistoryData?.()
      chatTotalRef.current = total ?? 0
      return { list: [] }
    },
    {
      target: listRef,
      isNoMore: () => (getSessions?.().length || 0) >= chatTotalRef.current,
      threshold: 100,
      manual: embedded,
    },
  )

  const handleOpenEditName = useMemoizedFn((info: AISession) => {
    if (editShow) return
    editInfo.current = info
    setEditShow(true)
  })

  const showHistory = useMemo(() => {
    if (!search) return sessionList
    const lower = search.toLowerCase()
    return sessionList.filter((item) => getSessionDisplayTitle(item).toLowerCase().includes(lower))
  }, [sessionList, search])

  const groupedHistory = useMemo(() => {
    const groupMap = CHAT_GROUPS.reduce<Record<ChatGroupKey, AISession[]>>(
      (acc, item) => {
        acc[item.key] = []
        return acc
      },
      {} as Record<ChatGroupKey, AISession[]>,
    )

    showHistory.forEach((item) => {
      const groupKey = getChatGroupKey(getChatTimestamp(item))
      groupMap[groupKey].push(item)
    })

    return CHAT_GROUPS.map((item) => ({
      ...item,
      translate: true,
      list: groupMap[item.key],
    })).filter((item) => item.list.length > 0)
  }, [showHistory])

  const workspaceHistory = useMemo(() => {
    const groupMap = new Map<string, { key: string; label: string; translate: boolean; list: AISession[] }>()
    showHistory.forEach((item) => {
      const key = resolveWorkspaceGroupKey(item.WorkSpaceId, workspaceNames)
      const rawName = workspaceNames?.[key] || ''
      const isDefault = key === UNBOUND_WORKSPACE_ID
      const current = groupMap.get(key) ?? {
        key,
        label: isDefault ? 'AIWorkspace.unboundName' : rawName || key,
        translate: isDefault,
        list: [],
      }
      current.list.push(item)
      groupMap.set(key, current)
    })
    return [...groupMap.entries()]
      .sort(([leftKey, left], [rightKey, right]) => {
        if (leftKey === currentWorkspaceId) return -1
        if (rightKey === currentWorkspaceId) return 1
        return left.label.localeCompare(right.label, 'zh')
      })
      .map(([, group]) => group)
  }, [showHistory, workspaceNames, currentWorkspaceId])

  // Keep all sessions available to search, but only mount rows in the viewport.
  // A mounted session row also subscribes to its chat store and several popovers.
  const historyRows = useMemo<HistoryRow[]>(() => {
    const groups = groupBy === 'workspace' ? workspaceHistory : groupedHistory
    return groups.flatMap((group, index) => {
      const collapsed =
        groupBy === 'workspace' && (collapsedWorkspaces[group.key] ?? (!search && workspaceHistory.length > 1))
      const header: HistoryRow = {
        type: 'group',
        key: `group:${group.key}`,
        groupKey: group.key,
        label: group.label,
        translate: group.translate,
        first: index === 0,
        collapsible: groupBy === 'workspace',
        collapsed,
      }
      if (collapsed) return [header]
      return [
        header,
        ...group.list.map((session) => ({ type: 'session' as const, key: `session:${session.SessionID}`, session })),
      ]
    })
  }, [groupBy, groupedHistory, workspaceHistory, collapsedWorkspaces, search])

  const toggleWorkspace = useMemoizedFn((groupKey: string) => {
    const defaultCollapsed = !search && workspaceHistory.length > 1
    setCollapsedWorkspaces((prev) => ({
      ...prev,
      [groupKey]: !(prev[groupKey] ?? defaultCollapsed),
    }))
  })

  const setScrollerRef = useMemoizedFn((element: HTMLElement | Window | null) => {
    listRef.current = element instanceof HTMLElement ? (element as HTMLDivElement) : null
  })

  const handleCallbackEditName = useMemoizedFn(async (result: boolean, info?: AISession) => {
    if (result && info) {
      try {
        await grpcUpdateAISessionTitle({ SessionID: info.SessionID, Title: info.Title })
        syncAIAgentPageInfo({ sessionId: info.SessionID, title: info.Title, emitSessionData: false })
        setSessions?.((old) => updateChatTitle(old, info))
        emiter.emit(
          'sessionData',
          JSON.stringify({ type: 'updateSession', sessionId: info.SessionID, updates: { Title: info.Title } }),
        )
      } catch (error) {
        yakitNotify('error', t('HistoryChatList.updateTitleFailed', { error: String(error) }))
      }
    }
    setEditShow(false)
    editInfo.current = undefined
  })

  const { onClose } = useAIAgentDispatcher()
  const handleDeleteChat = useMemoizedFn(async (info: AISession) => {
    return new Promise<void>(async (resolve, reject) => {
      const { SessionID } = info

      const loaded = getSessions?.() ?? []
      const base = loaded.some((item) => item.SessionID === SessionID) ? loaded : sessionList
      if (!base.some((item) => item.SessionID === SessionID)) {
        yakitNotify('error', t('HistoryChatList.chatNotFound'))
        reject()
        return
      }

      const newChats = base.filter((item) => item.SessionID !== SessionID)

      try {
        const sessionIds = [SessionID]
        await handAIHistoryChatRemove({
          grpcDeleteAISessionParams: { Filter: { SessionID: [SessionID], Source: aiSource } },
          handleClearAIImageParams: { chatDataStoreKey, sessionID: sessionIds },
          deleteSessionsParams: { sessionIds, source: [] },
        })
        setSessions && setSessions(newChats)
        emiter.emit('sessionData', JSON.stringify({ type: 'refresh' }))
        // 删光或删的是当前会话：回欢迎页
        if ((embedded || !openChatInNewTab) && (newChats.length === 0 || activeSessionId === SessionID)) {
          onNewChat(false, pageId)
          setActiveChat?.(undefined) // 嵌入页没有 pageId，NEW_CHAT 事件不会被消费，这里直接清空
        }
        resolve()
      } catch (error) {
        setSessions?.(base)
        if (activeSessionId === SessionID) {
          handleSetActiveChat(info)
        }
        if (!(error instanceof AISessionDeleteCancelledError)) {
          yakitNotify('error', t('HistoryChatList.deleteFailed', { error: String(error) }))
        }
        reject()
      }
    })
  })
  const onSetChat = useMemoizedFn((info: AISession) => {
    setSetting?.((old) => ({
      ...old,
      SyncPerceptionTrigger: info?.StartParams?.SyncPerceptionTrigger ?? false,
      EnablePlan: info?.StartParams?.EnablePlan ?? false,
      SingleModelMode: info?.StartParams?.SingleModelMode ?? false,
      ...restoreCodingSession(info?.StartParams),
      DisableMemoryTriage: info?.StartParams?.DisableMemoryTriage ?? false,
      Strategy: {
        EnableMultiAgent: info?.StartParams?.Strategy?.EnableMultiAgent ?? false,
        EnableGoalMode: info?.StartParams?.Strategy?.EnableGoalMode ?? false,
        GoalMinIterations: info?.StartParams?.Strategy?.GoalMinIterations ?? 0,
        MaxSubAgents: info?.StartParams?.Strategy?.MaxSubAgents ?? 0,
      },
    }))
    setActiveChat && setActiveChat(info)
  })
  const [closeLoading, setCloseLoading] = useState(false)
  // 如果当前历史在aiagent页面中，直接切换会话；其余页面需要判断对话是否在执行，执行中需要先断开会话再设置新会话
  const handleSetActiveChat = useMemoizedFn((info: AISession) => {
    onOpenSession?.(info)
    if (openChatInNewTab) {
      openAIAgentChatTab(info)
      return
    }
    if (aiSource.some((source) => AI_AGENT_HISTORY_AI_SOURCES.includes(source))) {
      onSetChat(info)
      return
    }
    const activeExecute = globalSessionEngine?.getSessionExecute(info.SessionID)
    if (activeExecute) {
      yakitNotify('info', '会话正在执行中')
      return
    }
    const currentExecute = globalSessionEngine?.getSessionExecute(activeSessionId)
    if (currentExecute) {
      setCloseLoading(true)
      onClose([activeSessionId], () => {
        onSetChat(info)
        setTimeout(() => {
          setCloseLoading(false)
        }, 200)
      })
    } else {
      onSetChat(info)
    }
  })

  return (
    <YakitSpin spinning={closeLoading} wrapperClassName={scrollParent ? styles['shared-scroll-spin'] : undefined}>
      <div
        className={classNames(styles['history-chat-list-virtual'], {
          [styles['history-chat-list-embedded']]: embedded,
          [styles['history-chat-list-shared-scroll']]: !!scrollParent,
        })}
      >
        <Virtuoso
          className={styles['history-virtual-list']}
          style={scrollParent ? { width: '100%' } : { height: '100%', width: '100%' }}
          customScrollParent={scrollParent || undefined}
          data={historyRows}
          scrollerRef={setScrollerRef}
          computeItemKey={(_index, row) => row.key}
          defaultItemHeight={28}
          overscan={160}
          itemContent={(_index, row) =>
            row.type === 'group' ? (
              <div
                className={classNames(styles['history-group-title'], {
                  [styles['history-group-spaced']]: !row.first,
                  [styles['history-group-collapsible']]: row.collapsible,
                })}
                onClick={row.collapsible ? () => toggleWorkspace(row.groupKey) : undefined}
              >
                {row.collapsible && (
                  <ChevronDownOutlined
                    className={classNames(styles['history-group-arrow'], {
                      [styles['history-group-arrow-collapsed']]: row.collapsed,
                    })}
                    size={12}
                    color="currentColor"
                  />
                )}
                <span className={styles['history-group-label']} title={row.translate ? t(row.label) : row.label}>
                  {row.translate ? t(row.label) : row.label}
                </span>
              </div>
            ) : (
              <div className={styles['history-item-row']}>
                <HistoryChatListItem
                  item={row.session}
                  isActive={highlightedSessionId === row.session.SessionID}
                  handleSetActiveChat={handleSetActiveChat}
                  getPopupContainer={getPopupContainer}
                  overlayClassName={overlayClassName}
                  handleOpenEditName={handleOpenEditName}
                  onWorkspaceDialog={onWorkspaceDialog}
                  handleDeleteChat={handleDeleteChat}
                />
              </div>
            )
          }
        />
        {loading && <div className={styles['history-loading']}>{t('YakitSpin.loading')}</div>}

        {editInfo.current && (
          <EditChatNameModal
            getContainer={document.body}
            zIndex={embedded ? 1110 : undefined}
            info={editInfo.current}
            visible={editShow}
            onCallback={handleCallbackEditName}
          />
        )}
      </div>
    </YakitSpin>
  )
}

export default HistoryChatList

const HistoryChatListItem: FC<HistoryChatListItemProps> = memo((props) => {
  const { item, handleSetActiveChat, getPopupContainer, handleOpenEditName, overlayClassName, handleDeleteChat } = props

  const { t } = useI18nNamespaces(['aiAgent'])

  const store = useStore(globalSessionEngine.sessionStores, (stores) => stores.get(item.SessionID))
  const loading = useStore(
    store ?? idleSessionStore,
    (state) => state.currentChatStatus.status === AITaskStatus.inProgress,
  )
  const [delLoading, setDelLoading] = useState<boolean>(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const edit = () => handleOpenEditName(item)
  const { menu, open, setOpen } = useSessionMenu(item, {
    edit,
    confirmDelete: () => setDeleteConfirmOpen(true),
    openWorkspaceDialog: props.onWorkspaceDialog,
  })
  const displayTitle = useCreation(() => {
    return getSessionDisplayTitle(item)
  }, [item])
  const handleDeleteChatItem = useMemoizedFn(async (info: AISession) => {
    setDelLoading(true)
    try {
      await handleDeleteChat(info)
    } catch {
      // The parent restores the list and reports errors; cancellation is also handled there.
    } finally {
      setDelLoading(false)
    }
  })

  const handleConfirmDelete = useMemoizedFn((e?: MouseEvent<HTMLElement>) => {
    e?.stopPropagation()
    setDeleteConfirmOpen(false)
    handleDeleteChatItem(item)
  })

  const handleCancelDelete = useMemoizedFn((e?: MouseEvent<HTMLElement>) => {
    e?.stopPropagation()
    setDeleteConfirmOpen(false)
  })

  const extraVisible = deleteConfirmOpen || delLoading
  const workspaceAction = props.onWorkspaceDialog && getSessionWorkspaceAction(item)

  return (
    <YakitDropdownMenu
      dropdown={{ trigger: ['contextMenu'], getPopupContainer, overlayClassName, open, onOpenChange: setOpen }}
      menu={menu}
    >
      <div
        key={item.SessionID}
        className={classNames(styles['history-item'], {
          [styles['history-item-active']]: props.isActive,
        })}
        onClick={() => handleSetActiveChat(item)}
        onContextMenu={(event) => event.stopPropagation()}
      >
        <div className={styles['item-info']}>
          {loading ? (
            <YakitSolidLoading />
          ) : (
            <HistorySessionIcon item={item} getPopupContainer={getPopupContainer} overlayClassName={overlayClassName} />
          )}
          <div className={classNames(styles['info-title'], 'yakit-content-single-ellipsis')} title={displayTitle}>
            {displayTitle}
          </div>
        </div>

        <div
          className={styles['item-extra']}
          style={extraVisible ? { display: 'flex' } : undefined}
          onClick={(event) => event.stopPropagation()}
        >
          <Tooltip
            title={t('HistoryChatList.editTitle')}
            getPopupContainer={getPopupContainer}
            classNames={{ root: overlayClassName }}
          >
            <YakitButton
              type="text2"
              className={styles['item-action']}
              aria-label={t('HistoryChatList.editTitle')}
              onClick={edit}
            >
              <PencilOutlined size={14} color="currentColor" />
            </YakitButton>
          </Tooltip>
          {workspaceAction && (
            <Tooltip
              title={t(workspaceAction)}
              getPopupContainer={getPopupContainer}
              classNames={{ root: overlayClassName }}
            >
              <YakitButton
                type="text2"
                className={styles['item-action']}
                aria-label={t(workspaceAction)}
                onClick={() => props.onWorkspaceDialog?.(item)}
              >
                <FolderAddOutlined size={14} color="currentColor" />
              </YakitButton>
            </Tooltip>
          )}
          <Tooltip
            title={t('HistoryChatList.delete')}
            getPopupContainer={getPopupContainer}
            classNames={{ root: overlayClassName }}
          >
            <span className={styles['item-action-trigger']}>
              <YakitPopconfirm
                title={t('HistoryChatList.deleteConfirm')}
                open={deleteConfirmOpen}
                onOpenChange={setDeleteConfirmOpen}
                placement="bottomRight"
                getPopupContainer={getPopupContainer}
                classNames={{ root: overlayClassName }}
                onConfirm={handleConfirmDelete}
                onCancel={handleCancelDelete}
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
})
