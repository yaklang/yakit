import { defaultAdvancedConfigValue, defaultPostTemplate } from '@/defaultConstants/HTTPFuzzerPage'
import { YakitRoute } from '@/enums/yakitRoute'
import type { PageNodeItemProps, PageProps } from '@/store/pageInfo'
import type { FuzzerCacheDataProps } from '@/pages/fuzzer/fuzzerCacheData'
import type { MultipleNodeInfo } from './MainOperatorContentType'
import { dedupeCacheNodesById } from './cacheNodeDedupe'
import { getWebFuzzerNodeKind } from './webFuzzerNode'

/**
 * 服务端推送的 Web Fuzzer 节点。
 * pageParams 结构更松散，允许服务端只下发部分字段；
 * 工作区只支持一层分组；历史嵌套数据在恢复时展开。
 *
 * pageParams 语义约定：
 *  - null：服务端未提供，保留当前值（保持现状）；
 *  - undefined / 对象：与当前 pageParams 浅合并，空对象等价于无新增字段；
 *  - 见 mergeNode 实现。
 */
export type WebFuzzerPushNode = Omit<MultipleNodeInfo, 'pageParams' | 'groupChildren'> & {
  kind?: 'tab' | 'group'
  pageParams?: Record<string, any> | null
  groupChildren?: WebFuzzerPushNode[]
}

/** 将 update/delete 变更应用到 Web Fuzzer 标签树后返回的新状态。 */
export interface ApplyWebFuzzerTabMutationResult {
  multipleNode: MultipleNodeInfo[]
  page: PageProps
  selectedPageId: string
}

/** 判断节点是否为分组节点（约定 id 以 'group' 结尾）。 */
const isGroupNode = (node: Pick<WebFuzzerPushNode, 'id' | 'kind'>) => getWebFuzzerNodeKind(node) === 'group'

/** 返回推送中实际配置发生变化的标签 id；分组节点没有 HTTP Fuzzer 运行态。 */
export const getChangedWebFuzzerTabIds = (changedNodes: WebFuzzerPushNode[]) => [
  ...new Set(changedNodes.filter((node) => node?.id && !isGroupNode(node)).map((node) => node.id)),
]

/** 深度优先展开整棵树，得到扁平节点列表。 */
const flattenNodes = (nodes: WebFuzzerPushNode[]): WebFuzzerPushNode[] => {
  const result: WebFuzzerPushNode[] = []
  const visit = (node: WebFuzzerPushNode) => {
    const children = node.groupChildren || []
    result.push({ ...node, groupChildren: [] })
    children.forEach(visit)
  }
  nodes.forEach(visit)
  return result
}

/** 聚焦目标分组的首个成员或本次变更的首个标签；仅修改分组属性时优先保留组内选中项。 */
export const getWebFuzzerFocusPageId = (
  changedNodes: WebFuzzerPushNode[],
  currentNodes: MultipleNodeInfo[],
  selectedPageId = '',
): string => {
  const changedGroups = new Set(changedNodes.filter(isGroupNode).map((node) => node.id))
  const changedTabs = flattenNodes(changedNodes).filter((node) => !isGroupNode(node))
  // 成员替换的推送也包含被移出分组的标签，且后端数组可能按 ID 排序。
  const targetMembers = changedTabs
    .filter((node) => changedGroups.has(node.groupId))
    .sort((a, b) => a.sortFieId - b.sortFieId)
  if (targetMembers.length) return targetMembers[0].id
  if (changedTabs.length) return changedTabs[0].id

  // 仅修改分组属性且当前选中的正是该分组时保持分组选中，避免序列视图被切到普通标签
  if (changedGroups.has(selectedPageId)) return selectedPageId

  const members = flattenNodes(currentNodes as WebFuzzerPushNode[]).filter(
    (node) => !isGroupNode(node) && changedGroups.has(node.groupId),
  )
  return members.find((node) => node.id === selectedPageId)?.id || members[0]?.id || ''
}

/**
 * 从当前树中过滤出尚未存在的节点，用于 create 场景去重。
 * 当服务端推送 create 时，若本地已通过 live-cache 恢复部分节点，可避免重复创建。
 */
export const filterMissingWebFuzzerNodes = (currentNodes: MultipleNodeInfo[], incomingNodes: WebFuzzerPushNode[]) => {
  const currentIds = new Set(flattenNodes(currentNodes as WebFuzzerPushNode[]).map((node) => node.id))
  // 同一批次也可能带重复 id，先按 id 去重，避免重复创建
  return dedupeCacheNodesById(incomingNodes).filter((node) => !currentIds.has(node.id))
}

