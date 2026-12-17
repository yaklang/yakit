import { useEffect, useMemo, useRef, useState, type FC } from 'react'
import { useDebounce, useMemoizedFn, useUpdateEffect } from 'ahooks'
import useGetChatDataStoreKey, { AI_AGENT_HISTORY_AI_SOURCES } from '@/pages/ai-re-act/hooks/useGetChatDataStoreKey'
import { useSidebarSession } from '../../hooks/useSidebarSession'
import emiter from '@/utils/eventBus/eventBus'
import { JSONParseLog } from '@/utils/tool'
import { grpcUpdateAISessionTitle } from '../../grpc'
import { EditChatNameModal } from '../../UtilModals'
import { AISessionDeleteCancelledError, handAIHistoryChatRemove } from '../../historyChat/utils'
import { syncAIAgentPageInfo } from '../../utils/syncAIAgentPageInfo'
import { mergeAISessionUpdate } from '../../historyChat/mergeAISessionUpdate'
import { yakitNotify } from '@/utils/notification'
import { getMainOperatorPageBodyContainerOrBody } from '@/utils/getMainOperatorPageBodyContainer'
import { onNewChat, openAIAgentChatTab } from '../../historyChat/HistoryChat'
import HistoryChatList from '../../historyChat/HistoryChatList/HistoryChatList'
import useSessionList from '../../historyChat/HistoryChatList/hook/useSessionList'
import {
  filterHistorySessionsBySource,
  getHistorySourceQueryPlatform,
  getHistorySourceQuerySources,
  getSessionDisplayTitle,
  type HistorySourceFilter,
} from '../../historyChat/source'
import useAIAgentDispatcher from '../../useContext/useDispatcher'
import useAIAgentStore from '../../useContext/useStore'
import type { AISession } from '../../type/aiChat'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitEmpty } from '@/components/yakitUI/YakitEmpty/YakitEmpty'
import { MessageCirclePlusOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { useCurrentWorkspace, useWorkspaceNames } from '../currentWorkspace'
import { alignCurrentWorkspace } from '../alignCurrentWorkspace'
import { engineSupportsOnlyUnboundWorkspace } from '../../historyChat/engineOnlyUnboundWorkspace'
import { resolveWorkspaceGroupKey, UNBOUND_WORKSPACE_ID } from '../defaultWorkspace'
import { useSessionItemKinds } from './sessionActivity'
import SessionSpaceItem from './SessionSpaceItem/SessionSpaceItem'
import { useSessionWorkspaceModal } from './useSessionMenu'
import SessionSpaceToolbar from './SessionSpaceToolbar/SessionSpaceToolbar'
import SessionStatusFilter from './SessionStatusFilter/SessionStatusFilter'
import {
  isActiveSessionKind,
  type SessionScope,
  type SessionSpaceView,
  type SessionStatusFilter as SessionStatusFilterValue,
} from './type'
import styles from './SessionSpace.module.scss'
import { Flex } from 'antd'

const SessionSpace: FC = () => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const { openChatInNewTab, pageId } = useAIAgentStore()
  // 工作区侧栏在聊天页 Provider 外，context 默认没有 openChatInNewTab，必须新开 Tab
  const shouldOpenChatInNewTab = openChatInNewTab ?? true
  const { setActiveChat, setSetting } = useAIAgentDispatcher()
  const { sessionId: activeSessionId } = useSidebarSession()
  const chatDataStoreKey = useGetChatDataStoreKey()
  const [editingSession, setEditingSession] = useState<AISession>()
  const { openWorkspaceDialog, workspaceModal } = useSessionWorkspaceModal()
  const [sourceFilter, setSourceFilter] = useState<HistorySourceFilter>('local')
  const querySources = useMemo(
    () => getHistorySourceQuerySources(AI_AGENT_HISTORY_AI_SOURCES, sourceFilter),
    [sourceFilter],
  )
  const queryPlatform = useMemo(() => getHistorySourceQueryPlatform(sourceFilter), [sourceFilter])
  const currentWorkspace = useCurrentWorkspace()
  const workspaceId = currentWorkspace?.id
  const workspaceNames = useWorkspaceNames()
  const [scope, setScope] = useState<SessionScope>('space')
  const previousListFilter = useRef({ sourceFilter, scope })
  const [supportsOnlyUnbound, setSupportsOnlyUnbound] = useState(false)
  useEffect(() => {
    let cancelled = false
    void engineSupportsOnlyUnboundWorkspace().then((ok) => {
      if (!cancelled) setSupportsOnlyUnbound(ok)
    })
    return () => {
      cancelled = true
    }
  }, [])
  const workspaceQueryFilter = useMemo(() => {
    if (sourceFilter !== 'local' || scope !== 'space' || !workspaceId) return undefined
    if (workspaceId === UNBOUND_WORKSPACE_ID) {
      return supportsOnlyUnbound ? { OnlyUnboundWorkspace: true as const } : undefined
    }
    const id = Number(workspaceId)
    return Number.isInteger(id) && id > 0 ? { WorkSpaceId: [id] } : undefined
  }, [sourceFilter, scope, workspaceId, supportsOnlyUnbound])
  const [{ sessions, historyListReady }, dispatcher] = useSessionList(querySources, queryPlatform, workspaceQueryFilter)
  const handleScopeChange = useMemoizedFn((next: SessionScope) => {
    setScope(next)
    if (sourceFilter !== 'local') setSourceFilter('local')
  })
  const handleSourceFilter = useMemoizedFn((next: HistorySourceFilter) => {
    setSourceFilter((current) => (current === next ? 'local' : next))
  })
  const [statusFilter, setStatusFilter] = useState<SessionStatusFilterValue>('all')
  const [listElement, setListElement] = useState<HTMLDivElement | null>(null)
  const [search, setSearch] = useState('')
  const searchDebounce = useDebounce(search, { wait: 500 })

  useEffect(() => {
    dispatcher.loadHistoryData(true)
  }, [dispatcher])

  useEffect(() => {
    const handleSessionData = (data: string) => {
      const payload = JSONParseLog(data, { throwOnError: false }) as
        | {
            type?: string
            payload?: AISession
            sessionId?: string
            updates?: Partial<AISession>
            preserveSessions?: boolean
          }
        | undefined
      if (payload?.type === 'refresh') {
        if (!payload.preserveSessions) dispatcher.setSessions([])
        dispatcher.resetPagination()
        dispatcher.loadHistoryData(true)
        return
      }
      if (payload?.type === 'updateSession' && payload.sessionId && payload.updates) {
        dispatcher.setSessions((prev) =>
          prev.map((item) =>
            mergeAISessionUpdate(item, payload.sessionId as string, payload.updates as Partial<AISession>),
          ),
        )
        return
      }
      if (payload?.type !== 'prependSession' || !payload.payload) return
      const session = payload.payload
      if (!AI_AGENT_HISTORY_AI_SOURCES.includes(session.Source ?? '')) return
      dispatcher.setSessions((prev) => [session, ...prev.filter((item) => item.SessionID !== session.SessionID)])
    }
    emiter.on('sessionData', handleSessionData)
    return () => {
      emiter.off('sessionData', handleSessionData)
    }
  }, [dispatcher])

  useUpdateEffect(() => {
    const previous = previousListFilter.current
    previousListFilter.current = { sourceFilter, scope }
    if (previous.sourceFilter !== sourceFilter || previous.scope !== scope) dispatcher.setSessions([])
    dispatcher.resetPagination()
    dispatcher.loadHistoryData(true)
  }, [sourceFilter, workspaceId, scope])

  useUpdateEffect(() => {
    if (!supportsOnlyUnbound) return
    dispatcher.resetPagination()
    dispatcher.loadHistoryData(true)
  }, [supportsOnlyUnbound])

  const spaceSessions = useMemo<SessionSpaceView[]>(() => sessions, [sessions])

  const scopedSessions = useMemo(() => {
    if (sourceFilter !== 'local') return filterHistorySessionsBySource(spaceSessions, sourceFilter)
    if (scope !== 'space')
      return spaceSessions.filter((item) => (item.Source ?? item.StartParams?.Source ?? '') !== 'im')
    if (!workspaceId) return []
    return spaceSessions.filter((item) => {
      const source = item.Source ?? item.StartParams?.Source ?? ''
      if (source !== 'ai' && source !== '') return false
      return resolveWorkspaceGroupKey(item.WorkSpaceId, workspaceNames) === workspaceId
    })
  }, [spaceSessions, scope, sourceFilter, workspaceId, workspaceNames])

  const sessionKinds = useSessionItemKinds(scopedSessions.map((item) => item.SessionID))
  const sessionsWithKind = useMemo(
    () => scopedSessions.map((item) => ({ ...item, kind: sessionKinds[item.SessionID] ?? 'idle' })),
    [scopedSessions, sessionKinds],
  )
  const activeSessions = useMemo(
    () => sessionsWithKind.filter((item) => isActiveSessionKind(item.kind)),
    [sessionsWithKind],
  )
  const idleSessions = useMemo(
    () => sessionsWithKind.filter((item) => !isActiveSessionKind(item.kind)),
    [sessionsWithKind],
  )
  const visibleActiveSessions = useMemo(() => {
    if (statusFilter === 'idle') return []
    if (!searchDebounce) return activeSessions
    const lower = searchDebounce.toLowerCase()
    return activeSessions.filter((item) => getSessionDisplayTitle(item).toLowerCase().includes(lower))
  }, [activeSessions, statusFilter, searchDebounce])
  const historySessions = statusFilter === 'active' ? [] : idleSessions
  const visibleIdleSessions = useMemo(() => {
    if (statusFilter === 'active') return []
    if (!searchDebounce) return idleSessions
    const lower = searchDebounce.toLowerCase()
    return idleSessions.filter((item) => getSessionDisplayTitle(item).toLowerCase().includes(lower))
  }, [idleSessions, statusFilter, searchDebounce])
  const listEmpty = visibleActiveSessions.length === 0 && visibleIdleSessions.length === 0
  const handleNewChat = useMemoizedFn(() => onNewChat(shouldOpenChatInNewTab, pageId))
  const handleEditActiveName = useMemoizedFn(async (result: boolean, info?: AISession) => {
    if (result && info) {
      try {
        await grpcUpdateAISessionTitle({ SessionID: info.SessionID, Title: info.Title })
        syncAIAgentPageInfo({ sessionId: info.SessionID, title: info.Title, emitSessionData: false })
        dispatcher.setSessions((prev) => prev.map((item) => (item.SessionID === info.SessionID ? info : item)))
        emiter.emit(
          'sessionData',
          JSON.stringify({ type: 'updateSession', sessionId: info.SessionID, updates: { Title: info.Title } }),
        )
      } catch (error) {
        yakitNotify('error', t('HistoryChatList.updateTitleFailed', { error: String(error) }))
      }
    }
    setEditingSession(undefined)
  })
  const handleDeleteActive = useMemoizedFn(async (info: SessionSpaceView) => {
    const loaded = dispatcher.getSessions?.() ?? []
    const base = loaded.some((item) => item.SessionID === info.SessionID) ? loaded : sessions
    if (!base.some((item) => item.SessionID === info.SessionID)) {
      yakitNotify('error', t('HistoryChatList.chatNotFound'))
      throw new Error('chat not found')
    }
    const next = base.filter((item) => item.SessionID !== info.SessionID)
    try {
      await handAIHistoryChatRemove({
        grpcDeleteAISessionParams: { Filter: { SessionID: [info.SessionID], Source: AI_AGENT_HISTORY_AI_SOURCES } },
        handleClearAIImageParams: { chatDataStoreKey, sessionID: [info.SessionID] },
        deleteSessionsParams: { sessionIds: [info.SessionID], source: [] },
      })
      dispatcher.setSessions(next)
      emiter.emit('sessionData', JSON.stringify({ type: 'refresh' }))
      if (next.length === 0 || activeSessionId === info.SessionID) {
        onNewChat(false, pageId)
        setActiveChat(undefined)
      }
    } catch (error) {
      if (!(error instanceof AISessionDeleteCancelledError)) {
        yakitNotify('error', t('HistoryChatList.deleteFailed', { error: String(error) }))
      }
      throw error
    }
  })
  const alignWorkspace = useMemoizedFn((item: Pick<SessionSpaceView, 'WorkSpaceId'>) => {
    alignCurrentWorkspace(item.WorkSpaceId)
  })
  const handleOpenSession = useMemoizedFn((item: SessionSpaceView) => {
    alignWorkspace(item)
    if (shouldOpenChatInNewTab) {
      openAIAgentChatTab(item)
      return
    }
    setSetting((old) => ({
      ...old,
      SyncPerceptionTrigger: item.StartParams?.SyncPerceptionTrigger ?? false,
      EnablePlan: item.StartParams?.EnablePlan ?? false,
      SingleModelMode: item.StartParams?.SingleModelMode ?? false,
      DisableMemoryTriage: item.StartParams?.DisableMemoryTriage ?? false,
      Strategy: {
        EnableMultiAgent: item.StartParams?.Strategy?.EnableMultiAgent ?? false,
        EnableGoalMode: item.StartParams?.Strategy?.EnableGoalMode ?? false,
        GoalMinIterations: item.StartParams?.Strategy?.GoalMinIterations ?? 0,
        MaxSubAgents: item.StartParams?.Strategy?.MaxSubAgents ?? 0,
      },
    }))
    setActiveChat(item)
  })

  return (
    <div className={styles['session-space']}>
      <SessionSpaceToolbar
        scope={scope}
        search={search}
        sessions={sessions}
        visibleSessions={scopedSessions}
        dispatcher={dispatcher}
        onScopeChange={handleScopeChange}
        onSearchChange={setSearch}
        onSearchReset={() => setSearch('')}
        onNewChat={handleNewChat}
        sourceFilter={sourceFilter}
        onSourceFilter={handleSourceFilter}
        historyListReady={historyListReady}
      />
      <SessionStatusFilter
        value={statusFilter}
        totalCount={scopedSessions.length}
        activeCount={activeSessions.length}
        idleCount={idleSessions.length}
        onChange={setStatusFilter}
      />
      <div className={styles['list']} ref={setListElement}>
        {listEmpty ? (
          <div className={styles.empty}>
            <YakitEmpty title={t('SessionSpace.noContent')}>
              <div className={styles['empty-actions']}>
                <YakitButton type="primary" icon={<MessageCirclePlusOutlined />} onClick={handleNewChat}>
                  {t('HistoryChat.newChat')}
                </YakitButton>
              </div>
            </YakitEmpty>
          </div>
        ) : (
          <>
            {visibleActiveSessions.length > 0 && (
              <section className={styles['active-group']}>
                <div className={styles['group-title']}>{t('SessionSpace.active')}</div>
                <Flex vertical gap={1}>
                  {visibleActiveSessions.map((item) => (
                    <SessionSpaceItem
                      key={item.SessionID}
                      item={item}
                      selected={item.SessionID === activeSessionId}
                      onClick={handleOpenSession}
                      onEdit={setEditingSession}
                      onWorkspaceDialog={openWorkspaceDialog}
                      onDelete={handleDeleteActive}
                    />
                  ))}
                </Flex>
              </section>
            )}
            {statusFilter !== 'active' && (
              <div className={styles['history-list']}>
                <HistoryChatList
                  search={searchDebounce}
                  sessionList={historySessions}
                  aiSource={AI_AGENT_HISTORY_AI_SOURCES}
                  setSessions={dispatcher.setSessions}
                  loadHistoryData={dispatcher.loadHistoryData}
                  getSessions={dispatcher.getSessions}
                  embedded
                  scrollParent={listElement}
                  openChatInNewTab={shouldOpenChatInNewTab}
                  groupBy={sourceFilter === 'local' && scope === 'all' ? 'workspace' : 'time'}
                  workspaceNames={workspaceNames}
                  currentWorkspaceId={workspaceId}
                  onOpenSession={alignWorkspace}
                  onWorkspaceDialog={openWorkspaceDialog}
                />
              </div>
            )}
          </>
        )}
      </div>
      {workspaceModal}
      {editingSession && (
        <EditChatNameModal
          getContainer={getMainOperatorPageBodyContainerOrBody()}
          zIndex={1110}
          info={editingSession}
          visible
          onCallback={handleEditActiveName}
        />
      )}
    </div>
  )
}

export default SessionSpace
