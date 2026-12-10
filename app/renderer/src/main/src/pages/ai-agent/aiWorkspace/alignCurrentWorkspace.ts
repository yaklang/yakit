import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { setRemoteValue } from '@/utils/kv'
import { getCurrentWorkspace, getWorkspaceCatalog, getWorkspaceNames, setCurrentWorkspace } from './currentWorkspace'
import { resolveWorkspaceGroupKey } from './defaultWorkspace'

/** 目录还没加载时先记住，加载完成后再切，避免随后的默认选择把它盖掉。 */
let pendingWorkSpaceId: number | string | null | undefined

/** 打开已有会话时，把文件树和 @ 面板切到该会话所属的工作空间。 */
export const alignCurrentWorkspace = (workSpaceId: number | string | null | undefined) => {
  pendingWorkSpaceId = workSpaceId
  applyPendingWorkspaceAlignment()
}

/** 名单已就绪时应用挂起的归属。返回 true 表示这次打开已经决定当前空间，调用方不要再用上次选择覆盖。 */
export const applyPendingWorkspaceAlignment = () => {
  if (pendingWorkSpaceId === undefined) return false
  const names = getWorkspaceNames()
  if (Object.keys(names).length === 0) return false
  const key = resolveWorkspaceGroupKey(pendingWorkSpaceId, names)
  pendingWorkSpaceId = undefined
  if (key === 'default' || key === getCurrentWorkspace()?.id) return true
  const target = getWorkspaceCatalog().find((workspace) => workspace.id === key)
  if (!target) return false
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
