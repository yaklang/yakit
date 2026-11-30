import '../../../pages/ai-re-act/hooks/__test__/setupElectron'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcRendererMock, resetIpcMocks } from '../../../pages/ai-re-act/hooks/__test__/setupElectron'
import { useEETaskNotificationHook } from '../useEETaskNotificationHook'
import { apiFetchQueryAllTask, apiFetchWebMessageRead } from '../utils'
import { yakitNotify } from '@/utils/notification'
import type { API } from '@/services/swagger/resposeType'

const mocks = vi.hoisted(() => ({
  userInfo: { isLogin: true, token: 'login-token', user_id: 1 },
}))

vi.mock('@/store', () => ({
  useStore: () => ({ userInfo: mocks.userInfo }),
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

vi.mock('@/utils/envfile', () => ({
  isEnpriTrace: () => true,
}))

vi.mock('@/utils/notification', () => ({
  yakitNotify: vi.fn(),
}))

vi.mock('@/pages/softwareSettings/projectUtils', () => ({
  getEnvTypeByProjects: () => 'project',
}))

vi.mock('../utils', () => ({
  apiFetchWebMessageRead: vi.fn().mockResolvedValue(true),
  apiFetchQueryAllTask: vi.fn().mockResolvedValue({ data: [] }),
}))

const makeTask = (overrides: Partial<API.MessageLogDetail> = {}) =>
  ({
    id: 1,
    hash: 'new-task-hash',
    status: 1,
    upPluginType: 'task',
    taskName: 'pending project',
    subTaskId: 'sub-task-id',
    ...overrides,
  }) as API.MessageLogDetail

const messageResponse = (data: API.MessageLogDetail[]): API.MessageLogResponse => ({
  data,
  pagemeta: { page: 1, limit: 20, total: data.length, total_page: data.length > 0 ? 1 : 0 },
})

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useEETaskNotificationHook', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetIpcMocks()
    mocks.userInfo = { isLogin: true, token: 'login-token', user_id: 1 }
    vi.mocked(apiFetchWebMessageRead).mockResolvedValue(true)
    vi.mocked(apiFetchQueryAllTask).mockResolvedValue(messageResponse([]))
    ipcRendererMock.invoke.mockImplementation((channel: string) => {
      if (channel === 'GetProjects') return Promise.resolve({ Projects: [] })
      if (channel === 'NewProject') return Promise.resolve({})
      return Promise.resolve(undefined)
    })
  })

  it('marks a new task read through the system notification API only after project creation', async () => {
    const { result } = renderHook(() => useEETaskNotificationHook({}))

    act(() => result.current[3].startT({ item: makeTask() }))
    await waitFor(() => expect(result.current[1].visible).toBe(true))
    expect(apiFetchWebMessageRead).not.toHaveBeenCalled()

    await act(async () => result.current[3].sureT())

    expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
      'NewProject',
      expect.objectContaining({ ProjectName: 'pending project', OnlineSubTaskID: 'sub-task-id' }),
    )
    expect(apiFetchWebMessageRead).toHaveBeenCalledExactlyOnceWith({ isAll: false, hash: 'new-task-hash' })
  })

  it('keeps an ended task unread until the user confirms it', async () => {
    const endedTask = makeTask({ hash: 'ended-confirm-hash', status: 2, taskName: 'ended project' })
    const { result } = renderHook(() => useEETaskNotificationHook({}))

    act(() => result.current[3].startT({ item: endedTask }))
    await waitFor(() => expect(result.current[1].visible).toBe(true))
    expect(apiFetchWebMessageRead).not.toHaveBeenCalled()

    await act(async () => result.current[3].sureT())

    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('NewProject', expect.anything())
    expect(apiFetchWebMessageRead).toHaveBeenCalledExactlyOnceWith({ isAll: false, hash: 'ended-confirm-hash' })
  })

  it('marks all other notifications read while excluding every non-cancelled task hash', async () => {
    const refresh = vi.fn()
    vi.mocked(apiFetchQueryAllTask).mockResolvedValue(
      messageResponse([
        makeTask({ hash: 'new-hash', status: 1 }),
        makeTask({ hash: 'ended-hash', status: 2, taskName: 'ended' }),
        makeTask({ hash: 'cancelled-hash', status: 3 }),
      ]),
    )
    ipcRendererMock.invoke.mockImplementation((channel: string) => {
      if (channel === 'GetProjects') return Promise.reject(new Error('project query failed'))
      return Promise.resolve(undefined)
    })
    const { result } = renderHook(() => useEETaskNotificationHook({ refresh }))

    act(() => result.current[3].startT({ isReadAllOther: true }))

    await waitFor(() =>
      expect(apiFetchWebMessageRead).toHaveBeenCalledWith({
        isAll: true,
        hash: '',
        excludeHash: 'new-hash,ended-hash',
      }),
    )
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('does not mark all read when the complete task query fails', async () => {
    vi.mocked(apiFetchQueryAllTask).mockRejectedValue(new Error('query failed'))
    const { result } = renderHook(() => useEETaskNotificationHook({}))

    act(() => result.current[3].startT({ isReadAllOther: true }))

    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'MessageCenter.getTaskNotificationError'))
    expect(apiFetchWebMessageRead).not.toHaveBeenCalled()
  })

  it('allows cancelled tasks to be consumed only by the protected all-read operation', async () => {
    vi.mocked(apiFetchQueryAllTask).mockResolvedValue(
      messageResponse([makeTask({ hash: 'cancelled-only-hash', status: 3 })]),
    )
    const { result } = renderHook(() => useEETaskNotificationHook({}))

    act(() => result.current[3].startT({ isReadAllOther: true }))

    await waitFor(() =>
      expect(apiFetchWebMessageRead).toHaveBeenCalledExactlyOnceWith({ isAll: true, hash: '', excludeHash: '' }),
    )
    expect(result.current[1].visible).toBe(false)
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('NewProject', expect.anything())
  })

  it('stops the all-read flow and reports an error when the read API returns ok false', async () => {
    const refresh = vi.fn()
    vi.mocked(apiFetchQueryAllTask).mockResolvedValue(messageResponse([makeTask({ hash: 'all-read-false-hash' })]))
    vi.mocked(apiFetchWebMessageRead).mockResolvedValue(false)
    const { result } = renderHook(() => useEETaskNotificationHook({ refresh }))

    act(() => result.current[3].startT({ isReadAllOther: true }))

    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'MessageCenter.getTaskNotificationError'))
    expect(refresh).not.toHaveBeenCalled()
    expect(result.current[0]).toBe(false)
    expect(result.current[1].visible).toBe(false)
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('GetProjects', expect.anything())
  })

  it('treats ok false as a failure and keeps the confirmation modal open', async () => {
    vi.mocked(apiFetchWebMessageRead).mockResolvedValue(false)
    const { result } = renderHook(() => useEETaskNotificationHook({}))

    act(() => result.current[3].startT({ item: makeTask({ hash: 'false-result-hash' }) }))
    await waitFor(() => expect(result.current[1].visible).toBe(true))
    await act(async () => result.current[3].sureT())

    expect(result.current[1].visible).toBe(true)
    expect(yakitNotify).toHaveBeenCalledWith('error', 'MessageCenter.getTaskNotificationError')
    expect(yakitNotify).not.toHaveBeenCalledWith('success', expect.anything())

    await act(async () => result.current[3].sureT())
    expect(ipcRendererMock.invoke.mock.calls.filter(([channel]) => channel === 'NewProject')).toHaveLength(1)
    expect(apiFetchWebMessageRead).toHaveBeenCalledTimes(2)
  })

  it('marks only successfully created projects read when a batch partially fails', async () => {
    const successTask = makeTask({ hash: 'success-hash', taskName: 'success project' })
    const failedTask = makeTask({ hash: 'failed-hash', taskName: 'failed project', subTaskId: 'failed-id' })
    ipcRendererMock.invoke.mockImplementation((channel: string, params: { ProjectName?: string }) => {
      if (channel === 'GetProjects') return Promise.resolve({ Projects: [] })
      if (channel === 'NewProject' && params.ProjectName === 'failed project')
        return Promise.reject(new Error('failed'))
      if (channel === 'NewProject') return Promise.resolve({})
      return Promise.resolve(undefined)
    })
    vi.mocked(apiFetchQueryAllTask).mockResolvedValue(messageResponse([successTask, failedTask]))
    const { result } = renderHook(() => useEETaskNotificationHook({}))

    act(() => result.current[3].startT())
    await waitFor(() => expect(result.current[1].visible).toBe(true))
    await act(async () => result.current[3].sureT())

    expect(apiFetchWebMessageRead).toHaveBeenCalledExactlyOnceWith({ isAll: false, hash: 'success-hash' })
  })

  it('keeps a name-conflicted task unread when the user chooses later', async () => {
    ipcRendererMock.invoke.mockImplementation((channel: string) => {
      if (channel === 'GetProjects') return Promise.resolve({ Projects: [{ ProjectName: 'conflicted later' }] })
      if (channel === 'NewProject') return Promise.resolve({})
      return Promise.resolve(undefined)
    })
    const task = makeTask({ hash: 'conflicted-later-hash', taskName: 'conflicted later' })
    const { result } = renderHook(() => useEETaskNotificationHook({}))

    act(() => result.current[3].startT({ item: task }))
    await waitFor(() => expect(result.current[1].visible).toBe(true))
    await act(async () => result.current[3].sureT())
    expect(result.current[2].visible).toBe(true)

    act(() => result.current[3].waitP())

    expect(result.current[2].visible).toBe(false)
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('NewProject', expect.anything())
    expect(apiFetchWebMessageRead).not.toHaveBeenCalled()
  })

  it('creates and marks a name-conflicted task read only after cover confirmation', async () => {
    ipcRendererMock.invoke.mockImplementation((channel: string) => {
      if (channel === 'GetProjects') return Promise.resolve({ Projects: [{ ProjectName: 'conflicted cover' }] })
      if (channel === 'NewProject') return Promise.resolve({})
      return Promise.resolve(undefined)
    })
    const task = makeTask({ hash: 'conflicted-cover-hash', taskName: 'conflicted cover' })
    const { result } = renderHook(() => useEETaskNotificationHook({}))

    act(() => result.current[3].startT({ item: task }))
    await waitFor(() => expect(result.current[1].visible).toBe(true))
    await act(async () => result.current[3].sureT())
    expect(apiFetchWebMessageRead).not.toHaveBeenCalled()

    await act(async () => result.current[3].coverP())

    expect(ipcRendererMock.invoke).toHaveBeenCalledWith(
      'NewProject',
      expect.objectContaining({ ProjectName: 'conflicted cover' }),
    )
    expect(apiFetchWebMessageRead).toHaveBeenCalledExactlyOnceWith({
      isAll: false,
      hash: 'conflicted-cover-hash',
    })
    expect(result.current[2].visible).toBe(false)
  })

  it('does not create or mark malformed pending tasks read', async () => {
    const { result } = renderHook(() => useEETaskNotificationHook({}))

    act(() => result.current[3].startT({ item: makeTask({ subTaskId: undefined }) }))

    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'MessageCenter.getTaskNotificationError'))
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('NewProject', expect.anything())
    expect(apiFetchWebMessageRead).not.toHaveBeenCalled()
  })

  it('preserves and reports task notifications with an unknown status', async () => {
    const { result } = renderHook(() => useEETaskNotificationHook({}))

    act(() => result.current[3].startT({ item: makeTask({ status: 4 }) }))

    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', 'MessageCenter.getTaskNotificationError'))
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('NewProject', expect.anything())
    expect(apiFetchWebMessageRead).not.toHaveBeenCalled()
  })

  it('blocks stale read writes after an A to B to A context transition', async () => {
    const newProject = deferred<Record<string, never>>()
    ipcRendererMock.invoke.mockImplementation((channel: string) => {
      if (channel === 'GetProjects') return Promise.resolve({ Projects: [] })
      if (channel === 'NewProject') return newProject.promise
      return Promise.resolve(undefined)
    })
    const { result, rerender } = renderHook(({ contextKey }) => useEETaskNotificationHook({ contextKey }), {
      initialProps: { contextKey: 'open' },
    })

    act(() => result.current[3].startT({ item: makeTask({ hash: 'stale-context-hash' }) }))
    await waitFor(() => expect(result.current[1].visible).toBe(true))
    act(() => {
      void result.current[3].sureT()
    })
    rerender({ contextKey: 'closed' })
    rerender({ contextKey: 'open' })
    await act(async () => newProject.resolve({}))

    expect(result.current[1].visible).toBe(false)
    expect(apiFetchWebMessageRead).not.toHaveBeenCalled()
  })

  it('discards a pending task query when the login account changes', async () => {
    const query = deferred<API.MessageLogResponse>()
    vi.mocked(apiFetchQueryAllTask).mockReturnValue(query.promise)
    const { result, rerender } = renderHook(() => useEETaskNotificationHook({}))

    act(() => result.current[3].startT())
    mocks.userInfo = { isLogin: true, token: 'next-token', user_id: 2 }
    rerender()
    await act(async () => query.resolve(messageResponse([makeTask({ hash: 'old-account-hash' })])))

    expect(result.current[0]).toBe(false)
    expect(result.current[1].visible).toBe(false)
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('GetProjects', expect.anything())
    expect(apiFetchWebMessageRead).not.toHaveBeenCalled()
  })

  it('uses synchronous submission guards across two hook instances for the same account and task', async () => {
    const task = makeTask({ hash: 'concurrent-task-hash' })
    const first = renderHook(() => useEETaskNotificationHook({ contextKey: 'global' }))
    const second = renderHook(() => useEETaskNotificationHook({ contextKey: 'panel' }))

    act(() => {
      first.result.current[3].startT({ item: task })
      second.result.current[3].startT({ item: task })
    })
    await waitFor(() => {
      expect(first.result.current[1].visible).toBe(true)
      expect(second.result.current[1].visible).toBe(true)
    })
    await act(async () => {
      await Promise.all([first.result.current[3].sureT(), second.result.current[3].sureT()])
    })

    expect(ipcRendererMock.invoke.mock.calls.filter(([channel]) => channel === 'NewProject')).toHaveLength(1)
  })
})
