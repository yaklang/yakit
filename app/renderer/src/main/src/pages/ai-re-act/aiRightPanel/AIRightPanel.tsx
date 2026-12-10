import React, { useEffect, useMemo, useRef, useState } from 'react'
import { TaskListPane } from '@/pages/ai-agent/chatTemplate/historyTaskTree/TaskListPane'
import { AIBackgroundTaskPane } from './AIBackgroundTaskPane/AIBackgroundTaskPane'
import useRunningAsyncTaskCount from '@/pages/ai-agent/chatTemplate/historyTaskTree/useRunningAsyncTaskCount'
import { AIRightPanelPane } from './AIRightPanelPane'
import { TimelineDumpButton } from './TimelineDumpButton'
import { AISkillLoadingPane } from './AISkillLoadingPane/AISkillLoadingPane'
import { AIContextHeader, useAIContextHeaderActions } from './AIContextHeader/AIContextHeader'
import TimelineCard from '@/pages/ai-agent/chatTemplate/TimelineCard/TimelineCard'
import { useCreation, useMemoizedFn } from 'ahooks'
import { useStore } from 'zustand'
import { useCurrentRawData, useCurrentStore } from '../hooks/useCurrentDataBySession'
import useCurrentSessionId from '../hooks/useCurrentSessionId'
import useCurrentTaskData from '../hooks/useCurrentTaskData/useCurrentTaskData'
import classNames from 'classnames'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import {
  isSessionSnapshotClockActive,
  useSessionSnapshotExecutionDuration,
} from '../hooks/useSessionSnapshotExecutionDuration'
import { AIInputEventSyncTypeEnum, AISourceEnum, AISkillLoadStateEnum } from '../hooks/grpcApi'
import type { AIAgentGrpcApi } from '../hooks/grpcApi'
import type { AISkillLoadState } from './AISkillLoadingPane/type'
import emiter from '@/utils/eventBus/eventBus'
import { useStore as useUserStore } from '@/store'
import { NetWorkApi } from '@/services/fetch'
import type { API } from '@/services/swagger/resposeType'
import { isCommunityEdition } from '@/utils/envfile'
import { CeUserTokenQuota } from '@/components/CeUserMenu/CeUserTokenQuota'
import { AIAgentTabListEnum, AITabsEnum, SwitchAIAgentTabEventEnum } from '@/pages/ai-agent/defaultConstant'
import { countPinnedFiles } from '@/pages/ai-agent/components/aiFileSystemList/countPinnedFiles'
import { useBrowserInstances } from '@/pages/ai-agent/browserInstances/browserInstanceStore'
import useAIAgentStore from '@/pages/ai-agent/useContext/useStore'
import useAIAgentDispatcher from '@/pages/ai-agent/useContext/useDispatcher'
import { useCasualTaskTab } from '@/pages/ai-agent/aiChatContent/hooks/useCasualTaskTab'
import { randomString } from '@/utils/randomUtil'
import {
  ChevronDoubleDownOutlined,
  ChevronDoubleUpOutlined,
  UserCircleOutlined,
  XOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import styles from './AIRightPanel.module.scss'
import AIContextMenuList, {
  MAIN_MENUS,
  MORE_MENUS,
  SMALL_OUTPUT_MENUS,
  MenuItem,
} from './AIContextMenuList/AIContextMenuList'
import { AIContextCollapse } from './AIContextCollapse/AIContextCollapse'
import type { AIRightPanelMenuKey, AIRightPanelPaneKey, AIRightPanelProps } from './type'
import { AI_RIGHT_PANEL_INPUT_MAX_WIDTH, AI_RIGHT_PANEL_NORMAL_SLOT_WIDTH } from './type'
import { AIContextOutput } from './AIContextOutput/AIContextOutput'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import AIMainModelTokens from '@/pages/ai-agent/aiChatContent/AIContextToken/AIMainModelTokens'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitSegmented } from '@/components/yakitUI/YakitSegmented/YakitSegmented'
import { Flex } from 'antd'

