import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import useAIAgentStore from '../useContext/useStore'
import useAIAgentDispatcher from '../useContext/useDispatcher'
import { createWelcomeChat, ReActChatEventEnum } from '../defaultConstant'
import { DesktopComputerOutlined, MessageCirclePlusOutlined, SearchOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { DingTalkSocialColorful, FeishuSocialColorful } from '@yakit-libs/yakit-ui-icons/colorful'
import { Tooltip } from 'antd'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitRoundCornerTag } from '@/components/yakitUI/YakitRoundCornerTag/YakitRoundCornerTag'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import styles from './HistoryChat.module.scss'
import emiter from '@/utils/eventBus/eventBus'
import { grpcDeleteAISession } from '../grpc'
import type { AISession } from '../type/aiChat'
import type { AIForge } from '../type/forge'
import HistoryChatList from './HistoryChatList/HistoryChatList'
import ClearHistoryChatsButton from './ClearHistoryChatsButton'
import AIAgentSideBox from '../components/aiAgentSideBox/AIAgentSideBox'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import useSessionList from './HistoryChatList/hook/useSessionList'
import { type AISource } from '@/pages/ai-re-act/hooks/grpcApi'
import { YakitRoute } from '@/enums/yakitRoute'
import { JSONParseLog } from '@/utils/tool'
import { getMainOperatorPageBodyContainer } from '@/utils/getMainOperatorPageBodyContainer'
import classNames from 'classnames'
import { useUpdateEffect, useMemoizedFn, useDebounce, useInViewport } from 'ahooks'
import {
  filterHistorySessionsBySource,
  getHistorySourceQueryPlatform,
  getHistorySourceQuerySources,
  type HistorySourceFilter,
} from './source'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { syncAIAgentPageInfo } from '../utils/syncAIAgentPageInfo'
import { isChatSession } from '../utils/isChatSession'
import { alignCurrentWorkspace } from '../aiWorkspace/alignCurrentWorkspace'
import { mergeAISessionUpdate } from './mergeAISessionUpdate'
import { CodingProjects } from '../coding/CodingProjects'
import { useExperimentalCoding } from '../coding/experimentalCodingStore'
import { newCodingSessionDraft } from '../coding/binding'
import type { AIAgentSetting } from '../aiAgentType'

const HISTORY_SOURCE_FILTER_OPTIONS: {
  key: HistorySourceFilter
  titleKey: string
  icon: ReactNode
}[] = [
  { key: 'local', titleKey: 'HistoryChat.localSessions', icon: <DesktopComputerOutlined color="currentColor" /> },
  { key: 'feishu', titleKey: 'HistoryChat.feishuSessions', icon: <FeishuSocialColorful /> },
  { key: 'dingtalk', titleKey: 'HistoryChat.dingtalkSessions', icon: <DingTalkSocialColorful /> },
]

const IM_HISTORY_REFRESH_INTERVAL_MS = 5000

interface SessionDataPayload {
  type: 'refresh' | 'loadNextPage' | 'clear' | 'prependSession' | 'updateSession'
  payload?: AISession
  updates?: Partial<AISession>
  sessionId?: string
  selectFirst?: boolean
  /** 刷新后需要选中的会话 ID（优先级高于 selectFirst） */
  selectSessionId?: string
}

/** 向对话框组件进行事件触发的通信；AI Agent 一级页新开 Tab */
export const openAIAgentChatTab = (session?: AISession) => {
  if (isChatSession(session)) alignCurrentWorkspace(session.WorkSpaceId)
  emiter.emit(
    'openPage',
    JSON.stringify({
      route: YakitRoute.AI_Agent,
      params: { aiAgentPageInfo: session ? { session } : {} },
    }),
  )
}

/** 多开 Tab 事件闸门：pageId 一致才放行；pageId 为空的事件与不在本实例注册的（无 pageId）一律丢弃 */
export const isEventForPage = <T extends { pageId?: string }>(data: T | undefined, pageId: string | undefined) =>
  !!pageId && data?.pageId === pageId

