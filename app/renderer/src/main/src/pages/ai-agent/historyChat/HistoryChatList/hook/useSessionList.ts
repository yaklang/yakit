import { grpcQueryAISession } from '@/pages/ai-agent/grpc'
import type { AISession, QueryAISessionRequest } from '@/pages/ai-agent/type/aiChat'
import type { AISource } from '@/pages/ai-re-act/hooks/grpcApi'
import useGetSetState from '@/pages/pluginHub/hooks/useGetSetState'
import { useCreation, useMemoizedFn } from 'ahooks'
import { cloneDeep } from 'lodash'
import { useRef, useState } from 'react'

interface SessionListState {
  sessions: AISession[]
  historyListReady: boolean
}

export interface SessionListDispatcher {
  getSessions?: () => AISession[]
  setSessions: (sessions: AISession[] | ((prev: AISession[]) => AISession[])) => void
  refreshSession: (sessionId: string) => Promise<void>
  loadHistoryData: (isRefresh?: boolean) => Promise<number>
  resetPagination: () => void
}

const initialHistoryPagination = {
  Page: 1,
  Limit: 10,
  OrderBy: 'last_used_at',
  Order: 'desc',
  total: 0,
}

export type SessionWorkspaceQueryFilter = Pick<
  NonNullable<QueryAISessionRequest['Filter']>,
  'OnlyUnboundWorkspace' | 'WorkSpaceId'
>

const mergeUniqueChats = (prev: AISession[], next: AISession[]) => {
  if (!next.length) return prev

  const sessionIds = new Set(prev.map((item) => item.SessionID))
  const uniqueNext = next.filter((item) => !sessionIds.has(item.SessionID))
  return uniqueNext.length ? [...prev, ...uniqueNext] : prev
}

const useSessionList = (
  aiSource: AISource[],
  platform: string[] = [],
  workspaceFilter?: SessionWorkspaceQueryFilter,
) => {
  const [_, setPagination, getPagination] = useGetSetState(cloneDeep(initialHistoryPagination))
  const [sessions, setSessions, getSessions] = useGetSetState<AISession[]>([])
  const [historyListReady, setHistoryListReady] = useState(false)
  const historyLoadingRef = useRef(false)
  const requestSeqRef = useRef(0)
  const refreshPendingRef = useRef(false)

  const sessionQueryFilter = (extra?: QueryAISessionRequest['Filter']): QueryAISessionRequest['Filter'] => ({
    ...(aiSource.length ? { Source: aiSource } : {}),
    ...(platform.length ? { Platform: platform } : {}),
    ...workspaceFilter,
    ...extra,
  })

  const refreshSession = useMemoizedFn(async (sessionId: string) => {
    // 本来就在第一个，不需要重复请求
    if (getSessions().at(0)?.SessionID === sessionId) return
    try {
      const { Data } = await grpcQueryAISession({
        Pagination: initialHistoryPagination,
        Filter: sessionQueryFilter({ SessionID: [sessionId] }),
      })
      setSessions((prev) => {
        const filterData = prev.filter((item) => item.SessionID !== sessionId)
        return [...Data, ...filterData]
      })
    } catch {}
  })

  const loadHistoryData = useMemoizedFn(async (isRefresh?: boolean): Promise<number> => {
    if (historyLoadingRef.current) {
      if (isRefresh) {
        refreshPendingRef.current = true
        requestSeqRef.current += 1
        setHistoryListReady(false)
      }
      return getPagination().total || 0
    }

    if (isRefresh) setHistoryListReady(false)

    const currentPagination = isRefresh ? { ...initialHistoryPagination } : getPagination()

    if (!isRefresh) {
      const currentChats = getSessions()
      if (currentPagination.total > 0 && currentChats.length >= currentPagination.total) {
        return currentPagination.total
      }
    }

    const mySeq = ++requestSeqRef.current
    historyLoadingRef.current = true
    let result = currentPagination.total || 0
    let pendingRefresh = false
    try {
      const { Data, Total } = await grpcQueryAISession({
        Pagination: {
          ...currentPagination,
          Limit: -1,
        },
        Filter: sessionQueryFilter(),
      })
      if (mySeq !== requestSeqRef.current) {
        result = getPagination().total || 0
      } else {
        if (isRefresh) {
          setSessions(Data)
          setPagination({ ...initialHistoryPagination, Page: 2, total: Total })
        } else {
          setSessions((prev) => mergeUniqueChats(prev, Data))
          setPagination({
            ...currentPagination,
            Page: currentPagination.Page + 1,
            total: Total,
          })
        }
        setHistoryListReady(true)
        result = Total
      }
    } catch {
      result = currentPagination.total || 0
    } finally {
      if (mySeq === requestSeqRef.current) historyLoadingRef.current = false
      if (refreshPendingRef.current) {
        refreshPendingRef.current = false
        historyLoadingRef.current = false
        pendingRefresh = true
      }
    }
    return pendingRefresh ? loadHistoryData(true) : result
  })

  const resetPagination = useMemoizedFn(() => {
    setPagination(cloneDeep(initialHistoryPagination))
  })

  const state: SessionListState = useCreation(() => {
    return {
      sessions,
      historyListReady,
    }
  }, [sessions, historyListReady])

  const dispatcher: SessionListDispatcher = useCreation(() => {
    return {
      getSessions,
      setSessions,
      refreshSession,
      loadHistoryData,
      resetPagination,
    }
  }, [])

  return [state, dispatcher] as const
}

export default useSessionList