/** 产物树会经 FileTreeSystem 拉到编辑器 / lottie，按需加载以免拖垮 AIRightPanel 依赖图 */
const AIFilesPane = React.lazy(() => import('./AIFilesPane/AIFilesPane').then((m) => ({ default: m.AIFilesPane })))

/** 执行时长、工具调用统计等数据缺失时的占位符 */
const PLACEHOLDER = '—'

const shownApiKeyDetail = (res?: API.ApiKeysResponse): API.ApiKeyDetail | undefined => {
  const detail = res?.data
  if (!detail) return undefined
  const keys = detail.apiKey
  if (!Array.isArray(keys) || keys.length === 0) return undefined
  return detail
}

/** 网络失败返回 null；成功但无 body 返回 undefined，空列表才会继续建 key */
const fetchCommunityApiKeys = async (): Promise<API.ApiKeysResponse | null | undefined> => {
  let failed = false
  let res: API.ApiKeysResponse | undefined
  try {
    res = await NetWorkApi<API.ApiKeysRequest, API.ApiKeysResponse>({
      method: 'post',
      url: 'apikeys',
      data: { page: 1, pageSize: 5 },
    })
  } catch {
    failed = true
  }
  if (failed) return null
  return res
}

const createCommunityApiKey = async (): Promise<API.ActionSucceeded | undefined> => {
  let failed = false
  let created: API.ActionSucceeded | undefined
  try {
    created = await NetWorkApi<null, API.ActionSucceeded>({
      method: 'post',
      url: 'apikey',
    })
  } catch {
    failed = true
  }
  if (failed) return undefined
  return created
}

const emitToggleAIAgentTab = (active: AIAgentTabListEnum) => {
  emiter.emit(
    'switchAIAgentTab',
    JSON.stringify({
      type: SwitchAIAgentTabEventEnum.SET_TAB_ACTIVE,
      params: { active, show: true, toggle: true },
    }),
  )
}

