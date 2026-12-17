import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { rememberSessionWorkSpaces, sessionWorkSpaceIndex } from '../../../sessionWorkSpaceIndex'
import { setCurrentWorkspace, setWorkspaceNames } from '../../currentWorkspace'
import { UNBOUND_WORKSPACE_ID } from '../../defaultWorkspace'
import type { SessionSpaceView } from '../type'
import { useAISessionStatus, useSessionWorkspace } from '../useAISessionStatus'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

const session: SessionSpaceView = {
  Id: 'test-session',
  SessionID: 'test-session',
  Title: '测试会话',
  TitleInitialized: true,
  question: '',
  CreatedAt: 0,
  UpdatedAt: 0,
  LastUsedAt: 0,
  Source: 'ai',
}
const sessionId = session.SessionID

beforeEach(() => {
  globalSessionEngine.registerDraftSession(sessionId, 'test-page')
})

afterEach(() => {
  cleanup()
  globalSessionEngine.discardUnsentDraft(sessionId, 'test-page')
  sessionWorkSpaceIndex.setState({ ids: {} })
  setCurrentWorkspace(undefined)
  setWorkspaceNames([])
})

describe('useSessionWorkspace', () => {
  it('按索引、会话、请求的顺序解析工作区，索引明确解绑时不回退', () => {
    setWorkspaceNames([
      { id: '11', name: '请求空间' },
      { id: '12', name: '会话空间' },
      { id: '13', name: '索引空间' },
    ])
    globalSessionEngine.updateSessionConfig(sessionId, { WorkSpaceId: 11 })
    const { result, rerender } = renderHook((id?: number) => useSessionWorkspace(sessionId, id))
    expect(result.current).toEqual({ workspaceId: '11', workspaceName: '请求空间' })

    rerender(12)
    expect(result.current).toEqual({ workspaceId: '12', workspaceName: '会话空间' })

    act(() => rememberSessionWorkSpaces([{ SessionID: sessionId, WorkSpaceId: 13 }]))
    expect(result.current).toEqual({ workspaceId: '13', workspaceName: '索引空间' })

    act(() => rememberSessionWorkSpaces([{ SessionID: sessionId, WorkSpaceId: 0 }]))
    expect(result.current).toEqual({ workspaceId: UNBOUND_WORKSPACE_ID, workspaceName: 'AIWorkspace.unboundName' })
  })

  it('名称表缺失时仅回退到同 ID 的当前工作区，名称表加载后优先使用表中名称', () => {
    setCurrentWorkspace({ id: '11', name: '当前空间', directories: [] })
    const { result, rerender } = renderHook((id: number) => useSessionWorkspace(sessionId, id), { initialProps: 12 })
    expect(result.current.workspaceName).toBe('')

    rerender(11)
    expect(result.current.workspaceName).toBe('当前空间')

    act(() => setWorkspaceNames([{ id: '11', name: '最新名称' }]))
    expect(result.current.workspaceName).toBe('最新名称')
  })

  it('没有工作区信息时返回未绑定名称，页签不展示该名称，也不创建占位会话', () => {
    const { result } = renderHook(() => useSessionWorkspace(sessionId))
    const tab = renderHook(() => useAISessionStatus(session))
    expect(result.current).toEqual({ workspaceId: UNBOUND_WORKSPACE_ID, workspaceName: 'AIWorkspace.unboundName' })
    expect(tab.result.current).toEqual({ status: 'idle', tabLabel: '', focusMode: '' })
    expect(globalSessionEngine.getSession(sessionId)).toBeUndefined()
  })
})

describe('useAISessionStatus', () => {
  it('会话注册后实时运行和审阅状态优先于静态 error，回到空闲时恢复错误标记', () => {
    const { result } = renderHook(() => useAISessionStatus({ ...session, kind: 'error' }))
    expect(result.current?.status).toBe('error')

    act(() => {
      const { store } = globalSessionEngine.ensureSession(sessionId)
      store.getState().updateState({ execute: true, pendingReply: true })
    })
    expect(result.current?.status).toBe('running')

    const { store } = globalSessionEngine.ensureSession(sessionId)
    act(() => store.getState().updateState({ currentReviewDetail: { token: 'review-1', renderNum: 1 } }))
    expect(result.current?.status).toBe('review')

    act(() => {
      store
        .getState()
        .updateState({ execute: false, pendingReply: false, currentReviewDetail: { token: '', renderNum: 0 } })
    })
    expect(result.current?.status).toBe('error')
  })
})
