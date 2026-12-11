import React, { useEffect, useMemo, useRef, useState } from 'react'
import type {
  QueryRisksRequest,
  QueryRisksResponse,
  YakitCodeScanRiskDetailsProps,
  YakitRiskDetailContentProps,
  YakitRiskDetailsProps,
  YakitRiskEditFormProps,
  YakitRiskSelectTagProps,
  YakitRiskTableProps,
  YakURLDataItemProps,
} from './YakitRiskTableType'
import styles from './YakitRiskTable.module.scss'
import { TableVirtualResize } from '@/components/TableVirtualResize/TableVirtualResize'
import type { PacketHistory, Risk } from '../schema'
import { Badge, type CollapseProps, Descriptions, Divider, Form, Tooltip, Typography } from 'antd'
import { type YakScript, genDefaultPagination } from '@/pages/invoker/schema'
import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { AIResourceSelectionButton } from '@/components/AIResourceSelectionButton/AIResourceSelectionButton'
import {
  useControllableValue,
  useCreation,
  useDebounceEffect,
  useDebounceFn,
  useInViewport,
  useInterval,
  useMemoizedFn,
} from 'ahooks'
import type { YakitMenuItemProps } from '@/components/yakitUI/YakitMenu/YakitMenu'
import {
  ChevronDownOutlined,
  ChevronLeftOutlined,
  ChevronRightOutlined,
  ClockOutlined,
  EyeOutlined,
  OpenOutlined,
  PlayOutlined,
  RefreshOutlined,
  SearchOutlined,
  TerminalOutlined,
  TrashOutlined,
  UploadOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'

import type {
  ColumnsTypeProps,
  FiltersItemProps,
  SortProps,
} from '@/components/TableVirtualResize/TableVirtualResizeType'
import cloneDeep from 'lodash/cloneDeep'
import { formatTimestamp, getDateFromUnixTimestamp } from '@/utils/timeUtil'
import { preventImplicitFormSubmit } from '@/utils/formKeyboard'
import { YakitRadioButtons } from '@/components/yakitUI/YakitRadioButtons/YakitRadioButtons'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import {
  type DeleteRiskRequest,
  type ExportHtmlProps,
  type FieldGroup,
  type BatchSetRiskTagsRequest,
  type SetTagForRiskRequest,
  type UploadRiskToOnlineRequest,
  apiUploadRiskToOnlineBatch,
  apiDeleteRisk,
  apiExportHtml,
  apiNewRiskRead,
  apiQueryAvailableRiskType,
  apiQueryRiskTags,
  apiQueryRisks,
  apiQueryRisksIncrementOrderDesc,
  apiRiskFeedbackToOnline,
  apiBatchSetRiskTags,
  apiSetTagForRisk,
} from './utils'
import { apiGetUserSearch } from '@/pages/notepadManage/NotepadShareModal/utils'
import { YakitInputNumber } from '@/components/yakitUI/YakitInputNumber/YakitInputNumber'
import { YakitDatePicker } from '@/components/yakitUI/YakitDatePicker/YakitDatePicker'
import { CopyComponents, YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import type { YakitTagColor } from '@/components/yakitUI/YakitTag/YakitTagType'
import { YakitResizeBox, type YakitResizeBoxProps } from '@/components/yakitUI/YakitResizeBox/YakitResizeBox'
import classNames from 'classnames'
import {
  CriticalRiskColorful,
  DefaultRiskColorful,
  FingerprintInfoRiskColorful,
  HighRiskColorful,
  LowRiskColorful,
  MediumRiskColorful,
} from '@yakit-libs/yakit-ui-icons/colorful'
import { NewHTTPPacketEditor } from '@/utils/editors'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { showYakitModal, YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { ExportSelect } from '@/components/DataExport/DataExport'
import { RemoteGV } from '@/yakitGV'
import { getHtmlEnTemplate, getHtmlTemplate, getHtmlZhTWTemplate } from './htmlTemplate'
import { yakitNotify } from '@/utils/notification'
import moment from 'moment'
import type { FieldName } from '../RiskTable'
import { mergeFieldNames } from '../riskFieldNames'
import {
  DEFAULT_RISK_TYPE_OPTIONS,
  DISPOSAL_STATUS_OPTIONS,
  DISPOSAL_STATUS_REPAIRED,
  cvssToSeverityLevel,
  defQueryRisksRequest,
  formatDisposalStatusDisplay,
  getDisposalStatusFromTags,
} from './constants'
import emiter from '@/utils/eventBus/eventBus'
import { FuncBtn } from '@/pages/plugins/funcTemplate'
import { showByRightContext } from '@/components/yakitUI/YakitMenu/showByRightContext'
import { StringToUint8Array, Uint8ArrayToString } from '@/utils/str'
import { YakitRoute } from '@/enums/yakitRoute'
import type { AuditCodePageInfoProps, PluginHubPageInfoProps, RuleManagementPageInfoProps } from '@/store/pageInfo'
import { grpcFetchLocalPluginDetail } from '@/pages/pluginHub/utils/grpc'
import ReactResizeDetector from 'react-resize-detector'
import { serverPushStatus } from '@/utils/duplex/duplex'
import useListenWidth from '@/pages/pluginHub/hooks/useListenWidth'
import { YakitEditor } from '@/components/yakitUI/YakitEditor/YakitEditor'
import { loadAuditFromYakURLRaw } from '@/pages/yakRunnerAuditCode/utils'
import type { AuditEmiterYakUrlProps, OpenFileByPathProps } from '@/pages/yakRunnerAuditCode/YakRunnerAuditCodeType'
import { CollapseList } from '@/pages/yakRunner/CollapseList/CollapseList'
import { YakCodemirror } from '@/components/yakCodemirror/YakCodemirror'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import type { SSARisk } from '@/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTableType'
import { getRemoteValue } from '@/utils/kv'
import { NoPromptHint } from '@/pages/pluginHub/utilsUI/UtilsTemplate'
import { RemoteRiskGV } from '@/enums/risk'
import { useStore } from '@/store'
import { isEnpriTrace, isEnterpriseEdition } from '@/utils/envfile'
import { NowProjectDescription } from '@/pages/globalVariable'
import { RiskDisposalLog } from './RiskDisposalLog'
import { BatchScopeSelector } from '@/components/BatchScopeSelector/BatchScopeSelector'
import { buildBatchScopes } from '@/components/BatchScopeSelector/batchScope'
import { apiGetRiskVerifierUid } from '../riskVerifier'
import { minWinSendToChildWin, openRiskNewWindow } from '@/utils/openWebsite'
import type { CodeRangeProps } from '@/pages/yakRunnerAuditCode/RightAuditDetail/RightAuditDetail'
import type { JumpToAuditEditorProps } from '@/pages/yakRunnerAuditCode/BottomEditorDetails/BottomEditorDetailsType'
import type { Selection } from '@/pages/yakRunnerAuditCode/RunnerTabs/RunnerTabsType'
import { getNameByPath } from '@/pages/yakRunner/utils'
import { getMainOperatorPageBodyContainer } from '@/utils/getMainOperatorPageBodyContainer'
import { type TFunction, useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { SafeMarkdown } from '@/pages/assetViewer/reportRenders/markdownRender'
import type { HTTPFlow } from '@/components/HTTPFlowTable/HTTPFlowTable'
import useGetSetState from '@/pages/pluginHub/hooks/useGetSetState'
import {
  buildRiskUploadFilter,
  countNewRiskIds,
  getDiscoveryTimeColumnFixed,
  isRiskTableInitPage,
  mergeRisksById,
  nextIncrementFromId,
  shouldSkipRiskCursorPage,
  normalizeRiskId,
} from './riskTableUtils'
import locale from 'antd/es/date-picker/locale/zh_CN'
import { RiskBatchOperationsMenu, type RiskBatchAction } from './RiskBatchOperationsMenu'

const { ipcRenderer } = window.require('electron')

export { isShowCodeScanDetail } from './riskTableUtils'

const batchRefreshMenuData: (t: TFunction) => YakitMenuItemProps[] = (t) => {
  return [
    {
      key: 'noResetRefresh',
      label: t('YakitButton.refreshOnly'),
    },
    {
      key: 'resetRefresh',
      label: t('YakitButton.resetQueryAndRefresh'),
    },
  ]
}

/**name字段里面的内容不可随意更改，与查询条件有关 */
export const SeverityMapTag = [
  {
    key: ['none'],
    value: 'title-none',
    name: '无',
    nameUi: 'YakitTag.none',
    tag: 'success',
  },
  {
    key: ['info', 'fingerprint', 'infof', 'default'],
    value: 'title-info',
    name: '信息',
    nameUi: 'YakitTag.info',
    tag: 'success',
  },
  { key: ['low'], value: 'title-low', name: '低危', nameUi: 'YakitTag.low', tag: 'warning' },
  {
    key: ['middle', 'warn', 'warning', 'medium'],
    value: 'title-middle',
    name: '中危',
    nameUi: 'YakitTag.warning',
    tag: 'info',
  },
  { key: ['high'], value: 'title-high', name: '高危', nameUi: 'YakitTag.high', tag: 'danger' },
  {
    key: ['fatal', 'critical', 'panic'],
    value: 'title-fatal',
    name: '严重',
    nameUi: 'YakitTag.critical',
    tag: 'serious',
  },
]
/**漏洞风险导出字段及其属性 */
const exportFields = (t: TFunction) => {
  return [
    {
      label: t('YakitRiskTable.title'),
      value: 'TitleVerbose',
      isDefaultChecked: true,
    },
    {
      label: 'IP',
      value: 'IP',
      isDefaultChecked: true,
    },
    {
      label: t('YakitRiskTable.level'),
      value: 'Severity',
      isDefaultChecked: true,
    },
    {
      label: t('YakitRiskTable.type'),
      value: 'Type',
      isDefaultChecked: true,
    },
    {
      label: 'URL',
      value: 'Url',
      isDefaultChecked: true,
    },
    {
      label: 'Tag',
      value: 'Tags',
      isDefaultChecked: false,
    },
    {
      label: t('YakitRiskTable.discovery_time'),
      value: 'CreatedAt',
      isDefaultChecked: true,
    },
    {
      label: t('YakitRiskTable.port_colon'),
      value: 'Port',
      isDefaultChecked: true,
    },
    {
      label: t('YakitRiskTable.vulnerability_detection'),
      value: 'Description',
      isDefaultChecked: true,
    },
    {
      label: t('YakitRiskTable.solution'),
      value: 'Solution',
      isDefaultChecked: true,
    },
    {
      label: t('YakitRiskTable.source'),
      value: 'FromYakScript',
      isDefaultChecked: false,
    },
    {
      label: t('YakitRiskTable.reverse_token'),
      value: 'ReverseToken',
      isDefaultChecked: false,
    },
    {
      label: t('YakitRiskTable.parameter'),
      value: 'Parameter',
      isDefaultChecked: false,
    },
    {
      label: 'Payload',
      value: 'Payload',
      isDefaultChecked: false,
    },
  ]
}
const yakitRiskCellStyle = (t: TFunction) => {
  return {
    [t('YakitTag.info')]: {
      font: {
        color: { rgb: '56c991' },
      },
    },
    [t('YakitTag.low')]: {
      font: {
        color: { rgb: 'ffb660' },
      },
    },
    [t('YakitTag.warning')]: {
      font: {
        color: { rgb: 'f28b44' },
      },
    },
    [t('YakitTag.high')]: {
      font: {
        color: { rgb: 'f6544a' },
      },
    },
    [t('YakitTag.critical')]: {
      font: {
        color: { rgb: 'bd2a21' },
      },
    },
  }
}

const getSeverityIcon = (Severity?: string) => {
  const severity = SeverityMapTag.filter((item) => item.key.includes(Severity || ''))[0]
  let icon = <></>
  switch (severity?.name) {
    case '信息':
      icon = <FingerprintInfoRiskColorful />
      break
    case '低危':
      icon = <LowRiskColorful />
      break
    case '中危':
      icon = <MediumRiskColorful />
      break
    case '高危':
      icon = <HighRiskColorful />
      break
    case '严重':
      icon = <CriticalRiskColorful />
      break
    default:
      icon = <DefaultRiskColorful />
      break
  }
  return {
    icon,
    tag: severity?.tag || 'default',
    name: severity?.name || Severity || '-',
    nameUi: severity?.nameUi,
  }
}
const defLimit = 20
export const YakitRiskTable: React.FC<YakitRiskTableProps> = React.memo((props) => {
  const {
    advancedQuery,
    setAdvancedQuery,
    setRiskLoading,
    renderTitle,
    riskWrapperClassName = '',
    tableVirtualResizeProps,
    yakitRiskDetailsBorder = true,
    excludeColumnsKey = [],
  } = props
  const { t, i18n, i18nRefresh } = useI18nNamespaces(['risk', 'yakitUi', 'yakitRoute'])
  const { userInfo } = useStore()
  const isEnterprise = isEnterpriseEdition()
  const [loading, setLoading] = useState<boolean>(false)
  const isUploadingRiskRef = useRef<boolean>(false)
  const exportPageContainerRef = useRef<HTMLElement>()

  const [isRefresh, setIsRefresh] = useState<boolean>(false)
  const [response, setResponse, getResponse] = useGetSetState<QueryRisksResponse>({
    Data: [],
    Pagination: { ...genDefaultPagination(20) },
    Total: 0,
  })
  const [scrollToIndex, setScrollToIndex] = useState<number>()
  const [keywords, setKeywords] = useState<string>('')
  const [type, setType] = useState<'all' | 'unread'>('all')
  const [allCheck, setAllCheck] = useState<boolean>(false)
  const [localSelectList, setSelectList] = useState<Risk[]>([])
  const { aiRiskSelection, focusRiskId, onFocusRiskIdConsumed } = props
  const aiSelectedIds = useMemo(() => new Set(aiRiskSelection?.ids), [aiRiskSelection?.ids])
  const selectList = aiRiskSelection
    ? response.Data.filter((risk) => aiSelectedIds.has(String(risk.Id)))
    : localSelectList
  const emptyAIQuery =
    !!aiRiskSelection && (aiRiskSelection.selectedOnly ? !aiRiskSelection.ids.length : !!aiRiskSelection.emptyBase)
  const tableData = aiRiskSelection?.selectedOnly ? selectList : response.Data
  const aiQueryKey = aiRiskSelection?.selectedOnly ? aiRiskSelection.ids.join(',') : undefined
  const [currentSelectItem, setCurrentSelectItem, getCurrentSelectItem] = useGetSetState<Risk>()
  const [disposalRefreshKey, setDisposalRefreshKey] = useState(0)
  const [query, setQuery] = useControllableValue<QueryRisksRequest>(props, {
    defaultValue: cloneDeep(defQueryRisksRequest),
    valuePropName: 'query',
    trigger: 'setQuery',
  })

  const [exportDataKey, setExportDataKey] = useState<string[]>([])

  const [riskTypeVerbose, setRiskTypeVerbose] = useState<FieldName[]>([])
  const [tag, setTag] = useState<FieldGroup[]>([])

  const [interval, setInterval] = useState<number | undefined>(undefined) // 控制 Interval
  const [offsetDataInTop, setOffsetDataInTop, getOffsetDataInTop] = useGetSetState<Risk[]>([])
  const [allTotal, setAllTotal] = useControllableValue<number>(props, {
    defaultValue: 0,
    valuePropName: 'allTotal',
    trigger: 'setAllTotal',
  })

  const riskTableRef = useRef<HTMLDivElement>(null)
  const [inViewport = true] = useInViewport(riskTableRef)

  const prePage = useRef<number>(0)
  const afterId = useRef<Risk['Id']>(0)
  const beforeId = useRef<Risk['Id']>(0)
  const tableRef = useRef<any>(null)
  const defLimitRef = useRef<number>(defLimit)
  const limitRef = useRef<number>(defLimit)
  const tableBodyHeightRef = useRef<number>(0)
  const isInitRequestRef = useRef<boolean>(true)
  const listQueryEpochRef = useRef<number>(0)
  /** 当前筛选下至少完成过一次列表请求；未完成前缺行只是还没加载，不能当成定位失败 */
  const listSettledRef = useRef(false)
  const missedFocusRiskIdRef = useRef<string>()
  const incrementInFlightRef = useRef<boolean>(false)
  const mountedRef = useRef<boolean>(true)
  const loadingTimerRef = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (loadingTimerRef.current) clearTimeout(loadingTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!aiRiskSelection) return
    listQueryEpochRef.current += 1
    // 视图切换会先清空列表。旧的 settled 不能拿来判定这次聚焦失败
    listSettledRef.current = false
    setResponse((current) => ({
      ...current,
      Data: aiRiskSelection.selectedOnly ? current.Data.filter((risk) => aiSelectedIds.has(String(risk.Id))) : [],
    }))
    setCurrentSelectItem(undefined)
  }, [aiQueryKey, aiRiskSelection?.emptyBase])

  // 选中插件的数量
  const selectNum = useMemo(() => {
    if (allCheck) return allTotal
    else return selectList.length
  }, [allCheck, selectList, allTotal])
  useEffect(() => {
    if (inViewport) {
      getRiskType()
      getRiskTags()
    }
    emiter.on('onRefRiskList', onRefRiskList)
    return () => {
      emiter.off('onRefRiskList', onRefRiskList)
    }
  }, [inViewport])
  useDebounceEffect(
    () => {
      // 初次不通过此处请求数据
      if (!isInitRequestRef.current) {
        onRefRiskList()
      }
    },
    [query, type, aiQueryKey, aiRiskSelection?.emptyBase],
    {
      wait: 200,
      leading: true,
    },
  )
  useEffect(() => {
    // 组件存在既不卸载
    emiter.on('onRefreshQueryNewRisk', onStartInterval)
    return () => {
      emiter.off('onRefreshQueryNewRisk', onStartInterval)
    }
  }, [])

  useInterval(() => {
    if (beforeId.current) {
      getIncrementInTop()
    }
  }, interval)

  const intervalRedDot = useCreation(() => {
    return offsetDataInTop.length && !interval ? 1000 : undefined
  }, [offsetDataInTop, interval])
  useInterval(() => {
    const scrollTop = getScrollTop()
    if (inViewport && scrollTop < 10 && getOffsetDataInTop().length > 0) {
      const offsetRows = getOffsetDataInTop()
      setOffsetDataInTop([])
      prependRisksToTable(offsetRows)
    }
  }, intervalRedDot)
  /**开启实时数据刷新 */
  const onStartInterval = useMemoizedFn(() => {
    setInterval(1000)
  })
  const getScrollTop = useMemoizedFn(() => {
    return tableRef.current?.containerRef?.scrollTop || 0
  })
  const prependRisksToTable = useMemoizedFn((incoming: Risk[]) => {
    const prev = getResponse()
    const nextData = mergeRisksById(incoming, prev.Data, 'prepend')
    setResponse({
      ...prev,
      Data: nextData,
    })
    if (allCheck) setSelectList(nextData)
  })
  /**获取滚动条在顶部的数据 */
  const getIncrementInTop = useMemoizedFn(() => {
    if (emptyAIQuery) return
    if (query.Pagination.Order === 'asc' || query.Pagination.OrderBy !== 'id') {
      // 升序时，顶部不实时刷新，避免数据混乱
      // 排序字段为Id才实时刷新数据
      return
    }
    const fromId = afterId.current
    if (!fromId) return
    const scrollTop = getScrollTop()
    if (inViewport && scrollTop < 10 && getOffsetDataInTop().length > 0) {
      const offsetRows = getOffsetDataInTop()
      setOffsetDataInTop([])
      prependRisksToTable(offsetRows)
      return
    }
    if (incrementInFlightRef.current) return
    incrementInFlightRef.current = true
    const epoch = listQueryEpochRef.current
    const params: QueryRisksRequest = {
      ...getQuery(),
      Pagination: {
        Limit: 20,
        Page: 1,
        Order: query.Pagination.Order,
        OrderBy: query.Pagination.OrderBy,
      },
      FromId: fromId,
    }
    apiQueryRisksIncrementOrderDesc(params)
      .then((rsp) => {
        if (epoch !== listQueryEpochRef.current) return
        const newData = getResData(rsp.Data)
        if (newData.length === 0) {
          serverPushStatus && setInterval(undefined)
          return
        }
        afterId.current = nextIncrementFromId(newData, afterId.current)
        const existing = [...getOffsetDataInTop(), ...getResponse().Data]
        const added = countNewRiskIds(newData, existing)
        if (added > 0) {
          getTotal()
        }
        if (inViewport && getScrollTop() < 10) {
          const cached = getOffsetDataInTop()
          setOffsetDataInTop([])
          prependRisksToTable(mergeRisksById(newData, cached, 'prepend'))
          return
        }
        setOffsetDataInTop(mergeRisksById(newData, getOffsetDataInTop(), 'prepend'))
      })
      .finally(() => {
        incrementInFlightRef.current = false
      })
  })
  const columns: ColumnsTypeProps[] = useCreation<ColumnsTypeProps[]>(() => {
    const riskTypeVerboseTable = mergeFieldNames({ Values: riskTypeVerbose }).map((item) => ({
      value: item.Verbose,
      label: item.Verbose,
      total: item.Total,
    }))
    let tagTable: FiltersItemProps[] = tag.map((item) => ({
      value: item.Name,
      label: item.Name,
      total: item.Total,
    }))
    if (isEnterprise) {
      const mergedTags = new Map<string, FiltersItemProps>(
        DISPOSAL_STATUS_OPTIONS.map((item) => [item.value, { value: item.value, label: t(item.labelKey) }]),
      )
      tagTable.forEach((item) => {
        if (!item.value.trim()) return
        mergedTags.set(item.value, { ...item, label: mergedTags.get(item.value)?.label ?? item.label })
      })
      tagTable = Array.from(mergedTags.values())
    }
    const severityFilters = [
      { value: 'critical', label: t('YakitTag.critical') },
      { value: 'high', label: t('YakitTag.high') },
      { value: 'warning', label: t('YakitTag.warning') },
      { value: 'low', label: t('YakitTag.low') },
      { value: 'info', label: t('YakitTag.info') },
      { value: 'none', label: t('YakitTag.none') },
    ]
    const columnArr: ColumnsTypeProps[] = [
      {
        title: t('YakitTable.order'),
        dataKey: 'Id',
        fixed: 'left',
        ellipsis: false,
        width: 96,
        enableDrag: false,
        sorterProps: {
          sorter: true,
          sorterKey: 'id',
        },
      },
      {
        title: t('YakitRiskTable.title'),
        dataKey: 'TitleVerbose',
        filterProps: {
          filterKey: 'Title',
          filtersType: 'input',
          filterIcon: <SearchOutlined className={styles['filter-icon']} color="currentColor" />,
        },
        render: (_, record) =>
          (i18n.language === 'en' ? record.Title || record?.TitleVerbose : record?.TitleVerbose || record.Title) || '-',
      },
      {
        title: t('YakitRiskTable.type'),
        dataKey: 'RiskTypeVerbose',
        filterProps: {
          filterKey: 'RiskTypeList',
          filtersType: 'select',
          filterMultiple: true,
          filters: riskTypeVerboseTable,
        },
        render: (text, record: Risk) =>
          isEnterprise ? (
            <div
              className={styles['table-tag']}
              onClick={(e) => {
                e.stopPropagation()
                onOpenRiskEdit(record)
              }}
            >
              <span>{text || record.RiskType || '-'}</span>
              <ChevronDownOutlined className={styles['table-tag-icon']} color="currentColor" />
            </div>
          ) : (
            text || record.RiskType || '-'
          ),
      },
      ...(isEnterprise
        ? [
            {
              title: t('YakitRiskTable.cvss_score'),
              dataKey: 'SeverityScore',
              width: 120,
              align: 'center' as const,
              render: (_text: unknown, record: Risk) => {
                const score = typeof record.SeverityScore === 'number' ? record.SeverityScore : undefined
                return (
                  <div
                    className={styles['table-tag']}
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpenRiskEdit(record)
                    }}
                  >
                    <span>{score !== undefined ? score : '-'}</span>
                    <ChevronDownOutlined className={styles['table-tag-icon']} color="currentColor" />
                  </div>
                )
              },
            },
          ]
        : []),
      {
        title: t('YakitRiskTable.level'),
        dataKey: 'Severity',
        width: 100,
        align: 'center',
        render: (_, i: Risk) => {
          const title = SeverityMapTag.filter((item) => item.key.includes(i.Severity || ''))[0]
          const severityTag = (
            <YakitTag color={title?.tag as YakitTagColor} className={styles['table-severity-tag']}>
              {title ? t(title.nameUi) : i.Severity || '-'}
            </YakitTag>
          )
          return isEnterprise ? (
            <div
              className={styles['table-tag']}
              onClick={(e) => {
                e.stopPropagation()
                onOpenRiskEdit(i)
              }}
            >
              {severityTag}
              <ChevronDownOutlined className={styles['table-tag-icon']} color="currentColor" />
            </div>
          ) : (
            severityTag
          )
        },
        filterProps: {
          filterKey: 'SeverityList',
          filtersType: 'select',
          filterMultiple: true,
          filters: severityFilters,
        },
      },
      {
        title: 'IP',
        dataKey: 'IP',
        width: 120,
        filterProps: {
          filterKey: 'Network',
          filtersType: 'input',
          filterIcon: <SearchOutlined className={styles['filter-icon']} color="currentColor" />,
        },
      },
      {
        title: 'Url',
        dataKey: 'Url',
      },
      {
        title: t('YakitRiskTable.disposal_status'),
        dataKey: 'Tags',
        filterProps: {
          filterKey: 'TagList',
          filtersType: 'select',
          filterMultiple: true,
          filters: tagTable,
        },
        minWidth: 120,
        render: (text, record: Risk) =>
          isEnterprise ? (
            <div
              className={styles['table-tag']}
              onClick={(e) => {
                e.stopPropagation()
                onOpenRiskEdit(record)
              }}
            >
              <span>{formatDisposalStatusDisplay(text, t)}</span>
              <ChevronDownOutlined className={styles['table-tag-icon']} color="currentColor" />
            </div>
          ) : (
            <div
              className={styles['table-tag']}
              onClick={(e) => {
                e.stopPropagation()
                onOpenSelect(record)
              }}
            >
              <span>{text ? text.replaceAll('|', ',') : '-'}</span>
              <ChevronDownOutlined className={styles['table-tag-icon']} color="currentColor" />
            </div>
          ),
      },
      {
        title: t('YakitRiskTable.discovery_time'),
        dataKey: 'CreatedAt',
        fixed: aiRiskSelection ? undefined : getDiscoveryTimeColumnFixed(excludeColumnsKey),
        filterProps: {
          filterKey: 'CreatedAt',
          filtersType: 'dateTime',
        },
        render: (text) => (text ? formatTimestamp(text) : '-'),
      },
      {
        title: t('YakitTable.action'),
        dataKey: 'action',
        width: aiRiskSelection ? 70 : 140,
        fixed: 'right',
        render: (text, record: Risk, index) => {
          const isSelected = aiSelectedIds.has(String(record.Id))
          return aiRiskSelection ? (
            <AIResourceSelectionButton
              t={t}
              selected={isSelected}
              className={styles['ai-risk-toggle']}
              onClick={(event) => {
                event.stopPropagation()
                aiRiskSelection.onChange([record], !isSelected)
              }}
            />
          ) : (
            <>
              <YakitButton
                type="text"
                danger
                onClick={(e) => {
                  e.stopPropagation()
                  onRemoveSingle(record.Id)
                }}
                icon={<TrashOutlined color="currentColor" />}
              />
              <Divider type="vertical" />
              <Tooltip
                title={t('YakitRiskTable.retest')}
                destroyOnHidden={true}
                styles={{ root: { paddingBottom: 0 } }}
                placement="top"
              >
                <YakitButton
                  type="text"
                  onClick={(e) => {
                    e.stopPropagation()
                    onRetest(record)
                  }}
                  icon={<PlayOutlined color="currentColor" />}
                />
              </Tooltip>
              <Divider type="vertical" />
              <Tooltip
                title={t('YakitRiskTable.false_positive_feedback')}
                destroyOnHidden={true}
                styles={{ root: { paddingBottom: 0 } }}
                placement="top"
              >
                <UploadOutlined
                  className={styles['misstatement-icon']}
                  onClick={(e) => {
                    e.stopPropagation()
                    onClickRiskFeedbackToOnline(record)
                  }}
                  color="currentColor"
                />
              </Tooltip>
            </>
          )
        },
      },
    ]
    return columnArr.filter((ele) => !excludeColumnsKey.includes(ele.dataKey))
  }, [riskTypeVerbose, tag, excludeColumnsKey, i18nRefresh, isEnterprise, aiRiskSelection, aiSelectedIds])

  /**误报上传 start */
  const [misstatementVisible, setMisstatementVisible] = useState<boolean>(false)
  const misstatementHintCache = useRef<boolean>(false)
  const riskFeedbackToOnlineParams = useRef<UploadRiskToOnlineRequest>()
  useEffect(() => {
    getRemoteValue(RemoteRiskGV.RiskMisstatementNoPrompt).then((res) => {
      misstatementHintCache.current = res === 'true'
    })
  }, [])
  const handleMisstatementHint = (isOk: boolean, cache: boolean) => {
    if (isOk) {
      misstatementHintCache.current = cache
      fetchMisstatement()
    }
    setMisstatementVisible(false)
  }
  const onClickRiskFeedbackToOnline = useMemoizedFn((record: Risk) => {
    if (!userInfo.isLogin) {
      yakitNotify('info', t('YakitRiskTable.please_login_first'))
      return
    }
    riskFeedbackToOnlineParams.current = {
      Token: userInfo.token,
      Hash: [record.Hash],
    }
    if (!misstatementHintCache.current) {
      setMisstatementVisible(true)
    } else {
      fetchMisstatement()
    }
  })
  const fetchMisstatement = () => {
    const params = riskFeedbackToOnlineParams.current
    if (params) {
      apiRiskFeedbackToOnline(params).then(() => {
        yakitNotify('success', t('YakitRiskTable.feedback_success'))
      })
    }
  }
  /**误报上传 end */

  /**复测 */
  const onRetest = useMemoizedFn((record: Risk) => {
    if (record.YakScriptUUID || record.FromYakScript) {
      grpcFetchLocalPluginDetail({ Name: record.FromYakScript || '', UUID: record.YakScriptUUID }).then(
        (yakScript: YakScript) => {
          const info = {
            route: YakitRoute.Plugin_Hub,
            params: {
              tabActive: 'local',
              detailInfo: {
                uuid: yakScript.UUID,
                name: yakScript.ScriptName,
                isCorePlugin: !!yakScript?.IsCorePlugin,
              },
            } as PluginHubPageInfoProps,
          }
          emiter.emit('openPage', JSON.stringify(info))
        },
      )
    } else {
      yakitNotify('error', t('YakitRiskTable.vulnerability_not_scanned_by_plugin'))
    }
  })
  const onRefRiskList = useDebounceFn(
    () => {
      limitRef.current = defLimitRef.current
      setOffsetDataInTop([])
      update(1)
      getTotal()
      getRiskType()
      getRiskTags()
    },
    { wait: 200, leading: true },
  ).run
  const getRiskType = useMemoizedFn(() => {
    apiQueryAvailableRiskType().then(setRiskTypeVerbose)
  })
  const getRiskTags = useMemoizedFn(() => {
    apiQueryRiskTags().then((res) => {
      setTag(res.RiskTags)
    })
  })
  const onOpenSelect = useMemoizedFn((record: Risk) => {
    const m = showYakitModal({
      title: (modalT) => (
        <div className="content-ellipsis">
          {modalT('YakitTable.order')}【{record.Id}】- {record.TitleVerbose || record.Title}
        </div>
      ),
      content: <YakitRiskSelectTag info={record} onClose={() => m.destroy()} onSave={onSaveTags} />,
      footer: null,
      onCancel: () => {
        m.destroy()
      },
    })
  })
  const onSaveTags = useMemoizedFn((info: Risk) => {
    const params: SetTagForRiskRequest = {
      Id: info.Id,
      Hash: info.Hash,
      Tags: info.Tags ? info.Tags.split('|') : [],
    }
    apiSetTagForRisk(params).then(() => {
      const index = response.Data.findIndex((item) => item.Id === info.Id)
      if (index === -1) return
      response.Data[index] = {
        ...info,
      }
      setResponse({
        ...response,
        Data: [...response.Data],
      })
      getRiskTags()
    })
  })
  const onOpenRiskEdit = useMemoizedFn((record: Risk) => {
    const m = showYakitModal({
      maskClosable: false,
      title: (modalT) => (
        <div className="content-ellipsis">
          {modalT('YakitTable.order')}【{record.Id}】- {record.TitleVerbose || record.Title}
        </div>
      ),
      content: <YakitRiskEditForm info={record} onClose={() => m.destroy()} onSave={onSaveRiskEdit} />,
      footer: null,
      onCancel: () => {
        m.destroy()
      },
    })
  })
  const onSaveRiskEdit = useMemoizedFn((info: Risk, scope?: Pick<BatchSetRiskTagsRequest, 'Ids' | 'Filter'>) => {
    const cvss = typeof info.SeverityScore === 'number' ? info.SeverityScore : undefined
    if (cvss === undefined) {
      yakitNotify('error', t('YakitRiskTable.enter_cvss'))
      return
    }
    const riskType = info.RiskTypeVerbose || info.RiskType || ''
    const disposalList = getDisposalStatusFromTags(info.Tags)
    const disposalStatus = disposalList.join('|')
    const severity = cvss === 0 && info.Severity ? info.Severity : cvssToSeverityLevel(cvss).severity
    const isRepaired = disposalList.includes(DISPOSAL_STATUS_REPAIRED)
    const params: BatchSetRiskTagsRequest = {
      ...(scope || { Filter: getQuery(), Ids: [info.Id] }),
      Token: userInfo.token,
      RiskTypeVerbose: riskType,
      SeverityScore: cvss,
      SetSeverity: severity,
      SetTags: disposalList,
      VerifierUid: isRepaired ? info.VerifierUid || info.Verifier : undefined,
      FixTime: isRepaired ? info.FixTime : undefined,
      FixSuggestion: isRepaired ? info.FixSuggestion : undefined,
      TagReason: isRepaired ? undefined : info.TagReason,
    }
    return apiBatchSetRiskTags(params).then((result) => {
      if (scope) {
        try {
          onRefRiskList()
          emiter.emit('onRefRiskFieldGroup')
        } catch (error) {
          yakitNotify('error', t('BatchScopeSelector.refreshFailed', { error: String(error) }))
        }
        return result
      }
      const current = getResponse()
      const index = current.Data.findIndex((item) => item.Id === info.Id)
      if (index === -1) return
      const nextData = [...current.Data]
      const updatedRisk: Risk = {
        ...info,
        RiskType: riskType,
        RiskTypeVerbose: riskType,
        SeverityScore: cvss,
        Severity: severity,
        Tags: disposalStatus,
        Verifier: isRepaired ? info.Verifier : undefined,
        VerifierUid: isRepaired ? info.VerifierUid || info.Verifier : undefined,
        FixTime: isRepaired ? info.FixTime : undefined,
        FixSuggestion: isRepaired ? info.FixSuggestion : undefined,
        TagReason: isRepaired ? undefined : info.TagReason,
      }
      nextData[index] = updatedRisk
      setResponse({
        ...current,
        Data: nextData,
      })
      setSelectList((selected) => selected.map((item) => (item.Id === updatedRisk.Id ? updatedRisk : item)))
      if (getCurrentSelectItem()?.Id === updatedRisk.Id) {
        setCurrentSelectItem(updatedRisk)
        setDisposalRefreshKey((key) => key + 1)
      }
      getRiskType()
      getRiskTags()
      return result
    })
  })
  const onRemoveSingle = useMemoizedFn((id) => {
    apiDeleteRisk({ Id: id }).then(() => {
      const current = getResponse()
      setResponse({
        ...current,
        Data: current.Data.filter((item) => item.Id !== id),
      })
      emiter.emit('onRefRiskFieldGroup')
    })
  })
  /** 删除后保留筛选条件，重新查询列表与统计。 */
  const onRemove = useMemoizedFn((removeQuery: DeleteRiskRequest) => {
    setRiskLoading(true)
    return apiDeleteRisk(removeQuery)
      .then(() => {
        onRefRiskList()
        emiter.emit('onRefRiskFieldGroup')
      })
      .finally(() =>
        setTimeout(() => {
          setRiskLoading(false)
        }, 200),
      )
  })
  const onUploadRiskData = useMemoizedFn(async (ids?: Risk['Id'][]) => {
    if (isUploadingRiskRef.current) {
      yakitNotify('warning', t('YakitRiskTable.uploadInProgress'))
      return
    }
    if (!userInfo.isLogin || !userInfo.token) {
      yakitNotify('warning', t('YakitRiskTable.uploadLoginRequired'))
      return
    }
    if (!NowProjectDescription?.ProjectName) {
      yakitNotify('warning', t('YakitRiskTable.uploadMissingProject'))
      return
    }
    if (!isEnpriTrace()) return

    const { ProjectName, ExternalModule, ExternalProjectCode } = NowProjectDescription
    isUploadingRiskRef.current = true
    yakitNotify('info', t('YakitRiskTable.uploadingData'))
    try {
      const response = await apiUploadRiskToOnlineBatch({
        ToOnlineWhere: {
          Token: userInfo.token,
          ProjectName,
          ExternalModule,
          ExternalProjectCode,
        },
        UploadRisksWhere: buildRiskUploadFilter(cloneDeep(getQuery()), allTotal, ids),
      })
      const SuccessCount = Number(response.SuccessCount) || 0
      const FailedCount = Number(response.FailedCount) || 0
      const message = t('YakitRiskTable.uploadResult', { SuccessCount, FailedCount })
      yakitNotify(FailedCount === 0 ? 'success' : SuccessCount === 0 ? 'error' : 'warning', message)
    } catch (error: any) {
      const errorMessage = error?.message || `${error}`
      const isUnsupported = error?.code === 12 || /UNIMPLEMENTED/i.test(errorMessage)
      yakitNotify(
        'error',
        isUnsupported
          ? t('YakitRiskTable.uploadUnsupported')
          : t('YakitRiskTable.uploadFailed', { error: errorMessage }),
      )
    } finally {
      isUploadingRiskRef.current = false
    }
  })
  const onBatchAction = useMemoizedFn((key: RiskBatchAction) => {
    if (selectNum === 0) return
    const scope = allCheck ? { Filter: cloneDeep(getQuery()) } : { Ids: selectList.map((item) => item.Id) }
    switch (key) {
      case 'upload-data':
        if (!isEnpriTrace() || !userInfo.isLogin) return
        void onUploadRiskData(allCheck ? undefined : selectList.map((item) => item.Id))
        break
      case 'modify-mark': {
        if (!isEnterpriseEdition()) return
        const currentFilter = cloneDeep(getQuery())
        const batchFilter: QueryRisksRequest = {
          ...currentFilter,
          Ids: allCheck ? currentFilter.Ids || [] : selectList.map((item) => item.Id),
          FromId: 0,
          UntilId: 0,
        }
        const batchEditInfo =
          !allCheck && selectList.length === 1
            ? cloneDeep(selectList[0])
            : { Id: 0, Hash: '', IP: '', Title: '', RiskType: '', CreatedAt: 0 }
        const m = showYakitModal({
          title: (modalT) => modalT('YakitRiskTable.batch_modify_mark'),
          closable: false,
          keyboard: false,
          maskClosable: false,
          footer: null,
          onCancel: () => m.destroy(),
          content: (
            <YakitRiskEditForm
              info={batchEditInfo}
              batchCount={selectNum}
              onClose={() => m.destroy()}
              onSave={async (info) => {
                await onSaveRiskEdit(info, scope)
              }}
              batchScope={{
                total: selectNum,
                execute: async (info, range) => {
                  const result = await onSaveRiskEdit(info, {
                    Filter: {
                      ...batchFilter,
                      Pagination: {
                        ...batchFilter.Pagination,
                        Page: range.page,
                        Limit: range.limit,
                        OrderBy: batchFilter.Pagination?.OrderBy || 'id',
                        Order: batchFilter.Pagination?.Order || 'desc',
                      },
                    },
                  })
                  if (!result) throw new Error(t('BatchScopeSelector.missingResult'))
                  return result
                },
              }}
            />
          ),
        })
        break
      }
      case 'delete': {
        let removing = false
        const m = YakitModalConfirm({
          title: (modalT) => modalT('YakitRiskTable.confirm_delete_selected_risks'),
          maskClosable: false,
          onOk: async () => {
            if (removing) return
            removing = true
            try {
              await onRemove(scope)
              m.destroy()
            } catch {
              // 保留确认时的选择范围，允许失败后重试。
            } finally {
              removing = false
            }
          },
          onCancel: () => m.destroy(),
        })
        break
      }
      case 'export-csv':
        onExportCSV()
        break
      case 'export-html':
        onExportHTML()
        break
      default:
        break
    }
  })
  const onExportCSV = useMemoizedFn(() => {
    if (+response.Total === 0) return
    const exportSelection = {
      allCheck,
      selectList: cloneDeep(selectList),
      query: cloneDeep(getQuery()),
      allTotal,
    }
    exportPageContainerRef.current = getMainOperatorPageBodyContainer()
    const exportValue = exportFields(t).map((item) => ({ title: item.label, key: item.value }))
    const initCheckFields = exportFields(t)
      .filter((ele) => ele.isDefaultChecked)
      .map((item) => ({ title: item.label, key: item.value }))
    const m = showYakitModal({
      title: (modalT) => modalT('YakitRiskTable.select_export_fields'),
      content: (
        <ExportSelect
          exportValue={exportValue}
          initCheckValue={initCheckFields}
          setExportTitle={(v: string[]) => {
            setExportDataKey([...v])
          }}
          exportKey={RemoteGV.RiskExportFields}
          getData={() => getExcelData(exportSelection)}
          onClose={() => m.destroy()}
          fileName={t('YakitRoute.vulnerabilityAndrisk')}
          getContainer={exportPageContainerRef.current}
        />
      ),
      onCancel: () => {
        m.destroy()
      },
      footer: null,
      width: 750,
      getContainer: exportPageContainerRef.current,
    })
  })
  const formatJson = (filterVal, jsonData) => {
    return jsonData.map((v, index) =>
      filterVal.map((j) => {
        if (j === 'Tags') {
          const value = v['Tags'] || ''
          return value.replaceAll('|', ',')
        }
        if (j === 'FromYakScript') {
          const value = v['FromYakScript'] || t('YakitRiskTable.vulnerability_detection')
          return value
        }
        if (j === 'TitleVerbose') {
          const value = v['TitleVerbose'] || v['Title'] || ''
          return value
        }
        if (j === 'Type') {
          const value = v['RiskTypeVerbose'] || v['RiskType'] || ''
          return value.replaceAll('NUCLEI-', '')
        }
        if (j === 'Severity') {
          const title = SeverityMapTag.filter((item) => item.key.includes(v['Severity'] || ''))[0]
          return title ? t(title.nameUi) : v['Severity'] || '-'
        }
        if (j === 'CreatedAt') {
          return formatTimestamp(v[j])
        }
        if (['Request', 'Response'].includes(j)) {
          return Buffer.from(v[j]).toString('utf8')
        }
        return v[j]
      }),
    )
  }
  const getExcelData = useMemoizedFn(
    (selection: { allCheck: boolean; selectList: Risk[]; query: QueryRisksRequest; allTotal: number }) => {
      const { allCheck, selectList, query, allTotal } = selection
      return new Promise((resolve, reject) => {
        let exportData: any = []
        const header: string[] = []
        const filterVal: string[] = []
        exportDataKey.forEach((item) => {
          const itemData = exportFields(t).filter((itemIn) => itemIn.value === item)[0]
          header.push(itemData.label)
          filterVal.push(itemData.value)
        })
        const number = filterVal.findIndex((ele) => ele === 'Severity')
        let optsSingleCellSetting = {}
        if (number !== -1) {
          optsSingleCellSetting = {
            c: number, // 第*列，
            colorObj: yakitRiskCellStyle(t), // 字体颜色设置
          }
        }
        const resolveData = {
          header,
          optsSingleCellSetting,
        }
        if (allCheck || selectList.length === 0) {
          const exportQuery: QueryRisksRequest = {
            ...query,
            Pagination: {
              ...query.Pagination,
              Page: 1,
              Limit: allTotal,
            },
          }
          apiQueryRisks(exportQuery)
            .then((res) => {
              exportData = formatJson(filterVal, res.Data)
              resolve({
                ...resolveData,
                exportData,
                response: res,
              })
            })
            .catch(reject)
        } else {
          exportData = formatJson(filterVal, selectList)
          resolve({
            ...resolveData,
            exportData,
            response: {
              Total: selectList.length,
              Data: selectList,
              Pagination: {
                Page: 1,
                Limit: selectList.length,
                OrderBy: query.Pagination.OrderBy,
                Order: query.Pagination.Order,
              },
            },
          })
        }
      })
    },
  )
  const onExportHTML = useMemoizedFn(async () => {
    if (+response.Total === 0) return
    setRiskLoading(true)
    let risks: Risk[] = []
    if (allCheck || selectList.length === 0) {
      const exportQuery: QueryRisksRequest = {
        ...getQuery(),
        Pagination: {
          ...query.Pagination,
          Page: 1,
          Limit: allTotal,
        },
      }
      const res = await apiQueryRisks(exportQuery)
      risks = [...res.Data]
    } else {
      risks = [...selectList]
    }
    const newRisks = risks.map((ele) => ({
      ...ele,
      RequestString: Buffer.from(ele.Request || new Uint8Array()).toString('utf8'),
      ResponseString: Buffer.from(ele.Response || new Uint8Array()).toString('utf8'),
    }))
    const htmlContent =
      i18n.language === 'zh'
        ? getHtmlTemplate()
        : i18n.language === 'zh-TW'
          ? getHtmlZhTWTemplate()
          : getHtmlEnTemplate()
    const params: ExportHtmlProps = {
      htmlContent,
      fileName: `riskTable-${moment().valueOf()}`,
      data: newRisks,
    }
    apiExportHtml(params).catch((error) => {
      yakitNotify('error', `${t('YakitRiskTable.export_html_failed')}${error}`)
    })
    setTimeout(() => {
      setRiskLoading(false)
    }, 200)
  })
  const onRefreshMenuSelect = useMemoizedFn((key: string) => {
    switch (key) {
      case 'noResetRefresh':
        onRefRiskList()
        break
      case 'resetRefresh':
        onResetRefresh()
        break
      default:
        break
    }
  })
  /**条件变化会自动查询新数据 */
  const onResetRefresh = useMemoizedFn(() => {
    setQuery(cloneDeep(defQueryRisksRequest))
  })
  const onTableChange = useMemoizedFn((page: number, limit: number, newSort: SortProps, filter: any) => {
    const sort = { ...newSort }
    if (sort.order === 'none') {
      sort.order = 'desc'
      sort.orderBy = 'id'
    }
    const newQuery = {
      ...query,
      ...filter,
      Pagination: {
        ...query.Pagination,
        Order: sort.order,
        OrderBy: sort.orderBy,
      },
    }
    setOffsetDataInTop([]) // 排序条件变化，清空缓存的实时数据
    setQuery(newQuery)
    limitRef.current = defLimitRef.current
  })

  const getQueryNetwork = useMemoizedFn((network: string, ipList: string[]) => {
    let ip = network
    if (ipList.length > 0) {
      ip = ip ? `${ip},${ipList.join(',')}` : ipList.join(',')
    }
    return ip
  })

  const getQuery = useMemoizedFn(() => {
    const finalParams: QueryRisksRequest = {
      ...query,
      RiskType: query.RiskTypeList ? query.RiskTypeList.join(',') : '',
      Severity: query.SeverityList ? query.SeverityList.join(',') : '',
      Tags: query.TagList ? query.TagList.join('|') : '',
      Network: getQueryNetwork(query.Network, query.IPList || []),
      IsRead: type === 'all' ? '' : 'false',
      AfterCreatedAt: query.CreatedAt ? query.CreatedAt[0] : undefined,
      BeforeCreatedAt: query.CreatedAt ? query.CreatedAt[1] : undefined,
    }
    if (aiRiskSelection?.selectedOnly) {
      finalParams.RuntimeId = undefined
      finalParams.RuntimeIds = undefined
      finalParams.Ids = aiRiskSelection.ids
    }
    return finalParams
  })
  const getResData = useMemoizedFn((data: Risk[]) => {
    return (data || []).map((ele) => ({
      ...ele,
      Id: normalizeRiskId(ele.Id),
      cellClassName: ele.IsRead ? '' : styles['yakit-risk-table-cell-unread'],
    }))
  })
  const update = useMemoizedFn((page?: number) => {
    const paginationProps = {
      ...query.Pagination,
      Page: 1,
      Limit: limitRef.current,
    }
    const finalParams: QueryRisksRequest = {
      ...getQuery(),
      Pagination: paginationProps,
    }
    const isInit = isRiskTableInitPage(page)
    const order = query.Pagination.Order
    if (shouldSkipRiskCursorPage(isInit, order, afterId.current, beforeId.current)) {
      return
    }
    if (order === 'asc') {
      finalParams.FromId = isInit ? 0 : afterId.current
    } else {
      finalParams.UntilId = isInit ? 0 : beforeId.current
    }
    if (isInit) {
      listQueryEpochRef.current += 1
      listSettledRef.current = false
      prePage.current = 0
      afterId.current = 0
      beforeId.current = 0
      setOffsetDataInTop([])
    }
    const epoch = listQueryEpochRef.current

    const request = emptyAIQuery
      ? Promise.resolve({ Data: [], Total: 0, Pagination: paginationProps } as QueryRisksResponse)
      : apiQueryRisks(finalParams)
    request
      .then((res) => {
        if (epoch !== listQueryEpochRef.current) return
        if (!mountedRef.current) return
        listSettledRef.current = true
        const resData = getResData(res.Data)
        const d = isInit ? mergeRisksById(resData, [], 'append') : mergeRisksById(resData, getResponse().Data, 'append')
        prePage.current += 1
        setResponse({
          ...res,
          // 已选列表沿用首屏无游标查询的总数，后续游标页的 Total 仅表示剩余数量。
          Total: aiRiskSelection?.selectedOnly && !isInit ? getResponse().Total : res.Total,
          Data: d,
          Pagination: {
            ...res.Pagination,
            Page: prePage.current, // 虚假的page，只是为了让表格滚动加载下一页数据
          },
        })
        if (isInit) {
          setIsRefresh(!isRefresh)
          setSelectList([])
          setAllCheck(false)
          // 首屏刷新会跟着聚焦一起发生。已经打开的风险还在新数据里时保持详情，避免先打开再被清掉。
          const current = getCurrentSelectItem()
          const next = current ? d.find((item) => String(item.Id) === String(current.Id)) : undefined
          setCurrentSelectItem(next)
        } else {
          if (allCheck) {
            setSelectList(d)
          }
        }

        limitRef.current = defLimit
        const firstId = resData[0]?.Id ?? 0
        const lastId = resData[resData.length - 1]?.Id ?? 0
        if (order === 'asc') {
          if (isInit) {
            beforeId.current = firstId
            onTableResize(undefined, tableBodyHeightRef.current)
          }
          if (lastId) afterId.current = lastId
        } else {
          if (isInit) {
            afterId.current = firstId
            onTableResize(undefined, tableBodyHeightRef.current)
          }
          if (lastId) beforeId.current = lastId
        }
      })
      .finally(() => {
        if (!mountedRef.current) return
        if (loadingTimerRef.current) clearTimeout(loadingTimerRef.current)
        loadingTimerRef.current = setTimeout(() => setLoading(false), 300)
      })
  })
  /**
   * 1.获取所有数据，带查询条件
   * 2.获取数据总数，因为有FromId/UntilId字段查询回来的总数并不是真正的总数
   */
  const getTotal = useMemoizedFn(() => {
    const epoch = listQueryEpochRef.current
    const params: QueryRisksRequest = {
      ...getQuery(),
      Pagination: {
        ...query.Pagination,
        Page: 1,
        Limit: 1,
      },
    }
    if (aiRiskSelection?.selectedOnly) {
      params.Ids = query.Ids
      params.RuntimeId = query.RuntimeId
      params.RuntimeIds = query.RuntimeIds
    }
    if (aiRiskSelection?.emptyBase) {
      setAllTotal(0)
      return
    }
    apiQueryRisks(params).then((allRes) => {
      if (epoch !== listQueryEpochRef.current) return
      setAllTotal(+allRes.Total)
    })
  })
  const onSearch = useMemoizedFn((val) => {
    setLoading(true)
    setQuery({
      ...query,
      Search: val,
    })
  })
  const onPressEnter = useMemoizedFn(() => {
    onSearch(keywords)
  })
  const onSelectAll = useMemoizedFn((newSelectedRowKeys: string[], selected: Risk[], checked: boolean) => {
    if (aiRiskSelection) {
      aiRiskSelection.onChange(tableData, checked)
      return
    }
    if (checked) {
      setAllCheck(true)
      setSelectList(response.Data)
    } else {
      setAllCheck(false)
      setSelectList([])
    }
  })
  const onChangeCheckboxSingle = useMemoizedFn((c: boolean, key: string, selectedRows: Risk) => {
    if (aiRiskSelection) {
      aiRiskSelection.onChange([selectedRows], c)
      return
    }
    if (c) {
      setSelectList((s) => [...s, selectedRows])
    } else {
      setSelectList((s) => s.filter((ele) => ele.Id !== selectedRows.Id))
      setAllCheck(false)
    }
  })
  const onSetCurrentRow = useMemoizedFn((val?: Risk) => {
    if (!val) {
      setCurrentSelectItem(undefined)
      return
    }
    if (val?.Id !== currentSelectItem?.Id) {
      setCurrentSelectItem(val)
      minWinSendToChildWin({
        type: 'openRiskNewWindow',
        data: val,
      })
    }
    if (!val.IsRead) {
      apiNewRiskRead({ Filter: { ...query, Ids: [val.Id] } }).then(() => {
        const current = getResponse()
        setResponse({
          ...current,
          Data: current.Data.map((ele) => {
            if (ele.Id === val.Id) {
              return { ...ele, IsRead: true, cellClassName: '' }
            }
            return ele
          }),
        })
      })
      emiter.emit('onRefRisksRead', JSON.stringify({ Id: val.Id }))
    }
  })
  useEffect(() => {
    if (focusRiskId == null || focusRiskId === '') return
    const row = tableData.find((item) => String(item.Id) === String(focusRiskId))
    if (!row) {
      // 列表已按当前视图返回，行仍不在其中：消费掉，避免切回全部/翻页/清筛选后突然弹详情
      if (!listSettledRef.current) return
      const missedId = String(focusRiskId)
      if (missedFocusRiskIdRef.current !== missedId) {
        missedFocusRiskIdRef.current = missedId
        yakitNotify('warning', t('YakitRiskTable.focus_risk_not_in_view'))
      }
      onFocusRiskIdConsumed?.()
      return
    }
    if (String(getCurrentSelectItem()?.Id) !== String(row.Id)) {
      onSetCurrentRow(row)
    }
    const index = tableData.findIndex((item) => String(item.Id) === String(row.Id))
    if (index !== -1) setScrollToIndex(index)
    onFocusRiskIdConsumed?.()
  }, [focusRiskId, tableData, onFocusRiskIdConsumed])
  const onAllRead = useMemoizedFn(() => {
    apiNewRiskRead({ Filter: { ...query, Ids: [] } }).then(() => {
      onRefRiskList()
      emiter.emit('onRefRisksRead', JSON.stringify({ Id: '', isAllRead: true }))
    })
  })
  const onExpend = useMemoizedFn(() => {
    if (setAdvancedQuery) setAdvancedQuery(true)
  })
  const onRowContextMenu = useMemoizedFn((rowData: Risk) => {
    if (!rowData) return
    showByRightContext({
      width: 180,
      data: [
        ...(isEnpriTrace() && userInfo.isLogin ? [{ key: 'upload-data', label: t('YakitRiskTable.uploadData') }] : []),
        { key: 'delete-repeat-title', label: t('YakitRiskTable.RowContextMenu.delete_duplicate_title_data') },
        { key: 'open-in-new-window', label: t('YakitRiskTable.RowContextMenu.openInNewWindow') },
      ],
      onClick: ({ key }) => onRightMenuSelect(key, rowData),
    })
  })
  const onRightMenuSelect = useMemoizedFn((key: string, rowData: Risk) => {
    switch (key) {
      case 'upload-data':
        void onUploadRiskData([rowData.Id])
        break
      case 'delete-repeat-title':
        onDeleteRepeatTitle(rowData)
        break
      case 'open-in-new-window':
        onRiskTableRowDoubleClick(rowData)
        break
      default:
        break
    }
  })
  const onDeleteRepeatTitle = useMemoizedFn((rowData: Risk) => {
    const newParams = {
      DeleteRepetition: true,
      Id: rowData.Id,
      Filter: {
        ...defQueryRisksRequest,
        Title: rowData?.TitleVerbose || rowData.Title,
        Network: rowData?.IP,
      },
    }
    setRiskLoading(true)
    apiDeleteRisk(newParams)
      .then(() => {
        onResetRefresh()
        emiter.emit('onRefRiskFieldGroup')
      })
      .finally(() =>
        setTimeout(() => {
          setRiskLoading(false)
        }, 200),
      )
  })
  const ResizeBoxProps = useCreation(() => {
    const p = {
      firstRatio: '50%',
      secondRatio: '50%',
    }
    if (!currentSelectItem?.Id) {
      p.secondRatio = '0%'
      p.firstRatio = '100%'
    }
    return p
  }, [currentSelectItem])
  const selectedRowKeys = useCreation(() => {
    return selectList.map((ele) => ele.Id) || []
  }, [selectList])
  const onClickIP = useMemoizedFn((info: Risk) => {
    const index = response?.Data.findIndex((item) => item.Id === info.Id)
    if (index !== -1) setScrollToIndex(index)
  })
  /**table所在的div大小发生变化 */
  const onTableResize = useMemoizedFn((width, height) => {
    if (!height) {
      return
    }
    const tableCellHeight = 28
    const limit = Math.trunc(height / tableCellHeight) + 10
    defLimitRef.current = limit
    isInitRequestRef.current = false
    tableBodyHeightRef.current = height
    if (allTotal === 0) {
      // init
      onRefRiskList()
      return
    } else if (tableBodyHeightRef.current < height) {
      // 窗口由小变大时 重新拉取数据
      const length = getResponse().Data.length
      const h = length * tableCellHeight
      if (h < height) {
        update()
      }
      return
    }
  })

  const onRiskTableRowDoubleClick = useMemoizedFn((r?: Risk) => {
    openRiskNewWindow(r)
  })

  return (
    <div className={classNames(styles['yakit-risk-table'], riskWrapperClassName)} ref={riskTableRef}>
      <ReactResizeDetector
        onResize={onTableResize}
        handleWidth={true}
        handleHeight={true}
        refreshMode={'debounce'}
        refreshRate={50}
      />
      <YakitResizeBox
        firstMinSize={160}
        secondMinSize={200}
        isVer={true}
        lineStyle={{ display: currentSelectItem?.Id ? '' : 'none' }}
        lineDirection="bottom"
        secondNodeStyle={{
          display: !currentSelectItem?.Id ? 'none' : '',
          padding: !currentSelectItem?.Id ? 0 : undefined,
        }}
        firstNode={
          <TableVirtualResize<Risk>
            ref={tableRef}
            scrollToIndex={scrollToIndex}
            query={query}
            loading={loading}
            isRefresh={isRefresh}
            titleHeight={32}
            renderTitle={
              renderTitle ? (
                renderTitle
              ) : (
                <div className={styles['table-renderTitle']}>
                  <div className={styles['table-renderTitle-left']}>
                    {!advancedQuery && (
                      <Tooltip
                        title={t('YakitRiskTable.expand_filter')}
                        placement="topLeft"
                        rootClassName="plugins-tooltip"
                      >
                        <YakitButton
                          type="text2"
                          onClick={onExpend}
                          icon={<OpenOutlined onClick={onExpend} color="currentColor" />}
                        ></YakitButton>
                      </Tooltip>
                    )}
                    <div className={styles['table-renderTitle-text']}>{t('YakitRoute.vulnerabilityAndrisk')}</div>
                    <YakitRadioButtons
                      value={type}
                      onChange={(e) => {
                        setType(e.target.value)
                      }}
                      buttonStyle="solid"
                      options={[
                        {
                          value: 'all',
                          label: t('YakitRiskTable.all'),
                        },
                        {
                          value: 'false',
                          label: t('YakitRiskTable.unread'),
                        },
                      ]}
                    />
                    {
                      <div className={styles['virtual-table-heard-right']}>
                        <div className={styles['virtual-table-heard-right-item']}>
                          <span className={styles['virtual-table-heard-right-text']}>Total</span>
                          <span className={styles['virtual-table-heard-right-number']}>{allTotal}</span>
                        </div>
                        <Divider type="vertical" />
                        <div className={styles['virtual-table-heard-right-item']}>
                          <span className={styles['virtual-table-heard-right-text']}>Selected</span>
                          <span className={styles['virtual-table-heard-right-number']}>{selectNum}</span>
                        </div>
                      </div>
                    }
                  </div>
                  <div className={styles['table-head-extra']}>
                    <YakitInput.Search
                      value={keywords}
                      onChange={(e) => setKeywords(e.target.value)}
                      placeholder={t('YakitInput.searchKeyWordPlaceholder')}
                      onSearch={onSearch}
                      onPressEnter={onPressEnter}
                    />
                    <Divider type="vertical" style={{ margin: 0 }} />
                    <FuncBtn
                      maxWidth={1200}
                      type="outline2"
                      icon={<EyeOutlined color="currentColor" />}
                      onClick={onAllRead}
                      name={t('YakitRiskTable.mark_all_as_read')}
                    />
                    <RiskBatchOperationsMenu
                      selectedCount={selectNum}
                      isEnterprise={isEnterpriseEdition()}
                      canUpload={isEnpriTrace() && userInfo.isLogin}
                      onAction={onBatchAction}
                    />
                    <YakitPopconfirm
                      title={t('YakitRiskTable.confirm_clear_filtered_risks')}
                      onConfirm={() => onRemove({ Filter: getQuery() }).catch(() => {})}
                    >
                      <FuncBtn
                        maxWidth={1200}
                        type="outline1"
                        colors="danger"
                        icon={<TrashOutlined color="currentColor" />}
                        disabled={allTotal === 0}
                        name={t('YakitButton.clear')}
                      />
                    </YakitPopconfirm>
                    <YakitDropdownMenu
                      menu={{
                        data: batchRefreshMenuData(t),
                        onClick: ({ key }) => {
                          onRefreshMenuSelect(key)
                        },
                      }}
                      dropdown={{
                        trigger: ['hover'],
                        placement: 'bottom',
                      }}
                    >
                      <Badge dot={offsetDataInTop.length > 0} offset={[-5, 4]}>
                        <YakitButton type="text2" icon={<RefreshOutlined color="currentColor" />} />
                      </Badge>
                    </YakitDropdownMenu>
                  </div>
                </div>
              )
            }
            renderKey="Id"
            data={emptyAIQuery ? [] : tableData}
            rowSelection={{
              isAll: allCheck,
              type: 'checkbox',
              selectedRowKeys,
              onSelectAll,
              onChangeCheckboxSingle,
            }}
            pagination={{
              total: aiRiskSelection?.selectedOnly ? Number(response.Total) : allTotal,
              limit: response.Pagination.Limit,
              page: response.Pagination.Page,
              onChange: (page) => update(page),
            }}
            columns={columns}
            onSetCurrentRow={onSetCurrentRow}
            enableDrag={true}
            useUpAndDown
            onChange={onTableChange}
            onRowContextMenu={onRowContextMenu}
            onRowDoubleClick={onRiskTableRowDoubleClick}
            {...(tableVirtualResizeProps || {})}
          />
        }
        secondNode={
          currentSelectItem && (
            <YakitRiskDetails
              info={currentSelectItem}
              className={styles['yakit-risk-details']}
              onClickIP={onClickIP}
              border={yakitRiskDetailsBorder}
              isShowExtra={!excludeColumnsKey.includes('action')}
              onRetest={onRetest}
              disposalRefreshKey={disposalRefreshKey}
              onDispose={(record) => {
                if (!userInfo.isLogin) {
                  yakitNotify('info', t('RiskDisposalLog.please_login'))
                  return
                }
                onOpenRiskEdit(record)
              }}
            />
          )
        }
        {...ResizeBoxProps}
      />
      {/* 误报反馈提示 */}
      <NoPromptHint
        visible={misstatementVisible}
        title={t('YakitRiskTable.false_positive_feedback_reminder')}
        content={t('YakitRiskTable.confirm_feedback_prompt')}
        cacheKey={RemoteRiskGV.RiskMisstatementNoPrompt}
        onCallback={handleMisstatementHint}
      />
    </div>
  )
})
const defaultTags = (t: TFunction) => {
  return [
    {
      label: t('YakitRiskSelectTag.false_positive'),
      value: '误报',
    },
    {
      label: t('YakitRiskSelectTag.ignore'),
      value: '忽略',
    },
    {
      label: t('YakitRiskSelectTag.processed'),
      value: '已处理',
    },
    {
      label: t('YakitRiskSelectTag.pending'),
      value: '待处理',
    },
  ]
}
const YakitRiskSelectTag: React.FC<YakitRiskSelectTagProps> = React.memo((props) => {
  const { info, onClose, onSave } = props
  const { t } = useI18nNamespaces(['risk', 'yakitUi'])
  const initSelectTags = useCreation(() => {
    let tagList: { label: string; value: string }[] = []
    if (info?.Tags) {
      tagList =
        (info?.Tags || '').split('|').map((item) => ({
          label: item,
          value: item,
        })) || []
    }
    return tagList
  }, [info.Tags])
  const tags = useCreation(() => {
    const list = initSelectTags.filter((item) => {
      return !defaultTags(t).find((i) => i.value === item.value)
    })
    return defaultTags(t).concat(list)
  }, [info.Tags, initSelectTags])
  const onFinish = useMemoizedFn((value: { TagList?: string[] }) => {
    onSave({
      ...info,
      Tags: value.TagList ? value.TagList.join('|') : '',
    })
    if (onClose) onClose()
  })
  return (
    <div className={styles['yakit-risk-select-tag']}>
      <Form onFinish={onFinish} onKeyDown={preventImplicitFormSubmit}>
        <Form.Item label="Tags" name="TagList" initialValue={initSelectTags}>
          <YakitSelect mode="tags" allowClear>
            {tags.map((item) => {
              return (
                <YakitSelect.Option key={item.value} value={item.value}>
                  {item.label}
                </YakitSelect.Option>
              )
            })}
          </YakitSelect>
        </Form.Item>
        <div className={styles['yakit-risk-select-tag-btns']}>
          <YakitButton
            type="outline2"
            onClick={() => {
              if (onClose) onClose()
            }}
          >
            {t('YakitButton.cancel')}
          </YakitButton>
          <YakitButton htmlType="submit">{t('YakitButton.ok')}</YakitButton>
        </div>
      </Form>
    </div>
  )
})
export const YakitRiskEditForm: React.FC<YakitRiskEditFormProps> = React.memo((props) => {
  const { info, onClose, onSave, batchCount, batchScope } = props
  const { t, i18nRefresh } = useI18nNamespaces(['risk', 'yakitUi'])
  const { userInfo } = useStore()
  const [form] = Form.useForm()
  const [submitting, setSubmitting] = useState(false)
  const [batchInfo, setBatchInfo] = useState<Risk>()
  const submittingRef = useRef(false)
  const initRiskType = info.RiskTypeVerbose || info.RiskType || undefined
  const initCvss = typeof info.SeverityScore === 'number' ? info.SeverityScore : undefined
  const cvssChangedRef = useRef(false)
  const initDisposal = getDisposalStatusFromTags(info.Tags)
  const [typeSearch, setTypeSearch] = useState('')
  const verifierChangedRef = useRef(false)
  const verifierSearchIdRef = useRef(0)
  const [verifierLoading, setVerifierLoading] = useState(
    () =>
      !!info.VerifierUid ||
      (initDisposal.includes(DISPOSAL_STATUS_REPAIRED) && isEnterpriseEdition() && userInfo.isLogin && !!info.Hash),
  )
  const [verifierOptions, setVerifierOptions] = useState<{ label: string; value: string }[]>(() => {
    if (info.VerifierUid) return []
    if (info.Verifier) return [{ label: info.Verifier, value: info.Verifier }]
    return []
  })

  useEffect(() => {
    let cancelled = false
    const loadVerifier = async () => {
      let uid = info.VerifierUid
      try {
        if (
          !uid &&
          initDisposal.includes(DISPOSAL_STATUS_REPAIRED) &&
          isEnterpriseEdition() &&
          userInfo.isLogin &&
          info.Hash
        ) {
          uid = await apiGetRiskVerifierUid(info.Hash)
        }
        if (cancelled || !uid || verifierChangedRef.current) return

        setVerifierOptions([{ label: uid, value: uid }])
        form.setFieldsValue({ verifier: uid })

        const res = await apiGetUserSearch({ uid })
        if (cancelled || verifierChangedRef.current || form.getFieldValue('verifier') !== uid) return
        const matched = (res?.data || []).find((item) => (item.uid || String(item.id)) === uid)
        if (matched) {
          const opt = { label: matched.name, value: matched.uid || String(matched.id) }
          setVerifierOptions([opt])
          form.setFieldsValue({ verifier: opt.value })
        }
      } catch (e) {
        if (!cancelled) {
          yakitNotify('error', t('YakitNotification.queryFailed', { error: String(e) }))
        }
      } finally {
        if (!cancelled) setVerifierLoading(false)
      }
    }
    loadVerifier()
    return () => {
      cancelled = true
      verifierSearchIdRef.current += 1
    }
  }, [])

  const disposalStatus = Form.useWatch('disposal_status', form)
  const cvssWatch = Form.useWatch('cvss', form)
  const severityLabel = useCreation(() => {
    if (cvssWatch === undefined || cvssWatch === null || Number.isNaN(Number(cvssWatch))) return '-'
    const severity =
      !cvssChangedRef.current && initCvss === 0 && info.Severity
        ? info.Severity
        : cvssToSeverityLevel(Number(cvssWatch)).severity
    const severityTag = SeverityMapTag.find((item) => item.key.includes(severity.toLowerCase()))
    return severityTag ? t(severityTag.nameUi) : severity
  }, [cvssWatch, i18nRefresh])
  const isRepairedSelected = useCreation(() => {
    return Array.isArray(disposalStatus) && disposalStatus.includes(DISPOSAL_STATUS_REPAIRED)
  }, [disposalStatus])

  const typeOptions = useCreation(() => {
    const merged = new Set<string>([...DEFAULT_RISK_TYPE_OPTIONS])
    if (initRiskType) merged.add(initRiskType)
    if (typeSearch.trim()) merged.add(typeSearch.trim())
    return Array.from(merged)
  }, [initRiskType, typeSearch])

  const disposalSelectOptions = useCreation(() => {
    const merged = new Set<string>(DISPOSAL_STATUS_OPTIONS.map((item) => item.value))
    initDisposal.forEach((item) => merged.add(item))
    return Array.from(merged)
  }, [initDisposal])

  const onSearchVerifier = useDebounceFn(
    (keywords: string, searchId: number) => {
      if (!keywords?.trim()) return
      apiGetUserSearch({ keywords: keywords.trim() })
        .then((res) => {
          if (searchId !== verifierSearchIdRef.current) return
          const list = (res?.data || []).map((item) => ({
            label: item.name,
            value: item.uid || String(item.id),
          }))
          setVerifierOptions(list)
        })
        .catch(() => {})
    },
    { wait: 300 },
  ).run
  const handleSearchVerifier = useMemoizedFn((keywords: string) => {
    verifierChangedRef.current = true
    // 输入变化立即使旧请求失效，包括新请求尚在防抖等待及清空关键词的情况。
    verifierSearchIdRef.current += 1
    onSearchVerifier(keywords, verifierSearchIdRef.current)
  })

  const onFinish = useMemoizedFn(
    async (value: {
      risk_type?: string
      cvss?: number
      disposal_status?: string[]
      verifier?: string
      repair_time?: number
      repair_suggestion?: string
      disposal_note?: string
    }) => {
      if (submittingRef.current || verifierLoading) return
      const riskType = (value.risk_type || '').trim()
      if (!riskType) {
        yakitNotify('error', t('YakitRiskEditForm.risk_type_required'))
        return
      }
      if (value.cvss === undefined || value.cvss === null) {
        yakitNotify('error', t('YakitRiskEditForm.cvss_required'))
        return
      }
      const cvss = Number(value.cvss)
      if (Number.isNaN(cvss) || cvss < 0 || cvss > 10) {
        yakitNotify('error', t('YakitRiskEditForm.cvss_range'))
        return
      }
      const disposalList = (value.disposal_status || []).map((item) => String(item).trim()).filter(Boolean)
      const disposal = disposalList.join('|')
      const severity =
        !cvssChangedRef.current && initCvss === 0 && info.Severity ? info.Severity : cvssToSeverityLevel(cvss).severity
      const isRepaired = disposalList.includes(DISPOSAL_STATUS_REPAIRED)
      const verifierUid = isRepaired ? value.verifier : undefined
      const verifierName = verifierUid
        ? verifierOptions.find((item) => item.value === verifierUid)?.label || info.Verifier || verifierUid
        : undefined
      const nextInfo: Risk = {
        ...info,
        RiskType: riskType,
        RiskTypeVerbose: riskType,
        SeverityScore: cvss,
        Severity: severity,
        Tags: disposal,
        Verifier: verifierName,
        VerifierUid: verifierUid,
        FixTime: isRepaired ? value.repair_time : undefined,
        FixSuggestion: isRepaired ? value.repair_suggestion : undefined,
        TagReason: isRepaired ? undefined : value.disposal_note,
      }
      if (batchScope) {
        if (batchScope.total <= 0) return
        if (batchScope.total > 1000) {
          setBatchInfo(nextInfo)
          return
        }
        const scope = buildBatchScopes(batchScope.total)[0]
        if (!scope) return
        submittingRef.current = true
        setSubmitting(true)
        try {
          const response = await batchScope.execute(nextInfo, scope)
          const updatedCount = Number(response?.UpdatedCount ?? 0)
          if (updatedCount !== scope.count) {
            yakitNotify('error', t('BatchScopeSelector.incompleteUpdate', { updatedCount, expectedCount: scope.count }))
            onClose?.()
            return
          }
          onClose?.()
        } catch {
          // 接口层提示错误；保留输入，允许重试。
        } finally {
          submittingRef.current = false
          setSubmitting(false)
        }
        return
      }
      submittingRef.current = true
      setSubmitting(true)
      try {
        await onSave(nextInfo)
        onClose?.()
      } catch {
        // 接口层提示错误；保留输入，允许重试。
      } finally {
        submittingRef.current = false
        setSubmitting(false)
      }
    },
  )

  const layout = {
    labelCol: { span: 5 },
    wrapperCol: { span: 19 },
  }

  if (batchScope && batchInfo) {
    return (
      <BatchScopeSelector
        total={batchScope.total}
        execute={(scope) => batchScope.execute(batchInfo, scope)}
        onClose={onClose}
      />
    )
  }

  return (
    <div className={styles['yakit-risk-select-tag']}>
      {batchCount !== undefined && (
        <div className={styles['risk-batch-mark-hint']}>
          {t('YakitRiskTable.batch_mark_hint', { count: batchCount })}
        </div>
      )}
      <YakitSpin spinning={verifierLoading}>
        <Form
          {...layout}
          form={form}
          onFinish={onFinish}
          onKeyDown={preventImplicitFormSubmit}
          initialValues={{
            risk_type: initRiskType,
            cvss: initCvss,
            disposal_status: initDisposal,
            verifier: info.VerifierUid ? undefined : info.Verifier,
            repair_time: getDateFromUnixTimestamp(info.FixTime)?.unix() ?? moment().unix(),
            repair_suggestion: info.FixSuggestion,
            disposal_note: info.TagReason,
          }}
        >
          <Form.Item
            label={t('YakitRiskEditForm.risk_type')}
            name="risk_type"
            rules={[{ required: true, message: t('YakitRiskEditForm.risk_type_required') }]}
          >
            <YakitSelect
              showSearch
              allowClear
              placeholder={t('YakitRiskEditForm.risk_type_required')}
              optionFilterProp="children"
              onSearch={setTypeSearch}
            >
              {typeOptions.map((item) => (
                <YakitSelect.Option key={item} value={item}>
                  {item}
                </YakitSelect.Option>
              ))}
            </YakitSelect>
          </Form.Item>
          <Form.Item label={t('YakitRiskEditForm.cvss_score')} required style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <Form.Item
                name="cvss"
                rules={[
                  { required: true, message: t('YakitRiskEditForm.cvss_required') },
                  { type: 'number', min: 0, max: 10, message: t('YakitRiskEditForm.cvss_range') },
                ]}
                style={{ flex: 1, marginBottom: 24 }}
              >
                <YakitInputNumber
                  min={0}
                  max={10}
                  step={0.1}
                  precision={1}
                  placeholder="0.0-10.0"
                  onChange={(value) => {
                    if (value === null || value === '' || Number(value) !== initCvss) {
                      cvssChangedRef.current = true
                    }
                  }}
                  style={{ width: '100%' }}
                />
              </Form.Item>
              <Form.Item
                label={t('YakitRiskEditForm.level')}
                style={{ flex: 1, marginBottom: 24 }}
                labelCol={{ span: 6 }}
                wrapperCol={{ span: 18 }}
              >
                <YakitInput value={severityLabel} disabled />
              </Form.Item>
            </div>
          </Form.Item>
          <Form.Item label={t('YakitRiskEditForm.disposal_status')} name="disposal_status">
            <YakitSelect mode="tags" allowClear placeholder={t('YakitRiskEditForm.disposal_placeholder')}>
              {disposalSelectOptions.map((item) => {
                const preset = DISPOSAL_STATUS_OPTIONS.find((opt) => opt.value === item)
                return (
                  <YakitSelect.Option key={item} value={item}>
                    {preset ? t(preset.labelKey) : item}
                  </YakitSelect.Option>
                )
              })}
            </YakitSelect>
          </Form.Item>
          {isRepairedSelected ? (
            <>
              <Form.Item
                label={t('YakitRiskEditForm.verifier')}
                name="verifier"
                rules={[{ required: true, message: t('YakitRiskEditForm.verifier_required') }]}
              >
                <YakitSelect
                  showSearch
                  allowClear
                  placeholder={t('YakitRiskEditForm.verifier_placeholder')}
                  filterOption={false}
                  onSearch={handleSearchVerifier}
                  onChange={() => {
                    verifierChangedRef.current = true
                  }}
                >
                  {verifierOptions.map((item) => (
                    <YakitSelect.Option key={item.value} value={item.value}>
                      {item.label}
                    </YakitSelect.Option>
                  ))}
                </YakitSelect>
              </Form.Item>
              <Form.Item
                label={t('YakitRiskEditForm.repair_time')}
                name="repair_time"
                rules={[{ required: true, message: t('YakitRiskEditForm.repair_time_required') }]}
                getValueFromEvent={(date) => (date ? moment(date).unix() : undefined)}
                getValueProps={(value) => ({ value: getDateFromUnixTimestamp(value) })}
              >
                <YakitDatePicker
                  locale={locale}
                  style={{ width: '100%' }}
                  placeholder={t('YakitRiskEditForm.repair_time_required')}
                />
              </Form.Item>
              <Form.Item label={t('YakitRiskEditForm.repair_suggestion')} name="repair_suggestion">
                <YakitInput.TextArea placeholder={t('YakitRiskEditForm.repair_suggestion_placeholder')} rows={3} />
              </Form.Item>
            </>
          ) : (
            <Form.Item label={t('YakitRiskEditForm.disposal_note')} name="disposal_note">
              <YakitInput.TextArea placeholder={t('YakitRiskEditForm.disposal_note_placeholder')} rows={3} />
            </Form.Item>
          )}
          <div className={styles['yakit-risk-select-tag-btns']}>
            <YakitButton
              type="outline2"
              disabled={submitting}
              onClick={() => {
                if (!submittingRef.current) onClose?.()
              }}
            >
              {t('YakitButton.cancel')}
            </YakitButton>
            <YakitButton htmlType="submit" loading={submitting} disabled={verifierLoading}>
              {t('YakitButton.ok')}
            </YakitButton>
          </div>
        </Form>
      </YakitSpin>
    </div>
  )
})