const DataCards: React.FC<{ executionData?: AIAgentGrpcApi.SessionSnapshot['execution'] }> = React.memo(
  ({ executionData }) => {
    const { t } = useI18nNamespaces(['aiAgent', 'layout'])
    const { userInfo } = useUserStore()
    const isLogin = !!userInfo.isLogin
    const store = useCurrentStore()
    const currentRound = useStore(store, (state) => state.sessionSnapshot?.current_round)
    const waitingReview = useStore(store, (state) => !!state.currentReviewDetail?.token)
    const execute = useStore(store, (state) => state.execute)
    const pendingReply = useStore(store, (state) => state.pendingReply)
    const chatStatus = useStore(store, (state) => state.currentChatStatus?.status)
    const [apiKeys, setApiKeys] = useState<API.ApiKeyDetail>()
    // 已展示过的额度：刷新为空/失败时保留，避免 CeUserTokenQuota 卸载闪烁
    const apiKeysRef = useRef<API.ApiKeyDetail>()
    useEffect(() => {
      apiKeysRef.current = apiKeys
    }, [apiKeys])

    useEffect(() => {
      if (!isLogin || !isCommunityEdition()) {
        apiKeysRef.current = undefined
        setApiKeys(undefined)
        return
      }
      let cancelled = false
      // 轮询可能重叠：只采纳最新一次请求的结果，避免慢响应覆盖新余额
      let requestId = 0
      const applyApiKeys = (id: number, res?: API.ApiKeysResponse) => {
        if (cancelled || id !== requestId) return
        const shown = shownApiKeyDetail(res)
        if (shown) setApiKeys(shown)
        // 空列表不 set undefined：保留上次展示
      }
      /** 与 useUserMenu 一致：新 CE 账号可能尚无 key，创建后再回拉，避免配额区一直空白 */
      const ensureApiKeys = async () => {
        requestId = requestId + 1
        const id = requestId
        const res = await fetchCommunityApiKeys()
        if (cancelled || id !== requestId || res === null) return
        const shown = shownApiKeyDetail(res)
        if (shown) {
          setApiKeys(shown)
          return
        }
        // 已有展示数据时不卸载、不重复建 key；仅首次无 key 才创建
        if (apiKeysRef.current) return
        const created = await createCommunityApiKey()
        if (cancelled || id !== requestId || !created?.ok) return
        const again = await fetchCommunityApiKeys()
        if (again === null) return
        applyApiKeys(id, again)
      }
      /** 轮询只刷新，不再创建，避免执行中每 10s 重复建 key */
      const refreshApiKeys = () => {
        requestId = requestId + 1
        const id = requestId
        fetchCommunityApiKeys().then((res) => {
          if (res === null) return
          applyApiKeys(id, res)
        })
      }
      ensureApiKeys()
      // 兑换/充值成功后立即刷新（含 idle，不依赖轮询）
      const onRefreshCommunityApiKeys = () => {
        refreshApiKeys()
      }
      emiter.on('onRefreshCommunityApiKeys', onRefreshCommunityApiKeys)
      // 执行中每 10 秒刷新配额，结束后停止轮询
      if (!execute) {
        return () => {
          cancelled = true
          emiter.off('onRefreshCommunityApiKeys', onRefreshCommunityApiKeys)
        }
      }
      const timer = window.setInterval(refreshApiKeys, 10_000)
      return () => {
        cancelled = true
        window.clearInterval(timer)
        emiter.off('onRefreshCommunityApiKeys', onRefreshCommunityApiKeys)
      }
    }, [isLogin, execute])

    const onLoginClick = useMemoizedFn(() => {
      emiter.emit('onOpenLogin', '')
    })

    const onRechargeClick = useMemoizedFn(() => {
      emiter.emit('onOpenRecharge', '')
    })

    const onOpenStatisticsClick = useMemoizedFn(() => {
      emiter.emit('onOpenUsageStatistics', '')
    })

    const sessionId = useCurrentSessionId()
    const questionID = useStore(store, (state) => state.currentChatStatus.questionID)
    const runtimeStatus = waitingReview
      ? 'review'
      : isSessionSnapshotClockActive({ execute, pendingReply, chatStatus })
        ? 'running'
        : undefined
    const executionDuration = useSessionSnapshotExecutionDuration(
      executionData,
      {
        empty: PLACEHOLDER,
        running: t('AIRightPanel.running'),
      },
      `${sessionId}:${questionID}:${executionData?.started_at ?? ''}:${executionData?.execution_seconds ?? ''}`,
      isSessionSnapshotClockActive({ execute, pendingReply, chatStatus }),
    )

    return (
      <AIContextCollapse title={t('AIRightPanel.runtimeData')}>
        <Flex vertical gap={4}>
          <Flex vertical className={styles['runtime-summary']}>
            <Flex align="center" justify="space-between" gap={8} className={styles['runtime-summary-head']}>
              <span className={styles['runtime-summary-title']}>
                {runtimeStatus ? (
                  <span
                    className={classNames(
                      styles['runtime-summary-dot'],
                      styles[`runtime-summary-dot-${runtimeStatus}`],
                    )}
                  />
                ) : null}
                {t('AIRightPanel.totalDuration')}
              </span>
              <Flex align="center" gap={8} className={styles['runtime-summary-aside']}>
                <span className={styles['runtime-summary-duration']}>{executionDuration ?? PLACEHOLDER}</span>
                {runtimeStatus ? (
                  <YakitTag
                    size="small"
                    color={runtimeStatus === 'review' ? 'yellow' : 'green'}
                    fullRadius
                    className={styles['runtime-summary-tag']}
                  >
                    {t(runtimeStatus === 'review' ? 'AIRightPanel.waitingReview' : 'AIRightPanel.runtimeRunning')}
                  </YakitTag>
                ) : null}
              </Flex>
            </Flex>
            <Flex gap={8}>
              <div className={styles['runtime-metric']}>
                <span className={styles['runtime-metric-label']}>{t('AIRightPanel.currentRound')}</span>
                <span className={styles['runtime-metric-value']}>{currentRound ?? PLACEHOLDER}</span>
              </div>
              <div className={styles['runtime-metric']}>
                <span className={styles['runtime-metric-label']}>{t('AIRightPanel.roundSteps')}</span>
                <span className={styles['runtime-metric-value']}>{executionData?.execution_rounds ?? 0}</span>
              </div>
            </Flex>
          </Flex>
          <div className={styles['main-model-token']}>
            <AIMainModelTokens className={styles['main-model-token-content']} />
            {/* CE 专属额度/登录入口；非社区版不展示，与拉取逻辑一致 */}
            {isCommunityEdition() ? (
              isLogin ? (
                apiKeys ? (
                  <CeUserTokenQuota
                    apiKeys={apiKeys}
                    className={styles['main-model-token-quota']}
                    onClick={onOpenStatisticsClick}
                    onRecharge={onRechargeClick}
                  />
                ) : null
              ) : (
                <div className={styles['main-model-token-login']}>
                  <YakitButton
                    type="text"
                    icon={<UserCircleOutlined />}
                    aria-label={t('AIRightPanel.loginToViewBalance')}
                    onClick={onLoginClick}
                  >
                    {t('AIRightPanel.loginToViewBalance')}
                  </YakitButton>
                </div>
              )
            ) : null}
          </div>
        </Flex>
      </AIContextCollapse>
    )
  },
)

