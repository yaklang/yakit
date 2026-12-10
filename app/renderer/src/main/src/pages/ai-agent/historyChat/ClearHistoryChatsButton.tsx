import { useMemo, useState } from 'react'
import { useMemoizedFn } from 'ahooks'
import { TrashOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { Tooltip } from 'antd'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import type { YakitMenuItemType } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitNotify } from '@/utils/notification'
import emiter from '@/utils/eventBus/eventBus'
import type { YakitRouteType } from '@/enums/yakitRoute'
import { usePageInfo } from '@/store/pageInfo'
import { shallow } from 'zustand/shallow'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { sessionStatusStore } from '@/pages/ai-re-act/hooks/sessionStatus/sessionStatusStore'
import useGetChatDataStoreKey, { getImageStoreKeyByAISource } from '@/pages/ai-re-act/hooks/useGetChatDataStoreKey'
import type { AISource } from '@/pages/ai-re-act/hooks/grpcApi'
import { ReActChatEventEnum } from '../defaultConstant'
import { handleClearAIImage } from '../components/aiMilkdownInput/aiCustomFile/hooks/useDeleteAIImageByNode'
import { grpcDeleteAISession } from '../grpc'
import useAIAgentStore from '../useContext/useStore'
import useAIAgentDispatcher from '../useContext/useDispatcher'
import type { AISession, DeleteAISessionRequest } from '../type/aiChat'
import type { SessionListDispatcher } from './HistoryChatList/hook/useSessionList'
import { DAY_MS, getChatTimestamp } from './HistoryChatList/HistoryChatList'
import {
  AISessionDeleteCancelledError,
  DeleteSessionsAISourceEnum,
  closeDeletedSessionTabs,
  handAIHistoryChatRemove,
  type DeleteSessionsAISourceType,
} from './utils'
import {
  filterHistorySessionsBySource,
  getHistorySourceDeleteSessionSource,
  getHistorySourceQueryPlatform,
  getHistorySourceQuerySources,
  type HistorySourceFilter,
} from './source'
import { imageSessionIdsForClear, positiveWorkSpaceId, sessionBelongsToWorkspace } from './workspaceSessionDelete'
import styles from './HistoryChat.module.scss'

const ALL_DELETE_SESSION_SOURCES = Object.values(DeleteSessionsAISourceEnum) as DeleteSessionsAISourceType[]

/** workspace：只清本空间。all：清空当前来源。不传则沿用旧入口。 */
export type HistoryClearTarget = 'workspace' | 'all'

const renderClearConfirm = (
  label: string,
  title: string,
  onConfirm: () => void,
  overlayOptions?: {
    getPopupContainer?: () => HTMLElement
    overlayClassName?: string
  },
) => {
  return (
    <YakitPopconfirm
      placement="bottomRight"
      title={title}
      onConfirm={onConfirm}
      getPopupContainer={overlayOptions?.getPopupContainer}
      classNames={{ root: overlayOptions?.overlayClassName }}
    >
      <div className={styles['clear-confirm-trigger']} onClick={(e) => e.stopPropagation()}>
        {label}
      </div>
    </YakitPopconfirm>
  )
}

export interface ClearHistoryChatsButtonProps {
  sessions: AISession[]
  visibleSessions: AISession[]
  aiSource: AISource[]
  dispatcher: Pick<SessionListDispatcher, 'setSessions' | 'resetPagination'>
  historySourceFilter?: HistorySourceFilter
  enableHistorySourceFilter?: boolean
  onSearchReset?: () => void
  onLoadingChange?: (loading: boolean) => void
  getPopupContainer?: () => HTMLElement
  embedded?: boolean
  /**
   * workspace 只清当前工作空间，缺少有效 id 时不提交。
   * all 清空当前来源。不传时有有效 workSpaceId 才限定本空间，否则按全部删除。
   */
  clearTarget?: HistoryClearTarget
  /** 本空间清空时的工作空间 id。clearTarget 为 workspace 且无效时禁止提交 */
  workSpaceId?: number
  /** 默认空间把未绑定会话算进本空间，删除时用 SessionID 补删 */
  includeUnboundWorkspace?: boolean
  /** 当前来源历史已成功查完。默认空间补删未绑定会话依赖这份列表 */
  historyListReady?: boolean
  workspaceNames?: Record<string, string>
  /** 新入口：只有明确全量清理才传空图片 ID；平台筛选传该平台的会话 ID */
  preciseSessionImages?: boolean
}

