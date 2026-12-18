import { describe, expect, it, vi } from 'vitest'
import { YakitRoute } from '@/enums/yakitRoute'
import { usePageInfo } from '@/store/pageInfo'
import { selectSidebarPageId } from '../useSidebarSession'

describe('selectSidebarPageId', () => {
  it('基础 AI 一级页签使用选中的子页，无子页时回退到一级页签', () => {
    const getCurrentSelectPageId = vi.fn(() => 'child')
    const state = { ...usePageInfo.getState(), currentPageTabRouteKey: YakitRoute.AI_Agent, getCurrentSelectPageId }
    expect(selectSidebarPageId(state)).toBe('child')
    expect(getCurrentSelectPageId).toHaveBeenCalledWith(YakitRoute.AI_Agent)
    getCurrentSelectPageId.mockReturnValueOnce('')
    expect(selectSidebarPageId(state)).toBe(YakitRoute.AI_Agent)
  })

  it('独立会话一级页签不读取基础 AI 子页', () => {
    const getCurrentSelectPageId = vi.fn(() => 'child')
    const state = { ...usePageInfo.getState(), currentPageTabRouteKey: 'session-tab', getCurrentSelectPageId }
    expect(selectSidebarPageId(state)).toBe('session-tab')
    expect(getCurrentSelectPageId).not.toHaveBeenCalled()
  })
})