// #region 面板共享内核（首页 / 会话两种模式复用）
/**
 * 两种模式共用的面板内核：
 * - 小屏测量（small 未传时监听 layoutRef 宽度）
 * - 内容面板（activePane）的打开与关闭
 * - 小屏点击打开浮层
 */
const usePanelShared = (props: AIRightPanelProps) => {
  const { layoutRef, small } = props

  const [chatSmall, setChatSmall] = useState(false)
  useEffect(() => {
    // 监听滚动容器的父级（.ai-re-act-chat）宽度：内容轨道避让在 Virtuoso 内部 List 上，
    // 父级保持全宽不随面板态变化，宽度稳定可安全作为小屏判断输入。
    const layoutElement = layoutRef?.current
    if (small !== undefined || !layoutElement || typeof ResizeObserver === 'undefined') return

    const getLayoutWidth = () => layoutElement.clientWidth || layoutElement.getBoundingClientRect().width
    const update = (layoutWidth: number) => {
      // 页面隐藏时宽度为 0，保留尺寸模式，避免误关当前内容面板。
      if (layoutWidth <= 0) return
      const nextChatSmall = layoutWidth - AI_RIGHT_PANEL_NORMAL_SLOT_WIDTH < AI_RIGHT_PANEL_INPUT_MAX_WIDTH
      setChatSmall((previous) => (previous === nextChatSmall ? previous : nextChatSmall))
    }
    update(getLayoutWidth())
    const observer = new ResizeObserver((entries) => {
      update(entries?.[0]?.contentRect.width ?? getLayoutWidth())
    })
    observer.observe(layoutElement)
    return () => observer.disconnect()
  }, [layoutRef, small])

  const isSmall = small ?? chatSmall

  const [activePane, setActivePane] = useState<AIRightPanelPaneKey>()
  const closePane = useMemoizedFn(() => {
    setActivePane(undefined)
  })
  const openPane = useMemoizedFn((key: AIRightPanelPaneKey) => {
    setActivePane(key)
  })

  useEffect(() => {
    closePane()
  }, [isSmall])

  return {
    isSmall,
    activePane,
    closePane,
    openPane,
  }
}

