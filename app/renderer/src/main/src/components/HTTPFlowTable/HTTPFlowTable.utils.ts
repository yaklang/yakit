import type { FilterConfig } from './HTTPFlowTableFormConfiguration/HTTPFlowTableFormConfiguration'
import type { FiltersItemProps } from '@/components/TableVirtualResize/TableVirtualResizeType'
import type {
  HistorySearchOptionType,
  MitmExtractAggregateFlowFilterRow,
  MitmExtractedAggregateRowNormalized,
  YakDeleteHTTPFlowRequest,
  YakQueryHTTPFlowRequest,
} from '@/utils/yakQueryHTTPFlow'
import { filterColorTag } from '@/components/TableVirtualResize/utils'
import { HTTP_FLOW_FAVORITE_TAG, type HTTPFlow, type TagsCode } from './HTTPFlowTable.constants'

export interface HTTPFlowFieldTagGroups {
  customTags: FiltersItemProps[]
  visibleBuiltinTags: FiltersItemProps[]
  allBuiltinTags: FiltersItemProps[]
}

/**
 * The backend returns every builtin tag, including absent tags with Total=0,
 * so tables can classify and hide system metadata consistently. Filter panels
 * must expose only tags that occur in the current project.
 */
export const groupHTTPFlowFieldTags = (tags: TagsCode[] = []): HTTPFlowFieldTagGroups => {
  const customTags: FiltersItemProps[] = []
  const visibleBuiltinTags: FiltersItemProps[] = []
  const allBuiltinTags: FiltersItemProps[] = []

  tags.forEach(({ Value, Total, Builtin }) => {
    if (!Value || Value === HTTP_FLOW_FAVORITE_TAG) return
    const item = { label: Value, value: Value }
    if (Builtin) {
      allBuiltinTags.push(item)
      if (Number(Total) > 0) visibleBuiltinTags.push(item)
      return
    }
    if (Number(Total) > 0) customTags.push(item)
  })

  return { customTags, visibleBuiltinTags, allBuiltinTags }
}

export interface HTTPFlowTableLegacyValues {
  filterMode?: string
  hostName?: unknown
  urlPath?: unknown
  fileSuffix?: unknown
  searchContentType?: string
  excludeKeywords?: unknown
  statusCode?: string
}

export interface HTTPFlowTableShieldDataSplit {
  shieldIds: number[]
  shieldHosts: string[]
}

export const normalizeHTTPFlowTotal = (value: unknown): number => {
  const total = Number(value)
  return Number.isSafeInteger(total) && total >= 0 ? total : 0
}

export interface MITMLogResetSignal {
  version: string
  resetAtUnixSeconds?: number
}

/** Decode the new reset envelope while keeping compatibility with the legacy version-only event. */
export const parseMITMLogResetSignal = (value: string): MITMLogResetSignal => {
  try {
    const parsed = JSON.parse(value)
    if (parsed && typeof parsed === 'object' && typeof parsed.version === 'string') {
      const resetAtUnixSeconds = Number(parsed.resetAtUnixSeconds)
      return {
        version: parsed.version,
        resetAtUnixSeconds:
          Number.isSafeInteger(resetAtUnixSeconds) && resetAtUnixSeconds > 0 ? resetAtUnixSeconds : undefined,
      }
    }
  } catch {}
  return { version: value }
}

export const buildHTTPFlowProjectKey = (databaseIdentity: unknown, projectGeneration: unknown): string => {
  const identity = typeof databaseIdentity === 'string' ? databaseIdentity : ''
  const generation = Number(projectGeneration)
  return identity && Number.isSafeInteger(generation) && generation > 0 ? `${identity}:${generation}` : ''
}

export const shouldClearMITMResetBoundary = (
  resetAfterId: number,
  resetProjectKey: string,
  currentProjectKey: string,
): boolean =>
  Number(resetAfterId) > 0 &&
  resetProjectKey.length > 0 &&
  currentProjectKey.length > 0 &&
  resetProjectKey !== currentProjectKey

export const isHTTPFlowTableActive = (inViewport: boolean, backgroundRefresh: boolean, pageType?: string): boolean =>
  inViewport || (backgroundRefresh && pageType !== 'MITM')

