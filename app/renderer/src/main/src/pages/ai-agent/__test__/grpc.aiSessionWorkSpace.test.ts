import '../../ai-re-act/hooks/__test__/setupElectron'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcRendererMock, resetIpcMocks } from '../../ai-re-act/hooks/__test__/setupElectron'
import { yakitNotify } from '@/utils/notification'
import {
  grpcCreateAIWorkSpace,
  grpcDeleteAIWorkSpace,
  grpcCountUnboundWorkspaceSessions,
  grpcListWorkspaceSessionIds,
  grpcMoveAISessionWorkSpace,
  grpcQueryAISession,
  grpcQueryAIWorkSpace,
} from '../grpc'

const engineMocks = vi.hoisted(() => ({
  supportsOnlyUnbound: true,
}))

vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('../../ai-re-act/hooks/utils', () => ({ genBaseAIChatData: vi.fn(), isToolExecStream: vi.fn() }))
vi.mock('../historyChat/engineOnlyUnboundWorkspace', () => ({
  engineSupportsOnlyUnboundWorkspace: () => Promise.resolve(engineMocks.supportsOnlyUnbound),
}))

const sessionPage = (sessions: Array<{ SessionID: string; IsRunning?: boolean }>, total = sessions.length) => ({
  Data: sessions.map((session) => ({ ...session, WorkSpaceId: 1 })),
  Total: total,
  Pagination: { Page: 1, Limit: 100, OrderBy: 'id', Order: 'asc' },
})

beforeEach(() => {
  resetIpcMocks()
  vi.mocked(yakitNotify).mockClear()
  engineMocks.supportsOnlyUnbound = true
})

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

  it('拒绝无法无损表示的会话工作区 Id', async () => {
    ipcRendererMock.invoke.mockResolvedValueOnce({
      Data: [{ SessionID: 'session', WorkSpaceId: '9007199254740993' }],
      Total: 1,
    })
    await expect(
      grpcQueryAISession({
        Pagination: { Page: 1, Limit: 1, OrderBy: 'created_at', Order: 'desc' },
      }),
    ).rejects.toThrow('9007199254740993')
  })
})

describe('grpc AI 工作空间长整型', () => {
  it('移动会话保留显式解绑目标 0 并将响应中的 Id 转回数字', async () => {
    const request = { SessionID: 'session', ExpectedWorkSpaceId: 8, WorkSpaceId: 0 }
    ipcRendererMock.invoke.mockResolvedValueOnce({ Id: '0', Name: '' })
    await expect(grpcMoveAISessionWorkSpace(request)).resolves.toMatchObject({ Id: 0, Directories: [] })
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('MoveAISessionWorkSpace', request)
  })

  it('查询和创建把字符串 Id、Total、CreateID 还原为数字', async () => {
    ipcRendererMock.invoke.mockResolvedValueOnce({
      Total: '2',
      Data: [{ Id: '7', Name: 'default', Directories: ['/a'], CreatedAt: '1', UpdatedAt: '2' }],
      Pagination: { Page: 1, Limit: 100, OrderBy: 'created_at', Order: 'desc' },
    })
    const queried = await grpcQueryAIWorkSpace({
      Pagination: { Page: 1, Limit: 100, OrderBy: 'created_at', Order: 'desc' },
    })
    expect(queried.Total).toBe(2)
    expect(queried.Data[0]).toMatchObject({ Id: 7, CreatedAt: 1, UpdatedAt: 2 })

    ipcRendererMock.invoke.mockResolvedValueOnce({ EffectRows: '1', CreateID: '9', TableName: '', Operation: '' })
    const created = await grpcCreateAIWorkSpace({ Name: 'default-project', Directories: [] })
    expect(created.CreateID).toBe(9)
    expect(created.EffectRows).toBe(1)
  })

  it('拒绝无法无损表示的工作区 Id', async () => {
    ipcRendererMock.invoke.mockResolvedValueOnce({
      Total: '1',
      Data: [{ Id: '9007199254740993', Name: 'wide', Directories: [] }],
      Pagination: { Page: 1, Limit: 100, OrderBy: 'created_at', Order: 'desc' },
    })
    await expect(
      grpcQueryAIWorkSpace({
        Pagination: { Page: 1, Limit: 100, OrderBy: 'created_at', Order: 'desc' },
      }),
    ).rejects.toThrow('9007199254740993')
  })
})

