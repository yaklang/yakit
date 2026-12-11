import {
  type AIClearImageParams,
  handleClearAIImage,
} from '../components/aiMilkdownInput/aiCustomFile/hooks/useDeleteAIImageByNode'
import { grpcDeleteAISession, grpcQueryAISession } from '../grpc'
import { grpcQueryAIReActSchedules } from '../aiScheduledTasks/utils'
import type { AISession, DeleteAISessionRequest } from '../type/aiChat'
import { isChatSession } from '../utils/isChatSession'
import { usePageInfo } from '@/store/pageInfo'
import { YakitRoute } from '@/enums/yakitRoute'
import emiter from '@/utils/eventBus/eventBus'
import { globalSessionEngine, type DeleteSessionsParams } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
export { DeleteSessionsAISourceEnum, type DeleteSessionsAISourceType } from './deleteSource'

export interface HandAIHistoryChatRemoveParams {
  /** 删除grpc数据 */
  grpcDeleteAISessionParams: DeleteAISessionRequest
  /** 删除图片数据。不传则跳过；sessionID 为空会清掉整个图片目录，调用方不要传空数组 */
  handleClearAIImageParams?: AIClearImageParams
  /**
   * 关闭并删除 Controller 侧 session（停流 / 内存池 / IDB）
   * - 单条 / 按天：sessionIds + source
   * - 清空：sessionIds 空 + source 列表（不用 deleteAll）
   */
  deleteSessionsParams: DeleteSessionsParams
  /** 预检定时任务关联时使用的精确会话 ID 列表（如清空场景需补齐路由级会话） */
  scheduleSessionIds?: string[]
}

/** 用户在删除确认弹窗中取消时抛出；调用方据此跳过失败报错与回滚后的提示 */
export class AISessionDeleteCancelledError extends Error {}

/** 全量删除时匹配所有会话，否则按会话 ID、来源和平台筛选候选项。时间范围由引擎判定。 */
const matchesDeleteScope = (session: AISession, request: DeleteAISessionRequest) => {
  if (request.DeleteAll) return true
  const filter = request.Filter
  if (!filter) return false
  if (filter.SessionID?.length && !filter.SessionID.includes(session.SessionID)) return false
  if (filter.Source?.length && !filter.Source.includes(session.Source ?? '')) return false
  if (filter.Platform?.length && !filter.Platform.includes((session.IMSourceMeta?.Platform ?? '').toLowerCase())) {
    return false
  }
  if (filter.OnlyUnboundWorkspace && Number(session.WorkSpaceId ?? 0) > 0) return false
  if (filter.WorkSpaceId?.length) {
    const workspaceId = Number(session.WorkSpaceId)
    if (!filter.WorkSpaceId.some((id) => Number(id) === workspaceId)) return false
  }
  return !!(
    filter.SessionID?.length ||
    filter.Source?.length ||
    filter.Platform?.length ||
    filter.WorkSpaceId?.length ||
    filter.OnlyUnboundWorkspace ||
    filter.BeforeTimestamp ||
    filter.AfterTimestamp
  )
}

/** 收集当前打开且属于删除候选范围的独立会话页签，返回页签 ID 和绑定的会话 ID。 */
const getDeleteScopeTabs = (request: DeleteAISessionRequest) => {
  const pages = usePageInfo.getState().pages.get(YakitRoute.AI_Agent)?.pageList ?? []
  return pages.flatMap((page) => {
    const session = page.pageParamsInfo.aiAgentPageInfo?.session
    if (page.pageId === YakitRoute.AI_Agent || !isChatSession(session) || !matchesDeleteScope(session, request))
      return []
    return [{ pageId: page.pageId, sessionId: session.SessionID }]
  })
}

/**
 * 删除成功后通知界面关闭对应页签。按时间范围删除且未指定会话 ID 时，
 * 先向引擎确认哪些会话已删除，再按最新的页签绑定发送关闭事件。
 */