export type HTTPFlowTableResizeAction = 'none' | 'bootstrap' | 'reconcile'

export const selectHTTPFlowTableResizeAction = (
  previousHeight: number | undefined,
  nextHeight: number,
  onlyShowFirstNode: boolean | undefined,
  isTableActive: boolean,
): HTTPFlowTableResizeAction => {
  if (!isTableActive || !Number.isFinite(nextHeight) || nextHeight <= 0) return 'none'
  if (!previousHeight || previousHeight <= 0) return 'bootstrap'
  return onlyShowFirstNode === true && nextHeight > previousHeight ? 'reconcile' : 'none'
}

export const safeParseHTTPFlowTableCache = <T = unknown>(value?: string): T | undefined => {
  if (!value) return undefined
  try {
    return JSON.parse(value) as T
  } catch {
    return undefined
  }
}

const normalizeLegacyListValue = (value?: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.map((item) => `${item}`).filter(Boolean)
  }

  if (typeof value !== 'string') {
    return value === undefined || value === null || value === '' ? [] : [`${value}`]
  }

  const parsedValue = safeParseHTTPFlowTableCache<unknown>(value)
  if (Array.isArray(parsedValue)) {
    return parsedValue.map((item) => `${item}`).filter(Boolean)
  }

  return parsedValue === undefined || parsedValue === null || parsedValue === '' ? [] : [`${parsedValue}`]
}

export const buildLegacyHTTPFlowTableFilterConfig = (
  currentConfig: FilterConfig,
  legacyValues: HTTPFlowTableLegacyValues,
): FilterConfig => {
  const filterMode = legacyValues.filterMode === 'shield' ? 'shield' : 'show'

  if (filterMode === 'shield') {
    return {
      filterMode,
      shield: {
        hostName: normalizeLegacyListValue(legacyValues.hostName),
        urlPath: normalizeLegacyListValue(legacyValues.urlPath),
        fileSuffix: normalizeLegacyListValue(legacyValues.fileSuffix),
        searchContentType: legacyValues.searchContentType ? legacyValues.searchContentType.split(',') : [],
        excludeKeywords: normalizeLegacyListValue(legacyValues.excludeKeywords),
        statusCode: legacyValues.statusCode || '',
      },
      show: currentConfig.show,
    }
  }

  return {
    filterMode,
    shield: currentConfig.shield,
    show: {
      hostName: normalizeLegacyListValue(legacyValues.hostName),
      urlPath: normalizeLegacyListValue(legacyValues.urlPath),
      fileSuffix: normalizeLegacyListValue(legacyValues.fileSuffix),
      searchContentType: legacyValues.searchContentType ? legacyValues.searchContentType.split(',') : [],
    },
  }
}

export const buildHTTPFlowTableAdvancedQuery = (filterConfig: FilterConfig, shieldHosts: string[]) => ({
  SearchContentType: filterConfig.show.searchContentType.join(','),
  ExcludeContentType: filterConfig.shield.searchContentType,
  HostnameFilter: filterConfig.show.hostName,
  ExcludeInUrl: Array.from(new Set([...shieldHosts, ...filterConfig.shield.hostName])),
  IncludePath: filterConfig.show.urlPath,
  ExcludePath: filterConfig.shield.urlPath,
  IncludeSuffix: filterConfig.show.fileSuffix,
  ExcludeSuffix: filterConfig.shield.fileSuffix,
  ExcludeKeywords: filterConfig.shield.excludeKeywords,
  ExcludeStatusCode: filterConfig.shield.statusCode,
})

export const hasActiveHTTPFlowTableFilterConfig = (filterConfig: FilterConfig): boolean => {
  const hasActiveField = (obj: Record<string, unknown>) =>
    Object.values(obj).some((value) => {
      if (Array.isArray(value)) return value.length > 0
      return value !== ''
    })

  return hasActiveField(filterConfig.shield) || hasActiveField(filterConfig.show)
}

export const splitHTTPFlowTableShieldData = (data: Array<string | number>): HTTPFlowTableShieldDataSplit => {
  return data.reduce<HTTPFlowTableShieldDataSplit>(
    (acc, item) => {
      if (typeof item === 'string') {
        acc.shieldHosts.push(item)
      } else {
        acc.shieldIds.push(item)
      }

      return acc
    },
    {
      shieldIds: [],
      shieldHosts: [],
    },
  )
}

