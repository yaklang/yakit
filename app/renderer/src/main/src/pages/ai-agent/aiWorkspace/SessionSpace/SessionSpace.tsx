import { useEffect, useMemo, useState, type FC } from 'react'
import { useDebounce, useMemoizedFn } from 'ahooks'
import { AI_AGENT_HISTORY_AI_SOURCES } from '@/pages/ai-re-act/hooks/useGetChatDataStoreKey'
import { onNewChat } from '../../historyChat/HistoryChat'
import HistoryChatList from '../../historyChat/HistoryChatList/HistoryChatList'
import useSessionList from '../../historyChat/HistoryChatList/hook/useSessionList'
import useAIAgentStore from '../../useContext/useStore'
import SessionSpaceToolbar from './SessionSpaceToolbar/SessionSpaceToolbar'
import SessionStatusFilter from './SessionStatusFilter/SessionStatusFilter'
import type { SessionScope, SessionSpaceView, SessionStatusFilter as SessionStatusFilterValue } from './type'
import styles from './SessionSpace.module.scss'

const SessionSpace: FC = () => {
  const { openChatInNewTab, pageId } = useAIAgentStore()
  const [{ sessions }, dispatcher] = useSessionList(AI_AGENT_HISTORY_AI_SOURCES)
  const [scope, setScope] = useState<SessionScope>('space')
  const [statusFilter, setStatusFilter] = useState<SessionStatusFilterValue>('all')
  const [search, setSearch] = useState('')
  const searchDebounce = useDebounce(search, { wait: 500 })

  useEffect(() => {
    dispatcher.loadHistoryData(true)
  }, [dispatcher])

  const spaceSessions = useMemo<SessionSpaceView[]>(
    () =>
      sessions.map((item) => ({
        ...item,
        kind: undefined,
        subtitle: undefined,
      })),
    [sessions],
  )

  const scopedSessions = useMemo(() => {
    // 工作空间绑定尚未接入，本空间与全部暂用同一份会话
    if (scope === 'space') return spaceSessions
    return spaceSessions
  }, [spaceSessions, scope])

  const activeCount = useMemo(() => scopedSessions.filter((item) => item.kind === 'running').length, [scopedSessions])
  const idleCount = scopedSessions.length - activeCount

  const filteredSessions = useMemo(() => {
    if (statusFilter === 'active') return scopedSessions.filter((item) => item.kind === 'running')
    if (statusFilter === 'idle') return scopedSessions.filter((item) => item.kind !== 'running')
    return scopedSessions
  }, [scopedSessions, statusFilter])

  const handleNewChat = useMemoizedFn(() => onNewChat(openChatInNewTab, pageId))

  return (
    <div className={styles['session-space']}>
      <SessionSpaceToolbar
        scope={scope}
        search={search}
        onScopeChange={setScope}
        onSearchChange={setSearch}
        onNewChat={handleNewChat}
      />
      <SessionStatusFilter
        value={statusFilter}
        totalCount={scopedSessions.length}
        activeCount={activeCount}
        idleCount={idleCount}
        onChange={setStatusFilter}
      />
      <div className={styles['list']}>
        <HistoryChatList
          search={searchDebounce}
          sessionList={filteredSessions}
          aiSource={AI_AGENT_HISTORY_AI_SOURCES}
          setSessions={dispatcher.setSessions}
          loadHistoryData={dispatcher.loadHistoryData}
          getSessions={dispatcher.getSessions}
          embedded
        />
      </div>
    </div>
  )
}

export default SessionSpace
