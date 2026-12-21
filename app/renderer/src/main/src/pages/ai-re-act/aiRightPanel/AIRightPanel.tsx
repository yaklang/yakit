import React, { useEffect, useMemo, useState } from 'react'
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
import { AIInputEventSyncTypeEnum, AISourceEnum, AISkillLoadStateEnum } from '../hooks/grpcApi'
import type { AISkillLoadState } from './AISkillLoadingPane/type'
import emiter from '@/utils/eventBus/eventBus'
import { AIAgentTabListEnum, AITabsEnum, SwitchAIAgentTabEventEnum } from '@/pages/ai-agent/defaultConstant'
import { countPinnedFiles } from '@/pages/ai-agent/components/aiFileSystemList/countPinnedFiles'
import { countSessionRiskTotal } from './riskLevelCount'
import { useBrowserInstances } from '@/pages/ai-agent/browserInstances/browserInstanceStore'
import useAIAgentStore from '@/pages/ai-agent/useContext/useStore'
import useAIAgentDispatcher from '@/pages/ai-agent/useContext/useDispatcher'
import { useCasualTaskTab } from '@/pages/ai-agent/aiChatContent/hooks/useCasualTaskTab'
import { randomString } from '@/utils/randomUtil'
import { ChevronDoubleDownOutlined, ChevronDoubleUpOutlined, XOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import styles from './AIRightPanel.module.scss'
import AIContextMenuList, {
  MAIN_MENUS,
  MORE_MENUS,
  SMALL_OUTPUT_MENUS,
  MenuItem,
} from './AIContextMenuList/AIContextMenuList'
import { AIContextBrowserInspect } from './AIContextBrowserInspect/AIContextBrowserInspect'
import { AIContextResourceInspect } from './AIContextResourceInspect/AIContextResourceInspect'
import type { ToolCallInspectFilter } from './AIContextResourceInspect/pickSnapshotResourceData'
import type { AILoadedResourceKey, AIRightPanelMenuKey, AIRightPanelPaneKey, AIRightPanelProps } from './type'
import { AI_RIGHT_PANEL_INPUT_MAX_WIDTH, AI_RIGHT_PANEL_NORMAL_SLOT_WIDTH } from './type'
import { AIContextSummaries } from './AIContextSummaries/AIContextSummaries'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitSegmented } from '@/components/yakitUI/YakitSegmented/YakitSegmented'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'

/** 产物树会经 FileTreeSystem 拉到编辑器 / lottie，按需加载以免拖垮 AIRightPanel 依赖图 */
const AIFilesPane = React.lazy(() => import('./AIFilesPane/AIFilesPane').then((m) => ({ default: m.AIFilesPane })))

const emitToggleAIAgentTab = (active: AIAgentTabListEnum) => {
  emiter.emit(
    'switchAIAgentTab',
    JSON.stringify({
      type: SwitchAIAgentTabEventEnum.SET_TAB_ACTIVE,
      params: { active, show: true, toggle: true },
    }),
  )
}