export interface RuleSummaryItem {
  RowKey: string
  RuleName: string
  SampleData: string
  TraceCount: number
  SampleTraceIds: string[]
}

export interface RuleScopeFilter {
  TraceID?: string[]
  RuleVerbose?: string[]
  Keyword?: string
}

export const uniqStrings = (list: string[]) => Array.from(new Set(list.filter(Boolean)))

const stripMitmAggregateHttpFlowLiveWindow = (filter: YakQueryHTTPFlowRequest): YakQueryHTTPFlowRequest => {
  const nextFilter: YakQueryHTTPFlowRequest = { ...filter }
  delete nextFilter.AfterUpdatedAt
  delete nextFilter.BeforeUpdatedAt
  return nextFilter
}

const stripMitmAggregateTableFeedback = (
  filter: YakQueryHTTPFlowRequest | undefined,
): YakQueryHTTPFlowRequest | undefined => {
  if (!filter) return undefined

  const nextFilter: YakQueryHTTPFlowRequest = { ...filter }
  delete nextFilter.MitmExtractAggregateFilterRows
  delete nextFilter.HiddenIndex
  return nextFilter
}

export const buildRuleDataFilterQuery = (
  baseParams?: YakQueryHTTPFlowRequest,
  parsedQuery?: YakQueryHTTPFlowRequest,
): YakQueryHTTPFlowRequest => {
  const nextQuery = { ...(baseParams || {}), ...(parsedQuery || {}) } as Record<string, unknown>
  delete nextQuery.Pagination
  delete nextQuery.AfterId
  delete nextQuery.BeforeId
  delete nextQuery.AnalyzedIds
  const tableOnlyQuery = stripMitmAggregateTableFeedback(nextQuery as YakQueryHTTPFlowRequest)
  return stripMitmAggregateHttpFlowLiveWindow((tableOnlyQuery || {}) as YakQueryHTTPFlowRequest)
}

export const hasHTTPFlowFilterCriteria = (query: YakQueryHTTPFlowRequest | undefined): boolean => {
  if (!query) return false
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value) && value.length === 0) continue
    if (typeof value === 'boolean' && value === false) continue
    if (key === 'SourceType' || key === 'Full' || key === 'WithPayload' || key === 'AfterId') continue
    return true
  }
  return false
}

export const buildRuleSummaryList = (rows: MitmExtractedAggregateRowNormalized[]): RuleSummaryItem[] => {
  const rowMap = new Map<string, RuleSummaryItem>()

  rows.forEach((row) => {
    const ruleName = row.RuleVerbose || ''
    if (!ruleName) return

    const sampleData = row.DisplayData || ''
    const rowKey = `${ruleName}\0${sampleData}`
    const existing = rowMap.get(rowKey)

    if (existing) {
      existing.TraceCount += Number(row.HitCount || 0)
      if (row.SampleTraceIds?.length) {
        existing.SampleTraceIds = uniqStrings([...existing.SampleTraceIds, ...row.SampleTraceIds])
      }
      return
    }

    rowMap.set(rowKey, {
      RowKey: rowKey,
      RuleName: ruleName,
      SampleData: sampleData,
      TraceCount: Number(row.HitCount || 0),
      SampleTraceIds: Array.isArray(row.SampleTraceIds) ? [...row.SampleTraceIds] : [],
    })
  })

  return Array.from(rowMap.values())
}

export const buildRuleNameOptions = (
  ruleNameOptions: string[],
  ruleList: RuleSummaryItem[],
  ruleVerboseFilter: string[],
): string[] => uniqStrings([...ruleNameOptions, ...ruleList.map((item) => item.RuleName), ...ruleVerboseFilter])

export const buildRuleNameTagOptions = (
  ruleNameOptions: string[],
  ruleList: RuleSummaryItem[],
  ruleVerboseFilter: string[],
): FiltersItemProps[] =>
  buildRuleNameOptions(ruleNameOptions, ruleList, ruleVerboseFilter).map((name) => ({ label: name, value: name }))

