import { newCodingSessionDraft } from '../coding/binding'
import React, { memo, useEffect, useRef, useState } from 'react'
import type { AIAgentChatMode, AIAgentChatProps, AIReActTaskChatReviewProps, AIChatSubmitParams } from './type'
import { useCreation, useDebounceFn, useInViewport, useMemoizedFn, useSafeState } from 'ahooks'
import emiter from '@/utils/eventBus/eventBus'
import type { AIAgentTriggerEventInfo } from '../aiAgentType'
import useAIAgentStore from '../useContext/useStore'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { isForcedSetAIModal } from '../aiModelList/utils'
import useAIAgentDispatcher from '../useContext/useDispatcher'
import cloneDeep from 'lodash/cloneDeep'
import uniqueId from 'lodash/uniqueId'
import { AIReActChatReview } from '@/pages/ai-agent/components/aiReActChatReview/AIReActChatReview'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { ChevronDoubleDownOutlined, ChevronDoubleUpOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { failed, yakitNotify } from '@/utils/notification'
import { grpcGetAIForge } from '../grpc'
import { YakitHint } from '@/components/yakitUI/YakitHint/YakitHint'
import { YakitCheckbox } from '@/components/yakitUI/YakitCheckbox/YakitCheckbox'
import { YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import type { AIForge } from '../type/forge'
import type { AITool } from '../type/aiTool'
import { AIAgentSettingDefault, createWelcomeChat, ReActChatEventEnum } from '../defaultConstant'
import { grpcGetAIToolById } from '../aiToolList/utils'
import isEqual from 'lodash/isEqual'
import useMultipleHoldGRPCStream from '@/pages/KnowledgeBase/hooks/useMultipleHoldGRPCStream'
import { useKnowledgeBase } from '@/pages/KnowledgeBase/hooks/useKnowledgeBase'
import { YakitRoute } from '@/enums/yakitRoute'
import { apiCancelDebugPlugin } from '@/pages/plugins/utils'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import classNames from 'classnames'
import styles from './AIAgentChat.module.scss'
import type { AIChatContentRefProps } from '../aiChatContent/type'
import { usePageInfo, type PageNodeItemProps } from '@/store/pageInfo'
import { Trans } from 'react-i18next'
import { type AIInputWithParamsTemplate, aiInputWithParamsTemplate } from '../components/aiMilkdownInput/utils'
import { useStore } from 'zustand'
import type { AIForgeFormSubmitParamsProps } from '../aiTriageChatTemplate/type'
import { useCurrentMeta, useCurrentRawData, useCurrentStore } from '@/pages/ai-re-act/hooks/useCurrentDataBySession'
import useCurrentSessionId from '@/pages/ai-re-act/hooks/useCurrentSessionId'
import { useStartAIChat } from '@/pages/ai-re-act/hooks/useStartAIChat'
import { createActiveChatSessionId, onReStart } from '../utils'
import { AIAgentChatLayout } from './AIAgentChatLayout/AIAgentChatLayout'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { getMainOperatorPageBodyContainer } from '@/utils/getMainOperatorPageBodyContainer'
import { isEventForPage, openAIAgentChatTab, takePendingOpenForge } from '../historyChat/HistoryChat'
import { sessionStatusStore, SessionDeleteStatus } from '@/pages/ai-re-act/hooks/sessionStatus/sessionStatusStore'
import { syncAIAgentPageInfo } from '../utils/syncAIAgentPageInfo'
import { isChatSession } from '../utils/isChatSession'
import type { AIChatInputDraft } from '../template/type'

export const AIAgentChat: React.FC<AIAgentChatProps> = memo(({ restoreWelcomeSettings }) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])

  const { activeChat, pageId, pendingChat, openChatInNewTab } = useAIAgentStore()
  const { setActiveChat, getSetting, onStart, onClose, cancelPendingChat } = useAIAgentDispatcher()

  /** 当前对话唯一ID */
  const sessionId = useCurrentSessionId()
  const store = useCurrentStore()
  const meta = useCurrentMeta()
  const execute = useStore(store, (state) => state.execute)

  const aiReActChatRef = useRef<AIChatContentRefProps>(null)
  const aiChatWelcomeRef = useRef<AIChatContentRefProps>(null)

  // 插件并发构建流 hooks
  const [, api] = useMultipleHoldGRPCStream()

  const [mode, setMode] = useState<AIAgentChatMode>('welcome')

  const startChat = useStartAIChat()

  const handleStartTriageChat = useMemoizedFn((data: AIChatSubmitParams, draft?: AIChatInputDraft) => {
    return handleStart(data, 'new', false, draft)
  })

  useEffect(() => {
    if (!isChatSession(activeChat)) {
      setMode(activeChat?.SessionID && meta.pendingWelcomeInput ? 're-act' : 'welcome')
      return
    }
    const sid = activeChat.SessionID
    const isDeleted = (m: Map<string, SessionDeleteStatus>) => m.get(sid) === SessionDeleteStatus.Deleted
    // 恢复标签可能在首次挂载前已被删除，不能只监听后续状态变化。
    if (isDeleted(sessionStatusStore.getState().deleteStatuses)) {
      setActiveChat?.(createWelcomeChat())
      setMode('welcome')
      return
    }
    onSetReAct()
    // 卸载或切换会话后，取消延迟建联。
    let valid = true
    onReStart({
      activeChat,
      onStart,
      shouldStart: () => valid && !isDeleted(sessionStatusStore.getState().deleteStatuses),
    })
    // 打开期间会话在别处被删除：回欢迎页
    const unsubscribe = sessionStatusStore.subscribe((state, prev) => {
      if (isDeleted(state.deleteStatuses) && !isDeleted(prev.deleteStatuses)) {
        setActiveChat?.(createWelcomeChat())
        setMode('welcome')
      }
    })
    return () => {
      valid = false
      unsubscribe()
    }
  }, [activeChat?.SessionID, activeChat?.isDraftSession])

  const onSetReAct = useMemoizedFn(() => {
    setMode('re-act')
  })
  /** 提交直接启动，不等待聊天组件挂载。 */
  const handleStart = useMemoizedFn(
    (
      input: AIChatSubmitParams,
      kind: 'new' | 'resume' = isChatSession(activeChat) ? 'resume' : 'new',
      startInCurrentTab = false,
      draft?: AIChatInputDraft,
    ) => {
      if (!globalSessionEngine.canStartExecutingSession(kind === 'resume' ? sessionId : undefined, true)) return false
      const { sessionId: inputSessionId, ...value } = input
      const target = { kind, sessionId }
      if (kind === 'new' && (!activeChat?.isDraftSession || !sessionId)) {
        target.sessionId = inputSessionId || createActiveChatSessionId()
      }
      const boundSession = pageId
        ? usePageInfo.getState().queryPagesDataById(YakitRoute.AI_Agent, pageId)?.pageParamsInfo.aiAgentPageInfo
            ?.session
        : undefined
      // 项目草稿已有独立标签；再次打开同一会话会命中当前页，随后重置会丢失首问和项目绑定。
      const isBoundDraft = activeChat?.isDraftSession && boundSession?.SessionID === target.sessionId
      if (
        kind === 'new' &&
        openChatInNewTab &&
        !startInCurrentTab &&
        !isBoundDraft &&
        meta.welcomeDraft?.status !== 'recovered'
      ) {
        const targetSession = globalSessionEngine.ensureSession(target.sessionId)
        globalSessionEngine.updateSessionConfig(target.sessionId, getSetting())
        targetSession.meta.pendingWelcomeInput = cloneDeep(input)
        targetSession.meta.welcomeDraft = draft ? { status: 'pending', draft: cloneDeep(draft) } : undefined
        openAIAgentChatTab({ ...activeChat!, SessionID: target.sessionId, isDraftSession: true })
        resetWelcome(true)
        return true
      }
      const recoverDraft = () => {
        meta.welcomeDraft = {
          status: 'recovered',
          draft: draft ?? {
            markdown: value.showQS ?? value.qs,
            selectedMaterials: [],
            hiddenInlineKeys: [],
            selectedResourceIds: { http: [], risk: [] },
            focusMode: value.focusMode,
            enabledCapabilities: value.enabledCapabilities,
          },
        }
        setMode('welcome')
      }
      const outcome = startChat(
        { ...value, target },
        () => {
          meta.welcomeDraft = undefined
          setMode('re-act')
        },
        recoverDraft,
      )
      if (outcome === false) return false
      // 还在等全局配置时保留草稿。确认失败由 recoverDraft 把首问放回欢迎页。
      if (outcome === true) {
        meta.welcomeDraft = undefined
        setMode('re-act')
      }
      return true
    },
  )

  useEffect(() => {
    if (!openChatInNewTab || !meta.pendingWelcomeInput) return
    // 延后领取，StrictMode 的首轮 effect 清理不会丢失首问。
    let disposed = false
    const timer = window.setTimeout(async () => {
      const input = meta.pendingWelcomeInput
      if (!input) return
      const draft = meta.welcomeDraft?.status === 'pending' ? meta.welcomeDraft.draft : undefined
      meta.pendingWelcomeInput = undefined
      if (handleStart(input, 'new', true, draft)) return

      meta.welcomeDraft = {
        status: 'recovered',
        draft: draft ?? {
          markdown: input.showQS ?? input.qs,
          selectedMaterials: [],
          hiddenInlineKeys: [],
          selectedResourceIds: { http: [], risk: [] },
          focusMode: input.focusMode,
          enabledCapabilities: input.enabledCapabilities,
        },
      }
      await restoreWelcomeSettings?.(() => disposed)
      if (!disposed) setMode('welcome')
    }, 0)
    return () => {
      disposed = true
      window.clearTimeout(timer)
    }
  }, [sessionId])

  const resetWelcome = useMemoizedFn((clearInputParams = false) => {
    if (clearInputParams) {
      syncAIAgentPageInfo({
        pageId,
        aiAgentPageInfo: { defualtAIMentionCommandParams: undefined, forgeExec: undefined },
        emitSessionData: false,
      })
    }
    // 首问沿用原草稿 ID，欢迎页的默认配置只写入下一份草稿。
    const welcome = createWelcomeChat()
    globalSessionEngine.updateSessionConfig(welcome.SessionID, {
      ...getSetting(),
      ...newCodingSessionDraft(getSetting()),
      ReviewPolicy: AIAgentSettingDefault.ReviewPolicy,
      AIReviewRiskControlScore: AIAgentSettingDefault.AIReviewRiskControlScore,
      SyncPerceptionTrigger: AIAgentSettingDefault.SyncPerceptionTrigger,
      EnablePlan: AIAgentSettingDefault.EnablePlan,
      SingleModelMode: AIAgentSettingDefault.SingleModelMode,
      DisableMemoryTriage: AIAgentSettingDefault.DisableMemoryTriage,
      EnableFunctionCallMode: AIAgentSettingDefault.EnableFunctionCallMode,
      Strategy: AIAgentSettingDefault.Strategy,
    })
    setActiveChat?.(welcome)
    setMode('welcome')
  })

  const onStop = useMemoizedFn(() => {
    if (pendingChat) {
      cancelPendingChat()
      return
    }
    if (execute && sessionId) {
      onClose([sessionId])
    }
  })

  useEffect(() => {
    getRemoteValue(RemoteAIAgentGV.AIAgentReplaceForgeNoPrompt)
      .then((res) => {
        const replace = res === 'true'
        replaceForgeNoPromptCache.current = replace
        setReplaceForgeNoPrompt(replace)
      })
      .catch(() => {})
    getRemoteValue(RemoteAIAgentGV.AIAgentReplaceToolNoPrompt)
      .then((res) => {
        const replace = res === 'true'
        replaceToolNoPromptCache.current = replace
        setReplaceToolNoPrompt(replace)
      })
      .catch(() => {})
  }, [])

  //#region 使用 AI-Forge 模板/Tool 相关逻辑
  const [activeTool, setActiveTool] = useState<AITool>()
  const [replaceToolShow, setReplaceToolShow] = useState<boolean>(false)
  // 是否直接替换当前使用的tool，而不出现二次确认框
  const [replaceToolNoPrompt, setReplaceToolNoPrompt] = useState(false)

  const [activeForge, setActiveForge] = useState<AIForge>()
  const [replaceShow, setReplaceShow] = useState<boolean>(false)
  // 是否直接替换当前使用的forge模板，而不出现二次确认框
  const [replaceForgeNoPrompt, setReplaceForgeNoPrompt] = useState(false)

  const wrapperRef = useRef<HTMLDivElement>(null)
  const [inViewPort = true] = useInViewport(wrapperRef)
  const replaceForge = useRef<AIForge>()
  const replaceTool = useRef<AITool>()
  // 储存 replaceForgeNoPrompt 存放到缓存里值，阻止多次设置重复值
  const replaceForgeNoPromptCache = useRef(false)
  // 储存 replaceToolNoPrompt 存放到缓存里值，阻止多次设置重复值
  const replaceToolNoPromptCache = useRef(false)

  useEffect(() => {
    // ai-re-act 页面左侧侧边栏向 chatUI 发送的事件
    emiter.on('onReActChatEvent', onEvents)
    return () => {
      emiter.off('onReActChatEvent', onEvents)
    }
  }, [])

  const onEvents = useMemoizedFn((res) => {
    try {
      const data = JSON.parse(res) as AIAgentTriggerEventInfo
      if (!data.type) return
      if (!isEventForPage(data, pageId)) return
      switch (data.type as ReActChatEventEnum) {
        // 新开聊天对话窗
        case ReActChatEventEnum.NEW_CHAT:
          resetWelcome()
          break
        // 替换当前使用的 forge 模板
        case ReActChatEventEnum.OPEN_FORGE_FORM:
          {
            const { value: forgeValue } = data.params || {}
            handleClearActiveTool()
            handleTriggerExecForge(forgeValue, data.useForge)
          }
          break
        // 替换当前使用的 ai tool
        case ReActChatEventEnum.USE_AI_TOOL:
          {
            const { value: toolValue } = data.params || {}
            handleClearActiveForge()
            handleAITool(toolValue)
          }
          break

        default:
          break
      }
    } catch (error) {}
  })

  /** 从别的元素上触发使用 forge 模板的功能 */
  const handleTriggerExecForge = useMemoizedFn((forge: AIForge, useForge?: boolean) => {
    if (!forge || !forge.Id) {
      yakitNotify('error', t('AIAgentChat.templateDataError'))
      return
    }
    if (!execute) {
      handleReplaceActiveForge(forge, useForge)
    } else {
      const m = YakitModalConfirm({
        title: (modalT) => modalT('AIAgentChat.switchForgeTemplate'),
        width: 420,
        footer: undefined,
        footerStyle: { padding: '0 24px 24px' },
        content: (modalT) => (
          <div className={styles['forge-modal-content']}>
            <Trans
              i18nKey="AIAgentChat.interruptConfirm"
              ns="aiAgent"
              components={{
                code: <b></b>,
              }}
            />
            <b>
              {forge.ForgeVerboseName}({forge.ForgeName})
            </b>
            {modalT('AIAgentChat.forgeTemplate')}
          </div>
        ),
        onOk: () => {
          m.destroy()
          onStop()
          handleReplaceActiveForge(forge, useForge)
        },
        onCancel: () => {
          m.destroy()
        },
      })
    }
  })

  useEffect(() => {
    // StrictMode 双 mount：延后 take，cleanup 清掉定时器，避免第一次就吃掉 pending
    const timer = window.setTimeout(() => {
      const pending = takePendingOpenForge()
      if (pending) handleTriggerExecForge(pending.forge, pending.useForge)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  const handleAITool = useMemoizedFn((toolValue: AITool) => {
    if (!toolValue || !toolValue.ID) {
      yakitNotify('error', t('AIAgentChat.templateDataError'))
      return
    }
    if (!execute) {
      handleReplaceActiveTool(toolValue.ID)
    } else {
      const m = YakitModalConfirm({
        title: (modalT) => modalT('AIAgentChat.executeTool'),
        width: 420,
        footer: undefined,
        footerStyle: { padding: '0 24px 24px' },
        content: (modalT) => (
          <div className={styles['forge-modal-content']}>
            {execute ? (
              <>
                <Trans
                  i18nKey="AIAgentChat.interruptConfirm"
                  ns="aiAgent"
                  components={{
                    code: <b></b>,
                  }}
                />
                <b>
                  {toolValue.VerboseName}({toolValue.Name})
                </b>
                {modalT('AIAgentChat.forgeTemplate')}
              </>
            ) : (
              <>
                {modalT('AIAgentChat.confirmExecute')}
                {toolValue.VerboseName}({toolValue.Name}){modalT('AIAgentChat.toolSuffix')}
              </>
            )}
          </div>
        ),
        onOk: () => {
          m.destroy()
          onStop()
          handleReplaceActiveTool(toolValue.ID)
        },
        onCancel: () => {
          m.destroy()
        },
      })
    }
  })

  const handleClearActiveForge = useMemoizedFn(() => {
    setActiveForge(undefined)
  })

  const handleClearActiveTool = useMemoizedFn(() => {
    setActiveTool(undefined)
  })

  const handleSubmitForge = useMemoizedFn((data: AIForgeFormSubmitParamsProps) => {
    const { request, formValue } = data
    const description = `${t('AIAgentChat.useForgeTask', { name: request.ForgeName || '' })}${
      formValue ? t('AIAgentChat.params') : ''
    }`

    const params: AIInputWithParamsTemplate = {
      description,
      param: formValue ?? {},
    }
    const qs = aiInputWithParamsTemplate(params)
    if (!handleStart({ qs })) return
    handleClearActiveForge()
  })

  const handleSubmitTool = useMemoizedFn((question: string) => {
    if (!activeTool) {
      yakitNotify('warning', t('AIAgentChat.toolInfoError'))
      return
    }
    const qs = `${t('AIAgentChat.useToolTask', {
      name: `${activeTool.VerboseName || activeTool.Name}`,
    })}${question ? `${t('AIAgentChat.input')}${question}` : ''}`
    if (!handleStart({ qs })) return
    handleClearActiveTool()
  })

  const handleReplaceActiveForge = useMemoizedFn(async (forge: AIForge, useForge?: boolean) => {
    try {
      const forgeID = Number(forge.Id) || 0
      if (!forgeID) {
        yakitNotify('error', t('AIAgentChat.templateErrorWithId', { id: forgeID }))
        return
      }
      let forgeInfo = cloneDeep(forge)
      if (!useForge) {
        const res = await grpcGetAIForge({ ID: forgeID })
        forgeInfo = cloneDeep(res)
      }
      if (!activeForge) setActiveForge(forgeInfo)
      else {
        if (forgeInfo.Id === activeForge.Id) {
          // 同一个forge模板, 检查名字和参数是否一至
          let isReplace = false
          isReplace = forgeInfo.ForgeName !== activeForge.ForgeName
          isReplace = !isEqual(forgeInfo.ParamsUIConfig, activeForge.ParamsUIConfig)
          if (isReplace) setActiveForge(forgeInfo)
        } else {
          // 不同forge模板，弹出提示框是否替换
          if (replaceForgeNoPrompt) {
            setActiveForge({ ...forgeInfo })
          } else {
            replaceForge.current = { ...forgeInfo }
            if (!replaceForgeNoPromptCache.current) setReplaceShow(true)
          }
        }
      }
    } catch (error) {}
  })
  const handleReplaceActiveTool = useMemoizedFn((id: number) => {
    const toolId = Number(id) || 0
    if (!toolId) {
      yakitNotify('error', t('AIAgentChat.toolErrorWithId', { id }))
      return
    }

    grpcGetAIToolById(toolId)
      .then((res) => {
        if (!res) return
        const toolInfo = cloneDeep(res)
        if (!activeTool) setActiveTool(toolInfo)
        else if (replaceToolNoPrompt) {
          setActiveTool(toolInfo)
        } else {
          replaceTool.current = { ...toolInfo }
          if (!replaceToolNoPromptCache.current) setReplaceToolShow(true)
        }
      })
      .catch(() => {})
  })
  const handleSetReplaceToolNoPrompt = useMemoizedFn(() => {
    if (replaceToolNoPrompt && !replaceToolNoPromptCache.current) {
      replaceToolNoPromptCache.current = true
      setRemoteValue(RemoteAIAgentGV.AIAgentReplaceToolNoPrompt, 'true')
    }
  })

  const handleSetReplaceForgeNoPrompt = useMemoizedFn(() => {
    if (replaceForgeNoPrompt && !replaceForgeNoPromptCache.current) {
      replaceForgeNoPromptCache.current = true
      setRemoteValue(RemoteAIAgentGV.AIAgentReplaceForgeNoPrompt, 'true')
    }
  })
  const handleReplaceOK = useMemoizedFn(() => {
    setActiveForge(cloneDeep(replaceForge.current))
    handleSetReplaceForgeNoPrompt()
    handleReplaceCancel()
  })
  const handleReplaceToolOK = useMemoizedFn(() => {
    setActiveTool(cloneDeep(replaceTool.current))
    handleSetReplaceToolNoPrompt()
    handleReplaceToolCancel()
  })
  const handleReplaceCancel = useMemoizedFn(() => {
    replaceForge.current = undefined
    setReplaceShow(false)
  })
  const handleReplaceToolCancel = useMemoizedFn(() => {
    replaceTool.current = undefined
    setReplaceToolShow(false)
  })
  // #endregion

  const [visible, setVisible] = useSafeState(false)
  const { clearAll } = useKnowledgeBase()

  const closeThisTab = useMemoizedFn(() => {
    emiter.emit('closePage', JSON.stringify({ route: YakitRoute.AI_Agent, routeKey: pageId || YakitRoute.AI_Agent }))
  })

  const closePage = useMemoizedFn(() => {
    if (api.tokens.length > 0) {
      setVisible(true)
      return
    }
    clearAll()
    closeThisTab()
  })

  const onClosePageRepository = useMemoizedFn((routeKey?: string) => {
    if (routeKey && pageId && routeKey !== pageId) return
    const ownerPageId = pageId || YakitRoute.AI_Agent
    if (globalSessionEngine.hasWorkingSessionOnPage(YakitRoute.AI_Agent, ownerPageId)) {
      const m = YakitModalConfirm({
        width: 420,
        content: t('AIAgentChat.closeStopsRunningSession'),
        showConfirmLoading: true,
        onOk: async () => {
          // 先停会话再关 Tab：等收尾（引擎 end 回执通常 ~1s）；超时关页不影响正确性——
          // 冻结已同步生效、剩余收尾转后台、重开有 whenSessionClosed 兜底
          await Promise.race([
            globalSessionEngine.onPageUnload(YakitRoute.AI_Agent, ownerPageId),
            new Promise((resolve) => setTimeout(resolve, 1000)),
          ])
          m.destroy()
          closePage()
        },
        onCancel: () => {
          m.destroy()
        },
      })
      return
    }
    closePage()
  })

  useEffect(() => {
    emiter.on('onClosePageRepository', onClosePageRepository)
    return () => {
      emiter.off('onClosePageRepository', onClosePageRepository)
    }
  }, [])

  const onOK = async () => {
    try {
      await Promise.all(api.tokens.map((token) => apiCancelDebugPlugin(token)))
      api.clearAllStreams()
      clearAll()
      closeThisTab()
    } catch (e) {
      failed(t('AIAgentChat.cancelBuildPluginFailed', { error: e + '' }))
    }
  }

  const onCancel = () => {
    setVisible(false)
  }

  const onChat = useMemoizedFn(() => {
    onSetReAct()
  })

  useEffect(() => {
    emiter.on('defualtAIMentionCommandParams', konwledgeInputStringFn)
    return () => {
      emiter.off('defualtAIMentionCommandParams', konwledgeInputStringFn)
    }
  }, [])

  const konwledgeInputStringFn = useMemoizedFn((params: string) => {
    const currentRef = mode === 'welcome' ? aiChatWelcomeRef : aiReActChatRef
    try {
      const data: PageNodeItemProps['pageParamsInfo']['aiAgentPageInfo'] & { pageId?: string } = JSON.parse(params)
      if (!isEventForPage(data, pageId)) return
      if (data?.defualtAIMentionCommandParams && Array.isArray(data.defualtAIMentionCommandParams)) {
        data.defualtAIMentionCommandParams.forEach((item) => {
          currentRef.current?.setValue('')
          currentRef.current?.setMention?.({
            mentionId: item.mentionId,
            mentionType: item.mentionType,
            mentionName: item.mentionName,
          })
        })
      }
    } catch (error) {}
  })

  useEffect(() => {
    if (!pageId) return
    const initialPageInfo = usePageInfo.getState().queryPagesDataById(YakitRoute.AI_Agent, pageId)
      ?.pageParamsInfo.aiAgentPageInfo
    if (!initialPageInfo?.defualtAIMentionCommandParams) return
    // 欢迎页是 lazy 组件，等输入框 ref 挂上再注入；cleanup 清定时器，StrictMode 不会双注入
    let tries = 0
    const timer = window.setInterval(() => {
      const currentRef = mode === 'welcome' ? aiChatWelcomeRef : aiReActChatRef
      if (!currentRef.current && ++tries < 60) return
      window.clearInterval(timer)
      konwledgeInputStringFn(JSON.stringify({ ...initialPageInfo, pageId }))
    }, 50)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (inViewPort) {
      getAIModelListOption()
    }
  }, [inViewPort])

  const getAIModelListOption = useDebounceFn(
    () => {
      isForcedSetAIModal({
        t,
        pageKey: 'ai-agent',
        mountContainer: getMainOperatorPageBodyContainer(),
        isOpen: true,
      })
    },
    { leading: true },
  ).run

  return (
    <div ref={wrapperRef} className={styles['ai-agent-chat']}>
      <AIAgentChatLayout
        mode={mode}
        initialDraft={meta.welcomeDraft?.status === 'recovered' ? meta.welcomeDraft.draft : undefined}
        onTriageSubmit={handleStartTriageChat}
        onSetReAct={onSetReAct}
        aiChatWelcomeRef={aiChatWelcomeRef}
        aiReActChatRef={aiReActChatRef}
        onChat={onChat}
        wrapperRef={wrapperRef}
        activeForge={activeForge}
        activeTool={activeTool}
        onClearActiveForge={handleClearActiveForge}
        onSubmitForge={handleSubmitForge}
        onClearActiveTool={handleClearActiveTool}
        onSubmitTool={handleSubmitTool}
      />
      <YakitHint
        getContainer={wrapperRef.current || undefined}
        visible={replaceShow}
        title={t('AIAgentChat.warning')}
        content={t('AIAgentChat.replaceSkillTemplateConfirm')}
        footerExtra={
          <YakitCheckbox checked={replaceForgeNoPrompt} onChange={(e) => setReplaceForgeNoPrompt(e.target.checked)}>
            {t('YakitModal.doNotRemindAgain')}
          </YakitCheckbox>
        }
        okButtonText={t('YakitButton.replace')}
        onOk={handleReplaceOK}
        cancelButtonText={t('YakitButton.cancel')}
        onCancel={handleReplaceCancel}
      />
      <YakitHint
        getContainer={wrapperRef.current || undefined}
        visible={replaceToolShow}
        title={t('AIAgentChat.warning')}
        content={t('AIAgentChat.replaceToolConfirm')}
        footerExtra={
          <YakitCheckbox checked={replaceToolNoPrompt} onChange={(e) => setReplaceToolNoPrompt(e.target.checked)}>
            {t('YakitModal.doNotRemindAgain')}
          </YakitCheckbox>
        }
        okButtonText={t('YakitButton.replace')}
        onOk={handleReplaceToolOK}
        cancelButtonText={t('YakitButton.cancel')}
        onCancel={handleReplaceToolCancel}
      />
      <YakitHint
        visible={visible}
        // heardIcon={<OutlineLoadingIcon className={styles["icon-rotate-animation"]} />}
        title={t('AIAgentChat.knowledgeNotBuiltTitle')}
        content={t('AIAgentChat.knowledgeNotBuiltDesc')}
        okButtonText={t('YakitButton.closeNow')}
        onOk={() => onOK?.()}
        cancelButtonText={t('YakitButton.remindMeLater')}
        onCancel={onCancel}
      />
    </div>
  )
})

export const AIReActTaskChatReview: React.FC<AIReActTaskChatReviewProps> = React.memo((props) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const { footerExtra } = props
  const [collapsedReviewKey, setCollapsedReviewKey] = useState<string>()

  const store = useCurrentStore()
  const rawData = useCurrentRawData()
  const meta = useCurrentMeta()
  const { token, renderNum } = useStore(store, (state) => state.currentReviewDetail)
  const currentPlanReviewExtraUpdate = useStore(store, (state) => state.currentPlanReviewExtraUpdate)

  const reviewInfo = rawData.contents.get(token)
  // 同一 ID 重新下发的审批也要隔离。原对象上的评分更新只改变 renderNum，保留编辑状态。
  const reviewKey = useCreation(() => reviewInfo && uniqueId(`${token}:`), [token, reviewInfo])
  const expand = collapsedReviewKey !== reviewKey

  const planReviewTreeKeywordsMap = useCreation(() => {
    return meta.planReviewExtraData
  }, [currentPlanReviewExtraUpdate])

  const handleExpand = useMemoizedFn(() => {
    setCollapsedReviewKey(expand ? reviewKey : undefined)
  })
  const renderFooter = useMemoizedFn((node) => {
    return (
      <div className={styles['review-footer-box']}>
        <YakitButton
          type="text2"
          icon={
            expand ? (
              <ChevronDoubleDownOutlined color="currentColor" />
            ) : (
              <ChevronDoubleUpOutlined color="currentColor" />
            )
          }
          onClick={handleExpand}
        >
          {expand ? t('AIReActTaskChatReview.hideReview') : t('AIReActTaskChatReview.expandReview')}
        </YakitButton>
        <div className={styles['review-footer-extra']}>{footerExtra ? footerExtra(node) : node}</div>
      </div>
    )
  })
  if (!reviewInfo) return null
  return (
    <div className={styles['review-box']}>
      <div
        className={classNames(styles['review-border-shadow'], {
          [styles['review-mini']]: !expand,
        })}
      >
        <div className={styles['review-wrapper']}>
          <AIReActChatReview
            key={reviewKey}
            chatType={reviewInfo.chatType}
            info={reviewInfo}
            planReviewTreeKeywordsMap={planReviewTreeKeywordsMap}
            renderFooterExtra={renderFooter}
            expand={expand}
            className={styles['review-body']}
            renderNum={renderNum}
          />
        </div>
      </div>
    </div>
  )
})
