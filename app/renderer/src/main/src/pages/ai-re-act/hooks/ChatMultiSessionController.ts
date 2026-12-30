import { canAnswerQuestion, questionPanelOutcome, syncQuestionPanel } from '../interactive-ui/questionPanel'
import type { QuestionDraft } from '../interactive-ui/types'
import { UI_PROTOCOL, isQuestionnaireSubmission } from '../interactive-ui/utils'
import catalogManifest from '../interactive-ui/catalog.manifest.json'
import type { AIAgentChatData, AIAgentChatMetaData, AIDraftMaterials } from '@/pages/ai-agent/type/aiChat'
import {
  AIInputEventHotPatchTypeEnum,
  AIInputEventSyncTypeEnum,
  AISourceEnum,
  AITaskStatus,
  isAIAgentWorkspaceSource,
  isReadonlySyncQuery,
  omitLegacyAIContextLimits,
  toServerAIStartParams,
} from './grpcApi'
import type { AIAgentGrpcApi, AIEventQueryRequest, AIInputEvent, AIOutputEvent, AIStartParams } from './grpcApi'
import { createChatStore } from './chatStore'
import { createStore } from 'zustand/vanilla'
import { getImageStoreKeyByAISource } from './useGetChatDataStoreKey'
import { SessionLifecycle } from './sessionLifecycle'
import { sessionStatusStore, SessionDeleteStatus } from './sessionStatus/sessionStatusStore'
import { Uint8ArrayToString } from '@/utils/str'
import {
  AIAgentSettingDefault,
  AIModelTypeEnum,
  AttachedResourceKeyEnum,
  AttachedResourceTypeEnum,
} from '@/pages/ai-agent/defaultConstant'
import cloneDeep from 'lodash/cloneDeep'
import {
  DEFAULT_SKILL_PAGE_SIZE,
  DefaultMemoryList,
  DefaultDraftMaterials,
  DefaultTaskPlanEndGate,
} from './defaultConstant'
import { grpcAIMessageHandlers } from './grpcStreamHandler/grpcAIOutputEventHandlers'
import { genExecTasks, handleTaskPlanEnd, pushLogToOtherWindow } from './utils'
import type { AIChatIPCStartParams, AIChatSendParams } from './type'
import { createElement } from 'react'
import { yakitNotify } from '@/utils/notification'
import { notifyAISystemFromChat } from './aiSystemNotification'
import { bindAISystemNotificationActions } from './bindAISystemNotificationActions'
import { dismissOSNotification } from '@/utils/osNotification'
import emiter from '@/utils/eventBus/eventBus'
import { getCurrentWorkspace } from '@/pages/ai-agent/aiWorkspace/currentWorkspace'
import {
  type AIChatQSData,
  type CodingWorktreeProgress,
  AIChatQSDataTypeEnum,
  type AIFileSystemPin,
  type AIToolResult,
  type SessionRenderContent,
} from './aiRender'
import { aiAgentLogEmitter } from './AIAgentLogEmitter'
import { v4 as uuidv4 } from 'uuid'
import moment from 'moment'
import type { YakitRouteType } from '@/enums/yakitRoute'
import { grpcQueryAIEvent } from '@/pages/ai-agent/grpc'
import { clearModelContextSaveTimer, updateModelContextState } from './modelContext'
import aiChatPersistStore from './persist/aiChatPersistStore'
import {
  drainSessionContentWrites,
  persistIndependentItem,
  persistToolResultIfTerminal,
  upsertSessionContent,
} from './persist/contentPersistHelper'
import { clearAllUIDrafts, clearUIDrafts, setUIDraft } from './persist/uiDraftStore'
import type { DeleteSessionsAISourceType } from '@/pages/ai-agent/historyChat/utils'
import { clearThoughtDurationCache } from '@/pages/ai-agent/components/thoughtDuration/ThoughtDuration'
import i18n from '@/i18n/i18n'
import { useStore } from '@/store'
const { ipcRenderer } = window.require('electron')
const tAgent = i18n.getFixedT(null, 'aiAgent')
const formatNotifyError = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** deleteSessions 入参：按 id / 按 source 列表 / 全库清删（deleteAll） */
export type DeleteSessionsParams = {
  /** 有值：只删这些 id */
  sessionIds?: string[]
  /** 有值且非 deleteAll：限定这些 source（sessionIds 空时删其下全部） */
  source?: DeleteSessionsAISourceType[]
  /** true：删除所有 session、所有 source（清库）；忽略 sessionIds / source */
  deleteAll?: boolean
}

// #region 生成初始化数据
/** 生成AI-Agent会话数据实例 */
const genAIAgentChatData = (generation = 0): AIAgentChatData => {
  const defaultData: AIAgentChatData = {
    draftMaterials: DefaultDraftMaterials,
    modelContext: { status: 'idle', generation },
    agentPolicySnapshot: undefined,
    agentPolicySnapshotReceivedAtMs: undefined,
    pendingGoalDurationSeconds: undefined,
    httpFuzzRequest: undefined,
    httpFlowFuzzStatus: undefined,
    sessionTitle: '',
    memoryList: DefaultMemoryList,
    loadedSkills: { skills: [], total: 0 },
    availableSkills: { skills: [], total: 0, page: 1, page_size: DEFAULT_SKILL_PAGE_SIZE, has_more: false },
    asyncExecution: { revision: 0, running_count: 0, updated_at: 0, executions: [] },
    skillDetails: new Map(),
    systemStream: '',
    yaklangCodeChange: undefined,
    syntaxflowRuleChange: undefined,

    grpcOffset: 0,

    timelineBeforeId: 0,
    timelineNoMore: false,
    timelineDump: undefined,

    httpRunTimeIDs: [],
    riskRunTimeIDs: [],
    aiPerfData: {
      consumption: {
        cache_hit_token: 0,
        input_consumption: 0,
        output_consumption: 0,
        consumption_uuid: '',
        tier_consumption: {
          [AIModelTypeEnum.TierIntelligent]: {
            cache_hit_token: 0,
            input_consumption: 0,
            output_consumption: 0,
          },
          [AIModelTypeEnum.TierLightweight]: {
            cache_hit_token: 0,
            input_consumption: 0,
            output_consumption: 0,
          },
          [AIModelTypeEnum.TierVision]: {
            cache_hit_token: 0,
            input_consumption: 0,
            output_consumption: 0,
          },
        },
      },
      pressure: {
        [AIModelTypeEnum.TierIntelligent]: [],
        [AIModelTypeEnum.TierLightweight]: [],
        [AIModelTypeEnum.TierVision]: [],
      },
      firstCost: {
        [AIModelTypeEnum.TierIntelligent]: [],
        [AIModelTypeEnum.TierLightweight]: [],
        [AIModelTypeEnum.TierVision]: [],
      },
      totalCost: {
        [AIModelTypeEnum.TierIntelligent]: [],
        [AIModelTypeEnum.TierLightweight]: [],
        [AIModelTypeEnum.TierVision]: [],
      },
      contextStats: {
        prompt_bytes: 0,
        prompt_tokens: 0,
        data: {
          times: [],
          total_prompt_bytes: [],
          total_prompt_tokens: [],
          role_order: [],
          role_labels: {},
          role_series: {},
          role_tokens: {},
        },
      },
      contextSections: { summary: new Map(), sections: [] },
    },

    taskDetailsMap: new Map(),
    contents: new Map(),
  }
  return cloneDeep(defaultData)
}

/** 生成AI-Agent会话的临时记录数据 */
const genAIAgentChatMetaData = (): AIAgentChatMetaData => {
  return {
    lifecycle: new SessionLifecycle(),
    // TODO: 规划与子 Agent 历史消费方案确定后，与预查询方法一并启用。
    // planExecutionHistoryEvents: [],
    // subAgentHistoryEvents: [],
    createChatQuestion: undefined,
    onEnd: undefined,
    casualMemoryList: cloneDeep(DefaultMemoryList),
    taskMemoryList: cloneDeep(DefaultMemoryList),
    notifyMessageTimer: null,
    currentTaskPlanActiveNode: new Set(),
    taskPlanEndGate: cloneDeep(DefaultTaskPlanEndGate),
    currentPlanReviewExtraId: '',
    planReviewExtraData: new Map(),
    toolStderrStreamData: new Map(),
    pendingToolImages: new Map(),
    systemEventUUID: [],
    cardKVPair: new Map(),
    loadingStatusTimestamps: new Map(),
    cardKVPaidTimer: null,
    execFileRecordOrder: 1,
    syncIDMap: new Map(),
    queuePollingEmptyCount: 0,
    queuePollingTimer: null,
    memoryPollingTimer: null,
    casualSubTaskIDs: new Set(),
  }
}
// #endregion

// #region session-source-route-pageId 索引管理相关公共定义和工具方法
/** page 归属键：`${route}::${pageId}`，pageId 为当前归属 */
type PageKey = string
interface SessionOwner {
  /** 不可变：注册后锁死 */
  readonly route: YakitRouteType
  /** 不可变：注册后锁死。本地索引维度，可能为平台区分型（im-Lark / im-DingTalk）
   * 飞书/钉钉历史会话中点击，启动时确认来源
   */
  readonly source: DeleteSessionsAISourceType
  /** 可变：始终存当前 page */
  pageId: string
}

/** 生成 route::pageId 的唯一标识 */
const makePageKey = (route: YakitRouteType, pageId: string): PageKey => `${route}::${pageId}`

// #endregion

/** 新建会话尚未就绪的 UI 状态；失败后保留首问，供用户重试或取消。 */
export interface PendingAIChat {
  /** 本轮连接标识，用于取消连接和保持聊天列表的 React key 稳定。 */
  streamToken: string
  /** 与连接记录共享同一份数据，连接就绪后继续复用。 */
  data: ReturnType<ChatMultiSessionController['ensureSession']>
  status: 'connecting' | 'failed'
  error?: string
  /** UI 使用本次提交的固定参数重试，不依赖原输入组件仍然挂载。 */
  retry?: () => void
}

type StartCallbacks = {
  /** 连接记录创建后同步回传 token，此时实际 gRPC 流可能尚未启动。 */
  onLinkStart?: (streamToken: string) => void
  /** 新会话完成正式绑定、历史会话完成首批恢复后，回传业务 ID。 */
  onLinkSuccess?: (sessionId: string) => void
  /** 将未绑定会话的连接中/失败状态同步到 React。 */
  onPendingChange?: (pending: PendingAIChat) => void
}

/** 一次 gRPC 连接的运行状态；同一历史会话每次重连都会创建新的记录。 */
type SessionConnection = {
  /** IPC 通道及主进程流池的 key，与后端业务 SessionId 分开。 */
  token: string
  /** 启动时根据 Params.Source 推导，供未完成会话的图片清理使用。 */
  imageStoreKey: ReturnType<typeof getImageStoreKeyByAISource>
  /** 前端在提交前固定的正式会话 ID，与连接是否就绪无关。 */
  sessionId: string
  /** 新会话握手后注册数据；历史会话启动时已注册。 */
  registered: boolean
  /** 保留启动意图和页面归属，供重试、取消及关页使用。 */
  input: AIChatIPCStartParams
  data: ReturnType<ChatMultiSessionController['ensureSession']>
  callbacks?: StartCallbacks
  /** pong 确认前暂存的事件，绑定完成后按原顺序交给业务处理器。 */
  buffered: AIOutputEvent[]
  /** 等待有效 pong 的超时计时器，不覆盖后续历史恢复。 */
  timer?: ReturnType<typeof setTimeout>
  /** 仅表示 pong 已校验通过，数据登记可能尚未结束。 */
  confirmed: boolean
}

export class ChatMultiSessionController {
  private uiReceipts = new Map<string, { sessionId: string; resolve: () => void; reject: (error: Error) => void }>()

  public persistUIState(sessionId: string, fallback: AIChatQSData, state: unknown) {
    const current = this.rawDataPool.get(sessionId)?.contents.get(fallback.id) || fallback
    current.uiState = state
    setUIDraft(sessionId, fallback.id, state)
    const store = this.storePool.get(sessionId)
    if (store && current.type === AIChatQSDataTypeEnum.UI_QUESTION) {
      syncQuestionPanel(store, current)
      store.getState().incrementNodeVersion(current.id, 'item')
    }
    // Patch only local state: an async submit callback may still hold an older
    // question/component snapshot than the one just confirmed by the server.
    void upsertSessionContent(sessionId, fallback.id, (stored) => ({ ...(stored || current), uiState: state }))
  }

  public openQuestion(item: Extract<AIChatQSData, { type: AIChatQSDataTypeEnum.UI_QUESTION }>) {
    const { sessionId } = item.data
    const store = this.storePool.get(sessionId)
    const contents = this.rawDataPool.get(sessionId)?.contents
    // A server update can replace the question between rendering and clicking.
    const current = contents?.get(item.id) ?? item
    if (!store || current.type !== AIChatQSDataTypeEnum.UI_QUESTION) return
    if (!canAnswerQuestion(questionPanelOutcome(current), current.data.request.mode)) return
    const draft = current.uiState as QuestionDraft | undefined
    const next: QuestionDraft = { answers: {}, page: 0, ...draft, collapsed: false, touched: true }
    contents?.set(current.id, current)
    this.persistUIState(sessionId, current, next)
    syncQuestionPanel(store, current, true)
  }

  public async sendUIInteraction(sessionId: string, request: AIInputEvent, submissionId?: string): Promise<void> {
    const lifecycle = this.metaPool.get(sessionId)?.lifecycle
    if (!lifecycle?.current || lifecycle.closing || !lifecycle.started) {
      throw new Error('会话未连接，草稿已保存。连接后可重试。')
    }
    const syncId = crypto.randomUUID()
    const key = `${sessionId}:${submissionId || syncId}`
    if (this.uiReceipts.has(key)) throw new Error('正在提交，请稍候')
    return new Promise<void>((resolve, reject) => {
      let settled = false
      const timer = setTimeout(() => {
        done(new Error('暂未收到确认，草稿已保存。可重试同一次提交。'))
      }, 15000)
      const done = (error?: Error) => {
        // An old IPC rejection may arrive after timeout and a new retry.
        if (settled) return
        settled = true
        clearTimeout(timer)
        this.uiReceipts.delete(key)
        if (error) reject(error)
        else resolve()
      }
      this.uiReceipts.set(key, { sessionId, resolve: () => done(), reject: done })
      void ipcRenderer
        .invoke('send-ai-re-act', this.tokenBySessionId.get(sessionId), { ...request, SyncID: syncId })
        .catch((error) => done(error instanceof Error ? error : new Error(String(error))))
    })
  }
  /** 按连接 token 保存运行记录；失败的 pending 也保留到重试或取消。 */
  private connectionsByToken = new Map<string, SessionConnection>()
  /** AI Agent 草稿的标签归属，建联后转入正式会话索引。 */
  private draftPageIds = new Map<string, string>()
  /** 业务操作使用 SessionId，通过此表找到当前这轮连接的 token。 */
  private tokenBySessionId = new Map<string, string>()
  private pendingReviewPolicies = new Map<
    string,
    { payloads: Map<string, AIChatSendParams>; unsubscribe: () => void }
  >()