export const mergeRuleSummaryItems = (prev: RuleSummaryItem[], next: RuleSummaryItem[]): RuleSummaryItem[] => {
  const mergedMap = new Map<string, RuleSummaryItem>()
  prev.forEach((item) => mergedMap.set(item.RowKey, item))
  next.forEach((item) => mergedMap.set(item.RowKey, item))
  return Array.from(mergedMap.values())
}

export const buildNextCheckedRuleRows = (
  prev: RuleSummaryItem[],
  row: RuleSummaryItem,
  checked: boolean,
): RuleSummaryItem[] => {
  if (checked) {
    const exists = prev.some((item) => item.RowKey === row.RowKey)
    return exists ? prev : [...prev, row]
  }

  return prev.filter((item) => item.RowKey !== row.RowKey)
}

export const toggleCheckedRuleRow = (prev: RuleSummaryItem[], row: RuleSummaryItem): RuleSummaryItem[] => {
  const exists = prev.some((item) => item.RowKey === row.RowKey)
  return exists ? prev.filter((item) => item.RowKey !== row.RowKey) : [...prev, row]
}

export const buildScopeFilterFromRows = (rows: RuleSummaryItem[], keyword?: string) => ({
  TraceID: uniqStrings(rows.flatMap((item) => item.SampleTraceIds)),
  RuleVerbose: uniqStrings(rows.map((item) => item.RuleName)),
  Keyword: keyword || undefined,
})

export const buildRuleScopeFilter = (
  checkedRows: RuleSummaryItem[],
  ruleVerboseFilter: string[],
  keyword?: string,
): RuleScopeFilter => {
  if (checkedRows.length > 0) {
    return buildScopeFilterFromRows(checkedRows, keyword)
  }

  const filter: RuleScopeFilter = {}
  if (ruleVerboseFilter.length > 0) filter.RuleVerbose = ruleVerboseFilter
  if (keyword) filter.Keyword = keyword
  return filter
}

export const getRuleDataColumnWidth = (tableWrapWidth: number, reservedWidth: number): number | undefined => {
  if (!tableWrapWidth) return undefined
  const width = tableWrapWidth - reservedWidth
  return width > 0 ? width : undefined
}

export const buildCheckedFilterRows = (checkedRows: RuleSummaryItem[]): MitmExtractAggregateFlowFilterRow[] =>
  checkedRows.map((item) => ({ RuleVerbose: item.RuleName, DisplayData: item.SampleData }))

const uint8ArrayToString = (data?: Uint8Array) => {
  if (!data?.length) return ''
  try {
    return Buffer.from(data).toString('utf8')
  } catch {
    return `${data}`
  }
}

// 解码缓存：按 Uint8Array 引用缓存解码结果，避免同一份字节（如 4.9MB 响应）在多次选中行/打开详情时重复同步解码。
// WeakMap 以字节数组为 key，当 flow 被 GC 或字段被替换时缓存条目自动回收，不会内存膨胀。
const uint8StringCache = new WeakMap<Uint8Array, string>()
const cachedUint8ArrayToString = (data?: Uint8Array) => {
  if (!data?.length) return ''
  const cached = uint8StringCache.get(data)
  if (cached !== undefined) return cached
  const str = uint8ArrayToString(data)
  uint8StringCache.set(data, str)
  return str
}

export const getHTTPFlowReqAndResToString = (flow: HTTPFlow) => {
  return {
    ...flow,
    RequestString: cachedUint8ArrayToString(flow?.Request),
    ResponseString: cachedUint8ArrayToString(flow?.Response),
  }
}

export const StatusCodeToColor = (code: number) => {
  if (code >= 400) {
    return 'var( --yakit-danger-5)'
  } else if (code < 400 && code >= 300) {
    return 'var( --Colors-Use-Warning-Primary)'
  } else {
    return 'var( --Colors-Use-Success-Primary)'
  }
}

export const DurationMsToColor = (code: number) => {
  if (code >= 600) {
    return 'var( --yakit-danger-5)'
  } else if (code < 600 && code >= 300) {
    return 'var( --Colors-Use-Warning-Primary)'
  } else {
    return 'var( --Colors-Use-Success-Primary)'
  }
}