/** 历史会话的清空菜单：一天、一周、三十天、全部。 */
export const useClearHistoryChats = ({
  sessions,
  visibleSessions,
  aiSource,
  dispatcher,
  historySourceFilter = 'local',
  enableHistorySourceFilter = false,
  onSearchReset,
  onLoadingChange,
  getPopupContainer,
  embedded,
  clearTarget,
  workSpaceId,
  includeUnboundWorkspace = false,
  historyListReady = true,
  workspaceNames,
  preciseSessionImages = false,
}: ClearHistoryChatsButtonProps) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const { setActiveChat, getSetting } = useAIAgentDispatcher()
  const { activeChat, pageId } = useAIAgentStore()
  const chatDataStoreKey = useGetChatDataStoreKey()
  const currentRouteKey = usePageInfo((state) => state.getCurrentPageTabRouteKey(), shallow)
  const [clearLoading, setClearLoading] = useState(false)
  const isGlobalAIAgentHistory = aiSource.includes('ai') && aiSource.includes('im') && aiSource.includes('')
  const workspaceClear = clearTarget === 'workspace'
  const validWorkSpaceId =
    historySourceFilter === 'local' && workSpaceId != null && Number.isInteger(workSpaceId) && workSpaceId > 0
      ? workSpaceId
      : undefined
  const scopedWorkSpaceId = clearTarget === 'all' ? undefined : validWorkSpaceId
  const workspaceClearBlocked = workspaceClear && scopedWorkSpaceId == null
  const historyListBlocked = includeUnboundWorkspace && !historyListReady
  const inScopedWorkspace = (workSpaceIdValue: number | string | null | undefined) =>
    scopedWorkSpaceId != null &&
    sessionBelongsToWorkspace(workSpaceIdValue, scopedWorkSpaceId, {
      includeUnbound: includeUnboundWorkspace,
      names: workspaceNames,
    })
  const sessionInScopedWorkspace = (session: AISession) => inScopedWorkspace(session.WorkSpaceId)
  const historyQuerySources = enableHistorySourceFilter
    ? getHistorySourceQuerySources(aiSource, historySourceFilter)
    : aiSource
  const historyQueryPlatform = enableHistorySourceFilter ? getHistorySourceQueryPlatform(historySourceFilter) : []
  const embeddedOverlayClass = styles['history-chat-embedded-overlay']
  const embeddedOverlayOptions = embedded
    ? {
        getPopupContainer,
        overlayClassName: styles['history-chat-embedded-popconfirm'],
      }
    : undefined

  const setLoading = (loading: boolean) => {
    setClearLoading(loading)
    onLoadingChange?.(loading)
  }

  const getRouteSessionIds = useMemoizedFn((sources: AISource[]) => {
    const route = currentRouteKey as YakitRouteType
    return sources.flatMap((source) => globalSessionEngine.getSessionIdsBySourceAndRoute(source, route))
  })

  const removeUnboundSessions = useMemoizedFn(async (ids: string[], imageStoreKey: string, sources: AISource[]) => {
    if (ids.length === 0) return
    const unboundFilter: DeleteAISessionRequest = { Filter: { SessionID: ids, Source: sources } }
    await grpcDeleteAISession(unboundFilter, true)
    await closeDeletedSessionTabs(unboundFilter)
    await globalSessionEngine.deleteSessions({ sessionIds: ids, source: [] })
    handleClearAIImage({ chatDataStoreKey: imageStoreKey, sessionID: ids })
  })

  const handleClearAllChat = useMemoizedFn(async () => {
    if (clearLoading) return
    if (workspaceClearBlocked) {
      yakitNotify('warning', t('HistoryChat.workspaceNotReady'))
      return
    }
    if (historyListBlocked) {
      yakitNotify('warning', t('HistoryChat.historyListNotReady'))
      return
    }
    const sources = isGlobalAIAgentHistory ? aiSource : historyQuerySources
    if (!isGlobalAIAgentHistory && visibleSessions.length === 0 && getRouteSessionIds(sources).length === 0) {
      yakitNotify('info', t('HistoryChat.noChatsToClear'))
      return
    }

    setLoading(true)
    sessionStatusStore.getState().setSourceDeleting(sources, true)
    try {
      let filter: DeleteAISessionRequest = {}
      let deleteSessionsSource: DeleteSessionsAISourceType[] = sources
      const scopedSessions = scopedWorkSpaceId ? [...sessions, ...visibleSessions].filter(sessionInScopedWorkspace) : []
      const routeSessionInScope = (sessionId: string) => {
        const loaded = [...sessions, ...visibleSessions].find((item) => item.SessionID === sessionId)
        if (loaded) return sessionInScopedWorkspace(loaded)
        // 只有本次新建写进 request 的正数 id 才能代表绑定。重连请求不含该字段，不能当成未绑定。
        const requestId = positiveWorkSpaceId(globalSessionEngine.getSession(sessionId)?.request.WorkSpaceId)
        return requestId != null && inScopedWorkspace(requestId)
      }
      const scopedSessionIds = scopedWorkSpaceId
        ? Array.from(
            new Set([
              ...scopedSessions.map((item) => item.SessionID),
              ...getRouteSessionIds(historyQuerySources).filter(routeSessionInScope),
            ]),
          )
        : []
      const unboundSessionIds = includeUnboundWorkspace
        ? Array.from(
            new Set(
              scopedSessions
                .filter((item) => positiveWorkSpaceId(item.WorkSpaceId) == null)
                .map((item) => item.SessionID),
            ),
          )
        : []
      const unboundSessionIdSet = new Set(unboundSessionIds)
      const boundSessionIds = scopedSessionIds.filter((id) => !unboundSessionIdSet.has(id))
      if (scopedWorkSpaceId) {
        filter = { Filter: { Source: historyQuerySources, WorkSpaceId: [scopedWorkSpaceId] } }
        deleteSessionsSource = []
      } else if (isGlobalAIAgentHistory && historySourceFilter === 'local') {
        filter = { DeleteAll: true }
        deleteSessionsSource = ALL_DELETE_SESSION_SOURCES
      } else if (isGlobalAIAgentHistory && enableHistorySourceFilter) {
        filter = { Filter: { Source: ['im'], Platform: historyQueryPlatform } }
        deleteSessionsSource = [getHistorySourceDeleteSessionSource(historySourceFilter)]
      } else {
        filter = { Filter: { Source: historyQuerySources, Platform: historyQueryPlatform } }
      }
      const directoryImageClear = !scopedWorkSpaceId && (!preciseSessionImages || !!filter.DeleteAll)
      const listedPlatformSessionIds =
        preciseSessionImages && !directoryImageClear && !scopedWorkSpaceId
          ? Array.from(
              new Set([
                ...filterHistorySessionsBySource([...sessions, ...visibleSessions], historySourceFilter).map(
                  (item) => item.SessionID,
                ),
                ...globalSessionEngine.getSessionIdsBySourceAndRoute(
                  getHistorySourceDeleteSessionSource(historySourceFilter),
                  currentRouteKey as YakitRouteType,
                ),
              ]),
            )
          : []
      const imageSessionIds = imageSessionIdsForClear(
        scopedWorkSpaceId ? boundSessionIds : listedPlatformSessionIds,
        directoryImageClear ? 'directory' : 'sessions',
      )
      await handAIHistoryChatRemove({
        grpcDeleteAISessionParams: filter,
        handleClearAIImageParams: imageSessionIds ? { chatDataStoreKey, sessionID: imageSessionIds } : undefined,
        deleteSessionsParams: {
          sessionIds: scopedWorkSpaceId ? boundSessionIds : [],
          source: deleteSessionsSource,
        },
        scheduleSessionIds: filter.DeleteAll
          ? []
          : scopedWorkSpaceId
            ? scopedSessionIds
            : Array.from(new Set([...visibleSessions.map((item) => item.SessionID), ...getRouteSessionIds(sources)])),
      })
      await removeUnboundSessions(unboundSessionIds, chatDataStoreKey, historyQuerySources)
      const activeInScope =
        !!activeChat &&
        (!!filter.DeleteAll ||
          ((!scopedWorkSpaceId || sessionInScopedWorkspace(activeChat)) &&
            (enableHistorySourceFilter
              ? filterHistorySessionsBySource([activeChat], historySourceFilter).length > 0
              : historyQuerySources.some((item) => (activeChat.Source ?? '') === item))))
      if (activeInScope) {
        emiter.emit('onReActChatEvent', JSON.stringify({ type: ReActChatEventEnum.NEW_CHAT, pageId }))
        setActiveChat?.(undefined)
      }
      dispatcher.setSessions?.(
        scopedWorkSpaceId ? (prev) => prev.filter((item) => !sessionInScopedWorkspace(item)) : [],
      )
      dispatcher.resetPagination?.()
      onSearchReset?.()
      emiter.emit('sessionData', JSON.stringify({ type: 'refresh' }))
      yakitNotify('success', t('HistoryChat.allChatsCleared'))
    } catch (e) {
      if (!(e instanceof AISessionDeleteCancelledError)) {
        yakitNotify('error', t('HistoryChat.clearFailed', { error: String(e) }))
      }
    } finally {
      sessionStatusStore.getState().setSourceDeleting(sources, false)
      setLoading(false)
    }
  })

  const handleClearChatByDays = useMemoizedFn(async (days: number) => {
    if (clearLoading) return
    if (workspaceClearBlocked) {
      yakitNotify('warning', t('HistoryChat.workspaceNotReady'))
      return
    }
    if (historyListBlocked) {
      yakitNotify('warning', t('HistoryChat.historyListNotReady'))
      return
    }

    const beforeTimestamp = Date.now() - days * DAY_MS
    const sessionIds = visibleSessions
      .filter((session) => getChatTimestamp(session) <= beforeTimestamp)
      .map((session) => session.SessionID)

    if (sessionIds.length === 0) {
      yakitNotify('info', t('HistoryChat.noChatsBeforeDays', { days }))
      return
    }

    setLoading(true)
    sessionStatusStore.getState().setSourceDeleting(historyQuerySources, true)
    try {
      const beforeTimestampSeconds = Math.floor(beforeTimestamp / 1000)
      const filter =
        enableHistorySourceFilter && historySourceFilter !== 'local'
          ? {
              SessionID: sessionIds,
              Source: historyQuerySources,
              Platform: historyQueryPlatform,
            }
          : {
              BeforeTimestamp: beforeTimestampSeconds,
              Source: historyQuerySources,
              ...(scopedWorkSpaceId ? { WorkSpaceId: [scopedWorkSpaceId] } : {}),
            }
      const unboundDayIds =
        includeUnboundWorkspace && scopedWorkSpaceId
          ? visibleSessions
              .filter((item) => sessionIds.includes(item.SessionID) && positiveWorkSpaceId(item.WorkSpaceId) == null)
              .map((item) => item.SessionID)
          : []
      const unboundDayIdSet = new Set(unboundDayIds)
      const boundDayIds = sessionIds.filter((id) => !unboundDayIdSet.has(id))
      const source = getSetting().Source || 'ai'
      const imageStoreKey = getImageStoreKeyByAISource(source)
      await handAIHistoryChatRemove({
        grpcDeleteAISessionParams: { Filter: filter },
        handleClearAIImageParams: boundDayIds.length
          ? { chatDataStoreKey: imageStoreKey, sessionID: boundDayIds }
          : undefined,
        deleteSessionsParams: { sessionIds: boundDayIds, source: [] },
        scheduleSessionIds: sessionIds,
      })
      await removeUnboundSessions(unboundDayIds, imageStoreKey, historyQuerySources)
      const kept = (item: AISession) =>
        (scopedWorkSpaceId != null && !sessionInScopedWorkspace(item)) || getChatTimestamp(item) > beforeTimestamp
      const nextChats = sessions.filter(kept)
      const activeDeleted = !!activeChat && sessionIds.includes(activeChat.SessionID)
      if (nextChats.length === 0 || activeDeleted) {
        emiter.emit('onReActChatEvent', JSON.stringify({ type: ReActChatEventEnum.NEW_CHAT, pageId }))
        setActiveChat?.(undefined)
        onSearchReset?.()
      }

      dispatcher.setSessions?.(scopedWorkSpaceId ? (prev) => prev.filter(kept) : nextChats)
      dispatcher.resetPagination?.()
      emiter.emit('sessionData', JSON.stringify({ type: 'refresh' }))
      yakitNotify('success', t('HistoryChat.clearedBeforeDays', { days }))
    } catch (e) {
      if (!(e instanceof AISessionDeleteCancelledError)) {
        yakitNotify('error', t('HistoryChat.clearFailed', { error: String(e) }))
      }
    } finally {
      sessionStatusStore.getState().setSourceDeleting(historyQuerySources, false)
      setLoading(false)
    }
  })

  const disabled = clearLoading || historyListBlocked || (!isGlobalAIAgentHistory && visibleSessions.length === 0)

  const menuData: YakitMenuItemType[] = useMemo(
    () => [
      {
        key: '1',
        label: renderClearConfirm(
          t('HistoryChat.oneDay'),
          t('HistoryChat.clearConfirm', { days: t('HistoryChat.oneDay') }),
          () => handleClearChatByDays(1),
          embeddedOverlayOptions,
        ),
      },
      {
        key: '7',
        label: renderClearConfirm(
          t('HistoryChat.oneWeek'),
          t('HistoryChat.clearConfirm', { days: t('HistoryChat.oneWeek') }),
          () => handleClearChatByDays(7),
          embeddedOverlayOptions,
        ),
      },
      {
        key: '30',
        label: renderClearConfirm(
          t('HistoryChat.thirtyDays'),
          t('HistoryChat.clearConfirm', { days: t('HistoryChat.thirtyDays') }),
          () => handleClearChatByDays(30),
          embeddedOverlayOptions,
        ),
      },
      { type: 'divider' },
      {
        key: 'all',
        label: renderClearConfirm(
          t('HistoryChat.clearAll'),
          t('HistoryChat.clearAllConfirm'),
          handleClearAllChat,
          embeddedOverlayOptions,
        ),
      },
    ],
    [t, handleClearChatByDays, handleClearAllChat, embeddedOverlayOptions],
  )

  return { disabled, menuData, clearLoading, getPopupContainer, embedded, embeddedOverlayClass, t }
}

const ClearHistoryChatsButton = (props: ClearHistoryChatsButtonProps) => {
  const { disabled, menuData, clearLoading, getPopupContainer, embedded, embeddedOverlayClass, t } =
    useClearHistoryChats(props)

  return (
    <YakitDropdownMenu
      menu={{ data: menuData }}
      dropdown={{
        trigger: ['click'],
        placement: 'bottomRight',
        disabled,
        getPopupContainer,
        overlayClassName: embedded ? embeddedOverlayClass : undefined,
      }}
    >
      <Tooltip title={t('HistoryChat.clearChats')} placement="topRight" getPopupContainer={getPopupContainer}>
        <YakitButton
          disabled={disabled}
          colors="danger"
          type="text2"
          loading={clearLoading}
          aria-label={t('HistoryChat.clearChats')}
          icon={<TrashOutlined color="currentColor" size={16} />}
        />
      </Tooltip>
    </YakitDropdownMenu>
  )
}

export default ClearHistoryChatsButton