export const YakitRiskDetails: React.FC<YakitRiskDetailsProps> = React.memo((props) => {
  const {
    info,
    isShowTime = true,
    className = '',
    border = true,
    isShowExtra,
    onRetest,
    onDispose,
    disposalRefreshKey,
    boxStyle,
    detailClassName = '',
  } = props
  const { t, i18n, i18nRefresh } = useI18nNamespaces(['risk', 'yakitUi'])
  const { userInfo } = useStore()
  const isEnterprise = isEnterpriseEdition()
  const [isShowCode, setIsShowCode] = useState<boolean>(true)
  const descriptionsRef = useRef<HTMLDivElement>(null)
  const descriptionsDivWidth = useListenWidth(descriptionsRef)
  const [packetIndex, setPacketIndex] = useState<number>(0)
  const [packetHistory, setPacketHistory] = useState<PacketHistory[]>([])

  useEffect(() => {
    let cancelled = false
    const initHistory = async () => {
      const baseArr: PacketHistory[] = [
        {
          Id: info.Id,
          Url: info.Url,
          Request: info.Request,
          Response: info.Response,
        },
      ]

      if (!info.PacketPairs?.length) {
        if (!cancelled) {
          setPacketHistory(baseArr)
        }
        return
      }

      try {
        const results = await Promise.all(
          info.PacketPairs.filter((item) => item.HttpflowId).map((item) =>
            ipcRenderer
              .invoke('GetHTTPFlowById', { Id: item.HttpflowId })
              .then((data: HTTPFlow) => ({
                HttpflowId: item.HttpflowId,
                Url: item.Url,
                Request: data.Request,
                Response: data.Response,
              }))
              .catch(() => ({
                HttpflowId: item.HttpflowId,
                Url: item.Url,
                Request: item.Request ? StringToUint8Array(item.Request) : undefined,
                Response: item.Response ? StringToUint8Array(item.Response) : undefined,
              })),
          ),
        )

        if (!cancelled) {
          setPacketHistory([...baseArr, ...(results as PacketHistory[])])
        }
      } catch (e) {
        if (!cancelled) {
          info.PacketPairs.filter((item) => item.HttpflowId).map((item) => {
            baseArr.push({
              HttpflowId: item.HttpflowId,
              Url: item.Url,
              Request: item.Request ? StringToUint8Array(item.Request) : undefined,
              Response: item.Response ? StringToUint8Array(item.Response) : undefined,
            } as PacketHistory)
          })
          setPacketHistory(baseArr)
        }
      }
    }
    const isRequestString = !!requestString(info)
    const isResponseString = !!responseString(info)
    if (isRequestString || isResponseString) {
      setPacketIndex(0)
      initHistory()
      setIsShowCode(true)
    } else {
      setIsShowCode(false)
      setShowType('detail')
    }
    return () => {
      cancelled = true
    }
  }, [info])

  const severityInfo = useCreation(() => {
    return getSeverityIcon(info.Severity)
  }, [info.Severity])

  const onClickIP = useMemoizedFn(() => {
    if (props.onClickIP) props.onClickIP(info)
  })

  const column = useCreation(() => {
    if (descriptionsDivWidth > 600) return 3
    return 1
  }, [descriptionsDivWidth])

  const codeNode = useMemoizedFn((isRequest: boolean) => {
    const showPacket = packetHistory[packetIndex]
    const extraParams = {
      originValue: isRequest ? requestString(showPacket) : responseString(showPacket),
      originalPackage: isRequest ? showPacket?.Request : showPacket?.Response,
      webFuzzerValue: isRequest ? '' : requestString(showPacket),
      defaultHttps: !!showPacket.Url && showPacket.Url?.length > 0 && showPacket.Url.includes('https'),
      url: showPacket.Url || '',
      downbodyParams: showPacket.HttpflowId
        ? { Id: showPacket.HttpflowId, IsRequest: isRequest }
        : { IsRisk: true, Id: showPacket.Id, IsRequest: isRequest },
      contextMenuPacket: {
        httpFlowId: showPacket.HttpflowId,
        peerValue: isRequest ? responseString(showPacket) : requestString(showPacket),
      },
    }
    return (
      <NewHTTPPacketEditor
        readOnly={true}
        isShowBeautifyRender={true}
        bordered={true}
        isResponse={!isRequest}
        title={
          <div>
            {isRequest ? (
              <div className={styles['content-resize-first-heard']}>
                <span>Request</span>
                <Tooltip title={t('YakitButton.prev')}>
                  <YakitButton
                    type="text"
                    disabled={packetIndex <= 0}
                    icon={<ChevronLeftOutlined color="currentColor" />}
                    onClick={() => {
                      setPacketIndex((prev) => prev - 1)
                    }}
                  ></YakitButton>
                </Tooltip>
                <Tooltip title={t('YakitButton.next')}>
                  <YakitButton
                    type="text"
                    disabled={packetIndex + 1 === packetHistory.length}
                    icon={<ChevronRightOutlined color="currentColor" />}
                    onClick={() => {
                      setPacketIndex((prev) => prev + 1)
                    }}
                  ></YakitButton>
                </Tooltip>
                <YakitDropdownMenu
                  menu={{
                    className: styles['packetHistoryDropdownMenu'],
                    data: packetHistory.map((item, index) => {
                      const urlNode = (
                        <Typography.Text ellipsis={{ tooltip: item.Url }} style={{ maxWidth: 300 }}>
                          {item.Url || '-'}
                        </Typography.Text>
                      )
                      if (index === 0) {
                        return {
                          key: index + '',
                          label: (
                            <>
                              {urlNode}
                              <YakitTag color="warning" size="small" border={false}>
                                {t('YakitRiskDetails.originReq')}
                              </YakitTag>
                            </>
                          ),
                        }
                      }
                      return {
                        key: index + '',
                        label: (
                          <>
                            {index}&nbsp;&nbsp;{urlNode}
                          </>
                        ),
                      }
                    }),
                    onClick: ({ key }) => {
                      setPacketIndex(Number(key))
                    },
                  }}
                  dropdown={{
                    trigger: ['click'],
                    placement: 'bottomLeft',
                  }}
                >
                  <YakitButton type="outline1" size="small" icon={<ClockOutlined color="currentColor" />}>
                    {t('YakitRiskDetails.verificationRecord')}
                  </YakitButton>
                </YakitDropdownMenu>
              </div>
            ) : (
              <span>Response</span>
            )}
          </div>
        }
        onClickOpenPacketNewWindowMenu={() => {
          openRiskNewWindow(info)
        }}
        {...extraParams}
      />
    )
  })
  const requestString = useMemoizedFn((info) => {
    return Uint8ArrayToString(info?.Request || new Uint8Array())
  })
  const responseString = useMemoizedFn((info) => {
    return Uint8ArrayToString(info?.Response || new Uint8Array())
  })

  const [showType, setShowType] = useControllableValue<'detail' | 'code' | 'history'>(props, {
    defaultValue: 'detail',
    valuePropName: 'showType',
    trigger: 'setShowType',
  })

  const getOptions = useMemo(() => {
    const options = [
      {
        label: t('YakitRiskDetails.vulnerability_details'),
        value: 'detail',
      },
    ]
    if (isShowCode) {
      options.push({
        label: t('YakitRiskDetails.data_packet'),
        value: 'code',
      })
    }
    if (isEnterprise) {
      options.push({
        label: t('YakitRiskDetails.disposal_log'),
        value: 'history',
      })
    }
    return options
  }, [i18nRefresh, isShowCode, isEnterprise])

  useEffect(() => {
    if (!isEnterprise && showType === 'history') {
      setShowType('detail')
    }
  }, [isEnterprise, showType, setShowType])

  const extraResizeBoxProps = useCreation(() => {
    const p: YakitResizeBoxProps = {
      firstNode: <></>,
      secondNode: <></>,
      firstRatio: '50%',
      secondRatio: '50%',
      lineStyle: { height: 'auto' },
      firstNodeStyle: { height: 'auto' },
    }
    return p
  }, [])
  return (
    <>
      <div
        className={classNames(
          styles['yakit-risk-details-content'],
          'yakit-descriptions',
          {
            [styles['yakit-risk-details-content-no-top-border']]: !border,
          },
          className,
        )}
      >
        <div className={styles['content-heard']}>
          <div className={styles['content-heard-left']}>
            <div className={styles['content-heard-severity']}>
              {severityInfo.icon}
              <span
                className={classNames(styles['content-heard-severity-name'], styles[`severity-${severityInfo.tag}`])}
              >
                {t(severityInfo.nameUi || severityInfo.name)}
              </span>
            </div>
            <Divider type="vertical" style={{ height: 40, margin: '0 16px' }} />
            <div className={styles['content-heard-body']}>
              <div className={classNames(styles['content-heard-body-title'], 'content-ellipsis')}>
                {(i18n.language === 'en' ? info.Title || info.TitleVerbose : info.TitleVerbose || info.Title) || '-'}
              </div>
              <div className={styles['content-heard-body-description']}>
                <YakitTag color="info" style={{ cursor: 'pointer' }} onClick={onClickIP}>
                  ID:{info.Id}
                </YakitTag>
                <span>IP:{info.IP || '-'}</span>
                <Divider type="vertical" style={{ height: 16, margin: '0 8px' }} />
                <span className={styles['description-port']}>
                  {t('YakitRiskDetails.port_colon')}
                  {info.Port || '-'}
                </span>
                <Divider type="vertical" style={{ height: 16, margin: '0 8px' }} />
                <span className={styles['url-info']}>
                  URL:
                  <span className={classNames(styles['url'], 'content-ellipsis')}>{info?.Url || '-'}</span>
                  <CopyComponents copyText={info?.Url || '-'} />
                </span>
                {isShowTime && (
                  <>
                    <Divider type="vertical" style={{ height: 16, margin: '0 8px' }} />
                    <span className={styles['content-heard-body-time']}>
                      {t('YakitRiskDetails.discovery_time_colon')}
                      {info.CreatedAt ? formatTimestamp(info.CreatedAt) : '-'}
                    </span>
                  </>
                )}
                {!isShowCode && (
                  <>
                    <Divider type="vertical" style={{ height: 16, margin: '0 8px' }} />
                    <YakitTag color="warning">{t('YakitRiskDetails.no_data_packet')}</YakitTag>
                  </>
                )}
              </div>
            </div>
          </div>
          {isShowExtra && (
            <div className={styles['content-heard-right']}>
              <FuncBtn
                maxWidth={1200}
                type="outline2"
                icon={<PlayOutlined color="currentColor" />}
                onClick={(e) => {
                  e.stopPropagation()
                  if (onRetest) onRetest(info)
                }}
                name={t('YakitRiskDetails.retest')}
              />
            </div>
          )}
        </div>
        {(isEnterprise || isShowCode) && (
          <div className={styles['content-tab-row']}>
            <YakitRadioButtons
              value={showType}
              onChange={(e) => {
                const value = e.target.value
                if (value === 'code' && !isShowCode) return
                setShowType(value)
              }}
              buttonStyle="solid"
              options={getOptions}
            />
            {isEnterprise && showType === 'history' && onDispose && (
              <div className={styles['content-tab-actions']}>
                <YakitButton type="primary" onClick={() => onDispose(info)}>
                  {t('YakitRiskDetails.dispose_risk')}
                </YakitButton>
              </div>
            )}
          </div>
        )}
        {showType === 'detail' && (
          <div className={classNames(styles['content-resize-second'], detailClassName)} ref={descriptionsRef}>
            <Descriptions bordered size="small" column={column} labelStyle={{ width: 120 }}>
              <Descriptions.Item label="Host">{info.Host || '-'}</Descriptions.Item>
              <Descriptions.Item label={t('YakitRiskDetails.type')}>
                {(info?.RiskTypeVerbose || info.RiskType).replaceAll('NUCLEI-', '')}
              </Descriptions.Item>
              <Descriptions.Item label={t('YakitRiskDetails.source')}>
                {info?.FromYakScript || t('YakitRiskDetails.vulnerability_detection')}
              </Descriptions.Item>
              <Descriptions.Item label={t('YakitRiskDetails.reverse_token')} contentStyle={{ minWidth: 120 }}>
                {info?.ReverseToken || '-'}
              </Descriptions.Item>
              <Descriptions.Item label="Hash">{info?.Hash || '-'}</Descriptions.Item>
              <Descriptions.Item label={t('YakitRiskDetails.verification_status')}>
                <YakitTag color={`${!info.WaitingVerified ? 'success' : 'info'}`}>
                  {!info.WaitingVerified ? t('YakitRiskDetails.verified') : t('YakitRiskDetails.not_verified')}
                </YakitTag>
              </Descriptions.Item>

              <>
                <Descriptions.Item
                  label={t('YakitRiskDetails.vulnerability_description')}
                  span={column}
                  contentStyle={{ whiteSpace: 'pre-wrap' }}
                >
                  {info.Description || '-'}
                </Descriptions.Item>
                <Descriptions.Item
                  label={t('YakitRiskDetails.solution')}
                  span={column}
                  contentStyle={{ whiteSpace: 'pre-wrap' }}
                >
                  {info.Solution || '-'}
                </Descriptions.Item>
                <Descriptions.Item label="Parameter" span={column}>
                  {info.Parameter || '-'}
                </Descriptions.Item>
                <Descriptions.Item label="Payload" span={column}>
                  <div style={{ maxHeight: 180, overflow: 'auto' }}>{`${info.Payload}` || '-'}</div>
                </Descriptions.Item>
                <Descriptions.Item label={t('YakitRiskDetails.details')} span={column}>
                  <div style={{ height: 180 }}>
                    <YakitEditor type="yak" value={`${info.Details || ''}`} readOnly={true} />
                  </div>
                </Descriptions.Item>
              </>
            </Descriptions>
            <div className={styles['no-more']}>{t('YakitEmpty.noMoreData')}</div>
          </div>
        )}

        {showType === 'code' && isShowCode && (
          <YakitResizeBox
            style={{ padding: 6, ...boxStyle }}
            {...extraResizeBoxProps}
            firstNode={<div className={styles['content-resize-first']}>{codeNode(true)}</div>}
            secondNode={<div className={styles['content-resize-first']}>{codeNode(false)}</div>}
            firstMinSize={300}
            secondMinSize={300}
          />
        )}

        {showType === 'history' && isEnterprise && (
          <RiskDisposalLog info={info} isLogin={userInfo.isLogin} refreshKey={disposalRefreshKey} />
        )}
      </div>
    </>
  )
})

