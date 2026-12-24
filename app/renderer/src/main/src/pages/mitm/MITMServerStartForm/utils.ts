import { cloneDeep } from 'lodash'
import type {
  FilterDataItem,
  FilterMatcherType,
  MITMAdvancedFilter,
  MITMFilterArrayKey,
  MITMFilterData,
  MITMFilterSchema,
} from './MITMFilters'
import { defaultMITMFilterData } from '@/defaultConstants/mitm'
import { hasPortRestriction, normalizePortFilterValues } from './portFilter'

/**首字母是小写转大写，首字母是大写转小写 */
const toggleCase = (str) => {
  if (str.length === 0) return ''

  const firstChar = str.charAt(0)
  const isFirstCharLower = firstChar === firstChar.toLowerCase()

  if (isFirstCharLower) {
    return firstChar.toUpperCase() + str.slice(1)
  } else {
    return firstChar.toLowerCase() + str.slice(1)
  }
}

export interface MITMFilterUIProps {
  baseFilter: Omit<MITMFilterSchema, 'FilterData'>
  advancedFilters: MITMAdvancedFilter[]
}

export const hasMITMWhitelist = (filter: MITMFilterData): boolean =>
  [filter.IncludeHostnames, filter.IncludeUri, filter.IncludeSuffix].some((rules) =>
    rules?.some((rule) => rule.Group?.length),
  ) || hasPortRestriction(filter.IncludePorts)

export const clearMITMWhitelist = (filter: MITMFilterData): MITMFilterData => ({
  ...filter,
  IncludeHostnames: [],
  IncludeSuffix: [],
  IncludeUri: [],
  IncludePorts: [],
})

const specialFiledList = ['IncludeSuffix', 'ExcludeSuffix', 'ExcludeMIME']
/**
 * @name 前端数据转为后端数据
 * @description {MITMFilterUIProps→MITMFilterData}
 */

export const convertLocalMITMFilterRequest = (query: MITMFilterUIProps): MITMFilterData => {
  const { baseFilter, advancedFilters } = query
  const data: MITMFilterData = cloneDeep(defaultMITMFilterData)
  /**baseFilter */
  Object.entries(baseFilter).forEach(([key, value]) => {
    if (value === undefined || value === null) return
    const field: keyof MITMFilterData = getMITMField(key)
    if (typeof value === 'boolean') {
      if (field === 'FilterBundledStaticJS' || field === 'HijackToManual') {
        data[field] = value
      }
      return
    }
    // 端口过滤直接保存表达式字符串数组
    if (field === 'IncludePorts' || field === 'ExcludePorts') {
      const ports = normalizePortFilterValues(value)
      if (ports.length > 0) data[field] = ports
      return
    }
    // 非 boolean，只能是数组字段
    if (!Array.isArray(value) || !value.length) return
    const arrayField = field as MITMFilterArrayKey
    let matcherType: FilterMatcherType = 'word'
    switch (field) {
      case 'IncludeSuffix':
      case 'ExcludeSuffix':
        matcherType = 'suffix'
        break
      case 'ExcludeMIME':
        matcherType = 'mime'
        break
      default:
        matcherType = 'word'
        break
    }
    const item: FilterDataItem = {
      MatcherType: matcherType,
      Group: value,
      RuleName: undefined,
    }
    data[arrayField] = [item]
  })

  /**advancedFilters */
  advancedFilters.forEach((item) => {
    if (item.Field) {
      data[item.Field].push({
        MatcherType: item.MatcherType,
        Group: item.Group,
        RuleName: item.RuleName,
      })
    }
  })
  return data
}

const getMITMField = (filed) => {
  switch (filed) {
    case 'ExcludeMIME':
      return 'excludeContentTypes'
    case 'excludeContentTypes':
      return 'ExcludeMIME'

    case 'IncludeHostnames':
      return 'includeHostname'
    case 'includeHostname':
      return 'IncludeHostnames'

    case 'ExcludeHostnames':
      return 'excludeHostname'
    case 'excludeHostname':
      return 'ExcludeHostnames'

    case 'ExcludeMethods':
      return 'excludeMethod'
    case 'excludeMethod':
      return 'ExcludeMethods'

    default:
      return toggleCase(filed)
  }
}
/**后端接口数据结构转为前端结构，页面显示 */
export const convertMITMFilterUI = (FilterData: MITMFilterData): MITMFilterUIProps => {
  const data: MITMFilterUIProps = {
    baseFilter: {
      includeHostname: [],
      excludeHostname: [],
      includePorts: [],
      excludePorts: [],
      includeSuffix: [],
      excludeSuffix: [],
      includeUri: [],
      excludeUri: [],
      filterBundledStaticJS: true,
      excludeMethod: [],
      excludeContentTypes: [],
    },
    advancedFilters: [],
  }
  if (!FilterData) return data
  let advancedFilters: MITMAdvancedFilter[] = []
  Object.entries(FilterData || {}).forEach(([key, value]) => {
    if (key === 'FilterBundledStaticJS' && typeof value === 'boolean') {
      data.baseFilter.filterBundledStaticJS = value
      return
    }
    if (key === 'HijackToManual' && typeof value === 'boolean') {
      data.baseFilter.hijackToManual = value
      return
    }
    if (key === 'IncludePorts' || key === 'ExcludePorts') {
      const field = key === 'IncludePorts' ? 'includePorts' : 'excludePorts'
      data.baseFilter[field] = normalizePortFilterValues(value)
      return
    }
    if (key === '_AllowChunkStaticJS') return
    const field: keyof Omit<MITMFilterSchema, 'FilterData'> = getMITMField(key)
    if (specialFiledList.includes(key)) {
      data.baseFilter[field] = (value[0] && value[0].Group) || []
    } else {
      const keyWordItem = value.find((item: FilterDataItem) => item.MatcherType === 'word')
      if (keyWordItem) {
        data.baseFilter[field] = keyWordItem.Group
      }
      const advancedList = value.filter((item: FilterDataItem) => item.MatcherType !== 'word')
      if (advancedList.length > 0) {
        const list = advancedList.map((item) => ({
          Field: key,
          Group: item.Group,
          MatcherType: item.MatcherType,
          RuleName: item.RuleName,
        }))
        advancedFilters = [...advancedFilters, ...list]
      }
    }
  })
  data.advancedFilters = advancedFilters
  return data
}

/**
 * @description 向 MITM 过滤器指定字段追加单个值并去重，返回后端所需的 MITMFilterData
 * @param current 当前后端过滤器数据
 * @param field 前端基础过滤器字段名
 * @param value 要追加的值
 */
export const buildNextMITMFilterData = (
  current: MITMFilterData,
  field: 'excludeUri' | 'excludeHostname',
  value: string,
): MITMFilterData => {
  const ui = convertMITMFilterUI(current)
  const nextBaseFilter = {
    ...ui.baseFilter,
    [field]: Array.from(new Set([...(ui.baseFilter[field] || []), value])),
  }
  return convertLocalMITMFilterRequest({ baseFilter: nextBaseFilter, advancedFilters: ui.advancedFilters })
}