export const LogLevelToCode = (level: string) => {
  switch (level.toLowerCase()) {
    case 'info':
    case 'information':
    case 'low':
      return 'blue'
    case 'debug':
      return 'gray'
    case 'finished':
    case 'success':
      return 'green'
    case 'fatal':
    case 'error':
    case 'panic':
    case 'err':
    case 'high':
    case 'critical':
      return 'red'
    case 'warning':
    case 'warn':
    case 'middle':
    case 'medium':
      return 'orange'
    default:
      return 'blue'
  }
}

const getHTTPFlowTags = (tags?: string) => {
  return tags ? tags.split('|').filter(Boolean) : []
}

export interface HTTPFlowTagPatch {
  Id?: number
  Hash?: string
  Tags: string
}

export const buildHTTPFlowColorTags = (tags: string | undefined, color?: string): string[] => {
  const nextTags = getHTTPFlowTags(tags).filter((tag) => !/^YAKIT_COLOR_/i.test(tag))
  if (color) nextTags.push(`YAKIT_COLOR_${color.toUpperCase()}`)
  return nextTags
}

/** Patch only the addressed rows and preserve every unaffected row identity. */
export const patchHTTPFlowTags = (rows: HTTPFlow[], patches: HTTPFlowTagPatch[]): HTTPFlow[] => {
  if (!rows.length || !patches.length) return rows

  const patchesById = new Map<number, HTTPFlowTagPatch>()
  const patchesByHash = new Map<string, HTTPFlowTagPatch>()
  for (const patch of patches) {
    const id = Number(patch.Id)
    if (Number.isFinite(id) && id > 0) {
      patchesById.set(id, patch)
    } else if (patch.Hash) {
      patchesByHash.set(patch.Hash, patch)
    }
  }

  let changed = false
  const nextRows = rows.map((row) => {
    const patch = patchesById.get(Number(row.Id)) || (row.Hash ? patchesByHash.get(row.Hash) : undefined)
    if (!patch) return row
    const cellClassName = filterColorTag(patch.Tags) || undefined
    if (row.Tags === patch.Tags && row.cellClassName === cellClassName) return row
    changed = true
    return {
      ...row,
      Tags: patch.Tags,
      cellClassName,
    }
  })

  return changed ? nextRows : rows
}

export const findHTTPFlowSelectionIndex = (rows: HTTPFlow[], selected?: HTTPFlow): number => {
  if (!selected) return -1
  return rows.findIndex(
    (item) => item.Id === selected.Id && (!item.Hash || !selected.Hash || item.Hash === selected.Hash),
  )
}

export const isHTTPFlowFavorite = (flow?: HTTPFlow) => {
  return getHTTPFlowTags(flow?.Tags).includes(HTTP_FLOW_FAVORITE_TAG)
}

export const buildFavoriteTags = (tags: string | undefined, favorite: boolean) => {
  const nextTags = getHTTPFlowTags(tags).filter((tag) => tag !== HTTP_FLOW_FAVORITE_TAG)
  if (favorite) nextTags.push(HTTP_FLOW_FAVORITE_TAG)
  return nextTags
}

export const buildHTTPFlowQueryTags = (tags: string[], onlyFavorite: boolean) => {
  return onlyFavorite ? [...tags, HTTP_FLOW_FAVORITE_TAG] : [...tags]
}

const matchHTTPFlowTagsFilter = (flow: HTTPFlow, tagsFilter: string[]) => {
  if (!tagsFilter.length) return true
  const flowTags = getHTTPFlowTags(flow.Tags)
  return tagsFilter.some((tag) => flowTags.includes(tag))
}

export const filterHTTPFlowsByFavoriteAndTags = (list: HTTPFlow[], tagsFilter: string[], onlyFavorite: boolean) => {
  if (!onlyFavorite && tagsFilter.length === 0) return list
  return list.filter((flow) => {
    if (onlyFavorite && !isHTTPFlowFavorite(flow)) return false
    return matchHTTPFlowTagsFilter(flow, tagsFilter)
  })
}

