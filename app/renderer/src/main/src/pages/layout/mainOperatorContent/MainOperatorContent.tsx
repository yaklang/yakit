import { getWebFuzzerNodeKind } from './webFuzzerNode'
import React, { useState, useEffect, useRef, useMemo, useImperativeHandle } from 'react'
import { Layout, Form, Tooltip } from 'antd'
import { ExclamationCircleOutlined } from '@ant-design/icons'
import type {
  MainOperatorContentProps,
  OnlyPageCache,
  PageCache,
  TabContentProps,
  TabItemProps,
  MultipleNodeInfo,
  TabListProps,
  SubTabListProps,
  SubTabItemProps,
  TabChildrenProps,
  PageBodyItemProps,
  PageBodyContentProps,
  SubTabGroupItemProps,
  GroupRightClickShowContentProps,
  OperateGroup,
  DroppableCloneProps,
  SubTabsProps,
  SwitchSubMenuItemProps,
} from './MainOperatorContentType'
import styles from './MainOperatorContent.module.scss'
import {
  YakitRouteToPageInfo,
  SingletonPageRoute,
  NoPaddingRoute,
  type ComponentParams,
  getDefaultFixedTabs,
  LogOutCloseRoutes,
  getDefaultFixedTabsNoSinglPageRoute,
  isIndependentTabRoute,
  isRouteKeyScopedTab,
} from '@/routes/newRoute'
import {
  isEnpriTraceAgent,
  isBreachTrace,
  isEnterpriseOrSimpleEdition,
  isEnterpriseEdition,
  isIRify,
  isMemfit,
  isWFCacheEdition,
  isYakit,
  isCommunityYakit,
  isCommunityEdition,
  isEnpriTrace,
} from '@/utils/envfile'
import { useCreation, useGetState, useLongPress, useMemoizedFn, useThrottleFn, useUpdateEffect } from 'ahooks'
import {
  DragDropContext,
  Droppable,
  Draggable,
  type DragUpdate,
  type ResponderProvided,
  type DragStart,
  type BeforeCapture,
  type DropResult,
} from '@hello-pangea/dnd'
import classNames from 'classnames'
import _ from 'lodash'
import { routeConvertKey } from '../publicMenu/utils'
import { CheckIcon } from '@yakit-libs/yakit-ui-icons/oldicon/CheckIcon'
import type { RouteToPageProps } from '../publicMenu/PublicMenu'
import { type SubscribeCloseType, type YakitSecondaryConfirmProps, useSubscribeClose } from '@/store/tabSubscribe'
import { YakitModalConfirm, showYakitModal } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { defaultUserInfo } from '@/pages/userInfoDefaults'
import { useStore } from '@/store'
import { getRemoteProjectValue, getRemoteValue, setRemoteProjectValue, setRemoteValue } from '@/utils/kv'
import type { GroupCount, QueryYakScriptsResponse } from '@/pages/invoker/schema'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { yakitFailed, yakitNotify } from '@/utils/notification'
import { randomString } from '@/utils/randomUtil'
import { showByRightContext } from '@/components/yakitUI/YakitMenu/showByRightContext'
import ReactResizeDetector from 'react-resize-detector'
import { compareAsc } from '@/pages/yakitStore/viewers/compareAsc'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitMenu, type YakitMenuItemProps, type YakitMenuItemType } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { YakitCheckbox } from '@/components/yakitUI/YakitCheckbox/YakitCheckbox'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import type { ScrollProps } from '@/components/TableVirtualResize/TableVirtualResizeType'
import {
  ChevronDoubleLeftOutlined,
  ChevronDoubleRightOutlined,
  PlusOutlined,
  PlusSmOutlined,
  SortAscendingOutlined,
  SortDescendingOutlined,
  StorageOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
const DownloadAllPlugin = React.lazy(() =>
  import('@/pages/simpleDetect/SimpleDetect').then((m) => ({ default: m.DownloadAllPlugin })),
)

import { getHotPatchCodeInfo } from '@/pages/fuzzer/fuzzerHotPatchUtils'
import { type FuzzerCacheDataProps, getFuzzerCacheData } from '@/pages/fuzzer/fuzzerCacheData'
import type { ShareValueProps } from '@/pages/fuzzer/HTTPFuzzerPage'
import { useEditorHeaderVisibility } from '@/store/editorHeaderVisibility'
import type { AdvancedConfigValueProps } from '@/pages/fuzzer/HttpQueryAdvancedConfig/HttpQueryAdvancedConfigType'
import { RenderFuzzerSequence, RenderSubPage } from './renderSubPage/RenderSubPage'
import { SubTabCountDropdown } from './SubTabCountDropdown'
import FirstTabRouteMenu from './FirstTabRouteMenu/FirstTabRouteMenu'
import MemfitTabItem from './MemfitTabItem/MemfitTabItem'
import { getItemStyle } from './getItemStyle'
import {
  initSubTabGlobalListeners,
  registerSubTabPageHandlers,
  unregisterSubTabPageHandlers,
} from './subTabEventRegistry'
import { isSubTabGroupNode } from './subTabOverview'
import { useSubTabOverviewScroll } from './useSubTabOverviewScroll'
import { isPageRouteActive } from '@/utils/getMainOperatorPageBodyContainer'
import type { WebFuzzerType } from '@/pages/fuzzer/WebFuzzerPage/WebFuzzerPageType'
import { sendDuplexConn } from '@/utils/duplex/duplex'
import {
  type WorkspaceSnapshot,
  type WorkspaceFrame,
  WorkspaceProjectMismatchError,
  blockWorkspaceEdit,
  createWorkspaceHandoff,
  trackWorkspaceHistory,
  waitForWorkspaceIdle,
  workspacePhase,
} from '@/store/webFuzzerHandoff'
import { type SequenceFocus, useSequenceFocus } from '@/store/webFuzzerSequenceFocus'
import { WebFuzzerWorkspaceBoundary } from './WebFuzzerWorkspaceBoundary'
import {
  type FuzzerSequenceCacheDataProps,
  cancelFuzzerSequenceCache,
  flushFuzzerSequenceCache,
  useFuzzerSequence,
} from '@/store/fuzzerSequence'
import { closeWebFuzzerProject, currentWebFuzzerProject, openWebFuzzerProject } from '@/store/webFuzzerProject'
import emiter from '@/utils/eventBus/eventBus'
import { shallow } from 'zustand/shallow'
import { RemoteGV } from '@/yakitGV'
import {
  type AddYakitScriptPageInfoProps,
  type AuditCodePageInfoProps,
  type CodeScanPageInfoProps,
  type HTTPHackerPageInfoProps,
  type MITMHackerPageInfoProps,
  type HTTPHistoryAnalysisPageInfo,
  type ModifyNotepadPageInfoProps,
  type PageNodeItemProps,
  type PageProps,
  type PluginHubPageInfoProps,
  type RiskPageInfoProps,
  defPage,
  getFuzzerProcessedCacheData,
  saveFuzzerCache,
  acceptFuzzerSnapshot,
  rememberInheritedFuzzerSettings,
  applyRemoteFuzzerCache,
  saveAIAgentCache,
  usePageInfo,
  type AIForgeEditorPageInfoProps,
  type AIToolEditorPageInfoProps,
  type YakRunnerScanHistoryPageInfoProps,
  type RuleManagementPageInfoProps,
  type AuditHoleInfoProps,
} from '@/store/pageInfo'
import { safeParseFuzzerCache, sanitizeFuzzerCachePageParams } from '@/store/parseFuzzerCache'
import { adoptOrphanCacheTabs } from './adoptOrphanCacheTabs'
import { dedupeCacheNodesById, dedupeMultipleNodeTree, dedupePageNodesByPageId } from './cacheNodeDedupe'
import { useOpenAIAgentPage } from './useOpenAIAgentPage'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { ReActChatEventEnum } from '@/pages/ai-agent/defaultConstant'
import { mergeAIAgentPageTabs } from './mergeAIAgentPageTabs'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import cloneDeep from 'lodash/cloneDeep'
import { apiFetchQueryYakScriptGroupLocal } from '@/pages/plugins/utils'
import type { ExpandAndRetractExcessiveState } from '@/pages/plugins/operator/expandAndRetract/ExpandAndRetract'
import {
  DefFuzzerTableMaxData,
  HotPatchDefaultContent,
  defaultAdvancedConfigShow,
  defaultAdvancedConfigValue,
  defaultPostTemplate,
} from '@/defaultConstants/HTTPFuzzerPage'
import {
  defPluginBatchExecuteExtraFormValue,
  defaultPluginBatchExecutorPageInfo,
} from '@/defaultConstants/PluginBatchExecutor'
import { defaultBrutePageInfo } from '@/defaultConstants/NewBrute'
import { defaultScanPortPageInfo } from '@/defaultConstants/NewPortScan'
import { defaultPocPageInfo } from '@/defaultConstants/YakPoC'
import { defaultSpaceEnginePageInfo } from '@/defaultConstants/SpaceEnginePage'
import { defaultSimpleDetectPageInfo } from '@/defaultConstants/SimpleDetectConstants'
import { YakitRoute } from '@/enums/yakitRoute'
import { defaultAddYakitScriptPageInfo } from '@/defaultConstants/AddYakitScript'
import { useMenuHeight } from '@/store/menuHeight'
import { MENU_VISIBILITY_GUIDE_TAB_ADD_TARGET } from '@/components/layout/menuVisibilityGuide/MenuVisibilityGuide'
import type { HybridScanInputTarget } from '@/models/HybridScan'
import { defaultWebsocketFuzzerPageInfo } from '@/defaultConstants/WebsocketFuzzer'
import { defaultCodecPageInfo } from '@/defaultConstants/Codec'
import { DuplicateTabContent, type RecoveryModel, RestoreTabContent } from './TabRenameModalContent'
import {
  type FuzzerConfig,
  type QueryFuzzerConfigRequest,
  type SaveFuzzerConfigRequest,
  type WebFuzzerTabPush,
  apiQueryFuzzerConfig,
  apiSaveFuzzerConfig,
} from './utils'
import { defaultCodeScanPageInfo } from '@/defaultConstants/CodeScan'
import { FuzzerRemoteGV } from '@/enums/fuzzer'
import { defaultModifyNotepadPageInfo } from '@/defaultConstants/ModifyNotepad'
import type { APIFunc } from '@/apiUtils/type'
import { GlobalConfigRemoteGV } from '@/enums/globalConfig'
import { defaultHTTPHistoryAnalysisPageInfo } from '@/defaultConstants/hTTPHistoryAnalysis'
import type { BatchAddNewGroupFormItem } from './BatchAddNewGroup'
import useShortcutKeyTrigger from '@/utils/globalShortcutKey/events/useShortcutKeyTrigger'
import { getGlobalShortcutKeyEvents } from '@/utils/globalShortcutKey/events/global'
import {
  convertKeyEventToKeyCombination,
  sortKeysCombination,
  unregisterShortcutFocusHandle,
} from '@/utils/globalShortcutKey/utils'
import { keepSearchNameMapStore } from '@/store/keepSearchName'
import {
  assertValidMcpWebFuzzerExecution,
  clearMcpWebFuzzerExecutions,
  queueMcpWebFuzzerExecution,
  type McpWebFuzzerExecution,
} from '@/utils/eventBus/events/webFuzzer'
import { useHttpFlowStore } from '@/store/httpFlow'
import { type TFunction, useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { useProxy } from '@/hook/useProxy'
import { JSONParseLog } from '@/utils/tool'
import { restoreAIAgentTabCache } from '@/store/aiAgentTabCache'
import { type SoftMode, useSoftMode, YakitModeEnum } from '@/store/softMode'
import { useTheme } from '@/hook/useTheme'
import { RemoteSoftModeGV } from '@/enums/softMode'
import { debugToPrintLogs } from '@/utils/logCollection'
import { scheduleIdleTask } from '@/utils/scheduleIdleTask'
import {
  applyWebFuzzerTabMutation,
  buildWebFuzzerSnapshot,
  countWebFuzzerTabs,
  filterMissingWebFuzzerNodes,
  getChangedWebFuzzerTabIds,
  getWebFuzzerFocusPageId,
  type WebFuzzerPushNode,
} from './webFuzzerTabPush'
import {
  getGroupLength,
  getWebFuzzerGroupColorStyle,
  isCustomWebFuzzerGroupColor,
  pickWebFuzzerGroupColor,
  useWebFuzzerGroupColorStyle,
  webFuzzerGroupColorList,
} from './webFuzzerGroupColor'
import { generateGroupId } from './groupIdUtils'

const BatchAddNewGroup = React.lazy(() => import('./BatchAddNewGroup'))
const BatchEditGroup = React.lazy(() => import('./BatchEditGroup/BatchEditGroup'))
const TabRenameModalContent = React.lazy(() => import('./TabRenameModalContent'))
const PageItem = React.lazy(() => import('./PageItem'))

const { Content } = Layout
const { ipcRenderer } = window.require('electron')

/** 关闭组的提示缓存字段 */
const Close_Group_Tip = 'close-group_tip'

const droppable = 'droppable'
const droppableGroup = 'droppableGroup'
// 支持「复制标签页」的路由列表（仅组内 tab 显示菜单项）。
const duplicateTabRoutes: YakitRoute[] = [YakitRoute.HTTPFuzzer, YakitRoute.Codec]
const pageTabItemRightOperation: (t: TFunction) => YakitMenuItemType[] = (t) => {
  return [
    {
      label: t('YakitButton.rename'),
      key: 'rename',
    },
    {
      label: t('MainOperatorContent.moveToGroup'),
      key: 'addToGroup',
      children: [
        // {
        //     label: "新建组",
        //     itemIcon: <OutlinePlusIcon />,
        //     key: "newGroup"
        // },
        {
          label: t('MainOperatorContent.batchNewGroup'),
          itemIcon: <PlusOutlined color="currentColor" />,
          key: 'batchNewGroup',
        },
      ],
    },
    // 组内的tab才有下面这个菜单
    // {
    //     label: "从组中移出",
    //     key: "removeFromGroup"
    // },
    {
      type: 'divider',
    },
    {
      label: t('MainOperatorContent.closeCurrentTab'),
      key: 'remove',
    },
    {
      label: t('MainOperatorContent.closeOtherTabs'),
      key: 'removeOtherItems',
    },
  ]
}
/**
 * 获取oldArray中被删除的数据
 * @param oldArray
 * @param newArray
 * @returns
 */
const getDeletedItems = (oldArray: MultipleNodeInfo[], newArray: MultipleNodeInfo[]): MultipleNodeInfo[] => {
  const newArrayIds = new Set(newArray.map((item) => item.id))
  return oldArray.filter((oldItem) => !newArrayIds.has(oldItem.id))
}
/**
 * 生成组id
 * @returns {string} 生成的组id
 */
export { generateGroupId } from './groupIdUtils'

const generateTabIdentity = (key: string, index?: number) => {
  const time = `${Date.now()}${typeof index === 'number' ? `-${index}` : ''}`
  const tabId = `${key}-[${randomString(6)}]-${time}`
  return { time, tabId }
}

/** 计算 Plugin_OP / ContextMenuResult 下一个 Tab 序号（取已有 Tab 最大编号 + 1） */
const getPluginOpNextTabIndex = (pages: PageCache[], pluginName: string) => {
  const samePluginPages = pages.filter((item) => isIndependentTabRoute(item.route) && item.menuName === pluginName)
  if (samePluginPages.length === 0) return 1
  let max = 0
  samePluginPages.forEach((item) => {
    const match = item.verbose?.match(/-(\d+)$/)
    if (match) max = Math.max(max, parseInt(match[1], 10))
  })
  return max + 1
}

/** 一级多开页面的菜单名：插件页用插件名（无则回落页面名），其余页面一律用页面名；为空表示不打开 */
const getMultiOpenMenuName = (route: YakitRoute | string, pluginName?: string) => {
  const label = YakitRouteToPageInfo[route as YakitRoute]?.label || ''
  return isIndependentTabRoute(route) ? pluginName || label : label
}

/** 当前 AI Agent 标签数量加一，作为新标签序号 */
const getAIAgentNextTabIndex = (pages: PageCache[]) =>
  pages.filter((item) => item.route === YakitRoute.AI_Agent).length + 1

/** 一级 Tab 内容已真实挂载：非空且不是懒加载占位文案（i18n 占位由调用方传入） */
const isTabBodyContentLoaded = (textContent: string, i18nLoadingText: string) =>
  textContent !== '' && textContent !== 'loading page ...' && textContent !== i18nLoadingText

/**
 * 收集所有的组
 */
const collectGroupsWithChildren = (data: MultipleNodeInfo[]) => {
  const result: MultipleNodeInfo[] = []
  function traverse(list: MultipleNodeInfo[]) {
    list.forEach((item: MultipleNodeInfo) => {
      if (Array.isArray(item.groupChildren) && item.groupChildren.length > 0) {
        result.push(item)
        traverse(item.groupChildren)
      }
    })
  }
  traverse(data)
  return result
}

/**
 * 获取所有tab页对象
 */
const collectLeafNodes = (data: MultipleNodeInfo[]) => {
  const leafNodes: MultipleNodeInfo[] = []
  function traverse(item: MultipleNodeInfo) {
    // 如果存在 groupChildren 且不为空，则继续递归
    if (Array.isArray(item.groupChildren) && item.groupChildren.length > 0) {
      item.groupChildren.forEach((child) => traverse(child))
    } else {
      // 如果没有子节点，则认为是叶子节点
      leafNodes.push(item)
    }
  }
  data.forEach((item) => traverse(item))
  return leafNodes
}

/**
 * 移除指定id的tab页对象
 */
const filterTabByIds = (data: MultipleNodeInfo[], idsToRemove: string[]) => {
  return data
    .map((item) => {
      if (Array.isArray(item.groupChildren)) {
        item.groupChildren = filterTabByIds(item.groupChildren, idsToRemove)
      }
      return item
    })
    .filter((item) => {
      const isGroup = isSubTabGroupNode(item)
      const shouldRemoveById = idsToRemove.includes(item.id)
      const shouldRemoveEmptyGroup = isGroup && item.groupChildren?.length === 0
      return !shouldRemoveById && !shouldRemoveEmptyGroup
    })
}

/**
 * 判断指定tab页id是否在subPage里面
 */
const containsId = (data: MultipleNodeInfo[], targetId: string) => {
  for (const item of data) {
    if (item.id === targetId) return true
    if (Array.isArray(item.groupChildren)) {
      const foundInChildren = containsId(item.groupChildren, targetId)
      if (foundInChildren) return true
    }
  }
  return false
}

/**
 * 更新MultipleNodeList id groupId
 */
const rebuildMultipleNodeTree = (key: string, cache: MultipleNodeInfo[]): MultipleNodeInfo[] => {
  const groupIdMap = new Map<string, string>()

  // 1. 收集所有 groupId（排除 0）
  const allGroupIds = new Set<string>()
  cache.forEach((node) => {
    if (node.groupId !== '0') {
      allGroupIds.add(node.groupId)
    }
  })

  // 2. 生成新组id
  allGroupIds.forEach((gid) => {
    groupIdMap.set(gid, generateGroupId())
  })

  // 3. 递归更新
  const updateNode = (node: MultipleNodeInfo): MultipleNodeInfo => {
    let newId = node.id
    let newGroupId = node.groupId

    // 1. 组节点（id 被当 groupId 使用）
    if (groupIdMap.has(node.id)) {
      newId = groupIdMap.get(node.id)!
      newGroupId = '0'
    } else {
      // 2. 普通节点
      const { tabId } = generateTabIdentity(key)
      newId = tabId
    }

    // 3. 修复 groupId
    if (node.groupId !== '0' && groupIdMap.has(node.groupId)) {
      newGroupId = groupIdMap.get(node.groupId)!
    }

    return {
      ...node,
      id: newId,
      groupId: newGroupId,
      pageParams: node.pageParams
        ? {
            ...node.pageParams,
            id: newId,
            groupId: newGroupId,
          }
        : undefined,
      groupChildren: node.groupChildren ? node.groupChildren.map(updateNode) : undefined,
    }
  }

  // 4. 重建 id
  return cache.map(updateNode)
}

/**
 * @description 通过id在subPage中找到对应的item
 * @returns {currentItem:MultipleNodeInfo,index:number,subIndex:number}
 * */
const getPageItemById = (subPage: MultipleNodeInfo[], id: string) => {
  let current: MultipleNodeInfo = {
    id: '0',
    verbose: '',
    sortFieId: 1,
    groupId: '0',
  }
  let index = -1
  let subIndex = -1
  const l = subPage.length
  for (let i = 0; i < l; i++) {
    const element = subPage[i]
    if (element.id === id) {
      current = { ...element }
      index = i
      break
    }
    let isBreak = false
    const groupChildrenList = element.groupChildren || []
    const gLength = groupChildrenList.length
    for (let j = 0; j < gLength; j++) {
      const children = groupChildrenList[j]
      if (children.id === id) {
        current = { ...children }
        isBreak = true
        index = i
        subIndex = j
        break
      }
    }
    if (isBreak) break
  }
  return { current, index, subIndex }
}
// 软件初始化时的默认打开页面数据
const getInitPageCache: (softMode: SoftMode) => PageCache[] = (softMode) => {
  if (isIRify()) {
    return [
      {
        routeKey: routeConvertKey(YakitRoute.NewHome, ''),
        verbose: '首页',
        verboseKey: 'YakitRoute.home',
        menuName: YakitRouteToPageInfo[YakitRoute.NewHome].label,
        route: YakitRoute.NewHome,
        singleNode: true,
        multipleNode: [],
      },
    ]
  }

  if (isMemfit()) {
    return [
      {
        routeKey: routeConvertKey(YakitRoute.AI_Agent, ''),
        verbose: 'AIAgent',
        verboseKey: 'YakitRoute.AIAgent',
        menuName: YakitRouteToPageInfo[YakitRoute.AI_Agent].label,
        route: YakitRoute.AI_Agent,
        singleNode: true,
        multipleNode: [],
      },
      {
        routeKey: routeConvertKey(YakitRoute.AI_REPOSITORY, ''),
        verbose: '知识库',
        verboseKey: 'YakitRoute.ai-repository',
        menuName: YakitRouteToPageInfo[YakitRoute.AI_REPOSITORY].label,
        route: YakitRoute.AI_REPOSITORY,
        singleNode: true,
        multipleNode: [],
      },
    ]
  }

  if (isYakit()) {
    if (isEnpriTraceAgent()) {
      return []
    }
    if (isEnpriTrace()) {
      return [
        {
          routeKey: routeConvertKey(YakitRoute.NewHome, ''),
          verbose: '首页',
          verboseKey: 'YakitRoute.home',
          menuName: YakitRouteToPageInfo[YakitRoute.NewHome].label,
          route: YakitRoute.NewHome,
          singleNode: true,
          multipleNode: [],
        },
        {
          routeKey: routeConvertKey(YakitRoute.DB_HTTPHistory, ''),
          verbose: 'History',
          verboseKey: 'YakitRoute.History',
          menuName: YakitRouteToPageInfo[YakitRoute.DB_HTTPHistory].label,
          route: YakitRoute.DB_HTTPHistory,
          singleNode: true,
          multipleNode: [],
        },
      ]
    }
    if (isCommunityYakit()) {
      if (softMode === YakitModeEnum.Scan) {
        return [
          {
            routeKey: routeConvertKey(YakitRoute.NewHome, ''),
            verbose: '首页',
            verboseKey: 'YakitRoute.home',
            menuName: YakitRouteToPageInfo[YakitRoute.NewHome].label,
            route: YakitRoute.NewHome,
            singleNode: true,
            multipleNode: [],
          },
          {
            routeKey: routeConvertKey(YakitRoute.DB_HTTPHistory, ''),
            verbose: 'History',
            verboseKey: 'YakitRoute.History',
            menuName: YakitRouteToPageInfo[YakitRoute.DB_HTTPHistory].label,
            route: YakitRoute.DB_HTTPHistory,
            singleNode: true,
            multipleNode: [],
          },
        ]
      }
      if (softMode === YakitModeEnum.SecurityExpert) {
        return [
          {
            routeKey: routeConvertKey(YakitRoute.MITMHacker, ''),
            verbose: 'MITM 交互式劫持',
            verboseKey: 'YakitRoute.MITM Interactive Hijacking',
            menuName: YakitRouteToPageInfo[YakitRoute.MITMHacker].label,
            route: YakitRoute.MITMHacker,
            singleNode: true,
            multipleNode: [],
          },
          {
            routeKey: routeConvertKey(YakitRoute.HTTPFuzzer, ''),
            verbose: 'Web Fuzzer',
            verboseKey: 'YakitRoute.WebFuzzer',
            menuName: YakitRouteToPageInfo[YakitRoute.HTTPFuzzer].label,
            route: YakitRoute.HTTPFuzzer,
            singleNode: false,
            multipleLength: 0,
            multipleNode: [],
          },
          {
            routeKey: routeConvertKey(YakitRoute.DB_HTTPHistory, ''),
            verbose: 'History',
            verboseKey: 'YakitRoute.History',
            menuName: YakitRouteToPageInfo[YakitRoute.DB_HTTPHistory].label,
            route: YakitRoute.DB_HTTPHistory,
            singleNode: true,
            multipleNode: [],
          },
        ]
      }
      if (softMode === YakitModeEnum.Classic) {
        return [
          {
            routeKey: routeConvertKey(YakitRoute.NewHome, ''),
            verbose: '首页',
            verboseKey: 'YakitRoute.home',
            menuName: YakitRouteToPageInfo[YakitRoute.NewHome].label,
            route: YakitRoute.NewHome,
            singleNode: true,
            multipleNode: [],
          },
          {
            routeKey: routeConvertKey(YakitRoute.DB_HTTPHistory, ''),
            verbose: 'History',
            verboseKey: 'YakitRoute.History',
            menuName: YakitRouteToPageInfo[YakitRoute.DB_HTTPHistory].label,
            route: YakitRoute.DB_HTTPHistory,
            singleNode: true,
            multipleNode: [],
          },
        ]
      }
      return []
    }
  }
  return []
}

// 软件初始化时的默认当前打开页面的key
const getInitActiveTabKey = (softMode: SoftMode) => {
  if (isMemfit()) {
    return YakitRoute.AI_Agent
  }

  if (isIRify()) {
    return YakitRoute.NewHome
  }

  if (isYakit()) {
    if (isEnpriTraceAgent()) {
      return ''
    }
    if (isEnpriTrace()) {
      return YakitRoute.NewHome
    }
    if (isCommunityYakit()) {
      if (softMode === YakitModeEnum.SecurityExpert) {
        return YakitRoute.MITMHacker
      }
      if (softMode === YakitModeEnum.Classic) {
        return YakitRoute.NewHome
      }
      if (softMode === YakitModeEnum.Scan) {
        return YakitRoute.NewHome
      }
      return ''
    }
    return ''
  }
  return ''
}

const reorder = (list: any[], startIndex: number, endIndex: number) => {
  const result = [...list]
  const [removed] = result.splice(startIndex, 1)
  result.splice(endIndex, 0, removed)
  return result
}

/**
 * 获取二级菜单所有打开的tab标签页个数
 * @returns {number} total
 */
const getSubPageTotal = (subPage) => {
  let total: number = 0
  subPage.forEach((ele) => {
    if (ele.groupChildren && ele.groupChildren.length > 0) {
      total += ele.groupChildren.length
    } else {
      total += 1
    }
  })
  return total
}

import { setChildWindowHash } from '@/utils/childWindowHash'
import { XSolid } from '@yakit-libs/yakit-ui-icons/solid'
export { getChildWindowHash, setChildWindowHash } from '@/utils/childWindowHash'
export const MainOperatorContent: React.FC<MainOperatorContentProps> = React.memo((props) => {
  const { routeKeyToLabel } = props
  const { t, i18n } = useI18nNamespaces(['layout', 'yakitRoute'])
  const { theme } = useTheme()

  const [loading, setLoading] = useState(false)
  // 缓存恢复完成前禁止操作，避免覆盖新标签。
  const [initializing, setInitializing] = useState(true)

  useShortcutKeyTrigger('screenshot', () => {
    ipcRenderer.invoke('activate-screenshot')
  })

  const {
    setPagesData,
    setSelectGroupId,
    addPagesDataCache,
    pages,
    getCurrentSelectPageId,
    queryPagesDataById,
    setCurrentPageTabRouteKey,
  } = usePageInfo(
    (s) => ({
      setPagesData: s.setPagesData,
      setSelectGroupId: s.setSelectGroupId,
      addPagesDataCache: s.addPagesDataCache,
      pages: s.pages,
      getCurrentSelectPageId: s.getCurrentSelectPageId,
      queryPagesDataById: s.queryPagesDataById,
      setCurrentPageTabRouteKey: s.setCurrentPageTabRouteKey,
    }),
    shallow,
  )

  useEffect(() => {
    ipcRenderer.on('child-window-hash', (event, { hash }) => {
      setChildWindowHash(hash)
    })
    return () => {
      setChildWindowHash('')
      ipcRenderer.send('close-childWin')
      ipcRenderer.removeAllListeners('child-window-hash')
    }
  }, [])

  useEffect(() => {
    // 提前加载头部隐藏偏好，避免 History 等页面首帧先展开再折叠。
    void useEditorHeaderVisibility.getState().initialize()
  }, [])

  const { softMode } = useSoftMode()
  const isSecurityExpert = useMemo(() => {
    return isCommunityYakit() && softMode === YakitModeEnum.SecurityExpert
  }, [softMode])

  // tab数据
  const [pageCache, setPageCache, getPageCache] = useGetState<PageCache[]>(
    _.cloneDeepWith(getInitPageCache(softMode)) || [],
  )
  const [currentTabKey, setCurrentTabKey] = useState<YakitRoute | string>(getInitActiveTabKey(softMode))
  const onCloseDeletedAISessionTabs = useMemoizedFn((pageIds: string[]) => {
    const route = YakitRoute.AI_Agent
    const pages = getPageCache()
    const deletedPageIds = new Set(pageIds)
    const closed = new Set(
      pages
        .filter((page) => page.route === route && page.routeKey !== route && deletedPageIds.has(page.routeKey))
        .map((page) => page.routeKey),
    )
    if (!closed.size) return

    const remaining = pages.filter((page) => !closed.has(page.routeKey))
    setPageCache(remaining)
    const store = usePageInfo.getState()
    closed.forEach((id) => store.removePagesDataCacheById(route, id))
    const fixed = remaining.find((page) => page.routeKey === route)
    if (closed.has(store.getCurrentSelectPageId(route))) {
      store.setCurrentSelectPageId(route, fixed?.routeKey ?? '')
    }
    setCurrentTabKey((active) => {
      if (!closed.has(active)) return active
      if (fixed) return fixed.routeKey
      const index = pages.findIndex((page) => page.routeKey === active)
      const previous = pages
        .slice(0, index)
        .reverse()
        .find((page) => !closed.has(page.routeKey))
      return previous?.routeKey ?? remaining[0]?.routeKey ?? ''
    })
  })
  useEffect(() => {
    emiter.on('closeDeletedAISessionTabs', onCloseDeletedAISessionTabs)
    return () => emiter.off('closeDeletedAISessionTabs', onCloseDeletedAISessionTabs)
  }, [onCloseDeletedAISessionTabs])
  useEffect(() => {
    if (currentTabKey === YakitRoute.Settings) return
    if (softMode === YakitModeEnum.SecurityExpert) {
      getRemoteValue(RemoteSoftModeGV.YakitCESecurityExpertSelectFirstTabKey)
        .then((cacheTabKey) => {
          if (cacheTabKey) {
            setCurrentTabKey(cacheTabKey)
          } else {
            setCurrentTabKey(YakitRoute.MITMHacker)
          }
        })
        .catch(() => {
          setCurrentTabKey(YakitRoute.MITMHacker)
        })
    }
  }, [softMode])
  useEffect(() => {
    setCurrentPageTabRouteKey(currentTabKey)
    return scheduleIdleTask(() => {
      debugToPrintLogs({
        status: 'INFO',
        title: t('MainOperatorContent.switchTab'),
        content: currentTabKey,
      })
    })
  }, [currentTabKey])

  // 发送到专项漏洞检测modal-show变量
  const [bugTestShow, setBugTestShow] = useState<boolean>(false)
  const [bugList, setBugList] = useState<GroupCount[]>([])
  const [bugTestValue, setBugTestValue] = useState<string>()
  // 漏洞测试 URL 桥接，仅 addBugTest 回调使用，不参与渲染
  const bugUrlRef = useRef<string>('')
  const { resetCompareData } = useHttpFlowStore()

  /** ---------- 新逻辑 start ---------- */

  useEffect(() => initSubTabGlobalListeners(), [])

  useEffect(() => {
    /**切换一级菜单选中key */
    emiter.on('switchMenuItem', onSwitchMenuItem)
    /**关闭一级菜单 */
    emiter.on('onCloseFirstMenu', onCloseFirstMenu)
    /**更新单例页面标签名 */
    emiter.on('onUpdateSingletonPageName', onUpdateSingletonPageName)
    return () => {
      emiter.off('switchMenuItem', onSwitchMenuItem)
      emiter.off('onCloseFirstMenu', onCloseFirstMenu)
      emiter.off('onUpdateSingletonPageName', onUpdateSingletonPageName)
    }
  }, [])
  const onSwitchMenuItem = useMemoizedFn((data) => {
    try {
      const value = JSONParseLog(data, { page: 'MainOperatorContent', fun: 'onSwitchMenuItem' })
      if (value?.route) {
        setCurrentTabKey(value.route)
      }
    } catch (error) {
      yakitNotify('error', t('MainOperatorContent.switchMenuItemFailed', { error: `${error}` }))
    }
  })
  /**
   * 更新单例页面的标签名
   */
  const onUpdateSingletonPageName = useMemoizedFn((res: string) => {
    try {
      const { route, value } = JSON.parse(res)
      const key = routeConvertKey(route, '')
      const index = getPageCache().findIndex((item) => item.routeKey === key && item.singleNode)
      if (index === -1) return
      const newPageCache = [...getPageCache()]
      newPageCache[index] = { ...newPageCache[index], verbose: value }
      setPageCache(newPageCache)
    } catch (error) {}
  })
  const onCloseFirstMenu = useMemoizedFn((res) => {
    try {
      const value: OnlyPageCache = JSONParseLog(res, { page: 'MainOperatorContent', fun: 'onCloseFirstMenu' })
      const data: OnlyPageCache = {
        menuName: '',
        route: value.route,
      }
      removeMenuPage(data)
    } catch (error) {}
  })
  /**
   * @name 渲染端通信-从顶部菜单里打开一个指定页面
   * @description 本通信方法 替换 老方法"open-route-page-callback"(ipc通信)
   * @description 作用：快速打开一个页面，不带参
   */
  useEffect(() => {
    emiter.on('menuOpenPage', menuOpenPage)
    return () => {
      emiter.off('menuOpenPage', menuOpenPage)
    }
  }, [])

  const menuOpenPage = useMemoizedFn((res: string) => {
    // @ts-expect-error 类型定义不完整，需要忽略此行
    let data: RouteToPageProps = {}
    try {
      data = JSONParseLog(res || '{}', { page: 'MainOperatorContent', fun: 'menuOpenPage' })
    } catch (error) {}

    if (!data.route) {
      yakitNotify('error', 'menu open page failed!')
      return
    }
    extraOpenMenuPage(data)
  })

  /**
   * @name 渲染端通信-打开一个指定页面
   * @description 本通信方法 替换 老方法"fetch-send-to-tab"(ipc通信)
   * @description 作用：快速打开一个页面，带参
   */
  useEffect(() => {
    emiter.on('openPage', onOpenPage)
    return () => {
      emiter.off('openPage', onOpenPage)
    }
  }, [])
  const onOpenPage = useMemoizedFn((res: string) => {
    // @ts-expect-error 类型定义不完整，需要忽略此行
    let data: { route: YakitRoute; params: any } = {}
    try {
      data = JSONParseLog(res || '{}', { page: 'MainOperatorContent', fun: 'onOpenPage' })
    } catch (error) {}

    const { route, params } = data
    switch (route) {
      case YakitRoute.AddYakitScript:
        addYakScript(params)
        break
      case YakitRoute.Plugin_Hub:
        pluginHub(params)
        break
      case YakitRoute.BatchExecutorPage:
        addBatchExecutorPage(params)
        break
      case YakitRoute.Mod_Brute:
        addBrute(params)
        break
      case YakitRoute.Mod_ScanPort:
        addScanPort(params)
        break
      case YakitRoute.PoC:
        /** type 1会打开漏洞检测类型选择  2直接带着数据打开poc页面*/
        if (params.type !== 2) {
          addBugTest(1, params)
        } else {
          addPoC(params)
        }
        break
      case YakitRoute.SimpleDetect:
        addSimpleDetect(params)
        break
      case YakitRoute.DB_Risk:
        addRiskPage(params)
        break
      case YakitRoute.HTTPHacker:
        addHTTPHackerPage(params)
        break
      case YakitRoute.YakRunner_Audit_Code:
        addYakRunnerAuditCodePage(params)
        break
      case YakitRoute.Irify_AI_Code_Audit:
        addIrifyAiCodeAuditPage(params)
        break
      case YakitRoute.YakRunner_Code_Scan:
        addYakRunnerCodeScanPage(params)
        break
      case YakitRoute.YakRunner_Audit_Hole:
        addYakRunnerAuditHolePage(params)
        break
      case YakitRoute.Modify_Notepad:
        addModifyNotepad(params)
        break
      case YakitRoute.Rule_Management:
        addRuleManagement(params)
        break
      case YakitRoute.Yak_Java_Decompiler:
        addYakJavaDecompiler()
        break
      case YakitRoute.YakRunner_Project_Manager:
        addProjectManager()
        break
      case YakitRoute.YakRunner_ScanHistory:
        addScanHistory(params)
        break
      case YakitRoute.MITMHacker:
        addMITMHacker(params)
        break
      case YakitRoute.DB_HTTPHistoryAnalysis:
        addHTTPHistoryAnalysis(params)
        break
      case YakitRoute.ShortcutKey:
        addSettingsPage({ anchor: 'shortcut-key' })
        break
      case YakitRoute.AddAIForge:
      case YakitRoute.ModifyAIForge: {
        const isModifyAIForge = route === YakitRoute.ModifyAIForge
        modifyAIForge(params, isModifyAIForge)
        break
      }
      case YakitRoute.AddAITool:
      case YakitRoute.ModifyAITool: {
        const isModifyAITool = route === YakitRoute.ModifyAITool
        modifyAITool(params, isModifyAITool)
        break
      }
      case YakitRoute.DB_Report:
        dbReport()
        break
      case YakitRoute.AI_Agent:
        openAIAgentPage(params)
        break
      case YakitRoute.Plugin_OP:
        addPluginOp(params)
        break
      case YakitRoute.ManageRightClickPlugins:
        addManageRightClickPlugins(params)
        break
      case YakitRoute.ContextMenuResult:
        addContextMenuResult(params)
        break
      case YakitRoute.Settings:
        addSettingsPage(params)
        break
      default:
        break
    }
  })

  const dbReport = useMemoizedFn(() => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.DB_Report).length
    if (isExist) {
      emiter.emit('onRefreshDBReport')
    }
    openMenuPage({ route: YakitRoute.DB_Report })
  })

  const addProjectManager = useMemoizedFn(() => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.YakRunner_Project_Manager).length
    if (isExist) {
      emiter.emit('onRefreshProjectManager')
    }
    openMenuPage({ route: YakitRoute.YakRunner_Project_Manager })
  })

  const addScanHistory = useMemoizedFn((data: YakRunnerScanHistoryPageInfoProps) => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.YakRunner_ScanHistory).length
    if (isExist && data) {
      emiter.emit('onYakRunnerScanHistoryPageInfo', JSON.stringify(data))
    }
    openMenuPage(
      { route: YakitRoute.YakRunner_ScanHistory },
      {
        pageParams: {
          yakRunnerScanHistoryPageInfo: {
            ...data,
          },
        },
      },
    )
  })

  const addRuleManagement = useMemoizedFn((data?: RuleManagementPageInfoProps) => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.Rule_Management).length
    if (isExist && data) {
      emiter.emit('onRuleManagementPageInfo', JSON.stringify(data))
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [
        {
          id: randomString(8),
          routeKey: YakitRoute.Rule_Management,
          pageGroupId: '0',
          pageId: YakitRoute.Rule_Management,
          pageName: YakitRouteToPageInfo[YakitRoute.Rule_Management]?.label || '',
          pageParamsInfo: {
            ruleManagementPageInfo: data,
          },
          sortFieId: 0,
        },
      ],
      routeKey: YakitRoute.Rule_Management,
      singleNode: true,
    }
    setPagesData(YakitRoute.Rule_Management, pageNodeInfo)
    openMenuPage(
      { route: YakitRoute.Rule_Management },
      {
        pageParams: {
          ruleManagementPageInfo: data
            ? {
                ...data,
              }
            : undefined,
        },
      },
    )
  })

  const addYakJavaDecompiler = useMemoizedFn(() => {
    openMenuPage({ route: YakitRoute.Yak_Java_Decompiler })
  })

  const addYakRunnerCodeScanPage = useMemoizedFn((data: CodeScanPageInfoProps) => {
    openMenuPage(
      { route: YakitRoute.YakRunner_Code_Scan },
      {
        pageParams: {
          codeScanPageInfo: { ...data },
        },
      },
    )
  })

  const addYakRunnerAuditCodePage = useMemoizedFn((data?: AuditCodePageInfoProps) => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.YakRunner_Audit_Code).length
    if (isExist && data) {
      emiter.emit('onAuditCodePageInfo', JSON.stringify(data))
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [
        {
          id: randomString(8),
          routeKey: YakitRoute.YakRunner_Audit_Code,
          pageGroupId: '0',
          pageId: YakitRoute.YakRunner_Audit_Code,
          pageName: YakitRouteToPageInfo[YakitRoute.YakRunner_Audit_Code]?.label || '',
          pageParamsInfo: {
            auditCodePageInfo: data,
          },
          sortFieId: 0,
        },
      ],
      routeKey: YakitRoute.YakRunner_Audit_Code,
      singleNode: true,
    }
    setPagesData(YakitRoute.YakRunner_Audit_Code, pageNodeInfo)
    openMenuPage(
      { route: YakitRoute.YakRunner_Audit_Code },
      {
        pageParams: {
          auditCodePageInfo: data
            ? {
                ...data,
              }
            : undefined,
        },
      },
    )
  })

  const addIrifyAiCodeAuditPage = useMemoizedFn((data?: AuditCodePageInfoProps) => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.Irify_AI_Code_Audit).length
    if (isExist && data) {
      emiter.emit('onAuditCodePageInfo', JSON.stringify(data))
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [
        {
          id: randomString(8),
          routeKey: YakitRoute.Irify_AI_Code_Audit,
          pageGroupId: '0',
          pageId: YakitRoute.Irify_AI_Code_Audit,
          pageName: YakitRouteToPageInfo[YakitRoute.Irify_AI_Code_Audit]?.label || '',
          pageParamsInfo: {
            auditCodePageInfo: data,
          },
          sortFieId: 0,
        },
      ],
      routeKey: YakitRoute.Irify_AI_Code_Audit,
      singleNode: true,
    }
    setPagesData(YakitRoute.Irify_AI_Code_Audit, pageNodeInfo)
    openMenuPage(
      { route: YakitRoute.Irify_AI_Code_Audit },
      {
        pageParams: {
          auditCodePageInfo: data
            ? {
                ...data,
              }
            : undefined,
        },
      },
    )
  })

  const addYakRunnerAuditHolePage = useMemoizedFn((data: AuditHoleInfoProps) => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.YakRunner_Audit_Hole).length
    if (isExist) {
      emiter.emit('auditHoleVulnerabilityLevel', JSON.stringify(data))
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [
        {
          id: randomString(8),
          routeKey: YakitRoute.YakRunner_Audit_Hole,
          pageGroupId: '0',
          pageId: YakitRoute.YakRunner_Audit_Hole,
          pageName: YakitRouteToPageInfo[YakitRoute.YakRunner_Audit_Hole]?.label || '',
          pageParamsInfo: {
            auditHoleInfo: data,
          },
          sortFieId: 0,
        },
      ],
      routeKey: YakitRoute.YakRunner_Audit_Hole,
      singleNode: true,
    }
    setPagesData(YakitRoute.YakRunner_Audit_Hole, pageNodeInfo)
    openMenuPage(
      { route: YakitRoute.YakRunner_Audit_Hole },
      {
        pageParams: {
          auditHolePageInfo: {
            ...data,
          },
        },
      },
    )
  })

  const addHTTPHackerPage = useMemoizedFn((data: HTTPHackerPageInfoProps) => {
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [
        {
          id: randomString(8),
          routeKey: YakitRoute.HTTPHacker,
          pageGroupId: '0',
          pageId: YakitRoute.HTTPHacker,
          pageName: YakitRouteToPageInfo[YakitRoute.HTTPHacker]?.label || '',
          pageParamsInfo: {
            hTTPHackerPageInfo: data,
          },
          sortFieId: 0,
        },
      ],
      routeKey: YakitRoute.HTTPHacker,
      singleNode: true,
    }
    setPagesData(YakitRoute.HTTPHacker, pageNodeInfo)
    openMenuPage(
      { route: YakitRoute.HTTPHacker },
      {
        pageParams: {
          hTTPHackerPageInfoProps: {
            ...data,
          },
        },
      },
    )
  })
  /** HTTPHackerPage v2 */
  const addMITMHacker = useMemoizedFn((data: MITMHackerPageInfoProps) => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.MITMHacker).length
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [
        {
          id: randomString(8),
          routeKey: YakitRoute.MITMHacker,
          pageGroupId: '0',
          pageId: YakitRoute.MITMHacker,
          pageName: YakitRouteToPageInfo[YakitRoute.MITMHacker]?.label || '',
          pageParamsInfo: {
            mitmHackerPageInfo: data,
          },
          sortFieId: 0,
        },
      ],
      routeKey: YakitRoute.MITMHacker,
      singleNode: true,
    }
    setPagesData(YakitRoute.MITMHacker, pageNodeInfo)
    openMenuPage(
      { route: YakitRoute.MITMHacker },
      {
        pageParams: {
          mitmHackerPageInfo: {
            ...data,
          },
        },
      },
    )
    if (isExist) {
      // "onStartMitm" 位置不要调整 页面内部涉及到移除缓存
      if (data.immediatelyLaunchedInfo) {
        emiter.emit('onStartMitm', JSON.stringify(data.immediatelyLaunchedInfo))
      }
    }
  })
  const addRiskPage = useMemoizedFn((data: RiskPageInfoProps) => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.DB_Risk).length
    if (isExist) {
      if (data.SeverityList) {
        emiter.emit('specifyVulnerabilityLevel', JSON.stringify(data.SeverityList))
      }
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [
        {
          id: randomString(8),
          routeKey: YakitRoute.DB_Risk,
          pageGroupId: '0',
          pageId: YakitRoute.DB_Risk,
          pageName: YakitRouteToPageInfo[YakitRoute.DB_Risk]?.label || '',
          pageParamsInfo: {
            riskPageInfo: data,
          },
          sortFieId: 0,
        },
      ],
      routeKey: YakitRoute.DB_Risk,
      singleNode: true,
    }
    setPagesData(YakitRoute.DB_Risk, pageNodeInfo)
    openMenuPage(
      { route: YakitRoute.DB_Risk },
      {
        pageParams: {
          riskPageInfoProps: {
            ...data,
          },
        },
      },
    )
  })
  const addSimpleDetect = useMemoizedFn((data) => {
    openMenuPage(
      { route: YakitRoute.SimpleDetect },
      {
        pageParams: {
          simpleDetectPageInfo: { ...data },
        },
      },
    )
  })
  const addPluginOp = useMemoizedFn((data) => {
    openMenuPage(
      { route: YakitRoute.Plugin_OP, pluginId: data.pluginId, pluginName: data.pluginName },
      {
        pageParams: {
          pluginOpPageInfo: { ...data },
        },
      },
    )
  })
  const addManageRightClickPlugins = useMemoizedFn((data) => {
    openMenuPage(
      { route: YakitRoute.ManageRightClickPlugins },
      {
        pageParams: {
          manageRightClickPluginsPageInfo: { ...data },
        },
      },
    )
  })
  const addSettingsPage = useMemoizedFn((data?: { anchor?: string; section?: string }) => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.Settings).length
    if (isExist) {
      if (data?.anchor) {
        emiter.emit('onSettingsAnchor', data.anchor)
      }
      emiter.emit('onSettingsSection', data?.section || '')
    }
    openMenuPage(
      { route: YakitRoute.Settings },
      {
        pageParams: {
          settingsPageInfo: {
            anchor: data?.anchor || 'general',
            section: data?.section,
          },
        },
      },
    )
  })
  const addContextMenuResult = useMemoizedFn((data) => {
    if (!data?.executionID) return
    openMenuPage(
      { route: YakitRoute.ContextMenuResult, pluginName: data.pluginName || t('YakitRoute.contextMenuResult') },
      {
        pageParams: {
          contextMenuResultPageInfo: { ...data },
        },
      },
    )
  })
  const addModifyNotepad = useMemoizedFn((data: ModifyNotepadPageInfoProps) => {
    openMenuPage(
      { route: YakitRoute.Modify_Notepad },
      {
        verbose: data.title,
        pageParams: {
          modifyNotepadPageInfo: { ...data },
        },
      },
    )
  })
  const addScanPort = useMemoizedFn((data) => {
    openMenuPage(
      { route: YakitRoute.Mod_ScanPort },
      {
        pageParams: {
          scanPortPageInfo: { ...data },
        },
      },
    )
  })
  /**弱口令 */
  const addBrute = useMemoizedFn((data) => {
    openMenuPage(
      { route: YakitRoute.Mod_Brute },
      {
        pageParams: {
          brutePageInfo: { ...data },
        },
      },
    )
  })
  /**批量执行 */
  const addBatchExecutorPage = useMemoizedFn((data) => {
    openMenuPage({ route: YakitRoute.BatchExecutorPage }, { pageParams: { pluginBatchExecutorPageInfo: data } })
  })
  /**专项漏洞 */
  const addPoC = useMemoizedFn((data) => {
    openMenuPage({ route: YakitRoute.PoC }, { pageParams: { pocPageInfo: data } })
  })
  /**
   * @name 新建插件
   * @param source 触发打开页面的父页面路由
   */
  const addYakScript = useMemoizedFn((data: AddYakitScriptPageInfoProps) => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.AddYakitScript).length
    if (isExist) {
      const modalProps = getSubscribeClose(YakitRoute.AddYakitScript)
      if (modalProps) {
        judgeDataIsFuncOrSettingForConfirm(
          modalProps['reset'],
          (setting) => {
            onModalSecondaryConfirm(setting, isModalVisibleRef)
          },
          () => {},
        )
      }
    }
    openMenuPage(
      { route: YakitRoute.AddYakitScript },
      {
        pageParams: {
          addYakitScriptPageInfo: {
            ...defaultAddYakitScriptPageInfo,
            ...data,
          },
        },
      },
    )
  })
  /**
   * @name 插件仓库
   */
  const pluginHub = useMemoizedFn((data: PluginHubPageInfoProps) => {
    const isExist = pageCache.filter((item) => item.route === YakitRoute.Plugin_Hub).length
    if (isExist) {
      emiter.emit('openPluginHubListAndDetail', JSON.stringify(data || ''))
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [
        {
          id: randomString(8),
          routeKey: YakitRoute.Plugin_Hub,
          pageGroupId: '0',
          pageId: YakitRoute.Plugin_Hub,
          pageName: YakitRouteToPageInfo[YakitRoute.Plugin_Hub]?.label || '',
          pageParamsInfo: {
            pluginHubPageInfo: data,
          },
          sortFieId: 0,
        },
      ],
      routeKey: YakitRoute.Plugin_Hub,
      singleNode: true,
    }
    setPagesData(YakitRoute.Plugin_Hub, pageNodeInfo)
    openMenuPage({ route: YakitRoute.Plugin_Hub })
  })

  /**
   * @name 新建forge模板
   * @param source 触发打开页面的父页面路由
   */
  const modifyAIForge = useMemoizedFn((data: AIForgeEditorPageInfoProps, isModifyAIForge: boolean) => {
    const route = isModifyAIForge ? YakitRoute.ModifyAIForge : YakitRoute.AddAIForge
    const isExist = pageCache.filter((item) => item.route === route).length
    if (isExist) {
      const modalProps = getSubscribeClose(route)
      if (modalProps) {
        judgeDataIsFuncOrSettingForConfirm(
          modalProps['reset'],
          (setting) => {
            onModalSecondaryConfirm(setting, isModalVisibleRef)
          },
          () => {},
        )
      }
    }
    openMenuPage(
      { route },
      {
        pageParams: isModifyAIForge
          ? {
              modifyAIForgePageInfo: { ...data },
            }
          : {
              addAIForgePageInfo: { ...data },
            },
      },
    )
  })

  /**
   * @name 编辑AI tool
   * @param source 触发打开页面的父页面路由
   */
  const modifyAITool = useMemoizedFn((data: AIToolEditorPageInfoProps, isModifyAITool: boolean) => {
    const route = isModifyAITool ? YakitRoute.ModifyAITool : YakitRoute.AddAITool
    const isExist = pageCache.filter((item) => item.route === route).length
    if (isExist) {
      const modalProps = getSubscribeClose(route)
      if (modalProps) {
        judgeDataIsFuncOrSettingForConfirm(
          modalProps['reset'],
          (setting) => {
            onModalSecondaryConfirm(setting, isModalVisibleRef)
          },
          () => {},
        )
      }
    }
    openMenuPage(
      { route },
      {
        pageParams: isModifyAITool
          ? {
              modifyAIToolPageInfo: { ...data },
            }
          : {
              addAIToolPageInfo: { ...data },
            },
      },
    )
  })

  /** @name 渲染端通信-关闭一个指定页面 */
  useEffect(() => {
    emiter.on('closePage', onClosePage)
    return () => {
      emiter.off('closePage', onClosePage)
    }
  }, [])
  const onClosePage = useMemoizedFn((res: string) => {
    let data: { route: YakitRoute; source?: YakitRoute; routeKey?: string } | undefined = undefined
    try {
      data = JSONParseLog(res || '{}', { page: 'MainOperatorContent', fun: 'onClosePage' })
    } catch (error) {}
    if (!data || !data?.route) return
    const { route, source, routeKey } = data
    switch (route) {
      case YakitRoute.AddYakitScript:
        {
          // 判断页面是由谁触发打开的
          const addTargetCache: PageNodeItemProps = (pages.get(route)?.pageList || [])[0]
          let addNext: YakitRoute | undefined = undefined
          if (addTargetCache?.pageParamsInfo && addTargetCache.pageParamsInfo?.addYakitScriptPageInfo) {
            addNext = addTargetCache.pageParamsInfo.addYakitScriptPageInfo?.source
          }
          removeMenuPage({ route: route, menuName: '' }, addNext ? { route: addNext, menuName: '' } : undefined)
        }
        break
      case YakitRoute.AddAIForge:
      case YakitRoute.ModifyAIForge:
        // 新建|编辑 forge 的关闭后跳转回 source/ai-agent 页面
        removeMenuPage({ route: route, menuName: '' }, { route: source || YakitRoute.AI_Agent, menuName: '' })
        break

      case YakitRoute.AddAITool:
      case YakitRoute.ModifyAITool:
        // 新建|编辑 tool 的关闭后跳转回 source/ai-agent 页面
        removeMenuPage({ route: route, menuName: '' }, { route: source || YakitRoute.AI_Agent, menuName: '' })
        break

      case YakitRoute.MITMHacker:
        removeMenuPage({ route: route, menuName: '' })
        keepSearchNameMapStore.removeKeepSearchRouteNameMap(YakitRoute.MITMHacker)
        break
      default:
        removeMenuPage({ route: route, menuName: '', routeKey })
        break
    }
  })

  /** ---------- 新逻辑 end ---------- */

  // 打开tab页面
  useEffect(() => {
    // 写成HOC是否好点呢，现在一个页面启动就是一个函数
    ipcRenderer.on('fetch-send-to-tab', (e, res: any) => {
      const { type, data = {} } = res
      if (type === 'fuzzer') addFuzzer(data)
      if (type === 'websocket-fuzzer') addWebsocketFuzzer(data)
      if (type === 'add-yakit-script') addYakScript(data)
      if (type === 'facade-server') addFacadeServer(data)
      if (type === 'add-yak-running') addYakRunning(data)
      if (type === 'add-data-compare') addDataCompare(data)
      if (type === '**screen-recorder') openMenuPage({ route: YakitRoute.ScreenRecorderPage })
      if (type === '**chaos-maker') openMenuPage({ route: YakitRoute.DB_ChaosMaker })
      if (type === '**debug-monaco-editor') openMenuPage({ route: YakitRoute.Beta_DebugMonacoEditor })
      if (type === '**vulinbox-manager') openMenuPage({ route: YakitRoute.Beta_VulinboxManager })
      if (type === '**diagnose-network') openMenuPage({ route: YakitRoute.Beta_DiagnoseNetwork })
      if (type === '**beta-debug-traffic-analize') openMenuPage({ route: YakitRoute.Beta_DebugTrafficAnalize })
      if (type === '**webshell-manager') openMenuPage({ route: YakitRoute.Beta_WebShellManager })
      if (type === '**webshell-opt') addWebShellOpt(data)

      if (type === YakitRoute.HTTPHacker) {
        openMenuPage({ route: YakitRoute.HTTPHacker })
      }
      if (type === YakitRoute.MITMHacker) {
        openMenuPage({ route: YakitRoute.MITMHacker })
      }
      if (type === YakitRoute.DB_HTTPHistory) {
        openMenuPage({ route: YakitRoute.DB_HTTPHistory })
      }
      if (type === YakitRoute.DB_Risk) {
        openMenuPage({ route: YakitRoute.DB_Risk })
      }
      if (type === YakitRoute.DNSLog) {
        openMenuPage({ route: YakitRoute.DNSLog })
      }
      if (type === YakitRoute.BatchExecutorPage) {
        openMenuPage(
          { route: YakitRoute.BatchExecutorPage },
          {
            pageParams: {
              ...data,
            },
          },
        )
      }
      if (type === YakitRoute.YakRunner_Code_Scan) {
        openMenuPage({ route: YakitRoute.YakRunner_Code_Scan })
      }
      if (type === YakitRoute.YakRunner_Audit_Code) {
        openMenuPage({ route: YakitRoute.YakRunner_Audit_Code })
      }
      if (type === YakitRoute.Irify_AI_Code_Audit) {
        openMenuPage({ route: YakitRoute.Irify_AI_Code_Audit })
      }
      if (type === YakitRoute.YakRunner_Audit_Hole) {
        openMenuPage({ route: YakitRoute.YakRunner_Audit_Hole })
      }
      console.info('send to tab: ', type)
    })

    return () => {
      ipcRenderer.removeAllListeners('fetch-send-to-tab')
    }
  }, [])

  const addWebShellOpt = useMemoizedFn((res: any) => {
    const { Id } = res || {}
    if (Id) {
      openMenuPage(
        { route: YakitRoute.Beta_WebShellOpt },
        {
          pageParams: {
            id: Id,
            webshellInfo: res,
          },
          hideAdd: true,
        },
      )
    }
  })

  const { proxyRouteOptions, comparePointUrl } = useProxy()

  /** ---------- 增加tab页面 start ---------- */
  /** Global Sending Function(全局发送功能|通过发送新增功能页面)*/
  const addFuzzer = useMemoizedFn(async (res: any) => {
    if (blockWorkspaceEdit()) return
    const {
      isHttps,
      request,
      advancedConfigValue,
      openFlag = true,
      selectSubItem = undefined,
      isCache = true,
      downstreamProxyStr = '',
    } = res || {}
    try {
      const isExistWF = pageCache.findIndex((ele) => ele.route === YakitRoute.HTTPFuzzer) !== -1
      if (!isExistWF) {
        await onInitFuzzer(false)
      }
      const cacheData: FuzzerCacheDataProps = (await getFuzzerCacheData()) || {
        proxy: [],
        dnsServers: [],
        etcHosts: [],
        advancedConfigShow: null,
        resNumlimit: DefFuzzerTableMaxData,
        noSystemProxy: false,
        disableUseConnPool: false,
      }
      let newAdvancedConfigValue = {
        ...advancedConfigValue,
      }
      if (isCache) {
        newAdvancedConfigValue.proxy = cacheData.proxy
        newAdvancedConfigValue.dnsServers = cacheData.dnsServers
        newAdvancedConfigValue.etcHosts = cacheData.etcHosts
        newAdvancedConfigValue.resNumlimit = cacheData.resNumlimit
        newAdvancedConfigValue.noSystemProxy = cacheData.noSystemProxy
        newAdvancedConfigValue.disableUseConnPool = cacheData.disableUseConnPool
      }

      let newAdvancedConfigShow = cacheData.advancedConfigShow
      let newIsHttps = !!isHttps
      let newRequest = request || defaultPostTemplate
      // 有分享内容，数据以分享内容为准
      if (Object.prototype.hasOwnProperty.call(res, 'shareContent')) {
        const shareContent: ShareValueProps = JSONParseLog(res.shareContent, {
          page: 'MainOperatorContent',
          fun: 'addFuzzer',
        })
        newIsHttps = shareContent.advancedConfiguration.isHttps
        newRequest = shareContent.request || defaultPostTemplate

        newAdvancedConfigValue = shareContent.advancedConfiguration
        newAdvancedConfigShow = shareContent.advancedConfigShow
        if (Object.prototype.hasOwnProperty.call(shareContent, 'advancedConfig')) {
          // 兼容只有【配置】的时候的高级配置显隐,低版本分享给高版本
          newAdvancedConfigShow = {
            ...defaultAdvancedConfigShow,
            config: shareContent['advancedConfig'],
          }
        }
      }
      if (downstreamProxyStr) {
        const list = downstreamProxyStr.split(',').filter((i) => !!i)
        newAdvancedConfigValue.proxy = list.map((val) => {
          if (!val.startsWith('route') && !val.startsWith('ep')) {
            return proxyRouteOptions.find(({ value }) => comparePointUrl(value) === val)?.value || val
          }
          return val
        })
      }
      // 来自于MITM
      if (Object.prototype.hasOwnProperty.call(res, 'MITMData')) {
        const { enableGMTLS, randomJA3, noSystemProxy } = JSONParseLog(res.MITMData)
        if (enableGMTLS) {
          newAdvancedConfigValue.isGmTLS = true
        }
        if (randomJA3) {
          newAdvancedConfigValue.randomJA3 = true
        }
        newAdvancedConfigValue.noSystemProxy = noSystemProxy
      }

      const { hotPatchCode, hotPatchOpen } = await getHotPatchCodeInfo()
      if (blockWorkspaceEdit()) return

      openMenuPage(
        { route: YakitRoute.HTTPFuzzer },
        {
          openFlag,
          selectSubItem,
          pageParams: {
            request: newRequest,
            requestHeadersHidden: res.requestHeadersHidden,
            system: systemRef.current,
            advancedConfigValue: {
              ...newAdvancedConfigValue,
              isHttps: newIsHttps,
              disableHotPatch: !hotPatchOpen,
            },
            advancedConfigShow: newAdvancedConfigShow,
            hotPatchCode: hotPatchCode,
          },
        },
      )
    } catch (error) {
      yakitNotify('error', t('MainOperatorContent.openWFFailed', { error: `${error}` }))
    }
  })

  // 通用「复制标签页」：从 pageInfo store 读原 tab 内容，克隆 N 个新 tab 到原 tab 所在组（或顶层）
  const onDuplicateTabs = useMemoizedFn(
    ({ item, count, route }: { item: MultipleNodeInfo; count: number; route: YakitRoute }) => {
      const newPageCache = cloneDeep(getPageCache())
      const currentPageCache = newPageCache.find((ele) => ele.route === route)
      if (!currentPageCache) return

      const { index, subIndex } = getPageItemById(currentPageCache.multipleNode || [], item.id)
      const targetGroupId = subIndex !== -1 && index !== -1 ? currentPageCache.multipleNode[index].id : '0'
      const groupChildrenLength =
        targetGroupId !== '0' && index !== -1 ? currentPageCache.multipleNode[index].groupChildren?.length || 0 : 0

      const currentItem = queryPagesDataById(route, item.id)
      const baseName = item.verbose || currentItem?.pageName
      const key = routeConvertKey(route, '')

      // 按 route 构造新节点的 pageParams（含克隆内容）。返回 undefined 表示该路由不支持复制。
      const buildPageParams: (route: YakitRoute) => ComponentParams | undefined = (route) => {
        switch (route) {
          case YakitRoute.HTTPFuzzer: {
            const info = currentItem?.pageParamsInfo?.webFuzzerPageInfo
            if (!info) return undefined
            return {
              request: info.request || defaultPostTemplate,
              system: item.pageParams?.system,
              advancedConfigValue: info.advancedConfigValue,
              advancedConfigShow: info.advancedConfigShow,
              hotPatchCode: info.hotPatchCode,
              browserTransformSelection: info.browserTransformSelection,
            }
          }
          case YakitRoute.Codec: {
            const info = currentItem?.pageParamsInfo?.codecPageInfo
            if (!info) return undefined
            return {
              codecPageInfo: {
                rightItems: cloneDeep(info.rightItems),
                inputEditor: info.inputEditor,
                outputResponse: cloneDeep(info.outputResponse),
              },
            }
          }
          default:
            return undefined
        }
      }
      const pageParams = buildPageParams(route)
      if (!pageParams) return

      const baseSortId =
        targetGroupId !== '0' ? groupChildrenLength + 1 : (currentPageCache.multipleNode?.length || 0) + 1
      const createdNodes: MultipleNodeInfo[] = Array.from({ length: count }, (_, index) => {
        const { time, tabId } = generateTabIdentity(key, index)
        return {
          id: tabId,
          verbose: `${baseName}(${index + 1})`,
          time,
          pageParams: {
            ...pageParams,
            id: tabId,
            groupId: targetGroupId,
          },
          groupId: targetGroupId,
          sortFieId: baseSortId + index,
        }
      })

      if (targetGroupId !== '0' && index !== -1) {
        currentPageCache.multipleNode[index].groupChildren = [
          ...(currentPageCache.multipleNode[index].groupChildren || []),
          ...createdNodes,
        ]
      } else {
        currentPageCache.multipleNode.push(...createdNodes)
      }
      currentPageCache.multipleLength = (currentPageCache.multipleLength || 0) + createdNodes.length
      currentPageCache.openFlag = false
      currentPageCache.selectSubItem = false

      // 按 route 调对应注册函数，把新节点写入 pageInfo store
      createdNodes.forEach((node) => {
        switch (route) {
          case YakitRoute.HTTPFuzzer:
            addFuzzerList(node.id, node, node.sortFieId)
            break
          case YakitRoute.Codec:
            onCodec(node, node.sortFieId)
            break
          default:
            break
        }
      })

      setPageCache(newPageCache)
    },
  )
  useEffect(() => {
    emiter.on('onDuplicateTabs', onDuplicateTabs)
    return () => {
      emiter.off('onDuplicateTabs', onDuplicateTabs)
    }
  }, [])

  /** websocket fuzzer 和 Fuzzer 类似 */
  const addWebsocketFuzzer = useMemoizedFn(
    (res: { tls: boolean; request: Uint8Array; openFlag?: boolean; toServer?: Uint8Array }) => {
      openMenuPage(
        { route: YakitRoute.WebsocketFuzzer },
        {
          openFlag: res.openFlag,
          pageParams: {
            websocketFuzzerPageInfo: {
              wsToServer: res.toServer,
              wsRequest: res.request,
              wsTls: res.tls,
            },
          },
        },
      )
    },
  )
  /** 流量分析器 */
  const addHTTPHistoryAnalysis = useMemoizedFn((data: HTTPHistoryAnalysisPageInfo) => {
    openMenuPage(
      { route: YakitRoute.DB_HTTPHistoryAnalysis },
      {
        verbose: data.verbose,
        pageParams: {
          hTTPHistoryAnalysisPageInfo: {
            ...data,
          },
        },
      },
    )
  })
  /** 数据对比*/
  const addDataCompare = useMemoizedFn((res: { leftData: string; rightData: string }) => {
    openMenuPage(
      { route: YakitRoute.DataCompare },
      {
        pageParams: {
          leftData: res.leftData,
          rightData: res.rightData,
        },
      },
    )
  })
  /*ANCHOR[id=add-bug-test] - type=2:直接打开页面*/
  const addBugTest = useMemoizedFn((type: number, res?: any) => {
    const { URL = '' } = res || {}
    if (type === 1 && URL) {
      bugUrlRef.current = URL
      apiFetchQueryYakScriptGroupLocal(false, [], 2)
        .then((res) => {
          setBugList(res)
          setBugTestShow(true)
        })
        .catch((err) => yakitNotify('error', t('MainOperatorContent.fetchPluginGroupFailed', { error: `${err}` })))
    }
    if (type === 2) {
      openMenuPage(
        { route: YakitRoute.PoC },
        {
          pageParams: {
            pocPageInfo: {
              ...defaultPocPageInfo,
              selectGroup: bugTestValue ? [bugTestValue] : [],
              formValue: {
                Targets: {
                  HTTPRequestTemplate: cloneDeep(defPluginBatchExecuteExtraFormValue),
                  InputFile: [],
                  Input: bugUrlRef.current
                    ? JSONParseLog(bugUrlRef.current, { page: 'MainOperatorContent', fun: 'addBugTest' }).join(',')
                    : '',
                } as HybridScanInputTarget,
              },
            },
          },
        },
      )
      setBugTestValue('')
      bugUrlRef.current = ''
    }
  })
  const addYakRunning = useMemoizedFn((res: any) => {
    const { name = '', code = '' } = res || {}
    const filter = pageCache.filter((item) => item.route === YakitRoute.YakScript)

    if (!name || !code) return false

    if ((filter || []).length === 0) {
      openMenuPage({ route: YakitRoute.YakScript })
      setTimeout(() => {
        ipcRenderer.invoke('send-to-yak-running', { name, code })
      }, 300)
    } else {
      ipcRenderer.invoke('send-to-yak-running', { name, code })
      setCurrentTabKey(YakitRoute.YakScript)
    }
  })

  const addFacadeServer = useMemoizedFn((res: any) => {
    const { facadeParams, classParam, classType } = res || {}
    if (facadeParams && classParam && classType) {
      openMenuPage(
        { route: YakitRoute.ReverseServer_New },
        {
          pageParams: {
            facadeServerParams: facadeParams,
            classGeneraterParams: classParam,
            classType: classType,
          },
        },
      )
    }
  })

  /**
   * @name 远程通信打开一个页面(新逻辑)
   */
  useEffect(() => {
    ipcRenderer.on('open-route-page-callback', (e, info: RouteToPageProps) => {
      extraOpenMenuPage(info)
    })
    return () => {
      ipcRenderer.removeAllListeners('open-route-page-callback')
    }
  }, [])
  /** ---------- 增加tab页面 end ---------- */

  /** ---------- 远程关闭一级页面 end ---------- */
  useEffect(() => {
    ipcRenderer.on('fetch-close-tab', (e, res: any) => {
      const { router, name } = res
      removeMenuPage({ route: router, menuName: name || '' })
    })
    return () => {
      ipcRenderer.removeAllListeners('fetch-close-tab')
    }
  }, [])
  /** ---------- 远程关闭一级页面 end ---------- */

  /** ---------- @name 全局功能快捷键 Start ---------- */
  const isModalVisibleRef = useRef<boolean>(false)
  useShortcutKeyTrigger('removePage', (focus) => {
    if (focus) {
      const item = focus.find((i) => i.startsWith(currentTabKey))
      if (item) {
        // 在此处进行关闭二级页面
        emiter.emit('onRemoveSecondPageByFocus', item)
        return
      }
    }
    // 此处如若在webfuuzer monaco中执行关闭时不会走 onKeyDown关闭 逻辑 而是走此处关闭逻辑
    if (!isModalVisibleRef.current) {
      if (getPageCache().length === 0 || getDefaultFixedTabs(softMode).includes(currentTabKey as YakitRoute)) return
      const currentPage = getPageCache().find((item) => item.routeKey === currentTabKey)
      if (currentPage) {
        const info: OnlyPageCache = {
          route: currentPage.route,
          menuName: isIndependentTabRoute(currentPage.route)
            ? currentPage.menuName
            : YakitRouteToPageInfo[currentPage.route]?.label || '',
          pluginId: currentPage.pluginId,
          pluginName: currentPage.pluginName,
          routeKey: currentPage.routeKey,
        }
        onBeforeRemovePage(info)
      }
    }
  })
  /** ---------- @name 全局功能快捷键 End ---------- */

  /** ---------- 操作系统 start ---------- */
  // 系统类型
  // 系统类型，仅 addFuzzer pageParams 使用，不参与渲染
  const systemRef = useRef<string>('')
  useEffect(() => {
    ipcRenderer.invoke('fetch-system-name').then((res) => {
      systemRef.current = res
    })
  }, [])
  /** ---------- 操作系统 end ---------- */

  /** ---------- 一级页面的逻辑 start ---------- */

  /** @name 打开一个菜单项页面(只负责打开，如果判断页面是否打开，应在执行该方法前判断) */
  const openMenuPage = useMemoizedFn(
    (
      routeInfo: RouteToPageProps,
      nodeParams?: {
        openFlag?: boolean
        selectSubItem?: boolean
        verbose?: string
        hideAdd?: boolean
        pageParams?: ComponentParams
      },
    ) => {
      const { route, pluginId = 0, pluginName = '' } = routeInfo
      // 默认会打开新菜单
      let openFlag = true
      if (nodeParams?.openFlag !== undefined) {
        openFlag = nodeParams?.openFlag
      }
      const selectSubItem = openFlag ? true : nodeParams?.selectSubItem
      // 菜单在代码内的名字
      const menuName = getMultiOpenMenuName(route, pluginName)
      if (!menuName) return

      // 一级多开页面（INDEPENDENT_TAB_ROUTES 配置）：每次打开新开一级 Tab，名「{menuName}-N」递增
      if (isIndependentTabRoute(route)) {
        const baseKey = routeConvertKey(route, pluginName)
        const nextIndex = getPluginOpNextTabIndex(pageCache, menuName)
        const verbose = `${menuName}-${nextIndex}`
        const { tabId } = generateTabIdentity(baseKey)
        const node: MultipleNodeInfo = {
          id: tabId,
          verbose,
          time: new Date().getTime().toString(),
          pageParams: {
            ...nodeParams?.pageParams,
            id: tabId,
            groupId: '0',
          },
          groupId: '0',
          sortFieId: 1,
        }
        onSetPageInfoDataOfSingle(route, node)
        setPageCache([
          ...pageCache,
          {
            routeKey: tabId,
            verbose,
            menuName,
            route,
            pluginId,
            pluginName: pluginName || '',
            singleNode: true,
            multipleNode: [],
            pageParams: node?.pageParams,
          },
        ])
        openFlag && setCurrentTabKey(tabId)
        return
      }

      // routeKey 作用域路由（AI Agent 多开）只复用默认页，避免命中 AIAgent-N 使切页悬空
      const filterPage = pageCache.filter((item) => {
        if (item.route !== route || item.menuName !== menuName) return false
        return !isRouteKeyScopedTab(route) || item.routeKey === route
      })
      // 单开页面
      if (SingletonPageRoute.includes(route)) {
        const key = routeConvertKey(route, pluginName)
        const tabName = routeKeyToLabel.get(key) || menuName
        const time = new Date().getTime().toString()
        // 如果存在，设置为当前页面
        if (filterPage.length > 0) {
          const currentPage = filterPage[0]
          const singleUpdateNode: MultipleNodeInfo = {
            id: currentPage.routeKey,
            verbose: currentPage.verbose,
            time,
            pageParams: {
              ...nodeParams?.pageParams,
              id: currentPage.routeKey,
              groupId: '0',
            },
            groupId: '0',
            sortFieId: 1,
          }
          //  请勿随意调整执行顺序，先加页面的数据，再新增页面，以便于设置页面初始值
          onSetPageInfoDataOfSingle(route, singleUpdateNode)
          openFlag && setCurrentTabKey(key)
          return
        }

        // 单页面的id与routeKey一样
        const singleNode: MultipleNodeInfo = {
          id: key,
          verbose: tabName,
          time,
          pageParams: {
            ...nodeParams?.pageParams,
            id: key,
            groupId: '0',
          },
          groupId: '0',
          sortFieId: 1,
        }
        //  请勿随意调整执行顺序，先加页面的数据，再新增页面，以便于设置页面初始值
        onSetPageInfoDataOfSingle(route, singleNode)

        setPageCache([
          ...pageCache,
          {
            routeKey: key,
            verbose: tabName,
            menuName: menuName,
            route: route,
            singleNode: true,
            multipleNode: [],
            pageParams: nodeParams?.pageParams,
          },
        ])
        openFlag && setCurrentTabKey(key)
      } else {
        // 多开页面
        const key = routeConvertKey(route, pluginName)
        const tabName = routeKeyToLabel.get(key) || menuName

        const { time, tabId } = generateTabIdentity(key)

        let verbose =
          nodeParams?.verbose || `${tabName}-${filterPage.length > 0 ? (filterPage[0].multipleLength || 0) + 1 : 1}`

        switch (route) {
          case YakitRoute.HTTPFuzzer:
            verbose = nodeParams?.verbose || `${filterPage.length > 0 ? (filterPage[0].multipleLength || 0) + 1 : 1}`
            break
          case YakitRoute.Modify_Notepad:
            verbose =
              nodeParams?.verbose || `Untitled-${filterPage.length > 0 ? (filterPage[0].multipleLength || 0) + 1 : 1}`
            break
          default:
            break
        }
        const node: MultipleNodeInfo = {
          id: tabId,
          verbose,
          time,
          pageParams: {
            ...nodeParams?.pageParams,
            id: tabId,
            groupId: '0',
          },
          groupId: '0',
          sortFieId: filterPage.length || 1,
        }
        if (filterPage.length > 0) {
          const pages: PageCache[] = []
          let order: number = 0
          pageCache.forEach((item, i) => {
            const eleItem: PageCache = { ...item, multipleNode: [...item.multipleNode] }
            if (eleItem.route === route && eleItem.menuName === menuName) {
              eleItem.pluginId = pluginId
              eleItem.multipleNode.push({ ...node })
              eleItem.multipleLength = (eleItem.multipleLength || 0) + 1
              order = eleItem.multipleNode.length
              eleItem.openFlag = openFlag
              eleItem.selectSubItem = selectSubItem
            }
            pages.push({ ...eleItem })
          })
          //  请勿随意调整执行顺序，先加页面的数据，再新增页面，以便于设置页面初始值
          onSetPageInfoDataOfMultiple(route, node, order)
          setPageCache([...pages])
          openFlag && setCurrentTabKey(key)
        } else {
          //  请勿随意调整执行顺序，先加页面的数据，再新增页面，以便于设置页面初始值
          onSetPageInfoDataOfMultiple(route, node, 1)
          setPageCache([
            ...pageCache,
            {
              routeKey: key,
              verbose: tabName,
              menuName: menuName,
              route: route,
              singleNode: undefined,
              multipleNode: [{ ...node }],
              multipleLength: 1,
              hideAdd: nodeParams?.hideAdd,
            },
          ])
          openFlag && setCurrentTabKey(key)
        }
      }
    },
  )
  /**单开页面 设置数据中心页面中的值 */
  const onSetPageInfoDataOfSingle = useMemoizedFn((route: YakitRoute, singleUpdateNode: MultipleNodeInfo) => {
    switch (route) {
      case YakitRoute.AddYakitScript:
        onSetAddYakitScriptData(singleUpdateNode, 1)
        break
      case YakitRoute.MITMHacker:
        onMITMHackerPage(singleUpdateNode, 1)
        break
      case YakitRoute.ModifyAIForge:
        onSetModifyAIForgeData(singleUpdateNode, 1)
        break
      case YakitRoute.AddAIForge:
        onSetAddAIForgeData(singleUpdateNode, 1)
        break
      case YakitRoute.ModifyAITool:
        onSetModifyAIToolData(singleUpdateNode, 1)
        break
      case YakitRoute.AddAITool:
        onSetAddAIToolData(singleUpdateNode, 1)
        break
      case YakitRoute.YakRunner_ScanHistory:
        onSetYakRunnerScanHistory(singleUpdateNode, 1)
        break
      case YakitRoute.AI_Agent:
        onSetYakAIAgent(singleUpdateNode)
        break
      case YakitRoute.Plugin_OP:
        onSetPluginOp(singleUpdateNode, 1)
        break
      case YakitRoute.ContextMenuResult:
        onSetContextMenuResult(singleUpdateNode, 1)
        break
      case YakitRoute.ManageRightClickPlugins:
        onSetManageRightClickPlugins(singleUpdateNode, 1)
        break
      default:
        break
    }
  })
  /**多开页面 设置数据中心页面中的值 */
  const onSetPageInfoDataOfMultiple = useMemoizedFn((route: YakitRoute, node: MultipleNodeInfo, order: number) => {
    switch (route) {
      case YakitRoute.HTTPFuzzer:
        addFuzzerList(node.id, node, order)
        break
      case YakitRoute.Space_Engine:
        onSetSpaceEngineData(node, order)
        break
      case YakitRoute.PoC:
        onSetPocData(node, order)
        break
      case YakitRoute.BatchExecutorPage:
        onBatchExecutorPage(node, order)
        break
      case YakitRoute.Mod_Brute:
        onBrutePage(node, order)
        break
      case YakitRoute.Mod_ScanPort:
        onScanPortPage(node, order)
        break
      case YakitRoute.SimpleDetect:
        onSetSimpleDetectData(node, order)
        break
      case YakitRoute.WebsocketFuzzer:
        onWebsocketFuzzer(node, order)
        break
      case YakitRoute.Modify_Notepad:
        onSetModifyNotepadData(node, order)
        break
      case YakitRoute.YakRunner_Code_Scan:
        onCodeScanPage(node, order)
        break
      case YakitRoute.DB_HTTPHistoryAnalysis:
        onHTTPHistoryAnalysis(node, order)
        break
      case YakitRoute.DataCompare:
        onDataCompare(node, order)
        break
      case YakitRoute.Codec:
        onCodec(node, order)
        break
      default:
        break
    }
  })
  /**单页面直接set */
  const onSetAddYakitScriptData = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.AddYakitScript,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        addYakitScriptPageInfo: node.pageParams?.addYakitScriptPageInfo
          ? {
              ...defaultAddYakitScriptPageInfo,
              ...node.pageParams.addYakitScriptPageInfo,
            }
          : undefined,
      },
      sortFieId: order,
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [newPageNode],
      routeKey: YakitRoute.AddYakitScript,
    }
    setPagesData(YakitRoute.AddYakitScript, pageNodeInfo)
  })
  const onSetModifyAIForgeData = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.ModifyAIForge,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        modifyAIForgePageInfo: node.pageParams?.modifyAIForgePageInfo
          ? { ...node.pageParams.modifyAIForgePageInfo }
          : undefined,
      },
      sortFieId: order,
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [newPageNode],
      routeKey: YakitRoute.ModifyAIForge,
    }
    setPagesData(YakitRoute.ModifyAIForge, pageNodeInfo)
  })
  const onSetAddAIForgeData = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.AddAIForge,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        addAIForgePageInfo: node.pageParams?.addAIForgePageInfo ? { ...node.pageParams.addAIForgePageInfo } : undefined,
      },
      sortFieId: order,
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [newPageNode],
      routeKey: YakitRoute.AddAIForge,
    }
    setPagesData(YakitRoute.AddAIForge, pageNodeInfo)
  })
  const onSetModifyAIToolData = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.ModifyAITool,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        modifyAIToolPageInfo: node.pageParams?.modifyAIToolPageInfo
          ? { ...node.pageParams.modifyAIToolPageInfo }
          : undefined,
      },
      sortFieId: order,
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [newPageNode],
      routeKey: YakitRoute.ModifyAITool,
    }
    setPagesData(YakitRoute.ModifyAITool, pageNodeInfo)
  })

  const onSetAddAIToolData = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.AddAITool,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        addAIToolPageInfo: node.pageParams?.addAIToolPageInfo ? { ...node.pageParams.addAIToolPageInfo } : undefined,
      },
      sortFieId: order,
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [newPageNode],
      routeKey: YakitRoute.AddAITool,
    }
    setPagesData(YakitRoute.AddAITool, pageNodeInfo)
  })

  const onSetYakRunnerScanHistory = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.YakRunner_ScanHistory,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        yakRunnerScanHistory: node.pageParams?.yakRunnerScanHistoryPageInfo
          ? {
              ...node.pageParams.yakRunnerScanHistoryPageInfo,
            }
          : undefined,
      },
      sortFieId: order,
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [newPageNode],
      routeKey: YakitRoute.YakRunner_ScanHistory,
    }
    setPagesData(YakitRoute.YakRunner_ScanHistory, pageNodeInfo)
  })

  const onSetPluginOp = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.Plugin_OP,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        pluginOpPageInfo: node.pageParams?.pluginOpPageInfo ? { ...node.pageParams.pluginOpPageInfo } : undefined,
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.Plugin_OP, newPageNode)
  })

  const onSetContextMenuResult = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.ContextMenuResult,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        contextMenuResultPageInfo: node.pageParams?.contextMenuResultPageInfo
          ? { ...node.pageParams.contextMenuResultPageInfo }
          : undefined,
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.ContextMenuResult, newPageNode)
  })

  const onSetManageRightClickPlugins = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.ManageRightClickPlugins,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        manageRightClickPluginsPageInfo: node.pageParams?.manageRightClickPluginsPageInfo
          ? { ...node.pageParams.manageRightClickPluginsPageInfo }
          : undefined,
      },
      sortFieId: order,
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [newPageNode],
      routeKey: YakitRoute.ManageRightClickPlugins,
    }
    setPagesData(YakitRoute.ManageRightClickPlugins, pageNodeInfo)
  })

  const onSetYakAIAgent = useMemoizedFn((node: MultipleNodeInfo) => {
    const aiPages = usePageInfo.getState().pages.get(YakitRoute.AI_Agent)?.pageList || []
    const order = aiPages.reduce((max, page) => Math.max(max, page.sortFieId), -1) + 1
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.AI_Agent,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        aiAgentPageInfo: node.pageParams?.aiAgentPageInfo,
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.AI_Agent, newPageNode)
  })

  const onBatchExecutorPage = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.BatchExecutorPage,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        pluginBatchExecutorPageInfo: {
          ...defaultPluginBatchExecutorPageInfo,
          ...(node.pageParams?.pluginBatchExecutorPageInfo || {}),
        },
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.BatchExecutorPage, newPageNode)
  })

  const onBrutePage = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.Mod_Brute,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        brutePageInfo: node.pageParams?.brutePageInfo
          ? {
              ...defaultBrutePageInfo,
              ...node.pageParams.brutePageInfo,
            }
          : undefined,
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.Mod_Brute, newPageNode)
  })
  const onScanPortPage = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.Mod_ScanPort,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        scanPortPageInfo: node.pageParams?.scanPortPageInfo
          ? {
              ...defaultScanPortPageInfo,
              ...node.pageParams.scanPortPageInfo,
            }
          : undefined,
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.Mod_ScanPort, newPageNode)
  })
  /** @name 多开页面的额外处理逻辑(针对web-fuzzer页面) */
  const openMultipleMenuPage = useMemoizedFn((routeInfo: RouteToPageProps) => {
    switch (routeInfo.route) {
      case YakitRoute.HTTPFuzzer:
        addFuzzer({})
        break

      default:
        openMenuPage(routeInfo)
        break
    }
  })
  const openAIAgentExtraTab = useMemoizedFn((pageParams?: ComponentParams) => {
    if (initializing) return
    const session = pageParams?.aiAgentPageInfo?.session
    // 同一轮事件中 React 的 pageCache 可能尚未更新，写入前再检查同步的标签列表。
    if (session?.SessionID) {
      const existing = usePageInfo
        .getState()
        .pages.get(YakitRoute.AI_Agent)
        ?.pageList.find((node) => node.pageParamsInfo.aiAgentPageInfo?.session?.SessionID === session.SessionID)
      if (existing) {
        setCurrentTabKey(existing.pageId)
        return
      }
    }
    const menuName = YakitRouteToPageInfo[YakitRoute.AI_Agent].label
    const nextIndex = getAIAgentNextTabIndex(pageCache)
    const verbose = `${menuName}-${nextIndex}`
    const { tabId } = generateTabIdentity(routeConvertKey(YakitRoute.AI_Agent, ''))
    if (session?.isDraftSession) globalSessionEngine.registerDraftSession(session.SessionID, tabId)
    const node: MultipleNodeInfo = {
      id: tabId,
      verbose,
      time: new Date().getTime().toString(),
      pageParams: {
        ...pageParams,
        id: tabId,
        groupId: '0',
      },
      groupId: '0',
      sortFieId: 1,
    }
    onSetPageInfoDataOfSingle(YakitRoute.AI_Agent, node)
    setPageCache([
      ...pageCache,
      {
        routeKey: tabId,
        verbose,
        menuName,
        route: YakitRoute.AI_Agent,
        singleNode: true,
        multipleNode: [],
        pageParams: node.pageParams,
      },
    ])
    setCurrentTabKey(tabId)
  })

  const openAIAgentWelcomePage = useMemoizedFn((pageParams?: ComponentParams) => {
    if (initializing) return
    const route = YakitRoute.AI_Agent
    const menuName = YakitRouteToPageInfo[route].label
    const fixed = getPageCache().find((page) => page.route === route && page.routeKey === route)
    if (fixed) {
      const store = usePageInfo.getState()
      const node = store.queryPagesDataById(route, route)
      if (node) {
        store.updatePagesDataCacheById(route, {
          ...node,
          pageName: menuName,
          pageParamsInfo: { aiAgentPageInfo: pageParams?.aiAgentPageInfo },
        })
      }
      setPageCache((pages) =>
        pages.map((page) =>
          page.route === route && page.routeKey === route
            ? { ...page, verbose: menuName, pageParams: { ...pageParams, id: route, groupId: '0' } }
            : page,
        ),
      )
      setCurrentTabKey(route)
    } else {
      openMenuPage({ route }, { pageParams })
    }
    // 已挂载的固定页立即重置；未挂载时从已清空的页面缓存初始化。
    emiter.emit('onReActChatEvent', JSON.stringify({ type: ReActChatEventEnum.NEW_CHAT, pageId: route }))
  })

  const openAIAgentPage = useOpenAIAgentPage({
    getPageCache,
    setCurrentTabKey,
    openAIAgentExtraTab,
    openAIAgentWelcomePage,
  })

  useEffect(() => {
    const openPageIds = new Set(
      pageCache
        .filter(({ route }) => route === YakitRoute.AI_Agent)
        .map(({ routeKey, pageParams }) => pageParams?.id || routeKey),
    )
    globalSessionEngine.discardClosedPageDrafts(openPageIds)
  }, [pageCache])

  /** @name 打开页面 */
  const extraOpenMenuPage = useMemoizedFn((routeInfo: RouteToPageProps) => {
    if (routeInfo.route === YakitRoute.AI_Agent) {
      openAIAgentPage()
      return
    }
    // 一级多开页面直接新开一级 Tab
    if (isIndependentTabRoute(routeInfo.route)) {
      openMenuPage(routeInfo)
      return
    }
    // 判断页面是否打开，打开则定位该页面，未打开则打开页面
    if (SingletonPageRoute.includes(routeInfo.route)) {
      const isOpened = pageCache.some((item) => item.route === routeInfo.route)
      if (!isOpened) openMenuPage(routeInfo)
      else setCurrentTabKey(routeInfo.route)
    } else {
      openMultipleMenuPage(routeInfo)
    }
  })
  const { getSubscribeClose, removeSubscribeClose } = useSubscribeClose()
  const { clearAllData, clearOtherDataByRoute, clearDataByRoute, removePagesDataCacheById } = usePageInfo(
    (s) => ({
      clearAllData: s.clearAllData,
      clearOtherDataByRoute: s.clearOtherDataByRoute,
      clearDataByRoute: s.clearDataByRoute,
      removePagesDataCacheById: s.removePagesDataCacheById,
      cachePages: s.pages,
    }),
    shallow,
  )
  /** @description 一级 Tab 内容是否已真实挂载（未激活空内容/懒加载占位视为未挂载） */
  const isTabContentMounted = useMemoizedFn((routeKey: string | undefined) => {
    if (!routeKey) return false
    const text = document.getElementById(`main-operator-page-body-${routeKey}`)?.textContent || ''
    return isTabBodyContentLoaded(text, t('PageLoading.loading'))
  })
  /** @description 多开页面的一级页面关闭事件 */
  const onBeforeRemovePage = useMemoizedFn((data: OnlyPageCache) => {
    switch (data.route) {
      case YakitRoute.AddYakitScript:
      case YakitRoute.HTTPFuzzer:
      case YakitRoute.Codec:
      case YakitRoute.AddAIForge:
      case YakitRoute.ModifyAIForge:
        {
          const modalProps = getSubscribeClose(data.route)
          if (modalProps) {
            judgeDataIsFuncOrSettingForConfirm(
              modalProps['close'],
              (setting) => {
                onModalSecondaryConfirm(setting, isModalVisibleRef, data.route)
              },
              () => {
                removeMenuPage(data)
              },
            )
          }
        }
        break
      case YakitRoute.AddAITool:
      case YakitRoute.ModifyAITool:
        {
          const toolModalProps = getSubscribeClose(data.route)
          if (toolModalProps) {
            judgeDataIsFuncOrSettingForConfirm(
              toolModalProps['close'],
              (setting) => {
                onModalSecondaryConfirm(setting, isModalVisibleRef)
              },
              () => {
                removeMenuPage(data)
              },
            )
          }
        }
        break
      case YakitRoute.YakScript:
        emiter.emit('onCloseYakRunner')
        break
      case YakitRoute.AI_REPOSITORY:
        emiter.emit('onCloseKnowledgeRepository')
        break

      case YakitRoute.AI_Agent:
        // 懒加载未完成时页面无事件监听者，直接关闭；已挂载才交给页面确认进行中的会话
        if (!isTabContentMounted(data.routeKey)) {
          removeMenuPage(data)
        } else {
          emiter.emit('onClosePageRepository', data.routeKey || '')
        }
        break

      case YakitRoute.MITMHacker:
        emiter.emit('onCloseTunHijackByPage')
        // removeMenuPage(data)
        // keepSearchNameMapStore.removeKeepSearchRouteNameMap(YakitRoute.MITMHacker)
        break
      default:
        removeMenuPage(data)
        break
    }
  })
  /**
   * @name 移除一级页面
   * @param assignRoute //ANCHOR[id=remove-menuPage] - 删除页面后指定某个页面展示(如果指定页面未打开则执行正常流程)
   */
  const removeMenuPage = useMemoizedFn((data: OnlyPageCache, assignPage?: OnlyPageCache) => {
    if (data.route === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
    // 获取需要关闭页面的索引
    const index = pageCache.findIndex((item) => {
      if (isRouteKeyScopedTab(data.route)) {
        return item.routeKey === data.routeKey
      } else {
        return item.route === data.route
      }
    })
    if (index === -1) return

    let activeIndex: number = -1

    // 如果有指定关闭后展示的页面，执行该逻辑
    if (assignPage) {
      activeIndex = pageCache.findIndex((item) => {
        if (isRouteKeyScopedTab(assignPage.route)) {
          return item.routeKey === assignPage.routeKey
        } else {
          return item.route === assignPage.route
        }
      })
    }
    if (activeIndex === -1) {
      if (index > 0 && getPageCache()[index - 1]) activeIndex = index - 1
      if (index === 0 && getPageCache()[index + 1]) activeIndex = index + 1
    }

    // 获取关闭页面后展示页面的信息
    if (activeIndex !== -1) {
      const activePage = getPageCache()[activeIndex]
      const closingKey = data.routeKey || routeConvertKey(data.route, data.pluginName)
      if (currentTabKey === closingKey) {
        setCurrentTabKey(activePage.routeKey)
      }
    }
    if (index === 0 && getPageCache().length === 1) setCurrentTabKey('' as any)

    setPageCache(
      getPageCache().filter((i) => {
        if (isRouteKeyScopedTab(data.route)) {
          return i.routeKey !== data.routeKey
        } else {
          return !(i.route === data.route)
        }
      }),
    )
    removeSubscribeClose(data.route)
    // 关闭一级页面时,清除缓存
    if (isRouteKeyScopedTab(data.route)) {
      if (data.routeKey) {
        removePagesDataCacheById(data.route, data.routeKey)
      }
    } else {
      clearDataByRoute(data.route)
    }
    if (data.route === YakitRoute.HTTPFuzzer) {
      clearFuzzerSequence()
    }
    if (data.route === YakitRoute.DataCompare) {
      //替换ipcRenderer.invoke("reset-data-compare")
      resetCompareData()

      // ipcRenderer.invoke("reset-data-compare")
    }
  })

  /** ---------- 一级页面的逻辑 end ---------- */

  /** ---------- 登录状态变化的逻辑 start ---------- */
  const { userInfo, setStoreUserInfo } = useStore()
  useEffect(() => {
    ipcRenderer.on('login-out', (e) => {
      setStoreUserInfo(defaultUserInfo)
      if (isEnterpriseOrSimpleEdition()) {
        ipcRenderer.invoke('update-judge-license', true)
        // 只要路由不是Plugin_OP,可以把menuName设置为空字符
        removeMenuPage({ route: YakitRoute.AccountAdminPage, menuName: '' })
        removeMenuPage({ route: YakitRoute.RoleAdminPage, menuName: '' })
        removeMenuPage({ route: YakitRoute.HoleCollectPage, menuName: '' })
        removeMenuPage({ route: YakitRoute.ControlAdminPage, menuName: '' })
      } else {
        // 只要路由不是Plugin_OP,可以把menuName设置为空字符
        removeMenuPage({ route: YakitRoute.LicenseAdminPage, menuName: '' })
        removeMenuPage({ route: YakitRoute.TrustListPage, menuName: '' })
      }
      isEnterpriseOrSimpleEdition() ? setRemoteValue('token-online-enterprise', '') : setRemoteValue('token-online', '')
    })
    return () => {
      ipcRenderer.removeAllListeners('login-out')
    }
  }, [])
  // 登录用户非高权限时，软件已打开的高权限页面需自动关闭
  useEffect(() => {
    const { isLogin } = userInfo
    if (!isLogin) {
      for (const item of LogOutCloseRoutes) {
        removeMenuPage({ route: item, menuName: '' })
      }
    }
  }, [userInfo])
  /** ---------- 登录状态变化的逻辑 end ---------- */
  /** ---------- 简易企业版 start ---------- */
  useEffect(() => {
    if (isEnpriTraceAgent()) {
      // 简易企业版页面控制
      extraOpenMenuPage({ route: YakitRoute.SimpleDetect })
      // 简易企业版判断本地插件数-导入弹窗
      const newParams = {
        Type: 'yak,mitm,codec,context-menu,packet-hack,port-scan',
        Keyword: '',
        Pagination: { Limit: 20, Order: 'desc', Page: 1, OrderBy: 'updated_at' },
        UserId: 0,
      }
      ipcRenderer.invoke('QueryYakScript', newParams).then((item: QueryYakScriptsResponse) => {
        if (item.Data.length === 0) {
          const m = showYakitModal({
            title: (modalT) => modalT('MainOperatorContent.importPlugin'),
            type: 'white',
            content: (
              <React.Suspense fallback={null}>
                <DownloadAllPlugin onClose={() => m.destroy()} />
              </React.Suspense>
            ),
            bodyStyle: { padding: 24 },
            footer: null,
          })
          return m
        }
      })
    }

    if (isBreachTrace()) {
      extraOpenMenuPage({ route: YakitRoute.DB_ChaosMaker })
    }
  }, [])
  /** ---------- 简易企业版 end ---------- */

  /** ---------- web-fuzzer 缓存逻辑 start ---------- */
  const { setFuzzerSequenceCacheData, setFuzzerSequenceList, clearFuzzerSequence, addFuzzerSequenceCacheData } =
    useFuzzerSequence(
      (s) => ({
        setFuzzerSequenceList: s.setFuzzerSequenceList,
        setFuzzerSequenceCacheData: s.setFuzzerSequenceCacheData,
        clearFuzzerSequence: s.clearFuzzerSequence,
        addFuzzerSequenceCacheData: s.addFuzzerSequenceCacheData,
      }),
      shallow,
    )
  // useInterval(
  //     () => {
  //         onCacheHistoryWF()
  //     },
  //     1000 * 60 * 5 /** 每5分钟执行一次*/,
  //     {immediate: true}
  // )
  // AI 标签缓存是否已加载。
  const aiCacheLoaded = useRef(false)
  // AI 与 Web Fuzzer 分别订阅各自的路由数据，互不覆盖。
  useEffect(() => {
    let disposed = false
    setInitializing(true)
    const stayOnSettings = currentTabKey === YakitRoute.Settings
    const settingsPage = stayOnSettings ? getPageCache().find((item) => item.route === YakitRoute.Settings) : undefined

    if (isEnterpriseEdition()) {
      clearAllData()
      clearFuzzerSequence()
      aiCacheLoaded.current = false
    } else {
      clearOtherDataByRoute([YakitRoute.HTTPFuzzer, YakitRoute.AI_Agent])
    }
    const initCache = getInitPageCache(softMode)
    setPageCache(stayOnSettings && settingsPage ? [...initCache, settingsPage] : initCache)

    const syncAI = (page?: PageProps) => {
      if (disposed) return
      setPageCache((current) => mergeAIAgentPageTabs(current, page || { ...defPage, routeKey: YakitRoute.AI_Agent }))
      // 恢复成功或主动跳过前只同步界面，避免用不完整的标签列表覆盖缓存。
      if (aiCacheLoaded.current) saveAIAgentCache(page)
    }
    const unsubscribeAI = usePageInfo.subscribe((state) => state.pages.get(YakitRoute.AI_Agent), syncAI)
    let recoveryModal: ReturnType<typeof showYakitModal> | undefined
    let retryingAI = false
    const initialAINodes = new Map(
      usePageInfo
        .getState()
        .pages.get(YakitRoute.AI_Agent)
        ?.pageList.map((node) => [node.pageId, node]),
    )
    const restoreAI = async () => {
      try {
        if (!isMemfit() || aiCacheLoaded.current) {
          syncAI(usePageInfo.getState().pages.get(YakitRoute.AI_Agent))
          return
        }
        const getLocalNodes = retryingAI
          ? () =>
              usePageInfo
                .getState()
                .pages.get(YakitRoute.AI_Agent)
                ?.pageList.filter((node) => !_.isEqual(node, initialAINodes.get(node.pageId))) || []
          : undefined
        await onInitAIAgent(initCache, stayOnSettings, () => disposed, getLocalNodes)
      } catch (error) {
        if (disposed) return
        yakitNotify('error', t('MainOperatorContent.restoreAIAgentTabsFailed', { error: error + '' }))
        let decided = false
        recoveryModal = showYakitModal({
          type: 'white',
          title: (modalT) => modalT('MainOperatorContent.restoreTab'),
          content: (modalT) => modalT('MainOperatorContent.retryRestoreAIAgentTabs'),
          bodyStyle: { padding: '0px 16px' },
          onOkText: (modalT) => modalT('MainOperatorContent.restoreAIAgentTabsConfirm'),
          onCancelText: (modalT) => modalT('MainOperatorContent.restoreAIAgentTabsCancel'),
          onCancel: () => {
            if (disposed || decided) return
            decided = true
            aiCacheLoaded.current = true
          },
          onOk: async () => {
            if (disposed || decided || retryingAI) return
            decided = true
            retryingAI = true
            recoveryModal?.destroy()
            setInitializing(true)
            await Promise.allSettled([restoreAI(), fuzzerReady])
            retryingAI = false
            if (!disposed) setInitializing(false)
          },
        })
      }
    }
    const aiReady = restoreAI()
    const fuzzerReady = (async () => {
      if (softMode !== YakitModeEnum.SecurityExpert) {
        if (!stayOnSettings) setCurrentTabKey(getInitActiveTabKey(softMode))
        const cacheTabKey = await getRemoteValue(RemoteGV.SelectFirstMenuTabKey)
        if (cacheTabKey && cacheTabKey !== YakitRoute.HTTPFuzzer) return
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 500))
      if (disposed) return
      await onInitFuzzer(softMode === YakitModeEnum.SecurityExpert)
    })().catch((error) => {
      if (disposed) return
      yakitNotify('error', t('MainOperatorContent.SelectFirstMenuTabKeyFailed', { error: error + '' }))
    })
    void Promise.allSettled([aiReady, fuzzerReady]).then(() => {
      if (!disposed && !retryingAI) setInitializing(false)
    })
    const unsubscribeFuzzer = isWFCacheEdition()
      ? usePageInfo.subscribe(
          (state) => state.pages.get(YakitRoute.HTTPFuzzer) || [],
          (selectedState, previousSelectedState) => {
            if (Array.isArray(selectedState) && Array.isArray(previousSelectedState)) return
            saveFuzzerCache(selectedState as PageProps)
          },
        )
      : undefined
    return () => {
      disposed = true
      recoveryModal?.destroy()
      unsubscribeAI()
      unsubscribeFuzzer?.()
      saveAIAgentCache.flush()
    }
  }, [softMode])
  const onInitAIAgent = useMemoizedFn(
    async (
      initCache: PageCache[],
      stayOnSettings: boolean,
      isDisposed: () => boolean,
      getLocalNodes: () => PageNodeItemProps[] = () => [],
    ) => {
      const raw = await getRemoteProjectValue(RemoteAIAgentGV.AIAgentTabs)
      if (isDisposed()) return
      const cached = restoreAIAgentTabCache(
        JSONParseLog(raw || '[]', { page: 'MainOperatorContent', fun: 'restoreAITabs' }),
      )
      const nodes = new Map(
        cached
          .filter((node) => !node.pageParamsInfo?.aiAgentPageInfo?.session?.isDraftSession)
          .map((node) => [node.pageId, node]),
      )
      const fixed = nodes.get(YakitRoute.AI_Agent)
      if (fixed) {
        nodes.delete(YakitRoute.AI_Agent)
        if (fixed.pageParamsInfo.aiAgentPageInfo?.session) {
          const { tabId: pageId } = generateTabIdentity(routeConvertKey(YakitRoute.AI_Agent, ''))
          nodes.set(pageId, { ...fixed, id: pageId, pageId })
        }
      }
      const pageList = [...nodes.values()].sort((a, b) => a.sortFieId - b.sortFieId)
      const defaultAIPage = initCache.find((page) => page.route === YakitRoute.AI_Agent)
      if (defaultAIPage) {
        pageList.unshift({
          id: defaultAIPage.routeKey,
          pageId: defaultAIPage.routeKey,
          routeKey: YakitRoute.AI_Agent,
          pageGroupId: '0',
          pageName: defaultAIPage.verbose,
          pageParamsInfo: {},
          sortFieId: 0,
        })
      }
      // 手动重试时保留读取失败后新建或修改的标签。
      const restoredNodes = new Map(pageList.map((node) => [node.pageId, node]))
      getLocalNodes().forEach((node) => restoredNodes.set(node.pageId, node))
      // 旧缓存中同一会话可能有多个 pageId，优先保留最近打开或重试期间新建的标签。
      const seenSessions = new Set<string>()
      const restoredPageList = [...restoredNodes.values()]
        .reverse()
        .filter((node) => {
          const sessionId = node.pageParamsInfo?.aiAgentPageInfo?.session?.SessionID
          if (!sessionId) return true
          if (seenSessions.has(sessionId)) return false
          seenSessions.add(sessionId)
          return true
        })
        .reverse()
        .sort((a, b) => a.sortFieId - b.sortFieId)
      aiCacheLoaded.current = true
      setPagesData(YakitRoute.AI_Agent, {
        ...defPage,
        routeKey: YakitRoute.AI_Agent,
        singleNode: true,
        pageList: restoredPageList,
      })
      if (!stayOnSettings) {
        setCurrentTabKey(restoredPageList.at(-1)?.pageId || YakitRoute.AI_Agent)
      }
    },
  )
  const fuzzerInitializationRef = useRef<Promise<void> | null>(null)
  const onInitFuzzer = useMemoizedFn(async (newOpen: boolean) => {
    if (!isWFCacheEdition() || workspacePhase() !== 'idle') return
    // 自动恢复和首次推送可能同时进入；共用这一次读取，避免旧恢复结果覆盖已应用的推送。
    if (fuzzerInitializationRef.current) return fuzzerInitializationRef.current
    if (!newOpen && getPageCache().some((ele) => ele.route === YakitRoute.HTTPFuzzer)) return
    const initialization = applyRemoteFuzzerCache(async () => {
      try {
        setLoading(true)
        const res = await getRemoteProjectValue(FuzzerRemoteGV.FuzzerCache)
        const cache = safeParseFuzzerCache(res || '[]')
        await fetchFuzzerList(cache, false)
        await getFuzzerSequenceCache()
      } catch (error) {
        setLoading(false)
        yakitNotify('error', `onInitFuzzer初始化WF数据失败:${error}`)
        //进入webfuzzer页面,出现初始化数据失败报错时,弹窗【恢复标签页】,支持用户手动恢复
        onRestoreHistory(YakitRoute.HTTPFuzzer)
      } finally {
        setTimeout(() => {
          try {
            const i = getPageCache().findIndex((ele) => ele.route === YakitRoute.HTTPFuzzer)
            if (i >= 0) {
              const len = getPageCache()[i].multipleNode.length
              if (isSecurityExpert && newOpen && len === 0) {
                addFuzzer({ openFlag: false, selectSubItem: true })
              }
            }
          } catch (error) {
          } finally {
            setLoading(false)
          }
        }, 300)
      }
    })
    fuzzerInitializationRef.current = initialization
    try {
      await initialization
    } finally {
      fuzzerInitializationRef.current = null
    }
  })
  const getFuzzerSequenceCache = useMemoizedFn(() => {
    return getRemoteProjectValue(FuzzerRemoteGV.FuzzerSequenceCache).then((res: any) => {
      try {
        const cache = JSONParseLog(res || '[]', { page: 'MainOperatorContent', fun: 'getFuzzerSequenceCache' })
        onSetFuzzerSequenceCacheData(cache)
      } catch (error) {
        yakitNotify('error', t('MainOperatorContent.webFuzzerParseFailed', { error: `${error}` }))
      }
    })
  })

  const onSetFuzzerSequenceCacheData = useMemoizedFn((cache: FuzzerSequenceCacheDataProps[]) => {
    clearFuzzerSequence()
    setFuzzerSequenceList(cache.map((ele) => ({ groupId: ele.groupId })))
    setFuzzerSequenceCacheData(cache)
  })

  /**
   * 获取数据库中缓存的 web-fuzzer 页面信息。
   * 截断修复丢弃损坏字段及其后的所有内容、保留前面的完整数据（修复策略见 parseFuzzerCache.ts），
   * 缺失字段由默认值填充、落点在本函数：request / hotPatchCode 回填默认 POST 模板与默认热加载模板
   * （编辑器对空内容提前返回、不会自行回退默认值），其余字段经浅合并由默认高级配置兜底，
   * 残缺的 matcher / extractor 元素经 sanitizeFuzzerCachePageParams 清洗丢弃。
   * 看起来像没存上，实际是缓存 JSON 被截断、数据不完整。
   */
  const fetchFuzzerList = useMemoizedFn(async (cache, add, openFlag = true, preserveIds = false) => {
    try {
      const cacheData: FuzzerCacheDataProps = (await getFuzzerCacheData()) || {
        proxy: [],
        dnsServers: [],
        etcHosts: [],
        advancedConfigShow: null,
        resNumlimit: DefFuzzerTableMaxData,
        noSystemProxy: false,
        disableUseConnPool: false,
      }
      if (blockWorkspaceEdit()) return
      const defaultCache = {
        proxy: cacheData.proxy,
        dnsServers: cacheData.dnsServers,
        etcHosts: cacheData.etcHosts,
        resNumlimit: cacheData.resNumlimit,
        noSystemProxy: cacheData.noSystemProxy,
        disableUseConnPool: cacheData.disableUseConnPool,
      }

      if (!add) {
        clearDataByRoute(YakitRoute.HTTPFuzzer)
        clearFuzzerSequence()
      }

      // 菜单在代码内的名字
      const menuName = YakitRouteToPageInfo[YakitRoute.HTTPFuzzer]?.label || ''
      const key = routeConvertKey(YakitRoute.HTTPFuzzer, '')
      const tabName = routeKeyToLabel.get(key) || menuName
      const pageNodeInfo: PageProps = {
        ...cloneDeep(defPage),
        currentSelectPageId: getCurrentSelectPageId(YakitRoute.HTTPFuzzer) || '',
        routeKey: YakitRoute.HTTPFuzzer,
      }
      let multipleNodeListLength: number = 0
      // 缓存可能残留重复 id（合成分组与真实分组同时存在），先按 id 去重；
      // 否则下面按 groupId 挂子标签时，会把同一批子标签挂到每个重复分组上（pageId 重复、标签成倍展开）。
      // 新建恢复会重新生成 id，必须在重建前按原始 id 去重，否则每个重复项都会拿到不同的新 id，去重永远不会触发。
      const restoredCache = add && !preserveIds ? dedupeCacheNodesById(cloneDeep(cache)) : cache
      const restoredCacheHealed = add && !preserveIds && Array.isArray(cache) && restoredCache.length !== cache.length
      const adoptedCache = adoptOrphanCacheTabs(
        add && !preserveIds ? rebuildMultipleNodeTree(key, restoredCache) : cache,
        add && preserveIds
          ? getPageCache().find((page) => page.route === YakitRoute.HTTPFuzzer)?.multipleNode
          : undefined,
      )
      const newCache = dedupeCacheNodesById(adoptedCache)
      const cacheHealed = newCache.length !== adoptedCache.length || restoredCacheHealed
      if (cacheHealed) {
        const inputLength = Array.isArray(cache) ? cache.length : 0
        debugToPrintLogs({
          page: 'MainOperatorContent',
          fun: 'fetchFuzzerList',
          status: 'WARN',
          title: `Web Fuzzer 缓存存在重复 pageId，已去重（${inputLength} -> ${newCache.length}）`,
          content: { before: inputLength, after: newCache.length, restoredCacheHealed },
        })
      }
      const multipleNodeList: MultipleNodeInfo[] = dedupeCacheNodesById(newCache.filter((ele) => ele.groupId === '0'))
      const childrenByParent = new Map<string, MultipleNodeInfo[]>()
      newCache.forEach((node) => {
        if (node.groupId === '0') return
        const children = childrenByParent.get(node.groupId) || []
        children.push(node)
        childrenByParent.set(node.groupId, children)
      })
      const pLength = multipleNodeList.length
      for (let index = 0; index < pLength; index++) {
        const parentItem: MultipleNodeInfo = multipleNodeList[index]
        const childrenList = childrenByParent.get(parentItem.id) || []
        const cLength = childrenList.length
        const groupChildrenList: MultipleNodeInfo[] = []

        for (let j = 0; j < cLength; j++) {
          const childItem: MultipleNodeInfo = childrenList[j]
          const nodeItem = {
            ...childItem,
          }
          groupChildrenList.push({ ...nodeItem })
          const newNodeItem = {
            id: `${randomString(8)}-${j + 1}`,
            routeKey: YakitRoute.HTTPFuzzer,
            pageGroupId: nodeItem.groupId,
            pageId: nodeItem.id,
            pageName: nodeItem.verbose,
            pageParamsInfo: {
              webFuzzerPageInfo: {
                pageId: nodeItem.id,
                advancedConfigValue: {
                  ...defaultAdvancedConfigValue,
                  ...defaultCache,
                  ...sanitizeFuzzerCachePageParams(nodeItem.pageParams || {}),
                },
                advancedConfigShow: cacheData.advancedConfigShow,
                request: nodeItem.pageParams?.request || defaultPostTemplate,
                requestHeadersHidden: nodeItem.pageParams?.requestHeadersHidden ?? false,
                responseHeadersHidden: nodeItem.pageParams?.responseHeadersHidden ?? false,
                previewRequestHeadersHidden: nodeItem.pageParams?.previewRequestHeadersHidden ?? false,
                previewResponseHeadersHidden: nodeItem.pageParams?.previewResponseHeadersHidden ?? false,
                hotPatchCode: nodeItem.pageParams?.hotPatchCode || HotPatchDefaultContent,
                browserTransformSelection: nodeItem.pageParams?.browserTransformSelection,
                lastSelectedHistory: nodeItem.pageParams?.lastSelectedHistory,
              },
            },
            sortFieId: nodeItem.sortFieId,
            expand: nodeItem.expand,
            color: nodeItem.color,
          }
          pageNodeInfo.pageList.push(newNodeItem)
        }
        if (cLength > 0) {
          multipleNodeListLength += cLength
        } else {
          multipleNodeListLength += 1
          parentItem.pageParams = {
            ...parentItem.pageParams,
          }
        }
        parentItem.groupChildren = groupChildrenList.sort((a, b) => compareAsc(a, b, 'sortFieId'))

        const pageListItem = {
          id: `${randomString(8)}-${index + 1}`,
          routeKey: YakitRoute.HTTPFuzzer,
          pageGroupId: parentItem.groupId,
          pageId: parentItem.id,
          pageName: parentItem.verbose,
          pageParamsInfo: {
            webFuzzerPageInfo: {
              pageId: parentItem.id,
              advancedConfigValue: {
                ...defaultAdvancedConfigValue,
                ...defaultCache,
                ...sanitizeFuzzerCachePageParams(parentItem.pageParams || {}),
              },
              advancedConfigShow: cacheData.advancedConfigShow,
              request: parentItem.pageParams?.request || defaultPostTemplate,
              requestHeadersHidden: parentItem.pageParams?.requestHeadersHidden ?? false,
              responseHeadersHidden: parentItem.pageParams?.responseHeadersHidden ?? false,
              previewRequestHeadersHidden: parentItem.pageParams?.previewRequestHeadersHidden ?? false,
              previewResponseHeadersHidden: parentItem.pageParams?.previewResponseHeadersHidden ?? false,
              hotPatchCode: parentItem.pageParams?.hotPatchCode || HotPatchDefaultContent,
              browserTransformSelection: parentItem.pageParams?.browserTransformSelection,
              lastSelectedHistory: parentItem.pageParams?.lastSelectedHistory,
            },
          },
          sortFieId: parentItem.sortFieId,
          expand: parentItem.expand,
          color: parentItem.color,
        }
        pageNodeInfo.pageList.push({ ...pageListItem })
      }
      const newMultipleNodeList = multipleNodeList.sort((a, b) => compareAsc(a, b, 'sortFieId'))
      if (newMultipleNodeList.length === 0) return
      // console.log("multipleNodeList", multipleNodeList)
      // console.log("pageNodeInfo", pageNodeInfo)

      let pageListHealed = false
      if (add) {
        const oldPageNodeInfo = usePageInfo.getState().pages.get(YakitRoute.HTTPFuzzer)
        if (oldPageNodeInfo) {
          const mergedPageList = dedupePageNodesByPageId([...oldPageNodeInfo.pageList, ...pageNodeInfo.pageList])
          pageListHealed = mergedPageList.length !== oldPageNodeInfo.pageList.length + pageNodeInfo.pageList.length
          pageNodeInfo.pageList = mergedPageList
        }
      }

      const webFuzzerPage = {
        routeKey: key,
        verbose: tabName,
        menuName: menuName,
        route: YakitRoute.HTTPFuzzer,
        pluginId: undefined,
        pluginName: undefined,
        singleNode: undefined,
        multipleNode: dedupeMultipleNodeTree(multipleNodeList),
        multipleLength: multipleNodeListLength,
        openFlag,
        selectSubItem: false,
      }
      const currentFuzzerPage = getPageCache().find((ele) => ele.menuName === menuName)
      if (
        add &&
        currentFuzzerPage &&
        getSubPageTotal([...currentFuzzerPage.multipleNode, ...multipleNodeList]) >= secondaryTabsNum
      ) {
        yakitNotify('info', t('MainOperatorContent.maxTabsReached'))
      }
      if (!add) rememberInheritedFuzzerSettings(pageNodeInfo, newCache)
      setPagesData(YakitRoute.HTTPFuzzer, pageNodeInfo)
      // 存量脏数据自愈：去重后立刻写回项目 KV，不等 500ms 防抖。
      if (!preserveIds && (cacheHealed || pageListHealed)) saveFuzzerCache(pageNodeInfo, true)
      // 函数式合并保留同批次恢复、尚未渲染的 AI 标签。
      setPageCache((current) => {
        const next = cloneDeep(current)
        const index = next.findIndex((ele) => ele.menuName === menuName)
        if (index === -1) {
          next.push(webFuzzerPage)
        } else if (add) {
          next[index].multipleNode = dedupeMultipleNodeTree([...next[index].multipleNode, ...multipleNodeList])
          next[index].multipleLength = countWebFuzzerTabs(next[index].multipleNode)
          next[index].openFlag = openFlag
          next[index].selectSubItem = false
        } else {
          next.splice(index, 1, webFuzzerPage)
        }
        return next
      })
      if (!isSecurityExpert && openFlag) {
        setCurrentTabKey(key)
      }
      const lastPage = multipleNodeList[multipleNodeList.length - 1]
      if (lastPage && getWebFuzzerNodeKind(lastPage) === 'group') {
        // 最后一个是组的时候，需要设置当前选中组
        setSelectGroupId(YakitRoute.HTTPFuzzer, lastPage.id)
      }
    } catch (error) {
      yakitNotify('error', t('MainOperatorContent.fetchFuzzerListFailed', { error: `${error}` }))
    }
  })

  // 新增缓存数据
  /**@description 新增缓存数据 目前最新只缓存 request isHttps verbose hotPatchCode */
  const addFuzzerList = useMemoizedFn((key: string, node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.HTTPFuzzer,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        webFuzzerPageInfo: {
          pageId: node.id,
          advancedConfigValue: {
            ...defaultAdvancedConfigValue,
            ...node.pageParams?.advancedConfigValue,
          },
          advancedConfigShow: node.pageParams?.advancedConfigShow,
          request: node.pageParams?.request || defaultPostTemplate,
          requestHeadersHidden: node.pageParams?.requestHeadersHidden ?? false,
          responseHeadersHidden: node.pageParams?.responseHeadersHidden ?? false,
          previewRequestHeadersHidden: node.pageParams?.previewRequestHeadersHidden ?? false,
          previewResponseHeadersHidden: node.pageParams?.previewResponseHeadersHidden ?? false,
          hotPatchCode: node.pageParams?.hotPatchCode || '',
          browserTransformSelection: node.pageParams?.browserTransformSelection,
          lastSelectedHistory: node.pageParams?.lastSelectedHistory,
        },
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.HTTPFuzzer, newPageNode)
  })

  // 序列导入更新菜单
  useEffect(() => {
    emiter.on('onFuzzerSequenceImportUpdateMenu', onFuzzerSequenceImportUpdateMenu)
    return () => {
      emiter.off('onFuzzerSequenceImportUpdateMenu', onFuzzerSequenceImportUpdateMenu)
    }
  }, [])
  const onFuzzerSequenceImportUpdateMenu = useMemoizedFn((data: string) => {
    try {
      const newGroupItem: MultipleNodeInfo = JSONParseLog(data, {
        page: 'MainOperatorContent',
        fun: 'onFuzzerSequenceImportUpdateMenu',
      })
      const index = pageCache.findIndex((ele) => ele.route === YakitRoute.HTTPFuzzer)
      if (index === -1) return
      const fuzzerMenuItem = structuredClone(pageCache[index])
      newGroupItem.verbose = `未命名[${getGroupLength(fuzzerMenuItem.multipleNode)}]`
      newGroupItem.sortFieId = fuzzerMenuItem.multipleNode.length + 1
      newGroupItem.color = pickWebFuzzerGroupColor(fuzzerMenuItem.multipleNode, theme)
      // 同 id 分组已存在时保留旧的，避免重复导入序列叠出重复分组
      fuzzerMenuItem.multipleNode = dedupeCacheNodesById([...fuzzerMenuItem.multipleNode, newGroupItem])
      pageCache[index] = fuzzerMenuItem
      setPageCache([...pageCache])

      // 页面数据
      const groupChildrenLen = newGroupItem.groupChildren?.length || 0
      const pageList: PageNodeItemProps[] = []
      if (newGroupItem.groupChildren && groupChildrenLen > 0) {
        for (let index = 0; index < groupChildrenLen; index++) {
          const nodeItem = newGroupItem.groupChildren[index]
          const newNodeItem: PageNodeItemProps = {
            id: `${randomString(8)}-${index + 1}`,
            routeKey: YakitRoute.HTTPFuzzer,
            pageGroupId: nodeItem.groupId,
            pageId: nodeItem.id,
            pageName: nodeItem.verbose,
            pageParamsInfo: {
              webFuzzerPageInfo: {
                pageId: nodeItem.id,
                advancedConfigValue: {
                  ...defaultAdvancedConfigValue,
                  ...nodeItem.pageParams?.advancedConfigValue,
                },
                request: nodeItem.pageParams?.request || '',
                hotPatchCode: nodeItem.pageParams?.hotPatchCode || HotPatchDefaultContent,
                browserTransformSelection: nodeItem.pageParams?.browserTransformSelection,
                lastSelectedHistory: nodeItem.pageParams?.lastSelectedHistory,
              },
            },
            sortFieId: nodeItem.sortFieId,
          }
          pageList.push(newNodeItem)
        }

        const pageListItem: PageNodeItemProps = {
          id: `${randomString(8)}-${index + 1}`,
          routeKey: YakitRoute.HTTPFuzzer,
          pageId: newGroupItem.id,
          pageGroupId: '0',
          pageName: newGroupItem.verbose,
          pageParamsInfo: {},
          sortFieId: newGroupItem.sortFieId,
          expand: newGroupItem.expand,
          color: newGroupItem.color,
        }
        pageList.push(pageListItem)

        const oldPageList = pages.get(YakitRoute.HTTPFuzzer)?.pageList
        const pageNodeInfo: PageProps = {
          ...cloneDeep(defPage),
          pageList: oldPageList || [],
          routeKey: YakitRoute.HTTPFuzzer,
        }
        pageNodeInfo.pageList = dedupePageNodesByPageId([...(oldPageList || []), ...pageList])

        // console.table(pageNodeInfo.pageList)
        setPagesData(YakitRoute.HTTPFuzzer, pageNodeInfo)
      }

      // fuzzer数据
      const fuzzerSequenceData: FuzzerSequenceCacheDataProps = {
        groupId: newGroupItem.id,
        cacheData: [],
      }
      newGroupItem.groupChildren?.forEach((ele, i) => {
        const configData: AdvancedConfigValueProps = {
          ...defaultAdvancedConfigValue,
          ...ele.pageParams?.advancedConfigValue,
        }
        const sequenceProps = {
          id: randomString(8) + `${i + 1}`,
          inheritCookies: !!configData.inheritCookies,
          inheritVariables: !!configData.inheritVariables,
          name: `Step [${i}]`,
          pageGroupId: newGroupItem.groupId,
          pageId: ele.id,
          pageName: ele.verbose,
        }
        fuzzerSequenceData.cacheData = [...fuzzerSequenceData.cacheData, sequenceProps]
      })
      addFuzzerSequenceCacheData(fuzzerSequenceData.groupId, fuzzerSequenceData.cacheData)
    } catch (error) {
      yakitFailed(error + '')
    }
  })

  /** ---------- web-fuzzer 缓存逻辑 end ---------- */
  /**
   * @description 设置空间引擎页面的缓存数据
   * @param {MultipleNodeInfo} node
   * @param {number} order
   */
  const onSetSpaceEngineData = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.Space_Engine,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        spaceEnginePageInfo: { ...(node?.pageParams?.spaceEnginePageInfo || defaultSpaceEnginePageInfo) },
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.Space_Engine, newPageNode)
  })
  /**简易版 安全检测 */
  const onSetSimpleDetectData = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.SimpleDetect,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        simpleDetectPageInfo: { ...(node?.pageParams?.simpleDetectPageInfo || defaultSimpleDetectPageInfo) },
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.SimpleDetect, newPageNode)
  })
  /**流量分析器页面 */
  const onHTTPHistoryAnalysis = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.DB_HTTPHistoryAnalysis,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        hTTPHistoryAnalysisPageInfo: {
          ...(node?.pageParams?.hTTPHistoryAnalysisPageInfo || defaultHTTPHistoryAnalysisPageInfo),
        },
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.DB_HTTPHistoryAnalysis, newPageNode)
  })
  /**代码扫描 */
  const onCodeScanPage = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.YakRunner_Code_Scan,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        codeScanPageInfo: { ...(node?.pageParams?.codeScanPageInfo || defaultCodeScanPageInfo) },
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.YakRunner_Code_Scan, newPageNode)
  })
  /**mitm劫持 v2版本 */
  const onMITMHackerPage = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.MITMHacker,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        mitmHackerPageInfo: node.pageParams?.mitmHackerPageInfo,
      },
      sortFieId: order,
    }
    const pageNodeInfo: PageProps = {
      ...cloneDeep(defPage),
      pageList: [newPageNode],
      routeKey: YakitRoute.MITMHacker,
    }
    setPagesData(YakitRoute.MITMHacker, pageNodeInfo)
  })
  /**WebsocketFuzzer */
  const onWebsocketFuzzer = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.WebsocketFuzzer,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        websocketFuzzerPageInfo: {
          ...(node?.pageParams?.websocketFuzzerPageInfo || defaultWebsocketFuzzerPageInfo),
        },
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.WebsocketFuzzer, newPageNode)
  })
  /**记事本编辑 */
  const onSetModifyNotepadData = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.Modify_Notepad,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        modifyNotepadPageInfo: { ...(node?.pageParams?.modifyNotepadPageInfo || defaultModifyNotepadPageInfo) },
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.Modify_Notepad, newPageNode)
  })

  /** 数据对比 */
  const onDataCompare = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.DataCompare,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {},
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.DataCompare, newPageNode)
  })

  /** Codec */
  const onCodec = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.Codec,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        codecPageInfo: {
          ...(node?.pageParams?.codecPageInfo || cloneDeep(defaultCodecPageInfo)),
        },
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.Codec, newPageNode)
  })

  /**
   * @description 设置专项漏洞
   */
  const onSetPocData = useMemoizedFn((node: MultipleNodeInfo, order: number) => {
    const newPageNode: PageNodeItemProps = {
      id: `${randomString(8)}-${order}`,
      routeKey: YakitRoute.PoC,
      pageGroupId: node.groupId,
      pageId: node.id,
      pageName: node.verbose,
      pageParamsInfo: {
        pocPageInfo: {
          ...defaultPocPageInfo,
          ...(node.pageParams?.pocPageInfo || {}),
        },
      },
      sortFieId: order,
    }
    addPagesDataCache(YakitRoute.PoC, newPageNode)
  })

  const switchComparePage = () => {
    const dataCompareSub = getPageCache().find((item) => item.route === YakitRoute.DataCompare)?.multipleNode
    const last = dataCompareSub?.[dataCompareSub.length - 1] || {}
    emiter.emit('switchSubMenuItem', JSON.stringify({ pageId: last.id }))
  }

  // 新增数据对比页面
  useEffect(() => {
    ipcRenderer.on('main-container-add-compare', (e, params) => {
      openMenuPage({ route: YakitRoute.DataCompare }, { openFlag: params.openFlag ?? true })
      switchComparePage()
    })
    ipcRenderer.on('switch-compare-page', () => {
      setCurrentTabKey(YakitRoute.DataCompare)
      switchComparePage()
    })
    return () => {
      ipcRenderer.removeAllListeners('main-container-add-compare')
      ipcRenderer.removeAllListeners('switch-compare-page')
    }
  }, [pageCache])
  /**从历史记录中恢复数据 */
  const [recoveryModel, setRecoveryModel] = useState<RecoveryModel>('coverage')
  const [secondaryTabsNum, setSecondaryTabsNum] = useState<number>(100)
  const onRestoreHistory = useMemoizedFn((routeKey: YakitRoute | string) => {
    switch (routeKey) {
      case YakitRoute.HTTPFuzzer:
        {
          setRecoveryModel('coverage')
          const m = showYakitModal({
            title: (modalT) => modalT('MainOperatorContent.restoreTab'),
            footer: null,
            content: (
              <RestoreTabContent
                setSecondaryTabsNum={setSecondaryTabsNum}
                setRecoveryModel={setRecoveryModel}
                onClose={() => m.destroy()}
                onRestore={onRestoreHTTPFuzzer}
              />
            ),
          })
        }
        break

      default:
        break
    }
  })
  const onRestoreHTTPFuzzer: (query: QueryFuzzerConfigRequest) => Promise<null> = useMemoizedFn(async (query) => {
    if (blockWorkspaceEdit()) return null
    return new Promise(async (resolve) => {
      apiQueryFuzzerConfig(query).then(async ({ Data = [] }) => {
        if (blockWorkspaceEdit()) return resolve(null)
        try {
          const pageList =
            Data.map((ele) => ({
              ...JSONParseLog(ele.Config, { page: 'MainOperatorContent', fun: 'onRestoreHTTPFuzzer' }),
            })) || []
          if (pageList.length > 0) {
            await fetchFuzzerList(pageList, recoveryModel === 'new')
            // FuzzerSequence
            const resSequence = await getRemoteProjectValue(FuzzerRemoteGV.FuzzerSequenceCacheHistoryList)
            if (resSequence && !blockWorkspaceEdit()) {
              const listSequence = JSONParseLog(resSequence, {
                page: 'MainOperatorContent',
                fun: 'onRestoreHTTPFuzzer',
              })
              if (listSequence?.length > 0) {
                const itemSequence = listSequence[0]
                await onSetFuzzerSequenceCacheData(itemSequence)
              }
            }
          } else {
            yakitNotify('info', t('MainOperatorContent.noWFHistoryData'))
          }
          resolve(null)
        } catch (error) {
          yakitNotify('error', t('MainOperatorContent.restoreHistoryFailed', { error: error + '' }))
        }
      })
    })
  })

  /**
   * 确保 Web Fuzzer 顶层页面已初始化。
   * 若当前 pageCache 中不存在 HTTPFuzzer 路由，则调用 onInitFuzzer(false) 创建默认空白页；
   * 避免服务端推送到达时目标页面尚未生成。
   */
  const ensureHTTPFuzzerPageInitialized = useMemoizedFn(async () => {
    const isExistWF = getPageCache().findIndex((ele) => ele.route === YakitRoute.HTTPFuzzer) !== -1
    if (!isExistWF) {
      await onInitFuzzer(false)
    }
  })

  // 推送后的聚焦要等二级菜单重渲染，只能延迟到空闲执行；execute 是用户直接操作，
  // 到达时同时作废仍在等待 IPC 的推送和已注册的延迟聚焦。
  const webFuzzerFocusEpochRef = useRef(0)
  const pendingSubMenuItemCancelRef = useRef<(() => void) | null>(null)
  const schedulePendingSubMenuItem = useMemoizedFn((pageId: string) => {
    const epoch = webFuzzerFocusEpochRef.current
    pendingSubMenuItemCancelRef.current?.()
    pendingSubMenuItemCancelRef.current = scheduleIdleTask(() => {
      if (epoch !== webFuzzerFocusEpochRef.current) return
      pendingSubMenuItemCancelRef.current = null
      emiter.emit('switchSubMenuItem', JSON.stringify({ pageId }))
    })
  })
  const cancelPendingSubMenuItem = useMemoizedFn(() => {
    webFuzzerFocusEpochRef.current += 1
    pendingSubMenuItemCancelRef.current?.()
    pendingSubMenuItemCancelRef.current = null
  })

  /**
   * 处理服务端 create 推送：批量新建缺失的 Web Fuzzer 标签/分组。
   * 过滤本地已存在的节点，保留服务端分配的 id，然后追加到现有页面。
   */
  const handleCreateWebFuzzerTabAction = useMemoizedFn(async (payload: WebFuzzerTabPush) => {
    const { openFlag = true, data = [] } = payload
    if (!data.length) return
    const focusEpoch = webFuzzerFocusEpochRef.current

    await ensureHTTPFuzzerPageInitialized()

    // 将 FuzzerConfig.Config 解析为节点
    const pageList =
      data.map((ele) =>
        JSONParseLog(ele.Config, { page: 'MainOperatorContent', fun: 'onServerPushOpenWebFuzzerTab' }),
      ) || []

    // 过滤掉本地已存在的 id，防止 live-cache 恢复后重复创建。
    // pageCache 与 pageInfo 是两套状态，初始化/切换项目时可能不同步，这里合并两边 id 一起过滤。
    const currentWebFuzzer = getPageCache().find((ele) => ele.route === YakitRoute.HTTPFuzzer)
    const pageInfoNodes: WebFuzzerPushNode[] = (
      usePageInfo.getState().pages.get(YakitRoute.HTTPFuzzer)?.pageList || []
    ).map((item) => ({
      id: item.pageId,
      groupId: item.pageGroupId,
      verbose: item.pageName,
      sortFieId: item.sortFieId,
    }))
    const missingPageList = filterMissingWebFuzzerNodes(
      [...(currentWebFuzzer?.multipleNode || []), ...pageInfoNodes],
      pageList as WebFuzzerPushNode[],
    )

    if (missingPageList.length > 0) {
      // 保留服务端分配的 id，不经过 rebuildMultipleNodeTree 重新生成
      // 数据恢复与聚焦分开，避免 IPC 等待期间到达的 execute 被通用菜单 effect 覆盖。
      await fetchFuzzerList(missingPageList, true, false, true)
    }
    if (focusEpoch !== webFuzzerFocusEpochRef.current) return
    if (!isSecurityExpert && openFlag) {
      setCurrentTabKey(routeConvertKey(YakitRoute.HTTPFuzzer, ''))
    }

    // 新标签可能追加在中间的已有分组内，不能由通用菜单逻辑选中最后一个顶层节点。
    // 只聚焦本次真正新建的节点：混合批次里已有节点可能排在前面，聚焦它们会抢走新标签的选中。
    if (openFlag && missingPageList.length > 0) {
      const preferredPageId = getWebFuzzerFocusPageId(missingPageList as WebFuzzerPushNode[], [])
      if (preferredPageId) schedulePendingSubMenuItem(preferredPageId)
    }
  })

  /**
   * 处理服务端 update/delete 推送：重建 Web Fuzzer 标签树并写回 store。
   * 优先保留本地未覆盖的配置；openFlag 为 true 时切换顶层页并聚焦变更标签。
   */
  const handleUpdateDeleteWebFuzzerTabAction = useMemoizedFn(async (payload: WebFuzzerTabPush) => {
    const openFlag = payload.openFlag ?? false
    const changedData = payload.changedData || []
    const deletedPageIds = payload.pageIds || []
    if (changedData.length === 0 && deletedPageIds.length === 0) return
    const focusEpoch = webFuzzerFocusEpochRef.current

    await ensureHTTPFuzzerPageInitialized()

    const latestPageCache = cloneDeep(getPageCache())
    const webFuzzerIndex = latestPageCache.findIndex((ele) => ele.route === YakitRoute.HTTPFuzzer)
    if (webFuzzerIndex === -1) return

    const changedNodes =
      changedData.map((ele) =>
        JSONParseLog(ele.Config, { page: 'MainOperatorContent', fun: 'onServerPushOpenWebFuzzerTab' }),
      ) || []
    const currentWebFuzzerPage = latestPageCache[webFuzzerIndex]
    const currentPageInfo = usePageInfo.getState().pages.get(YakitRoute.HTTPFuzzer)

    // 聚焦这批变更的首个标签；分组属性变更则优先保留其组内选中项。
    const changedTabIds = getChangedWebFuzzerTabIds(changedNodes as WebFuzzerPushNode[])
    const shouldFocus = openFlag && focusEpoch === webFuzzerFocusEpochRef.current
    const preferredPageId = shouldFocus
      ? getWebFuzzerFocusPageId(
          changedNodes as WebFuzzerPushNode[],
          currentWebFuzzerPage.multipleNode || [],
          currentPageInfo?.currentSelectPageId,
        )
      : ''

    // 纯函数重建标签树与 page state，优先保留本地未覆盖的配置
    const result = applyWebFuzzerTabMutation(
      currentWebFuzzerPage.multipleNode || [],
      currentPageInfo,
      changedNodes as WebFuzzerPushNode[],
      deletedPageIds,
      preferredPageId,
    )

    // 删除/移出分组成员时同步清理序列中的引用。
    const membersByGroup = new Map(
      result.multipleNode
        .filter((node) => getWebFuzzerNodeKind(node) === 'group')
        .map((node) => [node.id, new Set((node.groupChildren || []).map((child) => child.id))]),
    )
    const sequence = useFuzzerSequence.getState()
    sequence.fuzzerSequenceCacheData.forEach((group) => {
      const members = membersByGroup.get(group.groupId)
      if (!members) {
        sequence.removeFuzzerSequenceList({ groupId: group.groupId })
        return
      }
      const steps = group.cacheData.filter((step) => !step.pageId || members.has(step.pageId))
      if (steps.length !== group.cacheData.length) sequence.updateFuzzerSequenceCacheData(group.groupId, steps)
    })

    // 写回 pageCache 与 pageInfo store，触发二级菜单重渲染
    latestPageCache[webFuzzerIndex] = {
      ...currentWebFuzzerPage,
      multipleNode: result.multipleNode,
      multipleLength: countWebFuzzerTabs(result.multipleNode),
      // 顶层切换与子页聚焦在下方显式处理，禁止通用 effect 先选中最后一个 tab。
      openFlag: false,
      selectSubItem: false,
    }
    setPagesData(YakitRoute.HTTPFuzzer, result.page)
    setPageCache(latestPageCache)
    emiter.emit('secondMenuTabDataChange', '')
    changedTabIds.forEach((pageId) => emiter.emit('onRefreshWebFuzzerPage', pageId))

    if (!isSecurityExpert && shouldFocus) {
      // 将 Web Fuzzer 切换为当前顶层页
      setCurrentTabKey(routeConvertKey(YakitRoute.HTTPFuzzer, ''))
    }

    // 聚焦选中的子标签：等二级菜单重渲染后再切换，避免阻塞当前渲染帧
    const preserveCurrentView =
      changedTabIds.length === 0 &&
      deletedPageIds.length === 0 &&
      result.selectedPageId === currentPageInfo?.currentSelectPageId
    if (result.selectedPageId && !preserveCurrentView && focusEpoch === webFuzzerFocusEpochRef.current) {
      schedulePendingSubMenuItem(result.selectedPageId)
    }
  })

  // Apply the committed tree in one pass. Reuse page identities for existing editors.
  const applyWorkspaceSnapshot = useMemoizedFn(
    (snapshot: WorkspaceSnapshot, requestedPage?: string, sequenceFocus?: SequenceFocus) => {
      const focus = sequenceFocus?.groupId ?? requestedPage
      const route = YakitRoute.HTTPFuzzer
      const nodes: WebFuzzerPushNode[] = safeParseFuzzerCache(snapshot.cache || '[]')
      // 序列缓存损坏时降级为空序列，避免整份快照无法应用而把编辑器锁在恢复流程里。
      const sequence: FuzzerSequenceCacheDataProps[] =
        JSONParseLog(snapshot.sequence || '[]', {
          page: 'MainOperatorContent',
          fun: 'applyWorkspaceSnapshot',
          throwOnError: false,
        }) ?? []
      if (!Array.isArray(nodes) || !Array.isArray(sequence)) throw new Error('Invalid workspace snapshot')
      const previous = usePageInfo.getState().pages.get(route)
      const tree = nodes.map((node) => ({
        ...node,
        pageParams: node.pageParams ? sanitizeFuzzerCachePageParams(node.pageParams) : undefined,
      }))
      const targetGroup = tree.find((node) => node.id === focus && getWebFuzzerNodeKind(node) === 'group')
      const preferred = targetGroup
        ? getWebFuzzerFocusPageId([targetGroup], tree as MultipleNodeInfo[], previous?.currentSelectPageId)
        : focus
      const result = buildWebFuzzerSnapshot(tree, previous, snapshot.profile, preferred)
      const oldPages = new Map(previous?.pageList.map((node) => [node.pageId, node]))
      const refresh: string[] = []
      for (const node of result.page.pageList) {
        const old = oldPages.get(node.pageId)
        if (!old || !node.pageParamsInfo?.webFuzzerPageInfo) continue
        if (!_.isEqual(old.pageParamsInfo?.webFuzzerPageInfo, node.pageParamsInfo.webFuzzerPageInfo))
          refresh.push(node.pageId)
      }
      const menuName = YakitRouteToPageInfo[route]?.label || ''
      const routeKey = routeConvertKey(route, '')
      setPagesData(route, result.page)
      rememberInheritedFuzzerSettings(result.page, nodes)
      acceptFuzzerSnapshot(result.page)
      // An open sequence view can exist before its first step is persisted.
      // Keep those mounted views while the group survives the snapshot.
      const sequences = useFuzzerSequence.getState()
      const groups = new Set(result.multipleNode.filter((n) => getWebFuzzerNodeKind(n) === 'group').map((n) => n.id))
      const surviving = sequences.fuzzerSequenceList.filter((view) => groups.has(view.groupId))
      if (sequenceFocus && groups.has(sequenceFocus.groupId)) {
        cancelPendingSubMenuItem()
        if (!surviving.some((item) => item.groupId === sequenceFocus.groupId)) {
          surviving.push({ groupId: sequenceFocus.groupId })
        }
        setSelectGroupId(route, sequenceFocus.groupId)
      }
      if (!_.isEqual(surviving, sequences.fuzzerSequenceList)) setFuzzerSequenceList(surviving)
      if (!_.isEqual(sequence, sequences.fuzzerSequenceCacheData)) setFuzzerSequenceCacheData(sequence)
      setPageCache((current) => {
        const existing = current.find((item) => item.route === route)
        const page: PageCache = {
          route,
          routeKey,
          menuName,
          verbose: routeKeyToLabel.get(routeKey) || menuName,
          singleNode: undefined,
          ...existing,
          multipleNode: result.multipleNode,
          multipleLength: countWebFuzzerTabs(result.multipleNode),
          openFlag: false,
          selectSubItem: false,
        }
        return existing ? current.map((item) => (item === existing ? page : item)) : [...current, page]
      })
      emiter.emit('secondMenuTabDataChange', '')
      refresh.forEach((id) => emiter.emit('onRefreshWebFuzzerPage', id))
      if (focus && (!isSecurityExpert || sequenceFocus)) setCurrentTabKey(routeKey)
      const changedSelection = result.selectedPageId !== previous?.currentSelectPageId
      if (!sequenceFocus && result.selectedPageId && (changedSelection || (focus && !targetGroup))) {
        schedulePendingSubMenuItem(result.selectedPageId)
      }
    },
  )

  useEffect(() => {
    if (!isWFCacheEdition()) return
    const project = openWebFuzzerProject(() => getRemoteProjectValue('web-fuzzer-workspace/project'))
    void project.identity.catch(() => {})
    const session = createWorkspaceHandoff({
      initialize: async (projectId) => {
        await fuzzerInitializationRef.current
        const current = await getRemoteProjectValue('web-fuzzer-workspace/project')
        // 过期帧的 projectId 可能不同，判断是否切库只看引擎和已绑定的项目。
        const bound = await project.identity
        if (current && bound && current !== bound && currentWebFuzzerProject() === project)
          throw new WorkspaceProjectMismatchError('Workspace project changed before flush')
        if (current !== projectId || !(await project.confirmIdentity(current)) || currentWebFuzzerProject() !== project)
          throw new Error('Workspace project changed before flush')
      },
      flush: async () => {
        await Promise.all([saveFuzzerCache.flush(), flushFuzzerSequenceCache()])
      },
      discard: () => {
        if (currentWebFuzzerProject() !== project) return
        saveFuzzerCache.cancel()
        cancelFuzzerSequenceCache()
      },
      read: async () => {
        const [snapshot, profile] = await Promise.all([
          getRemoteProjectValue('web-fuzzer-workspace/snapshot'),
          getFuzzerCacheData().catch(() => undefined),
        ])
        return { ...JSON.parse(snapshot), profile }
      },
      apply: applyWorkspaceSnapshot,
      reply: (ack) =>
        sendDuplexConn({
          MessageType: 'web_fuzzer_workspace/ack',
          Timestamp: Date.now(),
          Data: new TextEncoder().encode(JSON.stringify(ack)),
        }),
      report: (error, source) => {
        if (source === 'refresh') {
          console.warn('Web Fuzzer workspace refresh failed, retrying', error)
          yakitNotify('warning', t('MainOperatorContent.workspaceSyncRetrying'))
          return
        }
        yakitNotify('error', t('MainOperatorContent.openWFFailed', { error: String(error) }))
      },
    })
    const receive = (frame: WorkspaceFrame) => {
      void session.receive(frame)
    }
    emiter.on('onWebFuzzerWorkspace', receive)
    return () => {
      emiter.off('onWebFuzzerWorkspace', receive)
      session.dispose()
      closeWebFuzzerProject(project)
      saveFuzzerCache.cancel()
      cancelFuzzerSequenceCache()
      clearMcpWebFuzzerExecutions()
    }
  }, [applyWorkspaceSnapshot])

  const onServerPushOpenWebFuzzerTab = useMemoizedFn(async (res?: string) => {
    try {
      const payload: WebFuzzerTabPush = JSONParseLog(res || '{}', {
        page: 'MainOperatorContent',
        fun: 'onServerPushOpenWebFuzzerTab',
      })
      await applyRemoteFuzzerCache(async () => {
        const action = payload.action || 'create'
        // --- create：服务端要求新建一个或多个标签/分组 ---
        if (action === 'create') {
          await handleCreateWebFuzzerTabAction(payload)
          return
        }

        // --- update / delete：服务端要求更新或删除已有标签/分组 ---
        if (action === 'update' || action === 'delete') {
          await handleUpdateDeleteWebFuzzerTabAction(payload)
        }
      })
    } catch (error) {
      yakitNotify('error', t('MainOperatorContent.openWFFailed', { error: `${error}` }))
    }
  })

  useEffect(() => {
    emiter.on('onServerPushOpenWebFuzzerTab', onServerPushOpenWebFuzzerTab)
    return () => {
      emiter.off('onServerPushOpenWebFuzzerTab', onServerPushOpenWebFuzzerTab)
    }
  }, [])

  const onServerPushExecuteWebFuzzerTab = useMemoizedFn(async (res?: string) => {
    try {
      const execution = JSONParseLog(res || '{}', {
        page: 'MainOperatorContent',
        fun: 'onServerPushExecuteWebFuzzerTab',
      }) as McpWebFuzzerExecution
      assertValidMcpWebFuzzerExecution(execution)
      const project = currentWebFuzzerProject()
      // 等待期间可能切换项目，校验项目的 IPC 期间也可能开始下一次交接。
      do {
        if (workspacePhase() !== 'idle') await waitForWorkspaceIdle(execution.expiresAt)
        if (execution.expiresAt <= Date.now() || project !== currentWebFuzzerProject()) return
        if (execution.projectId) {
          const current = await getRemoteProjectValue('web-fuzzer-workspace/project').catch(() => '')
          if (current && current !== execution.projectId) return
          if (isWFCacheEdition() && (!project || !(await project.confirmIdentity(current)))) return
        }
      } while (workspacePhase() !== 'idle')
      if (execution.expiresAt <= Date.now() || project !== currentWebFuzzerProject()) return
      queueMcpWebFuzzerExecution(execution)
      // 立即切换一级/二级菜单并触发执行：queue 已覆盖挂载竞态；
      // scheduleIdleTask 默认 2s 可能晚于 expiresAt / MCP timeoutSeconds，导致命令被丢且截图停在错误页。
      // 同时取消推送遗留的延迟聚焦，execute 是用户直接操作，必须最后生效。
      cancelPendingSubMenuItem()
      emiter.emit('switchSubMenuItem', JSON.stringify({ pageId: execution.pageId }))
      emiter.emit('switchMenuItem', JSON.stringify({ route: YakitRoute.HTTPFuzzer }))
      emiter.emit('onExecuteWebFuzzerTab', execution.pageId)
    } catch (error) {
      yakitNotify('error', t('MainOperatorContent.openWFFailed', { error: `${error}` }))
    }
  })

  useEffect(() => {
    emiter.on('onServerPushExecuteWebFuzzerTab', onServerPushExecuteWebFuzzerTab)
    return () => {
      emiter.off('onServerPushExecuteWebFuzzerTab', onServerPushExecuteWebFuzzerTab)
    }
  }, [])

  /**保存历史记录 */
  const onSaveHistory = useMemoizedFn((routeKey: YakitRoute | string) => {
    switch (routeKey) {
      case YakitRoute.HTTPFuzzer:
        onSaveHTTPFuzzer()
        break

      default:
        break
    }
  })
  const onSaveHTTPFuzzer = useMemoizedFn(async () => {
    if (loading) return
    const wfPageInfo = pages.get(YakitRoute.HTTPFuzzer)?.pageList || []
    const pageData: FuzzerConfig[] = getFuzzerProcessedCacheData(wfPageInfo).map((item) => ({
      PageId: item.id,
      Type: getWebFuzzerNodeKind(item) === 'group' ? 'pageGroup' : 'page',
      Config: JSON.stringify(item),
    }))
    const params: SaveFuzzerConfigRequest = {
      Data: pageData,
    }
    setLoading(true)
    const project = currentWebFuzzerProject()
    return trackWorkspaceHistory(async () => {
      await apiSaveFuzzerConfig(params)
      if (project !== currentWebFuzzerProject()) return
      // FuzzerSequence
      const resSequence = await getRemoteProjectValue(FuzzerRemoteGV.FuzzerSequenceCache)
      const cacheSequence = JSONParseLog(resSequence || '[]', {
        page: 'MainOperatorContent',
        fun: 'onSaveHTTPFuzzer',
      })
      if (cacheSequence.length > 0) {
        const historySequenceList = [cacheSequence]
        const identity = await project?.identity
        if (project !== currentWebFuzzerProject()) return
        await setRemoteProjectValue(
          FuzzerRemoteGV.FuzzerSequenceCacheHistoryList,
          JSON.stringify(historySequenceList),
          identity || undefined,
        )
      }
      yakitNotify('success', t('MainOperatorContent.save_fuzzer_history_success'))
    })
      .catch(() => {})
      .finally(() => setTimeout(() => setLoading(false), 200))
  })
  // webfuzzer页面触发快捷键事件
  useEffect(() => {
    emiter.on('onSaveHistoryDataHttpFuzzer', onSaveHTTPFuzzer)
    return () => {
      emiter.off('onSaveHistoryDataHttpFuzzer', onSaveHTTPFuzzer)
    }
  }, [])
  return (
    <Content inert={initializing ? true : undefined}>
      <YakitSpin spinning={loading || initializing}>
        <TabContent
          softMode={softMode}
          pageCache={pageCache}
          setPageCache={setPageCache}
          currentTabKey={currentTabKey}
          setCurrentTabKey={setCurrentTabKey}
          openMultipleMenuPage={openMultipleMenuPage}
          onRemove={(tabItem) => {
            const removeItem: OnlyPageCache = {
              menuName: tabItem.menuName,
              route: tabItem.route,
              pluginId: tabItem.pluginId,
              pluginName: tabItem.pluginName,
              routeKey: tabItem.routeKey,
            }
            onBeforeRemovePage(removeItem)
          }}
          onRestoreHistory={onRestoreHistory}
          onSaveHistory={onSaveHistory}
        />
      </YakitSpin>
      <YakitModal
        open={bugTestShow}
        onCancel={() => setBugTestShow(false)}
        onOk={() => {
          if (!bugTestValue) {
            yakitNotify('error', t('MainOperatorContent.selectTypeAgain'))
            return
          }
          addBugTest(2)
          setBugTestShow(false)
        }}
        type="white"
        title={<></>}
        closable={true}
        bodyStyle={{ padding: 0 }}
      >
        <div style={{ padding: '0 24px' }}>
          <Form.Item
            label={t('MainOperatorContent.specialVulnType')}
            help={
              bugList.length === 0 && (
                <span className={styles['bug-test-help']}>
                  {t('MainOperatorContent.manageNewGroupHint')}
                  <span
                    className={styles['bug-test-help-active']}
                    onClick={() => {
                      setBugTestShow(false)
                      emiter.emit(
                        'openPage',
                        JSON.stringify({
                          route: YakitRoute.Plugin_Hub,
                          params: { tabActive: 'local', openGroupDrawer: true },
                        }),
                      )
                    }}
                  >
                    {t('MainOperatorContent.manage')}
                  </span>
                </span>
              )
            }
          >
            <YakitSelect
              allowClear
              onChange={(value, option: any) => {
                setBugTestValue(value)
              }}
              value={bugTestValue}
            >
              {bugList.map((item) => (
                <YakitSelect.Option key={item.Value} value={item.Value}>
                  {item.Value}
                </YakitSelect.Option>
              ))}
            </YakitSelect>
          </Form.Item>
        </div>
      </YakitModal>
    </Content>
  )
})

