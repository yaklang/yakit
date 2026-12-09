import { useEffect } from 'react'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { grpcQueryAIWorkSpace } from '@/pages/ai-agent/grpc'
import type { AIWorkSpace } from '@/pages/ai-agent/type/aiWorkSpace'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { applyPendingWorkspaceAlignment, workspaceChosenDuringRead } from './alignCurrentWorkspace'
import { getCurrentWorkspace, setCurrentWorkspace, setWorkspaceNames } from './currentWorkspace'
import { isDefaultWorkspaceName } from './defaultWorkspace'
import type { WorkspaceItem } from './AIWorkspaceHeader/type'

const WORKSPACE_PAGE_SIZE = 100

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
  return items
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

export const publishWorkspaceCatalog = async (items: WorkspaceItem[]) => {
  setWorkspaceNames(items)
  if (applyPendingWorkspaceAlignment() && refreshLiveWorkspace(items)) return
  const live = getCurrentWorkspace()
  if (live && items.some((item) => item.id === live.id)) {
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
  if (applyPendingWorkspaceAlignment() && refreshLiveWorkspace(items)) return
  const chosen = workspaceChosenDuringRead(liveBefore)
  if (chosen && items.some((item) => item.id === chosen.id)) {
    refreshLiveWorkspace(items)
    return
  }
  const saved = preferenceOk ? items.find((item) => item.id === preferred) : undefined
  const next = saved ?? items.find((item) => isDefaultWorkspaceName(item.name))
  if (!next) return
  setCurrentWorkspace(next)
  if (preferenceOk && !saved) setRemoteValue(RemoteAIAgentGV.AIAgentSelectedWorkSpace, next.id)
}

/** Memfit 侧栏不挂载时，聊天页仍要先有当前空间目录，@ 文件树才能显示。 */
export const useEnsureWorkspaceCatalog = () => {
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const items = await queryWorkspaceItems()
        if (cancelled) return
        await publishWorkspaceCatalog(items)
      } catch {
        // 侧栏会再加载；这里失败时 @ 面板保持空目录
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])
}
