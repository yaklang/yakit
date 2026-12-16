import type { APIFunc, APINoRequestFunc, APIOptionalFunc } from '@/apiUtils/type'
import { yakitNotify } from '@/utils/notification'
import type {
  AIAgentGrpcApi,
  AIEventQueryRequest,
  AIEventQueryResponse,
  AIReActRecommendedSkill,
  ExportAILogsRequest,
  ExportAILogsResponse,
  GetAIReActRecommendedSkillsResponse,
  GetRandomAIMaterialsRequest,
  GetRandomAIMaterialsResponse,
  UpdateAIReActRecommendedSkillRequest,
} from '../ai-re-act/hooks/grpcApi'
import type {
  AIForge,
  AIForgeFilter,
  GetAIForgeRequest,
  QueryAIFocusRequest,
  QueryAIFocusResponse,
  QueryAIForgeRequest,
  QueryAIForgeResponse,
} from './type/forge'
import type { YakQueryHTTPFlowResponse } from '@/components/HTTPFlowTable/HTTPFlowTable'
import type { YakQueryHTTPFlowRequest } from '@/utils/yakQueryHTTPFlow'
import { AIChatQSDataTypeEnum } from '../ai-re-act/hooks/aiRender'
import type { AIChatQSData } from '../ai-re-act/hooks/aiRender'
import { genBaseAIChatData, isToolExecStream } from '../ai-re-act/hooks/utils'
import { Uint8ArrayToString } from '@/utils/str'
import { convertNodeIdToVerbose } from '../ai-re-act/hooks/defaultConstant'
import { JSONParseLog } from '@/utils/tool'
import { normalizeSessionWorkSpaceId, rememberSessionWorkSpaces } from './sessionWorkSpaceIndex'
import type { DeleteAISessionRequest, QueryAISessionRequest, QueryAISessionResponse } from './type/aiChat'
import type {
  AIWorkSpace,
  AIWorkSpaceFilter,
  AIWorkSpaceOperateMessage,
  MoveAISessionWorkSpaceRequest,
  QueryAIWorkSpaceRequest,
  QueryAIWorkSpaceResponse,
} from './type/aiWorkSpace'
import { engineSupportsOnlyUnboundWorkspace } from './historyChat/engineOnlyUnboundWorkspace'
import { fromServerAIStartParams } from '../ai-re-act/hooks/grpcApi'
import type { AIModelContextResponse, GetAIModelContextRequest, SetAIModelContextRequest } from './type/modelContext'
import type {
  GetAISessionCurrentResourcesRequest,
  GetAISessionCurrentResourcesResponse,
  QueryKnowledgeBaseRequest,
  QueryKnowledgeBaseResponse,
} from './type/sessionResources'

const { ipcRenderer } = window.require('electron')

const requestAIModelContext = async (
  method: 'GetAIModelContext' | 'SetAIModelContext',
  params: GetAIModelContextRequest | SetAIModelContextRequest,
  hiddenError?: boolean,
): Promise<AIModelContextResponse> => {
  try {
    return await ipcRenderer.invoke(method, params)
  } catch (error) {
    if (!hiddenError) {
      const message = method === 'GetAIModelContext' ? '获取模型上下文失败:' : '保存模型上下文失败:'
      yakitNotify('error', message + error)
    }
    throw error
  }
}

export const grpcGetAIModelContext: APIFunc<GetAIModelContextRequest, AIModelContextResponse> = (params, hiddenError) =>
  requestAIModelContext('GetAIModelContext', params, hiddenError)

export const grpcSetAIModelContext: APIFunc<SetAIModelContextRequest, AIModelContextResponse> = (params, hiddenError) =>
  requestAIModelContext('SetAIModelContext', params, hiddenError)

export const grpcReadAIImage: APIFunc<
  {
    SessionID: string
    Scope: string
    ImageID: string
    Variant: 'thumbnail' | 'original'
  },
  { Data: Uint8Array; MIMEType: string }
> = (params) => ipcRenderer.invoke('ReadAIImage', params)

export const grpcGetAISessionCurrentResources: APIFunc<
  GetAISessionCurrentResourcesRequest,
  GetAISessionCurrentResourcesResponse
> = (params, hiddenError) =>
  ipcRenderer.invoke('GetAISessionCurrentResources', params).catch((error) => {
    if (!hiddenError) yakitNotify('error', '获取会话近期资源失败:' + error)
    throw error
  })

