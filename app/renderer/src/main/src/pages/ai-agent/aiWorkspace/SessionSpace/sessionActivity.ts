import { useEffect, useMemo, useState } from 'react'
import { useStore } from 'zustand'
import { AITaskStatus } from '@/pages/ai-re-act/hooks/grpcApi'
import { selectWaitingReview } from '@/pages/ai-re-act/hooks/chatStore'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import type { ChatStoreState } from '@/pages/ai-re-act/hooks/aiRender'
import { activeSessionWorkSpaceId, sessionWorkSpaceIndex } from '../../sessionWorkSpaceIndex'
import { useWorkspaceNames } from '../currentWorkspace'
import { resolveWorkspaceGroupKey } from '../defaultWorkspace'
import { isActiveSessionKind, type SessionItemKind } from './type'

const isWorkingState = (state: ChatStoreState, starting: boolean) =>
  !!state.execute &&
  (state.currentChatStatus.status === AITaskStatus.inProgress ||
    state.pendingReply ||
    !!(state.initLoading && starting))

/** 审阅令牌优先。执行中与 isSessionWorking 相同，另外历史列表的 processing 转圈也算活跃。 */
export const sessionItemKindFromState = (state: ChatStoreState | undefined, starting: boolean): SessionItemKind => {
  if (!state) return 'idle'
  if (selectWaitingReview(state)) return 'review'
  if (isWorkingState(state, starting) || state.currentChatStatus.status === AITaskStatus.inProgress) return 'running'
  return 'idle'
}

export const getSessionItemKind = (sessionId: string): SessionItemKind => {
  const data = globalSessionEngine.getSession(sessionId)
  return sessionItemKindFromState(data?.store.getState(), !!data?.meta.createChatQuestion)
}

export const useSessionItemKinds = (sessionIds: string[]) => {
  const storeMap = useStore(globalSessionEngine.sessionStores)
  const idsKey = sessionIds.join('\0')
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const unsubs = sessionIds.flatMap((sessionId) => {
      const store = storeMap.get(sessionId)
      if (!store) return []
      return [
        store.subscribe((state, prev) => {
          const starting = !!globalSessionEngine.getSession(sessionId)?.meta.createChatQuestion
          if (sessionItemKindFromState(state, starting) === sessionItemKindFromState(prev, starting)) return
          setTick((value) => value + 1)
        }),
      ]
    })
    return () => {
      unsubs.forEach((unsubscribe) => unsubscribe())
    }
  }, [storeMap, idsKey])

  return useMemo(() => {
    const kinds: Record<string, SessionItemKind> = {}
    for (const sessionId of sessionIds) kinds[sessionId] = getSessionItemKind(sessionId)
    return kinds
  }, [storeMap, idsKey, tick])
}

/** 按工作空间统计当前内存里的活跃会话（执行中、审阅中）。 */
export const useActiveSessionCountByWorkspace = () => {
  const storeMap = useStore(globalSessionEngine.sessionStores)
  const workSpaceBySession = useStore(sessionWorkSpaceIndex, (state) => state.ids)
  const names = useWorkspaceNames()
  const sessionIds = useMemo(() => [...storeMap.keys()], [storeMap])
  const kinds = useSessionItemKinds(sessionIds)

  return useMemo(() => {
    const counts: Record<string, number> = {}
    for (const sessionId of sessionIds) {
      if (!isActiveSessionKind(kinds[sessionId])) continue
      const workSpaceId = activeSessionWorkSpaceId(
        sessionId,
        workSpaceBySession,
        globalSessionEngine.getSession(sessionId)?.request.WorkSpaceId,
      )
      const key = resolveWorkspaceGroupKey(workSpaceId, names)
      counts[key] = (counts[key] ?? 0) + 1
    }
    return counts
  }, [sessionIds, kinds, names, workSpaceBySession])
}