export const getClassNameData = (resData: HTTPFlow[]) => {
  let newData: HTTPFlow[] | undefined
  for (let index = 0; index < resData.length; index++) {
    const item = resData[index]
    const className = filterColorTag(item.Tags) || undefined
    if (item.cellClassName === className) {
      newData?.push(item)
      continue
    }
    if (!newData) newData = resData.slice(0, index)
    newData.push({
      ...item,
      cellClassName: className,
    })
  }
  return newData || resData
}

export const onConvertBodySizeByUnit = (length: number, unit: 'B' | 'K' | 'M') => {
  switch (unit) {
    case 'K':
      return Number(length) * 1024
    case 'M':
      return Number(length) * 1024 * 1024
    default:
      return Number(length)
  }
}

export const getRunTimeIdObj = (runTimeId?: string) => {
  return {
    RuntimeIDs: runTimeId && runTimeId.indexOf(',') !== -1 ? runTimeId.split(',') : undefined,
    RuntimeId: runTimeId && runTimeId.indexOf(',') === -1 ? runTimeId : undefined,
  }
}

const MAX_INT64_ID = '9223372036854775807'

const normalizeIncludeId = (value: string | number): string | undefined => {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return
  const text = String(value).trim()
  if (!/^\d+$/.test(text)) return
  const id = text.replace(/^0+(?=\d)/, '')
  if (id.length > MAX_INT64_ID.length || (id.length === MAX_INT64_ID.length && id > MAX_INT64_ID)) return
  return id
}

/** 解析并去重逗号分隔的非负 int64 ID，保留十进制字符串精度。 */
export const parseIncludeIds = (input: string): string[] => [
  ...new Set(
    input
      .split(',')
      .map(normalizeIncludeId)
      .filter((id) => id !== undefined),
  ),
]

/** 关键词下拉在 ID 与其他项之间切换时清空输入框。关键字、请求、响应之间保留原文。 */
export function shouldClearHistorySearchInput(prev: HistorySearchOptionType, next: HistorySearchOptionType): boolean {
  return prev !== next && (prev === 'id') !== (next === 'id')
}

/** 表格序号列与关键词 ID 搜索的并集，相同值只留一个，表格侧在前。 */
export const mergeIncludeIds = (columnIds: string[] = [], keywordIds: string[] = []): string[] => [
  ...new Set([...columnIds, ...keywordIds]),
]

/** 有序号就写入 IncludeId，没有则写成 undefined，避免合并查询条件时旧值留着。 */
export const withIncludeId = (query: YakQueryHTTPFlowRequest, ids: string[]): YakQueryHTTPFlowRequest => ({
  ...query,
  IncludeId: ids.length ? ids : undefined,
})

/** 筛选已经改用序号时，附近数据包标签要关掉。 */
export function shouldCloseViewAttach(mergedCount: number, viewAttachId: number): boolean {
  return mergedCount > 0 && viewAttachId > 0
}

/** 附近数据包还开着，这次 ID 搜索又没有新序号时，不要关掉附近范围。 */
export function shouldIgnoreEmptyKeywordIdSearch(
  searchValue: string,
  keywordIds: string,
  viewAttachId: number,
): boolean {
  return viewAttachId > 0 && !keywordIds && !parseIncludeIds(searchValue).length
}

/** 再次查看同一条附近数据包时 state 不变，需要再通知一次 MITM 头部。 */
export function shouldNotifySameViewAttach(currentId: number, nextId: number): boolean {
  return nextId > 0 && currentId === nextId
}

/** MITM 头部收到附近数据包通知后，非 0 才清空搜索框。 */
export function resolveMitmViewAttachNotice(id: unknown): { viewAttachId: number; clearSearch: boolean } {
  const viewAttachId = Number(id) || 0
  return { viewAttachId, clearSearch: viewAttachId > 0 }
}

/**
 * 构建「只看已选」的流量查询，移除运行任务和来源限制，保留其他筛选条件
 * @param query - 当前表格查询条件，有 ID 筛选时与已选 ID 取交集
 * @param selectedIds - 已选流量的 ID 字符串数组
 * @returns 带有 IncludeId 的查询条件，没有匹配的 ID 时返回 undefined
 */