// #region 面板共享内核（首页 / 会话两种模式复用）
/**
 * 两种模式共用的面板内核：
 * - 小屏测量（small 未传时监听 layoutRef 宽度）
 * - 内容面板（activePane）的打开与关闭；宽屏/小屏切换时保持已打开的面板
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
  const [toolCallFilter, setToolCallFilter] = useState<ToolCallInspectFilter>('success')
  const [toolCallTotal, setToolCallTotal] = useState(0)
  const [browserTotal, setBrowserTotal] = useState(0)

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
      case 'tool-calls':
        return (
          <div className={styles['skill-pane-title']}>
            <span>{t('AIRightPanel.toolCalls')}</span>
            <YakitSegmented
              size="small"
              value={toolCallFilter}
              options={[
                { label: t('AIRightPanel.toolCallSuccess'), value: 'success' },
                { label: t('AIRightPanel.toolCallFailed'), value: 'failed' },
              ]}
              onChange={(value) => setToolCallFilter(value as ToolCallInspectFilter)}
            />
            <YakitTag size="small" fullRadius border={false} className={styles['skill-total']}>
              {toolCallTotal}
            </YakitTag>
          </div>
        )
      case 'knowledge-bases':
        return t('AIRightPanel.knowledgeBases')
      case 'mention-files':
        return t('AIRightPanel.mentionFiles')
      case 'browsers':
        return (
          <div className={styles['skill-pane-title']}>
            <span>{t('AIRightPanel.browsers')}</span>
            <YakitTag size="small" fullRadius border={false} className={styles['skill-total']}>
              {browserTotal}
            </YakitTag>
          </div>
        )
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
          <React.Suspense
            fallback={
              <div className={styles['files-pane-loading']}>
                <YakitSpin spinning />
              </div>
            }
          >
            <AIFilesPane />
          </React.Suspense>
        )
      case 'tool-calls':
        return <AIContextResourceInspect pane={pane} toolCallFilter={toolCallFilter} onTotalChange={setToolCallTotal} />
      case 'knowledge-bases':
      case 'mention-files':
        return <AIContextResourceInspect pane={pane} />
      case 'browsers':
        return <AIContextBrowserInspect onTotalChange={setBrowserTotal} />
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
type ChatRightPanelProps = { panel: PanelState } & Pick<AIRightPanelProps, 'onOpenReview'>

const ChatRightPanel: React.FC<ChatRightPanelProps> = React.memo((props) => {
  const { panel, onOpenReview } = props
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
  const riskTotal = countSessionRiskTotal(outputExecution?.risk_level_count)
  const showTraffic = trafficCount > 0
  const showRisks = riskTotal > 0
  const aiFileCount = countPinnedFiles(grpcFolders)
  const canReview = !!onOpenReview
  const mainMenus = useCreation(() => {
    // 无 questionID 或非 ai-agent 来源时不展示「任务详情」入口
    const showTaskBoard = !!currentChatStatusQuestionID && getSetting().Source === AISourceEnum.aiAgent
    const menus = panel.isSmall ? [...MAIN_MENUS, ...SMALL_OUTPUT_MENUS] : MAIN_MENUS
    return menus.filter((item) => {
      if (item.key === 'code-review') return canReview
      if (item.key === 'context-detail') return panel.isSmall
      if (!showTaskBoard && item.key === 'task-board') return false
      // 宽屏已加载资源卡片可进技能面板 / 浏览器列表，菜单不再重复入口
      if (item.key === 'load-skills') return panel.isSmall
      if (item.key === 'browser') return panel.isSmall && browserOnlineCount > 0
      // 小屏时间线收进「更多」，与查看日志 / 导出日志 / 设置一起
      if (item.key === 'timeline') return !panel.isSmall
      // 任务、流量和漏洞没有数据时不占菜单位
      if (item.key === 'background-tasks') return backgroundTaskCount > 0
      if (item.key === 'task-list') return showTaskList
      if (item.key === 'traffic') return showTraffic
      if (item.key === 'risk') return showRisks
      return true
    })
  }, [
    canReview,
    currentChatStatusQuestionID,
    browserOnlineCount,
    backgroundTaskCount,
    showTaskList,
    showTraffic,
    showRisks,
    panel.isSmall,
  ])
  const totals: Partial<Record<AIRightPanelMenuKey, number | undefined>> = {
    browser: browserOnlineCount,
    'background-tasks': backgroundTaskCount,
    'task-list': runningTaskCount,
    traffic: trafficCount,
    risk: riskTotal,
    'ai-files': aiFileCount,
  }
  const menus = mainMenus.map((item) => ('content' in item ? item : { ...item, total: totals[item.key] }))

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
      case 'code-review':
        panel.closePane()
        onOpenReview?.()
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

  const handleOpenResource = useMemoizedFn((key: AILoadedResourceKey) => {
    switch (key) {
      case 'skills':
        panel.openPane('load-skills')
        break
      case 'browsers':
        panel.openPane('browsers')
        break
      case 'tools':
        panel.openPane('tool-calls')
        break
      case 'knowledge':
        panel.openPane('knowledge-bases')
        break
      case 'files':
        panel.openPane('mention-files')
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
      {!panel.isSmall && (
        <AIContextSummaries
          executionData={executionData}
          outputExecution={outputExecution}
          onOpenAIFiles={() => panel.openPane('ai-files')}
          onOpenResource={handleOpenResource}
        />
      )}
      <AIContextMenuList menus={menus} small={panel.isSmall} onMenuClick={handleMenuClick} />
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
      {!welcome && <ChatRightPanel panel={panel} onOpenReview={props.onOpenReview} />}
      {panel.activePane && <PaneSlot pane={panel.activePane} small={panel.isSmall} onClose={panel.closePane} />}
    </div>
  )
})

export default AIRightPanel