/**
 * 合并变更节点与当前节点。
 * 规则：
 *  - groupId 缺省回退到顶层 '0'；
 *  - pageParams 为 null 时保留当前参数（服务端未提供）；
 *  - pageParams 非 null 时浅合并，并强制写入 id/groupId 保证一致性；
 *  - groupChildren 置空，后续由 rebuildWebFuzzerTabTree 重新归组。
 */
const mergeNode = (current: WebFuzzerPushNode | undefined, changed: WebFuzzerPushNode): WebFuzzerPushNode => ({
  ...current,
  ...changed,
  groupId: changed.groupId || '0',
  pageParams:
    changed.pageParams === null
      ? current?.pageParams
      : {
          ...(current?.pageParams || {}),
          ...(changed.pageParams || {}),
          id: changed.id,
          groupId: changed.groupId || '0',
        },
  groupChildren: [],
})

/**
 * 重建 Web Fuzzer 标签树。
 * 流程：
 *  1. 平铺旧树并移除被删除的节点；
 *  2. 合并服务端变更节点；
 *  3. 重新区分为分组 / 标签；
 *  4. 按 groupId 重新归组，无法归组的孤儿标签提升为顶层 '0'；
 *  5. 按 sortFieId 对分组内子标签及顶层节点排序。
 */
export const rebuildWebFuzzerTabTree = (
  currentNodes: MultipleNodeInfo[],
  changedNodes: WebFuzzerPushNode[],
  deletedPageIds: string[],
): MultipleNodeInfo[] => {
  const deleted = new Set(deletedPageIds)
  const byId = new Map<string, WebFuzzerPushNode>()

  flattenNodes(currentNodes as WebFuzzerPushNode[]).forEach((node) => {
    if (!deleted.has(node.id)) byId.set(node.id, node)
  })
  changedNodes.forEach((node) => {
    if (!node?.id || deleted.has(node.id)) return
    byId.set(node.id, mergeNode(byId.get(node.id), node))
  })

  const groups = new Map<string, WebFuzzerPushNode>()
  const tabs: WebFuzzerPushNode[] = []
  byId.forEach((node) => {
    if (isGroupNode(node)) {
      groups.set(node.id, { ...node, groupId: '0', groupChildren: [] })
    } else {
      tabs.push({ ...node, groupChildren: [] })
    }
  })

  const childrenByGroup = new Map<string, WebFuzzerPushNode[]>()
  const ungrouped: WebFuzzerPushNode[] = []
  tabs.forEach((tab) => {
    if (tab.groupId !== '0' && groups.has(tab.groupId)) {
      const children = childrenByGroup.get(tab.groupId) || []
      children.push(tab)
      childrenByGroup.set(tab.groupId, children)
    } else {
      ungrouped.push({
        ...tab,
        groupId: '0',
        pageParams: tab.pageParams ? { ...tab.pageParams, groupId: '0' } : tab.pageParams,
      })
    }
  })

  const topLevel: WebFuzzerPushNode[] = [...ungrouped]
  groups.forEach((group) => {
    const children = childrenByGroup.get(group.id) || []
    if (children.length === 0) return
    topLevel.push({
      ...group,
      groupChildren: children.sort((a, b) => a.sortFieId - b.sortFieId),
    })
  })

  return topLevel.sort((a, b) => a.sortFieId - b.sortFieId) as MultipleNodeInfo[]
}

/**
 * 将服务端节点映射为前端 PageNodeItemProps，同时保留本地未覆盖的配置。
 * 关键：
 *  - 本地 request、hotPatchCode 仅当服务端显式下发时才覆盖；
 *  - advancedConfigValue 以默认值为基础，叠加当前值与服务端 pageParams，确保本地未提供的字段不被清空；
 *  - advancedConfigShow 原样保留，避免折叠状态被重置。
 */
const toPageNode = (node: WebFuzzerPushNode, current?: PageNodeItemProps): PageNodeItemProps => {
  const base: PageNodeItemProps = {
    id: current?.id || `${node.id}-${node.sortFieId}`,
    routeKey: YakitRoute.HTTPFuzzer,
    pageGroupId: node.groupId,
    pageId: node.id,
    pageName: node.verbose,
    pageParamsInfo: current?.pageParamsInfo || {},
    sortFieId: node.sortFieId,
    expand: node.expand,
    color: node.color,
  }
  if (isGroupNode(node)) return base

  const currentInfo = current?.pageParamsInfo?.webFuzzerPageInfo
  const pageParams = node.pageParams || {}
  return {
    ...base,
    pageParamsInfo: {
      ...current?.pageParamsInfo,
      webFuzzerPageInfo: {
        ...currentInfo,
        pageId: node.id,
        advancedConfigValue: {
          ...defaultAdvancedConfigValue,
          ...currentInfo?.advancedConfigValue,
          ...pageParams,
        },
        advancedConfigShow: currentInfo?.advancedConfigShow,
        request: pageParams.request ?? currentInfo?.request ?? defaultPostTemplate,
        hotPatchCode: pageParams.hotPatchCode ?? currentInfo?.hotPatchCode ?? '',
        browserTransformSelection: pageParams.browserTransformSelection ?? currentInfo?.browserTransformSelection,
      },
    },
  }
}