export const grpcQueryKnowledgeBase: APIFunc<QueryKnowledgeBaseRequest, QueryKnowledgeBaseResponse> = (
  params,
  hiddenError,
) =>
  ipcRenderer.invoke('QueryKnowledgeBase', params).catch((error) => {
    if (!hiddenError) yakitNotify('error', '查询知识库失败:' + error)
    throw error
  })

/** @name 获取前端可直接选择的内置 ReAct Skill。 */
export const grpcGetAIReActRecommendedSkills: APINoRequestFunc<GetAIReActRecommendedSkillsResponse> = (hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('GetAIReActRecommendedSkills')
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '获取推荐 Skill 失败:' + e)
        reject(e)
      })
  })
}

/** @name 保存推荐 Skill 的可编辑正文。 */
export const grpcUpdateAIReActRecommendedSkill: APIFunc<
  UpdateAIReActRecommendedSkillRequest,
  AIReActRecommendedSkill
> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('UpdateAIReActRecommendedSkill', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '保存推荐 Skill 失败:' + e)
        reject(e)
      })
  })
}

/** @name 恢复推荐 Skill 的内置默认内容。 */
export const grpcResetAIReActRecommendedSkill: APIFunc<{ Name: string }, AIReActRecommendedSkill> = (
  param,
  hiddenError,
) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('ResetAIReActRecommendedSkill', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '恢复推荐 Skill 失败:' + e)
        reject(e)
      })
  })
}

/**
 * @name 查询AI事件
 * - 查执行工具的 call_tool 和 tool_stdout
 */
export const grpcQueryAIEvent: APIFunc<AIEventQueryRequest, AIEventQueryResponse> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('QueryAIEvent', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '查询QueryAIEvent失败:' + e)
        reject(e)
      })
  })
}

/**
 * @name 查询工具详情前端显示数据
 * - 查执行工具的 call_tool 和 tool_stdout
 */
export const grpcQueryAIToolDetails: APIFunc<AIEventQueryRequest, AIChatQSData[]> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    grpcQueryAIEvent(param)
      .then((res: AIEventQueryResponse) => {
        const { Events } = res
        const list: AIChatQSData[] = []
        Events.filter((ele) => {
          if (ele.Type === AIChatQSDataTypeEnum.STREAM && isToolExecStream(ele.NodeId)) return true
          if (ele.Type === AIChatQSDataTypeEnum.TOOL_CALL_RESULT) return true
          if (ele.Type === AIChatQSDataTypeEnum.TOOL_CALL_PARAM) return true
          return false
        }).forEach((item) => {
          let ipcContent = ''
          let ipcStreamDelta = ''
          try {
            ipcContent = Uint8ArrayToString(item.Content) || ''
            ipcStreamDelta = Uint8ArrayToString(item.StreamDelta) || ''
            let current: AIChatQSData | null = null
            if (item.Type === AIChatQSDataTypeEnum.TOOL_CALL_PARAM) {
              const { call_tool_id, params } = JSONParseLog(ipcContent) as AIAgentGrpcApi.AIToolCallParams
              current = {
                ...genBaseAIChatData(item),
                chatType: 'reAct', // 随机写的，后面需要开发UI时通过传入参数设置
                type: AIChatQSDataTypeEnum.TOOL_CALL_PARAM,
                data: {
                  call_tool_id,
                  params,
                },
              }
            } else if (item.Type === AIChatQSDataTypeEnum.TOOL_CALL_RESULT) {
              const { call_tool_id, result } = JSONParseLog(ipcContent) as {
                call_tool_id?: string
                result?: unknown
              }
              current = {
                ...genBaseAIChatData(item),
                chatType: 'reAct',
                type: AIChatQSDataTypeEnum.TOOL_CALL_RESULT,
                data: {
                  CallToolID: call_tool_id || item.CallToolID,
                  NodeId: item.NodeId,
                  NodeIdVerbose: item.NodeIdVerbose || convertNodeIdToVerbose(item.NodeId),
                  content: JSON.stringify(result, null, 2) ?? '',
                  ContentType: item.ContentType,
                  EventUUID: item.EventUUID,
                  status: 'end',
                  executionResult: result,
                },
              }
            } else {
              current = {
                ...genBaseAIChatData(item),
                chatType: 'reAct', // 随机写的，后面需要开发UI时通过传入参数设置
                type: AIChatQSDataTypeEnum.STREAM,
                data: {
                  CallToolID: item.CallToolID,
                  NodeId: item.NodeId,
                  NodeIdVerbose: item.NodeIdVerbose || convertNodeIdToVerbose(item.NodeId),
                  content: ipcContent + ipcStreamDelta,
                  ContentType: item.ContentType,
                  EventUUID: item.EventUUID,
                  status: 'end',
                },
              }
            }
            list.push(current)
          } catch (error) {}
        })
        resolve(list)
      })
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '查询 grpcQueryAIToolDetails 失败:' + e)
        reject(e)
      })
  })
}