  private clearPendingReviewPolicy = (sessionId: string) => {
    this.pendingReviewPolicies.get(sessionId)?.unsubscribe()
    this.pendingReviewPolicies.delete(sessionId)
  }

  private deferReviewPolicy = (payload: AIChatSendParams) => {
    const sessionId = payload.token
    const existing = this.pendingReviewPolicies.get(sessionId)
    if (existing) {
      existing.payloads.set(payload.params.HotpatchType!, payload)
      return
    }
    const { store, meta } = this.ensureSession(sessionId)
    const unsubscribe = store.subscribe((state) => {
      if (meta.lifecycle.closing || !state.execute) {
        this.clearPendingReviewPolicy(sessionId)
        return
      }
      if (state.initLoading || state.grpcLoadMoreLoading) return
      const pending = this.pendingReviewPolicies.get(sessionId)
      if (!pending) return
      this.clearPendingReviewPolicy(sessionId)
      for (const request of pending.payloads.values()) this.handleSendMessage(request)
    })
    this.pendingReviewPolicies.set(sessionId, {
      payloads: new Map([[payload.params.HotpatchType!, payload]]),
      unsubscribe,
    })
  }

  /** 创建内存数据；通过回调延迟获取业务 ID，避免把临时 token 当作 IDB 的键。 */
  private createSessionData(getSessionId: () => string | undefined) {
    const meta = genAIAgentChatMetaData()
    meta.lifecycle.writable = false
    return {
      request: cloneDeep(AIAgentSettingDefault),
      store: createChatStore({
        onRenderStructureChange: () => {
          const id = getSessionId()
          if (id) this.markSessionRenderDirty(id)
        },
      }),
      rawData: genAIAgentChatData(),
      meta,
    }
  }

  /** 将已有数据引用登记到正式会话池；保留首问及 React 对原 store 的订阅。 */
  private registerSessionData(
    sessionId: string,
    data: ReturnType<ChatMultiSessionController['createSessionData']>,
    deferNotify = false,
  ) {
    this.clearPendingReviewPolicy(sessionId)
    this.requestPool.set(sessionId, data.request)
    this.rawDataPool.set(sessionId, data.rawData)
    this.metaPool.set(sessionId, data.meta)
    if (deferNotify) {
      this.storePool.set(sessionId, data.store)
      this.sessionStoresNotifyDeferred = true
      return
    }
    this.sessionStoresNotifyDeferred = false
    this.sessionStores.setState(new Map(this.storePool).set(sessionId, data.store), true)
  }

  private removeSessionData(sessionId: string) {
    this.clearPendingReviewPolicy(sessionId)
    const rawData = this.rawDataPool.get(sessionId)
    if (rawData) {
      clearModelContextSaveTimer(rawData.modelContext.pending)
      rawData.modelContext = { status: 'idle', generation: rawData.modelContext.generation + 1 }
    }
    this.requestPool.delete(sessionId)
    this.rawDataPool.delete(sessionId)
    this.metaPool.delete(sessionId)
    const stores = new Map(this.storePool)
    stores.delete(sessionId)
    this.sessionStores.setState(stores, true)
  }

  public registerDraftSession(sessionId: string, pageId: string) {
    if (sessionId && !this.sessionOwnerMap.has(sessionId)) this.draftPageIds.set(sessionId, pageId)
  }

  public discardUnsentDraft(sessionId: string, pageId: string) {
    if (this.draftPageIds.get(sessionId) !== pageId) return
    if ([...this.connectionsByToken.values()].some((connection) => connection.sessionId === sessionId)) return

    this.draftPageIds.delete(sessionId)
    const meta = this.metaPool.get(sessionId)
    if (meta) {
      meta.lifecycle.current = false
      this.closeSessionTimers(meta)
      this.removeSessionData(sessionId)
    }
  }

  public discardClosedPageDrafts(openPageIds: ReadonlySet<string>) {
    for (const [sessionId, pageId] of this.draftPageIds) {
      if (!openPageIds.has(pageId)) this.discardUnsentDraft(sessionId, pageId)
    }
  }

  /** 用户取消时删除草稿；重试只释放旧连接，沿用草稿。 */
  public cancelPendingConnection(token: string, options: { keepDraft?: boolean } = {}) {
    const connection = this.connectionsByToken.get(token)
    if (!connection) return
    if (connection.registered) {
      // 已登记会话的连接走正式收尾，不在这里删除会话图片。
      this.forceCloseSession({ sessionIds: [connection.sessionId] })
      return
    }
    this.stopPendingConnection(connection)
    if (options.keepDraft) return
    if (this.storePool.get(connection.sessionId) === connection.data.store) {
      // 新增清理是为了在丢弃草稿时把这份内存数据一起删掉，否则同一个 sessionId 再次读取时还会拿到它
      this.draftPageIds.delete(connection.sessionId)
      this.removeSessionData(connection.sessionId)
    }
    this.discardConnectionDraft(connection)
  }

  /** 只清理本连接的草稿目录；正式会话图片由会话删除流程负责。 */
  private discardConnectionDraft(connection: SessionConnection) {
    void ipcRenderer
      .invoke('discard-ai-image-draft', {
        draftId: connection.sessionId,
        chatDataStoreKey: connection.imageStoreKey,
      })
      .catch((error) => console.error('AI image draft cleanup failed', error))
  }

  /** 失败时停止收发，保留记录以便之后重试、取消或关页时处理草稿。 */
  private stopPendingConnection(connection: SessionConnection, error?: string) {
    const { lifecycle } = connection.data.meta
    const wasCurrent = lifecycle.current
    lifecycle.current = false
    lifecycle.closing = true
    // 先让排队中的回调失效；失败保留记录，用户取消或重试则释放记录。
    this.releaseConnection(connection, error !== undefined)
    // 失败后再次取消只需清理草稿，避免重复取消已经停止的流。
    if (wasCurrent) void ipcRenderer.invoke('cancel-ai-re-act', connection.token).catch(() => {})
    const worktree = connection.data.rawData.contents.get(`coding-worktree:${connection.sessionId}`)
    if (error && worktree?.type === AIChatQSDataTypeEnum.CODING_WORKTREE && worktree.data.stage !== 'ready') {
      this.updateWorktreeProgress(connection, { ...worktree.data, stage: 'failed', error })
    }
    connection.data.store.getState().updateState({ execute: false, initLoading: false, pendingReply: false })
    connection.callbacks?.onPendingChange?.({
      streamToken: connection.token,
      data: connection.data,
      status: 'failed',
      error,
    })
  }

  /** 移除计时器和 IPC 监听；keepPending 仅保留失败记录，不继续接收事件。 */
  private releaseConnection(connection: SessionConnection, keepPending = false) {
    const context = connection.data.rawData.modelContext
    if (context.pending) {
      updateModelContextState(connection.data, {
        pending: undefined,
        generation: context.generation + 1,
      })
    }
    if (connection.timer) clearTimeout(connection.timer)
    for (const suffix of ['data', 'end', 'error']) ipcRenderer.removeAllListeners(`${connection.token}-${suffix}`)
    if (!keepPending) this.connectionsByToken.delete(connection.token)
    // 旧连接收尾时，只删除仍指向自己的映射，避免误删新一轮重连的映射。
    if (connection.sessionId && this.tokenBySessionId.get(connection.sessionId) === connection.token) {
      this.tokenBySessionId.delete(connection.sessionId)
    }
  }

  /** 按是否已登记会话数据分流错误：正式会话收尾，pending 保留首问和草稿。 */
  private failConnection(connection: SessionConnection, error: unknown) {
    if (!connection.data.meta.lifecycle.current || connection.data.meta.lifecycle.closing) return
    const message = error instanceof Error ? error.message : String(error)
    if (connection.registered) this.handleSessionError(connection.sessionId, error)
    else {
      yakitNotify('error', message)
      notifyAISystemFromChat('error', {
        store: connection.data.store,
        rawData: connection.data.rawData,
        request: connection.data.request,
        sessionId: connection.sessionId,
        body: message,
      })
      this.stopPendingConnection(connection, message)
    }
  }

  /** 先注册本轮 token 的监听再启动流，避免遗漏主进程立即回传的事件。 */
  private async startConnection(connection: SessionConnection, params: AIInputEvent & { Params: AIStartParams }) {
    params = {
      ...params,
      Params: {
        ...params.Params,
        ClientUI: JSON.stringify({ protocol: UI_PROTOCOL, questions: true, catalog: catalogManifest }),
      },
    }
    const { token, data } = connection
    const { lifecycle } = data.meta
    const current = () => this.connectionsByToken.get(token) === connection && lifecycle.current && !lifecycle.closing
    connection.timer = setTimeout(
      () => this.failConnection(connection, new Error(tAgent('ChatSessionNotify.initTimeout'))),
      params.Params.AgentMode === 'coding' && params.Params.CodingCreateWorktree ? 120000 : 30000,
    )
    ipcRenderer.on(`${token}-data`, (_event, res: AIOutputEvent) => {
      if (!current()) return
      // 同一连接串行处理事件，后续事件不能越过初始化和前序事件。
      lifecycle.events = lifecycle.events
        .then(async () => {
          // 正式会话关闭时排完已接收事件；pending 取消、删除或旧连接替换仍通过 current 使队列失效。
          if (!lifecycle.current) return
          await this.processConnectionEvent(connection, res)
        })
        .catch((error) => this.failConnection(connection, error))
    })
    ipcRenderer.on(`${token}-error`, (_event, error: unknown) => {
      if (!current()) return
      if (!connection.registered && data.request.AgentMode === 'coding' && data.request.CodingCreateWorktree) {
        void lifecycle.events.then(() => this.failConnection(connection, error))
      } else this.failConnection(connection, error)
    })
    ipcRenderer.on(`${token}-end`, () => {
      if (this.connectionsByToken.get(token) !== connection) return
      if (connection.registered) void this.handleSessionEnd(connection.sessionId)
      else if (data.request.AgentMode === 'coding' && data.request.CodingCreateWorktree) {
        void lifecycle.events.then(() => {
          if (connection.registered) void this.handleSessionEnd(connection.sessionId)
          else this.failConnection(connection, new Error(tAgent('ChatSessionNotify.endedBeforeReady')))
        })
      } else this.failConnection(connection, new Error(tAgent('ChatSessionNotify.endedBeforeReady')))
    })
    lifecycle.started = true
    return ipcRenderer.invoke('start-ai-re-act', token, {
      ...params,
      Params: toServerAIStartParams(params.Params),
    })
  }

  /** 先完成握手及业务 ID 绑定，再进入已有的会话事件处理流程。 */
  private async processConnectionEvent(connection: SessionConnection, res: AIOutputEvent) {
    const { data, input } = connection
    if (connection.confirmed) {
      const sessionId = connection.sessionId!
      // 握手完成后的业务异常按恢复/补载状态处理，不作为传输连接失败。
      return this.processGrpcOutputEvent(sessionId, res, data.meta).catch((error) =>
        this.handleGrpcOutputError(sessionId, res, data.meta, error),
      )
    }

    const id = res.SessionId?.trim()
    // 身份已由前端固定；旧引擎可以不回传 ID，但不能返回另一个会话的 ID。
    if (id && id !== connection.sessionId) throw new Error(tAgent('ChatSessionNotify.sessionIdMismatch'))
    if (
      res.Type === 'coding_worktree_progress' &&
      input.kind === 'new' &&
      data.request.AgentMode === 'coding' &&
      data.request.CodingCreateWorktree
    ) {
      const progress = JSON.parse(Uint8ArrayToString(res.Content) || '{}') as CodingWorktreeProgress
      if (['workspace', 'checkout', 'ready', 'failed'].includes(progress.stage)) {
        this.updateWorktreeProgress(connection, progress)
        if (connection.timer) clearTimeout(connection.timer)
        connection.timer = setTimeout(
          () => {
            this.failConnection(connection, new Error(tAgent('ChatSessionNotify.initTimeout')))
          },
          progress.stage === 'ready' || progress.stage === 'failed' ? 30000 : 120000,
        )
      }
      return
    }
    if (res.Type !== 'pong') {
      connection.buffered.push(res)
      return
    }
    connection.confirmed = true
    if (connection.timer) clearTimeout(connection.timer)

    if (input.kind === 'new') return this.initializeNewSession(connection)

    // 历史会话已有正式 ID，回放后继续处理 pong，由原有流程发起历史恢复。
    for (const event of connection.buffered.splice(0))
      await this.processGrpcOutputEvent(connection.sessionId!, event, data.meta)
    await this.processGrpcOutputEvent(connection.sessionId!, res, data.meta)
  }

  private updateWorktreeProgress(connection: SessionConnection, progress: CodingWorktreeProgress) {
    const { data, sessionId } = connection
    const id = `coding-worktree:${sessionId}`
    const previous = data.rawData.contents.get(id)
    const old = previous?.type === AIChatQSDataTypeEnum.CODING_WORKTREE ? previous.data : undefined
    const item: AIChatQSData = {
      id,
      type: AIChatQSDataTypeEnum.CODING_WORKTREE,
      chatType: 'reAct',
      Timestamp: previous?.Timestamp ?? moment().unix(),
      AIService: '',
      AIModelName: '',
      data: {
        ...old,
        ...progress,
        failed_stage:
          progress.stage === 'failed'
            ? (old?.failed_stage ?? (old?.stage !== 'ready' && old?.stage !== 'failed' ? old?.stage : undefined))
            : undefined,
      },
    }
    data.rawData.contents.set(id, item)
    if (previous) data.store.getState().incrementNodeVersion(id, 'item')
    else
      data.store
        .getState()
        .dispatchStreamingNode({ chatType: 'reAct', node: { token: id, kind: 'item', type: item.type } })
    // initializeNewSession persists this same card together with the first prompt.
    data.store.getState().updateCurrentLoadingTitle({
      casualTitle: progress.stage === 'ready' ? tAgent('AIChatLoading.connectingSession') : '',
    })
  }