export const YakitRiskDetailContent: React.FC<YakitRiskDetailContentProps> = React.memo((props) => {
  const { info, isShowCollapse, setIsShowCollapse, jumpCodeScanPage, isShowExtra, isScroll } = props
  const { t, i18n } = useI18nNamespaces(['risk'])
  const [loading, setLoading] = useState<boolean>(false)
  const [yakURLData, setYakURLData] = useState<YakURLDataItemProps[]>([])
  const extraResizeBoxProps = useCreation(() => {
    const p: YakitResizeBoxProps = {
      firstNode: <></>,
      secondNode: <></>,
      firstRatio: '50%',
      secondRatio: '50%',
      lineStyle: { height: 'auto' },
      firstNodeStyle: { height: 'auto' },
    }
    if (!isShowCollapse) {
      p.firstRatio = '0%'
      p.secondRatio = '100%'
      p.lineStyle = { display: 'none' }
      p.firstNodeStyle = { display: 'none' }
      p.secondNodeStyle = { padding: 0 }
    }
    return p
  }, [isShowCollapse])

  useEffect(() => {
    const { ResultID, SyntaxFlowVariable, ProgramName } = info as Risk

    if (ResultID && SyntaxFlowVariable && ProgramName) {
      const params: AuditEmiterYakUrlProps = {
        Schema: 'syntaxflow',
        Location: ProgramName,
        Path: `/${SyntaxFlowVariable}`,
        Query: [{ Key: 'result_id', Value: ResultID }],
      }
      initData(params)
    }
  }, [info])

  const initData = useMemoizedFn(async (params: AuditEmiterYakUrlProps) => {
    try {
      setLoading(true)
      const { Body, ...auditYakUrl } = params
      const body = Body ? StringToUint8Array(Body) : undefined
      const result = await loadAuditFromYakURLRaw(auditYakUrl, body)

      if (result && result.Resources.length > 0) {
        const ResultID = result.Resources.find((item) => item.ResourceType === 'result_id')?.ResourceName
        if (ResultID === info.ResultID) {
          setLoading(false)
          const arr: YakURLDataItemProps[] = []
          result.Resources.filter((item) => item.ResourceType === 'value').forEach((item) => {
            const obj: any = {
              index: '',
              source: '',
              ResourceName: item.ResourceName,
            }
            item.Extra.forEach((itemIn) => {
              if (['index', 'source'].includes(itemIn.Key)) {
                obj[itemIn.Key] = itemIn.Value
              }
              if (itemIn.Key === 'code_range') {
                try {
                  obj[itemIn.Key] = JSON.parse(itemIn.Value)
                } catch (error) {}
              }
            })
            arr.push(obj)
          })
          setYakURLData(arr)
          setIsShowCollapse(true)
        }
      } else {
        setLoading(false)
        setIsShowCollapse(false)
      }
    } catch (error) {
      setLoading(false)
      setIsShowCollapse(false)
    }
  })

  return (
    <YakitResizeBox
      {...extraResizeBoxProps}
      firstNode={
        <div className={styles['content-resize-collapse']}>
          <div className={styles['main-title']}>{t('YakitRiskDetailContent.related_code_snippet')}</div>
          <YakitSpin spinning={loading}>
            <AuditResultCollapse data={yakURLData} jumpCodeScanPage={jumpCodeScanPage} isShowExtra={isShowExtra} />
          </YakitSpin>
        </div>
      }
      secondNode={<AuditResultDescribe info={info as SSARisk} isScroll={isScroll} />}
      firstMinSize={200}
      secondMinSize={400}
    />
  )
})

