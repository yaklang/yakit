import { describe, expect, it } from 'vitest'
import { imageSessionIdsForClear, sessionBelongsToWorkspace } from '../workspaceSessionDelete'

describe('workspaceSessionDelete', () => {
  const names = { '8': 'default', '11': '项目' }

  it('非默认空间只认相同的正数 id', () => {
    expect(sessionBelongsToWorkspace(11, 11)).toBe(true)
    expect(sessionBelongsToWorkspace(8, 11)).toBe(false)
    expect(sessionBelongsToWorkspace(0, 11)).toBe(false)
    expect(sessionBelongsToWorkspace(null, 11)).toBe(false)
  })

  it('普通 default 工作区不包含未绑定会话', () => {
    expect(sessionBelongsToWorkspace(0, 8, { includeUnbound: true, names })).toBe(false)
    expect(sessionBelongsToWorkspace(null, 8, { includeUnbound: true, names })).toBe(false)
    expect(sessionBelongsToWorkspace(null, 0)).toBe(true)
    expect(sessionBelongsToWorkspace(8, 8, { includeUnbound: true, names })).toBe(true)
    expect(sessionBelongsToWorkspace(11, 8, { includeUnbound: true, names })).toBe(false)
  })

  it('按会话清理没有 id 时跳过，明确全量清理才传空数组', () => {
    expect(imageSessionIdsForClear([], 'sessions')).toBeUndefined()
    expect(imageSessionIdsForClear(['s1'], 'sessions')).toEqual(['s1'])
    expect(imageSessionIdsForClear(['s1'], 'directory')).toEqual([])
    expect(imageSessionIdsForClear([], 'directory')).toEqual([])
  })
})
