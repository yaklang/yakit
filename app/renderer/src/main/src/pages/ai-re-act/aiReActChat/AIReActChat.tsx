import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'

import styles from './AIReActChat.module.scss'
import type { AINotifyMessageProps, AIReActChatProps, AISendResProps } from './AIReActChatType'
import { AIReActChatContents } from '../aiReActChatContents/AIReActChatContents'
import SessionQuestionNavigation from '@/pages/ai-agent/aiChatContent/session-question-navigation/SessionQuestionNavigation'
import type { AIReActChatContentsRef } from '../aiReActChatContents/AIReActChatContentsType'
import type { AIChatTextareaRefProps, AIChatTextareaSubmit } from '@/pages/ai-agent/template/type'
import { useControllableValue, useCreation, useInViewport, useMemoizedFn } from 'ahooks'
import useListenWidth from '@/pages/pluginHub/hooks/useListenWidth'
import { yakitNotify } from '@/utils/notification'
import useAIAgentStore from '@/pages/ai-agent/useContext/useStore'
import classNames from 'classnames'
import { ChevrondownButton } from './AIReActComponent'
import { AINotifyType } from '../hooks/grpcApi'
import type { AIInputEvent } from '../hooks/grpcApi'
import { AITaskQuery } from '@/pages/ai-agent/components/aiTaskQuery/AITaskQuery'
import type { AIChatSubmitParams } from '@/pages/ai-agent/aiAgentChat/type'
import { createActiveChatSessionId, getAIReActRequestParams } from '@/pages/ai-agent/utils'
import { isChatSession } from '@/pages/ai-agent/utils/isChatSession'
import useAIAgentDispatcher from '@/pages/ai-agent/useContext/useDispatcher'
import useAINodeLabel from '../hooks/useAINodeLabel'
import { useStore as useUserStore } from '@/store'
import emiter from '@/utils/eventBus/eventBus'
import { useCurrentStore } from '../hooks/useCurrentDataBySession'
import { useStore } from 'zustand'
import { AIReactChatTextarea } from './aiReactChatTextarea/AIReactChatTextarea'
import { AIReActChatHeader } from './aiReActChatHeader/AIReActChatHeader'
import { AIToDoListWrapper } from './aiToDoListWrapper/AIToDoListWrapper'
import { AIReActTaskChatReview } from '@/pages/ai-agent/aiAgentChat/AIAgentChat'
import { globalSessionEngine } from '../hooks/ChatMultiSessionController'
import { AIRightPanel } from '../aiRightPanel/AIRightPanel'
import {
  ExclamationCircleOutlined,
  ExclamationOutlined,
  HourglassOutlined,
  XOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { useStartAIChat } from '../hooks/useStartAIChat'
import { isCommunityEdition } from '@/utils/envfile'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { ClarificationPanel } from '../clarification/ClarificationPanel/ClarificationPanel'

export const AIReActChat: React.FC<AIReActChatProps> = React.memo(
  forwardRef((props, ref) => {
    const {
      chatContainerClassName,
      chatContainerHeaderClassName,
      showAIRightPanel,
      title,
      sendRequest,
      startRequest,
      externalParameters,
      rightPanelLayoutRef,
    } = props
    const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
    const { onSend } = useAIAgentDispatcher()

    const store = useCurrentStore()

    const wrapperRef = useRef<HTMLDivElement>(null)
    const wrapperWidth = useListenWidth(wrapperRef)
    const [inViewPort = true] = useInViewport(wrapperRef)

    const [showFreeChat, setShowFreeChat] = useControllableValue<boolean>(props, {
      defaultValue: true,
      valuePropName: 'showFreeChat',
      trigger: 'setShowFreeChat',
    })

    const { activeChat, setting, pendingChat } = useAIAgentStore()
    const inputGeneration = useRef(0)
    useEffect(() => {
      return () => {
        inputGeneration.current += 1
      }
    }, [activeChat?.SessionID])

    const aiChatTextareaRef = useRef<AIChatTextareaRefProps>({
      setMention: () => {},
      setValue: () => {},
      getValue: () => {},
    })
    useEffect(() => {
      if (activeChat?.SessionID) {
        // 关键词: flushSync warning, Milkdown ReactRenderer, prosemirror-adapter flushSync
        // setEditorValue 内部会 view.dispatch(tr), 经 ProseMirror updateState -> updatePluginViews
        // 触发 @prosemirror-adapter/react 的 ReactRenderer.update, 内部会 flushSync 重新渲染 portal.
        // 而本段处于 useEffect(passive mount) 阶段, React 已经在渲染中, 同步 dispatch 会让第三方库的
        // flushSync 撞上 "React cannot flush when React is already rendering" 警告.
        // 用 queueMicrotask 把 dispatch 推迟到当前渲染周期之后, 时序最接近原行为.
        // cancelled 守卫: 防止微任务执行前组件已卸载, 避免对已销毁的 editor 做无意义写入.
        let cancelled = false
        queueMicrotask(() => {
          if (!cancelled) {
            aiChatTextareaRef.current?.setValue('')
          }
        })
        return () => {
          cancelled = true
        }
      }
    }, [activeChat?.SessionID])

    // #region
    /**
     * 1.切换Session后设置当前选中的 SessionID ，如果该组件被卸载意外着当前没有任何对话在显示
     * 2.当该组件从不可见变可见的时候，需要设置当前选中的 SessionID
     * */
    useEffect(() => {
      if (activeChat?.SessionID) {
        globalSessionEngine?.setActiveShowSession(activeChat?.SessionID)
      }
      return () => {
        globalSessionEngine?.setActiveShowSession('')
      }
    }, [activeChat?.SessionID])
    useEffect(() => {
      if (inViewPort) {
        globalSessionEngine?.setActiveShowSession(activeChat?.SessionID ?? '')

        return () => {
          globalSessionEngine?.setActiveShowSession('')
        }
      }
    }, [inViewPort])
    //#endregion
    // #region 问题相关逻辑
    const startChat = useStartAIChat({
      startRequest,
      setMention: (value) => aiChatTextareaRef.current?.setMention(value),
    })
    const handleStart = useMemoizedFn((input: AIChatSubmitParams, onAccepted?: () => void) => {
      const { sessionId, ...value } = input
      return startChat(
        {
          ...value,
          target: isChatSession(activeChat)
            ? { kind: 'resume', sessionId: activeChat.SessionID }
            : { kind: 'new', sessionId: activeChat?.SessionID || sessionId || createActiveChatSessionId() },
        },
        onAccepted,
      )
    })

    useImperativeHandle(ref, () => {
      return {
        setValue: (value) => aiChatTextareaRef.current?.setValue(value),
        getValue: () => aiChatTextareaRef.current?.getValue(),
        setMention: (value) => aiChatTextareaRef.current?.setMention(value),
        handleStart: (value) => handleStart(value),
      }
    }, [])
    /**自由对话 */
    const handleSend = useMemoizedFn((data: AIChatSubmitParams, onAccepted?: () => void) => {
      if (!activeChat?.SessionID) return false
      const sendChat = () => {
        const { attachedResourceInfo } = getAIReActRequestParams(data)
        const chatMessage: AIInputEvent = {
          IsFreeInput: true,
          FreeInput: data.qs,
          AttachedResourceInfo: attachedResourceInfo,
          FocusModeLoop: data.focusMode,
        }
        const onSendChat = (res: AISendResProps) => {
          const { params } = res
          const accepted = onSend({
            token: activeChat.SessionID,
            type: 'casual',
            params: {
              IsFreeInput: true,
              ...params,
            },
          })
          if (accepted === false) return false
          onAccepted?.()
          emiter.emit('sessionData', JSON.stringify({ type: 'refresh', sessionId: activeChat.SessionID }))
          return true
        }
        if (sendRequest) {
          sendRequest?.({ params: chatMessage })
            .then((res) => {
              const { params } = res
              // 发送到服务端
              onSendChat({
                params,
              })
            })
            .catch(() => {
              onSendChat({
                params: chatMessage,
              })
            })
          return true
        } else {
          return onSendChat({
            params: chatMessage,
          })
        }
      }
      try {
        return sendChat()
      } catch (error) {
        return false
      }
    })

    // #endregion

    const isShowRetract = useCreation(() => {
      return showFreeChat
    }, [showFreeChat])
    const isShowExpand = useCreation(() => {
      return !showFreeChat
    }, [showFreeChat])

    const onSetQuestion = useMemoizedFn((value: string) => {
      aiChatTextareaRef?.current?.setValue(value ?? '')
    })

    // 初始化 AI ReAct
    const handleSubmit = useMemoizedFn((value: AIChatTextareaSubmit) => {
      if (pendingChat?.status === 'connecting') return
      if (!setting) {
        yakitNotify('error', '请先配置 AI ReAct 参数')
        return
      }
      const generation = inputGeneration.current
      const onAccepted = () => {
        if (generation !== inputGeneration.current) return
        onSetQuestion('')
        externalParameters?.onAfterSubmit?.()
      }
      if (store.getState().execute) {
        handleSend(value, onAccepted)
      } else {
        handleStart(value, onAccepted)
      }
    })

    const aiReActChatContentsRef = useRef<AIReActChatContentsRef>(null)
    const [visibleQuestions, setVisibleQuestions] = useState<ReadonlySet<string>>(() => new Set())
    const hasQuestionNavigationWidth = wrapperWidth >= 880
    const scrollToItemIndex = useMemoizedFn<AIReActChatContentsRef['scrollToItemIndex']>((index, behavior) => {
      aiReActChatContentsRef.current?.scrollToItemIndex(index, behavior)
    })

    return (
      <>
        <div
          ref={rightPanelLayoutRef}
          className={classNames(styles['ai-re-act'], {
            [styles['content-re-act-side']]: isShowRetract,
            [styles['content-re-act-side-hidden']]: isShowExpand,
          })}
        >
          <div
            ref={wrapperRef}
            className={classNames(styles['ai-re-act-chat'], {
              [styles['ai-re-act-chat-hidden']]: !showFreeChat,
            })}
          >
            {hasQuestionNavigationWidth && (
              <SessionQuestionNavigation
                key={pendingChat?.streamToken || activeChat?.viewKey || activeChat?.SessionID}
                visibleQuestions={visibleQuestions}
                scrollToItemIndex={scrollToItemIndex}
              />
            )}
            <div className={styles['chat-layout-wrapper']}>
              <div className={classNames(styles['chat-container'], chatContainerClassName)}>
                {title && (
                  <AIReActChatHeader
                    title={title}
                    chatContainerHeaderClassName={chatContainerHeaderClassName}
                    isShowRetract={isShowRetract}
                    externalParameters={externalParameters}
                    scrollToItemIndex={scrollToItemIndex}
                  />
                )}
                <AIToDoListWrapper />
                <AIReActChatContents
                  ref={aiReActChatContentsRef}
                  onVisibleQuestionsChange={hasQuestionNavigationWidth ? setVisibleQuestions : undefined}
                />
                {pendingChat?.status === 'failed' &&
                  !pendingChat.data?.rawData.contents.has(
                    `coding-worktree:${pendingChat.data.request.TimelineSessionID}`,
                  ) && (
                    <div className={styles['connection-error']} role="status">
                      {pendingChat.error || t('ChatSessionNotify.connectionStopped')}
                      <YakitButton
                        type="text"
                        onClick={() => {
                          pendingChat.retry?.()
                        }}
                      >
                        {t('YakitButton.retry')}
                      </YakitButton>
                    </div>
                  )}
                <div className={styles['chat-review-container']}>
                  <AIReActTaskChatReview />
                </div>
              </div>
              <div className={classNames(styles['chat-footer'])}>
                <div className={styles['footer-body']}>
                  <ClarificationPanel />
                  <div className={styles['footer-inputs']}>
                    <AITaskQuery />
                    <div className={classNames(styles['footer-inputs-file-list'])}>
                      <AINotifyMessage />
                      <AIReactChatTextarea
                        ref={aiChatTextareaRef}
                        handleSubmit={handleSubmit}
                        externalParameters={externalParameters}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          {showAIRightPanel && showFreeChat && <AIRightPanel layoutRef={wrapperRef} />}
          <div className={styles['open-wrapper']} onClick={() => setShowFreeChat(true)}>
            <ChevrondownButton />
            <div className={styles['text']}>自由对话</div>
          </div>
        </div>
      </>
    )
  }),
)

const AINotifyMessage: React.FC<AINotifyMessageProps> = React.memo(() => {
  const store = useCurrentStore()
  const execute = useStore(store, (state) => state.execute)
  const notifyMessage = useStore(store, (state) => state.notifyMessage)
  const { t } = useI18nNamespaces(['layout', 'yakitUi'])

  const { nodeLabel } = useAINodeLabel(notifyMessage?.label)

  const notifyIcon = useCreation(() => {
    switch (notifyMessage?.type) {
      case AINotifyType.notify429TypeRateLimited:
        return <HourglassOutlined className={classNames(styles['notify-icon'], styles['notify-icon-yellow'])} />
      case AINotifyType.notify429TypeQuotaExceeded:
        return <ExclamationOutlined className={classNames(styles['notify-icon'], styles['notify-icon-error'])} />
      default:
        return <ExclamationCircleOutlined className={classNames(styles['notify-icon'], styles['notify-icon-yellow'])} />
    }
  }, [notifyMessage?.type])

  const isLogin = useUserStore((state) => state.userInfo.isLogin)
  const isQuotaExceeded = notifyMessage?.type === AINotifyType.notify429TypeQuotaExceeded && isCommunityEdition() // yakit/IRify/MEMFIT 得社区版才有这个充值按钮

  const onClose = () => {
    store.getState().updateState({ notifyMessage: null })
  }
  return (execute || isQuotaExceeded) && notifyMessage?.content ? (
    <div className={styles['notify-message']}>
      <div className={styles['notify-label']}>
        {notifyIcon}
        {nodeLabel}
      </div>
      <div className={styles['content-wrapper']}>
        <div className={styles['marquee-inner']}>
          <div className={styles['content']}>{notifyMessage?.content}</div>
          <div aria-hidden="true" className={styles['content']}>
            {notifyMessage?.content}
          </div>
        </div>
      </div>
      <div className={styles['notify-actions']}>
        {isQuotaExceeded && isLogin && (
          <YakitButton type="outline1" onClick={() => emiter.emit('onOpenApiKeysList', '')}>
            {t('CeUserMenu.changeApiKey')}
          </YakitButton>
        )}
        {isQuotaExceeded && (
          <YakitButton type="primary" onClick={() => emiter.emit('onOpenRecharge', '')}>
            {t('CeUserMenu.recharge')}
          </YakitButton>
        )}
        <YakitButton type="text" aria-label={t('YakitButton.close')} icon={<XOutlined />} onClick={onClose} />
      </div>
    </div>
  ) : (
    <></>
  )
})