export const YakitCodeScanRiskDetails: React.FC<YakitCodeScanRiskDetailsProps> = React.memo((props) => {
  const { info, className, border, isShowExtra } = props
  const { t, i18n } = useI18nNamespaces(['risk', 'yakitUi'])
  const [isShowCollapse, setIsShowCollapse] = useState<boolean>(false)

  const onClickIP = useMemoizedFn(() => {
    if (props.onClickIP) props.onClickIP(info)
  })

  const severityInfo = useCreation(() => {
    return getSeverityIcon(info.Severity)
  }, [info.Severity])

  // 跳转到代码审计页面
  const jumpCodeScanPage = useMemoizedFn((value?: string) => {
    const { ProgramName, SyntaxFlowVariable, ResultID } = info
    if (ResultID && SyntaxFlowVariable && ProgramName) {
      // 跳转到审计页面的参数
      const params: AuditCodePageInfoProps = {
        Schema: 'syntaxflow',
        Location: ProgramName,
        Path: `/`,
        Variable: SyntaxFlowVariable,
        Value: value,
        Query: [
          { Key: 'result_id', Value: ResultID },
          { Key: 'risk_hash', Value: info.Hash || '' },
        ],
      }

      emiter.emit(
        'openPage',
        JSON.stringify({
          route: YakitRoute.YakRunner_Audit_Code,
          params,
        }),
      )
    }
  })

  return (
    <div
      className={classNames(
        styles['yakit-risk-details-content'],
        'yakit-descriptions',
        {
          [styles['yakit-risk-details-content-no-border']]: !border,
        },
        className,
      )}
    >
      <div className={styles['content-heard']}>
        <div className={styles['content-heard-left']}>
          <div className={styles['content-heard-severity']}>
            {severityInfo.icon}
            <span className={classNames(styles['content-heard-severity-name'], styles[`severity-${severityInfo.tag}`])}>
              {t(severityInfo.nameUi || severityInfo.name)}
            </span>
          </div>
          <Divider type="vertical" style={{ height: 40, margin: '0 16px' }} />
          <div className={styles['content-heard-body']}>
            <div className={classNames(styles['content-heard-body-title'], 'content-ellipsis')}>
              {(i18n.language === 'en' ? info.Title || info?.TitleVerbose : info?.TitleVerbose || info.Title) || '-'}
            </div>
            <div className={styles['content-heard-body-description']}>
              <YakitTag color="info" style={{ cursor: 'pointer' }} onClick={onClickIP}>
                ID:{info.Id}
              </YakitTag>
              <Divider type="vertical" style={{ height: 16, margin: '0 8px' }} />
              <span className={styles['description-port']}>
                {t('YakitCodeScanRiskDetails.project')}
                {info.ProgramName || '-'}
              </span>
              <Divider type="vertical" style={{ height: 16, margin: '0 8px' }} />
              <span className={styles['content-heard-body-time']}>
                {t('YakitCodeScanRiskDetails.discovery_time_colon')}
                {info.CreatedAt ? formatTimestamp(info.CreatedAt) : '-'}
              </span>
            </div>
          </div>
        </div>
        {isShowExtra && (
          <div className={styles['content-heard-right']} style={{ height: '100%', alignItems: 'center' }}>
            {isShowCollapse ? (
              <YakitButton
                type="outline2"
                icon={<TerminalOutlined color="currentColor" />}
                onClick={(e) => {
                  e.stopPropagation()
                  jumpCodeScanPage()
                }}
              >
                {t('YakitCodeScanRiskDetails.open_in_code_audit')}
              </YakitButton>
            ) : (
              <Tooltip title={t('YakitCodeScanRiskDetails.related_data_deleted')} placement="topLeft">
                <div className={styles['disabled-open']}>
                  <TerminalOutlined color="currentColor" />
                  {t('YakitCodeScanRiskDetails.open_in_code_audit')}
                </div>
              </Tooltip>
            )}
          </div>
        )}
      </div>
      <YakitRiskDetailContent info={info} isShowCollapse={isShowCollapse} setIsShowCollapse={setIsShowCollapse} />
    </div>
  )
})

