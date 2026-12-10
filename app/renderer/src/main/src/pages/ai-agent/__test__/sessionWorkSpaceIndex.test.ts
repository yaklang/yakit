import { describe, expect, it } from 'vitest'
import { activeSessionWorkSpaceId } from '../sessionWorkSpaceIndex'

describe('activeSessionWorkSpaceId', () => {
  it('列表里已有绑定时不用 request 上的工作空间', () => {
    const indexed = { history: 7 }
    expect(activeSessionWorkSpaceId('history', indexed, 11)).toBe(7)
    expect(activeSessionWorkSpaceId('history', indexed, undefined)).toBe(7)
  })

  it('尚未进入列表的新建会话回退到 request', () => {
    expect(activeSessionWorkSpaceId('fresh', {}, 11)).toBe(11)
  })

  it('列表记录为 0 时不再回退到 request', () => {
    expect(activeSessionWorkSpaceId('legacy', { legacy: 0 }, 11)).toBe(0)
  })
})