const TabContent: React.FC<TabContentProps> = React.memo((props) => {
  const {
    softMode,
    currentTabKey,
    setCurrentTabKey,
    onRemove,
    pageCache,
    setPageCache,
    openMultipleMenuPage,
    onRestoreHistory,
    onSaveHistory,
  } = props
  const { updateMenuBodyHeight } = useMenuHeight(
    (s) => ({
      updateMenuBodyHeight: s.updateMenuBodyHeight,
    }),
    shallow,
  )
  /** ---------- 拖拽排序 start ---------- */
  const onDragEnd = useMemoizedFn((result: DropResult, provided: ResponderProvided) => {
    if (!result.destination) {
      return
    }
    if (result.source.droppableId === 'droppable1' && result.destination.droppableId === 'droppable1') {
      const menuList: PageCache[] = reorder(pageCache, result.source.index, result.destination.index)
      setPageCache(menuList)
      const store = usePageInfo.getState()
      const aiPage = store.pages.get(YakitRoute.AI_Agent)
      if (aiPage)
        store.setPagesData(YakitRoute.AI_Agent, {
          ...aiPage,
          pageList: aiPage.pageList.map((node) => ({
            ...node,
            sortFieId: menuList.findIndex((page) => page.routeKey === node.pageId),
          })),
        })
    }
  })
  const onSetPageCache = useMemoizedFn((subMenuList: MultipleNodeInfo[], index: number) => {
    if (pageCache[index]?.route === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
    try {
      if (subMenuList.length > 0) {
        pageCache[index].multipleNode = [...subMenuList]
        // 非新增操作（重命名/排序/关闭等）不应触发 useEffect 中的自动导航到最后一项
        pageCache[index].openFlag = false
        pageCache[index].selectSubItem = false
        // setSubPage([...subMenuList])
        setPageCache([...pageCache])
      } else {
        const newPage = pageCache.filter((_, i) => i !== index)
        // setSubPage([])
        setPageCache([...newPage])
        if (newPage.length > 0) {
          const activeTabItem = pageCache[index - 1]
          const key = routeConvertKey(activeTabItem.route, activeTabItem.pluginName)
          setCurrentTabKey(key)
        }
      }
    } catch (error) {}
  })
  /** ---------- 拖拽排序 end ---------- */
  const onUpdateMenuBodyHeight = useMemoizedFn((height) => {
    updateMenuBodyHeight({
      firstTabMenuBodyHeight: height,
    })
  })

  return (
    <div className={classNames(styles['tab-menu'], { [styles['memfit-tab-menu']]: isMemfit() })}>
      <ReactResizeDetector
        onResize={(_, height) => {
          if (!height) return
          onUpdateMenuBodyHeight(height)
        }}
        handleWidth={true}
        handleHeight={true}
        refreshMode={'debounce'}
        refreshRate={50}
      />
      <TabList
        ItemComponent={isMemfit() ? MemfitTabItem : TabItem}
        softMode={softMode}
        pageCache={pageCache}
        setPageCache={setPageCache}
        currentTabKey={currentTabKey}
        setCurrentTabKey={setCurrentTabKey}
        onRemove={onRemove}
        onDragEnd={onDragEnd}
      />
      <TabChildren
        softMode={softMode}
        pageCache={pageCache}
        openMultipleMenuPage={openMultipleMenuPage}
        onSetPageCache={onSetPageCache}
        onRestoreHistory={onRestoreHistory}
        onSaveHistory={onSaveHistory}
      />
    </div>
  )
})

const TabChildren: React.FC<TabChildrenProps> = React.memo((props) => {
  const { softMode, pageCache, openMultipleMenuPage, onSetPageCache, onRestoreHistory, onSaveHistory } = props
  return (
    <>
      {pageCache.map((pageItem, index) => (
        <PageBodyItem
          key={pageItem.routeKey}
          softMode={softMode}
          pageCacheLength={pageCache.length}
          pageItem={pageItem}
          index={index}
          openMultipleMenuPage={openMultipleMenuPage}
          onSetPageCache={onSetPageCache}
          onRestoreHistory={onRestoreHistory}
          onSaveHistory={onSaveHistory}
        />
      ))}
    </>
  )
})

/** 页签激活时的副作用（缓存、聚焦），与 SubTabList 内容隔离，避免切页触发重组件重渲染 */
const PageTabSideEffects: React.FC<{
  isActive: boolean
  pageRouteKey: YakitRoute | string
  softMode: SoftMode
  isSingleNode: boolean
}> = React.memo(({ isActive, pageRouteKey, softMode, isSingleNode }) => {
  useUpdateEffect(() => {
    if (!isActive) return
    return scheduleIdleTask(() => {
      setRemoteValue(RemoteGV.SelectFirstMenuTabKey, pageRouteKey)
      if (isCommunityYakit() && softMode === YakitModeEnum.SecurityExpert) {
        const index = getDefaultFixedTabs(softMode).findIndex((route) => route === pageRouteKey)
        if (index !== -1) {
          setRemoteValue(RemoteSoftModeGV.YakitCESecurityExpertSelectFirstTabKey, pageRouteKey)
        } else {
          setRemoteValue(RemoteSoftModeGV.YakitCESecurityExpertSelectFirstTabKey, '')
        }
      }
    })
  }, [isActive, pageRouteKey, softMode])

  useUpdateEffect(() => {
    if (!isActive || isSingleNode) return
    return scheduleIdleTask(() => {
      document.getElementById(`page-tab-focus-${pageRouteKey}`)?.focus()
    })
  }, [isActive, pageRouteKey, isSingleNode])

  return null
})

/** 页签内容：与 isActive 隔离，切页激活/失活时不因 wrapper 更新而重渲染 */
const PageBodyContent: React.FC<PageBodyContentProps> = React.memo((props) => {
  const {
    softMode,
    pageCacheLength,
    pageItem,
    index,
    openMultipleMenuPage,
    onSetPageCache,
    onRestoreHistory,
    onSaveHistory,
  } = props

  if (pageItem.singleNode) {
    return (
      <React.Suspense fallback={<>loading page ...</>}>
        <PageItem
          routeKey={pageItem.route}
          yakScriptId={pageItem.route === YakitRoute.Plugin_OP ? pageItem.pluginId : undefined}
          params={pageItem.pageParams}
        />
      </React.Suspense>
    )
  }

  return (
    <SubTabList
      softMode={softMode}
      pageCacheLength={pageCacheLength}
      pageRouteKey={pageItem.routeKey}
      openMultipleMenuPage={openMultipleMenuPage}
      pageItem={pageItem}
      index={index}
      onSetPageCache={onSetPageCache}
      onRestoreHistory={onRestoreHistory}
      onSaveHistory={onSaveHistory}
    />
  )
})

/** 单个页签内容区：仅在本页激活/失活时重渲染，避免切页触发全部 pageCache 子树 reconciliation */
const PageBodyItem: React.FC<PageBodyItemProps> = React.memo((props) => {
  const {
    softMode,
    pageCacheLength,
    pageItem,
    index,
    openMultipleMenuPage,
    onSetPageCache,
    onRestoreHistory,
    onSaveHistory,
  } = props
  const isActive = usePageInfo((s) => s.currentPageTabRouteKey === pageItem.routeKey)
  const Boundary = pageItem.route === YakitRoute.HTTPFuzzer ? WebFuzzerWorkspaceBoundary : React.Fragment
  const [hasMounted, setHasMounted] = useState(isActive)
  useEffect(() => {
    if (isActive) setHasMounted(true)
  }, [isActive])

  return (
    <div
      tabIndex={isActive ? 1 : -1}
      style={{
        display: isActive ? '' : 'none',
        padding: !pageItem.singleNode || NoPaddingRoute.includes(pageItem.route) ? 0 : '8px 16px 13px 16px',
      }}
      className={styles['page-body']}
      id={'main-operator-page-body-' + pageItem.routeKey}
    >
      <PageTabSideEffects
        isActive={isActive}
        pageRouteKey={pageItem.routeKey}
        softMode={softMode}
        isSingleNode={!!pageItem.singleNode}
      />
      <Boundary>
        {hasMounted && (
          <PageBodyContent
            softMode={softMode}
            pageCacheLength={pageCacheLength}
            pageItem={pageItem}
            index={index}
            openMultipleMenuPage={openMultipleMenuPage}
            onSetPageCache={onSetPageCache}
            onRestoreHistory={onRestoreHistory}
            onSaveHistory={onSaveHistory}
          />
        )}
      </Boundary>
    </div>
  )
})

// 选中的页签优先保留宽度，其余页签按固定或普通页签的最小宽度压缩。
const getTabSizeClass = (isActive: boolean, isFixed: boolean) => {
  if (isActive) return 'tab-size-active'
  return isFixed ? 'tab-size-fixed' : 'tab-size'
}

const TabList: React.FC<TabListProps> = React.memo((props) => {
  const { ItemComponent, softMode, pageCache, setPageCache, currentTabKey, setCurrentTabKey, onDragEnd, onRemove } =
    props
  const fixedRoutes = getDefaultFixedTabs(softMode)
  // 按当前模式的默认路由判断固定页签。AI Agent 只固定主页，多开的会话可单独关闭。
  const isFixedTab = ({ route, routeKey }: PageCache) =>
    fixedRoutes.includes(route) && (route !== YakitRoute.AI_Agent || routeKey === route)
  const { t } = useI18nNamespaces(['layout', 'yakitUi'])
  const [routeMenuOpen, setRouteMenuOpen] = useState(false)
  const { clearFuzzerSequence } = useFuzzerSequence(
    (s) => ({
      clearFuzzerSequence: s.clearFuzzerSequence,
    }),
    shallow,
  )
  const onRightClickOperation = useMemoizedFn((event: React.MouseEvent, index: number) => {
    const currentPageItem: PageCache = pageCache[index]
    showByRightContext(
      {
        width: 180,
        type: 'grey',
        data: [
          {
            label: t('MainOperatorContent.closeCurrentTab'),
            key: 'removeCurrent',
          },
          {
            label: t('MainOperatorContent.closeAllTabs'),
            key: 'removeAll',
          },
          {
            label: t('MainOperatorContent.closeOtherTabs'),
            key: 'removeOther',
          },
        ],
        onClick: ({ key, keyPath }) => {
          switch (key) {
            case 'removeCurrent':
              onRemoveCurrentTabs(currentPageItem)
              break
            case 'removeAll':
              onRemoveAllTabs(currentPageItem, index)
              break
            case 'removeOther':
              onRemoveOtherTabs(currentPageItem)
              break
            default:
              break
          }
        },
      },
      event.clientX,
      event.clientY,
      true,
    )
  })
  /**关闭当前标签页 */
  const onRemoveCurrentTabs = useMemoizedFn((item: PageCache) => {
    onRemove(item)
  })
  /**关闭所有标签页 如果有首页需要保留首页 */
  const onRemoveAllTabs = useMemoizedFn((item: PageCache, index: number) => {
    if (blockWorkspaceEdit()) return
    const m = YakitModalConfirm({
      width: 420,
      type: 'white',
      onCancelText: (modalT) => modalT('YakitButton.cancel'),
      onOkText: (modalT) => modalT('MainOperatorContent.closeAll'),
      icon: <ExclamationCircleOutlined />,
      onOk: () => {
        if (blockWorkspaceEdit()) return
        const fixedTabs = pageCache.filter(isFixedTab)
        if (fixedTabs.length > 0) {
          const key = fixedTabs[fixedTabs.length - 1].routeKey
          setPageCache([...fixedTabs])
          setCurrentTabKey(key)
        } else {
          setPageCache([])
        }
        const store = usePageInfo.getState()
        pageCache
          .filter((page) => !fixedTabs.includes(page))
          .forEach((page) => {
            if (isRouteKeyScopedTab(page.route)) store.removePagesDataCacheById(page.route, page.routeKey)
            else store.clearDataByRoute(page.route)
          })
        clearFuzzerSequence()
        m.destroy()
      },
      // onCancel: () => {
      //     m.destroy()
      // },
      content: (modalT) => modalT('MainOperatorContent.closeAllTabsTitle'),
    })
  })
  /**关闭其他标签页 如果有首页需要保留首页*/
  const onRemoveOtherTabs = useMemoizedFn((item: PageCache) => {
    if (item.route !== YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
    const m = YakitModalConfirm({
      width: 420,
      type: 'white',
      onCancelText: (modalT) => modalT('YakitButton.cancel'),
      onOkText: (modalT) => modalT('MainOperatorContent.closeOther'),
      icon: <ExclamationCircleOutlined />,
      onOk: () => {
        if (item.route !== YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
        if (pageCache.length <= 0) return
        const fixedTabs = pageCache.filter(isFixedTab)
        const newPage: PageCache[] = [...fixedTabs.filter((page) => page.routeKey !== item.routeKey), item]
        setPageCache(newPage)
        setCurrentTabKey(item.routeKey)
        const store = usePageInfo.getState()
        pageCache
          .filter((page) => !newPage.includes(page))
          .forEach((page) => {
            if (isRouteKeyScopedTab(page.route)) store.removePagesDataCacheById(page.route, page.routeKey)
            else store.clearDataByRoute(page.route)
          })
        if (item.route !== YakitRoute.HTTPFuzzer) {
          //当前item不是YakitRoute.HTTPFuzzer,则清除序列化缓存数据
          clearFuzzerSequence()
        }
        m.destroy()
      },
      // onCancel: () => {
      //     m.destroy()
      // },
      content: (modalT) => modalT('MainOperatorContent.keepCurrentCloseOthers'),
    })
  })
  return (
    <div className={styles['tab-menu-first-bar']}>
      <DragDropContext onDragEnd={onDragEnd}>
        <Droppable droppableId="droppable1" direction="horizontal">
          {(provided, snapshot) => {
            return (
              <div
                className={classNames(styles['tab-menu-first'])}
                {...provided.droppableProps}
                ref={provided.innerRef}
              >
                {pageCache.map((item, index) => {
                  const isFixed = isFixedTab(item)
                  const sizeClass = getTabSizeClass(item.routeKey === currentTabKey, isFixed)
                  return (
                    <ItemComponent
                      key={item.routeKey}
                      className={styles[sizeClass]}
                      isFixed={isFixed}
                      item={item}
                      index={index}
                      currentTabKey={currentTabKey}
                      onSelect={(_, key) => setCurrentTabKey(key)}
                      onRemove={onRemove}
                      onContextMenu={(event) => onRightClickOperation(event, index)}
                    />
                  )
                })}
                {provided.placeholder}
              </div>
            )
          }}
        </Droppable>
      </DragDropContext>
      {isCommunityEdition() && (
        <YakitPopover
          trigger="click"
          placement="bottomLeft"
          destroyOnHidden
          open={routeMenuOpen}
          onOpenChange={setRouteMenuOpen}
          classNames={{ root: styles['tab-route-popover'] }}
          content={<FirstTabRouteMenu softMode={softMode} onSelect={() => setRouteMenuOpen(false)} />}
        >
          <div className={classNames(styles['tab-menu-first-add'], MENU_VISIBILITY_GUIDE_TAB_ADD_TARGET)}>
            <YakitButton
              type="text2"
              size="small"
              radius={4}
              className={styles['tab-menu-first-add-button']}
              aria-label={t('YakitButton.add')}
            >
              <PlusSmOutlined size={isMemfit() ? 16 : 12} />
            </YakitButton>
          </div>
        </YakitPopover>
      )}
    </div>
  )
})
const TabItem: React.FC<TabItemProps> = React.memo((props) => {
  const { className, isFixed, index, item, currentTabKey, onSelect, onRemove, onContextMenu } = props
  const { t, i18n } = useI18nNamespaces(['yakitRoute'])

  return (
    <>
      {isFixed ? (
        <div
          className={classNames(className, styles['tab-menu-first-item'], styles['tab-menu-item-fixed'], {
            [styles['tab-menu-first-item-active']]: item.routeKey === currentTabKey,
          })}
          key={item.routeKey}
          onClick={() => {
            onSelect(item, item.routeKey)
          }}
        >
          <div className={styles['tab-menu-first-label']}>
            <span className="content-ellipsis">{item.verboseKey ? t(item.verboseKey) : item.verbose || ''}</span>
            <SubTabCountDropdown item={item} onSelect={onSelect} />
          </div>
        </div>
      ) : (
        <Draggable key={item.routeKey} draggableId={item.routeKey} index={index}>
          {(provided, snapshot) => (
            <div
              ref={provided.innerRef}
              {...provided.draggableProps}
              {...provided.dragHandleProps}
              style={getItemStyle(snapshot.isDragging, provided.draggableProps.style)}
              className={classNames(className, styles['tab-menu-first-item'], {
                [styles['tab-menu-first-item-active']]: item.routeKey === currentTabKey,
                [styles['tab-menu-first-item-dragging']]: snapshot.isDragging,
              })}
              key={item.routeKey}
              onClick={() => {
                onSelect(item, item.routeKey)
              }}
              onContextMenu={onContextMenu}
            >
              <div className={styles['tab-menu-item-verbose-wrapper']}>
                <div className={styles['tab-menu-first-label']}>
                  <Tooltip
                    title={item.verboseKey ? t(item.verboseKey) : item.verbose || ''}
                    classNames={{ root: styles['toolTip-overlay'] }}
                    destroyOnHidden={true}
                    placement="top"
                  >
                    <span className="content-ellipsis">
                      {item.verboseKey ? t(item.verboseKey) : item.verbose || ''}
                    </span>
                  </Tooltip>
                  <SubTabCountDropdown item={item} onSelect={onSelect} />
                </div>
                <XSolid
                  size={12}
                  className={styles['remove-icon']}
                  onClick={(e) => {
                    e.stopPropagation()
                    onRemove(item)
                  }}
                />
              </div>
            </div>
          )}
        </Draggable>
      )}
    </>
  )
})

const SubTabList: React.FC<SubTabListProps> = React.memo(
  (props) => {
    const {
      softMode,
      pageItem,
      index,
      pageCacheLength,
      pageRouteKey,
      openMultipleMenuPage,
      onSetPageCache,
      onRestoreHistory,
      onSaveHistory,
    } = props
    // webFuzzer 序列化
    const [type, setType] = useState<WebFuzzerType>('config')
    const [subPage, setSubPage] = useState<MultipleNodeInfo[]>(pageItem.multipleNode || [])
    const [selectSubMenu, setSelectSubMenu] = useState<MultipleNodeInfo>({
      id: '0',
      verbose: '',
      sortFieId: 1,
      groupId: '0',
    }) // 选中的二级菜单

    const tabsRef = useRef(null)
    const subTabsRef = useRef<any>()

    useEffect(() => {
      // 处理外部新增一个二级tab
      setSubPage(pageItem.multipleNode.slice() || [])

      // 新增的时候选中的item
      const multipleNodeLength = pageItem.multipleNode.length
      if (multipleNodeLength > 0) {
        let currentNode: MultipleNodeInfo = pageItem.multipleNode[multipleNodeLength - 1] || {
          id: '0',
          verbose: '',
          sortFieId: 1,
        }
        if (!currentNode.groupChildren) currentNode.groupChildren = []
        if ((currentNode?.groupChildren?.length || 0) > 0) {
          currentNode = currentNode.groupChildren[0]
        }
        if (pageItem.openFlag !== false || pageItem.selectSubItem) {
          setSelectSubMenu({ ...currentNode })
        }
      }
    }, [pageItem.multipleNode])
    useUpdateEffect(() => {
      if (!['sequence', 'concurrency'].includes(type)) {
        emiter.emit('onRefWebFuzzer')
        /**VariableList组件从数据中心刷新最新的展开项,从序列切换到其他tab时，inViewport不会发生变化，所以采取信号发送 */
        emiter.emit('onRefVariableActiveKey')
      }
    }, [type])
    const onSetType = useMemoizedFn((res) => {
      try {
        const value = JSONParseLog(res, { page: 'MainOperatorContent', fun: 'onSetType' })
        setType(value.type)
      } catch (error) {}
    })
    /**页面聚焦 */
    const onFocusPage = useMemoizedFn(() => {
      scheduleIdleTask(() => {
        if (!tabsRef || !tabsRef.current) return
        const ref = tabsRef.current as unknown as HTMLDivElement
        ref.focus()
      })
    })
    const onAddGroup = useMemoizedFn((e, { pageId, type: addType }: { pageId: string; type: WebFuzzerType }) => {
      if (pageRouteKey === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
      const { index } = getPageItemById(subPage, pageId)
      if (index === -1) return
      subTabsRef.current?.onNewGroup(subPage[index])
      setTimeout(() => {
        if (pageRouteKey !== YakitRoute.HTTPFuzzer || !blockWorkspaceEdit()) setType(addType)
      }, 200)
    })
    /**快捷关闭或者新增或切换二级tab页 */
    const onKeyDown = useMemoizedFn((e, subItem: MultipleNodeInfo) => {
      if (pageRouteKey === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
      const keys = convertKeyEventToKeyCombination(e)
      if (!keys) return
      const triggerKeys = sortKeysCombination(keys).join('')

      const event = getGlobalShortcutKeyEvents()
      const closeEvent = sortKeysCombination(event.removePage.keys).join('')
      const openEvent = sortKeysCombination(event.addSubPage.keys).join('')
      const switchNextEvent = sortKeysCombination(event.switchSubPageNext.keys).join('')
      const switchPrevEvent = sortKeysCombination(event.switchSubPagePrev.keys).join('')
      // 快捷键关闭
      if (triggerKeys === closeEvent) {
        e.preventDefault()
        e.stopPropagation()
        if (pageCacheLength === 0) return
        subTabsRef.current?.onRemove(subItem)
        return
      }
      // 快捷键新增
      if (triggerKeys === openEvent) {
        e.preventDefault()
        e.stopPropagation()
        subTabsRef.current?.onAddSubPage()
        return
      }
      // 快捷键切换二级tab页（下一个/上一个循环切换）
      const isSwitchNext = triggerKeys === switchNextEvent
      const isSwitchPrev = triggerKeys === switchPrevEvent
      if (isSwitchNext || isSwitchPrev) {
        e.preventDefault()
        e.stopPropagation()
        if (flatSubPage.length === 0) return
        const currentIndex = flatSubPage.findIndex((ele) => ele.id === subItem.id)
        let nextIndex = 0
        if (currentIndex !== -1) {
          nextIndex = isSwitchNext
            ? currentIndex >= flatSubPage.length - 1
              ? 0
              : currentIndex + 1
            : currentIndex <= 0
              ? flatSubPage.length - 1
              : currentIndex - 1
        }
        setSelectSubMenu({ ...flatSubPage[nextIndex] })
        return
      }
    })

    const onRemoveSecondPageByFocusFun = useMemoizedFn((focus: string) => {
      if (pageRouteKey === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
      if (!isPageRouteActive(pageRouteKey)) return
      if (focus === selectSubMenu.id) {
        if (pageCacheLength === 0) return
        unregisterShortcutFocusHandle(focus)
        subTabsRef.current?.onRemove(selectSubMenu)
      }
    })

    const flatSubPage = useMemo(() => {
      const newData: MultipleNodeInfo[] = []
      subPage.forEach((ele) => {
        if (ele.groupChildren && ele.groupChildren.length > 0) {
          ele.groupChildren.forEach((groupItem) => {
            newData.push({ ...groupItem })
          })
        } else {
          newData.push({ ...ele })
        }
      })
      return newData
    }, [subPage])
    const sequenceFocus = useSequenceFocus()
    useEffect(() => {
      if (pageItem.route !== YakitRoute.HTTPFuzzer || !sequenceFocus) return
      const selectedId = usePageInfo.getState().pages.get(YakitRoute.HTTPFuzzer)?.currentSelectPageId
      const members = flatSubPage.filter((node) => node.groupId === sequenceFocus.groupId)
      const tab = members.find((node) => node.id === selectedId) ?? members[0]
      if (!tab) return
      setSelectSubMenu((current) => (current.id === tab.id && current.groupId === tab.groupId ? current : { ...tab }))
      setType('sequence')
    }, [sequenceFocus, flatSubPage, pageItem.route])
    const onSelectSubMenuById = useMemoizedFn((resVal) => {
      try {
        const res: SwitchSubMenuItemProps = JSONParseLog(resVal, {
          page: 'MainOperatorContent',
          fun: 'onSelectSubMenuById',
        })
        const index = flatSubPage.findIndex((ele) => ele.id === res.pageId)
        if (index === -1) return
        const newSubPage: MultipleNodeInfo = { ...flatSubPage[index] }
        setSelectSubMenu({ ...newSubPage })
        if (pageItem.route === YakitRoute.HTTPFuzzer) {
          setType('config')
        }
      } catch (error) {}
    })

    useEffect(() => {
      registerSubTabPageHandlers(pageRouteKey, {
        onSelectSubMenuById,
        onAddGroup,
        onRemoveSecondPageByFocus: onRemoveSecondPageByFocusFun,
        ...(pageItem.route === YakitRoute.HTTPFuzzer ? { onSetType } : {}),
      })
      return () =>
        unregisterSubTabPageHandlers(pageRouteKey, [
          'onSelectSubMenuById',
          'onAddGroup',
          'onSetType',
          'onRemoveSecondPageByFocus',
        ])
    }, [pageRouteKey, pageItem.route])

    return (
      <div
        ref={tabsRef}
        id={`page-tab-focus-${pageRouteKey}`}
        className={styles['tab-menu-sub-content']}
        onKeyDown={(e) => {
          onKeyDown(e, selectSubMenu)
        }}
        tabIndex={0}
      >
        <SubTabs
          softMode={softMode}
          pageRouteKey={pageRouteKey}
          ref={subTabsRef}
          onFocusPage={onFocusPage}
          pageItem={pageItem}
          subPage={subPage}
          setSubPage={setSubPage}
          selectSubMenu={selectSubMenu}
          setSelectSubMenu={setSelectSubMenu}
          setType={setType}
          openMultipleMenuPage={openMultipleMenuPage}
          onSetPageCache={(list) => onSetPageCache(list, index)}
          onRestoreHistory={onRestoreHistory}
          onSaveHistory={onSaveHistory}
        />
        <div className={styles['render-sub-page']}>
          <RenderSubPage renderSubPage={flatSubPage} route={pageItem.route} selectSubMenuId={selectSubMenu.id || '0'} />
          <RenderFuzzerSequence route={pageItem.route} type={type} setType={setType} />
        </div>
      </div>
    )
  },
  (prev, next) =>
    prev.pageRouteKey === next.pageRouteKey &&
    prev.pageItem === next.pageItem &&
    prev.index === next.index &&
    prev.softMode === next.softMode &&
    prev.pageCacheLength === next.pageCacheLength &&
    prev.openMultipleMenuPage === next.openMultipleMenuPage &&
    prev.onSetPageCache === next.onSetPageCache &&
    prev.onRestoreHistory === next.onRestoreHistory &&
    prev.onSaveHistory === next.onSaveHistory,
)

const SubTabs: React.FC<SubTabsProps> = React.memo(
  React.forwardRef((props, ref) => {
    const {
      softMode,
      pageRouteKey,
      pageItem,
      onFocusPage,
      subPage,
      setSubPage,
      setType,
      selectSubMenu,
      setSelectSubMenu,
      onSetPageCache,
      openMultipleMenuPage,
      onRestoreHistory,
      onSaveHistory,
    } = props
    const { t, i18n } = useI18nNamespaces(['layout', 'yakitUi'])
    const { theme } = useTheme()

    //拖拽组件相关
    const [combineIds, setCombineIds] = useState<string[]>([]) //组合中的ids
    const [isCombineEnabled, setIsCombineEnabled] = useState<boolean>(true)
    const [dropType, setDropType] = useState<string>(droppable)
    const [subDropType, setSubDropType] = useState<string>(droppableGroup)

    const [isExpand, setIsExpand] = useState<boolean>(false) //是否可以拖拽

    const [scroll, setScroll] = useState<ScrollProps>({
      scrollLeft: 0,
      scrollBottom: 0,
      scrollRight: 0,
    })

    const closeGroupTipRef = useRef<boolean>(true) // 关闭组弹窗提示开关，仅 onCloseGroupConfirm 读取，不参与渲染

    const combineColorRef = useRef<string>('')
    const scrollLeftIconRef = useRef<any>()
    const scrollRightIconRef = useRef<any>()

    const secondaryTabsNumRef = useRef<number>(100) // 二级标签页数量限制 默认100
    const getSecondaryTabsNum = () => {
      getRemoteValue(GlobalConfigRemoteGV.SecondaryTabsNum).then((set) => {
        if (set) {
          secondaryTabsNumRef.current = Number(set)
        }
      })
    }
    const onUpdateSecondaryTabsNum = (num: number) => {
      secondaryTabsNumRef.current = num
    }

    const {
      setPagesData,
      setSelectGroupId,
      queryPagesDataById,
      getPagesDataByGroupId,
      updatePagesDataCacheById,
      removeCurrentSelectGroupId,
      removePagesDataCacheById,
      setPageNodeInfoByPageGroupId,
      addPagesDataCache,
      setCurrentSelectPageId,
      updateGroupExpandOrRetract,
    } = usePageInfo(
      (s) => ({
        setPagesData: s.setPagesData,
        setSelectGroupId: s.setSelectGroupId,
        queryPagesDataById: s.queryPagesDataById,
        getPagesDataByGroupId: s.getPagesDataByGroupId,
        updatePagesDataCacheById: s.updatePagesDataCacheById,
        removeCurrentSelectGroupId: s.removeCurrentSelectGroupId,
        removePagesDataCacheById: s.removePagesDataCacheById,
        setPageNodeInfoByPageGroupId: s.setPageNodeInfoByPageGroupId,
        addPagesDataCache: s.addPagesDataCache,
        setCurrentSelectPageId: s.setCurrentSelectPageId,
        updateGroupExpandOrRetract: s.updateGroupExpandOrRetract,
      }),
      shallow,
    )

    const {
      addFuzzerSequenceList,
      removeFuzzerSequenceList,
      clearFuzzerSequence,
      onlySaveFuzzerSequenceCacheDataIncomingGroupId,
      removeGroupOther,
      queryFuzzerSequenceCacheDataByGroupId,
      updateFuzzerSequenceCacheData,
      removeFuzzerSequenceCacheData,
      removeWithinGroupDataById,
    } = useFuzzerSequence(
      (s) => ({
        addFuzzerSequenceList: s.addFuzzerSequenceList,
        removeFuzzerSequenceList: s.removeFuzzerSequenceList,
        clearFuzzerSequence: s.clearFuzzerSequence,
        onlySaveFuzzerSequenceCacheDataIncomingGroupId: s.onlySaveFuzzerSequenceCacheDataIncomingGroupId,
        removeGroupOther: s.removeGroupOther,
        queryFuzzerSequenceCacheDataByGroupId: s.queryFuzzerSequenceCacheDataByGroupId,
        updateFuzzerSequenceCacheData: s.updateFuzzerSequenceCacheData,
        removeFuzzerSequenceCacheData: s.removeFuzzerSequenceCacheData,
        removeWithinGroupDataById: s.removeWithinGroupDataById,
      }),
      shallow,
    )

    const { resetCompareData } = useHttpFlowStore()

    useImperativeHandle(
      ref,
      () => ({
        onAddSubPage,
        onRemove,
        onNewGroup,
      }),
      [],
    )
    useEffect(() => {
      getSecondaryTabsNum()
      getIsCloseGroupTip()
    }, [])

    const tabMenuSubRef = useRef<any>()

    const { jumpToSubTab, consumeSkipTailScroll } = useSubTabOverviewScroll({
      pageRouteKey,
      getContainer: () => {
        if (!tabMenuSubRef.current) {
          tabMenuSubRef.current = document.getElementById(`tab-menu-sub-${pageItem.route}`)
        }
        return tabMenuSubRef.current
      },
    })

    useEffect(() => {
      const isActive = isPageRouteActive(pageRouteKey)
      const cancels: Array<() => void> = []
      // 概览菜单显式跳转已自行定位目标标签，跳过默认尾部滚动
      const skipTailScroll = consumeSkipTailScroll()

      if (isActive) {
        onFocusPage()
        if (!skipTailScroll && subPage.length > 0) {
          cancels.push(
            scheduleIdleTask(() => {
              const groupChildrenList = subPage[subPage.length - 1].groupChildren || []
              if (groupChildrenList.length > 0) {
                const index = groupChildrenList.findIndex((ele) => ele.id === selectSubMenu.id)
                if (index !== -1) {
                  scrollToRightMost()
                }
              }
              if (selectSubMenu.id === subPage[subPage.length - 1].id) {
                scrollToRightMost()
              }
            }),
          )
        }
      }

      if (selectSubMenu.id !== '0') {
        // A workspace snapshot can close this tab before the idle callback runs.
        // Publish the visible selection now so the next write can choose a fallback.
        const isWebFuzzer = pageItem.route === YakitRoute.HTTPFuzzer
        if (isWebFuzzer) setCurrentSelectPageId(pageRouteKey, selectSubMenu.id)
        cancels.push(
          scheduleIdleTask(() => {
            if (selectSubMenu.groupId === '0') {
              if (pageItem.route === YakitRoute.HTTPFuzzer) setType('config')
              removeCurrentSelectGroupId(pageRouteKey)
            } else {
              if (pageItem.route === YakitRoute.HTTPFuzzer) {
                addFuzzerSequenceList({
                  groupId: selectSubMenu.groupId,
                })
              }
              setSelectGroupId(pageRouteKey, selectSubMenu.groupId)
            }
            if (!isWebFuzzer) setCurrentSelectPageId(pageRouteKey, selectSubMenu.id)
          }),
        )
      }

      return () => {
        cancels.forEach((cancel) => cancel())
      }
    }, [selectSubMenu])
    useLongPress(
      () => {
        if (!tabMenuSubRef.current) return
        if (!scrollLeftIconRef.current) return
        tabMenuSubRef.current.scrollLeft = 0
      },
      scrollLeftIconRef,
      {
        delay: 300,
        onClick: () => {
          if (!tabMenuSubRef.current) return
          tabMenuSubRef.current.scrollLeft -= 100
        },
        onLongPressEnd: () => {
          tabMenuSubRef.current.scrollLeft = tabMenuSubRef.current.scrollLeft + 0
        },
      },
    )
    useLongPress(
      () => {
        if (!tabMenuSubRef.current) return
        if (!scrollRightIconRef.current) return
        tabMenuSubRef.current.scrollLeft = tabMenuSubRef.current.scrollWidth
      },
      scrollRightIconRef,
      {
        delay: 300,
        onClick: () => {
          if (!tabMenuSubRef.current) return
          tabMenuSubRef.current.scrollLeft += 100
        },
        onLongPressEnd: () => {
          tabMenuSubRef.current.scrollLeft = tabMenuSubRef.current.scrollLeft - 0
        },
      },
    )

    /**滚动到最后边 */
    const scrollToRightMost = useMemoizedFn(() => {
      if (!tabMenuSubRef.current) {
        const tabMenuSub = document.getElementById(`tab-menu-sub-${pageItem.route}`)
        tabMenuSubRef.current = tabMenuSub
      }
      if (!tabMenuSubRef.current) return

      if (tabMenuSubRef.current.scrollWidth > 0) {
        tabMenuSubRef.current.scrollLeft = tabMenuSubRef.current.scrollWidth
      } else {
        setTimeout(() => {
          scrollToRightMost()
        }, 200)
      }
    })

    /**@description  关闭组是否需要提示*/
    const getIsCloseGroupTip = useMemoizedFn(() => {
      getRemoteValue(Close_Group_Tip).then((e) => {
        closeGroupTipRef.current = e === 'false' ? false : true
      })
    })

    const onDragUpdate = useMemoizedFn((result: DragUpdate, provided: ResponderProvided) => {
      const sourceIndex = result.source.index
      const { subIndex } = getPageItemById(subPage, result.draggableId)
      if (subIndex === -1) {
        // 拖动的来源item是组时，不用合并
        if ((subPage[sourceIndex]?.groupChildren?.length || 0) > 0) return
      }
      const { droppableId: sourceDroppableId } = result.source
      if (result.combine) {
        if (result.source.droppableId === 'droppable2' && result.combine.droppableId === 'droppable2') {
          const { index } = getPageItemById(subPage, result.combine.draggableId)
          const groupChildrenList = subPage[index].groupChildren || []
          if (groupChildrenList.length > 0) return
          const ids = [result.combine.draggableId, result.draggableId]
          if (combineIds.length === 0 && !combineColorRef.current) {
            combineColorRef.current = pickWebFuzzerGroupColor(subPage, theme)
          }
          setCombineIds(ids)
          return
        }

        if (sourceDroppableId.includes('group') && result.combine.droppableId === 'droppable2') {
          const ids = [result.combine.draggableId, result.draggableId]
          if (combineIds.length === 0 && !combineColorRef.current) {
            combineColorRef.current = pickWebFuzzerGroupColor(subPage, theme)
          }
          setCombineIds(ids)
          return
        }
      }
      setCombineIds([])
    })
    const onSubMenuDragEnd = useMemoizedFn((result: DropResult, provided: ResponderProvided) => {
      try {
        // console.log("onSubMenuDragEnd", result)
        const { droppableId: sourceDroppableId } = result.source
        /** 合并组   ---------start--------- */
        if (result.combine) {
          // 组外两个游离的标签页合成组
          if (result.source.droppableId === 'droppable2' && result.combine.droppableId === 'droppable2') {
            mergingGroup(result)
          }
          // 组内的标签页拖拽到组外并和组外的一个标签页合成组(组内向组外合并)
          if (sourceDroppableId.includes('group') && result.combine.droppableId === 'droppable2') {
            mergeWithinAndOutsideGroup(result)
          }
        }
        setIsCombineEnabled(true)
        setDropType(droppable)
        setSubDropType(droppableGroup)
        setCombineIds([])
        combineColorRef.current = ''
        /** 合并组   ---------end--------- */
        /** 移动排序 ---------start--------- */
        if (!result.destination && !result.source) {
          return
        }

        const { droppableId: destinationDroppableId } = result.destination || { droppableId: '0' }
        // 组外之间移动
        if (sourceDroppableId === 'droppable2' && destinationDroppableId === 'droppable2') {
          movingBetweenOutsideGroups(result)
        }
        //组之间的移动
        if (sourceDroppableId.includes('group') && destinationDroppableId.includes('group')) {
          if (sourceDroppableId === destinationDroppableId) {
            //同一个组之间的移动
            movingWithinSameGroup(result)
          } else {
            // 从组A到组B
            movingBetweenDifferentGroups(result)
          }
        }

        // 组内向外移动 变游离的tab
        if (sourceDroppableId.includes('group') && destinationDroppableId === 'droppable2') {
          movingWithinAndOutsideGroup(result)
        }
        // 组外向组内移动
        if (result.source.droppableId === 'droppable2' && destinationDroppableId.includes('group')) {
          moveOutOfGroupAndInGroup(result)
        }
        /** 移动排序 ---------end--------- */
      } catch (error) {}
    })
    /** @description 组外向组内移动合并 */
    const mergingGroup = useMemoizedFn((result: DropResult) => {
      if (!result.combine) {
        return
      }
      const sourceIndex = result.source.index
      const combineId = result.combine.draggableId
      const combineIndex = subPage.findIndex((ele) => ele.id === combineId)
      if (combineIndex === -1 || !subPage[combineIndex]) return

      const sourceGroupChildrenLength = subPage[sourceIndex]?.groupChildren?.length || 0
      const combineGroupChildrenLength = subPage[combineIndex]?.groupChildren?.length || 0

      // 拖动的来源item是组时目的地item是游离页面，不合并
      if (sourceGroupChildrenLength > 0 && combineGroupChildrenLength === 0) return

      if (sourceGroupChildrenLength > 0 && combineGroupChildrenLength > 0) {
        // 拖动的来源item是组时目的地item也是组，合并  已经废弃
        // const groupList = subPage[sourceIndex].groupChildren?.map((ele) => ({ ...ele, groupId })) || []
        // subPage[combineIndex].groupChildren = (subPage[combineIndex].groupChildren || []).concat(groupList)
        // subPage[combineIndex].expand = true
      } else {
        const groupId =
          sourceGroupChildrenLength > 0 || combineGroupChildrenLength > 0 ? subPage[combineIndex].id : generateGroupId()
        const dropItem: MultipleNodeInfo = {
          ...subPage[sourceIndex],
          groupId,
        }
        if (subPage[combineIndex].groupChildren && (subPage[combineIndex].groupChildren || []).length > 0) {
          subPage[combineIndex].expand = true
          subPage[combineIndex].groupChildren = (subPage[combineIndex].groupChildren || []).concat(dropItem)
        } else {
          const groupLength = getGroupLength(subPage)
          subPage[combineIndex].groupChildren = [{ ...subPage[combineIndex], groupId }, dropItem]
          subPage[combineIndex].verbose = `未命名[${groupLength}]`
          subPage[combineIndex].color = combineColorRef.current
          subPage[combineIndex].expand = true
          subPage[combineIndex].id = groupId
        }
        if (selectSubMenu.id === dropItem.id) {
          setSelectSubMenu((s) => ({ ...s, groupId }))
        }
      }
      const combineItem = subPage[combineIndex]
      subPage.splice(sourceIndex, 1)
      onUpdatePageCache(subPage)
      const isSetGroup = combineItem.groupChildren?.findIndex((ele) => ele.id === selectSubMenu.id) !== -1
      if (isSetGroup) {
        setSelectGroupId(pageRouteKey, combineItem.id)
      }
      if (pageItem.route === YakitRoute.HTTPFuzzer) {
        addFuzzerSequenceList({ groupId: combineItem.id })
      }
      onAddGroupsAndThenSort(combineItem, subPage, pageRouteKey)
    })

    /**@description 组内向组外合并 */
    const mergeWithinAndOutsideGroup = useMemoizedFn((result: DropResult) => {
      if (!result.combine) {
        return
      }
      const { index: sourceIndex, droppableId } = result.source
      const { draggableId: combineDraggableId } = result.combine

      if (droppableId === combineDraggableId) return // 同一个组不能合并
      if (droppableId.includes('group') === combineDraggableId.includes('group')) {
        // 不能正常拖拽的时候，两个组之间的拖拽交互失效
        // 所以执行movingBetweenDifferentGroups,不走合并的逻辑
        const newResult: DropResult = {
          combine: null,
          destination: {
            droppableId: combineDraggableId,
            index: 0,
          },
          draggableId: result.draggableId,
          mode: 'FLUID',
          reason: 'DROP',
          source: {
            droppableId,
            index: sourceIndex,
          },
          type: '',
        }
        movingBetweenDifferentGroups(newResult)
        return
      }
      // 删除拖拽的组内标签页
      const gIndex = subPage.findIndex((ele) => ele.id === droppableId)
      if (gIndex === -1) return

      const sourceItem = subPage[gIndex].groupChildren?.splice(sourceIndex, 1)
      if (!sourceItem) return
      if (sourceItem.length <= 0) return
      const combineIndex = subPage.findIndex((ele) => ele.id === combineDraggableId)

      if (combineIndex === -1) return
      const newGroupId = generateGroupId()
      //将拖拽的item和组外的目的地item合并

      const dropItem: MultipleNodeInfo = {
        ...sourceItem[0],
        groupId: newGroupId,
      }
      if (selectSubMenu.id === dropItem.id) {
        setSelectSubMenu((s) => ({ ...s, groupId: newGroupId }))
      }
      const groupLength = getGroupLength(subPage)
      subPage[combineIndex].groupChildren = [{ ...subPage[combineIndex], groupId: newGroupId }, dropItem]
      subPage[combineIndex].verbose = `未命名[${groupLength}]`
      subPage[combineIndex].color = combineColorRef.current || subPage[sourceIndex].color
      subPage[combineIndex].expand = true
      subPage[combineIndex].id = newGroupId

      const combineItem = subPage[combineIndex]
      // 拖拽后组内item===0,则删除该组
      if (subPage[gIndex].groupChildren?.length === 0) {
        subPage.splice(gIndex, 1)
        removeFuzzerSequenceList({
          groupId: sourceItem[0].groupId,
        })
      }
      onUpdatePageCache(subPage)
      onAddGroupsAndThenSort(combineItem, subPage, pageRouteKey)
      if (pageItem.route === YakitRoute.HTTPFuzzer) {
        addFuzzerSequenceList({
          groupId: combineItem.id,
        })
      }
      const isSetGroup = combineItem.groupChildren?.findIndex((ele) => ele.id === selectSubMenu.id) !== -1
      if (isSetGroup) {
        setSelectGroupId(pageRouteKey, combineItem.id)
      }
    })
    /** @description 组外之间移动 */
    const movingBetweenOutsideGroups = useMemoizedFn((result: DropResult) => {
      if (!result.destination) {
        return
      }
      const { index: sourceIndex } = result.source
      const { index: destinationIndex } = result.destination
      const subMenuList: MultipleNodeInfo[] = reorder(subPage, sourceIndex, destinationIndex)
      setSubPage([...subMenuList])
      onUpdatePageCache(subMenuList)
      // 跨距离移动时中间项位置整体平移，需全量重排 sortFieId，仅交换两端点项会导致恢复顺序错乱
      onUpdateSorting(subMenuList, pageRouteKey)
      setTimeout(() => {
        emiter.emit('secondMenuTabDataChange', '')
      }, 200)
    })
    /** @description 同一个组内之间移动 */
    const movingWithinSameGroup = useMemoizedFn((result: DropResult) => {
      if (!result.destination) {
        return
      }
      const { index: sourceIndex } = result.source
      const { droppableId, index: destinationIndex } = result.destination
      const groupId = droppableId
      const gIndex = subPage.findIndex((ele) => ele.id === groupId)
      if (gIndex === -1) return
      const groupChildrenList = subPage[gIndex].groupChildren || []
      const newGroupChildrenList: MultipleNodeInfo[] = reorder(groupChildrenList, sourceIndex, destinationIndex)
      subPage[gIndex].groupChildren = newGroupChildrenList
      // 原地赋值不会改变 subPage/subItem 引用，SubTabList 到 SubTabGroupItem 全链 memo 均跳过重渲染，需更新 state 使新顺序生效
      setSubPage([...subPage])
      onUpdatePageCache(subPage)
      // 跨距离移动时中间项位置整体平移，需全量重排 sortFieId，仅交换两端点项会导致恢复顺序错乱
      onUpdateSorting(subPage, pageRouteKey)
      setTimeout(() => {
        emiter.emit('secondMenuTabDataChange', '')
      }, 200)
    })

    /** @description 不同一个组间移动 从组A到组B */
    const movingBetweenDifferentGroups = useMemoizedFn((result: DropResult) => {
      if (!result.destination) {
        return
      }
      const { droppableId: dropSourceId, index: sourceIndex } = result.source
      const { droppableId: dropDestinationId, index: destinationIndex } = result.destination
      const sourceGroupId = dropSourceId
      const destinationGroupId = dropDestinationId
      // 将拖拽的item从来源地中删除
      const sourceNumber = subPage.findIndex((ele) => ele.id === sourceGroupId)
      if (sourceNumber === -1) return
      const sourceGroupChildrenList = subPage[sourceNumber].groupChildren || []
      const sourceItem = sourceGroupChildrenList[sourceIndex] // 拖拽的item
      sourceGroupChildrenList.splice(sourceIndex, 1)
      subPage[sourceNumber].groupChildren = sourceGroupChildrenList

      // 将拖拽的item添加到目的地的组内
      const destinationNumber = subPage.findIndex((ele) => ele.id === destinationGroupId)
      const destinationGroupChildrenList = subPage[destinationNumber].groupChildren || []
      if (destinationGroupChildrenList.length === 0) return
      const newSourceItem: MultipleNodeInfo = {
        ...sourceItem,
        groupId: destinationGroupId,
      }
      if (selectSubMenu.id === newSourceItem.id) {
        setSelectSubMenu((s) => ({ ...s, groupId: destinationGroupId }))
      }

      destinationGroupChildrenList.splice(destinationIndex, 0, newSourceItem) // 按顺序将拖拽的item放进目的地中并修改组的id
      subPage[destinationNumber].groupChildren = destinationGroupChildrenList

      if (sourceGroupChildrenList.length === 0) {
        // 组内的标签页为0时,删除该组
        subPage.splice(sourceNumber, 1)
        removeFuzzerSequenceList({
          groupId: sourceItem.id,
        })
      }
      onUpdatePageCache(subPage)
      onUpdateSorting(subPage, pageRouteKey)
    })

    /** @description 组内向组外移动 */
    const movingWithinAndOutsideGroup = useMemoizedFn((result: DropResult) => {
      if (!result.destination) {
        return
      }
      const { droppableId: dropSourceId, index: sourceIndex } = result.source
      const { index: destinationIndex } = result.destination

      const sourceGroupId = dropSourceId
      // 将拖拽的item从来源地中删除
      const sourceNumber = subPage.findIndex((ele) => ele.id === sourceGroupId)
      if (sourceNumber === -1) return
      const sourceGroupChildrenList: MultipleNodeInfo[] = subPage[sourceNumber].groupChildren || []
      const sourceItem = sourceGroupChildrenList[sourceIndex] // 拖拽的item
      sourceGroupChildrenList.splice(sourceIndex, 1)
      subPage[sourceNumber].groupChildren = sourceGroupChildrenList

      const newSourceItem: MultipleNodeInfo = {
        ...sourceItem,
        groupId: '0',
      }
      if (selectSubMenu.id === sourceItem.id) {
        setSelectSubMenu((s) => ({ ...s, groupId: '0' }))
      }
      // 将拖拽的item添加到目的地的组内
      subPage.splice(destinationIndex, 0, newSourceItem)

      // 如果组内的item为0 ,需要删除组
      if (sourceGroupChildrenList.length === 0) {
        const number = subPage.findIndex((ele) => ele.id === sourceGroupId)
        subPage.splice(number, 1)
        removeFuzzerSequenceList({
          groupId: sourceItem.groupId,
        })
      }
      onUpdatePageCache([...subPage])
      if (pageItem.route === YakitRoute.HTTPFuzzer) {
        removeWithinGroupDataById(sourceItem.groupId, newSourceItem.id)
      }
      onUpdateSorting(subPage, pageRouteKey)
    })
    /** @description 组外向组内移动 */
    const moveOutOfGroupAndInGroup = useMemoizedFn((result: DropResult) => {
      if (!result.destination) {
        return
      }
      const { index } = getPageItemById(subPage, result.draggableId)
      //拖动的是组
      if ((subPage[index].groupChildren?.length || 0) > 0) return
      const { index: sourceIndex } = result.source
      const { droppableId: dropDestinationId, index: destinationIndex } = result.destination
      const sourceItem = subPage[sourceIndex] // 拖拽的item

      const destinationGroupId = dropDestinationId

      const destinationNumber = subPage.findIndex((ele) => ele.id === destinationGroupId)
      if (sourceItem.groupChildren && sourceItem.groupChildren.length > 0) {
        // 拖拽的item是一个组,两个组合并 已废弃
        // const pageList = sourceItem.groupChildren.map((ele) => ({
        //     ...ele,
        //     groupId: destinationGroupId
        // }))
        // subPage[destinationNumber].groupChildren?.splice(destinationIndex, 0, ...pageList)
      } else {
        // 将拖拽的item添加到目的地的组内

        const destinationGroupChildrenList = subPage[destinationNumber].groupChildren || []
        if (destinationGroupChildrenList.length === 0) return
        const newSourceItem: MultipleNodeInfo = {
          ...sourceItem,
          groupId: destinationGroupId,
        }
        if (selectSubMenu.id === newSourceItem.id) {
          setSelectSubMenu((s) => ({ ...s, groupId: destinationGroupId }))
        }
        destinationGroupChildrenList.splice(destinationIndex, 0, newSourceItem) // 按顺序将拖拽的item放进目的地中并修改组的id
        subPage[destinationNumber].groupChildren = destinationGroupChildrenList
      }
      // 将拖拽的item从来源地中删除
      subPage.splice(sourceIndex, 1)
      onUpdatePageCache(subPage)
      onUpdateSorting(subPage, pageRouteKey)
    })
    /** 更新pageCache和subPage，保证二级新开tab后顺序不变 */
    const onUpdatePageCache = useMemoizedFn((subMenuList: MultipleNodeInfo[]) => {
      try {
        onSetPageCache(subMenuList)
        setTimeout(() => {
          onScrollTabMenu()
        }, 200)
      } catch (error) {}
    })
    const onAddSubPage = useMemoizedFn(() => {
      if (getSubPageTotal(subPage) >= secondaryTabsNumRef.current) {
        yakitNotify('error', t('MainOperatorContent.maxTabsReached'))
        return
      }

      //新增对比tab清除当前store数据
      pageItem.route === YakitRoute.DataCompare && resetCompareData()
      openMultipleMenuPage({
        route: pageItem.route,
        pluginId: pageItem.pluginId,
        pluginName: pageItem.pluginName,
      })
    })
    /** @description 删除item 更新选中的item*/
    const onUpdateSelectSubPage = useMemoizedFn((handleItem: MultipleNodeInfo) => {
      if (selectSubMenu.id === '0') return
      // 先判断被删除的item是否是独立的，如果是独立的则不需要走组内的逻辑
      // 独立的item被删除 游离的/没有组的
      const itemIndex = subPage.findIndex((ele) => ele.id === handleItem.id)
      if (itemIndex !== -1) {
        let currentNode: MultipleNodeInfo = subPage[itemIndex + 1]
        if (!currentNode) currentNode = subPage[itemIndex - 1]
        if (!currentNode) currentNode = subPage[0]
        if ((currentNode?.groupChildren?.length || 0) > 0) {
          // 若此时选中的是一个组，则选中组内的第一个
          if (!currentNode.groupChildren) currentNode.groupChildren = []
          if (!currentNode.expand) {
            // 如果组是关闭状态,则需要变为展开状态
            const number = subPage.findIndex((ele) => ele.id === currentNode.id)
            if (number === -1) return
            subPage[number] = {
              ...subPage[number],
              expand: true,
            }
            onUpdatePageCache([...subPage])
          }
          currentNode = currentNode.groupChildren[0]
        }
        setSelectSubMenu({ ...currentNode })
        return
      }
      // 删除组内的
      const groupIndex = subPage.findIndex((ele) => ele.id === handleItem.groupId)
      if (groupIndex !== -1) {
        const groupList: MultipleNodeInfo = subPage[groupIndex] || {
          id: '0',
          verbose: '',
          sortFieId: 1,
        }
        if (!groupList.groupChildren) groupList.groupChildren = []
        const groupChildrenIndex = groupList.groupChildren.findIndex((ele) => ele.id === handleItem.id)
        if (groupChildrenIndex === -1) return
        // 选中组内的前一个或者后一个
        let currentChildrenNode: MultipleNodeInfo = groupList.groupChildren[groupChildrenIndex + 1]
        if (!currentChildrenNode) currentChildrenNode = groupList.groupChildren[groupChildrenIndex - 1]
        if (!currentChildrenNode) currentChildrenNode = groupList.groupChildren[0]
        // 删除的item等于最后一个item，则选中组的前一个或者后一个item
        if (currentChildrenNode.id === handleItem.id) {
          currentChildrenNode = subPage[groupIndex + 1]
          if (!currentChildrenNode) currentChildrenNode = subPage[groupIndex - 1]
          if (!currentChildrenNode) currentChildrenNode = subPage[0]
          if ((currentChildrenNode?.groupChildren?.length || 0) > 0) {
            // 若此时选中的是一个组，则选中组内的第一个
            if (!currentChildrenNode.groupChildren) currentChildrenNode.groupChildren = []
            if (!currentChildrenNode.expand) {
              // 如果组是关闭状态,则需要变为张开状态
              const number = subPage.findIndex((ele) => ele.id === currentChildrenNode.id)
              if (number === -1) return
              subPage[number] = {
                ...subPage[number],
                expand: true,
              }
              onUpdatePageCache([...subPage])
            }
            currentChildrenNode = currentChildrenNode.groupChildren[0]
          }
        }
        setSelectSubMenu({ ...currentChildrenNode })
      }
    })
    /**@description 设置传入的item为选中的item */
    const onSetSelectSubMenu = useMemoizedFn((handleItem: MultipleNodeInfo) => {
      if (handleItem.groupChildren && handleItem.groupChildren.length > 0) {
        const index = handleItem.groupChildren.findIndex((ele) => ele.id === selectSubMenu.id)
        if (index === -1) setSelectSubMenu(handleItem.groupChildren[0])
      } else {
        setSelectSubMenu({ ...handleItem })
      }
    })
    const onCloseCurrentPage = useMemoizedFn((id: string) => {
      const current: PageNodeItemProps | undefined = queryPagesDataById(pageRouteKey, id)
      if (!current) return
      const removeItem: MultipleNodeInfo = {
        id: current.pageId,
        verbose: current.pageName,
        sortFieId: current.sortFieId,
        groupId: current.pageGroupId,
      }
      onRemoveSubPage(removeItem)
    })

    /** 关闭当前标签页 */
    const onRemoveSubPageFun = useMemoizedFn((removeItem: MultipleNodeInfo) => {
      //  先更改当前选择item,在删除
      if (removeItem.id === selectSubMenu.id) onUpdateSelectSubPage(removeItem)
      // 浅拷贝 subPage，避免直接修改原状态引用
      const newSubPage = [...subPage]
      const { index, subIndex } = getPageItemById(newSubPage, removeItem.id)
      if (subIndex === -1) {
        // 删除游离页面
        newSubPage.splice(index, 1)
      } else {
        // 删除组内页面
        const groupItem = newSubPage[index]
        const groupChildren = groupItem.groupChildren ? [...groupItem.groupChildren] : []
        if (groupChildren.length > 0) {
          groupChildren.splice(subIndex, 1)
        }
        //删除后再判断
        if (groupChildren.length === 0) {
          newSubPage.splice(index, 1)
          removePagesDataCacheById(pageRouteKey, groupItem.id)
          if (pageItem.route === YakitRoute.HTTPFuzzer) {
            removeFuzzerSequenceList({
              groupId: groupItem.id,
            })
          }
        } else {
          // 更新 groupItem 的 groupChildren 为新的数组引用
          newSubPage[index] = { ...groupItem, groupChildren }
        }
      }
      onUpdatePageCache(newSubPage)
      onUpdateSorting(newSubPage, pageRouteKey)
    })

    /** @description 多开页面的二级页面关闭事件 */
    const onRemoveSubPage = useMemoizedFn((removeItem: MultipleNodeInfo) => {
      switch (pageItem.route) {
        case YakitRoute.Codec:
          emiter.emit('onCloseSubPageByJudge', JSON.stringify(removeItem))
          break
        default:
          onRemoveSubPageFun(removeItem)
          break
      }
    })

    const onCloseSubPageByInfoFun = useMemoizedFn((res) => {
      try {
        const data: MultipleNodeInfo = JSONParseLog(res, {
          page: 'MainOperatorContent',
          fun: 'onCloseSubPageByInfoFun',
        })
        if (data.id === selectSubMenu.id) {
          onRemoveSubPageFun(data)
        }
      } catch (error) {}
    })

    const onShowDuplicateModal = useMemoizedFn((item: MultipleNodeInfo, route: YakitRoute) => {
      const m = showYakitModal({
        title: (modalT) => modalT('TabRenameModalContent.duplicateTabs'),
        footer: null,
        content: (
          <DuplicateTabContent
            maxCount={secondaryTabsNumRef.current}
            subPageCount={getSubPageTotal(subPage)}
            onClose={() => m.destroy()}
            onDuplicate={(count) => emiter.emit('onDuplicateTabs', { item, count, route })}
          />
        ),
      })
    })

    /**
     * @description 页面节点的右键点击事件
     */
    const onRightClickOperation = useMemoizedFn((event: React.MouseEvent, item: MultipleNodeInfo) => {
      let menuData: YakitMenuItemType[] = _.cloneDeepWith(pageTabItemRightOperation(t))
      const groupList = subPage.filter((ele) => (ele.groupChildren?.length || 0) > 0)
      groupList.forEach((groupItem) => {
        let labelText = groupItem.verbose
        if (!labelText) {
          const groupChildren = groupItem.groupChildren || []
          const gLength = groupChildren.length
          if (gLength > 0) {
            labelText = `“${groupChildren[0].verbose}”和另外 ${gLength - 1} 个标签页`
          }
        }
        const groupColorStyle = getWebFuzzerGroupColorStyle(groupItem.color, theme)
        const node = {
          label: (
            <div className={styles['right-menu-item']} key={groupItem.id}>
              <div
                className={styles['item-color-block']}
                style={{ backgroundColor: groupColorStyle['--web-fuzzer-group-color'] }}
              />
              <span>{labelText}</span>
            </div>
          ),
          key: groupItem.id,
        }
        const i = menuData[1] as YakitMenuItemProps
        i.children?.push(node)
      })
      const { subIndex, index } = getPageItemById(subPage, item.id)
      if (subIndex !== -1) {
        menuData.splice(2, 0, {
          label: t('MainOperatorContent.removeFromGroup'),
          key: 'removeFromGroup',
        })
      }
      // 复制标签页：对 duplicateTabRoutes 中的路由、且组内 tab 显示
      if (duplicateTabRoutes.includes(pageItem.route) && subIndex !== -1) {
        menuData = [
          ...menuData,
          {
            label: t('TabRenameModalContent.duplicateTabs'),
            key: 'duplicateTab',
          },
        ]
      }
      // 恢复标签页：目前仅 WebFuzzer 有历史恢复机制
      if (pageItem.route === YakitRoute.HTTPFuzzer) {
        menuData = [
          ...menuData,
          {
            label: t('MainOperatorContent.restoreTab'),
            key: 'restoreTab',
          },
        ]
      }

      // 固定页面支持多开页面需要移除关闭标签选项
      if (getDefaultFixedTabsNoSinglPageRoute(softMode).includes(pageRouteKey as YakitRoute) && subPage.length === 1) {
        if (groupList.length === 0 && index === 0) {
          // @ts-expect-error 类型定义不完整，需要忽略此行
          menuData = menuData.filter((item) => item.key !== 'remove')
        } else if (groupList.length === 1) {
          const len = groupList[0].groupChildren?.length || 0
          if (len === 1) {
            // @ts-expect-error 类型定义不完整，需要忽略此行
            menuData = menuData.filter((item) => item.key !== 'remove')
          }
        }
      }

      showByRightContext(
        {
          width: 180,
          type: 'grey',
          data: menuData,
          onClick: ({ key, keyPath }) => {
            switch (key) {
              case 'rename':
                onShowRenameModal(item)
                break
              case 'removeFromGroup':
                onRemoveFromGroup(item)
                break
              case 'remove':
                onRemove(item)
                break
              case 'removeOtherItems':
                onRemoveOther(item)
                break
              case 'batchNewGroup':
                openBatchNewGroup(item)
                break
              case 'newGroup':
                onNewGroup(item)
                break
              case 'duplicateTab':
                onShowDuplicateModal(item, pageItem.route)
                break
              case 'restoreTab':
                onRestoreHistory(pageRouteKey)
                break
              default:
                onAddToGroup(item, key)
                break
            }
          },
        },
        event.clientX,
        event.clientY,
        true,
      )
    })

    /**重命名 */
    const onShowRenameModal = useMemoizedFn((item: MultipleNodeInfo) => {
      const m = showYakitModal({
        footer: null,
        closable: false,
        hiddenHeader: true,
        content: (modalT) => (
          <React.Suspense fallback={<div>loading...</div>}>
            <TabRenameModalContent
              title={modalT('YakitButton.rename')}
              onClose={() => {
                m.destroy()
              }}
              name={item.verbose}
              onOk={(val) => {
                onRenameAndUpdatePageNameAndSendEmiter({
                  route: pageRouteKey as YakitRoute,
                  updateItem: {
                    ...item,
                    verbose: val,
                  },
                })
                m.destroy()
              }}
            />
          </React.Suspense>
        ),
      })
    })
    /**
     * 从页面中修改菜单名，不需要再发送修改的信号
     */
    const onUpdateSubMenuNameFormPage = useMemoizedFn((val) => {
      try {
        const data = JSONParseLog(val, { page: 'MainOperatorContent', fun: 'onUpdateSubMenuNameFormPage' })
        const { route, value, pageId } = data
        const { index, subIndex } = getPageItemById(subPage, pageId)
        if (index === -1) return
        let item
        if (subIndex === -1) {
          item = subPage[index]
        } else {
          item = subPage[index][subIndex]
        }
        item.verbose = value
        onRenameAndUpdatePageName({ route, updateItem: { ...item } })
      } catch (error) {}
    })
    const onRename = useMemoizedFn((val: string, item: MultipleNodeInfo) => {
      if (val.length > 50) {
        yakitNotify('error', t('MainOperatorContent.max50Chars'))
        return
      }
      const { index, subIndex } = getPageItemById(subPage, item.id)
      if (index === -1) return
      if (subIndex === -1) {
        // 当前情况说明item是游离的页面,没有在其他组内
        subPage[index] = { ...subPage[index], verbose: val }
        onUpdatePageCache(subPage)
      } else {
        // 当前情况说明item在subPage[index]的组内
        const groupChildrenList = subPage[index].groupChildren || []
        if (groupChildrenList.length > 0) {
          groupChildrenList[subIndex] = {
            ...groupChildrenList[subIndex],
            verbose: val,
          }
          subPage[index] = {
            ...subPage[index],
            groupChildren: [...groupChildrenList],
          }
          onUpdatePageCache(subPage)
        }
      }
    })
    /**修改名称，更新数据中心得页面名称数据并发送数据修改的信号 */
    const onRenameAndUpdatePageNameAndSendEmiter = useMemoizedFn(
      (data: { route: YakitRoute; updateItem: MultipleNodeInfo }) => {
        const { route, updateItem } = data
        onRename(updateItem.verbose, updateItem)
        onUpdatePageName({ route, updateItem }).then(() => {
          emiter.emit('secondMenuTabDataChange', '')
        })
      },
    )
    /**修改名称，更新数据中心得页面名称数据 */
    const onRenameAndUpdatePageName = useMemoizedFn((data: { route: YakitRoute; updateItem: MultipleNodeInfo }) => {
      const { route, updateItem } = data
      onRename(updateItem.verbose, updateItem)
      onUpdatePageName({ route, updateItem })
    })
    /**仅更新数据中心得页面名称数据 */
    const onUpdatePageName: APIFunc<{ route: YakitRoute; updateItem: MultipleNodeInfo }, null> = (data) => {
      return new Promise((resolve, reject) => {
        const { route, updateItem } = data
        const current: PageNodeItemProps | undefined = queryPagesDataById(route, updateItem.id)
        if (!current) {
          reject('当前页面不存在')
          return
        }
        current.pageName = updateItem.verbose
        updatePagesDataCacheById(route, current)
        resolve(null)
      })
    }

    const openBatchNewGroup = useMemoizedFn((item: MultipleNodeInfo) => {
      const m = showYakitModal({
        title: (modalT) => modalT('MainOperatorContent.createGroup'),
        footer: null,
        content: (
          <BatchAddNewGroup
            initialValues={{
              groupName: '',
              tabIds: [item.id],
            }}
            allGroup={collectGroupsWithChildren(cloneDeep(subPage))}
            tabs={collectLeafNodes(cloneDeep(subPage))}
            onFinish={(v) => {
              onBatchNewGroup(item, v, () => {
                m.destroy()
              })
            }}
            onCancel={() => {
              m.destroy()
            }}
          ></BatchAddNewGroup>
        ),
      })
    })
    /**将页面添加到新建组 批量*/
    const onBatchNewGroup = useMemoizedFn(
      (item: MultipleNodeInfo, batchAddInfo: BatchAddNewGroupFormItem, finish: () => void) => {
        let newSubPage: MultipleNodeInfo[] = cloneDeep(subPage)
        const addNewGroupTabsIds = batchAddInfo.tabIds
        // 判断是将标签加入已经存在的组，往原来的组塞数据
        if (batchAddInfo.groupId) {
          newSubPage = filterTabByIds(cloneDeep(subPage), addNewGroupTabsIds)
          const { current } = getPageItemById(cloneDeep(subPage), batchAddInfo.groupId)
          const groupChildren = collectLeafNodes(cloneDeep(subPage))
            .filter((i) => addNewGroupTabsIds.includes(i.id))
            .map((i: MultipleNodeInfo) => ({ ...i, groupId: batchAddInfo.groupId }))
          if (current.groupChildren) {
            const mergedMap = new Map()
            current.groupChildren.forEach((item) => {
              mergedMap.set(item.id, item)
            })
            groupChildren.forEach((item) => {
              mergedMap.set(item.id, item)
            })
            const mergedArray = Array.from(mergedMap.values())

            if (newSubPage.length === 0) {
              newSubPage.push({
                ...current,
                groupChildren: mergedArray,
              })
            } else {
              const { index } = getPageItemById(newSubPage, batchAddInfo.groupId)
              if (index !== -1) {
                newSubPage.splice(index, 1, {
                  ...current,
                  groupChildren: mergedArray,
                })
              } else {
                newSubPage.push({
                  ...current,
                  groupChildren: mergedArray,
                })
              }
            }
          }

          if (selectSubMenu.id === item.id) {
            setSelectSubMenu({ ...item, groupId: batchAddInfo.groupId })
          }

          onUpdateSorting(newSubPage, pageRouteKey)
        } else {
          const groupId = generateGroupId()
          const newGroup: MultipleNodeInfo = {
            id: groupId,
            groupId: '0',
            verbose: batchAddInfo.groupName,
            sortFieId: subPage.length,
            groupChildren: collectLeafNodes(cloneDeep(subPage))
              .filter((i) => addNewGroupTabsIds.includes(i.id))
              .map((i: MultipleNodeInfo) => ({ ...i, groupId })),
            expand: true,
            color: pickWebFuzzerGroupColor(subPage, theme),
          }

          if (selectSubMenu.id === item.id) {
            setSelectSubMenu({ ...item, groupId })
          }

          const { subIndex: oldSubIndex } = getPageItemById(subPage, item.id)
          if (oldSubIndex === -1) {
            newSubPage = filterTabByIds(
              cloneDeep(subPage),
              addNewGroupTabsIds.filter((id) => id !== item.id),
            )
          } else {
            newSubPage = filterTabByIds(cloneDeep(subPage), addNewGroupTabsIds)
          }

          if (newSubPage.length === 0 || !containsId(newSubPage, item.id)) {
            newSubPage.push(newGroup)
          } else {
            const { index, subIndex } = getPageItemById(newSubPage, item.id)
            if (subIndex === -1) {
              // 游离页面移动到新建组
              newSubPage.splice(index, 1, newGroup)
            } else {
              newSubPage.push(newGroup)
            }
          }

          onAddGroupsAndThenSort(newGroup, newSubPage, pageRouteKey)
        }

        if (pageItem.route === YakitRoute.HTTPFuzzer) {
          collectLeafNodes(cloneDeep(subPage))
            .filter((i) => addNewGroupTabsIds.includes(i.id))
            .forEach((i) => {
              if (batchAddInfo.groupId === '' || batchAddInfo.groupId !== i.groupId) {
                onUpdateFuzzerSequenceCacheData(i)
              }
            })
        }

        onUpdatePageCache([...newSubPage])
        finish()
      },
    )

    /**将页面添加到新建组 单个 */
    const onNewGroup = useMemoizedFn((item: MultipleNodeInfo) => {
      const { index, subIndex } = getPageItemById(subPage, item.id)
      const groupLength = getGroupLength(subPage)
      const groupId = generateGroupId()
      const newGroup: MultipleNodeInfo = {
        id: groupId,
        groupId: '0',
        verbose: `未命名[${groupLength}]`,
        sortFieId: subPage.length,
        groupChildren: [{ ...item, groupId }],
        expand: true,
        color: pickWebFuzzerGroupColor(subPage, theme),
      }
      if (selectSubMenu.id === item.id) {
        setSelectSubMenu({ ...item, groupId })
      }

      if (subIndex === -1) {
        // 游离页面移动到新建组
        subPage.splice(index, 1, newGroup)
      } else {
        // 组A移动到新建组
        const groupChildren = subPage[index].groupChildren || []
        if (groupChildren.length > 0) {
          groupChildren.splice(subIndex, 1)
          subPage[index] = {
            ...subPage[index],
            groupChildren: [...groupChildren],
          }
        }

        if (groupChildren.length === 0) {
          subPage.splice(index, 1, newGroup)
        } else {
          subPage.splice(index + 1, 0, newGroup)
        }
      }
      if (pageItem.route === YakitRoute.HTTPFuzzer) {
        onUpdateFuzzerSequenceCacheData(item)
      }
      onAddGroupsAndThenSort(newGroup, subPage, pageRouteKey)
      onUpdatePageCache([...subPage])
    })
    /**将标签页移动到组 */
    const onAddToGroup = useMemoizedFn((item: MultipleNodeInfo, key: string) => {
      const { index, subIndex } = getPageItemById(subPage, item.id)
      const { index: gIndex, current: currentGroup } = getPageItemById(subPage, key)

      if (subIndex === -1) {
        //游离页面移动到组内
        // subPage[gIndex].groupChildren?.push({ ...item, groupId: subPage[gIndex].id })
        subPage[gIndex] = {
          ...subPage[gIndex],
          groupChildren: [...(subPage[gIndex].groupChildren || []), { ...item, groupId: subPage[gIndex].id }],
        }
        subPage.splice(index, 1)
      } else {
        // 组A移动到组B
        const groupChildren = subPage[index].groupChildren || []
        if (groupChildren.length > 0) {
          groupChildren.splice(subIndex, 1)
          subPage[index] = {
            ...subPage[index],
            groupChildren: [...groupChildren],
          }
        }
        subPage[gIndex] = {
          ...subPage[gIndex],
          groupChildren: [...(subPage[gIndex].groupChildren || []), { ...item, groupId: subPage[gIndex].id }],
        }
        // subPage[gIndex].groupChildren?.push({ ...item, groupId: subPage[gIndex].id })
        if (groupChildren.length === 0) subPage.splice(index, 1)
      }
      if (selectSubMenu.id === item.id) {
        setSelectSubMenu({ ...item, groupId: currentGroup.id })
      }

      onUpdatePageCache([...subPage])
      if (pageItem.route === YakitRoute.HTTPFuzzer) {
        onUpdateFuzzerSequenceCacheData(item)
      }
      onUpdateSorting(subPage, pageRouteKey)
    })
    /**从组中移出 */
    const onRemoveFromGroup = useMemoizedFn((item: MultipleNodeInfo) => {
      const { index, subIndex } = getPageItemById(subPage, item.id)
      if (subIndex === -1) return
      const groupChildren = subPage[index].groupChildren || []
      if (groupChildren.length > 0) {
        groupChildren.splice(subIndex, 1)
        subPage[index] = {
          ...subPage[index],
          groupChildren: [...groupChildren],
        }
      }
      const newGroup: MultipleNodeInfo = {
        ...item,
        groupId: '0',
        groupChildren: [],
        expand: undefined,
        color: undefined,
      }
      if (selectSubMenu.id === item.id) {
        setSelectSubMenu({ ...newGroup })
      }
      if (groupChildren.length === 0) {
        subPage.splice(index, 1, newGroup)
      } else {
        subPage.splice(index + 1, 0, newGroup)
      }
      onUpdatePageCache([...subPage])
      if (pageItem.route === YakitRoute.HTTPFuzzer) {
        onUpdateFuzzerSequenceCacheData(item)
      }
      onUpdateSorting(subPage, pageRouteKey)
    })
    /**更新全局变量中得序列缓存数据 */
    const onUpdateFuzzerSequenceCacheData = useMemoizedFn((item: MultipleNodeInfo) => {
      const sequenceCache = queryFuzzerSequenceCacheDataByGroupId(item.groupId).filter((ele) => ele.pageId !== item.id)
      if (sequenceCache.length > 0) {
        updateFuzzerSequenceCacheData(item.groupId, sequenceCache)
      } else {
        removeFuzzerSequenceCacheData(item.groupId)
      }
    })

    /**关闭当前标签页 */
    const onRemove = useMemoizedFn((item: MultipleNodeInfo) => {
      onRemoveSubPage(item)
    })
    /**二级游离页面/未分组的页面 关闭其他标签页 */
    const onRemoveOther = useMemoizedFn((item: MultipleNodeInfo) => {
      const { index, subIndex } = getPageItemById(subPage, item.id)
      if (subIndex === -1) {
        // 游离页面的关闭其他tabs
        const m = YakitModalConfirm({
          width: 420,
          type: 'white',
          onCancelText: (modalT) => modalT('YakitButton.cancel'),
          onOkText: (modalT) => modalT('MainOperatorContent.closeOther'),
          icon: <ExclamationCircleOutlined />,
          onOk: () => {
            const newSubPage: MultipleNodeInfo[] = [item]
            onSetSelectSubMenu(item)
            onUpdatePageCache(newSubPage)
            const current: PageNodeItemProps | undefined = queryPagesDataById(pageRouteKey, item.id)
            if (current) {
              const pages: PageProps = {
                ...cloneDeep(defPage),
                pageList: [{ ...current, sortFieId: 1 }],
                routeKey: pageRouteKey,
              }
              setPagesData(pageRouteKey, pages)
            }
            if (pageItem.route === YakitRoute.HTTPFuzzer) {
              if (item.groupId === '0') {
                clearFuzzerSequence()
              }
            }
            m.destroy()
          },
          // onCancel: () => {
          //     m.destroy()
          // },
          content: (modalT) => modalT('MainOperatorContent.keepCurrentCloseOthersInGroup'),
        })
      } else {
        // 关闭组内的其他tabs
        const m = YakitModalConfirm({
          width: 420,
          type: 'white',
          onCancelText: (modalT) => modalT('YakitButton.cancel'),
          onOkText: (modalT) => modalT('MainOperatorContent.closeOtherInGroup'),
          icon: <ExclamationCircleOutlined />,
          onOk: () => {
            const groupItem = subPage[index]
            subPage[index].groupChildren = [item]
            onSetSelectSubMenu(item)
            onUpdatePageCache(subPage)
            //更新fuzzer缓存
            const current: PageNodeItemProps | undefined = queryPagesDataById(pageRouteKey, item.id)
            if (current) {
              const groupList = [{ ...current, sortFieId: 1 }]
              setPageNodeInfoByPageGroupId(pageRouteKey, item.groupId, groupList)
            }
            if (pageItem.route === YakitRoute.HTTPFuzzer) {
              // 移出序列中该组的其他数据
              removeGroupOther(groupItem.id, item.id)
            }
            m.destroy()
          },
          // onCancel: () => {
          //     m.destroy()
          // },
          content: (modalT) => modalT('MainOperatorContent.keepCurrentCloseOthersInGroup'),
        })
      }
    })

    const onGroupRightClickOperation = useMemoizedFn((event: React.MouseEvent, indexSub: number) => {
      const currentGroup: MultipleNodeInfo = subPage[indexSub]
      const m = showByRightContext(
        <GroupRightClickShowContent
          groupItem={currentGroup}
          onUpdateGroup={(group) => {
            onUpdateGroup(group)
          }}
          onOperateGroup={(key, group) => {
            switch (key) {
              case 'cancelGroup':
                onCancelGroup(group)
                break
              case 'closeGroup':
                onCloseGroupConfirm(group)
                break
              case 'closeOtherTabs':
                onCloseOtherTabs(group)
                break
              case 'editGroup':
                onEditGroup(group)
                break

              default:
                break
            }
            m.destroy()
          }}
        />,
        event.clientX,
        event.clientY,
        true,
      )
    })
    /**编辑组合 */
    const onEditGroup = useMemoizedFn((group: MultipleNodeInfo) => {
      const groupChildren = (group.groupChildren || []).map((ele) => ({
        ...ele,
        pageParams: undefined,
      }))
      const m = showYakitModal({
        title: '编辑组',
        footer: null,
        content: (
          <BatchEditGroup
            groupName={group.verbose}
            groupChildren={groupChildren}
            tabList={collectLeafNodes(subPage)}
            onFinish={(l) =>
              onEditGroupSave(group, l, () => {
                m.destroy()
              })
            }
            onCancel={() => {
              m.destroy()
            }}
          ></BatchEditGroup>
        ),
      })
    })

    const onEditGroupSave = useMemoizedFn((group: MultipleNodeInfo, list: MultipleNodeInfo[], callback: () => void) => {
      const { index } = getPageItemById(subPage, group.id)
      if (index === -1) return
      let newSubPage: MultipleNodeInfo[] = []
      if (list.length === 0) {
        // 清空该组,页面游离
        newSubPage = subPage.filter((ele) => ele.id !== group.id)
        newSubPage.splice(index, 0, ...(group.groupChildren || []))
      } else {
        const ids = list.map((ele) => ele.id)
        const length = subPage.length
        for (let i = 0; i < length; i++) {
          let current: MultipleNodeInfo = subPage[i]
          if (current.id === group.id) {
            current = {
              ...current,
              groupChildren: list,
            }
            const deletedItems = getDeletedItems(group.groupChildren || [], list).reverse()
            newSubPage.push(current)
            newSubPage.splice(newSubPage.length, 0, ...(deletedItems || []))
            continue
          }
          if (ids.includes(current.id)) continue
          let groupChildren: MultipleNodeInfo[] = []
          const childrenLength = current.groupChildren?.length || 0
          if (childrenLength) {
            groupChildren = current.groupChildren?.filter((ele) => !ids.includes(ele.id)) || []
          }

          if (childrenLength && groupChildren.length === 0) continue
          current.groupChildren = groupChildren
          newSubPage.push(current)
        }
      }
      onUpdatePageCache(newSubPage)
      onUpdateSorting(newSubPage, pageRouteKey)
      callback()
    })
    /**@description 取消组/将组内的页面变成游离的状态 */
    const onCancelGroup = useMemoizedFn((groupItem: MultipleNodeInfo) => {
      const index = subPage.findIndex((ele) => ele.id === groupItem.id)
      if (index === -1) return

      const current = subPage[index]
      const groupChildrenList = (current.groupChildren || []).map((g, gIndex) => {
        return {
          ...g,
          groupId: '0',
        }
      })
      subPage.splice(index, 1, ...groupChildrenList)
      onUpdatePageCache([...subPage])
      if (pageItem.route === YakitRoute.HTTPFuzzer) {
        removeFuzzerSequenceList({
          groupId: current.id,
        })
      }
      onUpdateSorting(subPage, pageRouteKey)
    })
    /**先添加新组，再onUpdateSorting */
    const onAddGroupsAndThenSort = useMemoizedFn(
      (newGroup: MultipleNodeInfo, subPage: MultipleNodeInfo[], currentRouteKey: string) => {
        // 先添加新组，再onUpdateSorting
        const newPageGroupNode: PageNodeItemProps = {
          id: `${randomString(8)}-${newGroup.sortFieId}`,
          routeKey: currentRouteKey,
          pageGroupId: '0',
          pageId: newGroup.id,
          pageName: newGroup.verbose,
          pageParamsInfo: {},
          sortFieId: newGroup.sortFieId,
          expand: newGroup.expand,
          color: newGroup.color,
        }
        // 已存在同 id 分组时只更新元数据，避免重复分组节点落进 pageList
        const existingGroupNode = queryPagesDataById(currentRouteKey, newGroup.id)
        if (existingGroupNode) {
          updatePagesDataCacheById(currentRouteKey, {
            ...existingGroupNode,
            pageName: newGroup.verbose,
            pageGroupId: '0',
            sortFieId: newGroup.sortFieId,
            expand: newGroup.expand,
            color: newGroup.color,
          })
        } else {
          addPagesDataCache(currentRouteKey, newPageGroupNode)
        }
        onUpdateSorting(subPage, currentRouteKey)
      },
    )
    /**更新排序和组内的页面所属组id 所有二级菜单的排序 */
    const onUpdateSorting = useMemoizedFn((subPage: MultipleNodeInfo[], currentRouteKey: string) => {
      const pageList: PageNodeItemProps[] = []
      subPage.forEach((ele, index) => {
        if (ele.groupChildren && ele.groupChildren.length > 0) {
          ele.groupChildren.forEach((childrenItem, subIndex) => {
            const currentChildrenItem: PageNodeItemProps | undefined = queryPagesDataById(
              currentRouteKey,
              childrenItem.id,
            )
            if (currentChildrenItem)
              pageList.push({ ...currentChildrenItem, pageGroupId: ele.id, sortFieId: subIndex + 1 })
          })
        }
        const current: PageNodeItemProps | undefined = queryPagesDataById(currentRouteKey, ele.id)
        if (current) {
          pageList.push({ ...current, pageGroupId: '0', sortFieId: index + 1 })
        }
      })
      // 仅替换 pageList，保留 currentSelectPageId 等现有元数据；用 defPage 重建会清空选中页，导致后台推送刷新后回退到首个标签
      const pages: PageProps = {
        ...cloneDeep(usePageInfo.getState().pages.get(currentRouteKey) || defPage),
        // pageCache 若残留重复 id，按 pageId 回查会重复挂同一条，这里统一去重
        pageList: dedupePageNodesByPageId(pageList),
        routeKey: currentRouteKey,
      }
      setPagesData(currentRouteKey, pages)
    })
    /**@description 关闭组/删除组包括组里的页面,有一个弹窗不再提示的功能 */
    const onCloseGroupConfirm = useMemoizedFn((groupItem: MultipleNodeInfo) => {
      if (closeGroupTipRef.current) {
        const m = YakitModalConfirm({
          width: 420,
          type: 'white',
          onCancelText: (modalT) => modalT('YakitButton.cancel'),
          onOkText: (modalT) => modalT('MainOperatorContent.closeGroup'),
          icon: <ExclamationCircleOutlined />,
          onOk: () => {
            getIsCloseGroupTip()
            onCloseGroup(groupItem)
            m.destroy()
          },
          // onCancel: () => {
          //     m.destroy()
          // },
          content: <CloseGroupContent />,
        })
      } else {
        onCloseGroup(groupItem)
      }
    })
    /**关闭组 组的右键事件 */
    const onCloseGroup = useMemoizedFn((groupItem: MultipleNodeInfo) => {
      const index = subPage.findIndex((ele) => ele.id === groupItem.id)
      if (index === -1) return
      onUpdateSelectSubPage(groupItem)
      subPage.splice(index, 1)
      onUpdatePageCache([...subPage])
      onUpdateSorting(subPage, pageRouteKey)
      if (pageItem.route === YakitRoute.HTTPFuzzer) {
        removeFuzzerSequenceList({
          groupId: groupItem.id,
        })
      }
    })
    /**@description 组的右键事件 关闭其他标签页 */
    const onCloseOtherTabs = useMemoizedFn((groupItem: MultipleNodeInfo) => {
      const m = YakitModalConfirm({
        width: 420,
        type: 'white',
        onCancelText: (modalT) => modalT('YakitButton.cancel'),
        onOkText: (modalT) => modalT('MainOperatorContent.closeOther'),
        icon: <ExclamationCircleOutlined />,
        onOk: () => {
          const newPage = [{ ...groupItem }]
          onSetSelectSubMenu(groupItem)
          onUpdatePageCache(newPage)
          const currentGroupList: PageNodeItemProps[] = getPagesDataByGroupId(pageRouteKey, groupItem.id)
          const currentGroupItem: PageNodeItemProps | undefined = queryPagesDataById(pageRouteKey, groupItem.id)

          if (currentGroupList && currentGroupItem) {
            const newPageList = currentGroupList.map((ele, index) => ({ ...ele, sortFieId: index + 1 }))
            const pageNodeInfo: PageProps = {
              ...cloneDeep(defPage),
              pageList: [...newPageList, { ...currentGroupItem, sortFieId: 1 }],
              routeKey: pageRouteKey,
              singleNode: false,
            }
            setPagesData(pageRouteKey, pageNodeInfo)
          }
          if (pageItem.route === YakitRoute.HTTPFuzzer) {
            if (groupItem.id !== '0') {
              onlySaveFuzzerSequenceCacheDataIncomingGroupId(groupItem.id)
            }
          }
          m.destroy()
        },
        // onCancel: () => {
        //     m.destroy()
        // },
        content: (modalT) => modalT('MainOperatorContent.keepCurrentGroupCloseOthers'),
      })
    })
    /**
     * @description 组的右键事件 收起和展开事件
     */
    const onUnfoldAndCollapse = useMemoizedFn((item: MultipleNodeInfo) => {
      const newItem = { ...item }
      newItem.expand = !newItem.expand
      onUpdateGroup(newItem)
      setTimeout(() => {
        const number = (newItem.groupChildren || []).findIndex((ele) => ele.id === selectSubMenu.id)
        if (number !== -1 && !newItem.expand) {
          const total = getSubPageTotal(subPage)
          // 关闭时, 选中的item在该组内时,将选中的item变为后面可以选中的item
          const { index } = getPageItemById(subPage, newItem.id)
          const sLength = subPage.length
          const initIndex = total >= secondaryTabsNumRef.current ? index - 1 : index + 1
          // 因为限制secondaryTabsNumRef.current个，如果该组为最后一个，就选中上一个可选item
          for (
            let i = initIndex;
            total >= secondaryTabsNumRef.current ? i > 0 : i < sLength + 1;
            total >= secondaryTabsNumRef.current ? i-- : i++
          ) {
            const element: MultipleNodeInfo | undefined = subPage[i]
            if (!element) {
              // element不存在时,新建一个tab选中
              onAddSubPage()
              break
            }
            if (element.expand && element.groupChildren && element.groupChildren.length > 0) {
              //下一个为组时,选中组内的第一个
              onSetSelectSubMenu(element.groupChildren[0])
              break
            }
            if (element && element.groupChildren?.length === 0) {
              // 下一个为游离的tab页面时,选中该tab
              onSetSelectSubMenu(element)
              break
            }
          }
        }
        onScrollTabMenu()
      }, 300)
    })
    /**
     * @description 更新组
     */
    const onUpdateGroup = useMemoizedFn((groupItem: MultipleNodeInfo) => {
      const index = subPage.findIndex((ele) => ele.id === groupItem.id)
      if (index === -1) return
      subPage[index] = { ...groupItem }
      onUpdatePageCache([...subPage])
      const currentGroup: PageNodeItemProps | undefined = queryPagesDataById(pageRouteKey, groupItem.id)
      if (currentGroup) {
        const newCurrentGroup = {
          ...currentGroup,
          color: groupItem.color,
          expand: groupItem.expand,
          pageName: groupItem.verbose,
        }
        updatePagesDataCacheById(pageRouteKey, newCurrentGroup)
        emiter.emit('secondMenuTabDataChange', '')
      }
    })
    const onDragStart = useMemoizedFn((result: DragStart, provided: ResponderProvided) => {
      if (!result.source) return
      const { index, subIndex } = getPageItemById(subPage, result.draggableId)
      if (index === -1) return

      if (subIndex === -1) {
        // 拖动的不是组内的item
        const groupChildrenList = subPage[index].groupChildren || []
        if (groupChildrenList.length > 0) {
          //拖拽的是组
          setIsCombineEnabled(false)
          return
        }
      }
    })
    const onBeforeCapture = useMemoizedFn((result: BeforeCapture) => {
      const { index, subIndex } = getPageItemById(subPage, result.draggableId)
      if (index === -1) return
      // subIndex === -1 没有在组内
      if (subIndex === -1) {
        const groupChildrenList = subPage[index].groupChildren || []
        if (groupChildrenList.length > 0) {
          //如果拖拽的是一个组,则应该只能排序,不能组合
          // setDropType(droppable)
          // setSubDropType(droppableGroup)
          return
        } else {
          //如果拖拽的是一个item,可以排序也可以组合
          setDropType(droppableGroup)
          setSubDropType(droppableGroup)
        }
      } else {
        setDropType(droppableGroup)
        setSubDropType(droppableGroup)
      }
    })
    const onScrollTabMenu = useThrottleFn(
      () => {
        if (tabMenuSubRef.current) {
          const { scrollWidth, scrollLeft, clientWidth } = tabMenuSubRef.current
          const scrollRight = scrollWidth - scrollLeft - clientWidth
          setScroll({
            ...scroll,
            scrollLeft: scrollLeft,
            scrollRight: scrollRight,
          })
        }
      },
      { wait: 200 },
    ).run
    const selectMenuGroupId = useMemo(() => {
      return selectSubMenu.groupId
    }, [selectSubMenu.groupId])
    const onRetract = useMemoizedFn(() => {
      setIsExpand(false)
      setTimeout(() => {
        // 组的key绑定的groupId，id只会在页面的节点上
        const data = `[data-rfd-draggable-id="${selectSubMenu.id}"]`
        const selectElement = document.querySelector(data)
        const position = selectElement?.getClientRects().length ? selectElement?.getClientRects()[0] : null
        if (position) {
          tabMenuSubRef.current.scrollLeft = position.left - 60
        }
      }, 20)
    })
    const onExpand = useMemoizedFn(() => {
      const newSubPage = subPage.map((ele) => (getWebFuzzerNodeKind(ele) === 'group' ? { ...ele, expand: true } : ele))
      onUpdatePageCache(newSubPage)
      updateGroupExpandOrRetract(pageRouteKey, true)
      setTimeout(() => {
        setIsExpand(true)
      }, 20)
    })
    /**当滚动条出现的时候才显示展开收起icon */
    const isShowExpandIcon = useCreation(() => {
      return scroll.scrollLeft > 0 || scroll.scrollRight > 0
    }, [scroll.scrollLeft, scroll.scrollRight])
    const isWebFuzzerRoute = useCreation(() => {
      return pageItem.route === YakitRoute.HTTPFuzzer
    }, [pageItem.route])

    const onExpandGroupByPageId = useMemoizedFn((pageId: string) => {
      jumpToSubTab({ pageId, subPage, onUpdateGroup })
    })

    useEffect(() => {
      registerSubTabPageHandlers(pageRouteKey, {
        onCloseCurrentPage,
        onUpdateSubMenuNameFormPage,
        onUpdateSecondaryTabsNum,
        onCloseSubPageByInfo: onCloseSubPageByInfoFun,
        onExpandGroupByPageId,
      })
      return () =>
        unregisterSubTabPageHandlers(pageRouteKey, [
          'onCloseCurrentPage',
          'onUpdateSubMenuNameFormPage',
          'onUpdateSecondaryTabsNum',
          'onCloseSubPageByInfo',
          'onExpandGroupByPageId',
        ])
    }, [pageRouteKey])

    return (
      <DragDropContext
        onDragEnd={onSubMenuDragEnd}
        onDragUpdate={onDragUpdate}
        onDragStart={onDragStart}
        onBeforeCapture={onBeforeCapture}
      >
        <Droppable
          droppableId="droppable2"
          direction="horizontal"
          isCombineEnabled={isCombineEnabled}
          type={dropType}
          // isCombineEnabled={true}
          // type='droppable'
        >
          {(provided, snapshot) => {
            return (
              <div className={styles['tab-menu-sub-body']}>
                <div
                  className={classNames(styles['outline-chevron-double-left'], {
                    [styles['outline-chevron-double-display-none']]: scroll.scrollLeft <= 0 || isExpand,
                  })}
                  ref={scrollLeftIconRef}
                >
                  <ChevronDoubleLeftOutlined color="currentColor" />
                </div>
                <div
                  className={classNames(styles['tab-menu-sub'], {
                    [styles['tab-menu-sub-width']]: pageItem.hideAdd === true,
                    [styles['tab-menu-sub-maxWidth-64']]: isWebFuzzerRoute || (isShowExpandIcon && !isWebFuzzerRoute), // WF页面或(非WF页面展开图标)使用64占位最大宽度
                    [styles['tab-menu-sub-maxWidth-96']]: isShowExpandIcon && isWebFuzzerRoute, // WF页面二级菜单展开后占位最大宽度
                    [styles['tab-menu-sub-expand']]: isExpand,
                  })}
                  id={`tab-menu-sub-${pageItem.route}`}
                  data-testid={isWebFuzzerRoute ? 'web-fuzzer-tab-list' : undefined}
                  ref={provided.innerRef}
                  onScroll={onScrollTabMenu}
                >
                  {subPage.map((item, indexSub) => {
                    if (item.groupChildren && item.groupChildren.length > 0) {
                      return (
                        <React.Fragment key={item.id}>
                          <SubTabGroupItem
                            subPageLen={subPage.length}
                            groupChildrenLen={item.groupChildren.length}
                            softMode={softMode}
                            subPage={subPage}
                            subItem={item}
                            index={indexSub}
                            selectMenuGroupId={selectMenuGroupId}
                            selectSubMenu={selectSubMenu}
                            setSelectSubMenu={setSelectSubMenu}
                            onRemoveSub={onRemoveSubPage}
                            onContextMenu={onRightClickOperation}
                            onShowRenameModal={onShowRenameModal}
                            onUnfoldAndCollapse={onUnfoldAndCollapse}
                            onGroupContextMenu={onGroupRightClickOperation}
                            dropType={subDropType}
                            isDragDisabled={isExpand}
                            pageRouteKey={pageRouteKey}
                          />
                        </React.Fragment>
                      )
                    }
                    const isCombine = combineIds.findIndex((ele) => ele === item.id) !== -1
                    return (
                      <React.Fragment key={item.id}>
                        <SubTabItem
                          subPageLen={subPage.length}
                          groupChildrenLen={0}
                          softMode={softMode}
                          subItem={item}
                          index={indexSub}
                          selectSubMenu={selectSubMenu}
                          setSelectSubMenu={setSelectSubMenu}
                          onRemoveSub={onRemoveSubPage}
                          onContextMenu={onRightClickOperation}
                          onShowRenameModal={onShowRenameModal}
                          combineColor={isCombine ? combineColorRef.current : ''}
                          isDragDisabled={isExpand}
                          pageRouteKey={pageRouteKey}
                        />
                      </React.Fragment>
                    )
                  })}
                  {provided.placeholder}
                </div>
                <div
                  className={classNames(styles['outline-chevron-double-right'], {
                    [styles['outline-chevron-double-display-none']]: scroll.scrollRight <= 0 || isExpand,
                    [styles['outline-chevron-double-right-wf']]: isWebFuzzerRoute,
                  })}
                  ref={scrollRightIconRef}
                >
                  <ChevronDoubleRightOutlined color="currentColor" />
                </div>
                <div
                  className={classNames(styles['extra-operate'], {
                    [styles['extra-operate-expand']]: isExpand,
                  })}
                >
                  {isExpand ? (
                    <SortAscendingOutlined
                      className={styles['extra-operate-icon']}
                      onClick={onRetract}
                      color="currentColor"
                    />
                  ) : (
                    isShowExpandIcon && (
                      <SortDescendingOutlined
                        className={styles['extra-operate-icon']}
                        onClick={onExpand}
                        color="currentColor"
                      />
                    )
                  )}
                  {isWebFuzzerRoute && (
                    <Tooltip
                      title={t('MainOperatorContent.save_webfuzzer_history')}
                      placement={isExpand ? 'left' : 'top'}
                    >
                      <StorageOutlined
                        className={styles['extra-operate-icon']}
                        onClick={() => onSaveHistory(pageRouteKey)}
                        color="currentColor"
                      />
                    </Tooltip>
                  )}

                  {pageItem.hideAdd !== true && (
                    <PlusOutlined
                      className={styles['extra-operate-icon']}
                      onClick={() => onAddSubPage()}
                      color="currentColor"
                    />
                  )}
                </div>
              </div>
            )
          }}
        </Droppable>
      </DragDropContext>
    )
  }),
)

export interface SimpleTabInterface {
  tabId: string
  status: ExpandAndRetractExcessiveState
}

const SubTabItem: React.FC<SubTabItemProps> = React.memo((props) => {
  const {
    subPageLen,
    groupChildrenLen,
    softMode,
    subItem,
    isDragDisabled,
    index,
    selectSubMenu,
    setSelectSubMenu,
    onRemoveSub,
    onContextMenu,
    onShowRenameModal,
    combineColor,
    pageRouteKey,
  } = props
  const isActive = useMemo(() => subItem.id === selectSubMenu?.id, [subItem, selectSubMenu])
  const combineColorStyle = useWebFuzzerGroupColorStyle(combineColor)
  const [tabStatus, setTabStatus] = useState<ExpandAndRetractExcessiveState>()
  useEffect(() => {
    emiter.on('simpleDetectTabEvent', onSimpleDetectTabEvent)
    return () => {
      emiter.off('simpleDetectTabEvent', onSimpleDetectTabEvent)
    }
  }, [])
  // 修改颜色
  const onSimpleDetectTabEvent = useMemoizedFn((v) => {
    const obj: SimpleTabInterface = JSONParseLog(v, { page: 'MainOperatorContent', fun: 'onSimpleDetectTabEvent' })
    if (obj.tabId === subItem.id) {
      setTabStatus(obj.status)
    }
  })

  const unShowRemove = useMemo(() => {
    if (getDefaultFixedTabsNoSinglPageRoute(softMode).includes(pageRouteKey as YakitRoute)) {
      if (subPageLen === 1) {
        if (groupChildrenLen === 0) {
          return index === 0
        } else {
          return groupChildrenLen === 1
        }
      } else {
        return false
      }
    } else {
      return false
    }
  }, [subPageLen, softMode, pageRouteKey, index, groupChildrenLen])

  return (
    <Draggable key={subItem.id} draggableId={subItem.id} index={index} isDragDisabled={isDragDisabled}>
      {(provided, snapshot) => {
        const itemStyle = getItemStyle(snapshot.isDragging, provided.draggableProps.style)
        return (
          <div
            ref={provided.innerRef}
            {...provided.draggableProps}
            {...provided.dragHandleProps}
            data-testid={pageRouteKey === YakitRoute.HTTPFuzzer ? 'web-fuzzer-tab' : undefined}
            data-page-id={pageRouteKey === YakitRoute.HTTPFuzzer ? subItem.id : undefined}
            data-group-id={pageRouteKey === YakitRoute.HTTPFuzzer ? subItem.groupId : undefined}
            data-tab-name={pageRouteKey === YakitRoute.HTTPFuzzer ? subItem.verbose : undefined}
            data-active={pageRouteKey === YakitRoute.HTTPFuzzer ? String(isActive) : undefined}
            data-sort={pageRouteKey === YakitRoute.HTTPFuzzer ? subItem.sortFieId : undefined}
            style={{
              ...itemStyle,
              ...combineColorStyle,
            }}
            className={classNames(styles['tab-menu-sub-item'], {
              [styles['tab-menu-sub-item-active']]: isActive,
              [styles['tab-menu-sub-item-dragging']]: snapshot.isDragging,
              [styles['tab-menu-sub-item-combine-custom-color']]: !!combineColor,
              [styles[`tab-menu-sub-item-${tabStatus}`]]: !!tabStatus,
              [styles[`tab-menu-sub-item-disable-drag`]]: !!isDragDisabled,
            })}
            onClick={() => {
              setSelectSubMenu({ ...subItem })
            }}
            onContextMenu={(e) => onContextMenu(e, subItem)}
            onDoubleClick={() => onShowRenameModal(subItem)}
          >
            {(isActive || snapshot.isDragging) && (
              <div
                className={classNames({
                  [styles['tab-menu-sub-item-line']]: isActive || !!combineColor,
                })}
              />
            )}
            <Tooltip
              title={subItem.verbose || ''}
              classNames={{ root: styles['toolTip-overlay'] }}
              destroyOnHidden={true}
              placement="top"
            >
              <div className={styles['tab-menu-item-verbose-wrapper']}>
                <div className={styles['tab-menu-item-verbose']}>
                  <span className="content-ellipsis">{subItem.verbose || ''}</span>
                </div>
                {!unShowRemove && (
                  <XSolid
                    size={12}
                    className={classNames(styles['remove-icon'], {
                      [styles['remove-show-icon']]: isActive,
                    })}
                    onClick={(e) => {
                      e.stopPropagation()
                      onRemoveSub(subItem)
                    }}
                  />
                )}
              </div>
            </Tooltip>
          </div>
        )
      }}
    </Draggable>
  )
})

const getGroupItemStyle = (snapshotGroup, draggableStyle) => {
  let transform: string = draggableStyle['transform'] || ''
  if (snapshotGroup.isDragging) {
    const index = transform.indexOf(',')
    if (index !== -1) transform = transform.substring(0, index) + ',0px)'
  }
  return {
    ...draggableStyle,
    // opacity: 1,
    transform,
  }
}
const cloneItemStyle = (draggableStyle) => {
  let transform: string = draggableStyle['transform'] || ''
  if (transform) {
    const index = transform.indexOf(',')
    if (index !== -1) transform = transform.substring(0, index) + ',0px)'
  }
  return {
    ...draggableStyle,
    transform,
  }
}
const SubTabGroupItem: React.FC<SubTabGroupItemProps> = React.memo((props) => {
  const {
    subPageLen,
    groupChildrenLen,
    softMode,
    subPage,
    subItem,
    index,
    selectSubMenu,
    setSelectSubMenu,
    onRemoveSub,
    onContextMenu,
    onShowRenameModal,
    onUnfoldAndCollapse,
    onGroupContextMenu,
    dropType,
    isDragDisabled,
    pageRouteKey,
  } = props
  const color = useMemo(() => subItem.color || 'purple', [subItem.color])
  const customColorStyle = useWebFuzzerGroupColorStyle(color)

  useEffect(() => {
    const element = document.getElementById(subItem.id)
    if (!element) return
    if (subItem.expand && (!element.style.width || element.style.width === '0px')) {
      element.style.width = `${subItem.childrenWidth}px`
    }
    setTimeout(() => {
      if (!element) return
      element.style.width = ''
    }, 200)
  }, [subItem.expand, subItem.groupChildren])
  const groupChildrenList = useMemo(() => {
    return subItem.groupChildren || []
  }, [subItem.groupChildren])
  const onGroupClick = useMemoizedFn((e) => {
    if (isDragDisabled) return
    const clickedElement = e.target as any
    // // 获取点击元素的下一个兄弟元素
    const nextSiblingElement = clickedElement.nextElementSibling
    if (nextSiblingElement) {
      const width = nextSiblingElement.clientWidth
      if (subItem.expand) {
        subItem.childrenWidth = width
        // 收
        nextSiblingElement.style = 'width:0px;'
      } else {
        // 展开
        nextSiblingElement.style = `width:${subItem.childrenWidth}px;`
      }
    }
    onUnfoldAndCollapse(subItem)
  })
  return (
    <Draggable key={subItem.id} draggableId={subItem.id} index={index} isDragDisabled={isDragDisabled}>
      {(providedGroup, snapshotGroup) => {
        const groupStyle = getGroupItemStyle(snapshotGroup, providedGroup.draggableProps.style)
        return (
          <div
            ref={providedGroup.innerRef}
            {...providedGroup.draggableProps}
            data-testid={pageRouteKey === YakitRoute.HTTPFuzzer ? 'web-fuzzer-tab-group' : undefined}
            data-page-id={pageRouteKey === YakitRoute.HTTPFuzzer ? subItem.id : undefined}
            data-group-name={pageRouteKey === YakitRoute.HTTPFuzzer ? subItem.verbose : undefined}
            data-expanded={pageRouteKey === YakitRoute.HTTPFuzzer ? String(!!subItem.expand) : undefined}
            data-group-color={pageRouteKey === YakitRoute.HTTPFuzzer ? color : undefined}
            data-sort={pageRouteKey === YakitRoute.HTTPFuzzer ? subItem.sortFieId : undefined}
            style={{ ...groupStyle, ...customColorStyle }}
            className={classNames(styles['tab-menu-sub-group'], styles['tab-menu-sub-group-hidden'], {
              [styles['tab-menu-sub-group-custom-color']]: !!subItem.expand,
              [styles[`tab-menu-sub-group-disable-drag`]]: isDragDisabled,
            })}
          >
            <div
              {...providedGroup.dragHandleProps}
              className={classNames(styles['tab-menu-sub-group-name'], styles['tab-menu-sub-group-name-custom-color'], {
                [styles['tab-menu-sub-group-name-retract']]: !subItem.expand,
              })}
              onClick={onGroupClick}
              onContextMenu={(e) => onGroupContextMenu(e, index)}
            >
              {subItem.verbose || ''}
              <div
                className={classNames(
                  styles['tab-menu-sub-group-number'],
                  styles['tab-menu-sub-group-number-custom-color'],
                )}
                style={{ display: subItem.expand ? 'none' : 'flex' }}
              >
                {subItem.groupChildren?.length || 0}
              </div>
            </div>
            <Droppable
              droppableId={subItem.id}
              direction="horizontal"
              isCombineEnabled={false}
              type={dropType}
              renderClone={(provided, snapshot, rubric) => {
                const cloneStyle = cloneItemStyle(provided.draggableProps.style)
                return (
                  <div
                    {...provided.draggableProps}
                    {...provided.dragHandleProps}
                    ref={provided.innerRef}
                    style={{ ...cloneStyle }}
                  >
                    <DroppableClone subPage={subPage} selectSubMenu={selectSubMenu} draggableId={rubric.draggableId} />
                  </div>
                )
              }}
            >
              {(provided, snapshot) => {
                return (
                  <div
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    className={classNames(
                      styles['tab-menu-sub-group-children'],
                      styles['tab-menu-sub-group-children-motion'],
                      {
                        [styles['tab-menu-sub-group-children-hidden']]: !subItem.expand,
                      },
                    )}
                    id={subItem.id}
                  >
                    {groupChildrenList.map((groupItem, index) => (
                      <React.Fragment key={groupItem.id}>
                        <SubTabItem
                          subPageLen={subPageLen}
                          groupChildrenLen={groupChildrenLen}
                          softMode={softMode}
                          subItem={groupItem}
                          index={index}
                          selectSubMenu={selectSubMenu}
                          setSelectSubMenu={setSelectSubMenu}
                          onRemoveSub={onRemoveSub}
                          onContextMenu={onContextMenu}
                          onShowRenameModal={onShowRenameModal}
                          combineColor={color}
                          isDragDisabled={isDragDisabled}
                          pageRouteKey={pageRouteKey}
                        />
                      </React.Fragment>
                    ))}
                    {provided.placeholder}
                  </div>
                )
              }}
            </Droppable>
          </div>
        )
      }}
    </Draggable>
  )
})

/**验证组名是否超过50个字符 */
const onVerifyGroupName = (val: string, t: TFunction) => {
  if (val.length > 50) {
    yakitNotify('error', t('MainOperatorContent.max50Chars'))
    return false
  }
  return true
}
const GroupRightClickShowContent: React.FC<GroupRightClickShowContentProps> = React.memo((props) => {
  const { groupItem, onOperateGroup, onUpdateGroup } = props
  const { t, i18nRefresh } = useI18nNamespaces(['layout'])
  const { theme } = useTheme()
  const [group, setGroup] = useState<MultipleNodeInfo>({ ...groupItem })
  const [name, setName] = useState<string>(group.verbose)
  useEffect(() => {
    setName(group.verbose)
  }, [group.verbose])
  const onUpdate = useMemoizedFn((text, value) => {
    group[text] = value
    setGroup({ ...group })
    onUpdateGroup({ ...group })
  })
  const customGroupColorStyle = useWebFuzzerGroupColorStyle(
    isCustomWebFuzzerGroupColor(group.color) ? group.color : undefined,
  )
  const fixedGroupColorStyles = useMemo(
    () => Object.fromEntries(webFuzzerGroupColorList.map((c) => [c, getWebFuzzerGroupColorStyle(c, theme)])),
    [theme],
  )
  const menu = useCreation(() => {
    return [
      {
        label: t('MainOperatorContent.cancelGroup'),
        key: 'cancelGroup',
      },
      {
        label: t('MainOperatorContent.closeGroup'),
        key: 'closeGroup',
      },
      {
        label: t('MainOperatorContent.closeOtherTabs'),
        key: 'closeOtherTabs',
      },
      {
        label: t('MainOperatorContent.editGroup'),
        key: 'editGroup',
      },
    ]
  }, [i18nRefresh])

  return (
    <div
      className={styles['group-right-click-show-content']}
      onClick={(e) => {
        e.stopPropagation()
      }}
    >
      <div className={styles['show-content-heard']}>
        <YakitInput
          value={name}
          onChange={(e) => {
            const { value } = e.target
            if (onVerifyGroupName(value, t)) {
              setName(value)
            }
          }}
          onPressEnter={() => {
            if (onVerifyGroupName(name, t)) {
              onUpdate('verbose', name)
            }
          }}
          onBlur={(e) => {
            const { value } = e.target
            if (onVerifyGroupName(value, t)) {
              onUpdate('verbose', value)
            }
          }}
        />
        <div className={classNames(styles['color-list'])}>
          {isCustomWebFuzzerGroupColor(group.color) && (
            <div
              className={styles['color-list-item']}
              style={{ backgroundColor: customGroupColorStyle['--web-fuzzer-group-color'] }}
              title={customGroupColorStyle['--web-fuzzer-group-color'] || group.color}
            >
              <CheckIcon
                className={styles['check-icon']}
                style={{ color: customGroupColorStyle['--web-fuzzer-group-contrast-color'] }}
              />
            </div>
          )}
          {webFuzzerGroupColorList.map((color) => {
            const colorStyle = fixedGroupColorStyles[color]
            return (
              <div
                className={styles['color-list-item']}
                style={{ backgroundColor: colorStyle['--web-fuzzer-group-color'] }}
                onClick={(e) => {
                  onUpdate('color', color)
                }}
                key={color}
              >
                {group.color === color && (
                  <CheckIcon
                    className={styles['check-icon']}
                    style={{ color: colorStyle['--web-fuzzer-group-contrast-color'] }}
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>
      <YakitMenu
        type="grey"
        width={232}
        data={menu}
        onClick={({ key }) => {
          onOperateGroup(key as OperateGroup, group)
        }}
      />
    </div>
  )
})

const CloseGroupContent: React.FC = React.memo(() => {
  const { t, i18n } = useI18nNamespaces(['layout', 'yakitUi'])
  const [tipChecked, setTipChecked] = useState<boolean>(false)
  const onChecked = useMemoizedFn((check: boolean) => {
    setTipChecked(check)
    setRemoteValue(Close_Group_Tip, `${!check}`)
  })
  return (
    <div className={styles['close-group-content']}>
      <div>{t('MainOperatorContent.closeGroupConfirm')}</div>
      <label className={styles['close-group-check']}>
        <YakitCheckbox checked={tipChecked} onChange={(e) => onChecked(e.target.checked)} />
        {t('YakitCheckbox.dontAskAgain')}
      </label>
    </div>
  )
})

const DroppableClone: React.FC<DroppableCloneProps> = React.memo((props) => {
  const { subPage, selectSubMenu, draggableId } = props
  const { current, index, subIndex } = getPageItemById(subPage, draggableId)
  const groupItem = subIndex >= 0 && index >= 0 ? subPage[index] : undefined
  const isActive = current.id === selectSubMenu?.id
  const customColorStyle = useWebFuzzerGroupColorStyle(groupItem?.color)
  return (
    <div
      style={customColorStyle}
      className={classNames(styles['tab-menu-sub-item'], {
        [styles['tab-menu-sub-item-active']]: isActive,
        [styles['tab-menu-sub-item-dragging']]: true,
        [styles['tab-menu-sub-item-combine-custom-color']]: !!groupItem?.color,
      })}
    >
      {isActive && (
        <div
          className={classNames({
            [styles['tab-menu-sub-item-line']]: isActive || !!groupItem?.color,
          })}
        />
      )}
      <div className={styles['tab-menu-item-verbose-wrapper']}>
        <div className={styles['tab-menu-item-verbose']}>
          <span className="content-ellipsis">{current.verbose || ''}</span>
        </div>
        <XSolid
          size={12}
          className={classNames(styles['remove-icon'], {
            [styles['remove-show-icon']]: isActive,
          })}
          onClick={(e) => {
            e.stopPropagation()
          }}
        />
      </div>
    </div>
  )
})

/**
 * @name 判断页面关闭时的确认弹框是方法还是配置对象
 */
const judgeDataIsFuncOrSettingForConfirm = async (
  data: SubscribeCloseType,
  showHint: (info: YakitSecondaryConfirmProps) => void,
  hiddenHint: () => void,
) => {
  if (typeof data === 'function') {
    const setting = await data()
    if (setting) {
      showHint(setting)
    } else {
      hiddenHint()
    }
  } else {
    showHint(data)
  }
}

// 多开页面的一级页面关闭的确认弹窗
const onModalSecondaryConfirm = (
  props?: YakitSecondaryConfirmProps,
  visibleRef?: React.MutableRefObject<boolean>,
  route?: YakitRoute,
) => {
  if (visibleRef) visibleRef.current = true
  const m = YakitModalConfirm({
    width: 420,
    type: 'white',
    onCancelText: '不保存',
    onOkText: '保存',
    keyboard: false,
    zIndex: 1010,
    onCloseX: () => {
      m.destroy()
    },
    footerStyle: { padding: '0 24px 24px' },
    footer: undefined,
    ...(props || {}),
    onOk: () => {
      if (visibleRef) {
        visibleRef.current = false
      }
      if (route) {
        keepSearchNameMapStore.removeKeepSearchRouteNameMap(route)
      }
      if (props?.onOk) {
        props.onOk(m)
      } else {
        m.destroy()
      }
    },
    onCancel: () => {
      if (visibleRef) {
        visibleRef.current = false
      }
      if (props?.onCancel) {
        props?.onCancel(m)
      } else {
        m.destroy()
      }
    },
    content: props?.content,
  })
  props?.getModal?.(m)
  return m
}
