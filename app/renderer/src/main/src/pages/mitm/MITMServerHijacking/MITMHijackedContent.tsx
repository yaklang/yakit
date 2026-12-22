import { YakitRadioButtons } from '@/components/yakitUI/YakitRadioButtons/YakitRadioButtons'
import { info, yakitFailed, yakitNotify } from '@/utils/notification'
import { useCreation, useInViewport, useMemoizedFn, useThrottleFn } from 'ahooks'
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { MITMResponse, TraceInfo } from '../MITMPage'
import styles from './MITMServerHijacking.module.scss'
import { MITMManualHeardExtra, MITMManualEditor, dropResponse, dropRequest, ManualUrlInfo } from './MITMManual'
import { MITMLogHeardExtra } from './MITMLog'
import ReactResizeDetector from 'react-resize-detector'
import { useStore } from '@/store/mitmState'
import { HTTPFlowRealTimeTableAndEditor } from '@/components/HTTPHistory'
import { useBuiltinTagList } from '@/components/HTTPFlowTable/useBuiltinTagList'
import type { MITMContentReplacerRule } from '../MITMRule/MITMRuleType'
import emiter from '@/utils/eventBus/eventBus'
import type { MITMAdvancedFilter, MITMFilterData, MITMFilterSchema } from '../MITMServerStartForm/MITMFilters'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import {
  InformationCircleOutlined,
  RefreshOutlined,
  XOutlined,
  ChevronDownOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { OutlineConfiguredIcon, OutlineUnConfiguredIcon } from '@yakit-libs/yakit-ui-icons/oldicon'
import { StringToUint8Array, Uint8ArrayToString } from '@/utils/str'
import { prettifyPacketCode } from '@/utils/prettifyPacket'
import { convertLocalMITMFilterRequest, convertMITMFilterUI } from '../MITMServerStartForm/utils'
import cloneDeep from 'lodash/cloneDeep'
import { defaultMITMFilterData } from '@/defaultConstants/mitm'
import MITMFiltersModal, { getAdvancedFlag, getMitmHijackFilter } from '../MITMServerStartForm/MITMFiltersModal'
import { Badge, Tooltip } from 'antd'
import MITMContext, { MITMVersion } from '../Context/MITMContext'
import {
  type ClientMITMHijackedResponse,
  type MITMContentReplacersRequest,
  type MITMForwardModifiedRequest,
  type MITMForwardModifiedResponseRequest,
  type MITMHijackGetFilterRequest,
  grpcClientMITMHijacked,
  grpcMITMAutoForward,
  grpcMITMCancelHijackedCurrentResponseById,
  grpcMITMContentReplacers,
  grpcMITMForwardModifiedRequest,
  grpcMITMForwardModifiedResponse,
  grpcMITMForwardRequestById,
  grpcMITMForwardResponseById,
  grpcMITMGetFilter,
  grpcMITMHijackGetFilter,
  grpcMITMHijackedCurrentResponseById,
  grpcMITMSetFilter,
  isMITMResponse,
} from '../MITMHacker/utils'
import type { ManualHijackTypeProps, MITMManualRefProps } from '../MITMManual/MITMManualType'
import { grpcMITMV2RecoverManualHijack } from '../MITMManual/utils'
import {
  isHijackEditorMode,
  resolveConditionalHijackViewMode,
  shouldSyncAutoForwardMode,
} from '../MITMManual/conditionalHijackMode'
import {
  resolveV1ConditionalHijackModeAfterCompletion,
  resolveV1HijackMessageAction,
  type V1ConditionalHijackCompletion,
  V1HijackMessageAction,
} from './conditionalHijackV1'
import { TableTotalAndSelectNumber } from '@/components/TableTotalAndSelectNumber/TableTotalAndSelectNumber'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { YakitMenu } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { RemoteGV } from '@/yakitGV'
import { YakitCheckbox } from '@/components/yakitUI/YakitCheckbox/YakitCheckbox'
import { JSONParseLog } from '@/utils/tool'
import { PluginExecuteResult } from '@/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult'
import type { HoldGRPCStreamInfo } from '@/hook/useHoldGRPCStream/useHoldGRPCStreamType'
import { YakitAutoComGroupSearchWithAll } from '@/components/yakitUI/YakitAutoComplete/YakitAutoComGroupSearchWithAll'
import type { StreamUpdateState } from './PluginsOutput/StreamProcessor'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'

const MITMManual = React.lazy(() => import('@/pages/mitm/MITMManual/MITMManual'))

const { ipcRenderer } = window.require('electron')

export type MITMStatus = 'hijacking' | 'hijacked' | 'idle'
interface MITMHijackedContentProps {
  status: MITMStatus
  setStatus: (status: MITMStatus) => any
  autoForward: ManualHijackTypeProps
  setAutoForward: React.Dispatch<React.SetStateAction<ManualHijackTypeProps>>
  downstreamProxyStr: string
  loadedPluginLen: number
  onSelectAll: (e: boolean) => void
  setShowPluginHistoryList: (l: string[]) => void
  setTempShowPluginHistory?: (s: string) => void
  onSetRuleVisible: (v: boolean) => void
  onSetFilterVisible: (v: boolean) => void
  pluginStreamInfo: Record<string, HoldGRPCStreamInfo>
  showPluginStream: string
  setShowPluginStream: React.Dispatch<React.SetStateAction<string>>
  hasPluginsStreamUpdate: boolean
  updatesPlugins?: Map<string, StreamUpdateState>
  pluginOutputRef: React.RefObject<HTMLDivElement>
}

const MITMHijackedContent: React.FC<MITMHijackedContentProps> = React.memo((props) => {
  const {
    status,
    setStatus,
    autoForward,
    setAutoForward,
    downstreamProxyStr,
    loadedPluginLen,
    onSelectAll,
    setShowPluginHistoryList,
    setTempShowPluginHistory,
    onSetRuleVisible,
    onSetFilterVisible,
    pluginStreamInfo,
    showPluginStream,
    setShowPluginStream,
    hasPluginsStreamUpdate,
    updatesPlugins,
    pluginOutputRef,
  } = props
  const { t, i18nRefresh } = useI18nNamespaces(['mitm', 'yakitUi'])
  const mitmContent = useContext(MITMContext)

  const mitmVersion = useCreation(() => {
    return mitmContent.mitmStore.version
  }, [mitmContent.mitmStore.version])

  const [hijackResponseType, setHijackResponseType] = useState<'onlyOne' | 'all' | 'never'>('never') // 劫持类型

  const [forResponse, setForResponse] = useState(false)
  const [urlInfo, setUrlInfo] = useState(t('MITMHijackedContent.listening'))
  const [ipInfo, setIpInfo] = useState('')

  // 当前正在劫持的请求/响应，是否是 Websocket
  const [currentIsWebsocket, setCurrentIsWebsocket] = useState(false)
  // 当前正在劫持的请求/响应
  const [currentIsForResponse, setCurrentIsForResponse] = useState(false)

  // 存储修改前和修改后的包！
  const [currentPacketInfo, setCurrentPacketInfo] = useState<{
    requestPacket: string
    currentPacket: string
    currentPacketId: number
    isHttp: boolean
    traceInfo: TraceInfo
  }>({
    requestPacket: '',
    currentPacketId: 0,
    currentPacket: '',
    isHttp: true,
    traceInfo: {
      AvailableDNSServers: [],
      DurationMs: 0,
      DNSDurationMs: 0,
      ConnDurationMs: 0,
      TotalDurationMs: 0,
    },
  })
  const { currentPacket, currentPacketId, isHttp, requestPacket, traceInfo } = currentPacketInfo

  const [modifiedPacket, setModifiedPacket] = useState<string>('')
  useEffect(() => {
    setModifiedPacket(currentPacket)
  }, [currentPacket])

  const [width, setWidth] = useState<number>(0)
  const [height, setHeight] = useState<number>(0)

  const { setIsRefreshHistory } = useStore()

  const [calloutColor, setCalloutColor] = useState<string>('')

  // 是否有新数据
  const [hasNewData, setHasNewData] = useState<boolean>(false)
  const [sourceType, setSourceType] = useState<string>('mitm')
  const [tableTotal, setTableTotal] = useState<number>(0)
  const [tableSelectNum, setTableSelectNum] = useState<number>(0)
  // 性能优化：高流量下这三个 setState 由 HTTPFlowRealTimeTableAndEditor 每条流回调触发，
  // 用 throttle 合并到 500ms 最多一次，避免 header 频繁重渲染
  const { run: throttledSetHasNewData } = useThrottleFn((v: boolean) => setHasNewData(v), { wait: 500 })
  const { run: throttledSetTableTotal } = useThrottleFn((v: number) => setTableTotal(v), { wait: 500 })
  const { run: throttledSetTableSelectNum } = useThrottleFn((v: number) => setTableSelectNum(v), { wait: 500 })
  const mitmHijackedContentRef = useRef<HTMLDivElement>(null)
  const [inViewport] = useInViewport(mitmHijackedContentRef)
  const { builtinTagList } = useBuiltinTagList(autoForward === 'log', inViewport)
  const [manualTableTotal, setManualTableTotal] = useState<number>(0)
  const [manualTableSelectNumber, setManualTableSelectNumber] = useState<number>(0)
  const [mitmV2PopoverVisible, setMITMV2PopoverVisible] = useState<boolean>(false)
  const [isOnlyLookResponse, setIsOnlyLookResponse] = useState<boolean>(false)
  const mitmManualRef = useRef<MITMManualRefProps>({
    onBatchDiscardData: () => {},
    onBatchSubmitData: () => {},
    onBatchHijackingResponse: () => {},
    onSubmitAllData: () => {},
  })

  /** 黄色提示 start */
  const moreRuleLimitFlagRef = useRef<boolean>(true)
  const [moreRuleLimit, setMoreRuleLimit] = useState<boolean>(false)
  const [whiteListFlag, setWhiteListFlag] = useState<boolean>(false) // 是否配置过过滤器白名单文案
  // 性能优化：whiteFilter 仅在 setFilters 回调中读取，不在 JSX/依赖中，改为 ref 避免后台获取 filter 时重渲染
  const whiteFilterRef = useRef<{
    baseFilter: MITMFilterSchema
    advancedFilters: MITMAdvancedFilter[]
  }>()
  const [openRepRuleFlag, setOpenRepRuleFlag] = useState<boolean>(false) // 是否开启过替换规则
  // 性能优化：curRules 仅在 setRules/setRulesAllDisable 回调中读取，不在 JSX/依赖中，改为 ref 避免后台获取规则时重渲染
  const curRulesRef = useRef<MITMContentReplacerRule[]>([])
  const [alertVisible, setAlertVisible] = useState<boolean>(false)
  // 性能优化：params/wrapperStyle 用 useMemo 缓存，避免每次渲染创建新对象破坏子组件 React.memo
  const tableParams = useMemo(() => ({ SourceType: sourceType }), [sourceType])
  const tableWrapperStyle = useMemo(() => ({ padding: 0 }), [])
  // 性能优化：提取 onResize 为 useMemoizedFn，避免每次渲染创建新引用
  const onResize = useMemoizedFn((w?: number, h?: number) => {
    if (w) setWidth(w)
    if (h) setHeight(h)
  })
  const onQueryParams = useMemoizedFn((queryParams) => {
    try {
      const processQuery = JSONParseLog(queryParams, { page: 'MITMHijackedContent', fun: 'onQueryParams' }) || {}
      delete processQuery.Pagination
      delete processQuery.AfterId
      delete processQuery.BeforeId
      delete processQuery.ProcessName
      emiter.emit(
        'onMITMLogProcessQuery',
        JSON.stringify({ queryStr: JSON.stringify(processQuery), version: mitmVersion }),
      )
    } catch (error) {}
  })
  const getMITMFilter = useMemoizedFn(() => {
    grpcMITMGetFilter()
      .then((res: MITMFilterSchema) => {
        const data = convertMITMFilterUI(res.FilterData || cloneDeep(defaultMITMFilterData))
        const val = data.baseFilter
        whiteFilterRef.current = {
          baseFilter: val,
          advancedFilters: data.advancedFilters,
        }
        const includeHostnameFlag = val?.includeHostname ? !!val?.includeHostname.length : false
        const includeUriFlag = val?.includeUri ? !!val?.includeUri.length : false
        const includeSuffixFlag = val?.includeSuffix ? !!val?.includeSuffix.length : false
        const includePortsFlag = val?.includePorts ? !!val?.includePorts.length : false
        const flag =
          includeHostnameFlag ||
          includeUriFlag ||
          includeSuffixFlag ||
          includePortsFlag ||
          getAdvancedFlag(data.advancedFilters)
        setWhiteListFlag(flag)
        if (flag) {
          setAlertVisible(true)
        }
      })
      .catch((err) => {
        yakitFailed(t('MITMHijackedContent.failed_to_get_mitm_filter') + err)
      })
  })
  const setFilters = useMemoizedFn(() => {
    if (whiteFilterRef.current) {
      const filter: MITMFilterData = {
        ...convertLocalMITMFilterRequest(whiteFilterRef.current),
        IncludeHostnames: [],
        IncludeSuffix: [],
        IncludeUri: [],
        IncludePorts: [],
      }
      grpcMITMSetFilter({
        FilterData: filter,
        version: mitmVersion,
      })
        .then(() => {
          setTimeout(() => {
            getMITMFilter()
          }, 500)
        })
        .catch((err) => {
          yakitFailed(t('MITMHijackedContent.failed_to_delete_filter_include_items') + err)
        })
    }
  })
  const setRules = useMemoizedFn(() => {
    const newRules: MITMContentReplacerRule[] = []
    curRulesRef.current.forEach((item) => {
      if (item.Disabled) {
        newRules.push(item)
      } else {
        newRules.push({ ...item, NoReplace: true })
      }
    })
    const value: MITMContentReplacersRequest = {
      replacers: newRules,
      version: mitmVersion,
    }
    grpcMITMContentReplacers(value, true)
      .then((val) => {
        setTimeout(() => {
          getRules()
        }, 500)
        yakitNotify('success', t('MITMHijackedContent.successfully_enabled_no_replacement_for_'))
      })
      .catch((e) => {
        yakitNotify('error', t('MITMHijackedContent.disable_failed'))
      })
  })
  const setRulesAllDisable = useMemoizedFn(() => {
    const newRules: MITMContentReplacerRule[] = curRulesRef.current.map((item) => ({ ...item, Disabled: true }))
    const value: MITMContentReplacersRequest = {
      replacers: newRules,
      version: mitmVersion,
    }
    grpcMITMContentReplacers(value, true)
      .then((val) => {
        setTimeout(() => {
          getRules()
        }, 500)
        yakitNotify('success', t('MITMHijackedContent.successfully_enabled_disable_all_rule_bu'))
      })
      .catch((e) => {
        yakitNotify('error', t('MITMHijackedContent.disable_failed'))
      })
  })
  const getRules = useMemoizedFn(() => {
    ipcRenderer
      .invoke('GetCurrentRules', {})
      .then((rsp: { Rules: MITMContentReplacerRule[] }) => {
        const newRules = rsp.Rules.map((ele) => ({ ...ele, Id: ele.Index }))
        curRulesRef.current = [...newRules]
        const findOpenRepRule = newRules.find(
          (item) => !item.Disabled && (!item.NoReplace || item.Drop || item.ExtraRepeat),
        )
        const flag = findOpenRepRule !== undefined
        const flag2 = newRules.every((item) => item.Disabled === true)
        setOpenRepRuleFlag(flag)
        if (flag2) {
          setMoreRuleLimit(false)
        }
        if (flag) {
          setAlertVisible(true)
        }
      })
      .catch((e) => yakitFailed(t('MITMServerForm.failed_to_get_rule_list') + e))
  })
  useEffect(() => {
    getMITMFilter()
    getRules()
    emiter.on('onRefFilterWhiteListEvent', onRefFilterWhiteListEvent)
    emiter.on('onRefreshRuleEvent', onRefreshRuleEvent)
    emiter.on('onMitmRuleMoreLimt', onMitmRuleMoreLimt)
    return () => {
      emiter.off('onRefFilterWhiteListEvent', onRefFilterWhiteListEvent)
      emiter.off('onRefreshRuleEvent', onRefreshRuleEvent)
      emiter.off('onMitmRuleMoreLimt', onMitmRuleMoreLimt)
    }
  }, [])
  useEffect(() => {
    if (loadedPluginLen) setAlertVisible(true)
  }, [loadedPluginLen])

  const onRefFilterWhiteListEvent = useMemoizedFn((version) => {
    if (version !== mitmVersion) return
    getMITMFilter()
  })
  const onRefreshRuleEvent = useMemoizedFn((version) => {
    if (version !== mitmVersion) return
    getRules()
  })
  const onMitmRuleMoreLimt = useMemoizedFn(() => {
    if (!moreRuleLimit && moreRuleLimitFlagRef.current) {
      setMoreRuleLimit(true)
      setAlertVisible(true)
      yakitNotify('info', t('MITMHijackedContent.enabling_colorizationmatching_rules_may_'))
    }
  })
  const clearLoadedPlugins = () => {
    return (
      <YakitButton type="text" colors="danger" onClick={() => onSelectAll(false)} style={{ padding: 0 }}>
        清空
      </YakitButton>
    )
  }
  const openReplaceRule = () => {
    return (
      <YakitButton type="text" onClick={() => onSetRuleVisible(true)} style={{ padding: 0 }}>
        替换规则
      </YakitButton>
    )
  }
  const openWhiteFilter = () => {
    return (
      <YakitButton type="text" onClick={() => onSetFilterVisible(true)} style={{ padding: 0 }}>
        过滤器
      </YakitButton>
    )
  }
  const closeDisposition = (key: 'rule' | 'filter' | 'all' | 'moreRuleLimit') => {
    return (
      <YakitButton
        type="text"
        colors="danger"
        onClick={() => {
          switch (key) {
            case 'filter':
              setFilters()
              break
            case 'rule':
              setRules()
              break
            case 'all':
              setFilters()
              setRules()
              break
            case 'moreRuleLimit':
              setRulesAllDisable()
              break
            default:
              break
          }
        }}
        style={{ padding: 0 }}
      >
        关闭
      </YakitButton>
    )
  }

  const whiteListMsg = useMemoizedFn(() => {
    return (
      <>
        检测到配置{openWhiteFilter()}，如抓包有问题可先将白名单设置{closeDisposition('filter')}
        <Tooltip title={t('MITMHijackedContent.when_disabled_all_content_matching_the_f')}>
          <InformationCircleOutlined className={styles['circle-icon']} color="currentColor" />
        </Tooltip>
        。
      </>
    )
  })

  const openRepRuleMsg = useMemoizedFn(() => {
    return (
      <>
        检测到配置{openReplaceRule()}，如抓包有问题可先将替换{closeDisposition('rule')}
        <Tooltip title={t('MITMHijackedContent.when_disabled_the_no_replacement_for_all')}>
          <InformationCircleOutlined className={styles['circle-icon']} color="currentColor" />
        </Tooltip>
        。
      </>
    )
  })

  const whiteListAndOpenRepRuleMsg = useMemoizedFn(() => {
    return (
      <>
        检测到配置{openReplaceRule()}和{openWhiteFilter()}白名单，如抓包有问题可先将配置
        {closeDisposition('all')}
        <Tooltip title={t('MITMHijackedContent.disable_no_replace_and_delete_content')}>
          <InformationCircleOutlined className={styles['circle-icon']} color="currentColor" />
        </Tooltip>
        。
      </>
    )
  })

  const loadedPluginMsg = useMemoizedFn(() => {
    return (
      <>
        检测到加载{loadedPluginLen}个插件，如抓包有问题可点击{clearLoadedPlugins()}取消加载插件。
      </>
    )
  })

  const moreRuleLimitMsg = useMemoizedFn(() => {
    return (
      <>
        检测到性能下降，如配置染色/匹配规则，可先将规则{closeDisposition('moreRuleLimit')}
        <Tooltip title={t('MITMHijackedContent.when_disabled_all_rules_will_be_disabled')}>
          <InformationCircleOutlined className={styles['circle-icon']} color="currentColor" />
        </Tooltip>
        。
      </>
    )
  })

  const alertMsg = useMemo(() => {
    if (whiteListFlag && openRepRuleFlag && loadedPluginLen && moreRuleLimit) {
      return (
        <>
          {whiteListAndOpenRepRuleMsg()}
          {loadedPluginMsg()}
          {moreRuleLimitMsg()}
        </>
      )
    }

    if (whiteListFlag && openRepRuleFlag && loadedPluginLen) {
      return (
        <>
          {whiteListMsg()}
          {openRepRuleMsg()}
          {loadedPluginMsg()}
        </>
      )
    }
    if (whiteListFlag && openRepRuleFlag && moreRuleLimit) {
      return (
        <>
          {whiteListAndOpenRepRuleMsg()}
          {moreRuleLimitMsg()}
        </>
      )
    }
    if (whiteListFlag && loadedPluginLen && moreRuleLimit) {
      return (
        <>
          {whiteListMsg()}
          {loadedPluginMsg()}
          {moreRuleLimitMsg()}
        </>
      )
    }

    if (openRepRuleFlag && loadedPluginLen && moreRuleLimit) {
      return (
        <>
          {openRepRuleMsg()}
          {loadedPluginMsg()}
          {moreRuleLimitMsg()}
        </>
      )
    }

    if (whiteListFlag && openRepRuleFlag) return whiteListAndOpenRepRuleMsg()
    if (whiteListFlag && loadedPluginLen) {
      return (
        <>
          {whiteListMsg()}
          {loadedPluginMsg()}
        </>
      )
    }
    if (whiteListFlag && moreRuleLimit) {
      return (
        <>
          {whiteListMsg()}
          {moreRuleLimitMsg()}
        </>
      )
    }

    if (openRepRuleFlag && loadedPluginLen) {
      return (
        <>
          {openRepRuleMsg()}
          {loadedPluginMsg()}
        </>
      )
    }
    if (openRepRuleFlag && moreRuleLimit) {
      return (
        <>
          {openRepRuleMsg()}
          {moreRuleLimitMsg()}
        </>
      )
    }

    if (loadedPluginLen && moreRuleLimit) {
      return (
        <>
          {loadedPluginMsg()}
          {moreRuleLimitMsg()}
        </>
      )
    }

    if (whiteListFlag) return whiteListMsg()
    if (openRepRuleFlag) return openRepRuleMsg()
    if (loadedPluginLen) return loadedPluginMsg()
    if (moreRuleLimit) return moreRuleLimitMsg()
    return ''
  }, [openRepRuleFlag, whiteListFlag, loadedPluginLen, moreRuleLimit])
  useEffect(() => {
    if (alertMsg === '') {
      setAlertVisible(false)
    }
  }, [alertMsg])
  /** 黄色提示 end */

  const isManual = useCreation(() => {
    return autoForward === 'manual'
  }, [autoForward])
  const isHijackEditor = useCreation(() => {
    return isHijackEditorMode(autoForward)
  }, [autoForward])
  useEffect(() => {
    if (!shouldSyncAutoForwardMode(autoForward)) return

    const value: MITMHijackGetFilterRequest = {
      isManual: !isManual,
      version: mitmVersion,
    }
    grpcMITMAutoForward(value).finally(() => {
      console.info(t('MITMHijackedContent.set_server_auto_forward', { value: !isManual }))
    })
    if (mitmVersion === MITMVersion.V2 && autoForward === 'manual') {
      grpcMITMV2RecoverManualHijack()
    }
  }, [autoForward])

  /** 条件劫持 start */
  const [filtersVisible, setFiltersVisible] = useState<boolean>(false)
  const [hijackFilterFlag, setHijackFilterFlag] = useState<boolean>(false)
  const getMITMHijackFilter = useMemoizedFn(() => {
    grpcMITMHijackGetFilter()
      .then((res: MITMFilterSchema) => {
        const data = convertMITMFilterUI(res.FilterData || cloneDeep(defaultMITMFilterData))
        const flag = getMitmHijackFilter(data.baseFilter, data.advancedFilters)
        setHijackFilterFlag(flag)
      })
      .catch((err) => {
        yakitFailed(t('MITMHijackedContent.failed_to_get_conditional_hijack_filter') + err)
      })
  })
  useEffect(() => {
    getMITMHijackFilter()
    getMITMManualIsHijackResponse()
  }, [])
  /** 条件劫持 end */

  // 自动转发劫持，进行的操作
  useEffect(() => {
    // v1版本的手动劫持处理
    if (mitmVersion !== MITMVersion.V1) return
    grpcClientMITMHijacked(mitmVersion).on((data: ClientMITMHijackedResponse) => {
      if (mitmVersion === MITMVersion.V1) {
        if (!isMITMResponse(data)) return
        forwardHandler(data)
      }
    })
    return () => {
      grpcClientMITMHijacked(mitmVersion).remove()
    }
  }, [autoForward])

  const forwardHandler = useMemoizedFn((msg: MITMResponse) => {
    if (msg?.RemoteAddr) {
      setIpInfo(msg?.RemoteAddr)
    } else {
      setIpInfo('')
    }
    setCurrentIsWebsocket(!!msg?.isWebsocket)
    setCurrentIsForResponse(!!msg?.forResponse)
    const decision = resolveV1HijackMessageAction({
      mode: autoForward,
      forResponse: !!msg.forResponse,
      hasRequest: !!msg.request,
      hasResponse: !!msg.response,
      responseId: msg.responseId,
      taskSource: msg.hijackTaskSource,
      legacyHijackFilterEnabled: hijackFilterFlag,
    })

    if (msg.forResponse) {
      if (decision.action === V1HijackMessageAction.InvalidResponse) {
        yakitFailed(t('MITMHijackedContent.bug__mitm_error__failed_to_get_correct_r'))
        return
      }
      if (decision.action === V1HijackMessageAction.ForwardResponse) {
        forwardResponse(msg.responseId || 0)
        if (currentPacket) {
          clearCurrentPacket()
        }
      } else if (decision.action === V1HijackMessageAction.InterceptResponse) {
        // InvalidResponse above guarantees these fields for this action.
        const response = msg.response!
        const responseId = msg.responseId!
        if (decision.shouldActivateConditionalView) {
          setAutoForward(resolveConditionalHijackViewMode(msg.hijackTaskSource))
          info(t('MITMManual.conditional_hijack_triggered'))
        }
        setForResponse(true)
        setCurrentPacketInfo({
          currentPacket: msg?.isWebsocket ? Uint8ArrayToString(msg.Payload) : Uint8ArrayToString(response),
          currentPacketId: responseId,
          isHttp: msg.isHttps,
          requestPacket: Uint8ArrayToString(msg.request),
          traceInfo: msg.traceInfo || {
            AvailableDNSServers: [],
            DurationMs: 0,
            DNSDurationMs: 0,
            ConnDurationMs: 0,
            TotalDurationMs: 0,
          },
        })
        setStatus('hijacked')
      }
    } else if (decision.action === V1HijackMessageAction.InterceptRequest) {
      const updateRequest = () => {
        setForResponse(false)
        setCurrentPacketInfo({
          currentPacket: msg?.isWebsocket ? Uint8ArrayToString(msg.Payload) : Uint8ArrayToString(msg.request),
          currentPacketId: msg.id,
          isHttp: msg.isHttps,
          requestPacket: Uint8ArrayToString(msg.request),
          traceInfo: msg.traceInfo || {
            AvailableDNSServers: [],
            DurationMs: 0,
            DNSDurationMs: 0,
            ConnDurationMs: 0,
            TotalDurationMs: 0,
          },
        })
        setUrlInfo(msg.url)
        setStatus('hijacked')
      }

      if (decision.shouldActivateConditionalView) {
        setAutoForward(resolveConditionalHijackViewMode(msg.hijackTaskSource))
        info(t('MITMManual.conditional_hijack_triggered'))
      }
      updateRequest()
    } else if (decision.action === V1HijackMessageAction.ForwardRequest) {
      forwardRequest(msg.id)
      if (currentPacket) {
        clearCurrentPacket()
      }
    }
  })
  const clearCurrentPacket = () => {
    setCurrentPacketInfo({
      currentPacketId: 0,
      currentPacket: '',
      requestPacket: '',
      isHttp: true,
      traceInfo: {
        AvailableDNSServers: [],
        DurationMs: 0,
        DNSDurationMs: 0,
        ConnDurationMs: 0,
        TotalDurationMs: 0,
      },
    })
  }

  const closeConditionalHijackView = useMemoizedFn((completion: V1ConditionalHijackCompletion) => {
    setAutoForward((mode) => resolveV1ConditionalHijackModeAfterCompletion(mode, completion))
  })

  const handleAutoForward = useMemoizedFn((e: ManualHijackTypeProps) => {
    try {
      if (!isManual) {
        setHijackResponseType('never')
      }
      setAutoForward(e)
      if (currentPacket && currentPacketId) {
        forward(e === 'manual')
      }
    } catch (e) {
      console.info(e)
    }
  })

  const hijacking = useMemoizedFn(() => {
    clearCurrentPacket()
    setStatus('hijacking')
  })

  // 美化
  const [beautifyTriggerRefresh, setBeautifyTriggerRefresh] = useState<boolean>(false) // 美化触发编辑器刷新
  const onSetBeautifyTrigger = useMemoizedFn((flag: boolean) => {
    if (modifiedPacket === '') {
      return
    }
    const encoder = new TextEncoder()
    const bytes = encoder.encode(modifiedPacket)
    const mb = bytes.length / 1024 / 1024
    if (mb > 0.5) {
      return
    } else {
      prettifyPacketCode(modifiedPacket).then((res) => {
        if (res) {
          setCurrentPacketInfo((prev) => ({ ...prev, currentPacket: Uint8ArrayToString(res as Uint8Array) }))
          setBeautifyTriggerRefresh(flag)
        }
      })
    }
  })

  // 切换劫持类型
  const onSetHijackResponseType = useMemoizedFn((val) => {
    switch (val) {
      case 'onlyOne':
        allowHijackedResponseByRequest(currentPacketId)
        break
      case 'all':
        if (currentPacketId > 0) {
          allowHijackedResponseByRequest(currentPacketId)
        }
        info(t('MITMHijackedContent.hijack_all_response_content'))
        break
      case 'never':
        cancelHijackedResponseByRequest(currentPacketId)
        info(t('MITMHijackedContent.hijack_requests_only'))
        break
      default:
        break
    }
    setHijackResponseType(val)
  })
  useEffect(() => {
    if (hijackResponseType === 'all' && currentPacketId > 0) {
      allowHijackedResponseByRequest(currentPacketId)
    }
  }, [hijackResponseType, currentPacketId])

  // 丢弃数据
  const onDiscardRequest = useMemoizedFn(() => {
    hijacking()
    if (forResponse) {
      dropResponse(currentPacketId)
    } else {
      dropRequest(currentPacketId)
    }
    setForResponse(false)
    setCalloutColor('')
    setUrlInfo(t('MITMHijackedContent.listening'))
    setIpInfo('')
    closeConditionalHijackView({ action: 'discard' })
  })

  // 这个 Forward 提交数据、切换tab、编辑器右键菜单会调用
  const forward = useMemoizedFn((isManual: boolean) => {
    // ID 不存在
    if (!currentPacketId) {
      return
    }
    setStatus('hijacking')
    setIsRefreshHistory(true)
    if (hijackResponseType !== 'all') {
      setHijackResponseType('never')
    }
    setForResponse(false)
    const modifiedPacketBytes = StringToUint8Array(modifiedPacket)
    if (forResponse) {
      const value: MITMForwardModifiedResponseRequest = {
        response: modifiedPacketBytes,
        responseId: currentPacketId,
      }
      grpcMITMForwardModifiedResponse(value).finally(() => {
        clearCurrentPacket()
        closeConditionalHijackView({ action: 'forward-response' })
      })
    } else {
      const value: MITMForwardModifiedRequest = {
        id: currentPacketId,
        request: modifiedPacketBytes,
        Tags: calloutColor ? [calloutColor] : [],
        autoForwardValue: !isManual,
      }
      grpcMITMForwardModifiedRequest(value).finally(() => {
        clearCurrentPacket()
        setCalloutColor('')
        closeConditionalHijackView({
          action: 'forward-request',
          isManual,
          hijackResponseType,
        })
      })
    }
  })

  /**刷新手动劫持 */
  const onRefreshManual = useMemoizedFn(() => {
    grpcMITMV2RecoverManualHijack().then(() => {
      yakitNotify('info', t('MITMHijackedContent.refresh_successful'))
    })
  })
  const onSubmitAll = useMemoizedFn(() => {
    mitmManualRef.current.onSubmitAllData()
  })
  /**手动劫持批量操作 */
  const onMITMManualBatchOperate = useMemoizedFn(({ key, keyPath }) => {
    switch (key) {
      case 'batch-hijacking-response':
        mitmManualRef.current.onBatchHijackingResponse()
        break
      case 'batch-submit-data':
        mitmManualRef.current.onBatchSubmitData()
        break
      case 'batch-discard-data':
        mitmManualRef.current.onBatchDiscardData()
        break
      default:
        break
    }
    setMITMV2PopoverVisible(false)
  })
  const onHijackResponse = useMemoizedFn((e) => {
    const c = e.target.checked
    setIsOnlyLookResponse(c)
    setRemoteValue(RemoteGV.MITMManualIsOnlyLookResponse, `${c}`)
  })
  const getMITMManualIsHijackResponse = useMemoizedFn(() => {
    getRemoteValue(RemoteGV.MITMManualIsOnlyLookResponse).then((res) => {
      if (res) {
        setIsOnlyLookResponse(res === 'true')
      }
    })
  })
  const onRenderHeardExtra = useMemoizedFn(() => {
    return (
      <>
        {/* 手动劫持 */}
        <div style={{ display: isHijackEditor ? 'block' : 'none', width: '100%' }}>
          {mitmVersion === MITMVersion.V2 ? (
            <div className={styles['mitm-v2-hijacked-manual-heard-extra']}>
              <div className={styles['mitm-v2-hijacked-manual-heard-extra-left']}>
                <TableTotalAndSelectNumber total={manualTableTotal} selectNum={manualTableSelectNumber} />
              </div>
              <div className={styles['mitm-v2-hijacked-manual-heard-extra-right']}>
                <div className={styles['mitm-v2-switch']}>
                  <YakitCheckbox checked={isOnlyLookResponse} onChange={onHijackResponse} />
                  <Tooltip title={t('MITMHijackedContent.when_checked_all_requests_will_be_forwar')} placement="top">
                    <span className={styles['mitm-v2-switch-label']}>只看响应</span>
                  </Tooltip>
                </div>
                <YakitPopover
                  classNames={{ root: styles['mitm-v2-hijacked-manual-drop-down-popover'] }}
                  content={
                    <YakitMenu
                      width={150}
                      selectedKeys={[]}
                      data={[
                        {
                          key: 'batch-submit-data',
                          label: t('MITMHijackedContent.batch_forward'),
                        },
                        {
                          key: 'batch-discard-data',
                          label: t('MITMHijackedContent.batch_drop'),
                        },
                        {
                          key: 'batch-hijacking-response',
                          label: t('MITMHijackedContent.batch_hijack_response'),
                        },
                      ]}
                      onClick={onMITMManualBatchOperate}
                    />
                  }
                  trigger="click"
                  placement="bottomLeft"
                  open={mitmV2PopoverVisible}
                  onOpenChange={setMITMV2PopoverVisible}
                >
                  <YakitButton
                    type="outline2"
                    disabled={!manualTableSelectNumber}
                    onClick={(e) => {
                      e.stopPropagation()
                    }}
                  >
                    批量操作
                    <ChevronDownOutlined size={16} />
                  </YakitButton>
                </YakitPopover>
                <YakitButton onClick={onSubmitAll}>全部放行</YakitButton>
                <YakitButton
                  type="outline1"
                  icon={<RefreshOutlined color="currentColor" />}
                  onClick={onRefreshManual}
                />
              </div>
            </div>
          ) : (
            <MITMManualHeardExtra
              urlInfo={urlInfo}
              ipInfo={ipInfo}
              status={status}
              currentIsWebsocket={currentIsWebsocket}
              currentIsForResponse={currentIsForResponse}
              hijackResponseType={hijackResponseType}
              traceInfo={traceInfo}
              setHijackResponseType={onSetHijackResponseType}
              onDiscardRequest={onDiscardRequest}
              onSubmitData={() => forward(isManual)}
              width={width}
              calloutColor={calloutColor}
              onSetCalloutColor={setCalloutColor}
              beautifyTriggerRefresh={beautifyTriggerRefresh}
              onSetBeautifyTrigger={onSetBeautifyTrigger}
            />
          )}
        </div>
        {/* 自动放行 */}
        <div style={{ display: autoForward === 'log' ? 'block' : 'none', width: '100%' }}>
          <MITMLogHeardExtra
            sourceType={sourceType}
            onSetSourceType={setSourceType}
            setShowPluginHistoryList={setShowPluginHistoryList}
            setTempShowPluginHistory={setTempShowPluginHistory}
            tableTotal={tableTotal}
            tableSelectNum={tableSelectNum}
            hasNewData={hasNewData}
          />
        </div>
      </>
    )
  })

  const onRenderContent = useMemoizedFn(() => {
    return (
      <>
        {/* 手动劫持 */}
        <div style={{ display: isHijackEditor ? 'block' : 'none' }} className={styles['mitm-hijacked-manual-content']}>
          {mitmVersion === MITMVersion.V2 ? (
            <MITMManual
              ref={mitmManualRef}
              downstreamProxyStr={downstreamProxyStr}
              autoForward={autoForward}
              setAutoForward={setAutoForward}
              handleAutoForward={handleAutoForward}
              setManualTableTotal={setManualTableTotal}
              setManualTableSelectNumber={setManualTableSelectNumber}
              isOnlyLookResponse={isOnlyLookResponse}
              hijackFilterFlag={hijackFilterFlag}
            />
          ) : (
            <>
              {width < 900 && (
                <ManualUrlInfo
                  urlInfo={urlInfo}
                  ipInfo={ipInfo}
                  status={status}
                  currentIsWebsocket={currentIsWebsocket}
                  currentIsForResponse={currentIsForResponse}
                  traceInfo={traceInfo}
                  className={styles['mitm-hijacked-manual-content-url']}
                />
              )}
              <div className={styles['mitm-hijacked-manual-content-editor']}>
                <MITMManualEditor
                  urlInfo={urlInfo}
                  isHttp={isHttp}
                  currentIsWebsocket={currentIsWebsocket}
                  currentPacket={currentPacket}
                  beautifyTriggerRefresh={beautifyTriggerRefresh}
                  modifiedPacket={modifiedPacket}
                  setModifiedPacket={setModifiedPacket}
                  forResponse={forResponse}
                  currentPacketId={currentPacketId}
                  handleAutoForward={handleAutoForward}
                  autoForward={autoForward}
                  forward={forward}
                  hijacking={hijacking}
                  status={status}
                  onSetHijackResponseType={onSetHijackResponseType}
                  currentIsForResponse={currentIsForResponse}
                  requestPacket={requestPacket}
                />
              </div>
            </>
          )}
        </div>
        {/* 自动放行 */}
        <div style={{ display: autoForward === 'log' ? 'block' : 'none', height: `calc(100% - ${height}px)` }}>
          <HTTPFlowRealTimeTableAndEditor
            pageType="MITM"
            noTableTitle={true}
            downstreamProxyStr={downstreamProxyStr}
            params={tableParams}
            onSetTableTotal={throttledSetTableTotal}
            onSetTableSelectNum={throttledSetTableSelectNum}
            onSetHasNewData={throttledSetHasNewData}
            wrapperStyle={tableWrapperStyle}
            onQueryParams={onQueryParams}
            builtinTagList={builtinTagList}
            inViewportOverride={inViewport && autoForward === 'log'}
          />
        </div>
      </>
    )
  })

  // #region 插件输出展示插件
  const [pluginSearchValue, setPluginSearchValue] = useState(t('MITMHijackedContent.other'))
  useEffect(() => {
    setPluginSearchValue(showPluginStream === 'default' ? t('MITMHijackedContent.other') : showPluginStream)
  }, [showPluginStream])
  const hasSinglePluginUpdate = useMemoizedFn((pluginName: string) => {
    const update = updatesPlugins?.get(pluginName)
    return !!(
      update?.hasNewPlugin ||
      update?.newTables?.size ||
      update?.tableDataUpdate?.size ||
      update?.hasNewMarkdown
    )
  })
  const pluginOptions = useMemo(() => {
    return Object.keys(pluginStreamInfo || {}).map((pluginName) => {
      const text = pluginName === 'default' ? t('MITMHijackedContent.other') : pluginName
      return {
        label: (
          <Badge dot={hasSinglePluginUpdate(pluginName)} size="small">
            <span className={styles['pluginOut-select-item']}>{text}</span>
          </Badge>
        ),
        value: text,
        pluginName: pluginName,
      }
    })
  }, [pluginStreamInfo, i18nRefresh])
  // #endregion

  return (
    <div className={styles['mitm-hijacked-content']} ref={mitmHijackedContentRef}>
      <div>
        <ReactResizeDetector
          onResize={onResize}
          handleWidth={true}
          handleHeight={true}
          refreshMode={'debounce'}
          refreshRate={50}
        />
        <div className={styles['mitm-hijacked-heard']}>
          <div className={styles['mitm-hijacked-heard-left']}>
            <YakitRadioButtons
              wrapClassName={styles['mitm-hijacked-heard-tab']}
              buttonStyle="solid"
              value={autoForward}
              options={[
                {
                  label: t('MITMHijackedContent.manual_hijack'),
                  value: 'manual',
                },
                {
                  label: (
                    <>
                      <Tooltip title={t('MITMFiltersModal.hijack_condition')} align={{ offset: [0, 0] }}>
                        <div style={{ display: 'flex' }} onClick={() => setFiltersVisible(true)}>
                          {hijackFilterFlag ? (
                            <OutlineConfiguredIcon className={styles['configuredIcon']} />
                          ) : (
                            <OutlineUnConfiguredIcon className={styles['unconfiguredIcon']} />
                          )}
                        </div>
                      </Tooltip>
                    </>
                  ),
                  value: 'hijackFilter',
                },
                { label: t('MITMHijackedContent.auto_forward'), value: 'log' },
                {
                  label: (
                    <Badge dot={hasPluginsStreamUpdate} offset={[0, 0]}>
                      <span className={styles['pluginOut-text']}>{t('MITMHijackedContent.plugin_output')}</span>
                    </Badge>
                  ),
                  value: 'pluginOutput',
                },
              ]}
              onChange={(e) => {
                if (e.target.value === 'hijackFilter') return
                handleAutoForward(e.target.value)
              }}
            />
            <MITMFiltersModal
              filterType="hijackFilter"
              visible={filtersVisible}
              setVisible={setFiltersVisible}
              isStartMITM={true}
              onSetHijackFilterFlag={setHijackFilterFlag}
            />
          </div>
          <div className={styles['mitm-hijacked-heard-right']}>{onRenderHeardExtra()}</div>
        </div>
        <div className={styles['mitm-alert-msg']} style={{ display: alertVisible ? 'block' : 'none' }}>
          {alertMsg}
          <YakitButton
            style={{ float: 'right' }}
            type="text2"
            size={'middle'}
            icon={<XOutlined color="currentColor" />}
            onClick={() => {
              if (moreRuleLimit) {
                moreRuleLimitFlagRef.current = false
                setMoreRuleLimit(false)
              }
              setAlertVisible(false)
            }}
          />
        </div>
      </div>
      {onRenderContent()}
      {/* 插件输出 */}
      {autoForward === 'pluginOutput' && (
        <div className={styles['pluginOutput-wrapper']} style={{ height: `calc(100% - ${height}px)` }}>
          <div className={styles['pluginOutput-select']}>
            <span className={styles['pluginOutput-pluginName']}>当前插件输出：</span>
            <YakitAutoComGroupSearchWithAll
              size="small"
              wrapperStyle={{ width: 350 }}
              groupSearchWithAll
              placeholder={showPluginStream === 'default' ? t('MITMHijackedContent.other') : showPluginStream}
              virtual
              listHeight={300}
              value={pluginSearchValue}
              options={pluginOptions}
              filterOption={(input: string, option?: any) => {
                if (!option) return false
                return option.value.toLowerCase().includes(input.toLowerCase())
              }}
              showSearch
              onSearch={setPluginSearchValue}
              onSelect={(v, option: any) => {
                setPluginSearchValue(v)
                setShowPluginStream(option.pluginName)
              }}
              allowClear
            />
          </div>
          <div className={styles['pluginOutput-execRes']} ref={pluginOutputRef}>
            <PluginExecuteResult streamInfo={pluginStreamInfo[showPluginStream]} runtimeId={''} loading={true} />
          </div>
        </div>
      )}
    </div>
  )
})

export default MITMHijackedContent

const forwardRequest = (id: number) => {
  return grpcMITMForwardRequestById(id, true)
}

const forwardResponse = (id: number) => {
  return grpcMITMForwardResponseById(id, true)
}

const allowHijackedResponseByRequest = (id: number) => {
  return grpcMITMHijackedCurrentResponseById(id, true)
}
const cancelHijackedResponseByRequest = (id: number) => {
  return grpcMITMCancelHijackedCurrentResponseById(id, true)
}
