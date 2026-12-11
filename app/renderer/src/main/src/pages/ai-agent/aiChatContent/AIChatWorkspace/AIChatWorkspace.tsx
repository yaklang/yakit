import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useCreation, useMemoizedFn } from 'ahooks'
import { useStore } from 'zustand'
import classNames from 'classnames'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { YakitHint } from '@/components/yakitUI/YakitHint/YakitHint'
import { useCurrentRawData, useCurrentStore } from '@/pages/ai-re-act/hooks/useCurrentDataBySession'
import { AITabs, AITabsEnum } from '../../defaultConstant'
import type { AITabsEnumType, AIAgentTriggerEventInfo } from '../../aiAgentType'
import useAIAgentStore from '../../useContext/useStore'
import type { AIAgentFilePreviewHighlight, AIAgentTabPayload } from '../type'
import type { FileNodeProps } from '@/pages/yakRunner/FileTree/FileTreeType'
import emiter from '@/utils/eventBus/eventBus'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { getFileIconByName } from '@/pages/yakRunner/FileTree/icon'
import { getCodeSizeByPath, MAX_FILE_SIZE_BYTES } from '@/pages/yakRunner/utils'
import { yakitNotify } from '@/utils/notification'
import styles from './AIChatWorkspace.module.scss'
import { AIChatWorkspaceTabs, type AIChatWorkspaceTab } from './AIChatWorkspaceTabs/AIChatWorkspaceTabs'
import { AIChatWorkspaceTabContent, type HttpFlowSelectionProps } from './AIChatWorkspaceTabs/AIChatWorkspaceTabContent'
import type { RiskSelectionProps } from './AIChatWorkspaceTabs/AIChatWorkspaceTabContent'
import { previewOpenFilesStore } from '../../aiChatWelcome/FileTreeList/store/usePreviewOpenFiles'
import { registerWelcomeFilePreview } from '../../aiChatWelcome/FileTreeList/sidebarFilePreview'
import { YakitRoute } from '@/enums/yakitRoute'
import { isChatSession } from '../../utils/isChatSession'

interface AIChatWorkspaceProps extends HttpFlowSelectionProps {
  riskSelection?: RiskSelectionProps
  inViewPort?: boolean
  /** 当前 AI 页面是否处于欢迎界面。 */
  welcome?: boolean
  filePreviewData?: FileNodeProps
  setFilePreviewData: (data?: FileNodeProps) => void
  onTabsChange?: (count: number) => void
}

type WorkspaceTab = AIChatWorkspaceTab