describe('grpcDeleteAIWorkSpace 运行中保护', () => {
  it('发现 IsRunning 时不调用删除接口', async () => {
    ipcRendererMock.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'QueryAISession') return sessionPage([{ SessionID: 'running', IsRunning: true }])
      throw new Error(channel)
    })
    await expect(grpcDeleteAIWorkSpace({ Id: [1] })).rejects.toThrow('该工作空间有正在运行的会话，无法删除')
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('DeleteAIWorkSpace', expect.anything())
    expect(yakitNotify).toHaveBeenCalledWith('warning', '该工作空间有正在运行的会话，无法删除')
  })

  it('后续页仍有运行中的会话时不删除', async () => {
    ipcRendererMock.invoke.mockImplementation(async (channel: string, request: { Pagination?: { Page: number } }) => {
      if (channel === 'QueryAISession' && request.Pagination?.Page === 1) {
        return sessionPage(
          Array.from({ length: 100 }, (_, index) => ({ SessionID: `idle-${index}`, IsRunning: false })),
          101,
        )
      }
      if (channel === 'QueryAISession') return sessionPage([{ SessionID: 'running', IsRunning: true }], 101)
      throw new Error(channel)
    })
    await expect(grpcDeleteAIWorkSpace({ Id: [1] })).rejects.toThrow('该工作空间有正在运行的会话，无法删除')
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('DeleteAIWorkSpace', expect.anything())
  })

  it('没有运行中的会话时才删除', async () => {
    ipcRendererMock.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'QueryAISession') return sessionPage([{ SessionID: 'idle', IsRunning: false }])
      if (channel === 'DeleteAIWorkSpace') return { EffectRows: 1 }
      throw new Error(channel)
    })
    await grpcDeleteAIWorkSpace({ Id: [1] })
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('DeleteAIWorkSpace', { Filter: { Id: [1] } })
  })

  it('无法确认运行状态时不删除', async () => {
    ipcRendererMock.invoke.mockRejectedValueOnce(new Error('offline'))
    await expect(grpcDeleteAIWorkSpace({ Id: [1] })).rejects.toThrow('offline')
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('DeleteAIWorkSpace', expect.anything())
    expect(yakitNotify).toHaveBeenCalledWith('error', expect.stringContaining('offline'))
  })
})

describe('grpcCountUnboundWorkspaceSessions', () => {
  it('用 OnlyUnboundWorkspace 与 Source 查询并返回 Total', async () => {
    ipcRendererMock.invoke.mockResolvedValueOnce({
      Data: [{ SessionID: 'unbound', WorkSpaceId: 0 }],
      Total: 6,
    })
    await expect(grpcCountUnboundWorkspaceSessions()).resolves.toBe(6)
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('QueryAISession', {
      Pagination: { Page: 1, Limit: 1, OrderBy: 'id', Order: 'asc' },
      Filter: { OnlyUnboundWorkspace: true, Source: ['ai', ''] },
    })
  })

  it('旧引擎不查询，避免把全部本地会话数当成未绑定数', async () => {
    engineMocks.supportsOnlyUnbound = false
    await expect(grpcCountUnboundWorkspaceSessions()).resolves.toBeUndefined()
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('QueryAISession', expect.anything())
  })
})

describe('grpcListWorkspaceSessionIds', () => {
  it('分页列出会话 ID 时按 Total 翻页并去重', async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({ SessionID: `session-${index}` }))
    ipcRendererMock.invoke.mockImplementation(async (channel: string, request: { Pagination?: { Page: number } }) => {
      if (channel === 'QueryAISession' && request.Pagination?.Page === 1) {
        return sessionPage(firstPage, 102)
      }
      if (channel === 'QueryAISession') {
        return sessionPage([{ SessionID: 'session-0' }, { SessionID: 'session-100' }], 102)
      }
      throw new Error(channel)
    })
    const ids = await grpcListWorkspaceSessionIds(1)
    expect(ids).toHaveLength(101)
    expect(ids).toEqual([...firstPage.map((item) => item.SessionID), 'session-100'])
    expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(2)
  })
})
