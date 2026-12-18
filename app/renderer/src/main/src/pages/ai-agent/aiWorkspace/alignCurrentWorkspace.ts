import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { setRemoteValue } from '@/utils/kv'
import { getCurrentWorkspace, getWorkspaceCatalog, getWorkspaceNames, setCurrentWorkspace } from './currentWorkspace'
import { resolveWorkspaceGroupKey, UNBOUND_WORKSPACE, UNBOUND_WORKSPACE_ID } from './defaultWorkspace'

/** 目录还没加载时先记住，加载完成后再切，避免随后的默认选择把它盖掉。 */
let pendingWorkSpaceId: number | string | null | undefined
let workspaceSelectionRevision = 0

export const getWorkspaceSelectionRevision = () => workspaceSelectionRevision

export const markWorkspaceSelected = () => {
  workspaceSelectionRevision++
  pendingWorkSpaceId = undefined
}

/** 打开已有会话时，把文件树和 @ 面板切到该会话所属的工作空间。 */
export const alignCurrentWorkspace = (workSpaceId: number | string | null | undefined) => {
  pendingWorkSpaceId = workSpaceId ?? 0
  applyPendingWorkspaceAlignment()
}

/** 名单已就绪时应用挂起的归属。返回 true 表示这次打开已经决定当前空间，调用方不要再用上次选择覆盖。 */
export const applyPendingWorkspaceAlignment = () => {
  if (pendingWorkSpaceId === undefined) return false
  const names = getWorkspaceNames()
  const key = resolveWorkspaceGroupKey(pendingWorkSpaceId, names)
  const target =
    key === UNBOUND_WORKSPACE_ID ? UNBOUND_WORKSPACE : getWorkspaceCatalog().find((workspace) => workspace.id === key)
  if (!target) return false
  pendingWorkSpaceId = undefined
  if (key === getCurrentWorkspace()?.id) return true
  setCurrentWorkspace(target)
  setRemoteValue(RemoteAIAgentGV.AIAgentSelectedWorkSpace, target.id)
  return true
}

/** 读取偏好期间用户已打开会话或手动切换时，返回这份新选择。 */
export const workspaceChosenDuringRead = (previousId?: string) => {
  const live = getCurrentWorkspace()
  if (!live || live.id === previousId) return undefined
  return live
}