/** @name 删除 AI 事件（支持 ClearAll） */
// export const grpcDeleteAIEvent: APIFunc<AIEventDeleteRequest, DbOperateMessage> = (param, hiddenError) => {
//     return new Promise(async (resolve, reject) => {
//         ipcRenderer
//             .invoke("DeleteAIEvent", param)
//             .then(resolve)
//             .catch((e) => {
//                 if (!hiddenError) yakitNotify("error", "删除DeleteAIEvent失败:" + e)
//                 reject(e)
//             })
//     })
// }
// /** @name 删除 AI 任务（支持 ClearAll） */
// export const grpcDeleteAITask: APIFunc<AITaskDeleteRequest, DbOperateMessage> = (param, hiddenError) => {
//     return new Promise(async (resolve, reject) => {
//         ipcRenderer
//             .invoke("DeleteAITask", param)
//             .then(resolve)
//             .catch((e) => {
//                 if (!hiddenError) yakitNotify("error", "删除DeleteAITask失败:" + e)
//                 reject(e)
//             })
//     })
// }
// #endregion

// #region AI-Forge 相关 grpc 接口
/** @name 创建 AI-Forge */
export const grpcCreateAIForge: APIFunc<AIForge, { CreateID: number }> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('CreateAIForge', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '创建AI-Forge失败:' + e)
        reject(e)
      })
  })
}
/** @name 编辑 AI-Forge */
export const grpcUpdateAIForge: APIFunc<AIForge, undefined> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('UpdateAIForge', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '修改AI-Forge失败:' + e)
        reject(e)
      })
  })
}
/** @name 删除 AI-Forge */
export const grpcDeleteAIForge: APIFunc<AIForgeFilter, undefined> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('DeleteAIForge', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '删除AI-Forge失败:' + e)
        reject(e)
      })
  })
}
/** @name 查询 AI-Forge 列表 */
export const grpcQueryAIForge: APIFunc<QueryAIForgeRequest, QueryAIForgeResponse> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('QueryAIForge', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '查询AI-Forge失败:' + e)
        reject(e)
      })
  })
}
/** @name 查询 AI-Forge 单个详情 */
export const grpcGetAIForge: APIFunc<GetAIForgeRequest, AIForge> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('GetAIForge', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', 'grpcGetAIForge 查询Forge详情失败:' + e)
        reject(e)
      })
  })
}

/** @name 获取 HTTP 流列表 */
export const grpcQueryHTTPFlows: APIFunc<YakQueryHTTPFlowRequest, YakQueryHTTPFlowResponse> = async (
  param,
  hiddenError,
) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('QueryHTTPFlows', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', 'grpcQueryHTTPFlows 查询HTTP流失败:' + e)
        reject(e)
      })
  })
}

/** @name 生成temp文件夹下路径 */
export const GenerateTempFilePath: APIFunc<string, string> = async (fileName, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('GenerateTempFilePath', fileName)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', 'GenerateTempFilePath 失败:' + e)
        reject(e)
      })
  })
}
// #endregion

export const grpcGetRandomAIMaterials: APIFunc<GetRandomAIMaterialsRequest, GetRandomAIMaterialsResponse> = (
  param,
  hiddenError,
) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('GetRandomAIMaterials', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '查询 GetRandomAIMaterials 失败:' + e)
        reject(e)
      })
  })
}

export const grpcExportAILogs: APIFunc<ExportAILogsRequest, ExportAILogsResponse> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('ExportAILogs', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '导出 AI 日志失败:' + e)
        reject(e)
      })
  })
}

export const grpcQueryAIFocus: APIOptionalFunc<QueryAIFocusRequest, QueryAIFocusResponse> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('QueryAIFocus', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', 'QueryAIFocus 查询详情失败:' + e)
        reject(e)
      })
  })
}