export interface AuditResultDescribeProps {
  info: SSARisk
  columnSize?: number
  isScroll?: boolean
}

export const AuditResultDescribe: React.FC<AuditResultDescribeProps> = React.memo((props) => {
  const { info, columnSize, isScroll = true } = props
  const { t, i18n } = useI18nNamespaces(['risk', 'yakitUi'])

  const column = useCreation(() => {
    if (columnSize) return columnSize
    return 1
  }, [])

  const getRule = useMemoizedFn(() => {
    const newInfo = info as any
    return newInfo?.FromYakScript || newInfo?.FromRule || t('AuditResultDescribe.vulnerability_detection')
  })

  const jumpRuleManagementPage = useMemoizedFn(() => {
    const value = getRule()
    // 跳转到审计页面的参数
    const params: RuleManagementPageInfoProps = {
      RuleNames: value ? [value] : [],
    }
    emiter.emit(
      'openPage',
      JSON.stringify({
        route: YakitRoute.Rule_Management,
        params,
      }),
    )
  })
  return (
    <div
      className={classNames(styles['content-resize-second'], {
        [styles['content-resize-overflow']]: isScroll,
      })}
    >
      <Descriptions bordered size="small" column={column} labelStyle={{ width: 120 }}>
        <Descriptions.Item label={t('AuditResultDescribe.type')}>
          {(info?.RiskTypeVerbose || info.RiskType).replaceAll('NUCLEI-', '')}
        </Descriptions.Item>
        <Descriptions.Item label="Hash">{info?.Hash || '-'}</Descriptions.Item>
        <Descriptions.Item label={t('AuditResultDescribe.scan_rules')}>
          <span className={styles['scan-rule-box']} onClick={jumpRuleManagementPage}>
            {getRule()}
          </span>
        </Descriptions.Item>
        <>
          <Descriptions.Item label={t('AuditResultDescribe.vulnerability_description')} span={column}>
            {info.Description ? (
              <SafeMarkdown
                className={classNames(styles['md-content'])}
                source={info.Description}
                style={{ whiteSpace: 'normal' }}
              />
            ) : (
              '-'
            )}
          </Descriptions.Item>
          <Descriptions.Item label={t('AuditResultDescribe.solution')} span={column}>
            {info.Solution ? (
              <SafeMarkdown
                className={classNames(styles['md-content'])}
                source={info.Solution}
                style={{ whiteSpace: 'normal' }}
              />
            ) : (
              '-'
            )}
          </Descriptions.Item>
        </>
      </Descriptions>
      <div className={styles['no-more']}>{t('YakitEmpty.noMoreData')}</div>
    </div>
  )
})

