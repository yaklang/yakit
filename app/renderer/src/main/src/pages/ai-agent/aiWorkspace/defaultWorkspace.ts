/** 后端默认工作空间的名称。界面展示走国际化，不直接显示这个值。 */
export const DEFAULT_WORKSPACE_NAME = 'default'

export const isDefaultWorkspaceName = (name?: string) => name === DEFAULT_WORKSPACE_NAME

export const workspaceDisplayName = (name: string, t: (key: string) => string) =>
  isDefaultWorkspaceName(name) ? t('AIWorkspace.defaultName') : name

export const findDefaultWorkspaceId = (names?: Record<string, string>) =>
  Object.entries(names ?? {}).find(([, name]) => isDefaultWorkspaceName(name))?.[0]

/** 未绑定（空、0）和默认工作空间 ID 都归到默认空间。 */
export const resolveWorkspaceGroupKey = (
  workspaceId: number | string | null | undefined,
  names?: Record<string, string>,
) => {
  const defaultId = findDefaultWorkspaceId(names)
  const id = Number(workspaceId)
  const unbound = workspaceId == null || workspaceId === '' || !Number.isInteger(id) || id <= 0
  if (unbound || (defaultId != null && String(id) === defaultId)) return defaultId ?? 'default'
  return String(id)
}
