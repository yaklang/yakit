import emiter from '@/utils/eventBus/eventBus'
import { usePageInfo } from '@/store/pageInfo'
import { selectSidebarTab } from '../hooks/useSidebarSession'
import { useEffect, useLayoutEffect } from 'react'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { grpcQueryAISession, grpcQueryAIWorkSpace } from '@/pages/ai-agent/grpc'
import type { AIWorkSpace } from '@/pages/ai-agent/type/aiWorkSpace'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import {
  alignCurrentWorkspace,
  applyPendingWorkspaceAlignment,
  getWorkspaceSelectionRevision,
  workspaceChosenDuringRead,
} from './alignCurrentWorkspace'
import { getCurrentWorkspace, getWorkspaceCatalog, setCurrentWorkspace, setWorkspaceNames } from './currentWorkspace'
import { resolveWorkspaceGroupKey, UNBOUND_WORKSPACE, UNBOUND_WORKSPACE_ID } from './defaultWorkspace'
import type { WorkspaceItem } from './AIWorkspaceHeader/type'
import { normalizeSessionWorkSpaceId, sessionWorkSpaceIndex } from '../sessionWorkSpaceIndex'

const WORKSPACE_PAGE_SIZE = 100

let nextCatalogSeq = 0
let lastPublishedSeq = 0
let preferenceFallbackId: string | undefined

export const isWorkspaceCatalogLoadCurrent = (seq?: number) => seq === undefined || seq >= lastPublishedSeq

/** 侧栏和聊天页各自取号。只有不早于已发布结果的响应才能写目录、当前空间和偏好。 */
export const beginWorkspaceCatalogLoad = () => ++nextCatalogSeq

export const noteWorkspaceCatalogPublished = (seq?: number) => {
  if (seq !== undefined && seq > lastPublishedSeq) lastPublishedSeq = seq
}

export const resetWorkspaceCatalogLoadState = () => {
  nextCatalogSeq = 0
  lastPublishedSeq = 0
  preferenceFallbackId = undefined
}

const toWorkspaceItem = (workspace: AIWorkSpace): WorkspaceItem => {
  const directories = workspace.Directories ?? []
  return {
    id: String(workspace.Id),
    name: workspace.Name,
    directories,
    folderCount: directories.length,
  }
}

/** 分页拉全工作空间。查询失败时抛出，调用方决定是否保留上一次结果。 */
export const queryWorkspaceItems = async () => {
  const items: WorkspaceItem[] = []
  const seen = new Set<string>()
  let page = 1
  let total = Number.POSITIVE_INFINITY
  while (items.length < total) {
    const response = await grpcQueryAIWorkSpace({
      Pagination: { Page: page, Limit: WORKSPACE_PAGE_SIZE, OrderBy: 'created_at', Order: 'desc' },
    })
    const batch = (response.Data ?? []).map(toWorkspaceItem)
    let added = 0
    for (const item of batch) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      items.push(item)
      added += 1
    }
    const reported = Number(response.Total)
    if (Number.isFinite(reported) && reported >= 0) total = reported
    if (added === 0 || batch.length < WORKSPACE_PAGE_SIZE || items.length >= total) break
    page += 1
  }
  return [UNBOUND_WORKSPACE, ...items]
}

/**
 * 把目录写入各版本共用的 store。已有选择且仍在列表里时只刷新目录，不改用户刚选的空间。
 */
const refreshLiveWorkspace = (items: WorkspaceItem[]) => {
  const live = getCurrentWorkspace()
  const fresh = live && items.find((item) => item.id === live.id)
  if (fresh) setCurrentWorkspace(fresh)
  return !!fresh
}

export const publishWorkspaceCatalog = async (items: WorkspaceItem[], seq?: number) => {
  if (!isWorkspaceCatalogLoadCurrent(seq)) return
  setWorkspaceNames(items)
  noteWorkspaceCatalogPublished(seq)
  if (applyPendingWorkspaceAlignment() && refreshLiveWorkspace(items)) return
  const live = getCurrentWorkspace()
  if (live && live.id !== preferenceFallbackId && items.some((item) => item.id === live.id)) {
    refreshLiveWorkspace(items)
    return
  }
  const liveBefore = live?.id
  let preferred: string | undefined
  let preferenceOk = true
  try {
    preferred = (await getRemoteValue(RemoteAIAgentGV.AIAgentSelectedWorkSpace)) || undefined
  } catch {
    preferenceOk = false
  }
  if (!isWorkspaceCatalogLoadCurrent(seq)) return
  if (applyPendingWorkspaceAlignment() && refreshLiveWorkspace(items)) return
  const chosen = workspaceChosenDuringRead(liveBefore)
  if (chosen && items.some((item) => item.id === chosen.id)) {
    refreshLiveWorkspace(items)
    return
  }
  const saved = preferenceOk ? items.find((item) => item.id === preferred) : undefined
  const next = saved ?? UNBOUND_WORKSPACE
  if (!isWorkspaceCatalogLoadCurrent(seq)) return
  preferenceFallbackId = preferenceOk ? undefined : next.id
  setCurrentWorkspace(next)
  if (preferenceOk && !saved) setRemoteValue(RemoteAIAgentGV.AIAgentSelectedWorkSpace, next.id)
}