interface RightBugAuditResultHeaderProps {
  info: SSARisk
  extra?: React.ReactNode
}

export const RightBugAuditResultHeader: React.FC<RightBugAuditResultHeaderProps> = React.memo((props) => {
  const { info, extra } = props
  const { t, i18n } = useI18nNamespaces(['risk', 'yakitUi'])
  const severityInfo = useCreation(() => {
    return getSeverityIcon(info.Severity)
  }, [info.Severity])

  const onContext = useMemoizedFn(async () => {
    try {
      const item: CodeRangeProps = JSON.parse(info.CodeRange)
      const { url, start_line, start_column, end_line, end_column } = item
      const name = await getNameByPath(url)
      const highLightRange: Selection = {
        startLineNumber: start_line,
        startColumn: start_column,
        endLineNumber: end_line,
        endColumn: end_column,
      }
      const OpenFileByPathParams: OpenFileByPathProps = {
        params: {
          path: url,
          name,
          highLightRange,
        },
      }
      emiter.emit('onCodeAuditOpenFileByPath', JSON.stringify(OpenFileByPathParams))
      // 纯跳转行号
      setTimeout(() => {
        const obj: JumpToAuditEditorProps = {
          selections: highLightRange,
          path: url,
          isSelect: false,
        }
        emiter.emit('onCodeAuditJumpEditorDetail', JSON.stringify(obj))
      }, 100)
    } catch (error) {}
  })

  return (
    <div className={styles['content-heard']}>
      <div className={styles['content-heard-left']}>
        <div className={styles['content-heard-severity']}>
          {severityInfo.icon}
          <span className={classNames(styles['content-heard-severity-name'], styles[`severity-${severityInfo.tag}`])}>
            {t(severityInfo.nameUi || severityInfo.name)}
          </span>
        </div>
        <Divider type="vertical" style={{ height: 40, margin: '0 16px' }} />
        <div className={styles['content-heard-body']}>
          <div
            className={classNames(
              styles['content-heard-body-title'],
              styles['content-heard-body-title-click'],
              'content-ellipsis',
            )}
            onClick={onContext}
          >
            {info.Title || '-'}
          </div>
          <div className={styles['content-heard-body-description']} style={{ flexWrap: 'wrap' }}>
            <YakitTag color="info">ID:{info.Id}</YakitTag>
            <Divider type="vertical" style={{ height: 16, margin: '0 8px' }} />
            <span className={styles['description-port']}>
              {t('RightBugAuditResultHeader.project')}
              {info.ProgramName || '-'}
            </span>
            <Divider type="vertical" style={{ height: 16, margin: '0 8px' }} />
            <span className={styles['content-heard-body-time']}>
              {t('RightBugAuditResultHeader.discovery_time_colon')}
              {info.CreatedAt ? formatTimestamp(info.CreatedAt) : '-'}
            </span>
          </div>
        </div>
      </div>
      {extra && <div className={styles['content-heard-right']}>{extra}</div>}
    </div>
  )
})