export const grpcQueryAISession: APIFunc<QueryAISessionRequest, QueryAISessionResponse> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('QueryAISession', param)
      .then((response: QueryAISessionResponse) => {
        const result = {
          ...response,
          Data: response.Data.map((session) => ({
            ...session,
            WorkSpaceId: normalizeSessionWorkSpaceId(session.WorkSpaceId),
            StartParams: session.StartParams ? fromServerAIStartParams(session.StartParams) : session.StartParams,
          })),
        }
        rememberSessionWorkSpaces(result.Data)
        return result
      })
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '查询 AISession 失败:' + e)
        reject(e)
      })
  })
}

export const grpcDeleteAISession: APIFunc<DeleteAISessionRequest, undefined> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('DeleteAISession', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '删除 AISession 失败:' + e)
        reject(e)
      })
  })
}

export const grpcUpdateAISessionTitle: APIFunc<{ SessionID: string; Title: string }, undefined> = (
  param,
  hiddenError,
) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('UpdateAISessionTitle', param)
      .then(resolve)
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '修改 AISession Title 失败:' + e)
        reject(e)
      })
  })
}

// #region AI Workspace
type GrpcLong = number | string | undefined | null

const grpcLong = (value: GrpcLong) => {
  if (value == null || value === '') return 0
  const numeric = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numeric) ? numeric : 0
}

/** 工作区 Id 必须能无损放进 number。超出安全整数时拒绝，避免两个空间撞成同一个 Id。 */
const grpcWorkspaceId = (value: GrpcLong) => {
  if (typeof value === 'string' && /^-?\d+$/.test(value)) {
    const numeric = Number(value)
    if (!Number.isSafeInteger(numeric) || String(numeric) !== value) {
      throw new Error(`AI 工作区 Id 超出安全整数范围: ${value}`)
    }
    return numeric
  }
  const numeric = grpcLong(value)
  if (typeof value === 'number' && Number.isFinite(value) && !Number.isSafeInteger(value)) {
    throw new Error(`AI 工作区 Id 超出安全整数范围: ${value}`)
  }
  return numeric
}

const optionalGrpcLong = (value: GrpcLong) => (value == null || value === '' ? undefined : grpcLong(value))

const normalizeAIWorkSpace = (
  workspace: Omit<AIWorkSpace, 'Id' | 'CreatedAt' | 'UpdatedAt'> & {
    Id: GrpcLong
    CreatedAt?: GrpcLong
    UpdatedAt?: GrpcLong
  },
): AIWorkSpace => ({
  ...workspace,
  Id: grpcWorkspaceId(workspace.Id),
  Directories: workspace.Directories ?? [],
  CreatedAt: optionalGrpcLong(workspace.CreatedAt),
  UpdatedAt: optionalGrpcLong(workspace.UpdatedAt),
})

const normalizeAIWorkSpaceQuery = (response: QueryAIWorkSpaceResponse): QueryAIWorkSpaceResponse => ({
  ...response,
  Total: grpcLong(response?.Total),
  Data: (response?.Data ?? []).map(normalizeAIWorkSpace),
})

const normalizeAIWorkSpaceOperate = (message: AIWorkSpaceOperateMessage): AIWorkSpaceOperateMessage => ({
  ...message,
  EffectRows: grpcLong(message?.EffectRows),
  CreateID: grpcWorkspaceId(message?.CreateID),
})

export const grpcMoveAISessionWorkSpace = async (request: MoveAISessionWorkSpaceRequest) =>
  normalizeAIWorkSpace(await ipcRenderer.invoke('MoveAISessionWorkSpace', request))

/** @name 创建 AI 工作区。Id 会被忽略，成功后读取 CreateID。 */
export const grpcCreateAIWorkSpace: APIFunc<Pick<AIWorkSpace, 'Name' | 'Directories'>, AIWorkSpaceOperateMessage> = (
  param,
  hiddenError,
) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('CreateAIWorkSpace', param)
      .then((message) => resolve(normalizeAIWorkSpaceOperate(message)))
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '创建 AI 工作区失败:' + e)
        reject(e)
      })
  })
}

/** @name 更新 AI 工作区。Name 和 Directories 都是完整值。 */
export const grpcUpdateAIWorkSpace: APIFunc<
  Pick<AIWorkSpace, 'Id' | 'Name' | 'Directories'>,
  AIWorkSpaceOperateMessage
> = (param, hiddenError) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('UpdateAIWorkSpace', param)
      .then((message) => resolve(normalizeAIWorkSpaceOperate(message)))
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '更新 AI 工作区失败:' + e)
        reject(e)
      })
  })
}

const WORKSPACE_RUNNING_PAGE_SIZE = 100