  /** 新会话握手后登记原数据、补写 IDB，发布 UI 并发送首问。 */
  private async initializeNewSession(connection: SessionConnection) {
    const { data, input, sessionId } = connection
    // 欢迎页可能已将本轮 store 入池，同一 ID 指向其他 store 时才算占用。
    const existing = this.storePool.get(sessionId)
    if (existing && existing !== data.store) {
      throw new Error(tAgent('ChatSessionNotify.sessionIdOccupied'))
    }
    const worktree = data.rawData.contents.get(`coding-worktree:${sessionId}`)
    if (worktree?.type === AIChatQSDataTypeEnum.CODING_WORKTREE && worktree.data.stage !== 'ready') {
      this.updateWorktreeProgress(connection, { stage: 'ready', error: undefined })
    }
    connection.registered = true
    this.tokenBySessionId.set(sessionId, connection.token)
    if (!existing) this.registerSessionData(sessionId, data)
    this.registerSessionChannel(sessionId, {
      route: input.route,
      pageId: input.pageId,
      source: input.localSource ?? input.params.Params?.Source,
    })
    // 图片从上传起就在正式 ID 目录，无需复制、替换路径或删除目录。
    // 新会话直接使用本次成功回调，不进入历史恢复完成后的回调分支。
    data.meta.onLinkSuccess = undefined
    data.request.TimelineSessionID = sessionId
    // 正文与渲染树加入 IDB 写队列，不等待事务提交才发布 UI。
    data.meta.lifecycle.writable = true
    data.store.getState().updateState({ initLoading: false })
    for (const item of data.rawData.contents.values()) persistIndependentItem(sessionId, item, data.meta.lifecycle)
    void this.flushSessionRender(sessionId)

    // 先发布 UI/桥接订阅，再处理缓冲事件和发送首问。
    connection.callbacks?.onLinkSuccess?.(sessionId)
    for (const event of connection.buffered.splice(0)) await this.processGrpcOutputEvent(sessionId, event, data.meta)
    if (!data.meta.lifecycle.current || data.meta.lifecycle.closing) return
    const question = data.meta.createChatQuestion
    // 取出后清空，避免后续重复 pong 等事件再次发送首问。
    data.meta.createChatQuestion = undefined
    if (question) {
      this.requestMessage(sessionId, question)
      data.store.getState().updateCurrentLoadingTitle({ casualTitle: tAgent('AIChatLoading.waitingReply') })
    }
    this.handleSessionStartSuccess(sessionId, true)
  }

  /** 生成待发送的首问；消息 UUID 同时用于握手前的本地展示，与连接 token 无关。 */
  private makeFirstQuestion(params: AIInputEvent): AIInputEvent | undefined {
    const text = (params.Params?.UserQuery || '').trim()
    if (!text) return
    return {
      IsFreeInput: true,
      FreeInput: text,
      FocusModeLoop: params.FocusModeLoop,
      AttachedResourceInfo: [
        ...(params.AttachedResourceInfo || []),
        {
          Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_KEY_DEFAULT,
          Type: AttachedResourceTypeEnum.USER_FREE_INPUT_UUID,
          Value: uuidv4(),
        },
      ],
    }
  }

  /** 只更新 pending 的内存正文和渲染树，握手成功后再统一补写 IDB。 */
  private showFirstQuestion(data: ReturnType<ChatMultiSessionController['ensureSession']>) {
    const question = data.meta.createChatQuestion
    if (!question) return
    const id = question.AttachedResourceInfo?.find(
      (item) => item.Type === AttachedResourceTypeEnum.USER_FREE_INPUT_UUID,
    )?.Value
    if (typeof id !== 'string' || !id) return
    const item: AIChatQSData = {
      id,
      chatType: 'reAct',
      type: AIChatQSDataTypeEnum.QUESTION,
      Timestamp: moment().unix(),
      data: question.FreeInput || '',
      AIService: '',
      AIModelName: '',
      extraValue: { showQS: question.FreeInput || '' },
    }
    data.rawData.contents.set(id, item)
    data.store
      .getState()
      .dispatchStreamingNode({ chatType: 'reAct', node: { token: id, kind: 'item', type: item.type } })
  }

  // #region 常量定义
  /** 渲染树-element debounce 落库 IDB 延迟时间 */
  private static readonly RENDER_PERSIST_DEBOUNCE_MS = 3000
  /** cancel 后等待真实 session-end 的最长时间，超时则合成 end */
  private static readonly SESSION_END_FALLBACK_MS = 5000
  /** recovery_history 单次拉取条数 */
  private static readonly RECOVERY_HISTORY_LIMIT = 60
  /** 进行中会话并发上限（跨所有 Tab / source 的连接中会话数，非 Tab 数）：未登录 2、已登录 5 */
  private static readonly MAX_EXECUTING_SESSIONS_LOGGED_OUT = 2
  private static readonly MAX_EXECUTING_SESSIONS_LOGGED_IN = 5
  // #endregion

  // #region session-source-route-pageId 索引管理相关变量和逻辑
  /**
   * 正向索引：按「当前」page 关页 / 全删
   * pageId 换绑后旧 PageKey 不再包含该 session
   */
  private pageSessionMap = new Map<PageKey, Map<DeleteSessionsAISourceType, Set<string>>>()
  /**
   * 反向索引：按 sessionId O(1) 定位；换绑时只改 pageId 并搬动正向索引
   */
  private sessionOwnerMap = new Map<string, SessionOwner>()

  /** 将 session 写入 pageSessionMap 正向索引 */
  private addToPageSessionMap(owner: SessionOwner, sessionId: string) {
    const pageKey = makePageKey(owner.route, owner.pageId)
    let sourceMap = this.pageSessionMap.get(pageKey)
    if (!sourceMap) {
      sourceMap = new Map()
      this.pageSessionMap.set(pageKey, sourceMap)
    }
    let sessionSet = sourceMap.get(owner.source)
    if (!sessionSet) {
      sessionSet = new Set()
      sourceMap.set(owner.source, sessionSet)
    }
    sessionSet.add(sessionId)
  }

  /** 从 pageSessionMap 正向索引摘除；空 Set/Map 则清理 */
  private removeFromPageSessionMap(owner: SessionOwner, sessionId: string) {
    const pageKey = makePageKey(owner.route, owner.pageId)
    const sourceMap = this.pageSessionMap.get(pageKey)
    if (!sourceMap) return

    const sessionSet = sourceMap.get(owner.source)
    if (!sessionSet) return

    sessionSet.delete(sessionId)
    if (sessionSet.size === 0) {
      sourceMap.delete(owner.source)
    }
    if (sourceMap.size === 0) {
      this.pageSessionMap.delete(pageKey)
    }
  }

  /**
   * session 会话建立时注册归属索引，并标识当前会话已建立连接
   *
   * - route / source 建立后不可变
   * - 若 session 已存在且仅 pageId 不同，走 rebind 而非重复注册
   */
  private registerSessionChannel(
    sessionId: string,
    owner: { route: YakitRouteType; pageId: string; source?: DeleteSessionsAISourceType },
  ) {
    this.draftPageIds.delete(sessionId)
    const source: DeleteSessionsAISourceType = owner.source || 'ai'
    const existing = this.sessionOwnerMap.get(sessionId)

    if (existing) {
      // 禁止改 route / source
      // 但是session已经存在，直接启动即可，不需要rebind
      if (existing.route !== owner.route || existing.source !== source) {
        console.error(`[ChatMultiSessionController] registerSessionChannel: session 已存在且 route/source 不可变`, {
          sessionId,
          existing,
          next: { route: owner.route, pageId: owner.pageId, source },
        })
        this.readyChannels.add(sessionId)
        return
      }
      // 仅 pageId 不同 → rebind
      if (existing.pageId !== owner.pageId) {
        this.rebindSessionPageId(sessionId, owner.pageId)
      }
      this.readyChannels.add(sessionId)
      return
    }

    const sessionOwner: SessionOwner = {
      route: owner.route,
      source,
      pageId: owner.pageId,
    }
    this.sessionOwnerMap.set(sessionId, sessionOwner)
    this.addToPageSessionMap(sessionOwner, sessionId)
    this.readyChannels.add(sessionId)
  }

  /**
   * 解析 deleteSessions 目标 id。
   * - deleteAll：全部索引中的 session
   * - sessionIds 非空：用传入集合
   * - 否则必须带非空 source：这些 source 下全部（跨 route / page）
   * - 非法（空 id 且无 source 且非 deleteAll）：返回 null
   */
  private resolveDeleteSessionIds(params: DeleteSessionsParams): string[] | null {
    const { sessionIds, source, deleteAll } = params
    if (deleteAll) return [...this.sessionOwnerMap.keys()]
    if (sessionIds?.length) return [...sessionIds]
    if (source?.length) {
      const sourceSet = new Set(source)
      const ids: string[] = []
      for (const [sessionId, owner] of this.sessionOwnerMap) {
        if (sourceSet.has(owner.source)) ids.push(sessionId)
      }
      return ids
    }
    console.error('[ChatMultiSessionController] deleteSessions: invalid params', params)
    return null
  }

  /** 该 PageKey 下所有 source 的 session 并集 */
  private resolvePageSessionIds(route: YakitRouteType, pageId: string): string[] {
    const sourceMap = this.pageSessionMap.get(makePageKey(route, pageId))
    if (!sourceMap) return []
    const ids: string[] = []
    for (const sessionSet of sourceMap.values()) {
      for (const id of sessionSet) {
        ids.push(id)
      }
    }
    return ids
  }

  /**
   * 按 source + route 查询当前索引中的 sessionId 集合（跨该 route 下所有 pageId）
   */
  public getSessionIdsBySourceAndRoute(source: DeleteSessionsAISourceType, route: YakitRouteType): string[] {
    const ids: string[] = []
    for (const [sessionId, owner] of this.sessionOwnerMap) {
      if (owner.source === source && owner.route === route) {
        ids.push(sessionId)
      }
    }
    return ids
  }

  /** 从传入的 sessionId 集合中筛出 store.execute === true 的会话 */
  public filterExecutingSessionIds(sessionIds: string[]): string[] {
    return sessionIds.filter((sessionId) => this.getSessionExecute(sessionId))
  }

  /** 只读查询已登记会话或 pending（含失败待重试）的归属，不创建会话数据。 */
  public getSessionPageId(sessionId: string, route?: YakitRouteType): string | undefined {
    const owner = this.sessionOwnerMap.get(sessionId)
    if (owner) return !route || owner.route === route ? owner.pageId : undefined
    for (const connection of this.connectionsByToken.values()) {
      if (
        !connection.registered &&
        connection.sessionId === sessionId &&
        (!route || connection.input.route === route)
      ) {
        return connection.input.pageId
      }
    }
    return undefined
  }

  /**
   * 只读查询 session 是否在执行中；无内存池时返回 false，不会 ensureSession 造空池
   */
  public getSessionExecute(sessionId: string): boolean {
    return this.storePool.get(sessionId)?.getState().execute === true
  }

  /** 进行中会话并发上限：未登录 2、已登录 5 */
  public getMaxExecutingSessions(): number {
    return useStore.getState().userInfo.isLogin
      ? ChatMultiSessionController.MAX_EXECUTING_SESSIONS_LOGGED_IN
      : ChatMultiSessionController.MAX_EXECUTING_SESSIONS_LOGGED_OUT
  }

  /** 会话是否正在执行（提问等待回复 / 任务进行中 / 带首问的建连中）；纯打开历史不算 */
  public isSessionWorking(sessionId: string): boolean {
    const store = this.storePool.get(sessionId)
    if (!store) return false
    const state = store.getState()
    if (!state.execute) return false
    return (
      state.currentChatStatus.status === AITaskStatus.inProgress ||
      state.pendingReply ||
      !!(state.initLoading && this.metaPool.get(sessionId)?.createChatQuestion)
    )
  }

  /** 尚未就绪的新建首问也占用并发名额，绑定后由正式会话接管计数。 */
  private isPendingConnectionWorking(connection: SessionConnection): boolean {
    const { lifecycle, createChatQuestion } = connection.data.meta
    return !connection.registered && lifecycle.current && !lifecycle.closing && !!createChatQuestion
  }

  public getWorkingSessionCount(): number {
    let count = 0
    for (const id of this.readyChannels) {
      if (this.isSessionWorking(id)) count++
    }
    for (const connection of this.connectionsByToken.values()) {
      if (this.isPendingConnectionWorking(connection)) count++
    }
    return count
  }

  /** 该页是否还有进行中的会话（关页前用来决定要不要确认） */
  public hasWorkingSessionOnPage(route: YakitRouteType, pageId: string) {
    return (
      this.resolvePageSessionIds(route, pageId).some((sessionId) => this.isSessionWorking(sessionId)) ||
      [...this.connectionsByToken.values()].some(
        (connection) =>
          connection.input.route === route &&
          connection.input.pageId === pageId &&
          this.isPendingConnectionWorking(connection),
      )
    )
  }

  /** 本会话已在执行中可继续；否则按项目内正在执行的会话数判断。notify 为 true 时超限提示 */
  public canStartExecutingSession(sessionId?: string, notify = false): boolean {
    if (sessionId && this.isSessionWorking(sessionId)) return true
    const ok = this.getWorkingSessionCount() < this.getMaxExecutingSessions()
    if (!ok && notify) {
      const isLogin = useStore.getState().userInfo.isLogin
      if (isLogin) {
        yakitNotify(
          'warning',
          tAgent('AIChatLoading.executingSessionsLimitLoggedIn', { count: this.getMaxExecutingSessions() }),
        )
      } else {
        yakitNotify('warning', {
          message: createElement(
            'span',
            null,
            tAgent('AIChatLoading.executingSessionsLimitLoggedOutPrefix'),
            createElement(
              'span',
              {
                style: { color: 'var(--Colors-Use-Main-Primary)', cursor: 'pointer' },
                onClick: (e: { stopPropagation?: () => void }) => {
                  e.stopPropagation?.()
                  emiter.emit('onOpenLogin', '')
                },
              },
              tAgent('AIChatLoading.executingSessionsLimitLogin'),
            ),
            tAgent('AIChatLoading.executingSessionsLimitLoggedOutSuffix'),
          ),
        })
      }
    }
    return ok
  }

  /**
   * 同 route 下换绑 pageId：更新 sessionOwnerMap.pageId，从旧 PageKey 摘除、写入新 PageKey
   * route / source 不变；newPageId 与旧相同或 session 已 dispose 则 no-op
   */
  public rebindSessionPageId(sessionId: string, newPageId: string) {
    const owner = this.sessionOwnerMap.get(sessionId)
    if (!owner || owner.pageId === newPageId) return

    this.removeFromPageSessionMap(owner, sessionId)
    owner.pageId = newPageId
    this.addToPageSessionMap(owner, sessionId)
  }
  // #endregion

  /** 存放已建立连接的会话session集合 */
  private readyChannels = new Set<string>()
  /** 会话是否仍占坑（已 start 且尚未 end，含 cancel 等待 end 的窗口） */
  public isSessionReady(sessionId: string) {
    return this.readyChannels.has(sessionId)
  }

  /** 关页后的收尾窗口：连接还在，但已经在停，不能再当成一次新的建立 */
  public isSessionClosing(sessionId: string) {
    return !!this.metaPool.get(sessionId)?.lifecycle.closing || this.pendingDisposeSessions.has(sessionId)
  }

  /** 等这次收尾结束。已经停完则立刻返回。 */
  public whenSessionClosed(sessionId: string): Promise<void> {
    if (!this.isSessionReady(sessionId) && !this.isSessionClosing(sessionId)) return Promise.resolve()
    const ending = this.metaPool.get(sessionId)?.lifecycle.ending
    if (ending)
      return ending.then(
        () => undefined,
        () => undefined,
      )
    return this.waitSessionEnd(sessionId)
  }
  /**
   * 待卸池的 session：forceClose 后保留监听与业务池，等 end / 兜底超时再 teardown
   * value 为 dispose 时的 deletePersist 标记
   */
  private pendingDisposeSessions = new Map<string, boolean>()
  /** 删除事务进行中时禁止目标 id / source 新建联，避免扫尾误删新连接缓存。 */
  private pendingDeletes = new Set<DeleteSessionsParams>()