/** 按界面展示顺序（父组在前，子标签随后）拍平树。 */
const flattenTreeInDisplayOrder = (nodes: MultipleNodeInfo[]): WebFuzzerPushNode[] => {
  const result: WebFuzzerPushNode[] = []
  const typedNodes = nodes as WebFuzzerPushNode[]
  typedNodes.forEach((node) => {
    result.push(node)
    const children = node.groupChildren || []
    children.forEach((child) => result.push(child))
  })
  return result
}

/**
 * 将服务端 update/delete 变更应用到当前 Web Fuzzer 状态。
 * 优先保留本地未覆盖的配置；选中页策略：
 *  - 若存在 preferredPageId 且仍在结果中，则聚焦它；
 *  - 否则尽量保持原先选中的子页；
 *  - 否则默认选中第一个叶子标签。
 */
export const applyWebFuzzerTabMutation = (
  currentNodes: MultipleNodeInfo[],
  currentPage: PageProps | undefined,
  changedNodes: WebFuzzerPushNode[],
  deletedPageIds: string[],
  preferredPageId = '',
): ApplyWebFuzzerTabMutationResult => {
  const multipleNode = rebuildWebFuzzerTabTree(currentNodes, changedNodes, deletedPageIds)
  const changedById = new Map(changedNodes.map((node) => [node.id, node]))
  return buildTabState(multipleNode, currentPage, preferredPageId, (node, current) => {
    // Menu nodes may hold an older request than pageInfo/editor state. Only
    // explicit incoming content is allowed to replace the current content.
    const content = current ? changedById.get(node.id)?.pageParams : node.pageParams
    return toPageNode({ ...node, pageParams: content }, current)
  })
}

// 全量快照仅复用编辑器身份和折叠状态。缺失的配置重新继承用户默认值。
export const buildWebFuzzerSnapshot = (
  nodes: WebFuzzerPushNode[],
  currentPage: PageProps | undefined,
  profile?: FuzzerCacheDataProps,
  preferredPageId = '',
) => {
  const { advancedConfigShow, ...defaults } = profile ?? {}
  return buildTabState(rebuildWebFuzzerTabTree([], nodes, []), currentPage, preferredPageId, (node, current) => {
    const params = node.pageParams ?? {}
    const page = toPageNode({ ...node, pageParams: { ...defaults, ...params } })
    if (current) page.id = current.id
    const info = page.pageParamsInfo.webFuzzerPageInfo
    if (info) {
      info.advancedConfigShow = current?.pageParamsInfo?.webFuzzerPageInfo?.advancedConfigShow ?? advancedConfigShow
      info.requestHeadersHidden = params.requestHeadersHidden ?? false
      info.responseHeadersHidden = params.responseHeadersHidden ?? false
      info.previewRequestHeadersHidden = params.previewRequestHeadersHidden ?? false
      info.previewResponseHeadersHidden = params.previewResponseHeadersHidden ?? false
      info.lastSelectedHistory = params.lastSelectedHistory
    }
    return page
  })
}

const buildTabState = (
  multipleNode: MultipleNodeInfo[],
  currentPage: PageProps | undefined,
  preferredPageId: string,
  buildNode: typeof toPageNode,
): ApplyWebFuzzerTabMutationResult => {
  const currentByPageId = new Map((currentPage?.pageList || []).map((item) => [item.pageId, item]))
  const displayNodes = flattenTreeInDisplayOrder(multipleNode)
  const pageList = displayNodes.map((node) => buildNode(node, currentByPageId.get(node.id)))
  const selectablePageIds = displayNodes.map((node) => node.id)
  const firstTabId = displayNodes.find((node) => !isGroupNode(node))?.id || ''
  const previousSelected = currentPage?.currentSelectPageId || ''
  const selectedPageId = selectablePageIds.includes(preferredPageId)
    ? preferredPageId
    : selectablePageIds.includes(previousSelected)
      ? previousSelected
      : firstTabId

  return {
    multipleNode,
    page: {
      ...(currentPage || {
        pageList: [],
        routeKey: YakitRoute.HTTPFuzzer,
        singleNode: false,
        currentSelectPageId: '',
      }),
      routeKey: YakitRoute.HTTPFuzzer,
      pageList,
      currentSelectPageId: selectedPageId,
    },
    selectedPageId,
  }
}

/** 统计标签树中实际叶子标签数量（含分组内子标签）。 */
export const countWebFuzzerTabs = (nodes: MultipleNodeInfo[]) =>
  nodes.reduce((total, node) => total + (node.groupChildren?.length || 1), 0)
