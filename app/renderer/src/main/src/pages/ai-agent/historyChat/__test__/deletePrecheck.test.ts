import { describe, expect, it, vi, beforeEach } from 'vitest'
import { AISessionDeleteCancelledError, closeDeletedSessionTabs, handAIHistoryChatRemove } from '../utils'
import type { HandAIHistoryChatRemoveParams } from '../utils'
import type { AISession } from '../../type/aiChat'
import { YakitRoute } from '@/enums/yakitRoute'
import emiter from '@/utils/eventBus/eventBus'
import { grpcQueryAIReActSchedules } from '../../aiScheduledTasks/utils'
import { grpcDeleteAISession, grpcQueryAISession } from '../../grpc'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { handleClearAIImage } from '../../components/aiMilkdownInput/aiCustomFile/hooks/useDeleteAIImageByNode'
import { YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'

const pageList: { pageId: string; pageParamsInfo: { aiAgentPageInfo: { session?: Partial<AISession> } } }[] = []
const addTab = (pageId: string, session?: Partial<AISession>) => {
  pageList.push({ pageId, pageParamsInfo: { aiAgentPageInfo: { session } } })
}
vi.mock('@/store/pageInfo', () => ({
  usePageInfo: { getState: () => ({ pages: new Map([[YakitRoute.AI_Agent, { pageList }]]) }) },
}))
vi.mock('@/utils/eventBus/eventBus', () => ({ default: { emit: vi.fn() } }))
vi.mock('../../grpc', () => ({
  grpcDeleteAISession: vi.fn().mockResolvedValue(undefined),
  grpcQueryAISession: vi.fn(),
}))
vi.mock('../../aiScheduledTasks/utils', () => ({
  grpcQueryAIReActSchedules: vi.fn(),
}))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: { deleteSessions: vi.fn().mockResolvedValue(undefined) },
}))
vi.mock('../../components/aiMilkdownInput/aiCustomFile/hooks/useDeleteAIImageByNode', () => ({
  handleClearAIImage: vi.fn(),
}))

/** YakitModalConfirm mock：记录本次弹窗 props，供用例模拟用户点击确认/取消 */
let lastModalProps: {
  onOk: () => void
  onCancel: () => void
}
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  YakitModalConfirm: vi.fn((props: { onOk: () => void; onCancel: () => void }) => {
    lastModalProps = props
    return { destroy: vi.fn() }
  }),
}))

const makeParams = (extra: Partial<HandAIHistoryChatRemoveParams> = {}): HandAIHistoryChatRemoveParams => ({
  grpcDeleteAISessionParams: { Filter: { SessionID: ['s1'] } },
  handleClearAIImageParams: {} as never,
  deleteSessionsParams: { sessionIds: ['s1'], source: [] } as never,
  ...extra,
})

const mockedQuery = vi.mocked(grpcQueryAIReActSchedules)
const mockedDeleteGrpc = vi.mocked(grpcDeleteAISession)
const mockedDeleteSessions = vi.mocked(globalSessionEngine.deleteSessions)
const mockedClearImage = vi.mocked(handleClearAIImage)

