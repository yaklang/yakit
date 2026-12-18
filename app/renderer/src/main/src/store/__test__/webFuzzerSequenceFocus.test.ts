import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { finishSequenceFocus, requestSequenceFocus, useSequenceFocus } from '../webFuzzerSequenceFocus'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

it('exposes the pending focus to a late mount and ignores stale confirmations for the same step', async () => {
  const first = { groupId: 'g', stepId: 'step' }
  const next = { ...first }
  const previous = requestSequenceFocus(first)
  const pending = requestSequenceFocus(next)
  await expect(previous).resolves.toBe(false)
  const { result, unmount } = renderHook(useSequenceFocus)
  act(() => finishSequenceFocus(first, true))
  expect(result.current).toBe(next)
  act(() => finishSequenceFocus(next, true))
  await expect(pending).resolves.toBe(true)
  expect(result.current).toBeUndefined()
  expect(vi.getTimerCount()).toBe(0)
  unmount()
})

it('releases the focus after the deadline and ignores a late acknowledgement', async () => {
  const target = { groupId: 'g', stepId: 'step' }
  const pending = requestSequenceFocus(target)
  await vi.advanceTimersByTimeAsync(4500)
  finishSequenceFocus(target, true)
  await expect(pending).resolves.toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})