/** 分页查询该工作空间是否有引擎侧正在执行的会话。查询失败时抛出，调用方不得继续删除。 */
export const grpcWorkspaceHasRunningSession = async (workSpaceId: number) => {
  let page = 1
  let total = Number.POSITIVE_INFINITY
  let seen = 0
  while (seen < total) {
    const response = await grpcQueryAISession(
      {
        Pagination: { Page: page, Limit: WORKSPACE_RUNNING_PAGE_SIZE, OrderBy: 'id', Order: 'asc' },
        Filter: { WorkSpaceId: [workSpaceId] },
      },
      true,
    )
    const data = response.Data ?? []
    if (data.some((session) => session.IsRunning)) return true
    const reported = Number(response.Total)
    if (Number.isFinite(reported) && reported >= 0) total = reported
    seen += data.length
    if (data.length < WORKSPACE_RUNNING_PAGE_SIZE || seen >= total) break
    page += 1
  }
  return false
}

/** 删除前分页取出该工作空间的全部会话 ID。查询失败时抛出，调用方不得继续删除。 */
export const grpcListWorkspaceSessionIds = async (workSpaceId: number) => {
  const ids: string[] = []
  let page = 1
  let total = Number.POSITIVE_INFINITY
  let seen = 0
  while (seen < total) {
    const response = await grpcQueryAISession(
      {
        Pagination: { Page: page, Limit: WORKSPACE_RUNNING_PAGE_SIZE, OrderBy: 'id', Order: 'asc' },
        Filter: { WorkSpaceId: [workSpaceId] },
      },
      true,
    )
    const data = response.Data ?? []
    for (const session of data) {
      if (session.SessionID) ids.push(session.SessionID)
    }
    const reported = Number(response.Total)
    if (Number.isFinite(reported) && reported >= 0) total = reported
    seen += data.length
    if (data.length < WORKSPACE_RUNNING_PAGE_SIZE || seen >= total) break
    page += 1
  }
  return [...new Set(ids)]
}

/** 未绑定工作区的会话数。旧引擎忽略 OnlyUnboundWorkspace，不展示该计数以免变成全部本地会话数。 */
export const grpcCountUnboundWorkspaceSessions = async () => {
  if (!(await engineSupportsOnlyUnboundWorkspace())) return undefined
  const request: QueryAISessionRequest = {
    Pagination: { Page: 1, Limit: 1, OrderBy: 'id', Order: 'asc' },
    Filter: { OnlyUnboundWorkspace: true, Source: ['ai', ''] },
  }
  const response = await grpcQueryAISession(request, true)
  const total = Number(response.Total)
  return Number.isFinite(total) && total >= 0 ? total : (response.Data ?? []).length
}

/** @name 删除 AI 工作区。必须指定 Id；绑定到该工作区的会话默认一并删除。运行中的会话会阻止删除。 */
export const grpcDeleteAIWorkSpace: APIFunc<AIWorkSpaceFilter, AIWorkSpaceOperateMessage> = async (
  param,
  hiddenError,
) => {
  if (!param.Id?.length) {
    const error = '删除 AI 工作区必须指定 Id'
    if (!hiddenError) yakitNotify('error', error)
    return Promise.reject(error)
  }
  for (const id of param.Id) {
    let running = false
    try {
      running = await grpcWorkspaceHasRunningSession(id)
    } catch (e) {
      if (!hiddenError) yakitNotify('error', '无法确认工作空间是否有正在运行的会话:' + e)
      return Promise.reject(e)
    }
    if (running) {
      const error = '该工作空间有正在运行的会话，无法删除'
      if (!hiddenError) yakitNotify('warning', error)
      return Promise.reject(error)
    }
  }
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('DeleteAIWorkSpace', { Filter: { Id: param.Id } })
      .then((message) => resolve(normalizeAIWorkSpaceOperate(message)))
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '删除 AI 工作区失败:' + e)
        reject(e)
      })
  })
}

/** @name 查询 AI 工作区。按 ID 查询时传 Filter.Id。 */
export const grpcQueryAIWorkSpace: APIFunc<QueryAIWorkSpaceRequest, QueryAIWorkSpaceResponse> = (
  param,
  hiddenError,
) => {
  return new Promise((resolve, reject) => {
    ipcRenderer
      .invoke('QueryAIWorkSpace', param)
      .then((response) => resolve(normalizeAIWorkSpaceQuery(response)))
      .catch((e) => {
        if (!hiddenError) yakitNotify('error', '查询 AI 工作区失败:' + e)
        reject(e)
      })
  })
}
// #endregion
