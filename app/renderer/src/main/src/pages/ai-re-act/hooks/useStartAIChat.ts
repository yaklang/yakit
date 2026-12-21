import { useEffect, useRef } from 'react'
import { isCodingAgent } from '@/pages/ai-agent/agentMode'
import { isExperimentalCodingEnabled } from '@/pages/ai-agent/coding/experimentalCodingStore'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitNotify } from '@/utils/notification'
import { useMemoizedFn } from 'ahooks'
import omit from 'lodash/omit'
import type { HandleStartParams } from '@/pages/ai-agent/aiAgentChat/type'
import type { AISession } from '@/pages/ai-agent/type/aiChat'
import type { AIChatTextareaRefProps } from '@/pages/ai-agent/template/type'
import { rememberSessionWorkSpaces } from '@/pages/ai-agent/sessionWorkSpaceIndex'
import useAIAgentDispatcher from '@/pages/ai-agent/useContext/useDispatcher'
import useAIAgentStore from '@/pages/ai-agent/useContext/useStore'
import {
  formatAIAgentSetting,
  getAIReActRequestParams,
  omitCommandRulesParams,
  withConfirmedCommandRules,
  withConfirmedEnableFunctionCallMode,
  type GlobalCommandRulesParams,
} from '@/pages/ai-agent/utils'
import { syncAIAgentPageInfo } from '@/pages/ai-agent/utils/syncAIAgentPageInfo'
import { getCurrentWorkspace } from '@/pages/ai-agent/aiWorkspace/currentWorkspace'
import { AISourceEnum, isAIAgentWorkspaceSource, type AIInputEvent, type AIStartParams } from './grpcApi'
import type { AIHandleStartResProps, AIReActChatProps } from '../aiReActChat/AIReActChatType'
import { randomString } from '@/utils/randomUtil'
import emiter from '@/utils/eventBus/eventBus'

/**
 * 欢迎页和聊天组件共用的会话启动入口，负责组装请求及处理绑定后的 UI 更新。
 * 调用时固定目标和参数，后续异步准备、绑定回调不再根据当前选中会话决定请求归属。
 * 已建联会话的自由输入由调用方的发送逻辑处理，不经过这里。
 * 返回 true 表示已经向引擎发起启动；返回 pending 表示还在等全局配置。
 * 等待失败或延迟派发被拒绝时调用 onRejected。页面卸载后不再启动，已经发起的绑定不受影响。
 */