export interface RightBugAuditResultProps {
  info: SSARisk
  columnSize?: number
  isScroll?: boolean
  extra?: React.ReactNode
  boxStyle?: React.CSSProperties
}

export const RightBugAuditResult: React.FC<RightBugAuditResultProps> = React.memo((props) => {
  const { info, columnSize, extra, boxStyle } = props

  return (
    <div
      className={classNames(styles['yakit-risk-details-content'], 'yakit-descriptions', {
        [styles['yakit-risk-details-content-no-border']]: true,
      })}
      style={boxStyle}
    >
      <RightBugAuditResultHeader info={info} extra={extra} />
      <AuditResultDescribe info={info} columnSize={columnSize} />
    </div>
  )
})

interface AuditResultCollapseProps {
  data: YakURLDataItemProps[]
  jumpCodeScanPage?: (v: string) => void
  isShowExtra?: boolean
  collapseProps?: CollapseProps
}

export const AuditResultCollapse: React.FC<AuditResultCollapseProps> = React.memo((props) => {
  const { data, jumpCodeScanPage, isShowExtra, collapseProps } = props
  const { t, i18n } = useI18nNamespaces(['risk'])

  const titleRender = (info: YakURLDataItemProps) => {
    const { index, code_range, source, ResourceName } = info
    const lastSlashIndex = code_range.url.lastIndexOf('/')
    const fileName = code_range.url.substring(lastSlashIndex + 1)
    return (
      <div className={styles['node-content']}>
        <div className={classNames(styles['content-body'])}>
          <div className={classNames(styles['name'], 'yakit-content-single-ellipsis')}>{ResourceName}</div>
          <Tooltip title={`${code_range.url}:${code_range.start_line}`}>
            <div className={classNames(styles['detail'], 'yakit-content-single-ellipsis')}>
              {fileName}:{code_range.start_line}
            </div>
          </Tooltip>
        </div>
        {isShowExtra && (
          <Tooltip title={t('AuditResultCollapse.open_in_code_audit')}>
            <YakitButton
              type="text2"
              icon={<TerminalOutlined color="currentColor" />}
              onClick={(e) => {
                e.stopPropagation()
                jumpCodeScanPage && jumpCodeScanPage(`/${index}`)
              }}
            />
          </Tooltip>
        )}
      </div>
    )
  }

  const renderItem = (info: YakURLDataItemProps) => {
    return <YakRiskCodemirror info={info} />
  }
  return (
    <div className={styles['audit-result-collapse']}>
      <CollapseList
        type="sideBar"
        // onlyKey='index'
        list={data}
        titleRender={titleRender}
        renderItem={renderItem}
        collapseProps={collapseProps}
      />
    </div>
  )
})

interface YakRiskCodemirrorProps {
  info: YakURLDataItemProps
  editorDidMount?: (editor: any) => void
}

export const YakRiskCodemirror: React.FC<YakRiskCodemirrorProps> = React.memo((props) => {
  const { info, editorDidMount } = props
  const filename = info.code_range.url.split('/').pop()
  const { start_line, end_line, source_code_line, start_column, end_column } = info.code_range
  return (
    <YakCodemirror
      readOnly={true}
      fileName={filename}
      value={info.source}
      firstLineNumber={source_code_line}
      highLight={{
        from: { line: start_line - source_code_line, ch: start_column }, // 开始位置
        to: { line: end_line - source_code_line, ch: end_column }, // 结束位置
      }}
      editorDidMount={editorDidMount}
    />
  )
})
