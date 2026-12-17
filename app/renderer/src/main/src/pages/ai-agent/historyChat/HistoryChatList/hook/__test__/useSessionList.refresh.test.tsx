import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AISource } from '@/pages/ai-re-act/hooks/grpcApi'
import useSessionList from '../useSessionList'

const query = vi.hoisted(() => vi.fn())

vi.mock('@/pages/ai-agent/grpc', () => ({
  grpcQueryAISession: (...args: unknown[]) => query(...args),
}))

beforeEach(() => {
  query.mockReset()
})

describe('useSessionList 刷新', () => {
  it('刷新期间保留当前会话，响应后替换为最新结果', async () => {
    query.mockResolvedValueOnce({ Data: [{ SessionID: 'before' }], Total: 1 })
    const { result } = renderHook(() => useSessionList(['ai']))
    await act(async () => {
      await result.current[1].loadHistoryData(true)
    })

    let resolveRefresh!: (value: { Data: { SessionID: string }[]; Total: number }) => void
    query.mockReturnValueOnce(new Promise((resolve) => (resolveRefresh = resolve)))
    let refresh!: Promise<number>
    act(() => {
      refresh = result.current[1].loadHistoryData(true)
    })
    expect(result.current[0].sessions.map((item) => item.SessionID)).toEqual(['before'])
    await act(async () => {
      resolveRefresh({ Data: [{ SessionID: 'after' }], Total: 1 })
      await refresh
    })
    expect(result.current[0].sessions.map((item) => item.SessionID)).toEqual(['after'])
  })

  it('查询进行中再次刷新时丢弃旧响应，并按最后一次来源重新查询', async () => {
    let resolveFirst: (value: { Data: { SessionID: string }[]; Total: number }) => void = () => {}
    query.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve
        }),
    )
    query.mockResolvedValueOnce({ Data: [{ SessionID: 'ding' }], Total: 1 })

    const { result, rerender } = renderHook(({ source }: { source: AISource[] }) => useSessionList(source), {
      initialProps: { source: ['ai'] },
    })
    let first!: Promise<number>
    act(() => {
      first = result.current[1].loadHistoryData(true)
    })
    rerender({ source: ['im'] })
    act(() => {
      void result.current[1].loadHistoryData(true)
    })

    await act(async () => {
      resolveFirst({ Data: [{ SessionID: 'old' }], Total: 1 })
      await first
    })

    await waitFor(() => expect(result.current[0].sessions.map((item) => item.SessionID)).toEqual(['ding']))
    expect(query).toHaveBeenCalledTimes(2)
    expect(query.mock.calls[1][0]).toMatchObject({ Filter: { Source: ['im'] } })
    expect(result.current[0].sessions.map((item) => item.SessionID)).not.toContain('old')
  })

  it('查询成功前历史列表未就绪，空结果也算就绪，刷新失败保持未就绪', async () => {
    query.mockResolvedValueOnce({ Data: [], Total: 0 })
    const { result } = renderHook(() => useSessionList(['ai']))
    expect(result.current[0].historyListReady).toBe(false)

    await act(async () => {
      await result.current[1].loadHistoryData(true)
    })
    expect(result.current[0].historyListReady).toBe(true)

    query.mockRejectedValueOnce(new Error('query failed'))
    await act(async () => {
      await result.current[1].loadHistoryData(true)
    })
    expect(result.current[0].historyListReady).toBe(false)
  })

  it('未绑定空间同时传 Source 与 OnlyUnboundWorkspace', async () => {
    query.mockResolvedValueOnce({ Data: [{ SessionID: 'unbound-1' }], Total: 1 })
    const { result } = renderHook(() => useSessionList(['ai', ''], [], { OnlyUnboundWorkspace: true }))
    await act(async () => {
      await result.current[1].loadHistoryData(true)
    })
    expect(query).toHaveBeenCalledWith({
      Pagination: expect.objectContaining({ Limit: -1 }),
      Filter: { Source: ['ai', ''], OnlyUnboundWorkspace: true },
    })
    expect(result.current[0].sessions.map((item) => item.SessionID)).toEqual(['unbound-1'])
  })
})
