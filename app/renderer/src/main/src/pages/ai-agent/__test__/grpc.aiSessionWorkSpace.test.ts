import '../../ai-re-act/hooks/__test__/setupElectron'
import { describe, expect, it, vi } from 'vitest'
import { ipcRendererMock } from '../../ai-re-act/hooks/__test__/setupElectron'
import { grpcQueryAISession } from '../grpc'

vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('../../ai-re-act/hooks/utils', () => ({ genBaseAIChatData: vi.fn(), isToolExecStream: vi.fn() }))

describe('grpcQueryAISession WorkSpaceId', () => {
  it.each([
    ['11', 11],
    [11, 11],
    [undefined, 0],
    [-1, 0],
  ] as const)('把 %s 归一化为 %s', async (raw, expected) => {
    ipcRendererMock.invoke.mockResolvedValueOnce({
      Data: [{ SessionID: 'session', WorkSpaceId: raw }],
      Total: 1,
    })

    const result = await grpcQueryAISession({
      Pagination: { Page: 1, Limit: 1, OrderBy: 'created_at', Order: 'desc' },
    })

    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('QueryAISession', expect.any(Object))
    expect(result.Data[0].WorkSpaceId).toBe(expected)
  })
})