/** Memfit 侧栏不挂载时，聊天页仍要先有当前空间目录，@ 文件树才能显示。 */
export const useEnsureWorkspaceCatalog = () => {
  useEffect(() => {
    const seq = beginWorkspaceCatalogLoad()
    let cancelled = false
    void (async () => {
      try {
        const items = await queryWorkspaceItems()
        if (cancelled) return
        await publishWorkspaceCatalog(items, seq)
      } catch {
        // 侧栏会再加载；这里失败时 @ 面板保持空目录
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])
}

const queryWorkspaceSession = (sessionId: string) =>
  grpcQueryAISession(
    { Pagination: { Page: 1, Limit: 1, OrderBy: 'id', Order: 'asc' }, Filter: { SessionID: [sessionId] } },
    true,
  )

/** 标签激活时先用已有归属切换目录，再核对后台可能发生的迁移。 */
export const useActiveSessionWorkspace = (sessionId?: string) => {
  useLayoutEffect(() => {
    if (!sessionId) return
    const cached = sessionWorkSpaceIndex.getState().ids[sessionId]
    if (cached !== undefined) alignCurrentWorkspace(cached)
    const revision = getWorkspaceSelectionRevision()
    let cancelled = false
    void queryWorkspaceSession(sessionId)
      .then(async ({ Data }) => {
        if (cancelled || revision !== getWorkspaceSelectionRevision()) return
        const session = Data.find((item) => item.SessionID === sessionId)
        if (!session) return
        alignCurrentWorkspace(session.WorkSpaceId)
        const id = resolveWorkspaceGroupKey(session.WorkSpaceId)
        if (id !== UNBOUND_WORKSPACE_ID && !getWorkspaceCatalog().some((workspace) => workspace.id === id)) {
          const seq = beginWorkspaceCatalogLoad()
          const items = await queryWorkspaceItems()
          if (cancelled || revision !== getWorkspaceSelectionRevision()) return
          await publishWorkspaceCatalog(items, seq)
        }
      })
      .catch(() => {
        // 查询失败时保留现有目录，后续变更通知或再次激活时重试。
      })
    return () => {
      cancelled = true
    }
  }, [sessionId])
}

// Changes are invalidations: reload the durable binding, never infer it from old StartParams.
const workspaceRefreshes = new Map<string, Promise<void>>()
const pendingWorkspaceRefreshes = new Set<string>()
export const refreshSessionWorkspace = (sessionId: string): Promise<void> => {
  pendingWorkspaceRefreshes.add(sessionId)
  const running = workspaceRefreshes.get(sessionId)
  if (running) return running
  const task = (async () => {
    while (pendingWorkspaceRefreshes.delete(sessionId)) {
      const seq = beginWorkspaceCatalogLoad()
      const previousWorkspaceId = sessionWorkSpaceIndex.getState().ids[sessionId]
      const [items, response] = await Promise.all([queryWorkspaceItems(), queryWorkspaceSession(sessionId)])
      const session = response.Data?.find((item) => item.SessionID === sessionId)
      if (isWorkspaceCatalogLoadCurrent(seq)) {
        setWorkspaceNames(items)
        noteWorkspaceCatalogPublished(seq)
      }
      if (session) {
        if (
          selectSidebarTab(usePageInfo.getState()).sessionId === sessionId &&
          previousWorkspaceId !== normalizeSessionWorkSpaceId(session.WorkSpaceId)
        ) {
          alignCurrentWorkspace(session.WorkSpaceId)
        }
        emiter.emit('sessionData', JSON.stringify({ type: 'updateSession', sessionId, updates: session }))
      }
      await publishWorkspaceCatalog(items, seq)
    }
  })().finally(() => workspaceRefreshes.delete(sessionId))
  workspaceRefreshes.set(sessionId, task)
  return task
}

// Duplex invalidates the catalog even when no AI stream or chat page is mounted.
// Keep a trailing refresh if another write lands while an RPC is in flight.
let workspaceCatalogRefresh: Promise<void> | undefined
let workspaceCatalogRefreshPending = false
export const refreshWorkspaceCatalog = (): Promise<void> => {
  workspaceCatalogRefreshPending = true
  if (workspaceCatalogRefresh) return workspaceCatalogRefresh
  workspaceCatalogRefresh = (async () => {
    while (workspaceCatalogRefreshPending) {
      workspaceCatalogRefreshPending = false
      const sessionId = selectSidebarTab(usePageInfo.getState()).sessionId
      if (sessionId) {
        await refreshSessionWorkspace(sessionId)
      } else {
        const seq = beginWorkspaceCatalogLoad()
        await publishWorkspaceCatalog(await queryWorkspaceItems(), seq)
      }
      emiter.emit('sessionData', JSON.stringify({ type: 'refresh' }))
    }
  })().finally(() => {
    workspaceCatalogRefresh = undefined
  })
  return workspaceCatalogRefresh
}
