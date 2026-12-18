import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type {
  ExtraSettingProps,
  FuzzerSequenceProps,
  FuzzerSequenceResponse,
  ResponseProps,
  SequenceItemProps,
  SequenceProps,
  SequenceResponseHeardProps,
  SequenceResponseProps,
  SequenceResponseRefProps,
  WebFuzzerDroppedProps,
} from './FuzzerSequenceType'
import styles from './FuzzerSequence.module.scss'
import { useStreamConcurrency } from '@/pages/pluginHub/hooks/useStreamConcurrency'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import {
  PlaySolid,
  PlusSolid,
  StopSolid,
  DragSortSolid,
  SwitchConfigurationSolid,
} from '@yakit-libs/yakit-ui-icons/solid'

import { DragDropContext, Droppable, Draggable, type DropResult, type ResponderProvided } from '@hello-pangea/dnd'
import {
  useControllableValue,
  useCreation,
  useDebounceFn,
  useHover,
  useInViewport,
  useMap,
  useMemoizedFn,
  useSize,
  useThrottleEffect,
  useThrottleFn,
  useUpdateEffect,
} from 'ahooks'
import {
  ChevronDownOutlined,
  ArrowCircleRightOutlined,
  CodeOutlined,
  CogOutlined,
  DotsVerticalOutlined,
  PencilAltOutlined,
  PlusSmOutlined,
  QuestionMarkCircleOutlined,
  TrashOutlined,
  XOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { Divider, Result, Tooltip } from 'antd'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import classNames from 'classnames'
import { LabelNodeItem } from '../MatcherAndExtractionCard/MatcherAndExtractionCardShared'
import { MatcherAndExtractionDrawer } from '../MatcherAndExtractionCard/MatcherAndExtractionCard'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { yakitFailed, yakitNotify } from '@/utils/notification'
import { YakitRoute } from '@/enums/yakitRoute'
import { pinSubPageKeepAlive } from '@/utils/subPageKeepAlive'
import {
  FuzzerExtraShow,
  type FuzzerRequestProps,
  type FuzzerResponse,
  type FuzzerShowSuccess,
  ResponseViewer,
  SecondNodeExtra,
  SecondNodeTitle,
  advancedConfigValueToFuzzerRequests,
} from '../HTTPFuzzerPage'
import { fuzzerRawStore, fuzzerSequenceScope, saveFuzzerRaw, useFuzzerResponseRaw } from '../fuzzerRawStore'
import { randomString } from '@/utils/randomUtil'
import { getRemoteValue } from '@/utils/kv'
import type { AdvancedConfigValueProps } from '../HttpQueryAdvancedConfig/HttpQueryAdvancedConfigType'
import { HTTP_PACKET_EDITOR_Response_Info, type IMonacoEditor } from '@/utils/editors'
import { patchPageHeaderVisibility } from '@/utils/pageHeaderVisibility'
import { YakitEmpty } from '@/components/yakitUI/YakitEmpty/YakitEmpty'
import {
  HTTPFuzzerPageTable,
  type HTTPFuzzerPageTableDebugPayload,
  type HTTPFuzzerPageTableQuery,
} from '../components/HTTPFuzzerPageTable/HTTPFuzzerPageTable'
import type {
  MatcherValueProps,
  ExtractorValueProps,
  MatchingAndExtraction,
  MatcherAndExtractionRefProps,
  MatcherAndExtractionValueProps,
  MatcherActiveKey,
  HTTPResponseMatcher,
} from '../MatcherAndExtractionCard/MatcherAndExtractionCardType'
import {
  InheritLineIcon,
  InheritArrowIcon,
  ArrowsExpandIcon,
  ArrowsRetractIcon,
} from '@yakit-libs/yakit-ui-icons/oldicon'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { WebFuzzerNewEditor } from '../WebFuzzerNewEditor/WebFuzzerNewEditor'
import { shallow } from 'zustand/shallow'
import { useFuzzerSequence, watchSequenceSnapshot } from '@/store/fuzzerSequence'
import { finishSequenceFocus, useSequenceFocus } from '@/store/webFuzzerSequenceFocus'
import { isApplyingWorkspaceSnapshot, registerWorkspaceEditor, watchWorkspace } from '@/store/webFuzzerHandoff'
import { useSequenceEditor } from './useSequenceEditor'
import { type PageNodeItemProps, type WebFuzzerPageInfoProps, usePageInfo } from '@/store/pageInfo'
import { compareAsc } from '@/pages/yakitStore/viewers/base'
import { YakitResizeBox } from '@/components/yakitUI/YakitResizeBox/YakitResizeBox'
import { showYakitModal } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { ShareImportExportData } from '../components/ShareImportExportData'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import { SequenceAnimationAemonstration } from '../AnimationAemonstration'
import { prettifyPacketCode } from '@/utils/prettifyPacket'
import { Uint8ArrayToString } from '@/utils/str'
import type { DebugProps } from './FuzzerPageSetting'
import emiter from '@/utils/eventBus/eventBus'
import {
  DefFuzzerTableMaxData,
  defaultAdvancedConfigValue,
  defaultWebFuzzerPageInfo,
  emptyFuzzer,
  HotPatchTempDefault,
} from '@/defaultConstants/HTTPFuzzerPage'
import { WebsiteGV } from '@/enums/website'
import { setEditorContext } from '@/utils/monacoSpec/yakEditor'
import { FuzzerRemoteGV } from '@/enums/fuzzer'
import { filterColorTag } from '@/components/TableVirtualResize/utils'
import { FuzzerConcurrentLoad, type FuzzerResChartData } from '../FuzzerConcurrentLoad/FuzzerConcurrentLoad'
import { YakitCheckableTag } from '@/components/yakitUI/YakitTag/YakitCheckableTag'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { cloneDeep, isEqual } from 'lodash'
import useGetSetState from '@/pages/pluginHub/hooks/useGetSetState'
import { useSelectionByteCount } from '@/components/yakitUI/YakitEditor/useSelectionByteCount'
import { updateConcurrentLoad } from '@/utils/duplex/duplex'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { AdvancedSetV2, ConcurrencyItem, initSetValue } from './FuzzerPageConcurrency'
import { YakitDrawer } from '@/components/yakitUI/YakitDrawer/YakitDrawer'
import { useProxy } from '@/hook/useProxy'
import { HotCodeTemplate, type HotPatchTempItem } from '../hotPatchShared'
import { useBinaryDisplayEnabled } from '@/store/binaryDisplayEnabled'
import { editorFoldBinaryFuzztag } from '../fuzzerBinaryFold'
import { useGlobalHotPatchTag } from '@/store/globalHotPatch'

const ResponseCard = React.lazy(() => import('./ResponseCard'))
const FuzzerPageSetting = React.lazy(() => import('./FuzzerPageSetting'))
const PluginDebugDrawer = React.lazy(() => import('../components/PluginDebugDrawer/PluginDebugDrawer'))
const HTTPHistoryAnalysis = React.lazy(() =>
  import('@/pages/hTTPHistoryAnalysis/HTTPHistoryAnalysis').then(({ HTTPHistoryAnalysis }) => ({
    default: HTTPHistoryAnalysis,
  })),
)
const ConcurrencyAllRes = React.lazy(() =>
  import('./ConcurrencyAllRes').then(({ ConcurrencyAllRes }) => ({ default: ConcurrencyAllRes })),
)

const { ipcRenderer } = window.require('electron')

// 拖拽功能所需
const getItemStyle = (isDragging, draggableStyle) => {
  let transform: string = draggableStyle['transform'] || ''
  if (isDragging) {
    const number = transform.indexOf('(')
    const index = transform.indexOf(',')
    if (index !== -1 && number !== -1) {
      const pre = transform.substring(0, number + 1)
      const after = transform.substring(index + 1, transform.length)
      transform = pre + '0px,' + after
    }
  }
  return {
    ...draggableStyle,
    transform,
  }
}

const reorder = (list: any[], startIndex: number, endIndex: number) => {
  const result = [...list]
  const [removed] = result.splice(startIndex, 1)
  result.splice(endIndex, 0, removed)
  return result
}

const emptySequenceStep = (groupId: string): SequenceProps => ({
  id: `${randomString(8)}-1`,
  name: 'Step [0]',
  pageId: '',
  pageGroupId: groupId,
  pageName: '',
  inheritCookies: true,
  inheritVariables: true,
})

const isEmptySequence = (list: SequenceProps[]) => {
  return list.findIndex((ele) => !ele.pageId) !== -1
}

const FuzzerSequence: React.FC<FuzzerSequenceProps> = React.memo((props) => {
  const { queryPagesDataById, selectGroupId, getPagesDataByGroupId, updatePagesDataCacheById } = usePageInfo(
    (state) => ({
      queryPagesDataById: state.queryPagesDataById,
      selectGroupId: state.selectGroupId.get(YakitRoute.HTTPFuzzer) || '',
      getPagesDataByGroupId: state.getPagesDataByGroupId,
      updatePagesDataCacheById: state.updatePagesDataCacheById,
    }),
    shallow,
  )
  const { queryFuzzerSequenceCacheDataByGroupId, updateFuzzerSequenceCacheData } = useFuzzerSequence(
    (state) => ({
      queryFuzzerSequenceCacheDataByGroupId: state.queryFuzzerSequenceCacheDataByGroupId,
      updateFuzzerSequenceCacheData: state.updateFuzzerSequenceCacheData,
    }),
    shallow,
  )

  const { setType, groupId: propsGroupId } = props
  const { t, i18n } = useI18nNamespaces(['webFuzzer', 'yakitUi'])
  //这里区分了序列和并发的loading(并发的loading来自于hook)
  const [sequenceLoading, setLoading] = useState<boolean>(false)

  const [originSequenceList, setOriginSequenceList] = useState<SequenceProps[]>([])
  const [sequenceList, setSequenceList] = useState<SequenceProps[]>(queryFuzzerSequenceCacheDataByGroupId(propsGroupId))

  const [errorIndex, setErrorIndex] = useState<number>(-1)

  const [showAllResponse, setShowAllResponse] = useState<boolean>(false)

  // 匹配器和提取器相关
  const [visibleDrawer, setVisibleDrawer] = useState<boolean>(false)
  const [activeType, setActiveType] = useState<MatchingAndExtraction>('matchers')
  const [activeKey, setActiveKey] = useState<string>('ID:0')
  const [defActiveKeyAndOrder, setDefActiveKeyAndOrder] = useState<MatcherActiveKey>({
    order: 0,
    defActiveKey: 'ID:0',
  }) // 匹配器
  const [matcherAndExtractionHttpResponse, setMatcherAndExtractionHttpResponse] = useState<string>('')
  const [matcherAndExtractionHttpRequest, setMatcherAndExtractionHttpRequest] = useState<string>('')
  const [matcherAndExtractionIsHttps, setMatcherAndExtractionIsHttps] = useState<boolean>(false)
  const [showMatcherAndExtraction, setShowMatcherAndExtraction] = useState<boolean>(false) // Response中显示匹配和提取器

  const [triggerPageSetting, setTriggerPageSetting] = useState<boolean>(false) // 刷新FuzzerPageSetting中的值
  const [triggerME, setTriggerME] = useState<boolean>(false) // 刷新匹配器和提取器的值
  //流量分析页面显示
  const [trafficAnalysisVisible, setTrafficAnalysisVisible] = useState<boolean>(false) // 流量分析遮罩层
  const [trafficAnalysisType, setTrafficAnalysisType] = useState<'all' | 'single'>('all') // 流量分析类型：全部或单个

  // Request
  const [currentSelectRequest, setCurrentSelectRequest] = useState<WebFuzzerPageInfoProps>()
  const [requestMap, { set: setRequest, get: getRequest }] = useMap<string, AdvancedConfigValueProps>(new Map())
  const [isShowSetting, setIsShowSetting] = useState<boolean>(false)

  // Response
  const [currentSequenceItem, setCurrentSequenceItem, getCurrentSequenceItem] = useGetSetState<SequenceProps>()

  const [currentSelectResponse, setCurrentSelectResponse, getCurrentSelectResponse] = useGetSetState<ResponseProps>()
  // 序列模式的响应数据
  const [sequenceResponseMap, { set: setSequenceResponse, get: getSequenceResponse, reset: resetSequenceResponse }] =
    useMap<string, ResponseProps>()
  // 并发模式的响应数据
  const [
    concurrencyResponseMap,
    { set: setConcurrencyResponse, get: getConcurrencyResponse, reset: resetConcurrencyResponse },
  ] = useMap<string, ResponseProps>()
  // 并发展示组的全部响应
  const [showAllRes, setShowAllRes] = useState(false)

  const { getProxyValue } = useProxy()

  const [droppedCountMap, { set: setDroppedCount, get: getDroppedCount, reset: resetDroppedCount }] = useMap<
    string,
    number
  >(new Map()) // 序列中每个页面丢弃的数量

  const [visiblePluginDrawer, setVisiblePluginDrawer] = useState<boolean>(false)
  const [pluginDebugCode, setPluginDebugCode] = useState<string>('')

  const fuzzTokenRef = useRef<string>(randomString(60))
  const webFuzzerNewEditorRef = useRef<any>()
  const hotPatchCodeRef = useRef<string>('')
  const hotPatchCodeWithParamGetterRef = useRef<string>('')
  const sequenceResponseRef = useRef<SequenceResponseRefProps>({
    validate: () => new Promise(() => {}),
  })

  const fuzzerSequenceRef = useRef<HTMLDivElement>(null)
  const [inViewport] = useInViewport(fuzzerSequenceRef)
  const inViewportRef = useRef<boolean>(inViewport === true)
  const droppedSequenceIndexMapRef = useRef<Map<string, Map<string, number>>>(new Map()) //序列丢弃:中间缓存的数据用于计算最后的丢弃数

  const [extractedMap, { reset, set }] = useMap<string, Map<string, string>>()

  // 并发模式的数据
  const [originConcurrencyList, setOriginConcurrencyList] = useState<SequenceProps[]>([])
  const [concurrencyList, setConcurrencyList] = useState<SequenceProps[]>([])
  //高级设置抽屉显示
  const [advancedSetVisible, setAdvancedSetVisible] = useState<boolean>(false)

  // 页面显示模式
  const isConcurrency = useMemo(() => props.type === 'concurrency', [props.type])
  // 并发展示全部响应状态
  const isConcurrencyShowAllRes = useMemo(() => showAllRes && isConcurrency, [showAllRes, isConcurrency])

  // 是否执行了匹配提取
  const [hasExtractorRules, setHasExtractorRules] = useState<boolean>(false)
  // 记录是否已经在并发模式下初始化过
  const hasInitializedConcurrencyRef = useRef<boolean>(false)

  // 根据模式动态选择使用的列表
  const currentList = useMemo(
    () => (isConcurrency ? concurrencyList : sequenceList),
    [isConcurrency, concurrencyList, sequenceList],
  )
  const currentOriginList = useMemo(
    () => (isConcurrency ? originConcurrencyList : originSequenceList),
    [isConcurrency, originConcurrencyList, originSequenceList],
  )

  const setCurrentList = useMemoizedFn((list: SequenceProps[]) => {
    if (isConcurrency) {
      setConcurrencyList(list)
      return
    }
    setSequenceList(list)
    // 只在写入项目时防抖。交接可能紧跟在编辑之后，准备阶段必须能读到最新步骤。
    // 常驻视图可能还保留着已移出本组的步骤，不能把它们重新写回快照。
    const members = new Set(getPagesDataByGroupId(YakitRoute.HTTPFuzzer, propsGroupId).map((page) => page.pageId))
    updateFuzzerSequenceCacheData(
      propsGroupId,
      list.filter((step) => (step.pageId ? members.has(step.pageId) : step.draft === true)),
    )
  })
  // 保活视图有自己的编辑状态。快照只同步本组的序列，不能切换组并发视图的选中项。
  const applySequenceSnapshot = useMemoizedFn((steps: SequenceProps[]) => {
    const next = steps.length ? steps : [emptySequenceStep(propsGroupId)]
    setSequenceList(next)
    if (!isConcurrency) {
      const selectedId = getCurrentSequenceItem()?.id
      setCurrentSequenceItem(next.find((step) => step.id === selectedId) ?? next[0])
    }
  })
  useEffect(() => watchSequenceSnapshot(propsGroupId, applySequenceSnapshot), [propsGroupId, applySequenceSnapshot])

  const setCurrentOriginList = useMemoizedFn((list: SequenceProps[]) => {
    isConcurrency ? setOriginConcurrencyList(list) : setOriginSequenceList(list)
  })

  // pageGroupData通过订阅自动更新
  const [pageGroupData, setPageGroupData] = useState<PageNodeItemProps | undefined>(() =>
    queryPagesDataById(YakitRoute.HTTPFuzzer, selectGroupId),
  )

  useEffect(() => {
    setPageGroupData(queryPagesDataById(YakitRoute.HTTPFuzzer, selectGroupId))

    const unsubscribe = usePageInfo.subscribe(
      (state) => state.queryPagesDataById(YakitRoute.HTTPFuzzer, selectGroupId),
      (newData) => {
        // 当数据变化时自动更新 state
        setPageGroupData(newData)
      },
    )

    return () => {
      unsubscribe()
    }
  }, [selectGroupId, queryPagesDataById])

  const {
    startConcurrency,
    cancelConcurrency,
    loading: concurrencyLoading,
  } = useStreamConcurrency<FuzzerSequenceResponse>({
    onData: (data) => {
      const {
        Response,
        Request: { FuzzerIndex = '' },
      } = data

      // 成功/失败计数
      if (Response.Ok) {
        const currentSuccessCount = successCountRef.current.get(FuzzerIndex)
        successCountRef.current.set(FuzzerIndex, (currentSuccessCount || 0) + 1)
      } else {
        const currentFailedCount = failedCountRef.current.get(FuzzerIndex)
        failedCountRef.current.set(FuzzerIndex, (currentFailedCount || 0) + 1)
      }
      onSetFirstAsSelected(FuzzerIndex)

      // 数据项计数
      let count = countRef.current.get(FuzzerIndex)
      if (count !== undefined) {
        count++
        countRef.current.set(FuzzerIndex, count)
      } else {
        countRef.current.set(FuzzerIndex, 0)
      }

      // RuntimeID 收集
      if (Response.RuntimeID) {
        const runtimeId = runtimeIdBufferRef.current.get(FuzzerIndex)
        if (runtimeId) {
          runtimeId.push(Response.RuntimeID)
          runtimeIdBufferRef.current.set(FuzzerIndex, [...new Set(runtimeId)])
        } else {
          runtimeIdBufferRef.current.set(FuzzerIndex, [Response.RuntimeID])
        }
      }

      // 构建响应对象
      const r = {
        ...Response,
        Headers: Response.Headers || [],
        UUID: Response.UUID || randomString(16),
        Count: countRef.current.get(FuzzerIndex),
        cellClassName: '',
      } as FuzzerResponse

      if (Response.MatchedByMatcher) {
        const colors = filterColorTag(Response.HitColor) || undefined
        r.cellClassName = colors
      }

      // 用组件自己的 groupId 而不是全局 selectGroupId：多组常驻渲染时，
      // 后台组的流数据不能写进当前选中组的 scope，否则切组重跑会误删
      const rawScope = fuzzerSequenceScope(props.groupId, 'concurrency', FuzzerIndex)
      rawScopesRef.current.add(rawScope)
      saveFuzzerRaw(rawScope, r)
      const fuzzerTableMaxData = fuzzerTableMaxDataRef.current.get(FuzzerIndex) || DefFuzzerTableMaxData
      if (Response.Ok) {
        const successList = successBufferRef.current.get(FuzzerIndex)
        if (successList) {
          successList.push(r)
          if (successList.length > fuzzerTableMaxData) {
            const oldest = successList.shift()
            scheduleOverflowDelete(rawScope, oldest?.UUID)
          }
          successBufferRef.current.set(FuzzerIndex, successList)
        } else {
          successBufferRef.current.set(FuzzerIndex, [r])
        }
      } else {
        const failedList = failedBufferRef.current.get(FuzzerIndex)
        if (failedList) {
          failedList.push(r)
          if (failedList.length > fuzzerTableMaxData) {
            const oldest = failedList.shift()
            scheduleOverflowDelete(rawScope, oldest?.UUID)
          }
          failedBufferRef.current.set(FuzzerIndex, failedList)
        } else {
          failedBufferRef.current.set(FuzzerIndex, [r])
        }
      }

      if (!fuzzerIndexArr.current.includes(FuzzerIndex)) {
        fuzzerIndexArr.current.push(FuzzerIndex)
      }

      // 图表数据
      const fuzzerResChartData = fuzzerResChartDataBufferRef.current.get(FuzzerIndex)
      if (fuzzerResChartData) {
        fuzzerResChartData.push({
          Count: (r.Count as number) + 1,
          TLSHandshakeDurationMs: +r.TLSHandshakeDurationMs,
          TCPDurationMs: +r.TCPDurationMs,
          ConnectDurationMs: +r.ConnectDurationMs,
          DurationMs: +r.DurationMs,
        })
        if (fuzzerResChartData.length > 5000) {
          fuzzerResChartData.shift()
        }
        fuzzerResChartDataBufferRef.current.set(FuzzerIndex, fuzzerResChartData)
      } else {
        fuzzerResChartDataBufferRef.current.set(FuzzerIndex, [
          {
            Count: (r.Count as number) + 1,
            TLSHandshakeDurationMs: +r.TLSHandshakeDurationMs,
            TCPDurationMs: +r.TCPDurationMs,
            ConnectDurationMs: +r.ConnectDurationMs,
            DurationMs: +r.DurationMs,
          },
        ])
      }
    },
  })
  //根据tab展示对应的loading状态
  const loading = useMemo(
    () => (isConcurrency ? concurrencyLoading : sequenceLoading),
    [isConcurrency, concurrencyLoading, sequenceLoading],
  )

  useEffect(() => {
    const handleFetchExtracted = (
      _e: unknown,
      data: { pageId: string; type: string; extractedMap: Map<string, string> },
    ) => {
      if (data.type === 'fuzzerSequence') {
        setExtractedMap(data.extractedMap)
      }
    }
    ipcRenderer.on('fetch-extracted-to-table', handleFetchExtracted)
    return () => {
      ipcRenderer.removeListener?.('fetch-extracted-to-table', handleFetchExtracted)
    }
  }, [])

  // 序列与并发共享同一实例，任一模式运行中都要锁住保活，避免切模式后误释放取消任务
  const anyLoading = sequenceLoading || concurrencyLoading
  useEffect(() => {
    if (!props.groupId || !anyLoading) return
    return pinSubPageKeepAlive(props.groupId)
  }, [props.groupId, anyLoading])

  useEffect(() => {
    inViewportRef.current = inViewport === true
    if (inViewport) {
      const unSubPageNode = usePageInfo.subscribe(
        (state) => {
          const names = state.getCurrentGroupAllTabName(YakitRoute.HTTPFuzzer)
          return names
        },
        (selectedState, previousSelectedState) => {
          onUpdateSequence()
        },
      )
      return () => {
        unSubPageNode()
      }
    }
  }, [inViewport])

  useUpdateEffect(() => {
    if (!loading) {
      onUpdateSequence()
      const newList = currentList.map((item) => ({
        ...item,
        disabled: false,
      }))
      setCurrentList([...newList])
    }
  }, [loading, isConcurrency]) //加上isConcurrency 是判断切换tab时 对应的loading为false 应该去掉disabled
  useEffect(() => {
    getPageNodeInfoByPageIdByRoute()
  }, [])
  useEffect(() => {
    if (!inViewport) return
    onUpdateSequence()
    getRemoteValue(FuzzerRemoteGV.WEB_FUZZ_HOTPATCH_WITH_PARAM_CODE).then((remoteData) => {
      if (remoteData) {
        hotPatchCodeWithParamGetterRef.current = `${remoteData}`
      }
    })
    setTimeout(() => {
      if (currentSequenceItem) {
        const currentSequenceRequest = getCurrentSequenceRequest(currentSequenceItem.pageId)
        if (currentSequenceRequest?.pageParamsInfo.webFuzzerPageInfo) {
          setCurrentSelectRequest({
            ...currentSequenceRequest.pageParamsInfo.webFuzzerPageInfo,
          })

          const hotPatchCode = currentSequenceRequest?.pageParamsInfo.webFuzzerPageInfo.hotPatchCode
          setHotPatchCodeRef(hotPatchCode)
        }
      }
    }, 200)
  }, [inViewport])

  const successCountRef = useRef<Map<string, number>>(new Map())
  const failedCountRef = useRef<Map<string, number>>(new Map())
  const successBufferRef = useRef<Map<string, FuzzerResponse[]>>(new Map())
  const failedBufferRef = useRef<Map<string, FuzzerResponse[]>>(new Map())
  const rawScopesRef = useRef<Set<string>>(new Set())
  // 延迟删除按 scope 记轮次。只重跑或重匹配一部分节点时，别的 scope 上还没执行的删除仍然要发生。
  const rawEvictGenerationRef = useRef(new Map<string, number>())
  const cancelPendingRawDeletes = useMemoizedFn((scopes?: string[]) => {
    const targets = scopes ?? [...rawScopesRef.current]
    targets.forEach((scope) => {
      if (!scope) return
      rawEvictGenerationRef.current.set(scope, (rawEvictGenerationRef.current.get(scope) || 0) + 1)
    })
  })
  const responseStillListed = (scope: string, uuid: string) =>
    [successBufferRef.current, failedBufferRef.current].some((rowsByIndex) =>
      [...rowsByIndex.values()].some((rows) => rows.some((row) => row?.UUID === uuid && row?.RawScope === scope)),
    )
  const scheduleOverflowDelete = useMemoizedFn((scope: string, uuid?: string) => {
    if (!scope || !uuid) return
    const generation = rawEvictGenerationRef.current.get(scope) || 0
    setTimeout(() => {
      if (generation !== (rawEvictGenerationRef.current.get(scope) || 0)) return
      // 同一条 UUID 又写回表格时，不能把新正文删掉
      if (responseStillListed(scope, uuid)) return
      void fuzzerRawStore.deleteUuid(scope, uuid)
    }, 2000)
  })
  const countRef = useRef<Map<string, number>>(new Map())
  const runtimeIdBufferRef = useRef<Map<string, string[]>>(new Map())
  const fuzzerTableMaxDataRef = useRef<Map<string, number>>(new Map())
  const fuzzerResChartDataBufferRef = useRef<Map<string, FuzzerResChartData[]>>(new Map())
  // 记录每个 fuzzerIndex 对应的模式(序列/并发),用于确保数据存入正确的 map
  const fuzzerIndexModeRef = useRef<Map<string, boolean>>(new Map()) // true=并发, false=序列
  // 根据模式动态选择使用的 responseMap
  const responseMap = useMemo(
    () => (isConcurrency ? concurrencyResponseMap : sequenceResponseMap),
    [isConcurrency, concurrencyResponseMap, sequenceResponseMap],
  )

  // 根据 fuzzerIndex 记录的模式存入对应的 map
  const setResponse = useMemoizedFn((key: string, value: ResponseProps) => {
    const isConcurrencyMode = fuzzerIndexModeRef.current.get(key) ?? isConcurrency
    isConcurrencyMode ? setConcurrencyResponse(key, value) : setSequenceResponse(key, value)
  })

  const getResponse = useMemoizedFn((key: string) => {
    const isConcurrencyMode = fuzzerIndexModeRef.current.get(key) ?? isConcurrency
    return isConcurrencyMode ? getConcurrencyResponse(key) : getSequenceResponse(key)
  })

  const resetResponse = useMemoizedFn(() => {
    isConcurrency ? resetConcurrencyResponse() : resetSequenceResponse()
  })

  useEffect(() => {
    if (currentSequenceItem) {
      const currentSequenceRequest = getCurrentSequenceRequest(currentSequenceItem.pageId)
      if (currentSequenceRequest?.pageParamsInfo.webFuzzerPageInfo) {
        setCurrentSelectRequest({
          ...currentSequenceRequest.pageParamsInfo.webFuzzerPageInfo,
        })

        const hotPatchCode = currentSequenceRequest?.pageParamsInfo.webFuzzerPageInfo.hotPatchCode
        setHotPatchCodeRef(hotPatchCode)
      }

      const currentResponse = responseMap.get(currentSequenceItem.id)
      if (currentResponse) {
        setCurrentSelectResponse({ ...currentResponse })
      } else {
        setCurrentSelectResponse(undefined)
      }
    } else {
      setCurrentSelectRequest(undefined)
      setCurrentSelectResponse(undefined)
      setIsShowSetting(false)
    }
    return () => {
      setCurrentSelectRequest(undefined)
      setCurrentSelectResponse(undefined)
    }
  }, [currentSequenceItem])
  useThrottleEffect(
    () => {
      const curSequenceItem = getCurrentSequenceItem()
      if (!curSequenceItem) return
      const currentResponse = responseMap.get(curSequenceItem.id)
      if (currentResponse && !isEqual(currentResponse, getCurrentSelectResponse())) {
        setCurrentSelectResponse({ ...currentResponse })
      }
    },
    [responseMap],
    {
      wait: 300,
    },
  )
  const fuzzerIndexArr = useRef<string[]>([])

  useEffect(() => {
    const token = fuzzTokenRef.current
    const dataToken = `${token}-data`
    const errToken = `${token}-error`
    const endToken = `${token}-end`

    // 淘汰行在表格节流刷新前仍可能挂在界面上，字节需保底存活一段时间，避免点到旧行时编辑器内容为空
    const RELEASE_GRACE_MS = 2000
    const releaseQueue: { item: FuzzerResponse; at: number; scope: string; generation: number }[] = []
    let releaseTimer: NodeJS.Timeout | null = null
    const scheduleRelease = (item: FuzzerResponse) => {
      const scope = item.RawScope || ''
      releaseQueue.push({
        item,
        at: Date.now(),
        scope,
        generation: rawEvictGenerationRef.current.get(scope) || 0,
      })
      if (!releaseTimer) {
        releaseTimer = setInterval(() => {
          if (releaseQueue.length === 0) {
            clearInterval(releaseTimer!)
            releaseTimer = null
            return
          }
          // 只释放已过保护期的行（队列头未到期即全部未到期）；批量随积压自适应，积压越深清得越快
          const now = Date.now()
          let batch = Math.max(50, Math.ceil(releaseQueue.length / 5))
          while (batch > 0 && releaseQueue.length > 0 && now - releaseQueue[0].at >= RELEASE_GRACE_MS) {
            const { item, generation, scope } = releaseQueue.shift()!
            item.RequestRaw = null as unknown as Uint8Array
            item.ResponseRaw = null as unknown as Uint8Array
            // 这个 scope 又开始新一轮，或同一条 UUID 还在表里时，不要删掉新写进去的正文。
            const uuid = item.UUID
            const stillListed =
              !!uuid &&
              [successBufferRef.current, failedBufferRef.current].some((rowsByIndex) =>
                [...rowsByIndex.values()].some((rows) =>
                  rows.some((row) => row?.UUID === uuid && row?.RawScope === scope),
                ),
              )
            if (
              generation === (rawEvictGenerationRef.current.get(scope) || 0) &&
              item.RawScope &&
              uuid &&
              !stillListed
            ) {
              void fuzzerRawStore.deleteUuid(item.RawScope, uuid)
            }
            batch--
          }
        }, 500)
      }
    }

    ipcRenderer.on(dataToken, (e: any, data: FuzzerSequenceResponse) => {
      const { Response, Request } = data
      const { FuzzerIndex = '' } = Request

      if (Response.Ok) {
        // successCount++
        let currentSuccessCount = successCountRef.current.get(FuzzerIndex)
        if (currentSuccessCount) {
          currentSuccessCount++
          successCountRef.current.set(FuzzerIndex, currentSuccessCount)
        } else {
          successCountRef.current.set(FuzzerIndex, 1)
        }
      } else {
        // failedCount++
        let currentFailedCount = failedCountRef.current.get(FuzzerIndex)
        if (currentFailedCount) {
          currentFailedCount++
          failedCountRef.current.set(FuzzerIndex, currentFailedCount)
        } else {
          failedCountRef.current.set(FuzzerIndex, 1)
        }
      }
      onSetFirstAsSelected(FuzzerIndex)

      // 用于数据项请求字段
      let count = countRef.current.get(FuzzerIndex)
      if (count !== undefined) {
        count++
        countRef.current.set(FuzzerIndex, count)
      } else {
        countRef.current.set(FuzzerIndex, 0)
      }

      // 主要用于查看全部数据
      if (Response.RuntimeID) {
        const runtimeId = runtimeIdBufferRef.current.get(FuzzerIndex)
        if (runtimeId) {
          runtimeId.push(Response.RuntimeID)
          runtimeIdBufferRef.current.set(FuzzerIndex, [...new Set(runtimeId)])
        } else {
          runtimeIdBufferRef.current.set(FuzzerIndex, [Response.RuntimeID])
        }
      }

      let r = {
        ...Response,
        Headers: Response.Headers || [],
        UUID: Response.UUID || randomString(16),
        Count: countRef.current.get(FuzzerIndex),
        cellClassName: '',
      } as FuzzerResponse

      if (Response.MatchedByMatcher) {
        const colors = filterColorTag(Response.HitColor) || undefined
        r.cellClassName = colors
      }

      // 同上：用 props.groupId，避免后台组写错 scope
      const rawScope = fuzzerSequenceScope(props.groupId, 'sequence', FuzzerIndex)
      rawScopesRef.current.add(rawScope)
      saveFuzzerRaw(rawScope, r)
      const fuzzerTableMaxData = fuzzerTableMaxDataRef.current.get(FuzzerIndex) || DefFuzzerTableMaxData
      if (Response.Ok) {
        const successList = successBufferRef.current.get(FuzzerIndex)
        if (successList) {
          successList.push(r)
          // 超过最大显示 展示最新数据
          if (successList.length > fuzzerTableMaxData) {
            const oldest = successList.shift()
            if (oldest) {
              scheduleRelease(oldest)
            }
          }
          successBufferRef.current.set(FuzzerIndex, successList)
        } else {
          successBufferRef.current.set(FuzzerIndex, [r])
        }
      } else {
        const failedList = failedBufferRef.current.get(FuzzerIndex)
        if (failedList) {
          failedList.push(r)
          if (failedList.length > fuzzerTableMaxData) {
            const oldest = failedList.shift()
            if (oldest) {
              scheduleRelease(oldest)
            }
          }
          failedBufferRef.current.set(FuzzerIndex, failedList)
        } else {
          failedBufferRef.current.set(FuzzerIndex, [r])
        }
      }

      if (!fuzzerIndexArr.current.includes(FuzzerIndex)) {
        fuzzerIndexArr.current.push(FuzzerIndex)
      }

      const fuzzerResChartData = fuzzerResChartDataBufferRef.current.get(FuzzerIndex)
      if (fuzzerResChartData) {
        fuzzerResChartData.push({
          Count: (r.Count as number) + 1,
          TLSHandshakeDurationMs: +r.TLSHandshakeDurationMs,
          TCPDurationMs: +r.TCPDurationMs,
          ConnectDurationMs: +r.ConnectDurationMs,
          DurationMs: +r.DurationMs,
        })
        // 超过最大显示 展示最新数据
        if (fuzzerResChartData.length > 5000) {
          fuzzerResChartData.shift()
        }
        fuzzerResChartDataBufferRef.current.set(FuzzerIndex, fuzzerResChartData)
      } else {
        fuzzerResChartDataBufferRef.current.set(FuzzerIndex, [
          {
            Count: (r.Count as number) + 1,
            TLSHandshakeDurationMs: +r.TLSHandshakeDurationMs,
            TCPDurationMs: +r.TCPDurationMs,
            ConnectDurationMs: +r.ConnectDurationMs,
            DurationMs: +r.DurationMs,
          },
        ])
      }

      r = null as unknown as FuzzerResponse
    })
    ipcRenderer.on(endToken, () => {
      setTimeout(() => {
        setLoading(false)
      }, 300)
    })
    ipcRenderer.on(errToken, (e, details) => {
      yakitNotify('error', `${t('FuzzerSequence.fuzz_request_fail')} ${details}`)
      setTimeout(() => {
        setLoading(false)
      }, 300)
    })

    return () => {
      ipcRenderer.invoke('cancel-HTTPFuzzerSequence', token)
      ipcRenderer.removeAllListeners(errToken)
      ipcRenderer.removeAllListeners(dataToken)
      ipcRenderer.removeAllListeners(endToken)
      if (releaseTimer) clearInterval(releaseTimer)
      releaseQueue.length = 0
      cancelPendingRawDeletes()
      rawScopesRef.current.forEach((scope) => {
        void fuzzerRawStore.deleteScope(scope)
      })
    }
  }, [])

  useEffect(() => {
    emiter.on('onGetDiscardPackageCount', handleSetDroppedCount)
    return () => {
      emiter.off('onGetDiscardPackageCount', handleSetDroppedCount)
    }
  }, [])

  /**监听每次发送请求里的丢弃包数量,后端发送信号时做了防抖处理 */
  const handleSetDroppedCount = useMemoizedFn((content: string) => {
    try {
      const data: WebFuzzerDroppedProps = JSON.parse(content)
      // 直接记录丢包数据，不管是不是在当前list中
      // const isExist = !!currentList.find((ele) => ele.id === data.fuzzer_index)
      // if (isExist) {
      const current: Map<string, number> = droppedSequenceIndexMapRef.current.get(data.fuzzer_index) || new Map()
      current.set(data.fuzzer_sequence_index, data.discard_count)
      const sum = [...current.values()].reduce((sum, value) => sum + value, 0)
      if (getDroppedCount(data.fuzzer_index) !== sum) {
        setDroppedCount(data.fuzzer_index, sum)
      }
      droppedSequenceIndexMapRef.current.set(data.fuzzer_index, current)
      // }
    } catch (error) {}
  })

  const getCurrentSequenceRequest = useMemoizedFn((pageId: string) => {
    const currentItem: PageNodeItemProps | undefined = queryPagesDataById(YakitRoute.HTTPFuzzer, pageId)
    if (currentItem) {
      return currentItem
    }
  })
  const getCurrentGroupSequence = useMemoizedFn(() => {
    const pageChildrenList = getPagesDataByGroupId(YakitRoute.HTTPFuzzer, propsGroupId)
    return pageChildrenList.sort((a, b) => compareAsc(a, b, 'sortFieId')) || []
  })
  const setExtractedMap = useMemoizedFn((extractedMap: Map<string, string>) => {
    if (inViewport && currentSequenceItem) set(currentSequenceItem?.id, extractedMap)
  })
  /**点击开始执行后，如果没有选中项，则设置返回的第一个为选中item */
  const onSetFirstAsSelected = useMemoizedFn((fuzzerIndex: string) => {
    if (!currentSequenceItem) {
      const current: SequenceProps | undefined = currentList.find((ele) => ele.id === fuzzerIndex)
      if (current) {
        setCurrentSequenceItem(current)
      }
    }
  })

  const updateData = useThrottleFn(
    (fuzzerIndex: string) => {
      const successBuffer: FuzzerResponse[] = successBufferRef.current.get(fuzzerIndex) || []
      const failedBuffer: FuzzerResponse[] = failedBufferRef.current.get(fuzzerIndex) || []
      const runtimeIdBuffer = runtimeIdBufferRef.current.get(fuzzerIndex) || []
      const fuzzerTableMaxData = fuzzerTableMaxDataRef.current.get(fuzzerIndex) || DefFuzzerTableMaxData
      const fuzzerResChartDataBuffer = fuzzerResChartDataBufferRef.current.get(fuzzerIndex) || []
      if (failedBuffer.length + successBuffer.length === 0) {
        return
      }
      const newList = currentList.map((item) => {
        if (item.disabled) {
          return {
            ...item,
            disabled: item.id === fuzzerIndex ? false : true,
          }
        } else {
          return item
        }
      })

      if (!isEqual(newList, currentList)) {
        setCurrentList(newList)
      }

      const currentSuccessCount = successCountRef.current.get(fuzzerIndex) || 0
      const currentFailedCount = failedCountRef.current.get(fuzzerIndex) || 0

      if (successBuffer.length + failedBuffer.length === 1) {
        const onlyOneResponse = successBuffer.length === 1 ? successBuffer[0] : failedBuffer[0]
        // 设置第一个 response
        setResponse(fuzzerIndex, {
          id: fuzzerIndex,
          onlyOneResponse,
          successCount: currentSuccessCount,
          failedCount: currentFailedCount,
          successFuzzer: successBuffer,
          failedFuzzer: failedBuffer,
          runtimeIdFuzzer: runtimeIdBuffer,
          fuzzerTableMaxData: fuzzerTableMaxData,
          fuzzerResChartData: fuzzerResChartDataBuffer,
        })
        return
      }

      const prevResponse = getResponse(fuzzerIndex)
      const newResponse: ResponseProps = {
        id: fuzzerIndex,
        onlyOneResponse: emptyFuzzer,
        ...prevResponse,
        successCount: currentSuccessCount,
        failedCount: currentFailedCount,
        successFuzzer: [...successBuffer],
        failedFuzzer: [...failedBuffer],
        runtimeIdFuzzer: [...runtimeIdBuffer],
        fuzzerTableMaxData: fuzzerTableMaxData,
        // 直接保存图表数据，不判断inViewport
        fuzzerResChartData: fuzzerResChartDataBuffer,
      }
      if (!isEqual(prevResponse, newResponse)) {
        setResponse(fuzzerIndex, newResponse)
      }
    },
    { wait: 350 },
  ).run

  const getResponseRef = useRef(getResponse)
  const updateDataRef = useRef<(fuzzerIndex: string) => void>(() => {})

  useEffect(() => {
    getResponseRef.current = getResponse
  }, [getResponse])

  useEffect(() => {
    updateDataRef.current = updateData
  }, [updateData])

  useEffect(() => {
    const id = setInterval(() => {
      fuzzerIndexArr.current.forEach((fuzzerIndex) => {
        const currentSuccessCount = successCountRef.current.get(fuzzerIndex) || 0
        const currentFailedCount = failedCountRef.current.get(fuzzerIndex) || 0
        const lastSuccessCount = getResponseRef.current(fuzzerIndex)?.successCount || 0
        const lastFailedCount = getResponseRef.current(fuzzerIndex)?.failedCount || 0
        // 判断是否有更新
        if (currentSuccessCount !== lastSuccessCount || currentFailedCount !== lastFailedCount) {
          updateDataRef.current(fuzzerIndex)
        }
      })
    }, 500)
    return () => {
      clearInterval(id)
    }
  }, [])
  const onClearRef = useMemoizedFn(() => {
    fuzzerIndexArr.current = []
    // 清除当前模式的fuzzerIndex数组
    currentList.forEach((item) => {
      successCountRef.current.delete(item.id)
      failedCountRef.current.delete(item.id)
      successBufferRef.current.delete(item.id)
      failedBufferRef.current.delete(item.id)
      countRef.current.delete(item.id)
      runtimeIdBufferRef.current.delete(item.id)
      fuzzerResChartDataBufferRef.current.delete(item.id)
    })
  })
  /**
   * 组内的webFuzzer页面高级配置或者request发生变化，或者组发生变化，
   * 则更新原始序列originSequenceListRef,选中的item内容
   */
  const updateSequence = useDebounceFn(
    useMemoizedFn(() => {
      if (loading || !inViewport || isApplyingWorkspaceSnapshot()) return
      const pageChildrenList = getCurrentGroupSequence()
      if (pageChildrenList.length === 0) {
        if (setType) setType('config')
        return
      }

      onSetOriginSequence(pageChildrenList)
      const newList: SequenceProps[] = []
      currentList.forEach((item) => {
        const current = pageChildrenList.find((ele) => ele.pageId === item.pageId)
        if (!item.pageId) {
          newList.push({
            ...item,
          })
        }
        if (current) {
          newList.push({
            ...item,
          })
        }
      })
      if (newList.findIndex((ele) => ele.pageId === currentSequenceItem?.pageId) === -1) {
        setCurrentSequenceItem(undefined)
      }
      if (newList.length === 0) newList.push(emptySequenceStep(propsGroupId))
      setCurrentList([...newList])
    }),
    { wait: 200 },
  )
  const onUpdateSequence = useMemoizedFn(() => {
    if (isApplyingWorkspaceSnapshot()) {
      // 只刷新可选标签，快照中的步骤由 watchSequenceSnapshot 同步。
      onSetOriginSequence(getCurrentGroupSequence())
      return
    }
    updateSequence.run()
  })
  useEffect(
    () =>
      watchWorkspace(() => {
        if (isApplyingWorkspaceSnapshot()) updateSequence.cancel()
      }),
    [updateSequence.cancel],
  )

  // 首次进入或切换模式时的初始化逻辑
  useEffect(() => {
    const pageChildrenList = getCurrentGroupSequence()
    onSetOriginSequence(pageChildrenList)

    if (isConcurrency) {
      // 并发模式：首次初始化时使用全部列表
      if (!hasInitializedConcurrencyRef.current) {
        hasInitializedConcurrencyRef.current = true
        const list = pageChildrenList.map(({ pageGroupId, pageId, pageName }, index) => ({
          id: `${randomString(8)}-${index}`,
          name: `Step [${index}]`,
          pageId,
          pageGroupId: pageGroupId || props.groupId,
          pageName,
          inheritCookies: true,
          inheritVariables: true,
        }))
        if (list.length > 0) {
          setCurrentSequenceItem(list[0])
          setCurrentList(list)
        }
      } else {
        // 切换回并发模式：选中第一项
        if (concurrencyList.length > 0) {
          setCurrentSequenceItem(concurrencyList[0])
        }
      }
    } else {
      // 序列模式：首次初始化时创建空节点
      if (sequenceList.length === 0) {
        const item = emptySequenceStep(pageChildrenList[0]?.pageGroupId || props.groupId)
        setCurrentSequenceItem({ ...item })
        setSequenceList([item])
      } else {
        // 切换回序列模式：选中第一项
        setCurrentSequenceItem(sequenceList[0])
      }
    }
  }, [isConcurrency])

  const focus = useSequenceFocus()
  useEffect(() => {
    if (!focus || focus.groupId !== propsGroupId || isConcurrency || !inViewport) return
    const target = sequenceList.find((step) => step.id === focus.stepId)
    if (!target) return
    if (currentSequenceItem?.id !== focus.stepId) {
      setCurrentSequenceItem(target)
      return
    }
    const selector = `[data-sequence-step-id="${CSS.escape(focus.stepId)}"]`
    // requestSequenceFocus 到期后会清空 focus，触发 cleanup 停止逐帧检查。
    let frame = 0
    const confirm = () => {
      const row = fuzzerSequenceRef.current?.querySelector<HTMLElement>(selector)
      if (!row?.getClientRects().length) {
        frame = requestAnimationFrame(confirm)
        return
      }
      row.scrollIntoView({ block: 'nearest' })
      finishSequenceFocus(focus, true)
    }
    confirm()
    return () => cancelAnimationFrame(frame)
  }, [focus, propsGroupId, isConcurrency, inViewport, sequenceList, currentSequenceItem?.id, setCurrentSequenceItem])

  const getPageNodeInfoByPageIdByRoute = useMemoizedFn(() => {
    const pageChildrenList = getCurrentGroupSequence()
    onSetOriginSequence(pageChildrenList)
  })

  /**设置原始序列 */
  const onSetOriginSequence = useMemoizedFn((pageChildrenList: PageNodeItemProps[]) => {
    const newSequence: SequenceProps[] = pageChildrenList.map((item, index) => ({
      id: item.id,
      name: `Step [${index}]`,
      pageId: item.pageId,
      pageGroupId: item.pageGroupId,
      pageName: item.pageName,
      pageParams: item.pageParamsInfo.webFuzzerPageInfo || defaultWebFuzzerPageInfo,
      inheritCookies: true,
      inheritVariables: true,
    }))
    setCurrentOriginList([...newSequence])
  })

  const onDragEnd = useMemoizedFn((result: DropResult, provided: ResponderProvided) => {
    if (!result.destination) {
      return
    }
    if (result.source.droppableId === 'droppable1' && result.destination.droppableId === 'droppable1') {
      const current: SequenceProps | undefined = currentList[result.source.index]
      if (current) {
        setCurrentSequenceItem(current)
      }
      const newList: SequenceProps[] = reorder(currentList, result.source.index, result.destination.index)
      setCurrentList(newList)
    }
  })
  const onUpdateItemPage = useMemoizedFn((item: SequenceProps, index: number) => {
    if (index === errorIndex && item.pageId) {
      setErrorIndex(-1)
    }
    if (!currentSequenceItem || !currentSequenceItem.pageId) {
      setIsShowSetting(true)
    }
    const originItem = currentOriginList.find((ele) => ele.pageId === item.pageId)
    if (!originItem) return
    const newList = [...currentList]
    const { draft: _draft, ...selected } = item
    newList[index] = selected
    setCurrentSequenceItem({ ...selected })
    setCurrentList(newList)
  })
  const onUpdateItem = useMemoizedFn((item: SequenceProps, index: number) => {
    if (item.id === currentSequenceItem?.id) {
      setCurrentSequenceItem({ ...item })
    }
    const newList = [...currentList]
    newList[index] = { ...item }
    setCurrentList(newList)
  })
  /**
   * @description HotPatchCode和HotPatchCodeWithParamGetter一直使用缓存在数据库中的值
   * proxy,dnsServers,etcHosts使用各个页面上显示的值
   */
  const getHttpParams = useMemoizedFn(() => {
    const httpParams: FuzzerRequestProps[] = []
    const pageChildrenList = getCurrentGroupSequence()
    if (
      currentList.some((item) =>
        pageChildrenList.some(
          (page) => page.pageId === item.pageId && page.pageParamsInfo.webFuzzerPageInfo?.browserTransformSelection,
        ),
      )
    ) {
      yakitNotify('error', t('FuzzerSequence.browserGatewayUnsupported'))
      return []
    }
    currentList.forEach((item) => {
      const requestItem = pageChildrenList.find((ele) => ele.pageId === item.pageId)
      const webFuzzerPageInfo = requestItem?.pageParamsInfo.webFuzzerPageInfo
      if (webFuzzerPageInfo) {
        // 用于表格显示最大数量
        fuzzerTableMaxDataRef.current.set(item.id, webFuzzerPageInfo.advancedConfigValue.resNumlimit)

        const { proxy = [] } = webFuzzerPageInfo.advancedConfigValue
        const { proxyEndpoints, ProxyRuleIds } = getProxyValue(proxy)

        const httpParamsItem: FuzzerRequestProps = {
          ...advancedConfigValueToFuzzerRequests(webFuzzerPageInfo.advancedConfigValue),
          RequestRaw: Buffer.from(webFuzzerPageInfo.request, 'utf8') as unknown as Uint8Array, // StringToUint8Array(request, "utf8"),
          HotPatchCode: webFuzzerPageInfo.hotPatchCode,
          HotPatchCodeWithParamGetter: hotPatchCodeWithParamGetterRef.current,
          // 并发模式下禁用继承，避免并发请求之间互相干扰
          InheritCookies: item.inheritCookies,
          InheritVariables: item.inheritVariables,
          FuzzerIndex: item.id,
          FuzzerTabIndex: item.pageId,
          EngineDropPacket: true,
          Proxy: proxyEndpoints,
          ...(ProxyRuleIds ? { ProxyRuleId: ProxyRuleIds } : {}),
        }
        setRequest(item.id, webFuzzerPageInfo.advancedConfigValue)
        httpParams.push(httpParamsItem)
      }
    })
    return httpParams
  })

  const isShowSequenceResponse = useMemo(() => {
    return currentSequenceItem && currentSequenceItem.id && currentSelectRequest
  }, [currentSequenceItem, currentSelectRequest])

  const onValidateMatcherAndExtraction = useMemoizedFn(() => {
    validateME()
      .catch(() => {})
      .finally(() => {
        onStartExecution()
      })
  })

  const onStartExecution = useMemoizedFn(() => {
    const i = currentList.findIndex((ele) => !ele.pageId)
    if (i !== -1) {
      setErrorIndex(i)
      yakitNotify(
        'error',
        t(isConcurrency ? 'FuzzerConcurrency.execute_after_concurrency' : 'FuzzerSequence.execute_after_sequence'),
      )
      return
    }
    const httpParams = getHttpParams()
    if (!httpParams.length) return
    // 只清当前模式这次要重跑的节点，另一个模式的原文还留着。
    const rerunScopes = currentList.map((item) =>
      fuzzerSequenceScope(props.groupId, isConcurrency ? 'concurrency' : 'sequence', item.id),
    )
    cancelPendingRawDeletes(rerunScopes)
    rerunScopes.forEach((scope) => {
      void fuzzerRawStore.deleteScope(scope)
      rawScopesRef.current.delete(scope)
    })
    !isConcurrency && setLoading(true)
    onClearRef()
    resetResponse()

    updateConcurrentLoad('rps', [])
    updateConcurrentLoad('cps', [])

    resetDroppedCount()
    droppedSequenceIndexMapRef.current.clear()

    // 并发模式下点击开始执行时，先展示组内全部响应
    isConcurrency && setShowAllRes(true)

    setCurrentSelectResponse(undefined)
    const newList = currentList.map((item) => ({ ...item, disabled: true }))
    setCurrentList([...newList])

    // 记录当前所有 fuzzerIndex 的模式
    currentList.forEach((item) => {
      fuzzerIndexModeRef.current.set(item.id, isConcurrency)
    })

    if (isConcurrency) {
      const ConcurrencyAdvancedConfigValue = pageGroupData?.pageParamsInfo?.ConcurrencyAdvancedConfigValue
      const params = {
        Requests: httpParams,
      }
      if (ConcurrencyAdvancedConfigValue && !ConcurrencyAdvancedConfigValue.disableAdvancedSet) {
        const { repeatTimes, disableUseConnPool, concurrent, minDelaySeconds, maxDelaySeconds } =
          ConcurrencyAdvancedConfigValue
        Object.assign(params, {
          Concurrent: 0,
          Overrides: {
            RepeatTimes: repeatTimes,
            Concurrent: concurrent,
            DelayMinSeconds: +minDelaySeconds,
            DelayMaxSeconds: +maxDelaySeconds,
            DisableUseConnPool: disableUseConnPool,
          },
        })
      }
      startConcurrency(params)
    } else {
      ipcRenderer.invoke('HTTPFuzzerSequence', { Requests: httpParams }, fuzzTokenRef.current)
    }
    setHasExtractorRules(httpParams.some(({ Extractors, Matchers }) => !!(Extractors.length || Matchers.length)))
  })
  const onForcedStop = useMemoizedFn(() => {
    if (isConcurrency) {
      cancelConcurrency()
    } else {
      setLoading(false)
      ipcRenderer.invoke('cancel-HTTPFuzzerSequence', fuzzTokenRef.current)
    }
  })

  /**并发模式全部数据的匹配提交 */
  const onConcurrencyMatchSubmit = useMemoizedFn(() => {
    const ConcurrencyAdvancedConfigValue = pageGroupData?.pageParamsInfo?.ConcurrencyAdvancedConfigValue
    if (!ConcurrencyAdvancedConfigValue) return

    const {
      matchers = [],
      extractors = [],
      repeatTimes,
      disableUseConnPool,
      concurrent,
      minDelaySeconds,
      maxDelaySeconds,
    } = ConcurrencyAdvancedConfigValue

    try {
      const requests = getHttpParams()
      if (!requests.length) return
      // 批量重匹配会复用这些并发节点的 scope。先丢掉上一轮原文，别的模式不动。
      const rematchScopes = currentList.map((item) => fuzzerSequenceScope(props.groupId, 'concurrency', item.id))
      cancelPendingRawDeletes(rematchScopes)
      rematchScopes.forEach((scope) => {
        void fuzzerRawStore.deleteScope(scope)
        rawScopesRef.current.delete(scope)
      })
      onClearRef()
      resetResponse()
      resetDroppedCount()
      droppedSequenceIndexMapRef.current.clear()
      updateConcurrentLoad('rps', [])
      updateConcurrentLoad('cps', [])

      const { successFuzzer } = getAllConcurrencyResponse()
      const matchTaskID = successFuzzer[0]?.TaskId

      const params = {
        Requests: requests,
        ReMatch: true,
        HistoryWebFuzzerId: matchTaskID,
        Matchers: matchers,
        Extractors: extractors,
      }

      // 添加高级配置
      if (repeatTimes || disableUseConnPool || concurrent || minDelaySeconds || maxDelaySeconds) {
        if (ConcurrencyAdvancedConfigValue?.disableAdvancedSet) return
        Object.assign(params, {
          Concurrent: 0,
          Overrides: {
            RepeatTimes: repeatTimes,
            Concurrent: concurrent,
            DelayMinSeconds: +minDelaySeconds,
            DelayMaxSeconds: +maxDelaySeconds,
            DisableUseConnPool: disableUseConnPool,
          },
        })
      }

      startConcurrency(params)
      setHasExtractorRules(true)
    } catch (error) {
      yakitFailed(error + '')
    }
  })

  /**并发和序列单个请求的匹配提交 */
  const onSingleMatchSubmit = useMemoizedFn(() => {
    if (!currentSequenceItem || !currentSelectRequest) return

    const { matchers = [], extractors = [] } = currentSelectRequest.advancedConfigValue || {}
    const currentResponse = responseMap.get(currentSequenceItem.id)
    if (!currentResponse || currentResponse.successFuzzer.length === 0) return

    try {
      const matchTaskID = currentResponse.successFuzzer[0]?.TaskId

      // 只获取当前选中项的请求参数
      const allHttpParams = getHttpParams()
      const currentHttpParam = allHttpParams.find((p) => p.FuzzerIndex === currentSequenceItem.id)
      if (!currentHttpParam) return

      const params = {
        Requests: [currentHttpParam],
        ReMatch: true,
        HistoryWebFuzzerId: matchTaskID,
        Matchers: matchers,
        Extractors: extractors,
      }

      // 清空当前项的所有缓存数据
      const itemId = currentSequenceItem.id
      const rematchScope = fuzzerSequenceScope(props.groupId, isConcurrency ? 'concurrency' : 'sequence', itemId)
      cancelPendingRawDeletes([rematchScope])
      void fuzzerRawStore.deleteScope(rematchScope)
      rawScopesRef.current.delete(rematchScope)
      successCountRef.current.set(itemId, 0)
      failedCountRef.current.set(itemId, 0)
      successBufferRef.current.set(itemId, [])
      failedBufferRef.current.set(itemId, [])
      countRef.current.set(itemId, 0)
      runtimeIdBufferRef.current.set(itemId, [])
      fuzzerResChartDataBufferRef.current.set(itemId, [])

      setResponse(itemId, {
        id: itemId,
        onlyOneResponse: emptyFuzzer,
        successCount: 0,
        failedCount: 0,
        successFuzzer: [],
        failedFuzzer: [],
        runtimeIdFuzzer: [],
        fuzzerTableMaxData: fuzzerTableMaxDataRef.current.get(itemId) || DefFuzzerTableMaxData,
        fuzzerResChartData: [],
      })

      if (isConcurrency) {
        startConcurrency(params)
      } else {
        ipcRenderer.invoke('HTTPFuzzerSequence', params, fuzzTokenRef.current)
      }
      setHasExtractorRules(true)
    } catch (error) {
      yakitFailed(error + '')
    }
  })

  const onAddSequenceNode = useMemoizedFn(() => {
    if (isEmptySequence(currentList)) {
      yakitNotify('error', t('FuzzerSequence.configure_before_adding'))
      return
    }
    const addItem: SequenceProps = {
      id: `${randomString(8)}-${currentList.length + 1}`,
      name: `Step [${currentList.length}]`,
      pageId: '',
      pageName: '',
      pageGroupId: '',
      inheritCookies: true,
      inheritVariables: true,
    }
    setCurrentSequenceItem({ ...addItem })
    setCurrentList([...currentList, addItem])
  })
  const onApplyOtherNodes = useMemoizedFn((extraSetting: ExtraSettingProps) => {
    const newList = currentList.map((item) => ({
      ...item,
      ...extraSetting,
    }))
    setCurrentList([...newList])
    yakitNotify('success', t('FuzzerSequence.application_success'))
  })
  const onRemoveNode = useMemoizedFn((index: number) => {
    if (index === errorIndex) {
      setErrorIndex(-1)
    }
    if (currentList.length <= 1) {
      const newItem = emptySequenceStep(propsGroupId)
      setCurrentList([newItem])
      setCurrentSequenceItem({ ...newItem })
      setIsShowSetting(false)
    } else {
      if (currentSequenceItem?.id === currentList[index].id) {
        setCurrentSequenceItem(currentList[index - 1])
      }
      const newList = [...currentList]
      newList.splice(index, 1)
      setCurrentList(newList)
    }
  })
  /**单个返回Response 打开匹配器和提取器编辑，切换选中项或者点击开始执行时，需要先验证用户是否要应用最新得数据 */
  const validateME = useMemoizedFn(() => {
    return new Promise((resolve, reject) => {
      if (isShowSequenceResponse && sequenceResponseRef && sequenceResponseRef.current) {
        sequenceResponseRef.current
          .validate()
          .then(() => {
            resolve(true)
          })
          .catch(reject)
      } else {
        resolve(true)
      }
    })
  })
  const onSelect = useMemoizedFn(async (val: SequenceProps) => {
    if (!val.pageId) {
      yakitNotify(
        'error',
        t(
          isConcurrency
            ? 'FuzzerConcurrency.select_after_configuring_concurrency'
            : 'FuzzerSequence.select_after_configuring_sequence',
        ),
      )
      return
    }
    validateME()
      .catch(() => {})
      .finally(() => {
        if (!currentSequenceItem || !currentSequenceItem.pageId) {
          setIsShowSetting(true)
        }
        setCurrentSequenceItem({ ...val })
        isConcurrency && setShowAllRes(false)
      })
  })

  /**显示页面的高级配置部分参数 */
  const onShowSetting = useMemoizedFn((val: SequenceProps) => {
    if (!val.pageId) {
      yakitNotify('error', t('FuzzerSequence.please_select_page'))
      return
    }
    onSelect(val)
    if (currentSequenceItem?.pageId !== val?.pageId) return
    if (currentSequenceItem) {
      setIsShowSetting(!isShowSetting)
    } else {
      setIsShowSetting(true)
    }
  })

  const setHotPatchCodeRef = (val) => {
    hotPatchCodeRef.current = val
    setTimeout(() => {
      if (webFuzzerNewEditorRef.current?.reqEditor) {
        setEditorContext(webFuzzerNewEditorRef.current.reqEditor, 'hotPatchCode', val)
      }
    }, 500)
  }
  const setHotPatchCode = useMemoizedFn((val) => {
    setHotPatchCodeRef(val)
    if (!currentSelectRequest?.pageId) return
    const currentItem: PageNodeItemProps | undefined = queryPagesDataById(
      YakitRoute.HTTPFuzzer,
      currentSelectRequest.pageId,
    )
    if (!currentItem) return
    if (currentItem.pageParamsInfo.webFuzzerPageInfo) {
      const newCurrentItem: PageNodeItemProps = {
        ...currentItem,
        pageParamsInfo: {
          webFuzzerPageInfo: {
            ...currentItem.pageParamsInfo.webFuzzerPageInfo,
            hotPatchCode: val,
          },
        },
      }
      updatePagesDataCacheById(YakitRoute.HTTPFuzzer, { ...newCurrentItem })
    }
  })
  const setHotPatchCodeWithParamGetter = useMemoizedFn((val) => {
    hotPatchCodeWithParamGetterRef.current = val
    setTimeout(() => {
      if (webFuzzerNewEditorRef.current?.reqEditor) {
        setEditorContext(webFuzzerNewEditorRef.current.reqEditor, 'hotPatchCodeWithParam', val)
      }
    }, 500)
  })

  const allRuntimeIds = () => {
    const myArray1 = Array.from(responseMap)
    const length = myArray1.length
    const runtimeIdsFuzzer: string[] = []
    for (let index = 0; index < length; index++) {
      const element = myArray1[index][1]
      if (element) {
        runtimeIdsFuzzer.push(...element.runtimeIdFuzzer)
      }
    }
    return [...new Set(runtimeIdsFuzzer)]
  }

  const judgeMoreFuzzerTableMaxData = () => {
    const myArray1 = Array.from(responseMap)
    const length = myArray1.length
    let flag: boolean = false
    for (let index = 0; index < length; index++) {
      const element = myArray1[index][1]
      if (element) {
        if (element.successCount >= (fuzzerTableMaxDataRef.current.get(element.id) || DefFuzzerTableMaxData)) {
          flag = true
          return flag
        }
      }
    }
    return flag
  }

  /** 获取并发模式下所有响应的数据 */
  const getAllConcurrencyResponse = useMemoizedFn((): ResponseProps => {
    const newList = Array.from(responseMap)
    /** 成功计数 */
    let totalSuccessCount = 0
    /** 失败计数 */
    let totalFailedCount = 0
    /** 成功响应数据 */
    let allSuccessFuzzer: FuzzerResponse[] = []
    /** 失败响应数据 */
    let allFailedFuzzer: FuzzerResponse[] = []
    /** 所有 RuntimeID 用于查看全部流量 */
    let allRuntimeIds: string[] = []
    /** 表格数据限制 */
    let maxFuzzerTableMaxData = DefFuzzerTableMaxData
    /** 聚合图表数据 */
    let allFuzzerResChartData: FuzzerResChartData[] = []

    newList.forEach(([id, response]) => {
      if (response) {
        totalSuccessCount += response.successCount
        totalFailedCount += response.failedCount
        allSuccessFuzzer = [...allSuccessFuzzer, ...response.successFuzzer]
        allFailedFuzzer = [...allFailedFuzzer, ...response.failedFuzzer]
        allRuntimeIds = [...allRuntimeIds, ...response.runtimeIdFuzzer]
        maxFuzzerTableMaxData = Math.max(maxFuzzerTableMaxData, response.fuzzerTableMaxData || DefFuzzerTableMaxData)
        allFuzzerResChartData = [...allFuzzerResChartData, ...(response.fuzzerResChartData || [])]
      }
    })

    const params = {
      id: 'all-concurrency',
      onlyOneResponse: emptyFuzzer,
      successCount: totalSuccessCount,
      failedCount: totalFailedCount,
      successFuzzer: allSuccessFuzzer,
      failedFuzzer: allFailedFuzzer,
      runtimeIdFuzzer: [...new Set(allRuntimeIds)],
      fuzzerTableMaxData: maxFuzzerTableMaxData,
      fuzzerResChartData: allFuzzerResChartData,
    }
    return params
  })

  /**调试匹配器和提取器 */
  const onDebug = useMemoizedFn((value: DebugProps) => {
    const {
      httpResponse,
      httpRequest = currentSelectRequest?.request || '',
      isHttps = !!currentSelectRequest?.advancedConfigValue?.isHttps,
    } = value
    setMatcherAndExtractionHttpResponse(httpResponse)
    setMatcherAndExtractionHttpRequest(httpRequest)
    setMatcherAndExtractionIsHttps(isHttps)
    setActiveType(value.type)
    switch (value.type) {
      case 'extractors':
        setActiveKey(value.activeKey)
        break
      case 'matchers':
        setDefActiveKeyAndOrder({
          order: value.order || 0,
          defActiveKey: value.activeKey,
        })
        break
      default:
        break
    }
    if (currentSelectResponse) {
      const count = currentSelectResponse.failedCount + currentSelectResponse.successCount
      if (count === 1) {
        setShowMatcherAndExtraction(true)
      } else {
        setVisibleDrawer(true)
      }
    } else {
      setVisibleDrawer(true)
    }
  })

  //点击应用按钮
  const onApply = useMemoizedFn(() => {
    const cachedTotal = currentSelectResponse
      ? currentSelectResponse.successCount + currentSelectResponse.failedCount
      : 0

    if (!cachedTotal) {
      yakitNotify('warning', t('FuzzerSequence.pleaseSendMultipleRequestsBeforeApply'))
      return
    }
    onSingleMatchSubmit()
  })

  /**关闭匹配器或提取器 */
  const onCloseMatcherAndExtractionDrawer = useMemoizedFn(() => {
    setVisibleDrawer(false)
  })
  /**保存匹配器/提取器数据 */
  const onSaveMatcherAndExtractionDrawer = useMemoizedFn(
    (matcher: MatcherValueProps, extractor: ExtractorValueProps, isApply?: boolean) => {
      // 如果是并发模式且显示全部结果,保存到 ConcurrencyAdvancedConfigValue
      if (isConcurrencyShowAllRes) {
        const pageData = queryPagesDataById(YakitRoute.HTTPFuzzer, selectGroupId)
        if (!pageData) return
        const currentConfig = pageData.pageParamsInfo?.ConcurrencyAdvancedConfigValue || initSetValue

        const newPageData: PageNodeItemProps = {
          ...pageData,
          pageParamsInfo: {
            ...pageData.pageParamsInfo,
            ConcurrencyAdvancedConfigValue: {
              ...currentConfig,
              matchers: matcher.matchersList || [],
              extractors: extractor.extractorList || [],
            },
          },
        }
        updatePagesDataCacheById(YakitRoute.HTTPFuzzer, newPageData)

        if (isApply) {
          setTimeout(() => {
            onConcurrencyMatchSubmit()
          }, 100)
        }
        return
      }

      // 单个请求模式,保存到单个请求的配置
      if (!currentSelectRequest?.pageId) return
      const currentItem: PageNodeItemProps | undefined = queryPagesDataById(
        YakitRoute.HTTPFuzzer,
        currentSelectRequest.pageId,
      )
      if (!currentItem) return
      if (
        currentItem.pageParamsInfo.webFuzzerPageInfo &&
        currentItem.pageParamsInfo.webFuzzerPageInfo.advancedConfigValue
      ) {
        const newCurrentItem: PageNodeItemProps = {
          ...currentItem,
          pageParamsInfo: {
            webFuzzerPageInfo: {
              ...currentItem.pageParamsInfo.webFuzzerPageInfo,
              advancedConfigValue: {
                ...currentItem.pageParamsInfo.webFuzzerPageInfo.advancedConfigValue,
                matchers: matcher.matchersList || [],
                extractors: extractor.extractorList || [],
              },
            },
          },
        }
        updatePagesDataCacheById(YakitRoute.HTTPFuzzer, { ...newCurrentItem })
        setTriggerPageSetting(!triggerPageSetting)
        setShowMatcherAndExtraction(false)

        if (isApply) {
          setTimeout(() => {
            onSingleMatchSubmit()
          }, 100)
        }
      }
    },
  )
  /**保存页面数据*/
  const onSavePageAdvancedConfigValue = useMemoizedFn((configValue: AdvancedConfigValueProps) => {
    if (!currentSelectRequest?.pageId) return
    const currentItem: PageNodeItemProps | undefined = queryPagesDataById(
      YakitRoute.HTTPFuzzer,
      currentSelectRequest.pageId,
    )
    if (!currentItem) return
    if (
      currentItem.pageParamsInfo.webFuzzerPageInfo &&
      currentItem.pageParamsInfo.webFuzzerPageInfo.advancedConfigValue
    ) {
      const newCurrentItem: PageNodeItemProps = {
        ...currentItem,
        pageParamsInfo: {
          webFuzzerPageInfo: {
            ...currentItem.pageParamsInfo.webFuzzerPageInfo,
            advancedConfigValue: {
              ...currentItem.pageParamsInfo.webFuzzerPageInfo.advancedConfigValue,
              ...configValue,
            },
          },
        },
      }
      updatePagesDataCacheById(YakitRoute.HTTPFuzzer, { ...newCurrentItem })
    }
  })
  const sampleRow = currentSelectResponse
    ? currentSelectResponse.successFuzzer.length > 1
      ? currentSelectResponse.successFuzzer[0]
      : currentSelectResponse.onlyOneResponse
    : undefined
  const sampleRaw = useFuzzerResponseRaw(
    sampleRow?.UUID,
    sampleRow?.RawVersion,
    inViewport === true,
    sampleRow?.RawScope,
  )
  /** 多条结果时用第一条的响应原文，只有一条时用那一条。原文在 IndexedDB 里。 */
  const defaultHttpResponse = useMemo(() => {
    const raw = sampleRaw.byteLength ? sampleRaw : sampleRow?.ResponseRaw
    return Uint8ArrayToString(raw || new Uint8Array())
  }, [sampleRaw, sampleRow?.ResponseRaw])
  /**提取器和匹配器的值 */
  const matcherAndExtractionValue: MatcherAndExtractionValueProps = useCreation(() => {
    const matchData: MatcherValueProps = {
      matchersList: [],
    }
    const extractorData: ExtractorValueProps = {
      extractorList: [],
    }
    const data = {
      matcher: { ...matchData },
      extractor: { ...extractorData },
    }

    // 如果是并发模式且没有选中序列项且有响应数据,使用 ConcurrencyAdvancedConfigValue
    const isShowAllConcurrency = isConcurrencyShowAllRes && responseMap.size > 0
    if (isShowAllConcurrency) {
      const pageData = queryPagesDataById(YakitRoute.HTTPFuzzer, selectGroupId)
      const concurrencyConfig = pageData?.pageParamsInfo?.ConcurrencyAdvancedConfigValue
      if (concurrencyConfig) {
        data.matcher = {
          matchersList: concurrencyConfig.matchers || [],
        }
        data.extractor = {
          extractorList: concurrencyConfig.extractors || [],
        }
      }
      return data
    }

    if (!currentSequenceItem) {
      return data
    }
    const currentSequenceRequest = getCurrentSequenceRequest(currentSequenceItem.pageId)
    if (currentSequenceRequest?.pageParamsInfo.webFuzzerPageInfo) {
      const { advancedConfigValue } = currentSequenceRequest?.pageParamsInfo.webFuzzerPageInfo || {
        request: '',
        advancedConfigValue: { ...defaultAdvancedConfigValue },
      }
      data.matcher = {
        matchersList: advancedConfigValue.matchers || [],
      }
      data.extractor = {
        extractorList: advancedConfigValue.extractors || [],
      }
    }
    return data
  }, [currentSelectRequest, visibleDrawer, showMatcherAndExtraction, triggerME, responseMap.size])
  const onPluginDebugger = useMemoizedFn((yamlContent) => {
    setVisiblePluginDrawer(true)
    setPluginDebugCode(yamlContent)
  })

  const onSetAdvancedConfigValue = useMemoizedFn((configValue) => {
    setCurrentSelectRequest({
      ...currentSelectRequest,
      advancedConfigValue: configValue,
    } as WebFuzzerPageInfoProps)
    onSavePageAdvancedConfigValue(configValue)
  })

  const onShowAllHeader = useMemoizedFn(() => {
    setTrafficAnalysisType('all') // 设置为查看全部
    setTrafficAnalysisVisible(true)
  })

  const onShowAll = useMemoizedFn(() => {
    if (!currentSequenceItem) return
    setTrafficAnalysisType('single') // 设置为查看单个序列
    setTrafficAnalysisVisible(true)
  })

  const onDebugSequenceResponse = useMemoizedFn((payload: HTTPFuzzerPageTableDebugPayload) => {
    onDebug({ ...payload, type: 'matchers', activeKey: 'ID:0', order: 0 })
  })

  const handleAdvancedSetSave = useMemoizedFn((values) => {
    const pageData = queryPagesDataById(YakitRoute.HTTPFuzzer, selectGroupId)
    if (!pageData) return

    const newCurrentItem: PageNodeItemProps = {
      ...pageData,
      pageParamsInfo: {
        ...(pageData.pageParamsInfo || {}),
        ConcurrencyAdvancedConfigValue: values,
      },
    }
    updatePagesDataCacheById(YakitRoute.HTTPFuzzer, newCurrentItem)
  })

  const getContainerSize = useSize(fuzzerSequenceRef || document.body)
  // 抽屉展示高度
  const showHeight = useMemo(() => getContainerSize?.height || 400, [getContainerSize])

  /* 流量分析遮罩层 */
  const renderHistoryAnalysis = useMemoizedFn(() => {
    if (!trafficAnalysisVisible) return null
    const currentItem: PageNodeItemProps | undefined = currentSelectRequest?.pageId
        ? queryPagesDataById(YakitRoute.HTTPFuzzer, currentSelectRequest.pageId)
        : undefined,
      isSingle = trafficAnalysisType === 'single'

    if (!isConcurrencyShowAllRes && !currentItem) return null

    // 根据 trafficAnalysisType 判断是显示全部还是单个序列的流量
    const runtimeId =
      isSingle && currentSequenceItem && currentSelectResponse?.runtimeIdFuzzer
        ? currentSelectResponse.runtimeIdFuzzer
        : allRuntimeIds()

    const verbose = isConcurrencyShowAllRes
      ? t('FuzzerSequence.allTraffic')
      : isSingle && currentSequenceItem
        ? `${currentItem?.pageName}-${currentSequenceItem.name}-${t('FuzzerSequence.allTraffic')}`
        : `${currentItem?.pageName}-${t('FuzzerSequence.allTraffic')}`

    // 根据不同模式获取对应的匹配和提取规则
    let matchers: HTTPResponseMatcher[] = []

    if (isConcurrencyShowAllRes) {
      const config = pageGroupData?.pageParamsInfo?.ConcurrencyAdvancedConfigValue
      matchers = config?.matchers || []
    } else {
      // 从 currentItem 获取 matchers，而不是 currentSelectRequest
      matchers = currentItem?.pageParamsInfo?.webFuzzerPageInfo?.advancedConfigValue?.matchers || []
    }

    const params = {
      webFuzzer: true,
      runtimeId: runtimeId,
      sourceType: 'scan',
      verbose: verbose,
      pageId: currentItem?.pageId,
      matchers,
    }
    return (
      <YakitDrawer
        title={
          isSingle
            ? `${t('HTTPFuzzerPage.trafficAnalysisMode')}-${currentItem?.pageName}`
            : t('SequenceResponseHeard.show_all_responses')
        }
        getContainer={fuzzerSequenceRef.current || document.body}
        placement="bottom"
        mask={false}
        keyboard={false}
        height={showHeight}
        open={true}
        onClose={() => setTrafficAnalysisVisible(false)}
        rootClassName={styles['http-traffic-analysis-overlay']}
        destroyOnHidden
      >
        <React.Suspense fallback={<YakitSpin spinning={true} />}>
          <HTTPHistoryAnalysis pageId={currentItem?.pageId || ''} params={params} closable={false} />
        </React.Suspense>
      </YakitDrawer>
    )
  })

  const emptyMap = useMemo(() => new Map(), [])
  const AdvancedConfigActive = useMemo(
    () =>
      pageGroupData?.pageParamsInfo.ConcurrencyAdvancedConfigValue &&
      !pageGroupData?.pageParamsInfo.ConcurrencyAdvancedConfigValue.disableAdvancedSet,
    [pageGroupData?.pageParamsInfo.ConcurrencyAdvancedConfigValue],
  )

  return (
    <>
      <div
        className={styles['fuzzer-sequence']}
        style={{ display: showAllResponse ? 'none' : '' }}
        ref={fuzzerSequenceRef}
      >
        <div className={styles['fuzzer-sequence-left']} style={{ width: i18n.language.startsWith('zh') ? 300 : 400 }}>
          <div
            className={styles['fuzzer-sequence-left-heard']}
            style={{ width: i18n.language.startsWith('zh') ? 300 : 400 }}
          >
            <span
              className={styles['fuzzer-sequence-left-heard-text']}
              onClick={() => {
                if (isConcurrency) return
                const m = showYakitModal({
                  type: 'white',
                  title: (modalT) => (
                    <div className={styles['sequence-animation-pop-title']}>
                      {modalT('FuzzerSequence.webfuzzer_sequence_demo')}
                      <div
                        className={styles['subtitle-help-wrapper']}
                        onClick={() => ipcRenderer.invoke('open-url', WebsiteGV.WebFuzzerAddress)}
                      >
                        <span className={styles['text-style']}>{modalT('FuzzerSequence.official_documentation')}</span>
                        <QuestionMarkCircleOutlined color="currentColor" />
                      </div>
                    </div>
                  ),
                  width: 650,
                  content: <SequenceAnimationAemonstration></SequenceAnimationAemonstration>,
                  footer: null,
                  centered: true,
                  destroyOnHidden: true,
                })
              }}
            >
              {isConcurrency ? (
                <>
                  {pageGroupData?.pageName}
                  {/* <OutlineCogIcon
                                    onClick={() => setAdvancedSetVisible(true)}
                                    className={styles["fuzzer-sequence-left-heard-setting"]}
                                />
                                <AdvancedSet
                                    advancedConfigValue={pageGroupData?.pageParamsInfo.ConcurrencyAdvancedConfigValue || initSetValue}
                                    visible={advancedSetVisible}
                                    onSave={handleAdvancedSetSave}
                                    onCancel={()=> setAdvancedSetVisible(false)}
                                /> */}
                  <AdvancedSetV2
                    advancedConfigValue={pageGroupData?.pageParamsInfo.ConcurrencyAdvancedConfigValue || initSetValue}
                    visible={advancedSetVisible}
                    onSave={handleAdvancedSetSave}
                    onCancel={() => setAdvancedSetVisible(false)}
                  >
                    <CogOutlined
                      onClick={() => setAdvancedSetVisible(true)}
                      className={classNames(styles['fuzzer-sequence-left-heard-setting'], {
                        [styles['fuzzer-sequence-left-heard-active']]: AdvancedConfigActive,
                      })}
                      color="currentColor"
                    />
                  </AdvancedSetV2>
                </>
              ) : (
                <>
                  {t('FuzzerSequence.sequence_configuration')}
                  <QuestionMarkCircleOutlined size={16} />
                </>
              )}
            </span>
            <div className={styles['fuzzer-sequence-left-heard-extra']}>
              <YakitButton type="text" disabled={loading} onClick={() => onAddSequenceNode()}>
                {t(`${isConcurrency ? 'FuzzerConcurrency' : 'FuzzerSequence'}.add_node`)}
                <PlusSolid className={styles['plus-icon']} color="currentColor" />
              </YakitButton>
              {loading ? (
                <YakitButton
                  onClick={() => onForcedStop()}
                  icon={<StopSolid className={styles['stop-icon']} color="currentColor" />}
                  colors="danger"
                  type={'primary'}
                >
                  {t('FuzzerSequence.force_stop')}
                </YakitButton>
              ) : (
                <YakitButton
                  onClick={onValidateMatcherAndExtraction}
                  icon={<PlaySolid className={styles['play-icon']} color="currentColor" />}
                  type={'primary'}
                >
                  {t('YakitButton.start_execution')}
                </YakitButton>
              )}
            </div>
          </div>
          <div className={styles['fuzzer-sequence-left-body']}>
            <DragDropContext onDragEnd={onDragEnd}>
              <Droppable droppableId="droppable1">
                {(provided, snapshot) => {
                  return (
                    <div
                      {...provided.droppableProps}
                      ref={provided.innerRef}
                      className={styles['fuzzer-sequence-list']}
                    >
                      {currentList.map((sequenceItem, index) => {
                        //并发显示全部响应的时候 不选中单个请求
                        const isSelect = !isConcurrencyShowAllRes && currentSequenceItem?.id === sequenceItem.id
                        return (
                          <Draggable
                            key={sequenceItem.id}
                            draggableId={sequenceItem.id}
                            index={index}
                            isDragDisabled={loading || isConcurrency}
                          >
                            {(providedItem, snapshotItem) => (
                              <div
                                ref={providedItem.innerRef}
                                {...providedItem.draggableProps}
                                {...providedItem.dragHandleProps}
                                style={getItemStyle(snapshotItem.isDragging, providedItem.draggableProps.style)}
                              >
                                {(() => {
                                  const commonProps = {
                                    pageNodeList: currentOriginList,
                                    item: sequenceItem,
                                    isSelect,
                                    index,
                                    errorIndex,
                                    isDragging: snapshotItem.isDragging,
                                    disabled: sequenceItem.disabled,
                                    isShowLine: loading && index === currentList.length - 1,
                                    onApplyOtherNodes,
                                    onUpdateItemPage: (item) => onUpdateItemPage(item, index),
                                    onUpdateItem: (item) => onUpdateItem(item, index),
                                    onRemove: () => onRemoveNode(index),
                                    onSelect,
                                    onShowSetting,
                                    isShowSetting,
                                    selectedList: currentList.map(({ pageId }) => pageId),
                                  }
                                  const ItemComponent = isConcurrency ? ConcurrencyItem : SequenceItem
                                  return <ItemComponent {...commonProps} />
                                })()}
                              </div>
                            )}
                          </Draggable>
                        )
                      })}
                      {provided.placeholder}
                    </div>
                  )
                }}
              </Droppable>
            </DragDropContext>

            {!loading && (
              <div className={styles['plus-sm-icon-body']}>
                {currentList.length > 0 && (
                  <div className={classNames(styles['inherit-line-icon'])}>
                    <InheritLineIcon className={styles['inherit-line-symbol']} />
                  </div>
                )}
                <PlusSmOutlined
                  className={styles['plus-sm-icon']}
                  onClick={() => onAddSequenceNode()}
                  color="currentColor"
                />
              </div>
            )}
            <div className={styles['to-end']}>{t('YakitEmpty.end_of_list')}</div>
          </div>
        </div>
        <div
          className={classNames(styles['fuzzer-sequence-midden'], {
            [styles['fuzzer-sequence-midden-hidden']]:
              !isShowSetting || !currentSequenceItem || isConcurrencyShowAllRes,
          })}
        >
          <div className={styles['setting-heard']}>
            <span>
              {isConcurrency ? currentSequenceItem?.pageName : currentSequenceItem?.name}&nbsp;
              {t('FuzzerSequence.config')}
            </span>
            <YakitButton
              type="text2"
              icon={<XOutlined color="currentColor" />}
              onClick={() => setIsShowSetting(false)}
            />
          </div>
          {currentSequenceItem && !!currentSequenceItem.pageId && (
            <React.Suspense fallback={<>loading...</>}>
              <FuzzerPageSetting
                pageId={currentSequenceItem.pageId}
                defaultHttpResponse={defaultHttpResponse}
                triggerIn={triggerPageSetting}
                triggerOut={triggerME}
                setTriggerOut={setTriggerME}
                onDebug={onDebug}
                onApply={onApply}
              />
            </React.Suspense>
          )}
        </div>
        <div
          className={classNames(styles['fuzzer-sequence-content'], {
            [styles['fuzzer-sequence-content-no-padding']]: isConcurrencyShowAllRes,
          })}
        >
          {/* 并发点击执行后先展示组的全部响应 后点击每个请求 展示详情 */}
          {isConcurrencyShowAllRes ? (
            <React.Suspense fallback={<div>Loading...</div>}>
              <ConcurrencyAllRes
                responseInfo={getAllConcurrencyResponse()}
                loading={loading}
                matcherValue={matcherAndExtractionValue.matcher}
                extractorValue={matcherAndExtractionValue.extractor}
                groupPageId={selectGroupId}
                onDebug={onDebug}
                onShowAll={onShowAllHeader}
                inViewport={inViewport === true}
                onMatchSubmit={onConcurrencyMatchSubmit}
                onOpenMatcherDrawer={() => {
                  setVisibleDrawer(true)
                  setActiveType('matchers')
                }}
                hasExtractorRules={hasExtractorRules}
              />
            </React.Suspense>
          ) : currentSequenceItem && isShowSequenceResponse ? (
            <>
              <SequenceResponseHeard
                currentSequenceItemName={currentSequenceItem.name}
                currentSequenceItemPageName={currentSequenceItem.pageName}
                disabled={responseMap.size === 0 || loading}
                responseInfo={currentSelectResponse}
                advancedConfigValue={currentSelectRequest?.advancedConfigValue}
                setAdvancedConfigValue={onSetAdvancedConfigValue}
                droppedCount={getDroppedCount(currentSequenceItem.id) || 0}
                onShowAll={onShowAllHeader}
                getHttpParams={getHttpParams}
                onPluginDebugger={onPluginDebugger}
                isConcurrency={isConcurrency}
                onMatchSubmit={onSingleMatchSubmit}
                onOpenMatcherDrawer={() => {
                  setVisibleDrawer(true)
                  setActiveType('matchers')
                }}
              />
              <SequenceResponse
                ref={sequenceResponseRef}
                requestInfo={currentSelectRequest}
                responseInfo={currentSelectResponse}
                loading={loading}
                extractedMap={extractedMap.get(currentSequenceItem.id) || emptyMap}
                hotPatchCode={hotPatchCodeRef.current}
                hotPatchCodeWithParamGetter={hotPatchCodeWithParamGetterRef.current}
                setHotPatchCode={setHotPatchCode}
                setHotPatchCodeWithParamGetter={setHotPatchCodeWithParamGetter}
                onShowAll={onShowAll}
                onDebug={onDebugSequenceResponse}
                matcherValue={matcherAndExtractionValue.matcher}
                extractorValue={matcherAndExtractionValue.extractor}
                showMatcherAndExtraction={showMatcherAndExtraction}
                setShowMatcherAndExtraction={setShowMatcherAndExtraction}
                onSaveMatcherAndExtractionDrawer={onSaveMatcherAndExtractionDrawer}
                activeType={activeType}
                activeKey={activeKey}
                defActiveKeyAndOrder={defActiveKeyAndOrder}
                webFuzzerNewEditorRef={webFuzzerNewEditorRef}
                inViewport={inViewport === true}
                isConcurrency={isConcurrency}
                onMatchSubmit={onSingleMatchSubmit}
                onOpenMatcherDrawer={() => {
                  setVisibleDrawer(true)
                  setActiveType('matchers')
                }}
                hasExtractorRules={hasExtractorRules}
              />
            </>
          ) : (
            <YakitEmpty
              title={t(
                isConcurrency
                  ? 'FuzzerConcurrency.select_webfuzzer_with_concurrency_tip'
                  : 'FuzzerSequence.select_webfuzzer_with_sequence_tip',
              )}
            />
          )}
        </div>
      </div>
      <React.Suspense fallback={<>loading...</>}>
        <ResponseCard
          showAllResponse={showAllResponse}
          responseMap={responseMap}
          setShowAllResponse={() => setShowAllResponse(false)}
        ></ResponseCard>
        <PluginDebugDrawer
          getContainer={fuzzerSequenceRef.current}
          route={YakitRoute.HTTPFuzzer}
          defaultCode={pluginDebugCode}
          visible={visiblePluginDrawer}
          setVisible={setVisiblePluginDrawer}
        />
      </React.Suspense>
      <MatcherAndExtractionDrawer
        visibleDrawer={visibleDrawer}
        defActiveType={activeType}
        setDefActiveType={setActiveType}
        httpResponse={matcherAndExtractionHttpResponse}
        httpRequest={matcherAndExtractionHttpRequest}
        isHttps={matcherAndExtractionIsHttps}
        defActiveKey={activeKey}
        matcherValue={matcherAndExtractionValue.matcher}
        extractorValue={matcherAndExtractionValue.extractor}
        onClose={onCloseMatcherAndExtractionDrawer}
        onSave={onSaveMatcherAndExtractionDrawer}
        defActiveKeyAndOrder={defActiveKeyAndOrder}
        hasApplyBtn={!!getAllConcurrencyResponse().successCount}
      />
      {renderHistoryAnalysis()}
    </>
  )
})

export default FuzzerSequence

// Ant Design 默认把浮层挂在 body 下，会绕过工作区的 inert 编辑锁。
const sequencePopupContainer = (trigger: HTMLElement) =>
  trigger.closest<HTMLElement>('[data-web-fuzzer-workspace]') ?? document.body

const SequenceItem: React.FC<SequenceItemProps> = React.memo((props) => {
  const {
    item,
    pageNodeList,
    index,
    isDragging,
    disabled,
    errorIndex,
    isSelect,
    onUpdateItemPage,
    onUpdateItem,
    onApplyOtherNodes,
    onRemove,
    onSelect,
    onShowSetting,
    isShowSetting,
  } = props
  const { t, i18nRefresh } = useI18nNamespaces(['webFuzzer'])
  const [selectVisible, setSelectVisible] = useState<boolean>(false)
  const [visible, setVisible] = useState<boolean>(false)
  const [editNameVisible, setEditNameVisible] = useState<boolean>(false)
  const [name, setName] = useState<string>(item.name)
  const pendingName = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (pendingName.current === undefined) setName(item.name)
  }, [item.name])
  const saveName = useMemoizedFn(() => {
    const value = pendingName.current
    if (value === undefined) return
    if (!value.trim() || value.length > 20) {
      throw new Error(t(value.trim() ? 'SequenceItem.max_20_characters' : 'SequenceItem.name_cannot_be_empty'))
    }
    pendingName.current = undefined
    if (value !== item.name) onUpdateItem({ ...item, name: value })
  })
  // 关闭弹窗时必须清掉未通过校验的草稿，否则会挡住后续快照同步的 item.name，并在下次 prepare 时再次抛错。
  const onEditNameOpenChange = useMemoizedFn((open: boolean) => {
    if (!open && pendingName.current !== undefined) {
      try {
        saveName()
      } catch {
        pendingName.current = undefined
        setName(item.name)
      }
    }
    setEditNameVisible(open)
  })
  useEffect(() => {
    if (editNameVisible) return registerWorkspaceEditor(saveName)
  }, [editNameVisible, saveName])

  const selectRef = useRef(null)
  const isHovering = useHover(selectRef)

  const options = useCreation(() => {
    return pageNodeList.map((ele) => ({
      value: ele.pageId,
      label: ele.pageName,
    }))
  }, [pageNodeList])
  const tipText = useMemo(() => {
    const tArr: string[] = []
    if (item?.inheritVariables) tArr.push(t('SequenceItem.variable'))
    if (item?.inheritCookies) tArr.push('Cookie')
    return tArr.join('  ,  ')
  }, [item?.inheritVariables, item?.inheritCookies, i18nRefresh])
  const onSelectSubMenuById = useMemoizedFn((pageId: string) => {
    emiter.emit('switchSubMenuItem', JSON.stringify({ pageId }))
  })
  const isActive = useCreation(() => {
    return isShowSetting && isSelect
  }, [isShowSetting, isSelect])

  const selectValue = useMemo(
    () => ({
      value: item.pageId,
      label: item.pageName,
    }),
    [item.pageId, item.pageName],
  )

  return (
    <>
      {index > 0 && (
        <div
          className={styles['fuzzer-sequence-list-item-footer']}
          style={{
            opacity: isDragging ? 0 : 1,
          }}
        >
          <div
            className={classNames(styles['fuzzer-sequence-list-item-footer-line'], {
              [styles['fuzzer-sequence-list-item-footer-line-primary']]: item?.inheritVariables || item?.inheritCookies,
            })}
          >
            <InheritLineIcon className={styles['inherit-line-symbol']} />
          </div>
          {(item?.inheritVariables || item?.inheritCookies) && (
            <>
              <div className={styles['fuzzer-sequence-list-item-footer-tag']}>{tipText}</div>
              <InheritArrowIcon className={styles['inherit-arrow-symbol']} />
            </>
          )}
        </div>
      )}
      <div
        className={styles['fuzzer-sequence-list-item-body']}
        onClick={() => {
          if (disabled) return
          onSelect(item)
        }}
      >
        <div
          className={classNames(styles['fuzzer-sequence-list-item'], {
            [styles['fuzzer-sequence-list-item-hover']]: visible,
            [styles['fuzzer-sequence-list-item-hover-none']]: disabled || isHovering,
            [styles['fuzzer-sequence-list-item-disabled']]: disabled,
            [styles['fuzzer-sequence-list-item-isDragging']]: isDragging,
            [styles['fuzzer-sequence-list-item-isSelect']]: isSelect,
            [styles['fuzzer-sequence-list-item-errorIndex']]: errorIndex === index,
          })}
        >
          <div className={styles['fuzzer-sequence-list-item-heard']}>
            <div className={styles['fuzzer-sequence-list-item-heard-title']}>
              <DragSortSolid
                className={classNames(styles['drag-sort-icon'], {
                  [styles['drag-sort-disabled-icon']]: disabled,
                })}
                color="currentColor"
              />
              <Tooltip title={item.name}>
                <span className="content-ellipsis" data-sequence-step-id={item.id}>
                  {item.name}
                </span>
              </Tooltip>
              <YakitPopover
                getPopupContainer={sequencePopupContainer}
                classNames={{ root: styles['edit-name-popover'] }}
                content={
                  <div
                    className={styles['edit-name-popover-content']}
                    onClick={(e) => {
                      e.stopPropagation()
                    }}
                  >
                    <div style={{ color: 'var(--Colors-Use-Neutral-Text-1-Title)' }}>{t('SequenceItem.edit_name')}</div>
                    <YakitInput
                      data-testid="web-fuzzer-sequence-name"
                      value={name}
                      showCount
                      maxLength={20}
                      onChange={(e) => {
                        const { value } = e.target
                        pendingName.current = value
                        setName(value)
                      }}
                      onBlur={() => {
                        try {
                          saveName()
                        } catch (error) {
                          yakitNotify('error', error instanceof Error ? error.message : String(error))
                        }
                      }}
                    />
                  </div>
                }
                placement="top"
                trigger={['click']}
                open={editNameVisible}
                onOpenChange={onEditNameOpenChange}
              >
                <YakitButton
                  icon={<PencilAltOutlined color="currentColor" />}
                  isActive={editNameVisible}
                  type="text2"
                  disabled={disabled}
                  onClick={(e) => {
                    e.stopPropagation()
                  }}
                />
              </YakitPopover>
            </div>
            <div className={styles['fuzzer-sequence-list-item-heard-extra']}>
              <YakitButton
                icon={<TrashOutlined color="currentColor" />}
                type="text2"
                onClick={(e) => {
                  e.stopPropagation()
                  onRemove(item)
                }}
                disabled={disabled}
              />
              <Divider type="vertical" style={{ margin: 0 }} />
              <YakitButton
                icon={<CogOutlined color="currentColor" />}
                type="text2"
                isActive={isActive}
                onClick={(e) => {
                  e.stopPropagation()
                  onShowSetting(item)
                }}
                disabled={disabled}
              />

              {index > 0 && (
                <>
                  <Divider type="vertical" style={{ margin: 0 }} />
                  <YakitPopover
                    title={
                      <div className={styles['cog-popover-heard']}>
                        <span className={styles['cog-popover-heard-title']}>
                          {t('SequenceItem.node_configuration')}
                        </span>
                        <span
                          className={styles['cog-popover-heard-extra']}
                          onClick={(e) => {
                            e.stopPropagation()
                            onApplyOtherNodes({
                              inheritVariables: item.inheritVariables,
                              inheritCookies: item.inheritCookies,
                            })
                          }}
                        >
                          {t('SequenceItem.apply_to_other_nodes')}
                        </span>
                      </div>
                    }
                    content={
                      <div className={styles['cog-popover-content']}>
                        <LabelNodeItem
                          label={t('SequenceItem.inherit_variables')}
                          labelClassName={styles['cog-popover-content-item']}
                        >
                          <YakitSwitch
                            checked={item.inheritVariables}
                            onChange={(checked) => onUpdateItem({ ...item, inheritVariables: checked })}
                          />
                        </LabelNodeItem>
                        <LabelNodeItem
                          label={t('SequenceItem.inherit_cookie')}
                          labelClassName={styles['cog-popover-content-item']}
                        >
                          <YakitSwitch
                            checked={item.inheritCookies}
                            onChange={(checked) => onUpdateItem({ ...item, inheritCookies: checked })}
                          />
                        </LabelNodeItem>
                      </div>
                    }
                    open={visible}
                    onOpenChange={(v) => {
                      if (disabled) return
                      if (!item.pageId) return
                      setVisible(v)
                    }}
                    getPopupContainer={sequencePopupContainer}
                    classNames={{ root: styles['cog-popover'] }}
                  >
                    <YakitButton
                      icon={<SwitchConfigurationSolid color="currentColor" />}
                      type="text2"
                      disabled={disabled}
                      onClick={(e) => {
                        e.stopPropagation()
                      }}
                    />
                  </YakitPopover>
                </>
              )}
              <Divider type="vertical" style={{ margin: 0 }} />
              <Tooltip title={t('SequenceItem.go_to_fuzzer_configuration')}>
                <YakitButton
                  icon={<ArrowCircleRightOutlined color="currentColor" />}
                  type="text2"
                  disabled={disabled}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (disabled) return
                    if (!item.pageId) {
                      yakitNotify('error', t('SequenceItem.please_select_page'))
                    } else {
                      onSelectSubMenuById(item.pageId)
                    }
                  }}
                />
              </Tooltip>
            </div>
          </div>
          <div
            ref={selectRef}
            onClick={(e) => {
              e.stopPropagation()
            }}
          >
            <YakitSelect
              value={selectValue}
              labelInValue
              options={options}
              onChange={(v) => {
                onUpdateItemPage({ ...item, pageId: v.value, pageName: v.label })
              }}
              getPopupContainer={(dom) => dom}
              disabled={disabled}
              onOpenChange={(v) => {
                setSelectVisible(v)
              }}
              open={selectVisible && !isDragging}
            />
          </div>
        </div>
      </div>
    </>
  )
})