describe('handAIHistoryChatRemove 定时任务预检', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedDeleteGrpc.mockResolvedValue(undefined)
    mockedDeleteSessions.mockImplementation(async (_params, deleteRemote, beforeDeleted) => {
      await deleteRemote?.()
      await beforeDeleted?.()
    })
    pageList.splice(0)
    addTab('tab-1', { SessionID: 's1' })
    mockedQuery.mockResolvedValue({ Pagination: { Page: 1, Limit: 3 }, Data: [], Total: 0 } as never)
  })

  it('无绑定的活跃 continue_session 任务时不弹确认，直接完成三步删除', async () => {
    await handAIHistoryChatRemove(makeParams())

    expect(YakitModalConfirm).not.toHaveBeenCalled()
    expect(mockedDeleteSessions).toHaveBeenCalledTimes(1)
    expect(mockedDeleteGrpc).toHaveBeenCalledTimes(1)
    expect(mockedClearImage).toHaveBeenCalledTimes(1)
  })

  it('预检查询失败（如旧引擎无该接口）时降级放行，不弹确认直接完成三步删除', async () => {
    mockedQuery.mockRejectedValue(new Error('rpc error: unknown method'))

    await handAIHistoryChatRemove(makeParams())

    expect(YakitModalConfirm).not.toHaveBeenCalled()
    expect(mockedDeleteSessions).toHaveBeenCalledTimes(1)
    expect(mockedDeleteGrpc).toHaveBeenCalledTimes(1)
    expect(mockedClearImage).toHaveBeenCalledTimes(1)
  })

  it('预检查询按活跃 continue_session 模式过滤，并带上会话 ID 列表', async () => {
    await handAIHistoryChatRemove(makeParams())

    expect(mockedQuery).toHaveBeenCalledWith(
      {
        Pagination: { Page: 1, Limit: 3, OrderBy: 'created_at', Order: 'desc' },
        Filter: {
          Status: ['active'],
          TargetModes: ['continue_session'],
          TargetSessionIDs: ['s1'],
        },
      },
      true,
    )
  })

  it('清空场景（会话列表为空）查询时不带 TargetSessionIDs', async () => {
    await handAIHistoryChatRemove(makeParams({ deleteSessionsParams: { sessionIds: [], source: [] } as never }))

    const filter = mockedQuery.mock.calls[0][0].Filter as Record<string, unknown>
    expect(filter.TargetSessionIDs).toBeUndefined()
  })

  it('scheduleSessionIds 优先于 deleteSessionsParams.sessionIds 作为预检范围', async () => {
    await handAIHistoryChatRemove(
      makeParams({
        deleteSessionsParams: { sessionIds: ['route-s1'], source: [] } as never,
        scheduleSessionIds: ['s1', 's2'],
      }),
    )

    const filter = mockedQuery.mock.calls[0][0].Filter as Record<string, unknown>
    expect(filter.TargetSessionIDs).toEqual(['s1', 's2'])
  })

  it('存在绑定任务且用户确认后继续删除', async () => {
    mockedQuery.mockResolvedValue({
      Pagination: { Page: 1, Limit: 3 },
      Total: 1,
      Data: [{ UUID: 'sch-1', Name: '每日巡检', Status: 'active', TargetMode: 'continue_session' }],
    } as never)

    const pending = handAIHistoryChatRemove(makeParams())
    // 等待确认弹窗出现后模拟用户点击确认
    await vi.waitFor(() => expect(YakitModalConfirm).toHaveBeenCalled())
    lastModalProps.onOk()
    await expect(pending).resolves.toBeUndefined()

    expect(mockedDeleteSessions).toHaveBeenCalledTimes(1)
    expect(mockedDeleteGrpc).toHaveBeenCalledTimes(1)
  })

  it('存在绑定任务且用户取消时抛 AISessionDeleteCancelledError，跳过全部删除步骤', async () => {
    mockedQuery.mockResolvedValue({
      Pagination: { Page: 1, Limit: 3 },
      Total: 2,
      Data: [
        { UUID: 'sch-1', Name: '每日巡检', Status: 'active', TargetMode: 'continue_session' },
        { UUID: 'sch-2', Name: '周报生成', Status: 'active', TargetMode: 'continue_session' },
      ],
    } as never)

    const pending = handAIHistoryChatRemove(makeParams())
    await vi.waitFor(() => expect(YakitModalConfirm).toHaveBeenCalled())
    lastModalProps.onCancel()
    await expect(pending).rejects.toBeInstanceOf(AISessionDeleteCancelledError)

    expect(mockedDeleteSessions).not.toHaveBeenCalled()
    expect(mockedDeleteGrpc).not.toHaveBeenCalled()
    expect(mockedClearImage).not.toHaveBeenCalled()
    expect(emiter.emit).not.toHaveBeenCalled()
  })

  it('Data 为空但 Total 大于 0 时仍弹确认（Total 缺省时回退用 Data 长度）', async () => {
    mockedQuery.mockResolvedValue({
      Pagination: { Page: 1, Limit: 3 },
      Total: 5,
      Data: [{ UUID: 'sch-1', Name: '每日巡检', Status: 'active', TargetMode: 'continue_session' }],
    } as never)

    const pending = handAIHistoryChatRemove(makeParams())
    await vi.waitFor(() => expect(YakitModalConfirm).toHaveBeenCalled())
    lastModalProps.onOk()
    await expect(pending).resolves.toBeUndefined()
  })

  it('删除成功时同步最新页签绑定，保留已切换到其他会话的页签', async () => {
    mockedDeleteGrpc.mockImplementationOnce(async () => {
      pageList[0].pageParamsInfo.aiAgentPageInfo.session = { SessionID: 's2' }
      addTab('new-tab', { SessionID: 's1' })
    })
    await handAIHistoryChatRemove(makeParams())
    expect(emiter.emit).toHaveBeenCalledExactlyOnceWith('closeDeletedAISessionTabs', ['new-tab'])
    expect(grpcQueryAISession).not.toHaveBeenCalled()
  })

  it('按 IM 平台和时间清理仅关闭匹配的正式会话页签', async () => {
    const target = {
      SessionID: 'im-1',
      Source: 'im',
      IMSourceMeta: { Platform: 'feishu' },
      UpdatedAt: 1700000000,
    } as const
    addTab('feishu', target)
    addTab('recent', { ...target, SessionID: 'recent' })
    addTab('other-platform', { ...target, IMSourceMeta: { Platform: 'dingtalk' } })
    addTab('other-source', { ...target, Source: 'ai' })
    addTab('draft', { ...target, isDraftSession: true })
    addTab(YakitRoute.AI_Agent, target)
    vi.mocked(grpcQueryAISession).mockImplementation(async ({ Filter, Pagination }) => {
      const Data = Filter?.SessionID?.includes('recent') ? [{ SessionID: 'recent' } as AISession] : []
      return { Data, Total: Data.length, Pagination }
    })
    await handAIHistoryChatRemove(
      makeParams({
        grpcDeleteAISessionParams: { Filter: { Source: ['im'], Platform: ['feishu'], BeforeTimestamp: 1700000010000 } },
      }),
    )
    expect(emiter.emit).toHaveBeenCalledExactlyOnceWith('closeDeletedAISessionTabs', ['feishu'])
    expect(grpcQueryAISession).toHaveBeenCalledTimes(2)
  })

  it('全量清理保留欢迎页和未绑定草稿', async () => {
    addTab('draft', { SessionID: 'draft-1', isDraftSession: true })
    addTab('empty')
    addTab(YakitRoute.AI_Agent, { SessionID: 's1' })
    await handAIHistoryChatRemove(makeParams({ grpcDeleteAISessionParams: { DeleteAll: true } }))
    expect(emiter.emit).toHaveBeenCalledExactlyOnceWith('closeDeletedAISessionTabs', ['tab-1'])
    expect(grpcQueryAISession).not.toHaveBeenCalled()
  })

  it('按日期删除时查询未分页加载且缺少时间戳的页签，核对结束后按最新绑定关页', async () => {
    addTab('unknown-date', { SessionID: 'unknown' })
    addTab('duplicate', { SessionID: 'unknown' })
    vi.mocked(grpcQueryAISession).mockImplementation(async ({ Filter, Pagination }) => {
      if (Filter?.SessionID?.includes('s1')) pageList[0].pageParamsInfo.aiAgentPageInfo.session = { SessionID: 'fresh' }
      return { Data: [], Total: 0, Pagination }
    })
    await handAIHistoryChatRemove(
      makeParams({ grpcDeleteAISessionParams: { Filter: { BeforeTimestamp: Date.now() } } }),
    )
    expect(emiter.emit).toHaveBeenCalledExactlyOnceWith('closeDeletedAISessionTabs', ['unknown-date', 'duplicate'])
    expect(grpcQueryAISession).toHaveBeenCalledTimes(2)
  })

  it('按日期删除后保留查询失败或返回不完整的页签，继续处理确认已删除的会话', async () => {
    addTab('truncated', { SessionID: 'truncated' })
    addTab('deleted', { SessionID: 'deleted' })
    vi.mocked(grpcQueryAISession).mockImplementation(async ({ Filter, Pagination }) => {
      const sessionId = Filter?.SessionID?.[0]
      if (sessionId === 's1') throw new Error('query unavailable')
      return { Data: [], Total: sessionId === 'truncated' ? 1 : 0, Pagination }
    })
    await handAIHistoryChatRemove(
      makeParams({ grpcDeleteAISessionParams: { Filter: { BeforeTimestamp: Date.now() } } }),
    )
    expect(emiter.emit).toHaveBeenCalledExactlyOnceWith('closeDeletedAISessionTabs', ['deleted'])
    expect(mockedClearImage).toHaveBeenCalledOnce()
  })

  it('按工作空间删除时关闭绑定该空间的正式会话页签', async () => {
    addTab('ws-8', { SessionID: 'a', WorkSpaceId: 8 })
    addTab('ws-9', { SessionID: 'b', WorkSpaceId: 9 })
    addTab('unbound', { SessionID: 'c' })
    await closeDeletedSessionTabs({ Filter: { WorkSpaceId: [8] } })
    expect(emiter.emit).toHaveBeenCalledExactlyOnceWith('closeDeletedAISessionTabs', ['ws-8'])
  })

  it('清空未绑定空间时只关闭未绑定页签，保留已绑定工作区页签', async () => {
    addTab('unbound-0', { SessionID: 'u0', WorkSpaceId: 0 })
    addTab('bound', { SessionID: 'b', WorkSpaceId: 8 })
    await closeDeletedSessionTabs({ Filter: { OnlyUnboundWorkspace: true } })
    expect(emiter.emit).toHaveBeenCalledExactlyOnceWith('closeDeletedAISessionTabs', ['tab-1', 'unbound-0'])
  })

  it('远端删除失败时保留页签', async () => {
    mockedDeleteGrpc.mockRejectedValueOnce(new Error('offline'))
    await expect(handAIHistoryChatRemove(makeParams())).rejects.toThrow('offline')
    expect(emiter.emit).not.toHaveBeenCalled()
  })
})
