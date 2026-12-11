/** 仅用于界面分组，不是后端 Workspace 记录。 */
export const UNBOUND_WORKSPACE_ID = '0'
export const UNBOUND_WORKSPACE = { id: UNBOUND_WORKSPACE_ID, name: '', directories: [], folderCount: 0 }

export const workspaceDisplayName = (name: string, t: (key: string) => string) => name || t('AIWorkspace.unboundName')

/** WorkSpaceId 为 0/空表示未绑定；已有工作区按 ID 分组，不根据名称推断归属。 */
export const resolveWorkspaceGroupKey = (
  workspaceId: number | string | null | undefined,
  _names?: Record<string, string>,
) => {
  const id = Number(workspaceId)
  return Number.isSafeInteger(id) && id > 0 ? String(id) : UNBOUND_WORKSPACE_ID
}
