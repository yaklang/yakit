import { resolveWorkspaceGroupKey } from '../aiWorkspace/defaultWorkspace'

export const positiveWorkSpaceId = (value: number | string | null | undefined) => {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : undefined
}

/** 与会话列表保持一致，0 只匹配未绑定会话。 */
export const sessionBelongsToWorkspace = (
  workSpaceId: number | string | null | undefined,
  targetId: number,
  options?: { includeUnbound?: boolean; names?: Record<string, string> },
) => {
  if (targetId === 0) return resolveWorkspaceGroupKey(workSpaceId, options?.names) === '0'
  return positiveWorkSpaceId(workSpaceId) === targetId
}

/**
 * directory：明确全量清理，返回空数组，主进程会清整个图片目录。
 * sessions：只清这些会话。没有 ID 时返回 undefined，调用方必须跳过图片清理。
 */
export const imageSessionIdsForClear = (sessionIds: string[], mode: 'directory' | 'sessions') => {
  if (mode === 'directory') return []
  return sessionIds.length > 0 ? sessionIds : undefined
}
