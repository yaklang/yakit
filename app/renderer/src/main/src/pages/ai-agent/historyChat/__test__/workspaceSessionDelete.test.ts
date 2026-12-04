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

  it('默认空间把未绑定会话算进同一个空间', () => {
    expect(sessionBelongsToWorkspace(0, 8, { includeUnbound: true, names })).toBe(true)
    expect(sessionBelongsToWorkspace(null, 8, { includeUnbound: true, names })).toBe(true)
    expect(sessionBelongsToWorkspace(8, 8, { includeUnbound: true, names })).toBe(true)
    expect(sessionBelongsToWorkspace(11, 8, { includeUnbound: true, names })).toBe(false)
  })

  it('本空间没有会话 id 时不传图片清理参数，全局清空仍传空数组', () => {
    expect(imageSessionIdsForClear([], true)).toBeUndefined()
    expect(imageSessionIdsForClear(['s1'], true)).toEqual(['s1'])
    expect(imageSessionIdsForClear([], false)).toEqual([])
  })
})