  /** 会话配置始终使用前端 KB 单位。 */
  private requestPool = new Map<string, AIStartParams>()
  /** 按会话 ID 保存内存 store，欢迎页可以在首次连接前初始化。 */
  public readonly sessionStores = createStore(() => new Map<string, ReturnType<typeof createChatStore>>())
  /** 渲染期只改了当前 Map，提交后再换成新 Map 通知订阅者。 */
  private sessionStoresNotifyDeferred = false
  private get storePool() {
    return this.sessionStores.getState()
  }
  private rawDataPool = new Map<string, AIAgentChatData>()
  private metaPool = new Map<string, AIAgentChatMetaData>()

  /** 只读取已登记的会话，不在渲染过程中创建 store。 */
  public getSession(sessionId: string) {
    if (!sessionId || !this.storePool.has(sessionId)) return
    return {
      request: this.requestPool.get(sessionId)!,
      store: this.storePool.get(sessionId)!,
      rawData: this.rawDataPool.get(sessionId)!,
      meta: this.metaPool.get(sessionId)!,
    }
  }

  /** 获取对应会话的所有数据集。deferNotify 用于渲染期，避免同步通知订阅者打断当前渲染。 */
  public ensureSession(sessionId: string, deferNotify = false) {
    if (!this.storePool.has(sessionId)) {
      this.registerSessionData(
        sessionId,
        this.createSessionData(() => sessionId),
        deferNotify,
      )
    }
    return {
      request: this.requestPool.get(sessionId)!,
      store: this.storePool.get(sessionId)!,
      rawData: this.rawDataPool.get(sessionId)!,
      meta: this.metaPool.get(sessionId)!,
    }
  }

  /** 提交渲染期登记的会话，通知工作空间等订阅者。 */
  public flushDeferredSessionStores() {
    if (!this.sessionStoresNotifyDeferred) return
    this.sessionStoresNotifyDeferred = false
    this.sessionStores.setState(new Map(this.storePool), true)
  }

  public updateDraftMaterials<K extends keyof AIDraftMaterials>(
    sessionId: string,
    category: K,
    items: AIDraftMaterials[K],
  ) {
    const { rawData, store } = this.ensureSession(sessionId)
    rawData.draftMaterials[category] = items
    store.getState().updateStateCount('draftMaterialsUpdate')
  }
  /**
   * 更新指定会话的配置参数
   *
   * Source 由会话启动参数确定
   */
  public updateSessionConfig(sessionId: string, config: Partial<Omit<AIStartParams, 'Source'>>) {
    const { request } = this.ensureSession(sessionId)
    const { Source: _omit, ...rest } = config as Partial<AIStartParams>
    delete request.TimelineContentSizeLimit
    delete request.RuntimeContextSizeLimit
    Object.assign(request, omitLegacyAIContextLimits(cloneDeep(rest)))
  }

  private activeShowSession: string = ''
  /** 设置当前展示的会话 Session */
  public setActiveShowSession(sessionId: string) {
    this.activeShowSession = sessionId
  }
  /** 判断指定会话是否当前正在展示 */
  public isActiveShowSession(sessionId: string) {
    return this.activeShowSession === sessionId
  }

  // #region IndexedDB 持久化门面（读失败兜底，写失败记录并由收尾反馈）
  /**
   * sessionRender 写串行链：同一 session 的渲染树写排队执行。
   * 作用有二：
   *  1. 保证历史恢复快照与随后的流式 flush 按入队顺序提交
   *  2. teardownDisposedSession 删除 IDB 前 drainRenderWrites 排干在飞写，
   *     避免 delete 后迟到的 put 又写回孤儿行
   */
  private renderWriteChains = new Map<string, Promise<unknown>>()
  /** 同一会话的树写入串行执行，任务 Promise 覆盖完整 IDB 事务。 */
  private enqueueRenderWrite(sessionId: string, task: () => Promise<unknown>): Promise<unknown> {
    const next = (this.renderWriteChains.get(sessionId) || Promise.resolve()).then(task, task)
    this.renderWriteChains.set(sessionId, next)
    next.finally(() => {
      if (this.renderWriteChains.get(sessionId) === next) {
        this.renderWriteChains.delete(sessionId)
      }
    })
    return next
  }
  /** 等待当前树写队列；调用方先停止旧任务追加写入 */
  private drainRenderWrites(sessionId: string): Promise<unknown> {
    return this.renderWriteChains.get(sessionId)?.catch(() => {}) || Promise.resolve()
  }

  /** 从 sessionOwnerMap 取 source，兜底 'ai' */
  private resolvePersistSource(sessionId: string): DeleteSessionsAISourceType {
    return this.sessionOwnerMap.get(sessionId)?.source || AISourceEnum.aiAgent
  }

  /** 保存会话渲染树(element)和grpcOffset */
  private persistSetSessionRender(
    sessionId: string,
    content: SessionRenderContent,
    grpcOffset?: number,
  ): Promise<unknown> {
    const lifecycle = this.metaPool.get(sessionId)?.lifecycle
    if (!lifecycle?.current || !lifecycle.writable || this.pendingDisposeSessions.get(sessionId) === true) {
      return Promise.resolve()
    }
    // 入队时捕获 source / offset 和连接身份，不能在旧任务执行时读取新连接。
    const offset = grpcOffset ?? this.rawDataPool.get(sessionId)?.grpcOffset ?? 0
    const source = this.resolvePersistSource(sessionId)
    return this.enqueueRenderWrite(sessionId, async () => {
      if (!lifecycle.current) return
      try {
        await aiChatPersistStore.setSessionRender(sessionId, source, content, offset)
      } catch (error) {
        lifecycle.error ??= error
        console.error('AI session render write failed', error)
      }
    })
  }

  /** 按 token 列表批量获取会话消息内容 */
  public async persistGetSessionContents(sessionId: string, tokens: string[]) {
    try {
      const lifecycle = this.metaPool.get(sessionId)?.lifecycle
      const rows = await aiChatPersistStore.getSessionContents(sessionId, tokens)
      return lifecycle?.current ? rows : []
    } catch {
      return []
    }
  }

  /** 按 token 列表批量获取会话参考资料（按落库时间正序） */
  public async getSessionReferenceMaterials(sessionId: string, tokens: string[]) {
    try {
      const lifecycle = this.metaPool.get(sessionId)?.lifecycle
      const rows = await aiChatPersistStore.getSessionReferences(sessionId, tokens)
      return lifecycle?.current ? rows : []
    } catch {
      return []
    }
  }

  /** 按来源清理缓存；将事务失败交给删除流程处理，不能误报删除成功。 */
  public persistDeleteBySource(source: DeleteSessionsAISourceType) {
    return aiChatPersistStore.deletePersistBySource(source)
  }

  /** 清空三表缓存，等待事务提交。 */
  public persistDeleteAll() {
    clearAllUIDrafts()
    return aiChatPersistStore.deleteAllPersist()
  }

  /** 仅删除内存 contents 中的条目，不删渲染树 / IDB。未传 tokens 或空数组则清空该 session 全部 contents。池不存在时 no-op（不 ensureSession）。 */
  public removeContentsFromMemory(sessionId: string, tokens?: string[]) {
    const rawData = this.rawDataPool.get(sessionId)
    if (!rawData) return
    if (!tokens || tokens.length === 0) {
      rawData.contents.clear()
      return
    }
    for (const token of tokens) {
      rawData.contents.delete(token)
    }
  }
  // #endregion

  // #region 渲染树-element debounce 落库 IDB
  /** 渲染树(element相关数据) debounce 定时器 */
  private renderPersistTimers = new Map<string, ReturnType<typeof setTimeout>>()

  /** 取消该 session 的渲染树 debounce（不写 IDB） */
  private clearSessionRenderPersistTimer(sessionId: string) {
    const timer = this.renderPersistTimers.get(sessionId)
    if (timer) {
      clearTimeout(timer)
      this.renderPersistTimers.delete(sessionId)
    }
  }

  /** chatStore.dispatchStreamingNode触发后防抖3s，无新变更再写入 sessionRender */
  private markSessionRenderDirty(sessionId: string) {
    // 已进入卸池流程：禁止再入内存，避免覆盖 dispose 时已 flush 的 IDB
    const lifecycle = this.metaPool.get(sessionId)?.lifecycle
    if (!lifecycle?.current || !lifecycle.writable || this.pendingDisposeSessions.has(sessionId)) return

    this.clearSessionRenderPersistTimer(sessionId)
    const timer = setTimeout(() => {
      // 到期后统一走 flush：摘 timer、清 dirty、写 IDB（外部强制 flush 也走同一套）
      if (lifecycle.current) void this.flushSessionRender(sessionId)
    }, ChatMultiSessionController.RENDER_PERSIST_DEBOUNCE_MS)
    this.renderPersistTimers.set(sessionId, timer)
  }

  /** 立即刷写渲染树快照并清除 dirty/timer */
  private flushSessionRender(sessionId: string) {
    this.clearSessionRenderPersistTimer(sessionId)

    const store = this.storePool.get(sessionId)
    const rawData = this.rawDataPool.get(sessionId)
    if (!store || !rawData) return Promise.resolve()
    const state = store.getState()
    const content: SessionRenderContent = {
      items: { ...state.items },
      groups: { ...state.groups },
      tasks: { ...state.tasks },
      chatElements: [...state.chatElements],
    }
    return this.persistSetSessionRender(sessionId, content, rawData.grpcOffset)
  }
  // #endregion

  /**
   * 建联统一进入恢复态，首批 gRPC 历史及其持久化完成后再结束 loading。
   */
  private sessionRestoreLoading = new Set<string>()

  /**
   * cancel 后等待 session-end 的兜底定时器：超时则手动走 handleSessionEnd（摘监听 + 收尾）
   * 避免 end 丢失导致监听泄漏 / onEnd 永不触发
   */
  private sessionEndFallbackTimers = new Map<string, ReturnType<typeof setTimeout>>()
  /** 等待 session-end 的调用方；同一会话可被多个流程同时等待 */
  private sessionEndWaiters = new Map<string, Set<(error?: unknown) => void>>()

  /** 唤醒等待指定 session-end 的所有调用方 */
  private resolveSessionEndWaiters(sessionId: string, error?: unknown) {
    const waiters = this.sessionEndWaiters.get(sessionId)
    if (!waiters) return
    this.sessionEndWaiters.delete(sessionId)
    waiters.forEach((settle) => settle(error))
  }

