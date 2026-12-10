import { createStore } from 'zustand/vanilla'

/** 会话 ID → ai_sessions_v1.work_space_id。0 表示尚未绑定。 */
export const sessionWorkSpaceIndex = createStore(() => ({ ids: {} as Record<string, number> }))

export const normalizeSessionWorkSpaceId = (value: number | string | null | undefined) => {
  if (value == null || value === '' || value === 0 || value === '0') return 0
  if (typeof value === 'string' && /^-?\d+$/.test(value)) {
    const numeric = Number(value)
    if (!Number.isSafeInteger(numeric) || String(numeric) !== value) {
      throw new Error(`AI 工作区 Id 超出安全整数范围: ${value}`)
    }
    return numeric > 0 ? numeric : 0
  }
  const id = Number(value)
  if (typeof value === 'number' && Number.isFinite(value) && !Number.isSafeInteger(value)) {
    throw new Error(`AI 工作区 Id 超出安全整数范围: ${value}`)
  }
  return Number.isInteger(id) && id > 0 ? id : 0
}

export const rememberSessionWorkSpaces = (sessions: { SessionID?: string; WorkSpaceId?: number | string | null }[]) => {
  sessionWorkSpaceIndex.setState((current) => {
    let changed = false
    const ids = { ...current.ids }
    for (const session of sessions) {
      const sessionId = session.SessionID?.trim()
      if (!sessionId) continue
      const workSpaceId = normalizeSessionWorkSpaceId(session.WorkSpaceId)
      if (Object.prototype.hasOwnProperty.call(ids, sessionId) && ids[sessionId] === workSpaceId) continue
      ids[sessionId] = workSpaceId
      changed = true
    }
    return changed ? { ids } : current
  })
}

/**
 * 查询结果里已有的绑定时以列表为准。
 * 列表还没有这条会话时，才用本次新建请求上的 WorkSpaceId。
 */
export const activeSessionWorkSpaceId = (
  sessionId: string,
  indexed: Record<string, number>,
  requestWorkSpaceId?: number | string | null,
) => (Object.prototype.hasOwnProperty.call(indexed, sessionId) ? indexed[sessionId] : requestWorkSpaceId)