export function useStartAIChat({
  startRequest,
  setMention,
}: {
  /** 各业务入口在建联前补充请求参数，并提供正式会话绑定后的回调。 */
  startRequest?: AIReActChatProps['startRequest']
  /** 聊天输入框存在时，同步本次请求的 focusMode；欢迎页直接启动时可不提供。 */
  setMention?: AIChatTextareaRefProps['setMention']
} = {}) {
  const { activeChat } = useAIAgentStore()
  const { getSetting, onStart, setActiveChat } = useAIAgentDispatcher()
  const { t } = useI18nNamespaces(['aiAgent'])
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  return useMemoizedFn((value: HandleStartParams, onAccepted?: () => void, onRejected?: () => void) => {
    const { qs, target, enabledCapabilities } = value
    const { kind, sessionId: sessionID } = target
    const isNew = kind === 'new'

    // 提交时读取最新配置并组装本次请求，避免后续切换页面改变请求参数的取值来源。
    const source = getSetting().Source ?? AISourceEnum.aiAgent
    const formattedSetting = omitCommandRulesParams(formatAIAgentSetting(getSetting()))
    if (isNew && isCodingAgent(formattedSetting)) {
      if (!isExperimentalCodingEnabled()) {
        yakitNotify('info', t('CodingAgent.disabled'))
        return false
      }
      const workspaceId = Number(formattedSetting.CodingWorkspaceID)
      if (!Number.isSafeInteger(workspaceId) || workspaceId <= 0) {
        yakitNotify('info', t('CodingAgent.selectRequired'))
        return false
      }
      if (!formattedSetting.CodingSourceRoots?.length) {
        yakitNotify('info', t('CodingAgent.folderRequired'))
        return false
      }
    }
    const request: AIStartParams = {
      ...formattedSetting,
      UserQuery: qs,
      CoordinatorId: '',
      Sequence: 1,
      PreferSessionCachedConfig: true,
      Source: source,
      EnabledCapabilities: enabledCapabilities,
    }

    request.TimelineSessionID = sessionID
    request.PreferSessionCachedConfig = !isNew
    if (isNew) {
      request.Attach = false
      if (isCodingAgent(request)) {
        // The engine resolves directories at startup. Draft paths are display-only.
        request.WorkSpaceId = Number(request.CodingWorkspaceID)
        request.CodingWorkingDirectory = ''
        request.CodingWorkspaceRoots = []
        request.CodingSourceRoots = []
      }
    } else {
      // Creation is one-shot; resuming always uses the persisted server binding.
      request.CodingCreateWorktree = false
      request.CodingWorktreeBaseRef = ''
    }
    const workSpaceId = Number(getCurrentWorkspace()?.id)
    if (isNew && !isCodingAgent(request) && isAIAgentWorkspaceSource(source)) {
      request.WorkSpaceId = Number.isInteger(workSpaceId) && workSpaceId > 0 ? workSpaceId : 0
    }
    if (!isNew && activeChat?.SessionID === sessionID) rememberSessionWorkSpaces([activeChat])
    const { attachedResourceInfo } = getAIReActRequestParams(value)
    const onStartChat = (res: AIHandleStartResProps) => {
      const { params, extraParams, onChat, onSessionBound } = res
      // token 标识本轮 IPC/gRPC 连接，不是后端 sessionId；绑定后也作为 UI 的稳定 viewKey。
      let streamToken = ''
      if (isNew) onChat?.()
      const accepted = onStart({
        kind,
        sessionId: sessionID,
        params,
        onLinkStart: (token) => {
          streamToken = token
        },
        onLinkSuccess: (id, foreground = true) => {
          if (!isNew) return
          // 仅新建需要等待登记后订阅；历史由当前选中会话维护订阅，避免迟到的恢复回调切回旧会话。
          onSessionBound?.(id)
          // 连接成功后再发布列表记录，避免未成功建联的会话污染历史。
          const newChat: AISession = {
            Id: extraParams?.chatId || id,
            SessionID: id,
            viewKey: streamToken,
            Title: qs || `AI Agent - ${new Date().toLocaleString()}`,
            question: qs,
            CreatedAt: Date.now(),
            UpdatedAt: Date.now(),
            LastUsedAt: Date.now(),
            // 保存后续恢复使用的参数，清空首问，避免恢复时把它当作新的提交。
            StartParams: { ...params.Params, TimelineSessionID: id, UserQuery: '' },
            TitleInitialized: false,
            Source: request.Source ?? 'ai',
            WorkSpaceId: request.WorkSpaceId,
            isDraftSession: false,
            isCreate: true,
          }
          if (foreground) {
            setActiveChat(newChat)
          } else {
            // 后台建联成功后直接更新原标签，使会话可以写入项目缓存。
            syncAIAgentPageInfo({
              sessionId: id,
              title: newChat.Title,
              aiAgentPageInfo: { session: newChat },
              emitSessionData: false,
            })
          }
          rememberSessionWorkSpaces([newChat])
          emiter.emit(
            'sessionData',
            JSON.stringify({ type: 'prependSession', payload: { ...newChat, isCreate: false } }),
          )
        },
      })
      if (accepted === false) return false
      setMention?.({
        mentionId: params.FocusModeLoop || randomString(8),
        mentionType: 'focusMode',
        mentionName: params.FocusModeLoop || '',
      })
      onAccepted?.()
      return true
    }
    const dispatch = (commandRules: GlobalCommandRulesParams) => {
      const runWithCallMode =
        withConfirmedEnableFunctionCallMode ?? (<T>(run: (mode: boolean | undefined) => T) => run(undefined))
      return runWithCallMode(
        (enableFunctionCallMode) => {
          const baseParams = omit(request, ['EnableFunctionCallMode'])
          // 这里只构造启动事件；Controller 在完成新会话绑定后负责发送首问。
          const aiInputEvent: AIInputEvent = {
            IsStart: true,
            Params: {
              ...baseParams,
              ...commandRules,
              ...(enableFunctionCallMode === undefined ? {} : { EnableFunctionCallMode: enableFunctionCallMode }),
            },
            AttachedResourceInfo: attachedResourceInfo,
            FocusModeLoop: value.focusMode,
          }
          if (startRequest) {
            // 保留 Fuzzer、History 等入口的请求加工和绑定订阅；启动目标仍使用上面捕获的值。
            startRequest({
              params: aiInputEvent,
            })
              .then((res) => {
                onStartChat(res)
              })
              .catch(() => {
                // 沿用原有回退行为：异步链路失败时尝试使用未经业务加工的启动参数。
                onStartChat({
                  params: aiInputEvent,
                })
              })
            return true
          }
          return onStartChat({
            params: aiInputEvent,
          })
        },
        {
          shouldRun: () => alive.current,
          onRejected,
          asyncReturn: 'pending',
        },
      )
    }
    return (
      withConfirmedCommandRules(dispatch, {
        shouldRun: () => alive.current,
        onRejected,
        asyncReturn: 'pending',
      }) ?? false
    )
  })
}