/** 跨页「保存并执行」：先记下 forge，新 Tab 挂上后再取走（mitt 发早了会被丢掉） */
let pendingOpenForge: { forge: AIForge; useForge?: boolean } | undefined

export const openAIAgentWithForge = (forge: AIForge, useForge?: boolean) => {
  // 后一次覆盖前一次，避免连点被挡；StrictMode 由 AIAgentChat 延后 take 兜底
  pendingOpenForge = { forge, useForge }
  openAIAgentChatTab()
}

export const takePendingOpenForge = () => {
  const next = pendingOpenForge
  pendingOpenForge = undefined
  return next
}

export const onNewChat = (openNewTab?: boolean, pageId?: string, setting?: AIAgentSetting) => {
  if (openNewTab) {
    openAIAgentChatTab(
      setting?.CodingMode
        ? { ...createWelcomeChat(), StartParams: { ...setting, ...newCodingSessionDraft(setting) } }
        : undefined,
    )
    return
  }
  emiter.emit('onReActChatEvent', JSON.stringify({ type: ReActChatEventEnum.NEW_CHAT, pageId }))
}

const isSessionMatchSource = (session: AISession, sources: AISource[]) => {
  const sessionSource = session.Source ?? ''
  return sources.some((source) => sessionSource === source)
}

interface HistoryChatProps {
  /** 会话来源过滤，AI Agent 侧栏为 ['ai', '',"im"]，各业务页为 [source] */
  aiSource: AISource[]
  /** 嵌入 Tooltip 等浮层场景：隐藏新建/固定按钮，弹层挂载到当前页面容器 */
  embedded?: boolean
  openChatInNewTab?: boolean
  title?: ReactNode
  className?: string
}