/** 内容面板浮层：按打开的面板渲染标题与内容 */
const PaneSlot: React.FC<{
  pane: AIRightPanelPaneKey
  small: boolean
  onClose: () => void
}> = React.memo(({ pane, small, onClose }) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const store = useCurrentStore()
  const rawData = useCurrentRawData()
  useStore(store, (state) => state.asyncExecutionUpdate)
  const backgroundTaskCount = rawData.asyncExecution?.executions?.length ?? 0
  const { running: asyncTaskCount } = useRunningAsyncTaskCount()
  const [skillLoadState, setSkillLoadState] = useState<AISkillLoadState>(AISkillLoadStateEnum.Loaded)
  const [skillTotal, setSkillTotal] = useState(0)

  const renderTitle = () => {
    switch (pane) {
      case 'background-tasks':
        return (
          <div className={styles['skill-pane-title']}>
            <span>{t('AIRightPanel.backgroundTasks')}</span>
            {!!backgroundTaskCount && (
              <YakitTag size="small" fullRadius border={false} className={styles['skill-total']}>
                {backgroundTaskCount}
              </YakitTag>
            )}
          </div>
        )
      case 'task-list':
        return (
          <div className={styles['skill-pane-title']}>
            <span>{t('AIRightPanel.taskList')}</span>
            {!!asyncTaskCount && (
              <YakitTag size="small" fullRadius border={false} className={styles['skill-total']}>
                {asyncTaskCount}
              </YakitTag>
            )}
          </div>
        )
      case 'timeline':
        return t('AIRightPanel.timeline')
      case 'load-skills':
        return (
          <div className={styles['skill-pane-title']}>
            <span>{t('AIRightPanel.loadSkills')}</span>
            <YakitSegmented
              size="small"
              value={skillLoadState}
              options={[
                { label: t('AISkillLoadingPane.loaded'), value: AISkillLoadStateEnum.Loaded },
                { label: t('AISkillLoadingPane.available'), value: AISkillLoadStateEnum.Metadata },
              ]}
              onChange={(value) => setSkillLoadState(value as AISkillLoadState)}
            />
            <YakitTag size="small" fullRadius border={false} className={styles['skill-total']}>
              {skillTotal}
            </YakitTag>
          </div>
        )
      case 'ai-files':
        return t('AIRightPanel.aiFiles')
      default:
        return ''
    }
  }

  const renderContent = () => {
    switch (pane) {
      case 'background-tasks':
        return <AIBackgroundTaskPane />
      case 'task-list':
        return <TaskListPane />
      case 'timeline':
        return <TimelineCard />
      case 'load-skills':
        return <AISkillLoadingPane loadState={skillLoadState} onTotalChange={setSkillTotal} />
      case 'ai-files':
        return (
          <React.Suspense fallback={null}>
            <AIFilesPane />
          </React.Suspense>
        )
      default:
        return null
    }
  }

  const renderActions = () => {
    switch (pane) {
      case 'timeline':
        return (
          <>
            <TimelineDumpButton />
            <YakitButton type="text2" aria-label={t('YakitButton.close')} icon={<XOutlined />} onClick={onClose} />
          </>
        )
      default:
        return undefined
    }
  }

  return (
    <div className={classNames(styles['pane-slot'], { [styles['pane-slot-small']]: small })}>
      <AIRightPanelPane title={renderTitle()} actions={renderActions()} onClose={onClose}>
        {renderContent()}
      </AIRightPanelPane>
    </div>
  )
})
// #endregion

type PanelState = ReturnType<typeof usePanelShared>

// #region 会话模式：数据卡片 + 主菜单 + 任务、导出日志等会话相关交互
type ChatRightPanelProps = { panel: PanelState }