const SequenceResponseHeard: React.FC<SequenceResponseHeardProps> = React.memo((props) => {
  const {
    advancedConfigValue,
    droppedCount,
    responseInfo,
    disabled,
    onShowAll,
    currentSequenceItemName,
    currentSequenceItemPageName,
    setAdvancedConfigValue,
    getHttpParams,
    onPluginDebugger,
    isConcurrency,
  } = props
  const { t, i18n } = useI18nNamespaces(['webFuzzer'])
  const { globalEnabledTemplateName, onDisableGlobalHotPatch } = useGlobalHotPatchTag()
  const {
    onlyOneResponse: httpResponse,
    successCount,
    failedCount,
  } = responseInfo || {
    id: '0',
    onlyOneResponse: { ...emptyFuzzer },
    successFuzzer: [],
    failedFuzzer: [],
    successCount: 0,
    failedCount: 0,
  }
  const cachedTotal: number = useCreation(() => {
    return failedCount + successCount
  }, [failedCount, successCount])
  const onlyOneResponse: boolean = useCreation(() => {
    return cachedTotal === 1
  }, [cachedTotal])
  const hotPatchEnabled = !(advancedConfigValue?.disableHotPatch ?? defaultAdvancedConfigValue.disableHotPatch)
  const onChangeHotPatchEnabled = useMemoizedFn((enabled: boolean) => {
    setAdvancedConfigValue({
      ...(advancedConfigValue || defaultAdvancedConfigValue),
      disableHotPatch: !enabled,
    })
  })
  const renderHotPatchTag = useMemo(
    () => (
      <div>
        {globalEnabledTemplateName && (
          <YakitTag className={styles['proxy-text']} closable onClose={onDisableGlobalHotPatch}>
            <Tooltip title={globalEnabledTemplateName}>
              {t('GlobalHotPatch.Global_hot_template')}
              {t('GlobalHotPatch.started')}
            </Tooltip>
          </YakitTag>
        )}
        {globalEnabledTemplateName && hotPatchEnabled ? ' -> ' : ''}
        {hotPatchEnabled ? (
          <YakitTag className={styles['proxy-text']} closable onClose={() => onChangeHotPatchEnabled(false)}>
            {`${t('HTTPFuzzerPage.hotReload')}${t('GlobalHotPatch.started')}`}
          </YakitTag>
        ) : null}
      </div>
    ),
    [globalEnabledTemplateName, hotPatchEnabled, onChangeHotPatchEnabled, onDisableGlobalHotPatch, t],
  )

  // 跳转插件调试页面
  const handleSkipPluginDebuggerPage = async (tempType: 'path' | 'raw') => {
    const requests = getHttpParams()
    if (!requests.length) return
    const params = {
      Requests: { Requests: Array.isArray(requests) ? requests : [getHttpParams()] },
      TemplateType: tempType,
    }
    try {
      const { Status, YamlContent } = await ipcRenderer.invoke('ExportHTTPFuzzerTaskToYaml', params)
      if (Status.Ok) {
        onPluginDebugger(YamlContent)
      } else {
        throw new Error(Status.Reason)
      }
    } catch (error) {
      yakitFailed(error + '')
    }
  }

  return (
    <div className={styles['sequence-response-heard']}>
      <div className={styles['sequence-response-heard-left']}>
        {isConcurrency ? (
          <span className={styles['sequence-response-heard-left-title']}>{currentSequenceItemPageName}</span>
        ) : (
          <span>
            <span className={styles['sequence-response-heard-left-title']}>{currentSequenceItemName || ''}</span>
            <span className={styles['sequence-response-heard-left-subTitle']}>{currentSequenceItemPageName || ''}</span>
          </span>
        )}
        <FuzzerExtraShow
          droppedCount={droppedCount}
          advancedConfigValue={advancedConfigValue || defaultAdvancedConfigValue}
          setAdvancedConfigValue={setAdvancedConfigValue}
          onlyOneResponse={onlyOneResponse}
          httpResponse={httpResponse}
        />
        {renderHotPatchTag}
      </div>
      <div style={{ display: 'flex' }}>
        {isConcurrency ? (
          <Divider type="vertical" style={{ margin: 8, visibility: 'hidden' }} />
        ) : (
          <>
            <ShareImportExportData
              module="fuzzer"
              supportShare={false}
              supportImport={true}
              getFuzzerRequestParams={getHttpParams}
            />
            <Divider type="vertical" style={{ margin: 8 }} />
            <YakitDropdownMenu
              menu={{
                data: [
                  { key: 'pathTemplate', label: t('SequenceResponseHeard.generatePathTemplate') },
                  { key: 'rawTemplate', label: t('SequenceResponseHeard.generateRawTemplate') },
                ],
                onClick: ({ key }) => {
                  switch (key) {
                    case 'pathTemplate':
                      handleSkipPluginDebuggerPage('path')
                      break
                    case 'rawTemplate':
                      handleSkipPluginDebuggerPage('raw')
                      break
                    default:
                      break
                  }
                },
              }}
              dropdown={{
                trigger: ['click'],
                placement: 'bottom',
              }}
            >
              <YakitButton type="primary" icon={<CodeOutlined color="currentColor" />}>
                {t('SequenceResponseHeard.generateYamlTemplate')}
              </YakitButton>
            </YakitDropdownMenu>
          </>
        )}
        <YakitButton type="primary" disabled={disabled} onClick={() => onShowAll()} style={{ marginLeft: 8 }}>
          {t('SequenceResponseHeard.show_all_responses')}
        </YakitButton>
      </div>
    </div>
  )
})

