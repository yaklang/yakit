import '../../../pages/ai-re-act/hooks/__test__/setupElectron'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import emiter from '@/utils/eventBus/eventBus'
import {
  apiFetchMessageClear,
  apiFetchMessageRead,
  apiFetchQueryAllTask,
  apiFetchQueryWebMessage,
  apiFetchWebMessageClear,
  apiFetchWebMessageRead,
} from '../utils'

const mocks = vi.hoisted(() => ({
  netWorkApi: vi.fn(),
}))

vi.mock('@/services/fetch', () => ({
  NetWorkApi: (...args: unknown[]) => mocks.netWorkApi(...args),
}))

describe('message read state APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    ['plugin read', apiFetchMessageRead, 'plugin'],
    ['plugin clear', apiFetchMessageClear, 'plugin'],
    ['web read', apiFetchWebMessageRead, 'web'],
    ['web clear', apiFetchWebMessageClear, 'web'],
  ] as const)('%s emits unread refresh only after a successful response', async (_, request, channel) => {
    const emit = vi.spyOn(emiter, 'emit')
    mocks.netWorkApi.mockResolvedValueOnce({ ok: false })

    await expect(request({ isAll: false, hash: 'message-hash' })).resolves.toBe(false)
    expect(emit).not.toHaveBeenCalledWith('onRefreshMessageUnread', channel)

    mocks.netWorkApi.mockResolvedValueOnce({ ok: true })
    await expect(request({ isAll: false, hash: 'message-hash' })).resolves.toBe(true)
    expect(emit).toHaveBeenCalledExactlyOnceWith('onRefreshMessageUnread', channel)
  })
})

const createPageMeta = (total: number) => ({
  page: 1,
  limit: 20,
  total,
  total_page: Math.ceil(total / 20),
})

const createTask = (id: number, hash = `task-${id}`) => ({
  id,
  created_at: id * 10,
  updated_at: id * 20,
  handlerUserName: 'operator',
  handlerHeadImag: 'avatar',
  handlerRole: 'admin',
  webInfoType: 'task',
  isRead: false,
  hash,
  content: `task content ${id}`,
  status: 2,
  notepadHash: `notepad-${id}`,
  notepadTitle: `notepad title ${id}`,
  mentionId: `mention-${id}`,
  taskName: `task name ${id}`,
  subTaskId: `sub-task-${id}`,
})

describe('web message queries', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('maps all web notification business fields to message details', async () => {
    mocks.netWorkApi.mockResolvedValueOnce({
      pagemeta: createPageMeta(1),
      data: [createTask(8)],
    })

    const response = await apiFetchQueryWebMessage({ page: 1, limit: 20 })

    expect(response.data[0]).toMatchObject({
      id: 8,
      upPluginType: 'task',
      description: 'task content 8',
      status: 2,
      notepadHash: 'notepad-8',
      notepadTitle: 'notepad title 8',
      mentionId: 'mention-8',
      taskName: 'task name 8',
      subTaskId: 'sub-task-8',
    })
  })

  it('loads more than 20 unread system tasks in a single unlimited request', async () => {
    const tasks = Array.from({ length: 25 }, (_, index) => createTask(25 - index))
    const pagemeta = { page: 1, limit: -1, total: 25, total_page: 1 }
    mocks.netWorkApi.mockResolvedValueOnce({ pagemeta, data: tasks })

    const response = await apiFetchQueryAllTask()

    expect(response.pagemeta).toEqual(pagemeta)
    expect(response.data.map((item) => item.hash)).toEqual(tasks.map((item) => item.hash))
    expect(mocks.netWorkApi).toHaveBeenCalledExactlyOnceWith({
      method: 'post',
      url: 'web/info/list',
      data: {
        page: 1,
        limit: -1,
        order_by: 'id',
        order: 'desc',
        isRead: 'false',
        logType: 'task',
      },
    })
  })

  it('returns an empty task collection without additional requests', async () => {
    const pagemeta = { page: 1, limit: -1, total: 0, total_page: 0 }
    mocks.netWorkApi.mockResolvedValueOnce({ pagemeta, data: [] })

    await expect(apiFetchQueryAllTask()).resolves.toEqual({ pagemeta, data: [] })
    expect(mocks.netWorkApi).toHaveBeenCalledTimes(1)
  })

  it('propagates a task query failure without retrying', async () => {
    mocks.netWorkApi.mockRejectedValueOnce(new Error('request failed'))

    await expect(apiFetchQueryAllTask()).rejects.toThrow('request failed')
    expect(mocks.netWorkApi).toHaveBeenCalledTimes(1)
  })
})