const ChatRightPanel: React.FC<ChatRightPanelProps> = React.memo((props) => {
  const { panel } = props
  const store = useCurrentStore()
  const rawData = useCurrentRawData()
  useStore(store, (state) => state.asyncExecutionUpdate)
  const questionID = useStore(store, (state) => state.currentChatStatus.questionID)
  const taskData = useCurrentTaskData(questionID)
  const sessionExecution = useStore(store, (state) => state.sessionSnapshot?.execution)
  const executionData = taskData?.execution ?? sessionExecution
  const outputExecution = sessionExecution ?? taskData?.execution
  const { instances: browserInstances } = useBrowserInstances()
  const browserOnlineCount = useMemo(
    () => browserInstances.filter((instance) => instance.online).length,
    [browserInstances],
  )
  const { total: asyncTaskTotal, running: runningTaskCount } = useRunningAsyncTaskCount()
  const sessionId = useCurrentSessionId()
  const initLoading = useStore(store, (state) => state.initLoading)
  const { t } = useI18nNamespaces(['aiAgent'])
  const [moreOpen, setMoreOpen] = useState(false)
  const headerActions = useAIContextHeaderActions()
  const { onOpenSettings, onOpenLogWindow, onExportOpen, exportModal } = headerActions
  // 菜单点击交互：打开工作区 tab / 导出与查看日志
  const { activeChat } = useAIAgentStore()
  const { getSetting, onSend } = useAIAgentDispatcher()
  const { currentChatStatusQuestionID, syncCasualTaskTab } = useCasualTaskTab()

  useEffect(() => {
    // 切换会话时关闭旧会话的内容浮层
    panel.closePane()
  }, [activeChat?.Id])

  useEffect(() => {
    if (!sessionId || !onSend || initLoading) return
    const sendSync = (SyncType: AIInputEventSyncTypeEnum) => {
      onSend({
        token: sessionId,
        type: '',
        params: {
          IsSyncMessage: true,
          SyncType,
          SyncID: randomString(8),
        },
      })
    }
    sendSync(AIInputEventSyncTypeEnum.SYNC_TYPE_ASYNC_EXECUTION)
    sendSync(AIInputEventSyncTypeEnum.SYNC_TYPE_PLAN_EXEC_TASKS)
  }, [onSend, sessionId, initLoading])

  const backgroundTaskCount = rawData.asyncExecution?.executions?.length ?? 0
  const planHistoryCount = useStore(store, (state) => state.planHistoryCount ?? 0)
  const showTaskList = asyncTaskTotal > 0 || planHistoryCount > 0
  const grpcFolders = useStore(store, (state) => state.grpcFolders)
  const trafficCount = outputExecution?.http_flow_count ?? 0
  const riskTotal = outputExecution?.risk_level_count?.total ?? 0
  const aiFileCount = countPinnedFiles(grpcFolders)
  const mainMenus = useCreation(() => {
    // 无 questionID 或非 ai-agent 来源时不展示「任务详情」入口
    const showTaskBoard = !!currentChatStatusQuestionID && getSetting().Source === AISourceEnum.aiAgent
    const menus = MAIN_MENUS.filter((item) => {
      if (!showTaskBoard && item.key === 'task-board') return false
      // 小屏时间线收进「更多」，与查看日志 / 导出日志 / 设置一起
      if (item.key === 'timeline') return !panel.isSmall
      // 浏览器实例、后台任务、异步任务没有数据时不占菜单位
      if (item.key === 'browser') return browserOnlineCount > 0
      if (item.key === 'background-tasks') return backgroundTaskCount > 0
      if (item.key === 'task-list') return showTaskList
      return true
    })
    return panel.isSmall ? [...menus, ...SMALL_OUTPUT_MENUS] : menus
  }, [currentChatStatusQuestionID, browserOnlineCount, backgroundTaskCount, showTaskList, panel.isSmall])
  const totals: Partial<Record<AIRightPanelMenuKey, number | undefined>> = {
    browser: browserOnlineCount,
    'background-tasks': backgroundTaskCount,
    'task-list': runningTaskCount,
    traffic: trafficCount,
    risk: riskTotal,
    'ai-files': aiFileCount,
  }
  const menus = mainMenus.map((item) => ({ ...item, total: totals[item.key] }))

  /**
   * 菜单点击：后台任务、任务列表、加载技能、时间线打开右侧内容面板；
   * 任务详情同步工作区 tab；工作空间、浏览器已展开则收起否则打开左侧对应页。
   * 查看日志、导出日志、设置：正常态在顶部 AIContextHeader，小屏在「更多」。
   * 小屏流量 / 漏洞打开工作区页签，AI 文件打开右侧面板。
   */
  const handleMenuClick = useMemoizedFn((key: AIRightPanelMenuKey) => {
    switch (key) {
      case 'background-tasks':
      case 'task-list':
      case 'load-skills':
      case 'timeline':
        panel.openPane(key)
        break
      case 'task-board':
        syncCasualTaskTab()
        break
      case 'workspace':
        emitToggleAIAgentTab(AIAgentTabListEnum.Workspace)
        break
      case 'browser':
        emitToggleAIAgentTab(AIAgentTabListEnum.Browser)
        break
      case 'ai-settings':
        onOpenSettings()
        break
      case 'export-log':
        onExportOpen()
        break
      case 'view-log':
        onOpenLogWindow()
        break
      case 'traffic':
        emiter.emit('switchAIActTab', JSON.stringify({ key: AITabsEnum.HTTP }))
        break
      case 'risk':
        emiter.emit('switchAIActTab', JSON.stringify({ key: AITabsEnum.Risk }))
        break
      case 'ai-files':
        panel.openPane('ai-files')
        break
      default:
        break
    }
  })

  const renderMoreToggle = () => (
    <MenuItem
      icon={moreOpen ? <ChevronDoubleUpOutlined /> : <ChevronDoubleDownOutlined />}
      label={moreOpen ? t('AIRightPanel.collapse') : t('AIRightPanel.more')}
      small={panel.isSmall}
      secondary
      onClick={() => setMoreOpen((prev) => !prev)}
    />
  )

  return (
    <div
      className={classNames(styles['right-panel'], {
        [styles['right-panel-small']]: panel.isSmall,
        [styles['right-panel-hidden']]: !!panel.activePane && !panel.isSmall,
      })}
    >
      {!panel.isSmall && <AIContextHeader actions={headerActions} />}
      <AIContextMenuList
        menus={menus}
        small={panel.isSmall}
        dataCards={
          !panel.isSmall ? (
            <>
              <DataCards executionData={executionData} />
              <AIContextOutput executionData={outputExecution} onOpenAIFiles={() => panel.openPane('ai-files')} />
            </>
          ) : undefined
        }
        onMenuClick={handleMenuClick}
      />
      {panel.isSmall && (
        <>
          <div className={styles['divider']} />
          <div className={styles['bottom-group']}>
            {moreOpen &&
              MORE_MENUS.map((item) => (
                <MenuItem
                  key={item.key}
                  icon={item.icon}
                  label={t(item.labelKey)}
                  small
                  onClick={() => handleMenuClick(item.key)}
                />
              ))}
            {renderMoreToggle()}
          </div>
        </>
      )}
      {exportModal}
    </div>
  )
})
// #endregion

/**
 * Memfit AI 右侧功能面板：
 * - 首页模式（welcome）：不渲染右侧菜单（入口已迁移到欢迎页 WelcomeTipsCards），仅关闭遗留浮层
 * - 正常态（宽 301px）：数据卡片 + 主菜单（含时间线）+ 标题栏日志/设置
 * - 小屏态：仅图标窄栏；时间线与查看/导出日志、设置收进底部「更多」
 */
export const AIRightPanel: React.FC<AIRightPanelProps> = React.memo((props) => {
  const { welcome = false } = props
  const panel = usePanelShared(props)
  useEffect(() => {
    // 回到首页时关闭会话模式遗留的内容浮层
    if (!welcome) return
    panel.closePane()
  }, [welcome])
  return (
    <div className={styles['right-panel-wrapper']} data-ai-right-panel data-ai-right-panel-small={panel.isSmall}>
      {!welcome && <ChatRightPanel panel={panel} />}
      {panel.activePane && <PaneSlot pane={panel.activePane} small={panel.isSmall} onClose={panel.closePane} />}
    </div>
  )
})

export default AIRightPanel