  /** 等待指定 session 的 end / dispose teardown 完成 */
  private waitSessionEnd(sessionId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      let waiters = this.sessionEndWaiters.get(sessionId)
      if (!waiters) {
        waiters = new Set()
        this.sessionEndWaiters.set(sessionId, waiters)
      }
      waiters.add((error) => (error ? reject(error) : resolve()))
    })
  }

  /** 取消已有的 session-end 兜底定时器 */
  private clearSessionEndFallback(sessionId: string) {
    const timer = this.sessionEndFallbackTimers.get(sessionId)
    if (!timer) return
    clearTimeout(timer)
    this.sessionEndFallbackTimers.delete(sessionId)
  }

  /**
   * 建联准备：旧写入结束 → 三表检查清理 → 清空旧内存 → 开启新写入。
   * 检查清理复用 deleteSessionPersist 的同事务查键/删除，不另做有竞态的存在性查询。
   */
  private async prepareSessionPersistBeforeStart(sessionId: string, meta: AIAgentChatMetaData) {
    const { lifecycle } = meta
    await Promise.all([this.drainRenderWrites(sessionId), drainSessionContentWrites(sessionId)])
    if (!lifecycle.current || lifecycle.closing) return
    await aiChatPersistStore.deleteSessionPersist(sessionId)
    if (!lifecycle.current || lifecycle.closing) return

    const { store, rawData } = this.ensureSession(sessionId)
    const draftMaterials = rawData.draftMaterials
    clearModelContextSaveTimer(rawData.modelContext.pending)
    Object.assign(rawData, genAIAgentChatData(rawData.modelContext.generation + 1), { draftMaterials })
    // 保留 store 实例与 action；只重置状态，避免已有 React 订阅失效。
    store.reset()
    store.getState().updateState({ execute: true, initLoading: true })
    store.getState().updateCurrentLoadingTitle({ casualTitle: tAgent('AIChatLoading.loadingHistory') })
    lifecycle.writable = true

    // 首问先显示，只有历史首批恢复完才发送；临时问题不能在清库前落盘。
    const question = meta.createChatQuestion
    if (question) {
      const id = question.AttachedResourceInfo?.find(
        (item) => item.Type === AttachedResourceTypeEnum.USER_FREE_INPUT_UUID,
      )?.Value
      if (typeof id === 'string' && id) {
        this.pushDataToSession(sessionId, {
          id,
          chatType: 'reAct',
          type: AIChatQSDataTypeEnum.QUESTION,
          Timestamp: moment().unix(),
          data: question.FreeInput || '',
          AIService: '',
          AIModelName: '',
          extraValue: { showQS: question.FreeInput || '' },
        })
      }
    }
  }

  /**
   * TODO: 消费方案待定，方法及相关字段暂时注释，确定方案后同步恢复专属测试。
   * 建联前统一加载规划和子 Agent 历史，分别按类型和 NodeId 查询，避免 OR 条件跨会话取数。
   * 两个请求共用 5 秒等待期限，各自失败或超时按空结果处理，不阻塞后续建联。
   * 只消费期限内完成的结果，超时后的 IPC 响应不会再修改 meta。
   */
  // private async loadSessionHistoryBeforeStart(sessionId: string, meta: AIAgentChatMetaData) {
  //   const { lifecycle } = meta
  //   if (!lifecycle.current || lifecycle.closing) return
  //   /** 两个并行请求共用一个截止定时器，全部提前结束时立即清理。 */
  //   let timeoutId!: ReturnType<typeof setTimeout>
  //   const timeout = new Promise<undefined>((resolve) => {
  //     timeoutId = setTimeout(() => resolve(undefined), 5000)
  //   })
  //   const queries = [
  //     grpcQueryAIEvent(
  //       {
  //         Filter: { SessionID: sessionId, EventType: ['start_plan_and_execution'] },
  //         Pagination: { Page: 1, Limit: -1, OrderBy: 'id', Order: 'asc' },
  //       },
  //       true,
  //     ),
  //     grpcQueryAIEvent(
  //       {
  //         Filter: { SessionID: sessionId, EventType: ['structured'], NodeId: ['react_task_created'] },
  //         Pagination: { Page: 1, Limit: -1, OrderBy: 'id', Order: 'asc' },
  //       },
  //       true,
  //     ),
  //   ]
  //   const [plans, tasks] = await Promise.all(
  //     queries.map((query) => Promise.race([query.catch(() => undefined), timeout])),
  //   ).finally(() => clearTimeout(timeoutId))
  //   if (!lifecycle.current || lifecycle.closing) return

  //   for (const event of [...(plans?.Events || []), ...(tasks?.Events || [])]) {
  //     try {
  //       const content = JSON.parse(Uint8ArrayToString(event.Content) || '')
  //       if (!content || typeof content !== 'object') continue
  //       if (event.Type === 'start_plan_and_execution') {
  //         const info = content as AIAgentGrpcApi.AIStartPlanAndExecution
  //         meta.planExecutionHistoryEvents.push(info)
  //       } else if (event.Type === 'structured' && event.NodeId === 'react_task_created') {
  //         const info = content as AIAgentGrpcApi.CasualCreated
  //         if (info.react_task_is_sub_agent !== true) continue
  //         meta.subAgentHistoryEvents.push(info)
  //       }
  //     } catch {
  //       // 单条历史内容损坏时跳过，其他有效历史仍可用于恢复。
  //     }
  //   }
  // }

  /**
   * 新建：先显示 pending 首问，握手成功后登记并发送。
   * 重连：使用已有 ID，清理本地缓存并完成首批历史恢复后再发送。
   * 同步返回本轮 streamToken；参数无效、删除中或重复连接时返回 false。
   */
  public handleStartSession(requestParams: AIChatIPCStartParams, cb?: StartCallbacks): string | false {
    const { params, route, pageId, localSource, kind } = requestParams
    // 由 kind 明确区分新旧会话，避免配置中残留的 ID 将新建误判为重连。
    const sessionId = requestParams.sessionId.trim()
    if (!sessionId) return false
    // 同一个新建请求的身份在握手前也已知，禁止历史恢复抢占或重复创建。
    const pending = [...this.connectionsByToken.values()].find(
      (item) => !item.registered && item.sessionId === sessionId,
    )
    if (pending) return false
    if (kind === 'new' && this.sessionOwnerMap.has(sessionId)) return false
    const source = localSource ?? params.Params?.Source ?? AISourceEnum.aiAgent
    if (
      [...this.pendingDeletes].some(
        (item) =>
          item.deleteAll ||
          (item.sessionIds?.length
            ? !!sessionId && item.sessionIds.includes(sessionId)
            : item.source?.includes(source)),
      )
    ) {
      yakitNotify('warning', tAgent('ChatSessionNotify.cacheDeleting'))
      return false
    }
    if (sessionId && this.readyChannels.has(sessionId)) {
      if (this.isSessionClosing(sessionId)) return false
      if (pageId) this.rebindSessionPageId(sessionId, pageId)
      return this.tokenBySessionId.get(sessionId) || false
    }
    // 打开历史（空提问）不拦；有提问的新建受并发上限约束。
    if ((params.Params?.UserQuery || '').trim() && !this.canStartExecutingSession(sessionId, true)) {
      return false
    }
    // 每一轮连接都有独立 token；历史重连保留业务 ID，但不复用旧 IPC 通道。
    const token = uuidv4()
    // 欢迎页提前准备的数据直接复用，其他新入口保留握手后的登记流程。
    const data =
      kind === 'resume' || this.storePool.has(sessionId)
        ? this.ensureSession(sessionId)
        : this.createSessionData(() => (connection?.registered ? sessionId : undefined))
    if (kind === 'new') {
      const { rawData } = data
      const generation = rawData.modelContext.generation + 1
      clearModelContextSaveTimer(rawData.modelContext.pending)
      if (data.meta.lifecycle.current) {
        rawData.modelContext = { status: 'idle', generation }
      } else {
        Object.assign(rawData, genAIAgentChatData(generation), { draftMaterials: rawData.draftMaterials })
        data.store.reset()
        data.meta = genAIAgentChatMetaData()
        this.metaPool.set(sessionId, data.meta)
      }
    } else {
      // 重连复用 store、替换生命周期，让旧回调和未提交的旧写入失效。
      data.meta.lifecycle.current = false
      this.closeSessionTimers(data.meta)
      this.clearSessionRenderPersistTimer(sessionId)
      clearThoughtDurationCache(sessionId)
      data.meta = genAIAgentChatMetaData()
      this.metaPool.set(sessionId, data.meta)
      this.registerSessionChannel(sessionId, { route, pageId, source })
      this.tokenBySessionId.set(sessionId, token)
      this.sessionRestoreLoading.add(sessionId)
      this.setActiveShowSession(sessionId)
    }
    // 清理本次启动参数，避免修改调用方保留的重试入参。
    const { Params: startConfig, ...startEvent } = cloneDeep(params)
    const startSessionParams = omitLegacyAIContextLimits(startConfig ?? {})
    const requestedWorkspace = Object.prototype.hasOwnProperty.call(startSessionParams, 'WorkSpaceId')
    const requestedWorkSpaceId = Number(startSessionParams.WorkSpaceId)
    const currentWorkSpaceId = Number(getCurrentWorkspace()?.id)
    const workSpaceId =
      startSessionParams.AgentMode === 'coding'
        ? Number(startSessionParams.CodingWorkspaceID || startSessionParams.WorkSpaceId)
        : requestedWorkspace
          ? requestedWorkSpaceId
          : currentWorkSpaceId
    const bindWorkspace =
      kind === 'new' &&
      isAIAgentWorkspaceSource(startSessionParams.Source) &&
      Number.isInteger(workSpaceId) &&
      workSpaceId > 0
    if (kind === 'new' && !bindWorkspace) delete startSessionParams.WorkSpaceId
    const startParams = {
      ...startEvent,
      IsStart: true,
      Params: {
        ...startSessionParams,
        TimelineSessionID: sessionId,
        // 只在 AI Agent 本地新建时绑定工作空间：优先首次提交已写入的 ID，重连沿用会话已有绑定。
        ...(bindWorkspace ? { WorkSpaceId: workSpaceId } : {}),
      },
    }
    if (kind === 'new') {
      // 新建使用前端的新 ID，不继承历史缓存配置。
      startParams.Params.Attach = false
      startParams.Params.PreferSessionCachedConfig = false
    }
    delete data.request.TimelineContentSizeLimit
    delete data.request.RuntimeContextSizeLimit
    Object.assign(data.request, startParams.Params)
    data.meta.lifecycle.writable = false
    data.meta.createChatQuestion = this.makeFirstQuestion(startParams)
    data.meta.onLinkSuccess = cb?.onLinkSuccess
    data.store.getState().updateState({
      execute: true,
      initLoading: kind === 'resume',
      pendingReply: !!data.meta.createChatQuestion,
    })
    const connection: SessionConnection = {
      registered: kind === 'resume',
      token,
      sessionId,
      // 图片目录按协议 Source 映射；localSource 仅用于本地归属索引。
      imageStoreKey: getImageStoreKeyByAISource(startParams.Params.Source || AISourceEnum.aiAgent),
      input: requestParams,
      data,
      callbacks: cb,
      buffered: [],
      confirmed: false,
    }
    this.connectionsByToken.set(token, connection)
    if (kind === 'new') {
      // 同步发布首问及连接中状态，握手成功后再登记到正式会话池。
      this.showFirstQuestion(data)
      data.store.getState().updateCurrentLoadingTitle({ casualTitle: tAgent('AIChatLoading.connectingSession') })
      if (startParams.Params.AgentMode === 'coding' && startParams.Params.CodingCreateWorktree) {
        this.updateWorktreeProgress(connection, { stage: 'queued', base_ref: startParams.Params.CodingWorktreeBaseRef })
      }
      cb?.onPendingChange?.({
        streamToken: token,
        data,
        status: 'connecting',
      })
    }
    cb?.onLinkStart?.(token)
    const { lifecycle } = data.meta
    // 只有历史重连需要等待旧写队列并清库；新会话没有本地历史可清理。
    lifecycle.preparation = (
      kind === 'resume' ? this.prepareSessionPersistBeforeStart(sessionId, data.meta) : Promise.resolve()
    )
      .then(() => {
        if (!lifecycle.current || lifecycle.closing) return
        return this.startConnection(connection, startParams)
      })
      .catch((error) => this.failConnection(connection, error))
    return token
  }

  /** 初始化失败停止连接并释放占位，保留可见问题供用户重试。 */
  private failSessionStart(sessionId: string, error: unknown) {
    const message = tAgent('ChatSessionNotify.initFailed', { error: formatNotifyError(error) })
    yakitNotify('error', message)
    notifyAISystemFromChat('error', {
      store: this.storePool.get(sessionId),
      rawData: this.rawDataPool.get(sessionId),
      request: this.requestPool.get(sessionId),
      sessionId,
      body: message,
    })
    this.finishSessionRestoreLoading(sessionId)
    this.storePool.get(sessionId)?.getState().updateState({ initLoading: false, grpcLoadMoreLoading: false })
    this.forceCloseSession({ sessionIds: [sessionId] })
  }

  /** 主动向grpc发送请求；达并发上限时返回 false，不改动当前会话内容 */
  public handleSendMessage(payload: AIChatSendParams): boolean {
    try {
      const { token, type, params, optionValue } = payload
      // 只读同步查询（如弹窗打开时拉取用量）没有用户输入，守卫拦截时不应弹出面向发送操作的警告
      const readonlySyncQuery = !!params.IsSyncMessage && isReadonlySyncQuery(params.SyncType)
      if (!this.readyChannels.has(token)) {
        if (!this.isActiveShowSession(token) || readonlySyncQuery) return false
        yakitNotify('warning', tAgent('ChatSessionNotify.sessionMissing'))
        return false
      }

      const { store, rawData, meta } = this.ensureSession(token)

      const isReviewHotpatch =
        params.IsConfigHotpatch &&
        (params.HotpatchType === AIInputEventHotPatchTypeEnum.HotPatchType_AgreePolicy ||
          params.HotpatchType === AIInputEventHotPatchTypeEnum.HotPatchType_RiskControlScore)
      if (isReviewHotpatch) {
        const streamToken = this.tokenBySessionId.get(token)
        if (!streamToken || !this.connectionsByToken.get(streamToken)?.confirmed) return false
      }

      // 向上加载历史（recovery_history）进行中时禁止发送消息，避免与 gRPC 查询并发导致后端表死锁
      // 运行中的审核策略保留最新值，查询结束后补发；其他同步/热更新静默拒绝。
      if (meta.lifecycle.closing || store.getState().initLoading || store.getState().grpcLoadMoreLoading) {
        if (!meta.lifecycle.closing && store.getState().execute && isReviewHotpatch) {
          this.deferReviewPolicy(payload)
          return true
        }
        if (!params.IsSyncMessage && !params.IsConfigHotpatch) {
          yakitNotify('warning', tAgent('ChatSessionNotify.historyLoading'))
        }
        return false
      }

      if (params.IsFreeInput) {
        const { currentChatStatus } = store.getState()
        // 如果问题的状态不是进行中，则属于空闲状态
        const isCasualIdle = currentChatStatus.status !== AITaskStatus.inProgress

        if (isCasualIdle) {
          if (!this.canStartExecutingSession(token, true)) return false
          // 自由对话没有问题进行中时，才改变loading的title
          store.getState().updateState({
            pendingReply: true,
            currentLoadingTitle: { casualTitle: tAgent('AIChatLoading.waitingReply'), planTitle: '' },
          })

          const chatID = uuidv4()
          const AttachedResourceInfos = params.AttachedResourceInfo || []
          AttachedResourceInfos.push({
            Key: AttachedResourceKeyEnum.CONTEXT_PROVIDER_KEY_DEFAULT,
            Type: AttachedResourceTypeEnum.USER_FREE_INPUT_UUID,
            Value: chatID,
          })
          params.AttachedResourceInfo = AttachedResourceInfos
          const questionnaire = isQuestionnaireSubmission(params.UserInteraction)
          const chatData: AIChatQSData = {
            id: chatID,
            chatType: 'reAct',
            type: AIChatQSDataTypeEnum.QUESTION,
            Timestamp: moment().unix(),
            data: params.FreeInput || '',
            AIService: '',
            AIModelName: '',
            extraValue: { showQS: params.FreeInput || '' },
            ...(questionnaire
              ? {
                  interactionMetadata: JSON.parse(params.UserInteraction || '{}'),
                }
              : {}),
          }
          rawData.contents.set(chatData.id, chatData)
          if (!questionnaire) {
            persistIndependentItem(token, chatData, meta.lifecycle)
            store.getState().dispatchStreamingNode({
              chatType: 'reAct',
              node: {
                token: chatData.id,
                kind: 'item',
                type: chatData.type,
              },
            })
          }
        }

        // 因为有用户问题发送，所以注册 获取问题队列轮询器
        if (!meta.queuePollingTimer) {
          meta.queuePollingEmptyCount = 0
          meta.queuePollingTimer = setInterval(() => {
            if (!meta.lifecycle.current || meta.lifecycle.closing) return
            this.requestMessage(token, {
              IsSyncMessage: true,
              SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_QUEUE_INFO,
            })
          }, 5000)
        }
      }

      // 记录发送请求里的syncId-标识开始处理中
      if (params.IsSyncMessage && params.SyncID) {
        meta.syncIDMap.set(params.SyncID, true)
        store.getState().updateStateCount('syncIDUpdate')
      }

      // 记录跳过子任务/取消任务操作（写入 skipSubtaskTaskIDs 表示对应按钮进入 loading）
      if (
        params.IsSyncMessage &&
        (params.SyncType === AIInputEventSyncTypeEnum.SYNC_TYPE_SKIP_SUBTASK_IN_PLAN ||
          params.SyncType === AIInputEventSyncTypeEnum.SYNC_TYPE_REACT_CANCEL_TASK) &&
        params.SyncJsonInput
      ) {
        try {
          let subTaskID = ''
          if (params.SyncType === AIInputEventSyncTypeEnum.SYNC_TYPE_SKIP_SUBTASK_IN_PLAN) {
            subTaskID = JSON.parse(params.SyncJsonInput)?.subtask_id
          } else if (params.SyncType === AIInputEventSyncTypeEnum.SYNC_TYPE_REACT_CANCEL_TASK) {
            subTaskID = JSON.parse(params.SyncJsonInput)?.task_id
          }
          if (subTaskID) {
            store.setState((state) => {
              if (state.skipSubtaskTaskIDs.includes(subTaskID)) return
              state.skipSubtaskTaskIDs = [...state.skipSubtaskTaskIDs, subTaskID]
            })
          }
        } catch (error) {}
      }

      switch (type) {
        case 'casual':
        case 'reAct':
          if (params.IsInteractiveMessage && params.InteractiveId) {
            const isExist = store.getState().currentReviewDetail.token === params.InteractiveId
            const review = rawData.contents.get(params.InteractiveId)
            if (!isExist || !review) {
              yakitNotify('error', tAgent('ChatSessionNotify.reviewMissing'))
              return false
            }

            switch (review.type) {
              case AIChatQSDataTypeEnum.TOOL_USE_REVIEW_REQUIRE:
                // 非执行任务组的tool_review，并且review模式不是yolo，才能展示到UI上供用户主动操作
                // 用户操作后，review结果不会展示到UI上，所以需要删除该review的所有数据
                rawData.contents.delete(review.id)
                store.getState().updateState({ currentReviewDetail: { token: '', renderNum: 0 } })
                break
              case AIChatQSDataTypeEnum.EXEC_AIFORGE_REVIEW_REQUIRE:
              case AIChatQSDataTypeEnum.REQUIRE_USER_INTERACTIVE:
                // review操作后移除review数据
                review.data.selected = params.InteractiveJSONInput
                review.data.optionValue = optionValue
                rawData.contents.delete(review.id)
                store.getState().updateState({ currentReviewDetail: { token: '', renderNum: 0 } })
                break
              default:
                break
            }
          }
          break
        case 'task':
          if (params.IsInteractiveMessage && params.InteractiveId) {
            const isExist = store.getState().currentReviewDetail.token === params.InteractiveId
            const review = rawData.contents.get(params.InteractiveId)
            if (!isExist || !review) {
              yakitNotify('error', tAgent('ChatSessionNotify.reviewMissing'))
              return false
            }

            store.getState().updateState({ currentReviewDetail: { token: '', renderNum: 0 } })
            switch (review.type) {
              case AIChatQSDataTypeEnum.TASK_DEFAULT_GROUP:
              case AIChatQSDataTypeEnum.TOOL_USE_REVIEW_REQUIRE:
                // 任务规划的task_review和tool_review会在自动执行continue操作，不会在UI上展示
                // 如果能进入该逻辑，说明有问题
                console.error(`未知错误[handleSendMessage]: ${JSON.stringify(payload)}`)
                break
              case AIChatQSDataTypeEnum.REQUIRE_USER_INTERACTIVE:
                // review操作后移除review数据
                review.data.selected = params.InteractiveJSONInput
                review.data.optionValue = optionValue
                rawData.contents.delete(review.id)
                store.getState().updateState({ currentReviewDetail: { token: '', renderNum: 0 } })
                break
              case AIChatQSDataTypeEnum.PLAN_REVIEW_REQUIRE:
                review.data.selected = params.InteractiveJSONInput
                review.data.optionValue = optionValue

                if (optionValue === 'continue') {
                  const tasks = review.data
                  const plans = genExecTasks(tasks.plans.root_task)
                  store.getState().updateState({
                    currentPlan: {
                      task_tree: cloneDeep(plans),
                      root_task_name: tasks.plans.root_task.name,
                    },
                  })
                }
                // 清空plan-review的异步拓展信息
                meta.currentPlanReviewExtraId = ''
                meta.planReviewExtraData.clear()
                rawData.contents.delete(review.id)
                store.getState().updateState({ currentReviewDetail: { token: '', renderNum: 0 } })
                break
              default:
                break
            }
          }
          break

        default:
          break
      }

      const sent = this.requestMessage(token, params, payload.onSendError)
      if (sent && params.IsInteractiveMessage && params.InteractiveId) {
        // 同一会话可能还有其他未读提问或完成提醒，只撤回本次提交的审批。
        dismissOSNotification({ sessionId: token, reviewId: params.InteractiveId })
      }
      return sent
    } catch (error) {
      console.error('handleSendMessage error', error)
      return false
    }
  }
  /** 向连接中的会话发送请求 */
  private requestMessage(sessionId: string, request: AIInputEvent, onSendError?: AIChatSendParams['onSendError']) {
    // console.log('requestMessage', sessionId, request)
    const lifecycle = this.metaPool.get(sessionId)?.lifecycle
    if (!lifecycle?.current || lifecycle.closing || !lifecycle.started) return false
    // 业务层始终传 SessionId，只有操作主进程流池时才转换为本轮 token。
    const outgoing = request.Params ? { ...request, Params: toServerAIStartParams(request.Params) } : request
    void ipcRenderer.invoke('send-ai-re-act', this.tokenBySessionId.get(sessionId), outgoing).catch((error) => {
      if (!lifecycle.current || lifecycle.closing) return
      if (onSendError) {
        onSendError(error)
        return
      }
      lifecycle.error ??= error
      this.handleSessionError(sessionId, error)
    })
    return true
  }

  /** 拉取更旧事件；仅可发送时开启 loading，返回是否发起请求，供列表释放前插标记。 */
  public requestRecoveryHistory(sessionId: string): boolean {
    const lifecycle = this.metaPool.get(sessionId)?.lifecycle
    // 关闭后仍可浏览已加载内容，但不能等待一个不会发出的历史请求。
    if (!lifecycle?.current || lifecycle.closing || !lifecycle.started) return false
    const { store, rawData } = this.ensureSession(sessionId)
    const grpcLoadMoreLoading = store.getState().grpcLoadMoreLoading
    if (grpcLoadMoreLoading) return false
    store.getState().updateState({ grpcLoadMoreLoading: true })
    this.requestMessage(sessionId, {
      IsSyncMessage: true,
      SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_RECOVERY_HISTORY,
      SyncJsonInput: JSON.stringify({
        start_id: rawData.grpcOffset,
        limit: ChatMultiSessionController.RECOVERY_HISTORY_LIMIT,
      }),
    })
    return true
  }

  /** timeline 历史单次拉取条数 */
  private static readonly TIMELINE_PAGE_LIMIT = 200

  /**
   * 拉取 timeline 历史（grpcQueryAIEvent 按 NodeId=timeline_item 过滤，BeforeId 游标分页）。
   * 拉回后 reverse 为时间正序，前插到 store.reActTimelines；更新 timelineBeforeId 游标。
   * @returns 是否还有更旧历史（Events.length === LIMIT）
   */
  public async loadTimelineHistory(sessionId: string, refresh = false): Promise<boolean> {
    const { rawData, store, meta } = this.ensureSession(sessionId)
    const previousTimeline = refresh
      ? {
          items: store.getState().reActTimelines,
          beforeId: rawData.timelineBeforeId,
          noMore: rawData.timelineNoMore,
        }
      : undefined
    // 置 loading（驱动 TimelineCard 的 YakitSpin）；与 finally 一致用 store.getState() 取最新
    store.getState().updateState({ timelinesLoading: true })
    if (refresh) {
      rawData.timelineBeforeId = 0
      rawData.timelineNoMore = false
      store.setState({ reActTimelines: [] })
    }
    try {
      const request: AIEventQueryRequest = {
        Filter: { SessionID: sessionId, NodeId: ['timeline_item'] },
        Pagination: {
          Page: 1,
          Limit: ChatMultiSessionController.TIMELINE_PAGE_LIMIT,
          OrderBy: 'created_at',
          Order: 'desc',
        },
      }
      if (rawData.timelineBeforeId > 0) {
        request.Pagination!.BeforeId = rawData.timelineBeforeId
      }
      const { Events, Total } = await grpcQueryAIEvent(request, true)
      if (!meta.lifecycle.current) return false
      if (Number(Total) === 0) {
        // 已到最旧，置尽头标记，避免 hasMoreTimeline 误判导致无限空查询
        rawData.timelineNoMore = true
        return false
      }

      // 更新游标为最后一条（最旧）的 ID
      rawData.timelineBeforeId = Number(Events[Events.length - 1].ID)
      // 解析为 TimelineItem，reverse 为时间正序（旧→新）
      const timelineItems: AIAgentGrpcApi.TimelineItem[] = Events.map((item) => {
        const ipcContent = Uint8ArrayToString(item.Content) || ''
        return JSON.parse(ipcContent) as AIAgentGrpcApi.TimelineItem
      }).reverse()
      // 前插合并去重：在 store set 回调里拿最新 state 合并，
      // 避免 await 期间实时流推入的新数据被 stale state 覆盖丢失
      store.getState().setReActTimelines(timelineItems)
      const hasMore = Events.length === ChatMultiSessionController.TIMELINE_PAGE_LIMIT
      // 没拉满一页说明已到尽头，置标记
      if (!hasMore) rawData.timelineNoMore = true
      return hasMore
    } catch {
      if (previousTimeline && meta.lifecycle.current) {
        rawData.timelineBeforeId = previousTimeline.beforeId
        rawData.timelineNoMore = previousTimeline.noMore
        store.getState().setReActTimelines(previousTimeline.items)
        yakitNotify('error', tAgent('AIRightPanel.timelineRefreshFailed'))
      }
      return false
    } finally {
      if (meta.lifecycle.current) store.getState().updateState({ timelinesLoading: false })
    }
  }

  /** 是否还有更旧 timeline 历史可加载（用 timelineNoMore 标记，避免无限空查询） */
  public hasMoreTimeline(sessionId: string): boolean {
    const { rawData } = this.ensureSession(sessionId)
    return !rawData.timelineNoMore
  }

  /**
   * 拉取文件系统历史（grpcQueryAIEvent 按 EventType=filesystem_pin_* 过滤，Limit=-1 全量）。
   * 按 path 去重合并到 store.grpcFolders。无分页。
   */
  public async loadFileSystemHistory(sessionId: string) {
    const { store, meta } = this.ensureSession(sessionId)
    try {
      const request: AIEventQueryRequest = {
        Filter: { SessionID: sessionId, EventType: ['filesystem_pin_directory', 'filesystem_pin_filename'] },
        Pagination: { Page: 1, Limit: -1, OrderBy: 'created_at', Order: 'desc' },
      }
      const { Events, Total } = await grpcQueryAIEvent(request, true)
      if (!meta.lifecycle.current) return false
      if (Total === 0) return

      const files: AIFileSystemPin[] = Events.map((item) => {
        const ipcContent = Uint8ArrayToString(item.Content) || ''
        const { path } = JSON.parse(ipcContent) as AIAgentGrpcApi.FileSystemPin
        return { path, isFolder: item.Type === 'filesystem_pin_directory' }
      })
      // 本批次去重
      const filterFiles: AIFileSystemPin[] = [...new Map(files.map((item) => [item.path, item])).values()]
      // 合并去重交给 store（在 set 回调里拿最新 state，避免 stale state 丢失实时数据）
      store.getState().setGrpcFolders(filterFiles)
    } catch {
      // 持久化失败不打断主流程
    }
  }

  /** 会话建立成功后, 需要做的额外操作 */
  private handleSessionStartSuccess(sessionId: string, isNew = false) {
    const { meta } = this.ensureSession(sessionId)

    // 新会话跳过启动时的规划历史查询；后续任务事件仍可触发实时同步。
    if (!isNew)
      this.requestMessage(sessionId, {
        IsSyncMessage: true,
        SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_PLAN_EXEC_TASKS,
      })

    // 新旧会话都需要当前状态，快照、记忆和队列同步不属于历史恢复。
    // 会话流建立且 pong 校验通过后，通知后端做一次会话快照同步
    this.requestMessage(sessionId, {
      IsSyncMessage: true,
      SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_SESSION_SNAPSHOT_SYNC,
    })

    this.requestMessage(sessionId, {
      IsSyncMessage: true,
      SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_AGENT_POLICY_SNAPSHOT_SYNC,
    })

    this.requestMessage(sessionId, {
      IsSyncMessage: true,
      SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_SKILL_LOADED,
      SyncID: uuidv4(),
    })

    this.requestMessage(sessionId, {
      IsSyncMessage: true,
      SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_SKILL_AVAILABLE,
      SyncID: uuidv4(),
      SyncJsonInput: JSON.stringify({ page: 1, page_size: DEFAULT_SKILL_PAGE_SIZE }),
    })

    // 空闲会话也能查到跨轮次仍在跑的后台执行；没有 Manager 时后端返回空列表且不创建
    this.requestMessage(sessionId, {
      IsSyncMessage: true,
      SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_ASYNC_EXECUTION,
      SyncID: uuidv4(),
    })

    // 获取最新记忆列表数据, 并注册轮询定时器
    this.requestMessage(sessionId, { IsSyncMessage: true, SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_MEMORY_CONTEXT })
    if (meta.memoryPollingTimer) clearInterval(meta.memoryPollingTimer)
    meta.memoryPollingTimer = setInterval(() => {
      if (!meta.lifecycle.current || meta.lifecycle.closing) return
      this.requestMessage(sessionId, {
        IsSyncMessage: true,
        SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_MEMORY_CONTEXT,
      })
    }, 5000)

    // dequeue 是实时边沿事件，后端创建的任务可能在本次建连前已经出队。
    // 建连后立即查询 queue_info，并短期轮询以恢复 current_task 与等待队列快照。
    this.requestMessage(sessionId, {
      IsSyncMessage: true,
      SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_QUEUE_INFO,
    })
    if (meta.queuePollingTimer) clearInterval(meta.queuePollingTimer)
    meta.queuePollingEmptyCount = 0
    meta.queuePollingTimer = setInterval(() => {
      if (!meta.lifecycle.current || meta.lifecycle.closing) return
      this.requestMessage(sessionId, {
        IsSyncMessage: true,
        SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_QUEUE_INFO,
      })
    }, 5000)

    // 仅重连拉取 timeline 历史和文件系统历史；新会话等待实时事件即可。
    if (!isNew) {
      void this.loadTimelineHistory(sessionId)
      void this.loadFileSystemHistory(sessionId)
    }
  }

  /** 首批历史恢复结束或初始化失败时解除恢复遮罩。 */
  private finishSessionRestoreLoading(sessionId: string) {
    if (!this.sessionRestoreLoading.has(sessionId)) return
    this.sessionRestoreLoading.delete(sessionId)
    const store = this.storePool.get(sessionId)
    if (!store) return
    const { currentChatStatus, currentLoadingTitle } = store.getState()
    store.getState().updateState({ initLoading: false })
    // 恢复完成兜底：清掉建连时写入的「获取历史数据中...」占位文案，
    // 否则 Footer（execute 恒为 true）会一直显示该 loading；
    // 问题仍在执行（queue_info 已回填 questionExecuting）时不清，避免覆盖运行态文案
    if (
      currentLoadingTitle.casualTitle === tAgent('AIChatLoading.loadingHistory') &&
      currentChatStatus.status !== AITaskStatus.inProgress
    ) {
      store.getState().updateCurrentLoadingTitle({ casualTitle: '' })
    }
  }

  /** 接收时捕获连接身份并串行处理；end 等待已接收事件，旧事件不能进入新连接。 */
  public handleGrpcOutputEvent(sessionId: string, res: AIOutputEvent): Promise<void> {
    const meta = this.metaPool.get(sessionId)
    if (!this.readyChannels.has(sessionId) || !meta || meta.lifecycle.ending) return Promise.resolve()
    const { lifecycle } = meta
    lifecycle.events = lifecycle.events
      .then(async () => {
        if (!lifecycle.current) return
        await this.processGrpcOutputEvent(sessionId, res, meta)
      })
      .catch((error) => this.handleGrpcOutputError(sessionId, res, meta, error))
    return lifecycle.events
  }

  /** 新旧事件入口共用错误分类；首批恢复失败关闭会话，后续补载失败保留连接。 */
  private handleGrpcOutputError(sessionId: string, res: AIOutputEvent, meta: AIAgentChatMetaData, error: unknown) {
    const { lifecycle } = meta
    if (!lifecycle.current) return
    console.error('handleGrpcOutputEvent error', error)
    if (this.sessionRestoreLoading.has(sessionId)) {
      lifecycle.error ??= error
      if (!lifecycle.closing) this.failSessionStart(sessionId, error)
      return
    }
    const store = this.storePool.get(sessionId)
    if (store?.getState().grpcLoadMoreLoading && !lifecycle.closing) {
      // 补载坏数据直接跳过，继续处理后续事件；仅结束回执本身异常时结束本批 loading。
      if (res.Type === 'structured' && res.NodeId === 'recovery_history') {
        store.getState().updateState({ grpcLoadMoreLoading: false })
      }
      return
    }
    lifecycle.error ??= error
  }

  /** 在会话事件队列内分发单条数据；恢复结束回执等待此前 handler 和写入完成。 */
  private async processGrpcOutputEvent(sessionId: string, res: AIOutputEvent, meta: AIAgentChatMetaData) {
    const ipcContent = Uint8ArrayToString(res.Content) || ''
    // console.log('handleGrpcOutputEvent--', sessionId, '\n', res, '\n', ipcContent)

    const { store, rawData, request } = this.ensureSession(sessionId)

    if (res.Type === 'ui_receipt') {
      const receipt = JSON.parse(ipcContent)
      const pending = this.uiReceipts.get(`${sessionId}:${receipt.id || res.SyncID}`)
      if (receipt.ok) pending?.resolve()
      else pending?.reject(new Error(receipt.error || '提交失败'))
      return
    }
    // 标识同步ID已处理
    if (res.SyncID && meta.syncIDMap.has(res.SyncID)) {
      meta.syncIDMap.delete(res.SyncID)
      store.getState().updateStateCount('syncIDUpdate')
    }

    // const mirrorToLogWindow = () => {
    //   aiAgentLogEmitter.dispatch({
    //     session: sessionId,
    //     type: 'log',
    //     Timestamp: res.Timestamp,
    //     log: { level: 'log', message: ipcContent },
    //   })
    // }

    if (res.Type === 'pong') {
      if (!meta.lifecycle.closing && this.sessionRestoreLoading.has(sessionId)) this.requestRecoveryHistory(sessionId)
      return
    }

    if (res.Type === 'structured' && res.NodeId === 'recovery_history') {
      const recoveryHistory = JSON.parse(ipcContent) as AIAgentGrpcApi.RecoveryHistory & { error?: string }
      if (recoveryHistory.error) throw new Error(recoveryHistory.error)
      if (typeof recoveryHistory.next_start_id !== 'number')
        throw new Error(tAgent('ChatSessionNotify.invalidHistoryCursor'))
      rawData.grpcOffset = recoveryHistory.next_start_id
      await this.flushSessionRender(sessionId)
      await Promise.all([this.drainRenderWrites(sessionId), drainSessionContentWrites(sessionId)])
      if (!meta.lifecycle.current || meta.lifecycle.closing) return
      const restoring = this.sessionRestoreLoading.has(sessionId)
      // 首屏仍要求完整恢复；补载写入失败保留错误供关闭时反馈，不阻止游标前进和后续补载。
      if (restoring && meta.lifecycle.error) throw meta.lifecycle.error
      store.getState().updateState({ grpcLoadMoreLoading: false })
      if (store.getState().currentChatStatus.status !== AITaskStatus.inProgress) {
        store.getState().updateState({ pendingReply: false })
        store.getState().updateCurrentLoadingTitle({ casualTitle: '' })
      }
      this.finishSessionRestoreLoading(sessionId)
      if (restoring) {
        if (meta.createChatQuestion) {
          this.requestMessage(sessionId, meta.createChatQuestion)
          meta.createChatQuestion = undefined
          store.getState().updateState({ pendingReply: true })
          store.getState().updateCurrentLoadingTitle({ casualTitle: tAgent('AIChatLoading.waitingReply') })
        }
        this.handleSessionStartSuccess(sessionId)
        meta.onLinkSuccess?.(sessionId)
        meta.onLinkSuccess = undefined
      }
      return
    }

    // 先解析业务 funcKey（对齐旧 useChatIPC：业务 NodeId 优先于纯日志）
    let funcKey = res.Type
    if (
      res.Type === 'structured' &&
      [
        'session_title',
        'timeline_item',
        'image_context',
        'timeline',
        'react_task_enqueue',
        'react_task_dequeue',
        'queue_info',
        'react_task_status_changed',
        'status',
        'stream-finished',
        'capability_inventory',
        'skill_loaded',
        'skill_available',
        'skill_detail',
        'async_execution',
        'react_task_created',
        'plan_exec_tasks',
        'skip_subtask_in_plan',
      ].includes(res.NodeId)
    ) {
      funcKey = res.NodeId
    } else if (res.Type === 'api_request_failed' && res.NodeId === 'ai_call_failure') {
      funcKey = res.NodeId
    } else if (res.Type === 'report_finish' && res.NodeId === 'report-finish') {
      funcKey = res.NodeId
    } else if (res.Type === 'structured' && res.NodeId === 'system') {
      try {
        const data = JSON.parse(ipcContent) || ''
        if (data && typeof data === 'object' && data?.type === 'push_task') {
          funcKey = 'push_task'
        } else if (data && typeof data === 'object' && data?.type === 'pop_task') {
          funcKey = 'pop_task'
        }
      } catch {
        // system 非合法 JSON 时保持 funcKey=structured
      }
    } else if (res.Type === 'perception' && res.NodeId === 'perception') {
      funcKey = 'perception'
    } else if (res.Type === 'current_task_todo_list_update' && res.NodeId === 'current_task_todo_list') {
      funcKey = 'current_task_todo_list_update'
    } else if (res.NodeId === 'session_snapshot' || res.NodeId === 'task_snapshot') {
      funcKey = res.NodeId
    } else if (res.Type === 'detached_plan_require' && res.NodeId === 'detached-plan') {
      funcKey = res.Type
    }

    const handleFunc = grpcAIMessageHandlers[funcKey || '']

    // 纯日志：structured + Log 结构 + 无业务 handler；不可无条件 JSON.parse（stream 等为纯文本）
    if (!handleFunc && res.Type === 'structured') {
      try {
        const parsed = JSON.parse(ipcContent)
        if (
          parsed &&
          typeof parsed === 'object' &&
          typeof (parsed as AIAgentGrpcApi.Log).level === 'string' &&
          typeof (parsed as AIAgentGrpcApi.Log).message === 'string'
        ) {
          aiAgentLogEmitter.dispatch({
            session: sessionId,
            type: 'log',
            Timestamp: res.Timestamp,
            log: parsed as AIAgentGrpcApi.Log,
          })
          return
        }
      } catch {
        // 非合法 JSON / 非 Log 结构，走下方通用抄送
      }
    }

    // 所有业务数据，均抄送一份到日志中
    // mirrorToLogWindow()

    if (handleFunc) {
      await handleFunc({
        sessionId,
        res,
        chatType: store.getState().currentChatStatus.coordinatorId === res.CoordinatorId ? 'task' : 'reAct',
        store,
        rawData,
        request,
        meta,
        sendRequest: (request) => {
          if (meta.lifecycle.current) this.requestMessage(sessionId, request)
        },
        pushLog: (log) => {
          if (res.IsSync || !meta.lifecycle.current) return
          pushLogToOtherWindow({ sessionId: sessionId, Timestamp: res.Timestamp, ...log })
        },
      })
    }
  }

  /** 主动往列表里放入一条数据 */
  public pushDataToSession(sessionId: string, data: AIChatQSData) {
    const { store, rawData, meta } = this.ensureSession(sessionId)
    if (!meta.lifecycle.current || meta.lifecycle.closing) return
    rawData.contents.set(data.id, data)
    persistIndependentItem(sessionId, data, meta.lifecycle)
    store.getState().dispatchStreamingNode({
      chatType: data.chatType,
      parentTaskId: data.TaskId,
      node: {
        token: data.id,
        kind: 'item',
        type: data.type,
      },
    })
  }

  /**
   * 主动关闭展示给用户操作的review
   *
   *  一般来说，触发这个事件的情况，都是当前review数据无效了
   *  别的处理review数据事件，都由 handleSendMessage 进行处理了
   */
  public closeChatReview(sessionId: string, reviewToken: string) {
    const store = this.storePool.get(sessionId)
    const rawData = this.rawDataPool.get(sessionId)
    if (!store || !rawData) {
      dismissOSNotification({ sessionId, reviewId: reviewToken })
      return false
    }
    const reviewDetail = rawData.contents.get(reviewToken)
    if (!reviewDetail) {
      dismissOSNotification({ sessionId, reviewId: reviewToken })
      yakitNotify('warning', tAgent('ChatSessionNotify.reviewMissing'))
      return false
    }

    const currentReview = store.getState().currentReviewDetail
    if (!currentReview.token || currentReview.token !== reviewDetail.id) return false

    rawData.contents.delete(currentReview.token)
    store.getState().updateState({ currentReviewDetail: { token: '', renderNum: 0 } })
    dismissOSNotification({ sessionId, reviewId: reviewToken })
    return true
  }

  /** 系统通知按钮：按当前审核项提交 continue / cancel */
  public respondCurrentReview(sessionId: string, suggestion: 'continue' | 'cancel', reviewId?: string) {
    if (!sessionId) return false
    const store = this.storePool.get(sessionId)
    const rawData = this.rawDataPool.get(sessionId)
    if (!store || !rawData) return false
    const token = reviewId || store.getState().currentReviewDetail.token
    const review = token ? rawData.contents.get(token) : undefined
    if (!review) return false
    const selectors = (review.data as { selectors?: { value?: string }[] } | undefined)?.selectors
    if (!Array.isArray(selectors) || !selectors.some((item) => item?.value === suggestion)) return false
    return this.handleSendMessage({
      token: sessionId,
      type: review.chatType === 'task' ? 'task' : 'casual',
      params: {
        IsInteractiveMessage: true,
        InteractiveId: review.id,
        InteractiveJSONInput: JSON.stringify({ suggestion }),
      },
      optionValue: suggestion,
    })
  }

  /** 更新某一个指定的工具卡片内容(AIChatQSDataTypeEnum.TOOL_RESULT) */
  public updateToolResult(sessionId: string, mapToken: string, toolResult: Partial<AIToolResult['tool']>) {
    const { store, rawData, meta } = this.ensureSession(sessionId)
    if (!meta.lifecycle.current || meta.lifecycle.closing) return

    const chatDetail = rawData.contents.get(mapToken)
    if (!chatDetail || chatDetail.type !== AIChatQSDataTypeEnum.TOOL_RESULT) return

    Object.assign(chatDetail.data.tool, toolResult)
    store.getState().incrementNodeVersion(chatDetail.id, 'item')
    persistToolResultIfTerminal(sessionId, chatDetail, meta.lifecycle)
  }

  /** 设置指定 token 的卡片展开态（纯 UI，不触发渲染树落库） */
  public setUiExpand(sessionId: string, token: string, expand: boolean) {
    if (!sessionId || !token) return
    const { store } = this.ensureSession(sessionId)
    store.setState((state) => {
      state.uiExpandMap[token] = expand
    })
  }

  /** 切换指定 token 的展开态；map 中无记录时以 defaultExpand 为当前值再取反 */
  public toggleUiExpand(sessionId: string, token: string, defaultExpand: boolean) {
    if (!sessionId || !token) return
    const { store } = this.ensureSession(sessionId)
    store.setState((state) => {
      const prev = state.uiExpandMap[token]
      state.uiExpandMap[token] = prev === undefined ? !defaultExpand : !prev
    })
  }

  /** 停流并卸池；删除先让旧操作失效，保留缓存则等待已接收事件及最终快照。 */
  private async disposeSessionMemory(sessionId: string, deletePersist = false): Promise<void> {
    const meta = this.metaPool.get(sessionId)
    if (deletePersist && meta) {
      meta.lifecycle.current = false
      meta.lifecycle.writable = false
    }
    if (this.pendingDisposeSessions.has(sessionId)) {
      if (deletePersist) this.pendingDisposeSessions.set(sessionId, true)
      await this.waitSessionEnd(sessionId)
      return
    }
    if (!this.readyChannels.has(sessionId)) {
      await this.teardownDisposedSession(sessionId, deletePersist)
      return
    }
    this.clearSessionRenderPersistTimer(sessionId)
    const done = this.waitSessionEnd(sessionId)
    this.pendingDisposeSessions.set(sessionId, deletePersist)
    this.forceCloseSession({ sessionIds: [sessionId] })
    await done
  }

  /** 等待写事务结束后删缓存/卸池；删除失败保持内存归属，方便重试。 */
  private async teardownDisposedSession(sessionId: string, deletePersist: boolean): Promise<void> {
    this.clearSessionRenderPersistTimer(sessionId)
    const meta = this.metaPool.get(sessionId)
    if (meta) {
      meta.lifecycle.writable = false
      meta.lifecycle.current = false
      await meta.lifecycle.preparation
      await meta.lifecycle.events
    }
    await Promise.all([this.drainRenderWrites(sessionId), drainSessionContentWrites(sessionId)])
    if (deletePersist) {
      clearUIDrafts(sessionId)
      await aiChatPersistStore.deleteSessionPersist(sessionId)
    }

    this.sessionRestoreLoading.delete(sessionId)
    clearThoughtDurationCache(sessionId)
    this.readyChannels.delete(sessionId)
    if (this.activeShowSession === sessionId) this.activeShowSession = ''
    this.dismissSessionReviewNotifications(sessionId)
    this.removeSessionData(sessionId)
    const owner = this.sessionOwnerMap.get(sessionId)
    if (owner) {
      this.removeFromPageSessionMap(owner, sessionId)
      this.sessionOwnerMap.delete(sessionId)
    }
  }

  /** 关闭会话的所有定时器 */
  private closeSessionTimers(meta: ReturnType<ChatMultiSessionController['ensureSession']>['meta']) {
    // 清除通知消息消失的定时器
    if (meta.notifyMessageTimer) clearTimeout(meta.notifyMessageTimer)
    meta.notifyMessageTimer = null
    // 清除插件执行卡片处理的定时器
    if (meta.cardKVPaidTimer) clearTimeout(meta.cardKVPaidTimer)
    meta.cardKVPaidTimer = null
    // 清除获取最新问题队列的轮询器
    if (meta.queuePollingTimer) clearInterval(meta.queuePollingTimer)
    meta.queuePollingTimer = null
    meta.queuePollingEmptyCount = 0
    // 清除获取最新记忆库数据的轮询器
    if (meta.memoryPollingTimer) clearInterval(meta.memoryPollingTimer)
    meta.memoryPollingTimer = null
  }

  /** 按业务 ID 找到对应连接，清理 token 命名的监听及连接映射。 */
  private closeIPCListeners(sessionId: string) {
    const token = this.tokenBySessionId.get(sessionId)
    const connection = token ? this.connectionsByToken.get(token) : undefined
    if (connection) this.releaseConnection(connection)
  }

  /**
   * cancel 后武装 5s 兜底：若真实 -end 未到，手动走 handleSessionEnd
   * 重复 cancel 会重置计时
   */
  private armSessionEndFallback(sessionId: string) {
    this.clearSessionEndFallback(sessionId)
    const timer = setTimeout(() => {
      this.sessionEndFallbackTimers.delete(sessionId)
      this.handleSessionEnd(sessionId)
    }, ChatMultiSessionController.SESSION_END_FALLBACK_MS)
    this.sessionEndFallbackTimers.set(sessionId, timer)
  }

  /** 流错误同样进入收尾；主进程 error 后可能不再转发 end。 */
  public handleSessionError(sessionId: string, error: unknown) {
    const meta = this.metaPool.get(sessionId)
    if (!meta || meta.lifecycle.closing) return
    const detail = formatNotifyError(error)
    const interrupted = /^(?:1 CANCELLED: )?Call cancelled$/i.test(detail.trim())
    const message = interrupted
      ? tAgent('AISystemNotification.interrupted')
      : tAgent('ChatSessionNotify.connectFailed', { error: detail })
    yakitNotify('error', message)
    notifyAISystemFromChat(interrupted ? 'interrupted' : 'error', {
      store: this.storePool.get(sessionId),
      rawData: this.rawDataPool.get(sessionId),
      request: this.requestPool.get(sessionId),
      sessionId,
      body: interrupted ? undefined : message,
    })
    this.forceCloseSession({ sessionIds: [sessionId] })
  }

  /**
   * 冻结仍处于流式中的 STREAM 条目：主动停流时中断流不会再有 stream-finished 跟进
   * （会话真实 end 时兜底再扫一次），不冻结会让「思考中」读秒在重开页面 / 已停会话上继续跑。
   */
  private freezeUnfinishedStreams(sessionId: string) {
    const store = this.storePool.get(sessionId)
    const rawData = this.rawDataPool.get(sessionId)
    const meta = this.metaPool.get(sessionId)
    if (!store || !rawData || !meta) return
    for (const item of rawData.contents.values()) {
      if (item.type === AIChatQSDataTypeEnum.UI_COMPONENT && !item.data.final && !item.data.streamEnded) {
        item.data.streamEnded = true
        item.stageSettled = true
        store.getState().incrementNodeVersion(item.id, 'item')
        upsertSessionContent(sessionId, item.id, item, meta.lifecycle)
        continue
      }
      if (item.type !== AIChatQSDataTypeEnum.STREAM || item.data.status === 'end') continue
      item.data.status = 'end'
      if (store.getState().items[item.id]) store.getState().incrementNodeVersion(item.id, 'item')
      upsertSessionContent(sessionId, item.id, item, meta.lifecycle)
    }
  }

  /**
   * 撤回本会话仍未处理的审核/问题提醒。
   * 只按 reviewId 精确撤回：完成/错误通知不带 reviewId，收尾时不会被误关。
   */
  private dismissSessionReviewNotifications(sessionId: string, includeQuestions = true) {
    const store = this.storePool.get(sessionId)
    if (!store) return
    const { currentReviewDetail, questionPanelTokens } = store.getState()
    const tokens = new Set<string>()
    if (currentReviewDetail?.token) tokens.add(currentReviewDetail.token)
    if (includeQuestions) for (const token of questionPanelTokens || []) if (token) tokens.add(token)
    for (const token of tokens) dismissOSNotification({ sessionId, reviewId: token })
  }

  /**
   * 真实 end / 兜底共用的收尾：停止接收 → 排完事件 → 最终快照 → 写事务 → 可选删除。
   * ready 占位直到全部收尾结束，保证相同 sessionId 的下一轮不会与旧事务交错。
   */
  public handleSessionEnd(sessionId: string): Promise<void> {
    const meta = this.metaPool.get(sessionId)
    if (meta?.lifecycle.ending) return meta.lifecycle.ending
    this.clearSessionEndFallback(sessionId)
    this.closeIPCListeners(sessionId)
    if (!meta) {
      this.readyChannels.delete(sessionId)
      this.resolveSessionEndWaiters(sessionId)
      return Promise.resolve()
    }
    const { lifecycle } = meta
    const endedByStream = !lifecycle.closing
    lifecycle.closing = true
    this.closeSessionTimers(meta)
    this.clearSessionRenderPersistTimer(sessionId)
    const onEnd = meta.onEnd
    meta.onEnd = undefined
    meta.onLinkSuccess = undefined

    lifecycle.ending = (async () => {
      let failure: unknown
      try {
        await lifecycle.preparation
        await lifecycle.events
        // Drain already received acknowledgements before rejecting requests
        // whose response can no longer arrive on this connection.
        for (const pending of this.uiReceipts.values()) {
          if (pending.sessionId === sessionId) pending.reject(new Error('会话已断开，草稿已保存。连接后可重试。'))
        }
        const data = this.ensureSession(sessionId)
        const { store } = data
        if (lifecycle.current && this.pendingDisposeSessions.get(sessionId) !== true) {
          // 收完在途事件后仍在执行，且并非主动关页或已处理的连接错误。
          const { currentChatStatus } = store.getState()
          if (endedByStream && currentChatStatus.questionID && currentChatStatus.status === AITaskStatus.inProgress) {
            notifyAISystemFromChat('interrupted', { ...data, sessionId })
          }
          handleTaskPlanEnd({ ...data, sessionId }, true)
          // 收尾快照前冻结中断流，保证最终落库与 UI 都不再处于流式态
          this.freezeUnfinishedStreams(sessionId)
          const finalWrite = this.flushSessionRender(sessionId)
          lifecycle.writable = false
          await finalWrite
        }
        lifecycle.writable = false
        this.dismissSessionReviewNotifications(sessionId, false)
        store.getState().updateState({
          execute: false,
          initLoading: false,
          grpcLoadMoreLoading: false,
          pendingReply: false,
          currentReviewDetail: { token: '', renderNum: 0 },
        })
        store.getState().updateCurrentChatStatus({ status: AITaskStatus.error })
        store.getState().updateCurrentLoadingTitle({ casualTitle: tAgent('AIChatLoading.sessionClosed') })
        await Promise.all([this.drainRenderWrites(sessionId), drainSessionContentWrites(sessionId)])
        const deletePersist = this.pendingDisposeSessions.get(sessionId)
        if (deletePersist !== undefined) await this.teardownDisposedSession(sessionId, deletePersist)
        // 删除只要求旧事务结束；普通关闭则必须反馈旧写入的失败，不能误报保存成功。
        if (deletePersist !== true && lifecycle.error) throw lifecycle.error
      } catch (error) {
        failure = error
        yakitNotify('error', tAgent('ChatSessionNotify.finalizeFailed', { error: formatNotifyError(error) }))
      } finally {
        lifecycle.writable = false
        this.sessionRestoreLoading.delete(sessionId)
        this.dismissSessionReviewNotifications(sessionId)
        this.pendingDisposeSessions.delete(sessionId)
        this.readyChannels.delete(sessionId)
        this.resolveSessionEndWaiters(sessionId, failure)
        onEnd?.(failure)
      }
      if (failure) throw failure
    })()
    // IPC/定时器入口不一定 await；失败仍通过返回值、waiter 和提示反馈，不留下未处理拒绝。
    void lifecycle.ending.catch(() => {})
    return lifecycle.ending
  }

  /** 先停止连接；回调在已接收事件和 IDB 事务完成后执行，参数携带收尾失败。 */
  public forceCloseSession(params: { sessionIds: string[]; onEnd?: (error?: unknown) => void }) {
    for (const session of params.sessionIds) {
      const meta = this.metaPool.get(session)
      if (meta) {
        if (params.onEnd) meta.onEnd = params.onEnd
        meta.lifecycle.closing = true
        this.closeSessionTimers(meta)
      }
      const store = this.storePool.get(session)
      this.dismissSessionReviewNotifications(session, false)
      store?.getState().updateState({
        execute: false,
        pendingReply: false,
        currentReviewDetail: { token: '', renderNum: 0 },
      })
      store?.getState().updateCurrentLoadingTitle({ casualTitle: tAgent('AIChatLoading.sessionClosing') })
      // cancel 已发出就不会再有 stream-finished：立即冻结，收尾窗口内重开的页面不再显示「思考中」
      this.freezeUnfinishedStreams(session)
      if (meta && !meta.lifecycle.started) {
        // 准备阶段没有实际流，立即收尾；preparation 返回后也不能再 start。
        void this.handleSessionEnd(session)
      } else {
        this.armSessionEndFallback(session)
        // 关闭的是当前 gRPC 流，主进程接收连接 token 而非业务 SessionId。
        void ipcRenderer.invoke('cancel-ai-re-act', this.tokenBySessionId.get(session)).catch(() => {})
      }
    }
  }

  /** 该 session 是否仍在内存业务池中（无池则多为仅 IDB 有数据的孤儿 session） */
  private hasSessionMemory(sessionId: string) {
    return (
      this.storePool.has(sessionId) ||
      this.rawDataPool.has(sessionId) ||
      this.metaPool.has(sessionId) ||
      this.requestPool.has(sessionId)
    )
  }

  /**
   * 无内存池的 session：清理索引/监听后删 IDB，不走 forceClose 异步链
   * 写队列是模块级、可晚于内存池存活，删前仍需 drain，避免迟到 put 复活孤儿行
   */
  private async deletePersistOnlySession(sessionId: string): Promise<void> {
    this.clearSessionRenderPersistTimer(sessionId)
    this.pendingDisposeSessions.delete(sessionId)
    this.clearSessionEndFallback(sessionId)
    this.closeIPCListeners(sessionId)
    this.readyChannels.delete(sessionId)
    this.sessionRestoreLoading.delete(sessionId)

    if (this.activeShowSession === sessionId) {
      this.activeShowSession = ''
    }

    const owner = this.sessionOwnerMap.get(sessionId)
    if (owner) {
      this.removeFromPageSessionMap(owner, sessionId)
      this.sessionOwnerMap.delete(sessionId)
    }

    await Promise.all([this.drainRenderWrites(sessionId), drainSessionContentWrites(sessionId)])
    clearUIDrafts(sessionId)
    await aiChatPersistStore.deleteSessionPersist(sessionId)
  }

  /**
   * 关闭并删除 session（停流与卸池融合在 disposeSessionMemory）
   * - sessionIds 非空：只处理集合
   * - sessionIds 空 + source[]：这些 source 下全部，再逐 source persistDeleteBySource 扫孤儿
   * - deleteAll: true：所有 source，再 deleteAllPersist 清库
   * - 有远端删除回调时，先等待成功，再停流和清理本地数据
   */
  public async deleteSessions(
    params: DeleteSessionsParams,
    deleteRemote?: () => Promise<void>,
    beforeDeleted?: () => Promise<void>,
  ): Promise<void> {
    const { sessionIds, source, deleteAll } = params
    let ids = this.resolveDeleteSessionIds(params)
    if (!ids) {
      await deleteRemote?.()
      await beforeDeleted?.()
      return
    }
    // 标记目标会话为 deleting（UI 立即显示 loading + 禁用点击）
    sessionStatusStore.getState().setSessionsDeleteStatus(ids, SessionDeleteStatus.Deleting)
    this.pendingDeletes.add(params)

    try {
      if (deleteRemote) {
        await deleteRemote()
        // 等待服务端时，原有的待绑定会话可能完成握手并进入来源索引。
        if (!sessionIds?.length || deleteAll) {
          ids = [...new Set([...ids, ...(this.resolveDeleteSessionIds(params) ?? [])])]
        }
      }
      // 未绑定的会话尚不在正式索引中，删除成功后再取消连接并清理草稿。
      for (const connection of [...this.connectionsByToken.values()]) {
        if (connection.registered) continue
        const connectionSource =
          connection.input.localSource ?? connection.input.params.Params?.Source ?? AISourceEnum.aiAgent
        if (
          deleteAll ||
          sessionIds?.includes(connection.sessionId) ||
          (!sessionIds?.length && source?.includes(connectionSource))
        ) {
          this.cancelPendingConnection(connection.token)
        }
      }
      const executingIds = new Set(this.filterExecutingSessionIds(ids))
      const tasks: Promise<void>[] = []

      for (const sessionId of ids) {
        if (executingIds.has(sessionId) || this.hasSessionMemory(sessionId)) {
          tasks.push(this.disposeSessionMemory(sessionId, true))
        } else {
          tasks.push(this.deletePersistOnlySession(sessionId))
        }
      }

      // 屏障：全部逐 session 删完（含 drain）后再扫尾，避免与 by-source / 清库竞态
      const results = await Promise.allSettled(tasks)
      const failure = results.find((result) => result.status === 'rejected')
      if (failure?.status === 'rejected') throw failure.reason

      if (deleteAll) {
        await this.persistDeleteAll()
      } else if (!sessionIds?.length && source?.length) {
        for (const s of source) {
          await this.persistDeleteBySource(s)
        }
      }
      // 页签监听 Deleted 后会清空会话绑定，等远端删除和页签同步完成后再通知。
      await beforeDeleted?.()
      for (const sessionId of ids) dismissOSNotification({ sessionId })
      sessionStatusStore.getState().setSessionsDeleteStatus(ids, SessionDeleteStatus.Deleted)
    } catch (error) {
      sessionStatusStore.getState().setSessionsDeleteStatus(ids, SessionDeleteStatus.Idle)
      throw error
    } finally {
      this.pendingDeletes.delete(params)
    }
  }

  /**
   * 页面卸载按归属停流，只处理 route 和 pageId 都对得上的会话
   * （Fuzzer 页停自己的全部会话；AI 页只停当前页，不碰其他页和 Fuzzer）。
   * 返回的 Promise 在该页全部会话收尾（end / 兜底、IDB 写、卸池）完成后 resolve：
   * 确认关页场景 await 它即「先停会话再关 Tab」；组件卸载钩子忽略返回值则不阻塞卸载。
   */
  public async onPageUnload(route: YakitRouteType, pageId: string): Promise<void> {
    // pending 尚未登记正式会话索引，只取消属于当前 Tab 的连接。
    for (const connection of [...this.connectionsByToken.values()]) {
      if (!connection.registered && connection.input.route === route && connection.input.pageId === pageId)
        this.cancelPendingConnection(connection.token)
    }
    const ids = this.resolvePageSessionIds(route, pageId)
    await Promise.all(
      ids.map((sessionId) => {
        const owner = this.sessionOwnerMap.get(sessionId)
        if (!owner || owner.route !== route || owner.pageId !== pageId) return
        return this.disposeSessionMemory(sessionId, false).catch((error) => {
          console.error('AI session page unload failed', error)
        })
      }),
    )
  }
}

export const globalSessionEngine = new ChatMultiSessionController()
bindAISystemNotificationActions(globalSessionEngine)
