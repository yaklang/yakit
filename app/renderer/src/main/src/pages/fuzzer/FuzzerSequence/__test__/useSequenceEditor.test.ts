import { act, renderHook } from '@testing-library/react'
import { useDebounceFn } from 'ahooks'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import emiter from '@/utils/eventBus/eventBus'
import { createWorkspaceHandoff, flushWorkspaceDrafts } from '@/store/webFuzzerHandoff'
import { useSequenceEditor } from '../useSequenceEditor'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

it.each([200, 500])(
  'flushes %d ms editor drafts before prepare, switch and unmount, and cancels on refresh',
  async (wait) => {
    const save = vi.fn()
    const refresh = vi.fn()
    const editor = renderHook(() => {
      const edit = useDebounceFn(save, { wait, leading: true })
      useSequenceEditor('page', edit, refresh)
      return edit.run
    })
    const session = createWorkspaceHandoff({
      initialize: vi.fn(),
      flush: vi.fn(),
      read: vi.fn(),
      apply: vi.fn(),
      reply: async () => {},
      report: vi.fn(),
    })
    try {
      const frame = { projectId: 'p', operationId: 'op' }
      editor.result.current('leading')
      editor.result.current('prepare')
      const pending = session.receive({ ...frame, phase: 'prepare' })
      expect(save).toHaveBeenLastCalledWith('prepare')
      await pending
      await session.receive({ ...frame, phase: 'abort' })
      editor.result.current('next')
      editor.result.current('switch')
      await flushWorkspaceDrafts()
      expect(save).toHaveBeenLastCalledWith('switch')
      editor.result.current('edit')
      editor.result.current('obsolete')
      act(() => emiter.emit('onRefreshWebFuzzerPage', 'page'))
      await vi.advanceTimersByTimeAsync(wait)
      expect(refresh).toHaveBeenCalledOnce()
      expect(save).not.toHaveBeenCalledWith('obsolete')
      editor.result.current('last')
      editor.result.current('unmount')
      editor.unmount()
      expect(save).toHaveBeenLastCalledWith('unmount')
    } finally {
      session.dispose()
    }
  },
)