export const closeDeletedSessionTabs = async (request: DeleteAISessionRequest) => {
  let tabs = getDeleteScopeTabs(request)
  const filter = request.Filter
  if (!request.DeleteAll && !filter?.SessionID?.length && (filter?.BeforeTimestamp || filter?.AfterTimestamp)) {
    // 页签时间戳可能过期。每个唯一 ID 最多匹配一条记录，避免历史分页影响判断。
    const deletedIds = new Set<string>()
    await Promise.all(
      [...new Set(tabs.map((tab) => tab.sessionId))].map(async (sessionId) => {
        try {
          const { Data, Total } = await grpcQueryAISession(
            {
              Pagination: { Page: 1, Limit: 1, OrderBy: 'id', Order: 'asc' },
              Filter: { SessionID: [sessionId] },
            },
            true,
          )
          if (Data.length === 0 && Number(Total) === 0) deletedIds.add(sessionId)
        } catch {
          // 删除已成功；无法确认该会话是否仍存在时保留页签。
        }
      }),
    )
    tabs = getDeleteScopeTabs(request).filter((tab) => deletedIds.has(tab.sessionId))
  }
  if (tabs.length)
    emiter.emit(
      'closeDeletedAISessionTabs',
      tabs.map((tab) => tab.pageId),
    )
}

/**
 * 删除前预检：查询绑定这些会话的活跃 continue_session 定时任务，
 * 有绑定则弹确认（列出任务名），无绑定直接放行；
 * 返回 true 表示继续删除；false 仅表示用户取消。
 * 预检查询失败（如旧引擎未提供该接口）时降级放行删除，报错不展示给用户。
 * 定时任务：最多同时运行3个
 */
const confirmScheduleImpact = async (sessionIds: string[]): Promise<boolean> => {
  let response
  try {
    response = await grpcQueryAIReActSchedules(
      {
        Pagination: { Page: 1, Limit: 3, OrderBy: 'created_at', Order: 'desc' },
        Filter: {
          Status: ['active'],
          TargetModes: ['continue_session'],
          ...(sessionIds.length > 0 ? { TargetSessionIDs: sessionIds } : {}),
        },
      },
      true,
    )
  } catch {
    // 查询失败（如旧引擎无该接口）不阻断删除历史会话，降级放行
    return true
  }
  const attachedSchedules = response.Data || []
  const attachedScheduleCount = Number(response.Total || attachedSchedules.length)
  if (attachedScheduleCount <= 0) return true

  const names = attachedSchedules
    .slice(0, 3)
    .map((item) => item.Name)
    .join('、')
  return new Promise<boolean>((resolve) => {
    const m = YakitModalConfirm({
      type: 'white',
      width: 420,
      bodyStyle: { padding: '0 24px' },
      title: (modalT) => modalT('AIScheduledTasks.deleteChatConfirmTitle'),
      content: (modalT) =>
        modalT('AIScheduledTasks.deleteChatConfirmContent', {
          count: attachedScheduleCount,
          names,
        }),
      onOkText: (modalT) => modalT('AIScheduledTasks.deleteChatConfirmOK'),
      onCancelText: (modalT) => modalT('AIScheduledTasks.cancel'),
      okButtonProps: { colors: 'danger', size: 'large' },
      cancelButtonProps: { size: 'large' },
      onOk: () => {
        resolve(true)
        m.destroy()
      },
      onCancel: () => {
        resolve(false)
        m.destroy()
      },
    })
  })
}

/**
 * @description 删除历史会话数据（本方法只编排入参，关闭与本地删除由 deleteSessions 完成）
 * 0.预检：会话被活跃 continue_session 定时任务绑定时弹确认，取消则抛 AISessionDeleteCancelledError
 * 1.请求引擎删除会话
 * 2.成功后停流、清理 store / IDB 并关闭对应页签
 * 3.删除图片数据
 */
export const handAIHistoryChatRemove = async (params: HandAIHistoryChatRemoveParams) => {
  // 下面的 await 故意不包 try/catch：预检取消（AISessionDeleteCancelledError）与删除过程中的真实错误
  // 都必须向上抛给调用方（HistoryChatList / HistoryChat），由其回滚本地列表并决定是否提示；
  // 若在此吞错，用户取消后调用方会误认为删除成功而错误更新本地会话列表。
  const { grpcDeleteAISessionParams, handleClearAIImageParams, deleteSessionsParams } = params
  const sessionIds = params.scheduleSessionIds ?? deleteSessionsParams.sessionIds ?? []
  const confirmed = await confirmScheduleImpact(sessionIds)
  if (!confirmed) throw new AISessionDeleteCancelledError('AI session deletion cancelled')

  await globalSessionEngine.deleteSessions(
    deleteSessionsParams,
    () => grpcDeleteAISession(grpcDeleteAISessionParams, true),
    // Deleted 状态发布前读取最新绑定，包含等待期间新打开的页签。
    () => closeDeletedSessionTabs(grpcDeleteAISessionParams),
  )
  if (handleClearAIImageParams) handleClearAIImage(handleClearAIImageParams)
}