const HistoryChat = memo(({ aiSource, embedded, openChatInNewTab, title, className }: HistoryChatProps) => {
  const { setActiveChat } = useAIAgentDispatcher()
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const [historySourceFilter, setHistorySourceFilter] = useState<HistorySourceFilter>('local')
  const enableHistorySourceFilter = useMemo(() => aiSource.includes('im'), [aiSource])
  const isGlobalAIAgentHistory = useMemo(() => {
    return aiSource.includes('ai') && aiSource.includes('im') && aiSource.includes('')
  }, [aiSource])
  const historyQuerySources = useMemo(() => {
    if (!enableHistorySourceFilter) return aiSource
    return getHistorySourceQuerySources(aiSource, historySourceFilter)
  }, [aiSource, enableHistorySourceFilter, historySourceFilter])
  const historyQueryPlatform = useMemo(() => {
    if (!enableHistorySourceFilter) return []
    return getHistorySourceQueryPlatform(historySourceFilter)
  }, [enableHistorySourceFilter, historySourceFilter])
  const [{ sessions }, dispatcher] = useSessionList(historyQuerySources, historyQueryPlatform)
  const { openChatInNewTab: pageOpensChatInNewTab, activeChat, pageId, setting } = useAIAgentStore()
  const shouldOpenChatInNewTab = openChatInNewTab ?? pageOpensChatInNewTab
  const codingEnabled = useExperimentalCoding()
  const showProjects =
    !embedded && isGlobalAIAgentHistory && historySourceFilter === 'local' && (codingEnabled || setting?.CodingMode)


  const getPopupContainer = useMemoizedFn(() => getMainOperatorPageBodyContainer() || document.body)
  const popupContainer = embedded ? getPopupContainer : undefined
  const embeddedOverlayClass = styles['history-chat-embedded-overlay']
  const embeddedPopconfirmClass = styles['history-chat-embedded-popconfirm']

  const [search, setSearch] = useState('')
  const searchDebounce = useDebounce(search, { wait: 500 })
  const visibleSessions = useMemo(() => {
    if (!enableHistorySourceFilter) return sessions
    return filterHistorySessionsBySource(sessions, historySourceFilter)
  }, [enableHistorySourceFilter, historySourceFilter, sessions])

  const [clearLoading, setClearLoading] = useState(false)

  const handleResetSessions = useMemoizedFn(() => {
    dispatcher.setSessions?.([])
    dispatcher.resetPagination?.()
  })

  const refreshSessions = useMemoizedFn(async () => {
    handleResetSessions()
    await dispatcher.loadHistoryData?.(true)
  })

  const isSessionVisibleInCurrentSource = useMemoizedFn((session: AISession) => {
    if (!isSessionMatchSource(session, historyQuerySources)) return false
    if (!enableHistorySourceFilter) return true
    return filterHistorySessionsBySource([session], historySourceFilter).length > 0
  })

  const handleSetHistorySourceFilter = useMemoizedFn((filter: HistorySourceFilter) => {
    if (historySourceFilter === filter) return
    setHistorySourceFilter(filter)
  })

  useEffect(() => {
    if (!embedded) return
    setSearch('')
    refreshSessions()
  }, [embedded, aiSource, refreshSessions])

  useUpdateEffect(() => {
    if (!enableHistorySourceFilter) return
    refreshSessions()
  }, [historySourceFilter])

  // 多开 Tab 切回本页时刷新，同步其它 Tab 的新建/删除
  const historyRef = useRef<HTMLDivElement>(null)
  const [inViewport] = useInViewport(historyRef)
  useUpdateEffect(() => {
    if (!embedded && inViewport) dispatcher.loadHistoryData?.(true)
  }, [inViewport])

  useEffect(() => {
    if (!enableHistorySourceFilter || embedded || historySourceFilter === 'local') return

    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshSessions()
      }
    }

    window.addEventListener('focus', refreshIfVisible)
    document.addEventListener('visibilitychange', refreshIfVisible)
    const timer = window.setInterval(refreshIfVisible, IM_HISTORY_REFRESH_INTERVAL_MS)

    return () => {
      window.removeEventListener('focus', refreshIfVisible)
      document.removeEventListener('visibilitychange', refreshIfVisible)
      window.clearInterval(timer)
    }
  }, [embedded, enableHistorySourceFilter, historySourceFilter, refreshSessions])

  // 合并会话增量参数，保留未修改字段，并同步当前会话
  const updateSession = useMemoizedFn((sessionId: string, updates: Partial<AISession>) => {
    const mergeSession = (session: AISession) => mergeAISessionUpdate(session, sessionId, updates)
    dispatcher.setSessions((prev) => prev.map(mergeSession))
    if (activeChat?.SessionID === sessionId) {
      setActiveChat?.((prev) => (prev ? mergeSession(prev) : prev))
    }
  })

  useEffect(() => {
    const handleSessionData = async (data: string) => {
      const payload = JSONParseLog(data, { throwOnError: false }) as SessionDataPayload | undefined
      switch (payload?.type) {
        case 'refresh':
          if (payload.sessionId) {
            await dispatcher.refreshSession?.(payload.sessionId)
          } else {
            handleResetSessions()
            await dispatcher.loadHistoryData?.(true)
          }
          {
            const sessions = dispatcher.getSessions?.() || []
            const nextActive = payload?.selectSessionId
              ? sessions.find((item) => item.SessionID === payload.selectSessionId) || sessions[0]
              : payload?.selectFirst && sessions.length > 0
                ? sessions[0]
                : undefined
            if (nextActive) {
              setActiveChat?.(nextActive)
              syncAIAgentPageInfo({
                sessionId: nextActive.SessionID,
                title: nextActive.Title,
                emitSessionData: false,
              })
            }
          }
          break
        case 'loadNextPage':
          await dispatcher.loadHistoryData?.()
          break
        case 'clear':
          if (isGlobalAIAgentHistory) {
            await grpcDeleteAISession({ DeleteAll: true }, true)
          } else {
            await grpcDeleteAISession(
              {
                Filter: {
                  Source: historyQuerySources,
                },
              },
              true,
            )
          }
          handleResetSessions()
          break
        case 'prependSession':
          if (payload.payload && isSessionVisibleInCurrentSource(payload.payload)) {
            dispatcher.setSessions((prev) => [
              payload.payload!,
              ...prev.filter((item) => item.SessionID !== payload.payload!.SessionID),
            ])
          }
          break
        case 'updateSession':
          if (payload.sessionId && payload.updates) {
            updateSession(payload.sessionId, payload.updates)
          }
          break
        default:
          break
      }
    }
    emiter.on('sessionData', handleSessionData)
    return () => {
      emiter.off('sessionData', handleSessionData)
    }
  }, [
    dispatcher,
    handleResetSessions,
    historyQuerySources,
    isGlobalAIAgentHistory,
    isSessionVisibleInCurrentSource,
    updateSession,
  ])

  return (
    <AIAgentSideBox
      ref={historyRef}
      className={classNames(styles['history-chat'], className)}
      title={<span className={styles['title-text']}>{title ?? t('HistoryChat.title')}</span>}
      titleExtra={
        <>
          <YakitRoundCornerTag wrapperClassName={styles['history-count-tag']}>
            {visibleSessions.length}
          </YakitRoundCornerTag>
          {enableHistorySourceFilter && (
            <div className={styles['source-filter']}>
              {HISTORY_SOURCE_FILTER_OPTIONS.map((item) => {
                const active = historySourceFilter === item.key
                return (
                  <Tooltip
                    key={item.key}
                    title={t(item.titleKey)}
                    placement="top"
                    getPopupContainer={popupContainer}
                    classNames={{ root: embedded ? embeddedOverlayClass : undefined }}
                  >
                    <button
                      type="button"
                      aria-label={t(item.titleKey)}
                      className={classNames(styles['source-filter-item'], styles[`source-filter-item-${item.key}`], {
                        [styles['source-filter-item-active']]: active,
                      })}
                      onClick={() => handleSetHistorySourceFilter(item.key)}
                    >
                      {item.icon}
                    </button>
                  </Tooltip>
                )
              })}
            </div>
          )}
        </>
      }
      extra={
        <>
          <ClearHistoryChatsButton
            sessions={sessions}
            visibleSessions={visibleSessions}
            aiSource={aiSource}
            dispatcher={dispatcher}
            historySourceFilter={historySourceFilter}
            enableHistorySourceFilter={enableHistorySourceFilter}
            onSearchReset={() => setSearch('')}
            onLoadingChange={setClearLoading}
            getPopupContainer={popupContainer}
            embedded={embedded}
          />
          {!embedded && (
            <Tooltip title={t('HistoryChat.newChat')} placement="topRight">
              <YakitButton
                type="text2"
                icon={<MessageCirclePlusOutlined color="currentColor" size={16} />}
                aria-label={t('HistoryChat.newChat')}
                onClick={() => onNewChat(shouldOpenChatInNewTab, pageId, setting)}
              />
            </Tooltip>
          )}
        </>
      }
      showPinButton={!embedded}
    >
      <div className={styles['header-second']}>
        <YakitInput
          prefix={<SearchOutlined className={styles['search-icon']} color="currentColor" />}
          placeholder={t('YakitInput.searchKeyWordPlaceholder')}
          allowClear
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {showProjects && <CodingProjects search={searchDebounce} />}
      {showProjects && <div className={styles['recent-title']}>{t('CodingAgent.recentSessions')}</div>}
      <div className={styles['content']}>
        <YakitSpin spinning={clearLoading}>
          <HistoryChatList
            search={searchDebounce}
            sessionList={visibleSessions}
            openChatInNewTab={shouldOpenChatInNewTab}
            aiSource={historyQuerySources}
            setSessions={dispatcher.setSessions}
            loadHistoryData={dispatcher.loadHistoryData}
            getSessions={dispatcher.getSessions}
            getPopupContainer={popupContainer}
            overlayClassName={embedded ? embeddedPopconfirmClass : undefined}
            embedded={embedded}
          />
        </YakitSpin>
      </div>
    </AIAgentSideBox>
  )
})

export default HistoryChat