export const AIChatWorkspace: React.FC<AIChatWorkspaceProps> = React.memo((props) => {
  const { welcome = false, inViewPort = true, filePreviewData, setFilePreviewData, onTabsChange } = props
  const selectionProps = useMemo(
    () => ({
      selectionScope: props.selectionScope,
      selectedHttpFlowIds: props.selectedHttpFlowIds,
      onSetSelectedHttpFlowIds: props.onSetSelectedHttpFlowIds,
      onRegisterTableSelectApi: props.onRegisterTableSelectApi,
    }),
    [props.selectionScope, props.selectedHttpFlowIds, props.onSetSelectedHttpFlowIds, props.onRegisterTableSelectApi],
  )
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi', 'yakitRoute'])

  const store = useCurrentStore()
  const rawData = useCurrentRawData()
  const execFileRecord = useStore(store, (state) => state.execFileRecord)
  const httpTabUpdate = useStore(store, (state) => state.httpTabUpdate)
  const riskTabUpdate = useStore(store, (state) => state.riskTabUpdate)
  // 原始数组会原地追加；按更新计数生成快照，确保 React Compiler 能感知数据变化。
  const httpRunTimeIDs = useCreation(() => [...rawData.httpRunTimeIDs], [rawData.httpRunTimeIDs, httpTabUpdate])
  const riskRunTimeIDs = useCreation(() => [...rawData.riskRunTimeIDs], [rawData.riskRunTimeIDs, riskTabUpdate])

  const { activeChat, pageId } = useAIAgentStore()
  const relatedRuntimeIDs = useMemo(() => activeChat?.RelatedRuntimeIDs ?? [], [activeChat?.RelatedRuntimeIDs])

  const [tabs, setTabs] = useState<WorkspaceTab[]>([])
  const [activeTabKey, setActiveTabKey] = useState('')
  const [showSelectedHttpFlows, setShowSelectedHttpFlows] = useState(false)
  const [showSelectedRisks, setShowSelectedRisks] = useState(false)
  const [showFileTooLargeHint, setShowFileTooLargeHint] = useState(false)
  /** switchAIActTab 带来的高亮，经 filePreviewData effect 打开 tab 时消费 */
  const pendingFileHighlightsRef = useRef<AIAgentFilePreviewHighlight[] | undefined>()
  /** 会话切换时递增，使进行中的 getCodeSizeByPath 返回后放弃 openTab */
  const openPreviewEpochRef = useRef(0)

  useEffect(() => {
    onTabsChange?.(tabs.length)
  }, [tabs.length])

  // 按 pageId 同步预览 tab，供本页侧栏搜索范围「当前打开」使用
  useEffect(() => {
    const files = tabs
      .filter((tab) => tab.type === AITabsEnum.File_Preview && tab.file?.path)
      .map((tab) => ({
        path: tab.file!.path,
        name: tab.file!.name || tab.label || tab.file!.path,
      }))
    previewOpenFilesStore.setPreviewOpenFiles(pageId, files)
  }, [tabs, pageId])

  useEffect(() => {
    return () => {
      previewOpenFilesStore.clear(pageId)
    }
  }, [pageId])

  const getDefaultLabel = useMemoizedFn((type: AITabsEnumType) => {
    const tab = AITabs[type]
    if (!tab) return type
    return t(tab.label) || tab.label
  })

  const openTab = useMemoizedFn((tab: WorkspaceTab) => {
    setTabs((current) => {
      const index = current.findIndex((item) => item.key === tab.key)
      if (index === -1) return [...current, tab]
      return current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...tab } : item))
    })
    setActiveTabKey(tab.key)
  })

  const onFocusRiskIdConsumed = useMemoizedFn(() => {
    setTabs((current) =>
      current.map((tab) =>
        tab.type === AITabsEnum.Risk && tab.focusRiskId !== undefined ? { ...tab, focusRiskId: undefined } : tab,
      ),
    )
  })

  const openFilePreview = useMemoizedFn(async (file: FileNodeProps, highlights?: AIAgentFilePreviewHighlight[]) => {
    if (file.isFolder) return
    const tabKey = `file:${file.path}`
    // 已打开的 tab 只聚焦/更新高亮；新开前先校验体积，过大则提示且不 push
    const alreadyOpen = tabs.some((item) => item.key === tabKey)
    const epoch = openPreviewEpochRef.current
    if (!alreadyOpen) {
      let size = 0
      try {
        const result = await getCodeSizeByPath(file.path)
        size = result.size
      } catch (err) {
        yakitNotify('error', t('FilePreview.loadFailed', { error: String(err) }))
        return
      }
      // 等待期间切会话：丢弃旧请求，避免把旧文件打开到新会话
      if (epoch !== openPreviewEpochRef.current) return
      if (size > MAX_FILE_SIZE_BYTES) {
        setShowFileTooLargeHint(true)
        if (filePreviewData?.path === file.path) {
          setFilePreviewData(undefined)
        }
        return
      }
    }
    openTab({
      key: tabKey,
      type: AITabsEnum.File_Preview,
      label: file.name || file.path,
      file,
      ...(highlights !== undefined ? { fileHighlights: highlights } : {}),
    })
  })

  useEffect(() => {
    if (!filePreviewData) return
    const highlights = pendingFileHighlightsRef.current
    pendingFileHighlightsRef.current = undefined
    openFilePreview(filePreviewData, highlights)
  }, [filePreviewData])

  useEffect(() => {
    openPreviewEpochRef.current += 1
    setTabs([])
    setActiveTabKey('')
    setShowSelectedHttpFlows(false)
    setShowSelectedRisks(false)
    setFilePreviewData(undefined)
  }, [activeChat?.SessionID])

  const onSwitchAIAgentTab = useMemoizedFn((data?: string) => {
    if (!data) return
    let payload: AIAgentTabPayload
    try {
      payload = JSON.parse(data)
    } catch {
      return
    }

    const { key, value, highlights } = payload
    if (key === AITabsEnum.File_Preview) {
      if (!value) {
        if (filePreviewData) openFilePreview(filePreviewData)
        return
      }
      const name = value.split(/[\\/]/).pop() || value
      const file: FileNodeProps = {
        parent: null,
        name,
        path: value,
        isFolder: false,
        icon: getFileIconByName(name),
        depth: 0,
        isLeaf: true,
      }
      // 同路径只更新高亮/激活 tab，避免再走 setState→effect 多一拍
      if (filePreviewData?.path === value) {
        openFilePreview(file, highlights)
        return
      }
      pendingFileHighlightsRef.current = highlights
      setFilePreviewData(file)
      return
    }

    if (key === AITabsEnum.Task_Detail) return
    const showSelected =
      (key === AITabsEnum.HTTP && payload.showSelectedHttpFlows === true) ||
      (key === AITabsEnum.Risk && payload.showSelectedRisks === true)
    if (key === AITabsEnum.HTTP) setShowSelectedHttpFlows(showSelected)
    if (key === AITabsEnum.Risk) setShowSelectedRisks(showSelected)
    if (showSelected && tabs.some((tab) => tab.key === key)) {
      setActiveTabKey(key)
      return
    }

    // 手动切换始终打开 tab，无数据时由内容区域展示空状态。
    openTab({
      key,
      type: key,
      label: getDefaultLabel(key),
      runtimeId: value,
      ...(key === AITabsEnum.Risk ? { focusRiskId: payload.focusRiskId } : {}),
    })
  })

  /** 搜索结束后清空预览上的搜索高亮 */
  const onClearFilePreviewSearchHighlights = useMemoizedFn(() => {
    setTabs((current) =>
      current.map((tab) =>
        tab.type === AITabsEnum.File_Preview && tab.fileHighlights?.length ? { ...tab, fileHighlights: [] } : tab,
      ),
    )
  })

  const onOpenTaskDetail = useMemoizedFn((data: string) => {
    let info: AIAgentTriggerEventInfo
    try {
      info = JSON.parse(data)
    } catch {
      return
    }
    if (!info?.params) return
    const { type, params } = info
    const key = params.key as string
    const taskId = (params.taskId || key) as string
    if (!key || !taskId) return
    const tabKey = `task:${key}`

    if (type === 'update') {
      if (!tabs.some((item) => item.key === tabKey)) return
      setTabs((current) =>
        current.map((item) =>
          item.key === tabKey
            ? {
                ...item,
                label: params.label ?? item.label,
                taskId: params.taskId ?? item.taskId,
                taskGoal: params.goal ?? item.taskGoal,
              }
            : item,
        ),
      )
      setActiveTabKey(tabKey)
      return
    }

    if (type === 'add') {
      openTab({
        key: tabKey,
        type: AITabsEnum.Task_Detail,
        label: params.label || key,
        taskId,
        taskGoal: params.goal,
      })
    }
  })

  useEffect(() => {
    if (!inViewPort) return
    emiter.on('switchAIActTab', onSwitchAIAgentTab)
    emiter.on('actionAITaskContentTab', onOpenTaskDetail)
    emiter.on('clearAIFilePreviewSearchHighlights', onClearFilePreviewSearchHighlights)
    return () => {
      emiter.off('switchAIActTab', onSwitchAIAgentTab)
      emiter.off('actionAITaskContentTab', onOpenTaskDetail)
      emiter.off('clearAIFilePreviewSearchHighlights', onClearFilePreviewSearchHighlights)
    }
  }, [inViewPort])

  useEffect(() => {
    if (inViewPort && welcome && pageId === YakitRoute.AI_Agent) return registerWelcomeFilePreview(onSwitchAIAgentTab)
  }, [inViewPort, welcome, pageId])

  const operationLogList = useCreation(() => {
    return Array.from(execFileRecord.values())
      .flat()
      .sort((a, b) => b.order - a.order)
  }, [execFileRecord])

  const activeTab = tabs.find((item) => item.key === activeTabKey)

  /** 关闭 runtimeId 筛选标签，恢复为会话聚合视图（同 AIChatContent 行为）*/
  const onClearRuntimeFilter = useMemoizedFn(() => {
    if (!activeTabKey) return
    setTabs((current) => current.map((item) => (item.key === activeTabKey ? { ...item, runtimeId: undefined } : item)))
  })

  const filterTagDom = useMemo(() => {
    if (!activeTab?.runtimeId) return null
    const showId = activeTab.runtimeId.slice(0, 20) + '…'
    return (
      <YakitTag color="info" closable onClose={onClearRuntimeFilter}>
        {showId}
      </YakitTag>
    )
  }, [activeTab?.runtimeId, onClearRuntimeFilter])

  const closeTab = useMemoizedFn((key: string) => {
    const index = tabs.findIndex((item) => item.key === key)
    const nextTabs = tabs.filter((item) => item.key !== key)
    setTabs(nextTabs)
    if (activeTabKey === key) {
      const next = nextTabs[index] || nextTabs[index - 1]
      setActiveTabKey(next?.key || '')
    }
  })

  const closeOtherTabs = useMemoizedFn((key: string) => {
    setTabs((current) => current.filter((item) => item.key === key))
    setActiveTabKey(key)
  })

  const closeRightTabs = useMemoizedFn((key: string) => {
    const index = tabs.findIndex((item) => item.key === key)
    if (index === -1) return
    const nextTabs = tabs.slice(0, index + 1)
    setTabs(nextTabs)
    if (!nextTabs.some((item) => item.key === activeTabKey)) {
      setActiveTabKey(key)
    }
  })

  const closeAllTabs = useMemoizedFn(() => {
    setTabs([])
    setActiveTabKey('')
  })

  const showAll = welcome && !isChatSession(activeChat)
  const runtimeId = activeTab?.runtimeId
  const runTimeIds = useMemo(
    () => [...new Set(runtimeId ? [runtimeId] : httpRunTimeIDs.concat(relatedRuntimeIDs))],
    [runtimeId, httpRunTimeIDs, relatedRuntimeIDs],
  )
  const riskRunTimeIds = useMemo(
    () => [...new Set(runtimeId ? [runtimeId] : riskRunTimeIDs.concat(relatedRuntimeIDs))],
    [runtimeId, riskRunTimeIDs, relatedRuntimeIDs],
  )

  return (
    <div className={styles['workspace']}>
      <AIChatWorkspaceTabs
        tabs={tabs}
        activeKey={activeTabKey}
        onActiveChange={setActiveTabKey}
        onClose={closeTab}
        onCloseOthers={closeOtherTabs}
        onCloseRight={closeRightTabs}
        onCloseAll={closeAllTabs}
      />
      <div className={styles['workspace-body']}>
        <div
          className={classNames(styles['workspace-pane'], {
            [styles['workspace-pane-gutter']]:
              activeTab?.type === AITabsEnum.HTTP || activeTab?.type === AITabsEnum.Risk,
          })}
        >
          <AIChatWorkspaceTabContent
            activeTab={activeTab}
            showAll={showAll}
            runTimeIds={runTimeIds}
            riskRunTimeIds={riskRunTimeIds}
            filterTagDom={filterTagDom}
            selectionProps={selectionProps}
            showSelectedHttpFlows={showSelectedHttpFlows}
            onShowSelectedHttpFlowsChange={setShowSelectedHttpFlows}
            riskSelection={props.riskSelection}
            showSelectedRisks={showSelectedRisks}
            onShowSelectedRisksChange={setShowSelectedRisks}
            focusRiskId={activeTab?.focusRiskId}
            onFocusRiskIdConsumed={onFocusRiskIdConsumed}
            operationLogList={operationLogList}
            sessionID={activeChat?.SessionID}
          />
        </div>
      </div>
      <YakitHint
        visible={showFileTooLargeHint}
        title={t('FilePreview.warningTitle')}
        content={t('FilePreview.tooLarge')}
        cancelButtonProps={{ style: { display: 'none' } }}
        onOk={() => setShowFileTooLargeHint(false)}
        okButtonText={t('YakitButton.iKnow')}
      />
    </div>
  )
})
