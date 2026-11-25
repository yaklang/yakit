import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
const getReviewComparison = vi.hoisted(() => vi.fn())
vi.mock('../api', () => ({ getReviewComparison }))
import { useReviewComparison } from '../useReviewComparison'
describe('comparison loading', () => {
  it('ignores an earlier response after switching project', async () => {
    let first!: (value: unknown) => void
    let second!: (value: unknown) => void
    getReviewComparison
      .mockReturnValueOnce(
        new Promise((resolve) => {
          first = resolve
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          second = resolve
        }),
      )
    const { result, rerender } = renderHook(
      ({ index }) => useReviewComparison({ SessionID: 's', ProjectIndex: index, Range: 'session' }),
      { initialProps: { index: 0 } },
    )
    rerender({ index: 1 })
    await act(async () => second({ Version: 'new', ProjectIndex: 1 }))
    await act(async () => first({ Version: 'old', ProjectIndex: 0 }))
    expect(result.current.data?.Version).toBe('new')
  })
  it('surfaces failures and supports an explicit retry', async () => {
    getReviewComparison
      .mockRejectedValueOnce(new Error('repository unavailable'))
      .mockResolvedValueOnce({ Version: 'ready' })
    const { result } = renderHook(() => useReviewComparison({ SessionID: 's', ProjectIndex: 0, Range: 'session' }))
    await waitFor(() => expect(result.current.error).toContain('repository unavailable'))
    act(() => result.current.refresh())
    await waitFor(() => expect(result.current.data?.Version).toBe('ready'))
    expect(result.current.error).toBeUndefined()
  })
})