const SequenceResponse: React.FC<SequenceResponseProps> = React.memo(
  React.forwardRef((props, ref) => {
    const {
      requestInfo,
      responseInfo,
      loading,
      extractedMap,
      hotPatchCode,
      setHotPatchCode,
      hotPatchCodeWithParamGetter,
      setHotPatchCodeWithParamGetter,
      onShowAll,
      onDebug,
      matcherValue,
      extractorValue,
      onSaveMatcherAndExtractionDrawer,
      activeKey,
      activeType,
      defActiveKeyAndOrder,
      webFuzzerNewEditorRef,
      inViewport,
      isConcurrency,
      onMatchSubmit,
      onOpenMatcherDrawer,
      hasExtractorRules,
    } = props
    const { t, i18nRefresh } = useI18nNamespaces(['webFuzzer', 'yakitUi', 'yakitRoute'])
    const {
      id: responseInfoId,
      onlyOneResponse: httpResponse,
      successFuzzer,
      failedFuzzer,
      successCount,
      failedCount,
      fuzzerTableMaxData,
      fuzzerResChartData,
    } = responseInfo || {
      id: '0',
      onlyOneResponse: { ...emptyFuzzer },
      successFuzzer: [],
      failedFuzzer: [],
      successCount: 0,
      failedCount: 0,
      fuzzerTableMaxData: DefFuzzerTableMaxData,
      fuzzerResChartData: [],
    }
    const { request, advancedConfigValue, pageId } = requestInfo || {
      request: '',
      advancedConfigValue: { ...defaultAdvancedConfigValue },
      pageId: '',
    }
    const [showSuccess, setShowSuccess] = useState<FuzzerShowSuccess>('true')
    const [query, setQuery] = useState<HTTPFuzzerPageTableQuery>()
    const [defaultResponseSearch, setDefaultResponseSearch] = useState<string>('')
    const [isRefresh, setIsRefresh] = useState<boolean>(false)

    const [refreshTrigger, setRefreshTrigger] = useState<boolean>(false)
    const [hotPatchTempLocal, setHotPatchTempLocal] = useState<HotPatchTempItem[]>(cloneDeep(HotPatchTempDefault))

    const [showExtra, setShowExtra] = useState<boolean>(false) // Response中显示payload和提取内容
    const [showResponseInfoSecondEditor, setShowResponseInfoSecondEditor] = useState<boolean>(true)
    const globalBinaryEnabled = useBinaryDisplayEnabled()
    const binaryEditorFold = editorFoldBinaryFuzztag(
      globalBinaryEnabled,
      advancedConfigValue.fuzzTagMode !== 'close',
      true,
    )

    // 匹配器和提取器相关
    const [showMatcherAndExtraction, setShowMatcherAndExtraction] = useControllableValue<boolean>(props, {
      defaultValuePropName: 'showMatcherAndExtraction',
      valuePropName: 'showMatcherAndExtraction',
      trigger: 'setShowMatcherAndExtraction',
    })

    // first Node
    const firstNodeRef = useRef(null)
    const firstNodeSize = useSize(firstNodeRef)

    const secondNodeRef = useRef(null)
    const secondNodeSize = useSize(secondNodeRef)

    const [onlyOneResEditor, setOnlyOneResEditor] = useState<IMonacoEditor>()
    const onlyOneResSelectionByteCount = useSelectionByteCount(onlyOneResEditor, 500)

    const successTableRef = useRef<any>()
    const requestHttpRef = useRef<string>(request)

    const cachedTotal: number = useCreation(() => {
      return failedCount + successCount
    }, [failedCount, successCount])
    const onlyOneResponse: boolean = useCreation(() => {
      return cachedTotal === 1
    }, [cachedTotal])
    const sequenceStoredRaw = useFuzzerResponseRaw(
      onlyOneResponse ? httpResponse?.UUID : undefined,
      httpResponse?.RawVersion,
      inViewport,
      httpResponse?.RawScope,
    )
    const sequenceResponsePacket = httpResponse?.ResponseRaw?.byteLength ? httpResponse.ResponseRaw : sequenceStoredRaw

    const {
      queryPagesDataById,
      updatePagesDataCacheById,
      requestHeadersHidden,
      responseHeadersHidden,
      previewRequestHeadersHidden,
      previewResponseHeadersHidden,
    } = usePageInfo((s) => {
      const info = pageId
        ? s.queryPagesDataById(YakitRoute.HTTPFuzzer, pageId)?.pageParamsInfo.webFuzzerPageInfo
        : undefined
      return {
        queryPagesDataById: s.queryPagesDataById,
        updatePagesDataCacheById: s.updatePagesDataCacheById,
        requestHeadersHidden: info?.requestHeadersHidden ?? false,
        responseHeadersHidden: info?.responseHeadersHidden ?? false,
        previewRequestHeadersHidden: info?.previewRequestHeadersHidden ?? false,
        previewResponseHeadersHidden: info?.previewResponseHeadersHidden ?? false,
      }
    }, shallow)
    // 头部隐藏状态跟随序列页签，直接读写底层页面缓存，避免切换页签时沿用上一个页签的状态。
    const writeHeaderHidden = useMemoizedFn((role: 'request' | 'response', hidden: boolean, preview: boolean) => {
      if (!pageId) return
      const field = preview
        ? role === 'request'
          ? 'previewRequestHeadersHidden'
          : 'previewResponseHeadersHidden'
        : role === 'request'
          ? 'requestHeadersHidden'
          : 'responseHeadersHidden'
      patchPageHeaderVisibility(pageId, field, hidden, queryPagesDataById, updatePagesDataCacheById)
    })
    const setHeaderHidden = useMemoizedFn((role: 'request' | 'response', hidden: boolean) =>
      writeHeaderHidden(role, hidden, false),
    )
    const setPreviewHeaderHidden = useMemoizedFn((role: 'request' | 'response', hidden: boolean) =>
      writeHeaderHidden(role, hidden, true),
    )
    useImperativeHandle(
      ref,
      () => ({
        validate: onValidateMatcherAndExtraction,
      }),
      [],
    )

    const responseViewerRef = useRef<MatcherAndExtractionRefProps>({
      validate: () => new Promise(() => {}),
    })
    const onValidateMatcherAndExtraction = useMemoizedFn(() => {
      return new Promise((resolve: (val: boolean) => void, reject) => {
        try {
          if (showMatcherAndExtraction && responseViewerRef.current) {
            responseViewerRef.current
              .validate()
              .then((data: MatcherAndExtractionValueProps) => {
                onSaveMatcherAndExtractionDrawer(data.matcher, data.extractor)
                resolve(true)
              })
              .catch(reject)
          } else {
            resolve(true)
          }
        } catch (error) {
          reject(false)
          yakitNotify('error', `${t('SequenceResponse.matcher_extractor_validation_failed')}${error}`)
        }
      })
    })
    useEffect(() => {
      getRemoteValue(HTTP_PACKET_EDITOR_Response_Info)
        .then((data) => {
          setShowResponseInfoSecondEditor(data === 'false' ? false : true)
        })
        .catch(() => {
          setShowResponseInfoSecondEditor(true)
        })
    }, [])

    useEffect(() => {
      if (!pageId) return
      requestHttpRef.current = request
      setRefreshTrigger(!refreshTrigger)
    }, [pageId, request])

    useUpdateEffect(() => {
      if (successTableRef.current) {
        successTableRef.current.setCurrentSelectItem(undefined)
        successTableRef.current.setFirstFull(true)
      }
      setIsRefresh(!isRefresh)
      setQuery({})
    }, [responseInfoId])

    const onSetRequestHttp = useMemoizedFn((i: string) => {
      requestHttpRef.current = i
      onUpdatePageInfo.run(i, pageId || '')
    })
    const onUpdatePageInfo = useDebounceFn(
      (value: string, pId: string) => {
        if (!pId) return
        const currentItem: PageNodeItemProps | undefined = queryPagesDataById(YakitRoute.HTTPFuzzer, pId)
        if (!currentItem) return
        if (currentItem.pageParamsInfo.webFuzzerPageInfo) {
          if (value === currentItem.pageParamsInfo.webFuzzerPageInfo.request) return
          const newCurrentItem: PageNodeItemProps = {
            ...currentItem,
            pageParamsInfo: {
              webFuzzerPageInfo: {
                ...currentItem.pageParamsInfo.webFuzzerPageInfo,
                request: value,
              },
            },
          }
          updatePagesDataCacheById(YakitRoute.HTTPFuzzer, { ...newCurrentItem })
        }
      },
      { wait: 200, leading: true },
    )
    const refreshRequest = useMemoizedFn(() => {
      if (!pageId) return
      const info = queryPagesDataById(YakitRoute.HTTPFuzzer, pageId)?.pageParamsInfo.webFuzzerPageInfo
      if (!info) return
      requestHttpRef.current = info.request
      setRefreshTrigger(!refreshTrigger)
    })
    useSequenceEditor(pageId, onUpdatePageInfo, refreshRequest)

    const [firstFull, setFirstFull] = useState<boolean>(false)
    const [secondFull, setSecondFull] = useState<boolean>(false)
    const ResizeBoxProps = useCreation(() => {
      const p = {
        firstRatio: '50%',
        secondRatio: '50%',
      }
      if (secondFull) {
        p.firstRatio = '0%'
      }
      if (firstFull) {
        p.secondRatio = '0%'
        p.firstRatio = '100%'
      }
      return p
    }, [firstFull, secondFull])

    const [hex, setHex] = useState<boolean>(false)
    const [privacy, setPrivacy] = useState(false)
    const firstNodeExtra = (headerVisibilityToggle?: React.ReactNode) => (
      <>
        {+(firstNodeSize?.width || 0) < 350 ? (
          <YakitPopover
            getPopupContainer={sequencePopupContainer}
            trigger={'click'}
            content={
              <>
                <div>
                  {t('YakitButton.privacy_mode')}&nbsp;
                  <YakitSwitch checked={privacy} onChange={setPrivacy} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  HEX
                  <YakitSwitch checked={hex} onChange={setHex} />
                </div>
              </>
            }
          >
            <DotsVerticalOutlined className={styles['resize-card-icon']} color="currentColor" />
          </YakitPopover>
        ) : (
          <>
            <YakitCheckableTag checked={privacy} onChange={setPrivacy}>
              {t('YakitButton.privacy_mode')}
            </YakitCheckableTag>
            <YakitCheckableTag checked={hex} onChange={setHex}>
              HEX
            </YakitCheckableTag>
          </>
        )}
        {headerVisibilityToggle}
        <YakitButton
          size="small"
          type="primary"
          onClick={async () => {
            if (!requestHttpRef.current) return
            const beautifyValue = await prettifyPacketCode(requestHttpRef.current)
            onSetRequestHttp(Uint8ArrayToString(beautifyValue as Uint8Array, 'utf8'))
            setRefreshTrigger(!refreshTrigger)
          }}
          style={{ marginRight: 8 }}
        >
          {t('YakitButton.beautify')}
        </YakitButton>
        <div className={styles['hot-patch-trigger']}>
          <YakitButton
            size="small"
            type="primary"
            className={styles['hot-patch-trigger-main']}
            onClick={() => {
              hotPatchTrigger()
            }}
          >
            {t('SequenceResponse.hotReload')}
          </YakitButton>
          <HotCodeTemplate
            type="fuzzer"
            hotPatchTempLocal={hotPatchTempLocal}
            onSetHotPatchTempLocal={setHotPatchTempLocal}
            onClickHotCode={(temp, tempName) => {
              setHotPatchCode(temp)
              emiter.emit('onSelectFuzzerHotPatchTemplate', JSON.stringify({ pageId, templateName: tempName || '' }))
              hotPatchTrigger()
            }}
            triggerNode={
              <YakitButton
                size="small"
                type="primary"
                className={styles['hot-patch-trigger-dropdown']}
                icon={<ChevronDownOutlined color="currentColor" />}
              />
            }
          />
        </div>
        <div className={styles['resize-card-icon']} onClick={() => setFirstFull(!firstFull)}>
          {firstFull ? <ArrowsRetractIcon /> : <ArrowsExpandIcon />}
        </div>
      </>
    )

    const secondNodeTitle = () => (
      <>
        <SecondNodeTitle
          cachedTotal={cachedTotal}
          onlyOneResponse={onlyOneResponse}
          rsp={httpResponse}
          successFuzzerLength={successCount}
          failedFuzzerLength={failedCount}
          showSuccess={showSuccess}
          setShowSuccess={(v) => {
            setShowSuccess(v)
            setQuery({})
          }}
          showConcurrentAndLoad={true}
          selectionByteCount={onlyOneResSelectionByteCount}
        />
      </>
    )

    const secondNodeExtra = () => (
      <>
        <SecondNodeExtra
          onlyOneResponse={onlyOneResponse}
          isHttps={advancedConfigValue.isHttps}
          request={requestHttpRef.current}
          cachedTotal={cachedTotal}
          rsp={httpResponse}
          onCommitSearch={setDefaultResponseSearch}
          getSuccessResponses={() => successFuzzer}
          failedCount={failedFuzzer.length}
          secondNodeSize={secondNodeSize}
          query={query}
          setQuery={(q) => {
            setQuery({ ...q })
          }}
          sendPayloadsType="fuzzerSequence"
          setShowExtra={setShowExtra}
          showResponseInfoSecondEditor={showResponseInfoSecondEditor}
          setShowResponseInfoSecondEditor={setShowResponseInfoSecondEditor}
          onShowAll={onShowAll}
          matchSubmit={() => {
            const currentItem = queryPagesDataById(YakitRoute.HTTPFuzzer, pageId)
            if (!currentItem?.pageParamsInfo) return
            const { webFuzzerPageInfo } = currentItem?.pageParamsInfo ?? {}
            const { advancedConfigValue } = webFuzzerPageInfo ?? {}
            if (advancedConfigValue?.matchers?.length || advancedConfigValue?.extractors?.length) {
              onMatchSubmit?.()
            } else {
              onOpenMatcherDrawer?.()
            }
          }}
          // isShowMatch // TODO: 隐藏匹配/提取按钮
        />
        <div className={styles['resize-card-icon']} onClick={() => setSecondFull(!secondFull)}>
          {secondFull ? <ArrowsRetractIcon /> : <ArrowsExpandIcon />}
        </div>
      </>
    )

    const hotPatchTrigger = useMemoizedFn(() => {
      if (!pageId) return
      emiter.emit('switchSubMenuItem', JSON.stringify({ pageId }))
      setTimeout(() => {
        emiter.emit('sequenceOrCodeSendSwitchTypeToFuzzer', JSON.stringify({ type: 'hot-patch' }))
      }, 100)
    })

    const moreLimtAlertMsg = useMemo(
      () => (
        <div style={{ fontSize: 12 }}>
          {t('HTTPFuzzerPage.response_overflow', { maxData: fuzzerTableMaxData })}
          <YakitButton type="text" onClick={onShowAll} style={{ padding: 0 }}>
            {t('HTTPFuzzerPage.trafficAnalysis')}
          </YakitButton>
          {t('HTTPFuzzerPage.view_all_suffix')}
        </div>
      ),
      [fuzzerTableMaxData, i18nRefresh],
    )
    const noMoreLimtAlertMsg = useMemo(
      () => (
        <div style={{ fontSize: 12 }}>
          {t('HTTPFuzzerPage.advanced_filter_suggestion')}
          <YakitButton type="text" onClick={onShowAll} style={{ padding: 0 }}>
            {t('YakitRoute.historyAnalyzer')}
          </YakitButton>
          {t('HTTPFuzzerPage.performAction')}
        </div>
      ),
      [i18nRefresh],
    )

    return (
      <>
        <YakitResizeBox
          firstMinSize={380}
          secondMinSize={480}
          isShowDefaultLineStyle={false}
          style={{ overflow: 'hidden' }}
          lineStyle={{ display: firstFull || secondFull ? 'none' : '' }}
          secondNodeStyle={{ padding: firstFull ? 0 : undefined, display: firstFull ? 'none' : '' }}
          firstNodeStyle={{ padding: secondFull ? 0 : undefined, display: secondFull ? 'none' : '' }}
          {...ResizeBoxProps}
          firstNode={
            <div ref={firstNodeRef} style={{ height: '100%', overflow: 'hidden' }}>
              <WebFuzzerNewEditor
                ref={webFuzzerNewEditorRef}
                refreshTrigger={refreshTrigger}
                request={requestHttpRef.current}
                requestHeadersHidden={requestHeadersHidden}
                onRequestHeadersHiddenChange={(hidden) => setHeaderHidden('request', hidden)}
                setRequest={(i) => onSetRequestHttp(i)}
                isHttps={advancedConfigValue.isHttps}
                hotPatchCode={hotPatchCode}
                hotPatchCodeWithParamGetter={hotPatchCodeWithParamGetter}
                setHotPatchCode={setHotPatchCode}
                setHotPatchCodeWithParamGetter={setHotPatchCodeWithParamGetter}
                firstNodeExtra={firstNodeExtra}
                pageId={pageId}
                oneResponseValue={
                  onlyOneResponse
                    ? {
                        originValue: Uint8ArrayToString(sequenceResponsePacket),
                        originalPackage: sequenceResponsePacket,
                      }
                    : undefined
                }
                hex={hex}
                privacy={privacy}
                foldBinaryFuzztag={binaryEditorFold}
                binaryFoldThreshold={32}
              />
            </div>
          }
          secondNode={
            <div ref={secondNodeRef} style={{ height: '100%', overflow: 'hidden' }}>
              {onlyOneResponse ? (
                <ResponseViewer
                  ref={responseViewerRef}
                  inViewport={inViewport}
                  fuzzerResponse={httpResponse}
                  defaultResponseSearch={defaultResponseSearch}
                  request={requestHttpRef.current}
                  responseHeadersHidden={responseHeadersHidden}
                  onResponseHeadersHiddenChange={(hidden) => setHeaderHidden('response', hidden)}
                  isHttps={advancedConfigValue.isHttps}
                  webFuzzerValue={Uint8ArrayToString(sequenceResponsePacket)}
                  showMatcherAndExtraction={showMatcherAndExtraction}
                  setShowMatcherAndExtraction={setShowMatcherAndExtraction}
                  matcherValue={matcherValue}
                  extractorValue={extractorValue}
                  defActiveKey={activeKey}
                  defActiveType={activeType}
                  defActiveKeyAndOrder={defActiveKeyAndOrder}
                  onSaveMatcherAndExtraction={onSaveMatcherAndExtractionDrawer}
                  showExtra={showExtra}
                  setShowExtra={setShowExtra}
                  showResponseInfoSecondEditor={showResponseInfoSecondEditor}
                  setShowResponseInfoSecondEditor={setShowResponseInfoSecondEditor}
                  secondNodeTitle={secondNodeTitle}
                  secondNodeExtra={secondNodeExtra}
                  onSetOnlyOneResEditor={setOnlyOneResEditor}
                  foldBinaryFuzztag={binaryEditorFold}
                  binaryFoldThreshold={32}
                />
              ) : (
                <>
                  <div
                    className={classNames(styles['resize-card'], styles['resize-card-second'])}
                    style={{ display: firstFull ? 'none' : '' }}
                  >
                    <div className={classNames(styles['resize-card-heard'])}>
                      <div className={styles['resize-card-heard-title']}>{secondNodeTitle()}</div>
                      <div className={styles['resize-card-heard-extra']}></div>

                      {secondNodeExtra()}
                    </div>
                    {cachedTotal > 1 ? (
                      <>
                        {showSuccess === 'true' && (
                          <HTTPFuzzerPageTable
                            ref={successTableRef}
                            isRefresh={isRefresh}
                            success={true}
                            showHeaderVisibilityToggle
                            requestHeadersHidden={previewRequestHeadersHidden}
                            onRequestHeadersHiddenChange={(hidden) => setPreviewHeaderHidden('request', hidden)}
                            responseHeadersHidden={previewResponseHeadersHidden}
                            onResponseHeadersHiddenChange={(hidden) => setPreviewHeaderHidden('response', hidden)}
                            data={successFuzzer}
                            query={query}
                            setQuery={setQuery}
                            extractedMap={extractedMap}
                            isEnd={loading}
                            onDebug={onDebug}
                            moreLimtAlertMsg={moreLimtAlertMsg}
                            noMoreLimtAlertMsg={noMoreLimtAlertMsg}
                            fuzzerTableMaxData={fuzzerTableMaxData}
                            hasExtractorRules={hasExtractorRules}
                          />
                        )}
                        {showSuccess === 'false' && (
                          <HTTPFuzzerPageTable
                            isRefresh={isRefresh}
                            success={false}
                            showHeaderVisibilityToggle
                            requestHeadersHidden={previewRequestHeadersHidden}
                            onRequestHeadersHiddenChange={(hidden) => setPreviewHeaderHidden('request', hidden)}
                            responseHeadersHidden={previewResponseHeadersHidden}
                            onResponseHeadersHiddenChange={(hidden) => setPreviewHeaderHidden('response', hidden)}
                            data={failedFuzzer}
                            query={query}
                            setQuery={setQuery}
                            isEnd={loading}
                            extractedMap={extractedMap}
                          />
                        )}
                        {showSuccess === 'Concurrent/Load' && (
                          <div
                            style={{
                              height: '100%',
                              overflowY: 'auto',
                              overflowX: 'hidden',
                            }}
                          >
                            <FuzzerConcurrentLoad
                              inViewportCurrent={inViewport}
                              fuzzerResChartData={fuzzerResChartData}
                            />
                          </div>
                        )}
                      </>
                    ) : (
                      <Result
                        status={'warning'}
                        title={t(
                          isConcurrency
                            ? 'ConcurrencyResponse.view_after_executing_concurrency'
                            : 'SequenceResponse.view_after_executing_sequence',
                        )}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          }
        />
      </>
    )
  }),
)