export const buildAISelectedHTTPFlowQuery = (query: YakQueryHTTPFlowRequest, selectedIds: string[]) => {
  const { RuntimeId, RuntimeIDs, SourceType, IncludeId, ...filters } = query
  const ids = [...new Set(selectedIds.map(normalizeIncludeId).filter((id) => id !== undefined))]
  const filterIds = IncludeId?.length ? new Set(IncludeId.map(normalizeIncludeId)) : undefined
  const included = filterIds ? ids.filter((id) => filterIds.has(id)) : ids
  return included.length ? { ...filters, IncludeId: included } : undefined
}

export function getFullRange(id: number, count = 10, minId = 1, maxId = null) {
  const range: number[] = []
  const start = Math.max(minId, id - count)
  const end = maxId === null ? id + count : Math.min(maxId, id + count)
  for (let i = start; i <= end; i++) {
    range.push(i)
  }
  return range
}

/** History 表格批量操作单次最大条数 */
export const HTTP_FLOW_TABLE_BATCH_MAX_ROWS = 200

export type ResolveHTTPFlowTableBatchSelectionResult =
  | { ok: true; rows: HTTPFlow[]; ids: string[] }
  | { ok: false; reason: 'max_exceeded' }

export interface ResolveHTTPFlowTableBatchSelectionOptions {
  selectedRowKeys: string[]
  selectedRows: HTTPFlow[]
  isAllSelect: boolean
  total: number
  maxRows?: number
}

/** 解析 History 表格多选/全选目标行，供批量右键、packetScan、插件快捷键等共用 */
export const resolveHTTPFlowTableBatchSelection = (
  options: ResolveHTTPFlowTableBatchSelectionOptions,
): ResolveHTTPFlowTableBatchSelectionResult => {
  const { selectedRowKeys, selectedRows, isAllSelect, total, maxRows = HTTP_FLOW_TABLE_BATCH_MAX_ROWS } = options
  if (isAllSelect) {
    if (total > maxRows) return { ok: false, reason: 'max_exceeded' }
  } else if (selectedRowKeys.length > maxRows) {
    return { ok: false, reason: 'max_exceeded' }
  }
  return { ok: true, rows: selectedRows, ids: selectedRowKeys }
}

/**
 * 删除通知是否应触发当前页面实例刷新。
 *
 * 通过 pageType + historyId 区分实例：
 * - 来源 pageType 与当前不同：跨页面类型，需刷新。
 * - 来源 pageType 与当前相同但 historyId 不同：同源多开的不同实例，需刷新。
 * - 其余情况（同 pageType 且无 historyId 可比较、或 historyId 一致）不刷新，避免误触发。
 *
 * historyId 缺失视为无法区分实例，退化为只按 pageType 判断。
 */
export const shouldRefreshOnDeleteUpdate = (
  sourcePage: string | undefined,
  sourceHistoryId: string | undefined,
  currentPage: string | undefined,
  currentHistoryId: string | undefined,
): boolean => {
  if (!sourcePage || !currentPage) return false
  if (sourcePage !== currentPage) return true
  // 同 pageType：仅当两端 historyId 均存在且不一致时才视为不同实例
  return !!currentHistoryId && !!sourceHistoryId && sourceHistoryId !== currentHistoryId
}

/**
 * 跨页全选时删除请求要清空 Id 列表：携带 Id 会让后端只删除显式选中的记录，
 * 而非当前筛选条件命中的全部数据；清空后回归「按筛选条件删除全部」语义。
 */
export const buildHTTPFlowDeleteAllQuery = (query: YakDeleteHTTPFlowRequest): YakDeleteHTTPFlowRequest => ({
  ...query,
  Id: [],
})

export interface FilterURLApplyOptions {
  onRemoveHttpHistory: (query: YakDeleteHTTPFlowRequest) => void
  appendMITMFilterItem: (field: 'excludeUri', value: string, emptyTip: string) => void
}

/**
 * 按选中地址过滤 URL：清理对应历史记录并追加到 MITM 过滤器 excludeUri；空地址不删除历史，仅提示。
 */
export const applyFilterURL = (filterUrl: string, emptyTip: string, options: FilterURLApplyOptions) => {
  if (filterUrl) options.onRemoveHttpHistory({ URLPrefix: filterUrl })
  options.appendMITMFilterItem('excludeUri', filterUrl, emptyTip)
}
