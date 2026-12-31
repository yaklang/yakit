import { registerWorkspaceEditor } from '@/store/webFuzzerHandoff'
import type { PreviewNetwork } from '../../utils/httpPreviewResources'
import React, {
  type CSSProperties,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  createRef,
} from 'react'
import { Form, Result, Space, Tooltip, Divider, Descriptions } from 'antd'
import {
  type IMonacoEditor,
  NewHTTPPacketEditor,
  HeaderVisibilitySwitch,
  HTTP_PACKET_EDITOR_Response_Info,
  type RenderTypeOptionVal,
} from '../../utils/editors'
import { showDrawer } from '../../utils/showModal'
import { monacoEditorWrite } from './fuzzerTemplates'
import type { QueryFuzzerLabelResponseProps, StringFuzzerRef } from './StringFuzzer'
import { randomString } from '../../utils/randomUtil'
import { failed, info, yakitFailed, yakitNotify, warn } from '../../utils/notification'
import {
  useControllableValue,
  useCreation,
  useDebounceFn,
  useGetState,
  useInViewport,
  useMap,
  useMemoizedFn,
  useSize,
  useUpdateEffect,
} from 'ahooks'
import { getRemoteValue, setRemoteValue } from '../../utils/kv'
import { getEditorViewCache, setEditorViewCache } from '../../utils/editorViewCache'
import { patchPageHeaderVisibility } from '../../utils/pageHeaderVisibility'
import type { HTTPFuzzerTaskDetail } from './HTTPFuzzerHistory'
import type { HotPatchTempItem } from './hotPatchShared'
import { exportHTTPFuzzerResponse, exportPayloadResponse, exportExtractedDataResponse } from './HTTPFuzzerPageExport'
import { StringToUint8Array, Uint8ArrayToString } from '../../utils/str'
import { PacketScanButton } from '@/pages/packetScanner/DefaultPacketScanGroup'
import { WebFuzzerAiTestMenu } from './components/WebFuzzerAiTestMenu/WebFuzzerAiTestMenu'
import type { WebFuzzerAiTestTemplate } from '@/defaultConstants/webFuzzerAiTestTemplates'
import styles from './HTTPFuzzerPage.module.scss'
import { ShareImportExportData } from './components/ShareImportExportData'
import { ChevronLeftIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ChevronLeftIcon'
import { ChevronRightIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ChevronRightIcon'
import { ChromeSvgIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ChromeSvgIcon'
import { ArrowsRetractIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ArrowsRetractIcon'
import { ArrowsExpandIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ArrowsExpandIcon'
import classNames from 'classnames'
import { type PaginationSchema, genDefaultPagination } from '../invoker/schema'
import { YakitCheckbox } from '@/components/yakitUI/YakitCheckbox/YakitCheckbox'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { YakitButton, type YakitButtonProp } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { YakitRadioButtons } from '@/components/yakitUI/YakitRadioButtons/YakitRadioButtons'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { FuzzTagSettingsButton } from './FuzzTagSettingsButton'
import type { Size } from 're-resizable'
import {
  BodyLengthInputNumber,
  DurationMsInputNumber,
  HTTPFuzzerPageTable,
  type HTTPFuzzerPageTableQuery,
} from './components/HTTPFuzzerPageTable/HTTPFuzzerPageTable'
import { useSubscribeClose } from '@/store/tabSubscribe'
import { monaco } from 'react-monaco-editor'
import type { OtherMenuListProps } from '@/components/yakitUI/YakitEditor/YakitEditorType'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import type {
  FuzzerParamItem,
  AdvancedConfigValueProps,
  FuzzTagMode,
  ShowResponseMatcherAndExtractionProps,
  FilterMode,
} from './HttpQueryAdvancedConfig/HttpQueryAdvancedConfigType'
import { showYakitModal } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import type {
  ExtractorValueProps,
  HTTPResponseExtractor,
  HTTPResponseMatcher,
  MatcherActiveKey,
  MatcherAndExtractionRefProps,
  MatcherAndExtractionValueProps,
  MatcherValueProps,
  MatchingAndExtraction,
} from './MatcherAndExtractionCard/MatcherAndExtractionCardType'
import type { HTTPHeader } from '../mitm/MITMContentReplacerHeaderOperator'
import { YakitResizeBox } from '@/components/yakitUI/YakitResizeBox/YakitResizeBox'
import _ from 'lodash'
import { YakitAntdProvider } from '@/theme/antdTheme'
import { createHTTPFuzzerRun } from './httpFuzzerRun'
import {
  fuzzerPageScope,
  fuzzerRawStore,
  fillFuzzerRaw,
  fillFuzzerRawList,
  saveFuzzerRaw,
  useFuzzerResponseRaw,
} from './fuzzerRawStore'
import { YakitRoute } from '@/enums/yakitRoute'
import { pinSubPageKeepAlive } from '@/utils/subPageKeepAlive'
import { FUZZER_LABEL_LIST_NUMBER } from './HTTPFuzzerEditorMenu'
import { BlastingAnimationAemonstration } from './AnimationAemonstration'
import { WebFuzzerNewEditor } from './WebFuzzerNewEditor/WebFuzzerNewEditor'
import {
  AnnotationOutlined,
  BeakerOutlined,
  PlusOutlined,
  XOutlined,
  CodeOutlined,
  PlugsOutlined,
  SearchOutlined,
  FilterOutlined,
  SwitchHorizontalOutlined,
  CogOutlined,
  DotsVerticalOutlined,
  WandOutlined,
  InformationCircleOutlined,
  ChevronDownOutlined,
  ExportOutlined,
  ClockOutlined,
  QuestionMarkCircleOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { OutlinePayloadIcon } from '@yakit-libs/yakit-ui-icons/oldicon/OutlinePayloadIcon'
import emiter from '@/utils/eventBus/eventBus'
import { createMcpWebFuzzerExecutionSlot } from './mcpWebFuzzerExecutionSlot'
import { HistoryAIReActChatProvider, useHistoryAIReActChat } from '@/components/historyAIReActChat'
import { AIInputInnerFeatureEnum, getFooterLeftTypesWithItem } from '@/pages/ai-agent/template/type'
import {
  applyHttpFuzzRequestChangeToWebFuzzerPage,
  registerWebFuzzerPageApplyRequestFromCard,
  registerWebFuzzerPageCasualReplaceReview,
  registerWebFuzzerPageGetIsHttps,
  registerWebFuzzerPageGetRequestString,
  registerWebFuzzerPageOnAIFuzzStatus,
  type WebFuzzerCasualReplaceReviewPayload,
} from './webFuzzerAiRequestApplyBridge'
import { AISourceEnum } from '@/pages/ai-re-act/hooks/grpcApi'
import { shallow } from 'zustand/shallow'
import {
  usePageInfo,
  type PageNodeItemProps,
  type WebFuzzerPageInfoProps,
  getFuzzerProcessedCacheData,
} from '@/store/pageInfo'
import { YakitCopyText } from '@/components/yakitUI/YakitCopyText/YakitCopyText'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import { openABSFileLocated, openExternalWebsite, openPacketNewWindow } from '@/utils/openWebsite'
import type { PayloadGroupNodeProps } from '../payloadManager/newPayload'
import { createRoot, type Root } from 'react-dom/client'
import { PauseSolid, PlaySolid, StopSolid } from '@yakit-libs/yakit-ui-icons/solid'
import { YakitEditor } from '@/components/yakitUI/YakitEditor/YakitEditor'
import { WebFuzzerCasualReplaceReviewOverlay } from '@/pages/fuzzer/WebFuzzerCasualReplaceReviewOverlay'
import { prettifyPacketCode } from '@/utils/prettifyPacket'
import type { WebFuzzerType } from './WebFuzzerPage/WebFuzzerPageType'
import { syncFuzzerSidePanel, WebFuzzerSidePanelContext } from './WebFuzzerPage/webFuzzerSidePanel'
import { applyWebFuzzerPageRuntimeRefresh } from './webFuzzerPageRefresh'
import type { AdvancedConfigShowProps } from './fuzzerCacheData'
import { sendToWebFuzzer, type WebFuzzerTabParams } from './sendToWebFuzzer'
import cloneDeep from 'lodash/cloneDeep'
import { useGlobalHotPatch, useGlobalHotPatchTag } from '@/store/globalHotPatch'
import { BrowserTransformSelector, type BrowserTransformSelection } from './components/BrowserTransformSelector'
import { browserTransformRequestFields } from '@/pages/browserExtension/browserTransformContract'

import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import { defYakitAutoCompleteRef } from '@/components/yakitUI/YakitAutoComplete/YakitAutoComplete'
import type { YakitAutoCompleteRefProps } from '@/components/yakitUI/YakitAutoComplete/YakitAutoCompleteType'
import { binaryDisplayEnabledStore, useBinaryDisplayEnabled } from '@/store/binaryDisplayEnabled'
import { fuzzTagModeOptions, fuzzerBinaryFoldThresholdOptions, useFuzzerBinaryFold } from './fuzzerBinaryFold'
import { availableColors } from '@/components/HTTPFlowTable/HTTPFlowTable.availableColors'
import PluginTabs from '@/components/businessUI/PluginTabs/PluginTabs'
import {
  DefFuzzerTableMaxData,
  FuzzerResponseSizeWarnBytes,
  defaultAdvancedConfigShow,
  emptyFuzzer,
  defaultWebFuzzerPageInfo,
  defaultLabel,
  defaultAdvancedConfigValue,
  HotPatchTempDefault,
} from '@/defaultConstants/HTTPFuzzerPage'
import type { KVPair } from '@/models/kv'
import { FuncBtn } from '../plugins/funcTemplate'
import {
  type FuzzerConfig,
  type QueryFuzzerConfigRequest,
  type SaveFuzzerConfigRequest,
  apiQueryFuzzerConfig,
  apiSaveFuzzerConfig,
} from '../layout/mainOperatorContent/utils'
import { type GetSystemProxyResult, apiGetSystemProxy } from '@/utils/ConfigSystemProxy'
import { setClipboardText } from '@/utils/clipboard'
import { FuzzerRemoteGV } from '@/enums/fuzzer'
import { setEditorContext } from '@/utils/monacoSpec/yakEditor'
import { filterColorTag } from '@/components/TableVirtualResize/utils'
import type { FuzzerResChartData } from './FuzzerConcurrentLoad/FuzzerConcurrentLoad'
import useGetSetState from '../pluginHub/hooks/useGetSetState'
import type { WebFuzzerDroppedProps } from './FuzzerSequence/FuzzerSequenceType'
import { YakitCheckableTag } from '@/components/yakitUI/YakitTag/YakitCheckableTag'

import useShortcutKeyTrigger from '@/utils/globalShortcutKey/events/useShortcutKeyTrigger'
import { convertKeyboardToUIKey, registerShortcutKeyHandle } from '@/utils/globalShortcutKey/utils'
import {
  getHttpFuzzerShortcutKeyEvents,
  getStorageHttpFuzzerShortcutKeyEvents,
} from '@/utils/globalShortcutKey/events/page/httpFuzzer'
import { ShortcutKeyPage } from '@/utils/globalShortcutKey/events/pageMaps'
import { useSelectionByteCount } from '@/components/yakitUI/YakitEditor/useSelectionByteCount'
import { loadAdvancedConfig } from '@/pages/mitm/MITMAdvancedConfig'
import { updateConcurrentLoad } from '@/utils/duplex/duplex'
import { debugToPrintLog } from '@/utils/logCollection'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { formatTimeYMD } from '@/utils/timeUtil'
import { type LoggerData, useLogger } from '@/hook/useLogger/useLogger'
import i18n from '@/i18n/i18n'
import { defHost, defPort, maskProxyPassword } from '../mitm/MITMServerStartForm/MITMServerStartForm'
import type { ExportDataType } from '@/utils/exporter'
import { YakitDrawer } from '@/components/yakitUI/YakitDrawer/YakitDrawer'
import { PublicHTTPHistoryIcon } from '@yakit-libs/yakit-ui-icons/oldicon/PublicHTTPHistoryIcon'
import { useProxy } from '@/hook/useProxy'
import { MITMConsts } from '../mitm/MITMConsts'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import { useChunkAutoScrollToBottom } from './hooks/useAutoScrollToBottom'
const tOriginal = i18n.getFixedT(null, ['yakitUi', 'webFuzzer'])
const PluginDebugDrawer = React.lazy(() => import('./components/PluginDebugDrawer/PluginDebugDrawer'))
const WebFuzzerSynSetting = React.lazy(() => import('./components/WebFuzzerSynSetting/WebFuzzerSynSetting'))
const HTTPHistoryAnalysis = React.lazy(() =>
  import('../hTTPHistoryAnalysis/HTTPHistoryAnalysis').then(({ HTTPHistoryAnalysis }) => ({
    default: HTTPHistoryAnalysis,
  })),
)
const HttpQueryAdvancedConfig = React.lazy(() =>
  import('./HttpQueryAdvancedConfig/HttpQueryAdvancedConfig').then(({ HttpQueryAdvancedConfig }) => ({
    default: HttpQueryAdvancedConfig,
  })),
)
const HTTPFuzzerHotPatchSidebar = React.lazy(() =>
  import('./HTTPFuzzerHotPatch').then(({ HTTPFuzzerHotPatchSidebar }) => ({
    default: HTTPFuzzerHotPatchSidebar,
  })),
)
/** 与侧栏同模块：工具栏模板入口也懒加载，避免静态 import 把整份 HotPatch 打进主 chunk */
const HotCodeTemplate = React.lazy(() =>
  import('./hotPatchShared').then(({ HotCodeTemplate }) => ({
    default: HotCodeTemplate,
  })),
)
const WebFuzzerApiDoc = React.lazy(() =>
  import('./WebFuzzerApiDoc/WebFuzzerApiDoc').then(({ WebFuzzerApiDoc }) => ({
    default: WebFuzzerApiDoc,
  })),
)
const FuzzerConcurrentLoad = React.lazy(() =>
  import('./FuzzerConcurrentLoad/FuzzerConcurrentLoad').then(({ FuzzerConcurrentLoad }) => ({
    default: FuzzerConcurrentLoad,
  })),
)
const HTTPFlowRealTimeTableAndEditor = React.lazy(() =>
  import('@/components/HTTPHistory').then(({ HTTPFlowRealTimeTableAndEditor }) => ({
    default: HTTPFlowRealTimeTableAndEditor,
  })),
)
const MatcherAndExtraction = React.lazy(() =>
  import('./MatcherAndExtractionCard/MatcherAndExtractionCard').then(({ MatcherAndExtraction }) => ({
    default: MatcherAndExtraction,
  })),
)
const HTTPFuzzerHistorySelector = React.lazy(() =>
  import('./HTTPFuzzerHistory').then(({ HTTPFuzzerHistorySelector }) => ({
    default: HTTPFuzzerHistorySelector,
  })),
)
const WebFuzzerResponseExtractor = React.lazy(() =>
  import('@/utils/extractor').then(({ WebFuzzerResponseExtractor }) => ({
    default: WebFuzzerResponseExtractor,
  })),
)
const CodingPopover = React.lazy(() =>
  import('../../components/HTTPFlowDetail').then(({ CodingPopover }) => ({
    default: CodingPopover,
  })),
)

// 保留数组中非重复数据
type TFilterNonUnique = <T>(arr: T[]) => T[]
const filterNonUnique: TFilterNonUnique = (arr) => arr.filter((i) => arr.indexOf(i) === arr.lastIndexOf(i))

const { ipcRenderer } = window.require('electron')

const httpFuzzerLog = ({ name, title, content, status }: Partial<LoggerData>) => {
  return {
    name: name || 'HTTPFuzzerPage',
    title: title || 'sendRequest',
    content: content || tOriginal('HTTPFuzzerPage.sendRequest'),
    status,
    time: formatTimeYMD(Date.now()),
  }
}

const logger = (log: LoggerData) => {
  ipcRenderer.invoke('add-log', log)
}

export type { AdvancedConfigShowProps, FuzzerCacheDataProps } from './fuzzerCacheData'
export { getFuzzerCacheData } from './fuzzerCacheData'
export interface ShareValueProps {
  /**高级配置显示/隐藏 */
  advancedConfigShow: AdvancedConfigShowProps
  /**请求包 */
  request: string
  /**高级配置的数据 */
  advancedConfiguration: AdvancedConfigValueProps
}

export const analyzeFuzzerResponse = (
  i: FuzzerResponse,
  // setRequest: (isHttps: boolean, request: string) => any,
  index?: number,
  data?: FuzzerResponse[],
) => {
  import('../../components/HTTPFlowDetail').then(({ FuzzerResponseToHTTPFlowDetail }) => {
    const m = showDrawer({
      width: '90%',
      content: (
        <>
          <FuzzerResponseToHTTPFlowDetail
            response={i}
            onClosed={() => {
              m.destroy()
            }}
            index={index}
            data={data}
            randomChunkedData={i.RandomChunkedData}
          />
        </>
      ),
      bodyStyle: { paddingTop: 5 },
    })
  })
}

export interface RedirectRequestParams {
  Request: string
  Response: string
  IsHttps: boolean
  PerRequestTimeoutSeconds: number
  Proxy: string
  Extractors: HTTPResponseExtractor[]
  Matchers: HTTPResponseMatcher[]
  Params: FuzzerParamItem[]
  IsGmTLS: boolean
}

export interface HTTPFuzzerPageProp {
  system?: string
  id: string
}

export interface FuzzerResponse {
  Method: string
  StatusCode: number
  Host: string
  ContentType: string
  Headers: HTTPHeader[]
  ResponseRaw: Uint8Array
  BodyLength: number
  DurationMs: number
  UUID: string
  /** 原文写入 IndexedDB 的次数。详情用它知道要重新读取。 */
  RawVersion?: number
  /** 原文所在页签。同一 UUID 可以同时出现在多个页签里。 */
  RawScope?: string
  /** 表格行键。有 RawScope 时带上 scope，避免并发总表里相同 UUID 叠成一行。 */
  RowKey?: string
  /** 流式 chunk 超过上限后只留了尾段。预览结束时不能用尾段盖掉已经显示的前段。 */
  ChunkedDataTruncated?: boolean
  Timestamp: number
  RequestRaw: Uint8Array
  // GuessResponseEncoding: string;
  Ok: boolean
  Reason: string
  IsHTTPS?: boolean
  Count?: number
  Payloads?: string[]
  BodySimilarity?: number
  HeaderSimilarity?: number
  MatchedByFilter?: boolean
  Url?: string
  TaskId?: number
  DNSDurationMs: number
  FirstByteDurationMs?: number
  TotalDurationMs: number
  TLSHandshakeDurationMs: number
  TCPDurationMs: number
  ConnectDurationMs: number
  Proxy?: string
  RemoteAddr?: string
  ExtractedResults: KVPair[]
  MatchedByMatcher: boolean
  HitColor: string
  /**@name 仅作用于前端表格背景色样式 */
  cellClassName?: string

  /**
   * 超大响应
   */
  IsTooLargeResponse: boolean
  TooLargeResponseHeaderFile: string
  TooLargeResponseBodyFile: string
  DisableRenderStyles: boolean

  RuntimeID: string
  Discard: boolean

  IsAutoFixContentType: boolean
  OriginalContentType: string
  FixContentType: string
  IsSetContentTypeOptions: boolean
  RandomChunkedData: RandomChunkedResponse[]
  /** 与 http_flows / web_fuzzer_response 对齐的唯一键，下载 body 用它而不是 RuntimeID */
  HiddenIndex?: string
  WireRequestRaw?: Uint8Array
  WireResponseRaw?: Uint8Array
  BrowserTransformProfileId?: string
}
export interface RandomChunkedResponse {
  /**@name 当前的 chunked index */
  Index: number
  /**@name 当前的 chunked 数据 */
  Data: Uint8Array
  /**@name 当前的 chunked 长度 */
  ChunkedLength: number
  /**@name 当前的 chunked 延迟时间 */
  CurrentChunkedDelayTime: number
  /**@name 总的发送耗时 */
  TotalDelayTime: number
  /**@name 是否结束 （结束标记事件；Data 可能为空） */
  IsFinal?: boolean
  /**
   * 数据方向，用于区分 Data 的语义：
   *   REQUEST  = 请求分块（随机分块传输，Data 是请求 body 的一个分块）
   *   RESPONSE = 响应增量（如 SSE，Data 是响应 body 的 delta）
   * 缺省值（0 / 未设置）兼容旧后端，按 RESPONSE 语义处理。
   * 前端应按方向分别渲染，避免把请求分块当成响应内容回显。
   * Electron proto-loader 使用 enums: String，需同时兼容枚举名称与数字值。
   * @see ChunkedDataDirection
   */
  Direction?: number | string
}

/**
 * ChunkedDataDirection 与后端 proto 枚举对齐，用于区分 RandomChunkedData 的方向。
 * - UNSPECIFIED(0)：兼容旧后端，按响应增量处理。
 * - REQUEST(1)：请求分块，随机分块传输发送的请求 body 分块，应渲染到请求侧。
 * - RESPONSE(2)：响应增量，如 SSE 流式响应的 body delta，应拼接到响应侧。
 */
export enum ChunkedDataDirection {
  UNSPECIFIED = 0,
  REQUEST = 1,
  RESPONSE = 2,
}

/**
 * 判断一个 chunk 是否属于响应方向（响应增量）。
 * 兼容旧后端：未设置 Direction（0/UNSPECIFIED）时默认按响应处理。
 */
export const isResponseChunkedData = (chunk?: RandomChunkedResponse): boolean => {
  if (!chunk) return false
  const dir = chunk.Direction ?? ChunkedDataDirection.UNSPECIFIED
  return (
    dir === ChunkedDataDirection.UNSPECIFIED ||
    dir === ChunkedDataDirection.RESPONSE ||
    dir === 'CHUNKED_DATA_DIRECTION_UNSPECIFIED' ||
    dir === 'CHUNKED_DATA_DIRECTION_RESPONSE'
  )
}

/**
 * 判断一个 chunk 是否属于请求方向（请求分块）。
 */
export const isRequestChunkedData = (chunk?: RandomChunkedResponse): boolean => {
  if (!chunk) return false
  return chunk.Direction === ChunkedDataDirection.REQUEST || chunk.Direction === 'CHUNKED_DATA_DIRECTION_REQUEST'
}

const BrowserTransformPacketComparison: React.FC<{
  response: FuzzerResponse
  selection?: BrowserTransformSelection
}> = ({ response, selection }) => {
  const [direction, setDirection] = useState<'request' | 'response'>(
    selection?.requestEnabled === false && selection.responseEnabled ? 'response' : 'request',
  )
  const plainPacket = direction === 'request' ? response.RequestRaw : response.ResponseRaw
  const wirePacket = direction === 'request' ? response.WireRequestRaw : response.WireResponseRaw
  const columns =
    direction === 'request'
      ? [
          { title: 'Web Fuzzer 输入请求', packet: plainPacket, response: false },
          { title: '浏览器实际请求', packet: wirePacket, response: false },
        ]
      : [
          { title: '服务器实际响应', packet: wirePacket, response: true },
          { title: 'Web Fuzzer 输出响应', packet: plainPacket, response: true },
        ]
  return (
    <div className={styles['browser-transform-comparison']}>
      <header>
        <div role="group" aria-label="浏览器转换报文方向">
          <button
            disabled={selection?.requestEnabled === false}
            className={direction === 'request' ? styles.active : ''}
            onClick={() => setDirection('request')}
          >
            请求转换
          </button>
          <button
            disabled={selection?.responseEnabled === false}
            className={direction === 'response' ? styles.active : ''}
            onClick={() => setDirection('response')}
          >
            响应还原
          </button>
        </div>
        <span>{response.BrowserTransformProfileId}</span>
      </header>
      <div>
        {columns.map((column) => (
          <section key={column.title}>
            <strong>{column.title}</strong>
            <div>
              <NewHTTPPacketEditor
                originValue={Uint8ArrayToString(column.packet || new Uint8Array())}
                originalPackage={column.packet || new Uint8Array()}
                url={response.Url}
                defaultHttps={response.IsHTTPS}
                webFuzzerValue={Uint8ArrayToString(response.RequestRaw || new Uint8Array())}
                readOnly
                noMinimap
                noHeader
                onlyBasicMenu
                isResponse={column.response}
              />
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function showBrowserTransformPackets(response: FuzzerResponse, selection?: BrowserTransformSelection) {
  showYakitModal({
    type: 'white',
    title: '浏览器转换报文',
    width: 1120,
    footer: null,
    centered: true,
    destroyOnClose: true,
    content: <BrowserTransformPacketComparison response={response} selection={selection} />,
  })
}
export interface HistoryHTTPFuzzerTask {
  Request: string
  RequestRaw: Uint8Array
  Proxy: string
  IsHTTPS: boolean

  IsGmTLS: boolean
  BrowserExtensionDeviceId?: string
  BrowserTransformProfileId?: string

  // 展示渲染，一般来说 Verbose > RequestRaw > Request
  Verbose?: string
}

interface MutateMethod {
  Type: string
  Value: KVPair[]
}
export interface FuzzerRequestProps {
  // Request: string
  Params: FuzzerParamItem[]
  MutateMethods: MutateMethod[]
  Concurrent: number
  IsHTTPS: boolean
  MaxBodySize: number
  FuzzTagMode: FuzzTagMode
  FuzzTagSyncIndex: boolean
  Proxy: string
  ProxyRuleId?: string
  BrowserExtensionDeviceId?: string
  BrowserTransformProfileId?: string
  PerRequestTimeoutSeconds: number
  DialTimeoutSeconds: number
  BatchTarget?: Uint8Array
  ActualAddr: string
  NoFollowRedirect: boolean
  SNI: string
  OverwriteSNI: boolean
  // NoFollowMetaRedirect: boolean
  FollowJSRedirect: boolean
  HistoryWebFuzzerId?: number
  NoFixContentLength: boolean
  HotPatchCode: string
  // Filter: FuzzerResponseFilter;
  RequestRaw: Uint8Array
  DelayMinSeconds: number
  DelayMaxSeconds: number
  HotPatchCodeWithParamGetter: string
  MaxRetryTimes: number
  RetryInStatusCode: string
  RetryNotInStatusCode: string
  // ResponseCharset: string
  RetryWaitSeconds: number
  RetryMaxWaitSeconds: number
  RedirectTimes: number
  DNSServers: string[]
  EtcHosts: KVPair[]
  NoSystemProxy: boolean
  DisableUseConnPool: boolean
  DisableHotPatch: boolean
  RepeatTimes: number
  Extractors: HTTPResponseExtractor[]
  Matchers: HTTPResponseMatcher[]
  MatchersCondition?: string
  IsGmTLS: boolean
  RandomJA3: boolean

  HitColor?: string
  InheritVariables?: boolean
  InheritCookies?: boolean
  /**@name 序列化的item唯一key */
  FuzzerIndex?: string
  /**@name fuzzer Tab的唯一key */
  FuzzerTabIndex?: string

  /** 是否由引擎进行丢弃包逻辑 */
  EngineDropPacket?: boolean
  // Random Chunked
  EnableRandomChunked?: boolean
  RandomChunkedMinLength?: number
  RandomChunkedMaxLength?: number
  RandomChunkedMinDelay?: number
  RandomChunkedMaxDelay?: number
}

export const showDictsAndSelect = (fun: (i: string) => any) => {
  ipcRenderer
    .invoke('GetAllPayloadGroup')
    .then(async (res: { Nodes: PayloadGroupNodeProps[] }) => {
      if (res.Nodes.length === 0) {
        warn(tOriginal('HTTPFuzzerPage.noDictionaryAvailable'))
      } else {
        const { ReadOnlyNewPayload } = await import('../payloadManager/newPayload')
        const y = showYakitModal({
          title: null,
          footer: null,
          width: 1200,
          type: 'white',
          closable: false,
          hiddenHeader: true,
          content: (
            <ReadOnlyNewPayload
              selectorHandle={(e) => {
                fun(e)
                y.destroy()
              }}
              onClose={() => {
                y.destroy()
              }}
              Nodes={res.Nodes}
            />
          ),
        })
      }
    })
    .catch((e: any) => {
      failed(`${tOriginal('HTTPFuzzerPage.getDictionaryListFailed')}${e}`)
    })
    .finally()
}

export type CopyUrlMode = 'withQuery' | 'withoutQuery'

export interface ExtractedUrlResult {
  Url: string
  UrlWithoutQuery?: string
}

const stripUrlQueryFallback = (fullUrl: string) => {
  try {
    const u = new URL(fullUrl)
    u.search = ''
    u.hash = ''
    return u.toString()
  } catch {
    return fullUrl.split('?')[0].split('#')[0]
  }
}

export function copyAsUrl(f: { Request: string; IsHTTPS: boolean }, mode: CopyUrlMode = 'withQuery') {
  ipcRenderer
    .invoke('ExtractUrl', f)
    .then((data: ExtractedUrlResult) => {
      const text = mode === 'withoutQuery' ? data.UrlWithoutQuery || stripUrlQueryFallback(data.Url) : data.Url
      setClipboardText(text)
    })
    .catch((e) => {
      failed(tOriginal('HTTPFuzzerPage.copyUrlFailed'))
    })
}

export const getAction = (mode: FilterMode) => {
  switch (mode) {
    case 'drop':
      return 'discard'
    case 'match':
      return 'retain'
    case 'fail':
      return 'fail'
    default:
      return ''
  }
}
/**
 * @description 前端类型转为HTTPFuzzer/HTTPFuzzerSequence接口需要的类型 advancedConfigValue类型转为FuzzerRequests类型
 * @param {AdvancedConfigValueProps} value
 * @returns {FuzzerRequestProps}
 */
export const advancedConfigValueToFuzzerRequests = (value: AdvancedConfigValueProps) => {
  const fuzzerRequests: FuzzerRequestProps = {
    // Request: request,
    RequestRaw: new Uint8Array(), // StringToUint8Array(request, "utf8"),
    FuzzTagMode: value.fuzzTagMode,
    OverwriteSNI: value.overwriteSNI !== 'auto',
    SNI: value.sNI,
    FuzzTagSyncIndex: value.fuzzTagSyncIndex,
    IsHTTPS: value.isHttps,
    IsGmTLS: value.isGmTLS,
    RandomJA3: value.randomJA3,
    MaxBodySize: value.maxBodySize * 1024 * 1024,
    Concurrent: value.concurrent,
    PerRequestTimeoutSeconds: value.timeout,
    DialTimeoutSeconds: value.dialTimeoutSeconds,
    BatchTarget: value.batchTarget || new Uint8Array(),
    NoFixContentLength: value.noFixContentLength,
    NoSystemProxy: value.noSystemProxy,
    DisableUseConnPool: value.disableUseConnPool,
    DisableHotPatch: value.disableHotPatch,
    Proxy: value.proxy ? value.proxy.join(',') : '',
    ActualAddr: value.actualHost,
    HotPatchCode: '',
    HotPatchCodeWithParamGetter: '',
    DelayMinSeconds: value.minDelaySeconds,
    DelayMaxSeconds: value.maxDelaySeconds,
    RepeatTimes: value.repeatTimes,
    EnableRandomChunked: !!value.enableRandomChunked,
    RandomChunkedMinLength: value.randomChunkedMinLength,
    RandomChunkedMaxLength: value.randomChunkedMaxLength,
    RandomChunkedMinDelay: value.randomChunkedMinDelay,
    RandomChunkedMaxDelay: value.randomChunkedMaxDelay,

    // retry config
    MaxRetryTimes: value.maxRetryTimes,
    RetryInStatusCode: value.retry ? value?.retryConfiguration?.statusCode || '' : '',
    RetryNotInStatusCode: value.noRetry ? value?.noRetryConfiguration?.statusCode || '' : '',
    RetryWaitSeconds: value.retryWaitSeconds,
    RetryMaxWaitSeconds: value.retryMaxWaitSeconds,

    // redirect config
    NoFollowRedirect: value.noFollowRedirect,
    FollowJSRedirect: value.followJSRedirect,
    RedirectTimes: value.redirectCount,

    // dnsConfig
    DNSServers: value.dnsServers,
    EtcHosts: value.etcHosts,
    // 设置变量
    Params: (value.params || [])
      .filter((ele) => ele.Key || ele.Value)
      .map((ele) => ({
        Key: ele.Key,
        Value: ele.Value,
        Type: ele.Type,
      })),
    MutateMethods: [],
    //匹配器
    Matchers: [],
    //提取器
    Extractors: value.extractors,
  }

  if (value.matchers?.length > 0) {
    const matchers: HTTPResponseMatcher[] = value.matchers.map((ele) => ({
      ...ele,
      Action: getAction(ele.filterMode),
      HitColor: getAction(ele.filterMode) ? '' : ele.HitColor, //只有仅匹配才传颜色
    }))
    fuzzerRequests.Matchers = matchers
  }
  const mutateMethods: any[] = []
  const getArr = (value.methodGet || []).filter((ele) => ele.Key || ele.Value)
  const postArr = (value.methodPost || []).filter((ele) => ele.Key || ele.Value)
  const headersArr = (value.headers || []).filter((ele) => ele.Key || ele.Value)
  const cookieArr = (value.cookie || []).filter((ele) => ele.Key || ele.Value)
  if (getArr.length) {
    mutateMethods.push({
      Type: 'Get',
      Value: getArr.map((ele) => ({
        Key: ele.Key,
        Value: ele.Value,
      })),
    })
  }
  if (postArr.length) {
    mutateMethods.push({
      Type: 'Post',
      Value: postArr.map((ele) => ({
        Key: ele.Key,
        Value: ele.Value,
      })),
    })
  }
  if (headersArr.length) {
    mutateMethods.push({
      Type: 'Headers',
      Value: headersArr.map((ele) => ({
        Key: ele.Key,
        Value: ele.Value,
      })),
    })
  }
  if (cookieArr.length) {
    mutateMethods.push({
      Type: 'Cookie',
      Value: cookieArr.map((ele) => ({
        Key: ele.Key,
        Value: ele.Value,
      })),
    })
  }

  fuzzerRequests.MutateMethods = mutateMethods

  return fuzzerRequests
}

export const newWebFuzzerTab = async (params: WebFuzzerTabParams & { openFlag: boolean }) => {
  // 只有从 MITM 页面调用时才获取HTTPS 配置&禁用系统代理
  if (params.fromMITM) {
    try {
      const [stateSecretHijackingResult, advancedConfigResult] = await Promise.allSettled([
        getRemoteValue(MITMConsts.MITMDefaultEnableGMTLS),
        loadAdvancedConfig(),
      ])
      const stateSecretHijacking =
        stateSecretHijackingResult.status === 'fulfilled' ? stateSecretHijackingResult.value : ''
      const disableSystemProxy =
        advancedConfigResult.status === 'fulfilled' ? advancedConfigResult.value.DisableSystemProxy : false

      const MITMData = { noSystemProxy: disableSystemProxy }

      if (stateSecretHijacking) {
        if (['enableGMTLS', '1'].includes(stateSecretHijacking)) {
          Object.assign(MITMData, { enableGMTLS: true })
        } else if (stateSecretHijacking === 'randomJA3') {
          Object.assign(MITMData, { randomJA3: true })
        }
      }
      Object.assign(params, { MITMData: JSON.stringify(MITMData) })
    } catch (e) {}
  }

  await sendToWebFuzzer(params)
  params.openFlag && info(tOriginal('YakitNotification.sendSuccess'))
}

/**@description 插入 yak.fuzz 语法 */
export const onInsertYakFuzzer = (reqEditor: IMonacoEditor) => {
  import('./StringFuzzer').then(({ StringFuzzer }) => {
    const stringFuzzerRef = createRef<StringFuzzerRef>()

    const m = showYakitModal({
      title: tOriginal('HTTPFuzzerPage.fuzzerTagDebugTool'),
      width: '70%',
      footer: null,
      maskClosable: false,
      keyboard: false,
      onCancel: () => {
        //关闭弹窗取消任务
        stringFuzzerRef.current?.handleCancel()
      },
      subTitle: tOriginal('HTTPFuzzerPage.fuzzerTagDebugToolSubTitle'),
      content: (
        <StringFuzzer
          ref={stringFuzzerRef}
          insertCallback={(template: string) => {
            if (!template) {
              yakitNotify('warning', tOriginal('HTTPFuzzerPage.payloadNotify'))
            } else {
              if (reqEditor && template) {
                reqEditor.trigger('keyboard', 'type', {
                  text: template,
                })
              } else {
                yakitNotify('error', tOriginal('HTTPFuzzerPage.editorBug'))
              }
              m.destroy()
            }
          }}
          close={() => m.destroy()}
        />
      ),
    })
  })
}

export interface SelectOptionProps {
  label: string
  value: string
}

/** 隐藏页断开 useSize 后可能短暂得到 0/undefined，保留上一次有效尺寸避免切回闪布局 */
const useLastValidSize = (currentSize?: Size) => {
  const lastValidSizeRef = useRef<Size>()
  const hasValidSize = !!(currentSize?.width || currentSize?.height)

  useEffect(() => {
    if (hasValidSize) lastValidSizeRef.current = currentSize
  }, [currentSize, hasValidSize])

  return hasValidSize ? currentSize : lastValidSizeRef.current
}

/*LINK - app\renderer\src\main\src\defaultConstants\HTTPFuzzerPage.ts*/
/*为避免文件相互引用造成数据问题,请将 HTTPFuzzerPage 页面的常用变量放在 app\renderer\src\main\src\defaultConstants\HTTPFuzzerPage.ts */

/** 拉历史时快捷键不发包。isbuttonIsSendReqStatus 已排除 loadingHistory，这里再挡一层。 */
export const canTriggerSendShortcut = (
  inViewport: boolean,
  isbuttonIsSendReqStatus: boolean,
  loadingHistory: boolean,
) => inViewport && isbuttonIsSendReqStatus && !loadingHistory

/** 左侧发送 / 继续 / 暂停停止。拉历史时禁用发送，并允许取消加载。 */
export const FuzzerRequestToolbar: React.FC<{
  loading: boolean
  loadingHistory: boolean
  isPause: boolean
  cachedTotal: number
  sendShortcut: string | null
  onSend: () => void
  onResumeAndPause: () => void
  onCancel: () => void
  aiMenu?: React.ReactNode
}> = (props) => {
  const { t } = useI18nNamespaces(['yakitUi', 'webFuzzer'])
  const { loading, loadingHistory, isPause, cachedTotal, sendShortcut, onSend, onResumeAndPause, onCancel, aiMenu } =
    props
  if (loading && !loadingHistory) {
    return (
      <>
        <YakitButton
          disabled={cachedTotal <= 1}
          onClick={onResumeAndPause}
          icon={<PauseSolid color="currentColor" />}
          type={'primary'}
          size="large"
        >
          {t('YakitButton.pause')}
        </YakitButton>
        <YakitButton onClick={onCancel} icon={<StopSolid />} type={'primary'} colors="danger" size="large">
          {t('YakitButton.stop')}
        </YakitButton>
      </>
    )
  }
  if (!isPause && !loadingHistory) {
    return (
      <YakitButton onClick={onResumeAndPause} icon={<PlaySolid color="currentColor" />} type={'primary'} size="large">
        {t('YakitButton.continue')}
      </YakitButton>
    )
  }
  return (
    <>
      <YakitButton disabled={loadingHistory} onClick={onSend} type={'primary'} size="large">
        {t('YakitButton.sendRequest')} {sendShortcut}
      </YakitButton>
      {loadingHistory && (
        <YakitButton onClick={onCancel} type="outline2" size="large">
          {t('HTTPFuzzerPage.cancelLoading')}
        </YakitButton>
      )}
      {aiMenu}
    </>
  )
}

const toolbarIcon = {
  width: 14,
  height: 14,
  viewBox: '0 0 24 24',
  style: { display: 'block' },
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
} as const

export const FuzzerRequestMore = (props: {
  hex: boolean
  privacy: boolean
  requestHeadersHidden: boolean
  setHex: (value: boolean) => void
  setPrivacy: (value: boolean) => void
  setRequestHeadersHidden: (value: boolean) => void
}) => {
  const { hex, privacy, requestHeadersHidden, setHex, setPrivacy, setRequestHeadersHidden } = props
  const { t } = useI18nNamespaces(['yakitUi'])
  return (
    <YakitPopover
      trigger="click"
      content={
        <div className={styles['request-display-options']}>
          <label>
            HEX
            <YakitSwitch checked={hex} onChange={setHex} />
          </label>
          <label>
            {t('YakitButton.privacy_mode')}
            <YakitSwitch checked={privacy} onChange={setPrivacy} />
          </label>
          <label>
            <HeaderVisibilitySwitch
              role="request"
              hidden={requestHeadersHidden}
              disabled={hex}
              onToggle={() => setRequestHeadersHidden(!requestHeadersHidden)}
            />
          </label>
        </div>
      }
    >
      <YakitButton
        size="small"
        type="text"
        aria-label={t('YakitButton.more')}
        style={{ color: 'var(--Colors-Use-Neutral-Text-1-Title)' }}
        icon={<DotsVerticalOutlined />}
      />
    </YakitPopover>
  )
}

export const collapseFuzzerRequestOptions = (width: number) => width < 400

export const FuzzerBinarySwitches = (props: {
  showBinary: boolean
  foldBinaryFuzztag: boolean
  setFoldBinaryFuzztag: (fold: boolean) => void
}) => {
  const { showBinary, foldBinaryFuzztag, setFoldBinaryFuzztag } = props
  const { t } = useI18nNamespaces(['webFuzzer', 'yakitUi'])
  const showLabel = t('HttpQueryAdvancedConfig.showFuzzTagComponent')
  const foldLabel = t('YakitEditor.binaryFold')
  return (
    <>
      <div className={styles['binary-display-row']}>
        <span>
          {showLabel}
          <Tooltip title={t('HttpQueryAdvancedConfig.fuzzTagComponentTip', { example: '{{hexd(00)}}' })}>
            <InformationCircleOutlined size={14} />
          </Tooltip>
        </span>
        <YakitSwitch aria-label={showLabel} checked={showBinary} onChange={binaryDisplayEnabledStore.setEnabled} />
      </div>
      {showBinary && (
        <div>
          <span>{foldLabel}</span>
          <YakitSwitch aria-label={foldLabel} checked={foldBinaryFuzztag} onChange={setFoldBinaryFuzztag} />
        </div>
      )}
    </>
  )
}

const HTTPFuzzerPageCore: React.FC<HTTPFuzzerPageProp> = (props) => {
  const { queryPagesDataById, updatePagesDataCacheById } = usePageInfo(
    (s) => ({
      queryPagesDataById: s.queryPagesDataById,
      updatePagesDataCacheById: s.updatePagesDataCacheById,
    }),
    shallow,
  )
  const { t, i18n, i18nRefresh } = useI18nNamespaces(['webFuzzer', 'yakitUi', 'yakitRoute'])
  const { renderHistoryAIReActChat, setShowFreeChat, historyAIReActChatBridge, focusModeLoop } = useHistoryAIReActChat()
  const { checkProxyEndpoints, getProxyValue } = useProxy()
  const initWebFuzzerPageInfo = useMemoizedFn(() => {
    const currentItem: PageNodeItemProps | undefined = queryPagesDataById(YakitRoute.HTTPFuzzer, props.id)
    if (currentItem && currentItem.pageParamsInfo.webFuzzerPageInfo) {
      return currentItem.pageParamsInfo.webFuzzerPageInfo
    } else {
      return cloneDeep(defaultWebFuzzerPageInfo)
    }
  })
  const [advancedConfigValue, setAdvancedConfigValue] = useState<AdvancedConfigValueProps>(
    initWebFuzzerPageInfo().advancedConfigValue,
  ) //  在新建页面的时候，就将高级配置的初始值存放在数据中心中，所以页面得高级配置得值可以直接通过页面得id在数据中心中获取
  const [requestHeadersHidden, updateRequestHeadersHidden] = useState(
    () => initWebFuzzerPageInfo().requestHeadersHidden ?? false,
  )
  const setRequestHeadersHidden = useMemoizedFn((hidden: boolean) => {
    updateRequestHeadersHidden(hidden)
    patchPageHeaderVisibility(props.id, 'requestHeadersHidden', hidden, queryPagesDataById, updatePagesDataCacheById)
  })
  const [responseHeadersHidden, updateResponseHeadersHidden] = useState(
    () => initWebFuzzerPageInfo().responseHeadersHidden ?? false,
  )
  const setResponseHeadersHidden = useMemoizedFn((hidden: boolean) => {
    updateResponseHeadersHidden(hidden)
    patchPageHeaderVisibility(props.id, 'responseHeadersHidden', hidden, queryPagesDataById, updatePagesDataCacheById)
  })
  const [previewRequestHeadersHidden, updatePreviewRequestHeadersHidden] = useState(
    () => initWebFuzzerPageInfo().previewRequestHeadersHidden ?? false,
  )
  const setPreviewRequestHeadersHidden = useMemoizedFn((hidden: boolean) => {
    updatePreviewRequestHeadersHidden(hidden)
    patchPageHeaderVisibility(
      props.id,
      'previewRequestHeadersHidden',
      hidden,
      queryPagesDataById,
      updatePagesDataCacheById,
    )
  })
  const [previewResponseHeadersHidden, updatePreviewResponseHeadersHidden] = useState(
    () => initWebFuzzerPageInfo().previewResponseHeadersHidden ?? false,
  )
  const setPreviewResponseHeadersHidden = useMemoizedFn((hidden: boolean) => {
    updatePreviewResponseHeadersHidden(hidden)
    patchPageHeaderVisibility(
      props.id,
      'previewResponseHeadersHidden',
      hidden,
      queryPagesDataById,
      updatePagesDataCacheById,
    )
  })
  const [browserTransformSelection, updateBrowserTransformSelection] = useState<BrowserTransformSelection | undefined>(
    initWebFuzzerPageInfo().browserTransformSelection,
  )
  const setBrowserTransformSelection = useMemoizedFn((selection?: BrowserTransformSelection) => {
    // Publish immediately: switching to a group must not race the debounced page cache.
    const currentItem = queryPagesDataById(YakitRoute.HTTPFuzzer, props.id)
    if (currentItem?.pageParamsInfo.webFuzzerPageInfo) {
      updatePagesDataCacheById(YakitRoute.HTTPFuzzer, {
        ...currentItem,
        pageParamsInfo: {
          ...currentItem.pageParamsInfo,
          webFuzzerPageInfo: { ...currentItem.pageParamsInfo.webFuzzerPageInfo, browserTransformSelection: selection },
        },
      })
    }
    updateBrowserTransformSelection(selection)
  })

  // 高级配置的隐藏/显示
  const [advancedConfigShow, setAdvancedConfigShow] = useState<AdvancedConfigShowProps>({
    ...defaultAdvancedConfigShow,
    ...(initWebFuzzerPageInfo().advancedConfigShow || {}),
  })

  // 切换【配置】/【规则】/【热加载】/ 【Ai】高级内容显示 type
  const [advancedConfigShowType, setAdvancedConfigShowType] = useState<WebFuzzerType>('config')
  const sidePanel = useContext(WebFuzzerSidePanelContext)
  // 页签高亮在外层。侧栏显隐如果还停在上次关闭，就会高亮了但内容不展开。
  useEffect(() => {
    const next = syncFuzzerSidePanel(advancedConfigShow, advancedConfigShowType, sidePanel)
    if (!next) return
    setAdvancedConfigShowType(next.showType)
    setAdvancedConfigShow(next.show)
  }, [sidePanel, advancedConfigShow, advancedConfigShowType])
  const [currentFuzzerPage, setCurrentFuzzerPage] = useGetSetState<boolean>(true)
  const [redirectedResponse, setRedirectedResponse] = useState<FuzzerResponse>()
  /** 响应搜索框 draft，不抬到 state，避免打字整页重渲；提交时读 ref */
  const responseSearchDraftRef = useRef('')
  const [defaultResponseSearch, setDefaultResponseSearch] = useState('')

  const [currentSelectId, setCurrentSelectId, getCurrentSelectId] = useGetSetState<number>() // 历史中选中的记录id

  const [droppedCount, setDroppedCount] = useState(0)
  // state
  const [loading, setLoading] = useState(false)
  // 拉历史包（初次恢复 / 点历史）与发包共用 loading，但左侧不进入暂停/停止
  const [loadingHistory, setLoadingHistory] = useState(false)
  const loadingRef = useRef(loading)
  const mcpExecutionSlotRef = useRef(createMcpWebFuzzerExecutionSlot())
  const startMcpExecutionRef = useRef<() => void>(() => {})
  const [loadingText, setLoadingText] = useState<string>('sending packets')

  /*
   * 内容
   * */
  const [_firstResponse, setFirstResponse, getFirstResponse] = useGetState<FuzzerResponse>(emptyFuzzer)
  const [_successCount, setSuccessCount, getSuccessCount] = useGetState(0)
  const [_failedCount, setFailedCount, getFailedCount] = useGetState(0)
  const [fuzzerListVersion, setFuzzerListVersion] = useState(0)

  const successFuzzerRef = useRef<FuzzerResponse[]>([]) // 成功的响应
  const failedFuzzerRef = useRef<FuzzerResponse[]>([]) // 失败的响应
  const fuzzerResChartDataBufferRef = useRef<FuzzerResChartData[]>([]) // 图表数据
  /** 当前列表里响应大小的累计。超过 设置的值 只提示一次，重新发送后清零。 */
  const responseBytesRef = useRef(0)
  const responseSizeWarnedRef = useRef(false)
  const addListResponseBytes = useMemoizedFn((delta: number | string) => {
    // BodyLength 运行时可能是字符串，直接 += 会拼成超长数字
    const bytes = Number(delta) || 0
    if (!bytes) return
    responseBytesRef.current += bytes
    if (responseSizeWarnedRef.current || responseBytesRef.current <= FuzzerResponseSizeWarnBytes) return
    responseSizeWarnedRef.current = true
    yakitNotify('warning', t('HTTPFuzzerPage.responseSizeTooLarge', { mb: FuzzerResponseSizeWarnBytes / 1024 / 1024 }))
  })
  /** 不可见 Tab 仍累计计数，切回时一次性刷 UI，避免后台 Tab 拖垮主线程 */
  const successCountRef = useRef(0)
  const failedCountRef = useRef(0)

  const successFuzzer: FuzzerResponse[] = useMemo(() => {
    // 当 dataVersion 变化时，创建 ref.current 的一个浅拷贝
    // 这样，传递给下游组件的 prop 引用会变化，触发其更新
    return [...successFuzzerRef.current]
  }, [_successCount, fuzzerListVersion])
  const failedFuzzer: FuzzerResponse[] = useMemo(() => {
    // 当 dataVersion 变化时，创建 ref.current 的一个浅拷贝
    // 这样，传递给下游组件的 prop 引用会变化，触发其更新
    return [...failedFuzzerRef.current]
  }, [_failedCount, fuzzerListVersion])
  const fuzzerResChartData: FuzzerResChartData[] = useMemo(() => {
    // 当 dataVersion 变化时，创建 ref.current 的一个浅拷贝
    // 这样，传递给下游组件的 prop 引用会变化，触发其更新
    return [...fuzzerResChartDataBufferRef.current]
  }, [_successCount, _failedCount, fuzzerListVersion])

  /**/

  const [refreshTrigger, setRefreshTrigger] = useState<boolean>(false)

  // editor Response
  const [showMatcherAndExtraction, setShowMatcherAndExtraction] = useState<boolean>(false) // Response中显示匹配和提取器
  const [showExtra, setShowExtra] = useState<boolean>(false) // Response中显示payload和提取内容
  const [showResponseInfoSecondEditor, setShowResponseInfoSecondEditor] = useState<boolean>(true)
  const [historySelectorOpen, setHistorySelectorOpen] = useState(false)

  const fuzzerRef = useRef<HTMLDivElement>(null)
  const [inViewport = true] = useInViewport(fuzzerRef)

  // first Node
  const firstNodeRef = useRef(null)
  const casualReviewQueueIdRef = useRef(0)
  /** 同一次 casual 问答内仅一条审阅；多次 `replace` 只刷新为「快照 vs 最新 raw」 */
  const casualReviewSessionIdRef = useRef<string | null>(null)
  const [casualReviewQueue, setCasualReviewQueue] = useState<
    { id: string; payload: WebFuzzerCasualReplaceReviewPayload }[]
  >([])
  /** casual 审阅写回后递增，驱动 WebFuzzerNewEditor 内 refreshTrigger 变化以同步 requestRef */
  const [casualEditorApplyNonce, setCasualEditorApplyNonce] = useState(0)
  const firstNodeSizeLive = useSize(inViewport ? firstNodeRef : null)
  const firstNodeSize = useLastValidSize(firstNodeSizeLive)
  // second Node
  const secondNodeRef = useRef(null)
  const secondNodeSizeLive = useSize(inViewport ? secondNodeRef : null)
  const secondNodeSize = useLastValidSize(secondNodeSizeLive)
  const [showSuccess, setShowSuccess] = useState<FuzzerShowSuccess>('true')
  const [query, setQuery] = useState<HTTPFuzzerPageTableQuery>()

  // Matching And Extraction
  const [activeType, setActiveType] = useState<MatchingAndExtraction>('matchers')
  const [activeKey, setActiveKey] = useState<string>('')
  const [defActiveKeyAndOrder, setDefActiveKeyAndOrder] = useState<MatcherActiveKey>({
    order: 0,
    defActiveKey: '',
  }) // 匹配器
  const [hasExtractorRules, setHasExtractorRules] = useState(false) // 已经点击匹配/提取

  const requestRef = useRef<string>(initWebFuzzerPageInfo().request)
  const isHttpsRef = useRef<boolean>(initWebFuzzerPageInfo().advancedConfigValue.isHttps)

  useEffect(() => {
    isHttpsRef.current = advancedConfigValue.isHttps
  }, [advancedConfigValue.isHttps])
  const { setSubscribeClose, getSubscribeClose } = useSubscribeClose()
  const inViewportRef = useRef<boolean>(inViewport)
  const prevInViewportRef = useRef<boolean>(inViewport)
  const { globalEnabledTemplateName, onDisableGlobalHotPatch } = useGlobalHotPatchTag()

  const [hex, setHex] = useState<boolean>(false)
  const [privacy, setPrivacy] = useState(false)
  const showBinary = useBinaryDisplayEnabled()
  const { fuzzTagMode } = advancedConfigValue
  const { foldBinaryFuzztag, setFoldBinaryFuzztag, binaryFoldThreshold, setBinaryFoldThreshold } = useFuzzerBinaryFold()
  const binarySettingsVisible = fuzzTagMode !== 'close'
  const binaryVisible = binarySettingsVisible && showBinary
  // undefined 隐藏组件，false 保留内联预览但不折叠。
  const binaryEditorFold = binaryVisible ? foldBinaryFuzztag : undefined

  const hotPatchCodeRef = useRef<string>(initWebFuzzerPageInfo().hotPatchCode)
  const hotPatchCodeWithParamGetterRef = useRef<string>('')
  const hotPatchEnabled = !advancedConfigValue.disableHotPatch
  const [hotPatchTempLocal, setHotPatchTempLocal] = useState<HotPatchTempItem[]>(cloneDeep(HotPatchTempDefault))
  const [selectedHotPatchTemplateName, setSelectedHotPatchTemplateName] = useState<string>('')
  /** 悬停/点击后再挂载模板下拉，避免一进 Fuzzer 页就拉 HotPatch chunk */
  const [hotCodeTemplateMounted, setHotCodeTemplateMounted] = useState(false)

  const proxyListRef: React.MutableRefObject<YakitAutoCompleteRefProps> = useRef<YakitAutoCompleteRefProps>({
    ...defYakitAutoCompleteRef,
  })
  const [fuzzerTableMaxData, setFuzzerTableMaxData] = useState<number>(DefFuzzerTableMaxData)
  const fuzzerTableMaxDataRef = useRef<number>(fuzzerTableMaxData)

  const [visibleDrawer, setVisibleDrawer] = useState<boolean>(false)
  const [pluginDebugCode, setPluginDebugCode] = useState<string>('')

  const [onlyOneResEditor, setOnlyOneResEditor] = useState<IMonacoEditor>()
  const onlyOneResSelectionByteCount = useSelectionByteCount(onlyOneResEditor, 500)
  //流量分析页面显示
  const [trafficAnalysisVisible, setTrafficAnalysisVisible] = useState<boolean>(false)

  useEffect(() => {
    fuzzerTableMaxDataRef.current = fuzzerTableMaxData
  }, [fuzzerTableMaxData])

  useEffect(() => {
    getRemoteValue(HTTP_PACKET_EDITOR_Response_Info)
      .then((data) => {
        setShowResponseInfoSecondEditor(data === 'false' ? false : true)
      })
      .catch(() => {
        setShowResponseInfoSecondEditor(true)
      })
    emiter.on('onSetAdvancedConfigShow', onSetAdvancedConfigShow)
    emiter.on('onSelectFuzzerHotPatchTemplate', onSelectFuzzerHotPatchTemplate)
    return () => {
      emiter.off('onSetAdvancedConfigShow', onSetAdvancedConfigShow)
      emiter.off('onSelectFuzzerHotPatchTemplate', onSelectFuzzerHotPatchTemplate)
    }
  }, [])

  useShortcutKeyTrigger(
    'saveHistoryData*httpFuzzer',
    useMemoizedFn(() => {
      if (inViewport) {
        emiter.emit('onSaveHistoryDataHttpFuzzer')
      }
    }),
  )

  useEffect(() => {
    inViewportRef.current = inViewport
    const becameVisible = inViewport && !prevInViewportRef.current
    prevInViewportRef.current = inViewport
    if (inViewport) {
      // 仅「切回可见」时 flush，避免首次挂载无意义 bump；并刷新 firstResponse 引用（后台可能原地 mutate）
      if (becameVisible) {
        setFailedCount(failedCountRef.current)
        setSuccessCount(successCountRef.current)
        setFuzzerListVersion((v) => v + 1)
        const firstFromRef = successFuzzerRef.current[0] || failedFuzzerRef.current[0]
        if (firstFromRef) {
          setFirstResponse({
            ...firstFromRef,
            Headers: firstFromRef.Headers ? firstFromRef.Headers.slice() : [],
            RandomChunkedData: firstFromRef.RandomChunkedData ? firstFromRef.RandomChunkedData.slice() : [],
          })
        }
      }
      if (!useGlobalHotPatch.getState().globalHotPatchConfig) {
        useGlobalHotPatch.getState().loadGlobalHotPatchConfig()
      }
      registerShortcutKeyHandle(ShortcutKeyPage.HTTPFuzzer)
      getStorageHttpFuzzerShortcutKeyEvents()
      onRefWebFuzzerValue()
      emiter.on('onRefWebFuzzer', onRefWebFuzzerValue)
      emiter.on('onSwitchTypeWebFuzzerPage', onFuzzerAdvancedConfigShowType)
      emiter.on('onCurrentFuzzerPage', onCurrentFuzzerPage)
    }
    return () => {
      emiter.off('onRefWebFuzzer', onRefWebFuzzerValue)
      emiter.off('onSwitchTypeWebFuzzerPage', onFuzzerAdvancedConfigShowType)
      emiter.off('onCurrentFuzzerPage', onCurrentFuzzerPage)
    }
  }, [inViewport])
  /**高级配置显示/隐藏 【序列】tab没有下列操作*/
  const onSetAdvancedConfigShow = useMemoizedFn((data) => {
    if (!inViewport) return
    try {
      const value = JSON.parse(data)
      const { type, open } = value
      if (['sequence', 'concurrency'].includes(type)) return
      const newValue = {
        ...advancedConfigShow,
      }
      if (type === advancedConfigShowType) {
        const c = !advancedConfigShow[type]
        newValue[type] = open || c
      } else {
        newValue[type] = true
      }
      emiter.emit('onGetFuzzerAdvancedConfigShow', JSON.stringify({ type: type, checked: newValue[type] }))
      setAdvancedConfigShow(newValue)
      setRemoteValue(FuzzerRemoteGV.WebFuzzerAdvancedConfigShow, JSON.stringify(newValue))
    } catch (error) {}
  })
  const onRefWebFuzzerValue = useMemoizedFn(() => {
    if (!inViewport) return
    getRemoteValue(FuzzerRemoteGV.WEB_FUZZ_HOTPATCH_WITH_PARAM_CODE).then((remoteData) => {
      if (remoteData) {
        setHotPatchCodeWithParamGetter(`${remoteData}`)
      }
    })
    refreshWebFuzzerPageFromStore()
  })
  /**
   * @description 高级配置得内容展示切换
   * 规则、配置、热加载、AI之间的得type切换，与序列无关
   * */
  const onFuzzerAdvancedConfigShowType = useMemoizedFn((data) => {
    if (!inViewport) return
    try {
      setCurrentFuzzerPage(true)
      const value = JSON.parse(data)
      setAdvancedConfigShowType(value.type)
    } catch (error) {}
  })
  /* 当前是否是fuzzer页面不是序列页面 */
  const onCurrentFuzzerPage = useMemoizedFn((data) => {
    if (!inViewport) return
    setCurrentFuzzerPage(data)
  })
  const onSelectFuzzerHotPatchTemplate = useMemoizedFn((data) => {
    try {
      const value = JSON.parse(data)
      if (value?.pageId !== props.id) {
        return
      }
      setSelectedHotPatchTemplateName(value?.templateName || '')
    } catch (error) {}
  })
  // 远端快照刷新会换新 advancedConfigValue 引用；标记后跳过紧随其后的回写 effect，避免陈旧 debounce 覆盖。
  const skipRemoteSettingSyncRef = useRef(false)
  const cancelFuzzerSettingInfoRef = useRef<() => void>(() => {})
  /**从 page store 同步服务端更新后的 Web Fuzzer 运行态。 */
  const refreshWebFuzzerPageFromStore = useMemoizedFn(() => {
    const currentItem: PageNodeItemProps | undefined = queryPagesDataById(YakitRoute.HTTPFuzzer, props.id)
    const pageInfo = currentItem?.pageParamsInfo.webFuzzerPageInfo
    if (!pageInfo) return

    cancelFuzzerSettingInfoRef.current()
    skipRemoteSettingSyncRef.current = true
    applyWebFuzzerPageRuntimeRefresh(pageInfo, {
      requestRef,
      hotPatchCodeRef,
      isHttpsRef,
      setAdvancedConfigValue,
      setBrowserTransformSelection: updateBrowserTransformSelection,
      refreshEditor: refreshRequest,
    })
  })

  useEffect(() => {
    const onRefreshWebFuzzerPage = (pageId: string) => {
      if (pageId === props.id) refreshWebFuzzerPageFromStore()
    }
    emiter.on('onRefreshWebFuzzerPage', onRefreshWebFuzzerPage)
    return () => emiter.off('onRefreshWebFuzzerPage', onRefreshWebFuzzerPage)
  }, [props.id])

  useEffect(() => {
    setSubscribeClose(YakitRoute.HTTPFuzzer, {
      close: {
        title: t('YakitModal.closePrompt'),
        content: (
          <div style={{ color: 'var(--Colors-Use-Neutral-Text-3-Secondary)' }}>
            {t('HTTPFuzzerPage.closeMenuPrompt')}
          </div>
        ),
        onOkText: t('YakitButton.ok'),
        onCancelText: t('YakitButton.cancel'),
        onOk: (m) => onCloseTab(m),
      },
    })
  }, [i18nRefresh])

  const onCloseTab = useMemoizedFn((m) => {
    ipcRenderer
      .invoke('send-close-tab', {
        router: YakitRoute.HTTPFuzzer,
      })
      .then(() => {
        m.destroy()
      })
  })

  const isSaveFuzzerLabelFun = useMemoizedFn(() => {
    // 常用标签默认存储
    ipcRenderer
      .invoke('QueryFuzzerLabel')
      .then((data: { Data: QueryFuzzerLabelResponseProps[] }) => {
        const { Data } = data
        if (Array.isArray(Data) && Data.length === 0) {
          ipcRenderer.invoke('SaveFuzzerLabel', {
            Data: defaultLabel,
          })
          // 缓存标签数量 用于添加生成标签Description
          const defaultLabelCount = defaultLabel?.length ?? 0
          setRemoteValue(FUZZER_LABEL_LIST_NUMBER, JSON.stringify({ number: defaultLabelCount }))
        } else {
          // 获取缓存的固有标签
          const oldFixedArr: string[] = []
          // 获取最新的固有标签
          const newFixedArr = defaultLabel.map((item) => item.DefaultDescription)
          Data.forEach((item) => {
            if (item.DefaultDescription.endsWith('-fixed')) {
              oldFixedArr.push(item.DefaultDescription)
            }
          })
          const arr = filterNonUnique([...oldFixedArr, ...newFixedArr])
          arr.forEach((item) => {
            // 需要新添的项
            if (newFixedArr.includes(item)) {
              ipcRenderer.invoke('SaveFuzzerLabel', {
                Data: defaultLabel.filter((itemIn) => itemIn.DefaultDescription === item),
              })
            }
            // 需要删除的项
            else {
              ipcRenderer.invoke('DeleteFuzzerLabel', {
                Hash: Data.filter((itemIn) => itemIn.DefaultDescription === item)[0].Hash,
              })
            }
          })
        }
      })
      .catch((err) => debugToPrintLog(err))
  })

  useEffect(() => {
    // 此次重构不兼容之前数据 所以在第一次进入页面时清空
    getRemoteValue('IS_DELETE_FUZZ_LABEL')
      .then((remoteData) => {
        if (!remoteData) {
          ipcRenderer
            .invoke('DeleteFuzzerLabel', {})
            .then(() => {
              isSaveFuzzerLabelFun()
            })
            .catch((err) => {
              failed(`${t('HTTPFuzzerPage.clearOldDataFailed')}${err}`)
            })
          setRemoteValue('IS_DELETE_FUZZ_LABEL', JSON.stringify({ isDelete: false }))
          return
        }
        isSaveFuzzerLabelFun()
      })
      .catch((err) => debugToPrintLog(err))
  }, [])

  const streamRunRef = useRef<ReturnType<typeof createHTTPFuzzerRun> | null>(null)
  const streamCleanupRef = useRef<(() => void) | undefined>(undefined)
  // 恢复历史选中的操作版本。发送、切历史（resetResponse）会自增，
  // 迟到的探测回调只在版本仍一致时继续，避免覆盖用户新发起的任务。
  const restoreOpRef = useRef(0)

  const resetResponse = useMemoizedFn(() => {
    // 先清理旧流，再同步绑定新 token。历史回放可能在 React effect 提交前就结束。
    streamCleanupRef.current?.()
    tokenRef.current = randomString(60)
    restoreOpRef.current += 1
    taskIDRef.current = ''
    dCountRef.current = 0
    reset()
    setFirstResponse({ ...emptyFuzzer })
    successFuzzerRef.current = []
    failedFuzzerRef.current = []
    responseBytesRef.current = 0
    responseSizeWarnedRef.current = false
    setFuzzerListVersion((v) => v + 1)
    updateConcurrentLoad('rps', [])
    updateConcurrentLoad('cps', [])
    fuzzerResChartDataBufferRef.current = []
    setRedirectedResponse(undefined)
    setSuccessCount(0)
    setFailedCount(0)
    successCountRef.current = 0
    failedCountRef.current = 0
    setCurrentSelectId(undefined)
    if (!retryRef.current) {
      runtimeIdRef.current = ''
    }
    streamCleanupRef.current = registerHTTPFuzzerStream(tokenRef.current)
  })

  const retryRef = useRef<boolean>(false)
  const matchRef = useRef<boolean>(false)

  const refreshRequest = useMemoizedFn(() => {
    setRefreshTrigger((previous) => !previous)
  })

  const loadHistory = useMemoizedFn((id: number) => {
    resetResponse()
    const opGen = restoreOpRef.current
    loadingRef.current = true
    setLoadingHistory(true)
    setLoadingText(t('HTTPFuzzerPage.loadingData'))
    setLoading(true)
    setDroppedCount(0)
    setFuzzerTableMaxData(advancedConfigValue.resNumlimit)
    ipcRenderer
      .invoke('HTTPFuzzer', { HistoryWebFuzzerId: id }, tokenRef.current)
      .then(() => {
        if (restoreOpRef.current !== opGen) return
        // 必须 return：内层查询失败要进下面的 catch，否则 reject 无人处理且 loading 一直为 true
        return ipcRenderer
          .invoke('GetHistoryHTTPFuzzerTask', { Id: id })
          .then((data: { OriginRequest: HistoryHTTPFuzzerTask }) => {
            if (restoreOpRef.current !== opGen) return
            const { OriginRequest } = data
            previewNetworkRef.current = OriginRequest
            if (OriginRequest.Request === '') {
              requestRef.current = Uint8ArrayToString(OriginRequest.RequestRaw, 'utf8')
            } else {
              requestRef.current = OriginRequest.Request
            }
            setBrowserTransformSelection(
              OriginRequest.BrowserExtensionDeviceId && OriginRequest.BrowserTransformProfileId
                ? {
                    deviceId: OriginRequest.BrowserExtensionDeviceId,
                    profileId: OriginRequest.BrowserTransformProfileId,
                    profileName: '历史浏览器转换配置',
                  }
                : undefined,
            )
            onSetFuzzerConfig(OriginRequest)
            setCurrentSelectId(id)
            refreshRequest()
          })
      })
      .catch(() => {
        // 拉历史失败时没有停止按钮，必须自己退出禁用发送，且不能清掉用户已经发起的新任务
        if (restoreOpRef.current !== opGen) return
        loadingRef.current = false
        setLoadingHistory(false)
        setLoading(false)
      })
  })
  const onSetFuzzerConfig = useMemoizedFn((historyData: HistoryHTTPFuzzerTask) => {
    const query: QueryFuzzerConfigRequest = {
      Pagination: {
        ...genDefaultPagination(),
        Limit: 1,
      },
      PageId: [props.id],
    }
    const history = {
      isHttps: historyData.IsHTTPS,
      isGmTLS: historyData.IsGmTLS,
      proxy: historyData.Proxy ? historyData.Proxy.split(',') : [],
    }
    apiQueryFuzzerConfig(query)
      .then(({ Data = [] }) => {
        try {
          if (Data.length > 0) {
            const item = {
              ...JSON.parse(Data[0].Config).pageParams,
            }
            setAdvancedConfigValue((currentValue) => ({
              ...currentValue,
              actualHost: item.actualHost,
              params: item.params,
              extractors: item.extractors,
              matchers: item.matchers,
              ...history,
            }))
          }
        } catch (error) {
          setAdvancedConfigValue((v) => ({ ...v, ...history }))
          yakitNotify('error', `${t('HTTPFuzzerPage.wfHistoryDataRestoreFailed')}${error}`)
        }
      })
      .catch((err) => {
        setAdvancedConfigValue((v) => ({ ...v, ...history }))
        debugToPrintLog(err)
      })
  })
  const responseViewerRef = useRef<MatcherAndExtractionRefProps>({
    validate: () => new Promise(() => {}),
  })

  const onValidateHTTPFuzzer = useMemoizedFn(() => {
    logger(
      httpFuzzerLog({
        title: t('HTTPFuzzerPage.run_function_start'),
        content: 'onValidateHTTPFuzzer',
      }),
    )
    if (showMatcherAndExtraction && responseViewerRef.current) {
      responseViewerRef.current
        .validate()
        .then((data: MatcherAndExtractionValueProps) => {
          setAdvancedConfigValue({
            ...advancedConfigValue,
            matchers: data.matcher.matchersList || [],
            extractors: data.extractor.extractorList || [],
          })
        })
        .catch(() => {})
        .finally(() => {
          setTimeout(() => {
            submitToHTTPFuzzer()
            logger(
              httpFuzzerLog({
                title: t('HTTPFuzzerPage.run_function_end'),
                content: 'onValidateHTTPFuzzer',
              }),
            )
          }, 200)
        })
    } else {
      submitToHTTPFuzzer()
      logger(
        httpFuzzerLog({
          title: t('HTTPFuzzerPage.run_function_end'),
          content: 'onValidateHTTPFuzzer',
        }),
      )
    }
  })

  useEffect(() => {
    loadingRef.current = loading || loadingHistory
    if (!loading && !loadingHistory) startMcpExecutionRef.current()
  }, [loading, loadingHistory])

  const previewNetworkRef = useRef<PreviewNetwork>()
  const getPreviewNetwork = useMemoizedFn(() => previewNetworkRef.current || getFuzzerRequestParams())

  const getFuzzerRequestParams = useMemoizedFn(() => {
    const { proxy = [] } = advancedConfigValue
    const { proxyEndpoints, ProxyRuleIds } = getProxyValue(proxy)
    return {
      ...advancedConfigValueToFuzzerRequests(advancedConfigValue),
      ...mcpExecutionSlotRef.current.getDelayOverrides(),
      RequestRaw: StringToUint8Array(requestRef.current, 'utf8'),
      HotPatchCode: hotPatchCodeRef.current,
      HotPatchCodeWithParamGetter: hotPatchCodeWithParamGetterRef.current,
      FuzzerIndex: mcpExecutionSlotRef.current.getFuzzerIndex(),
      FuzzerTabIndex: props.id,
      EngineDropPacket: true,
      Proxy: proxyEndpoints,
      ...(ProxyRuleIds ? { ProxyRuleId: ProxyRuleIds } : {}),
      ...browserTransformRequestFields(browserTransformSelection),
    }
  })

  const fuzzerTaskId = useMemo(() => {
    //成功和失败的数据id都一样（已确认）
    return successFuzzer[0]?.TaskId || failedFuzzer[0]?.TaskId || ''
  }, [successFuzzer, failedFuzzer])

  const submitToHTTPFuzzer = useMemoizedFn(() => {
    logger(
      httpFuzzerLog({
        title: t('HTTPFuzzerPage.run_function_start'),
        content: 'submitToHTTPFuzzer',
      }),
    )
    resetResponse()

    //  更新默认搜索（用工具栏本地 draft，不依赖页根 state）
    setDefaultResponseSearch(responseSearchDraftRef.current)

    // 同步占 busy，避免 setLoading(true) 与 effect 同步 loadingRef 之间的窗口被 MCP 抢占同 token
    loadingRef.current = true
    setLoadingHistory(false)
    setLoading(true)
    setDroppedCount(0)

    // FuzzerRequestProps（loadingRef 已占 busy 后再读，确保 FuzzerIndex 语义正确）
    const httpParams: FuzzerRequestProps = getFuzzerRequestParams()
    previewNetworkRef.current = httpParams
    //如果有新增的代理配置 则存配置项
    checkProxyEndpoints(advancedConfigValue.proxy)
    setRemoteValue(FuzzerRemoteGV.WEB_FUZZ_PROXY, `${advancedConfigValue.proxy}`)
    setRemoteValue(FuzzerRemoteGV.WEB_FUZZ_DNS_Server_Config, JSON.stringify(httpParams.DNSServers))
    setRemoteValue(FuzzerRemoteGV.WEB_FUZZ_DNS_Hosts_Config, JSON.stringify(httpParams.EtcHosts))
    setRemoteValue(FuzzerRemoteGV.FuzzerResMaxNumLimit, JSON.stringify(advancedConfigValue.resNumlimit))
    setRemoteValue(FuzzerRemoteGV.FuzzerNoSystemProxy, advancedConfigValue.noSystemProxy + '')
    setRemoteValue(FuzzerRemoteGV.FuzzerDisableUseConnPool, advancedConfigValue.disableUseConnPool + '')
    setFuzzerTableMaxData(advancedConfigValue.resNumlimit)
    if (retryRef.current) {
      retryRef.current = false
      const retryTaskID = fuzzerTaskId
      if (retryTaskID && (retryTaskID + '').length > 0) {
        const params = { ...httpParams, RetryTaskID: parseInt(retryTaskID + '', 10) }
        const retryParams = _.omit(params, ['Request', 'RequestRaw'])
        ipcRenderer.invoke('HTTPFuzzer', retryParams, tokenRef.current)
        setIsPause(true)
      }
    } else if (matchRef.current) {
      matchRef.current = false
      const matchTaskID = fuzzerTaskId
      const params = { ...httpParams, ReMatch: true, HistoryWebFuzzerId: matchTaskID }
      setLoadingText(t('HTTPFuzzerPage.matchingInProgress'))
      ipcRenderer.invoke('HTTPFuzzer', params, tokenRef.current)
    } else {
      ipcRenderer.invoke('HTTPFuzzer', httpParams, tokenRef.current)
    }
    setHasExtractorRules(!!(httpParams?.Matchers?.length || httpParams?.Extractors?.length))
    onSaveHTTPFuzzerByPageId()
    logger(
      httpFuzzerLog({
        title: t('HTTPFuzzerPage.run_function_end'),
        content: 'submitToHTTPFuzzer',
      }),
    )
  })

  startMcpExecutionRef.current = () => {
    if (!mcpExecutionSlotRef.current.tryStart(props.id, loadingRef.current)) return
    // 后台执行可能早于首次进入视口，不能随后恢复旧历史覆盖本次请求/响应。
    restoreOpRef.current += 1
    // validate 可能异步；在真正 setLoading 前先占 busy，防止 duplex 再入同 token
    loadingRef.current = true
    setNewCurrentPageRef.current = true
    onValidateHTTPFuzzer()
  }

  useEffect(() => {
    const executeMcpWebFuzzerTab = (pageId: string) => {
      if (pageId === props.id) startMcpExecutionRef.current()
    }
    emiter.on('onExecuteWebFuzzerTab', executeMcpWebFuzzerTab)
    startMcpExecutionRef.current()
    return () => {
      emiter.off('onExecuteWebFuzzerTab', executeMcpWebFuzzerTab)
    }
  }, [props.id, onValidateHTTPFuzzer])

  /**保存当前页面的历史数据 */
  const onSaveHTTPFuzzerByPageId = useMemoizedFn(() => {
    const currentItem: PageNodeItemProps | undefined = queryPagesDataById(YakitRoute.HTTPFuzzer, props.id)
    if (!currentItem) return
    const cacheData = getFuzzerProcessedCacheData([currentItem])[0]
    if (!cacheData) return
    const pageData: FuzzerConfig = {
      PageId: cacheData.id,
      Type: 'page',
      Config: JSON.stringify(cacheData),
    }
    const params: SaveFuzzerConfigRequest = {
      Data: [pageData],
    }
    apiSaveFuzzerConfig(params).catch(() => {})
  })

  const [isPause, setIsPause] = useState<boolean>(true) // 暂停或继续请求标识
  const resumeAndPause = useMemoizedFn(async () => {
    try {
      if (!taskIDRef.current) return
      await ipcRenderer.invoke(
        'HTTPFuzzer',
        { PauseTaskID: taskIDRef.current, IsPause: isPause, SetPauseStatus: true },
        tokenRef.current,
      )
      setLoading(!isPause)
      setIsPause(!isPause)
    } catch (error) {
      yakitFailed(error + '')
    }
  })

  // 目前按钮处于继续状态
  const canPlayAgain = useMemo(() => {
    return !loading && !isPause
  }, [isPause, loading])
  // 目前按钮处于发送请求状态。拉历史时不算可发送，避免文案被改回 sending packets
  const isbuttonIsSendReqStatus = useMemo(() => {
    return !loading && !loadingHistory && isPause
  }, [loading, loadingHistory, isPause])
  useEffect(() => {
    if (isbuttonIsSendReqStatus) {
      setLoadingText('sending packets')
    }
  }, [isbuttonIsSendReqStatus])

  // 发包/暂停/加载历史/AI 审阅期间锁住页签，避免后台淘汰导致中断或丢状态
  const shouldPinKeepAlive = !isbuttonIsSendReqStatus || casualReviewQueue.length > 0
  useEffect(() => {
    if (!props.id || !shouldPinKeepAlive) return
    return pinSubPageKeepAlive(props.id)
  }, [props.id, shouldPinKeepAlive])

  const cancelCurrentHTTPFuzzer = useMemoizedFn(async () => {
    // Send cancellation before unlocking the UI so a fresh send follows it over IPC.
    const cancellation = ipcRenderer.invoke('cancel-HTTPFuzzer', tokenRef.current)
    restoreOpRef.current += 1
    streamRunRef.current?.finish('cancel')
    // 列表查询阶段可能还没有 active run，不能仅依赖 onEnd 解锁。
    setLoadingHistory(false)
    setLoading(false)
    setIsPause(true)
    setLoadingText('sending packets')
    runtimeIdRef.current = ''
    // cancel 后主进程 end 事件不再送达；须在此释放 MCP 槽位，否则 inFlight 永久卡住、
    // 残留 FuzzerIndex 还会污染后续手动发送 / 导出调试 YAML
    mcpExecutionSlotRef.current.release()
    loadingRef.current = false
    try {
      await cancellation
    } catch (error) {
      yakitFailed(error + '')
    }
  })
  const dCountRef = useRef<number>(0)
  const tokenRef = useRef<string>('')
  const taskIDRef = useRef<string>('')
  const runtimeIdRef = useRef<string>('')
  /**
   * AI `http_flow_fuzz_status` 当前过滤展示的 `runtime_id`（单条）：
   * - 由 `registerWebFuzzerPageOnAIFuzzStatus` 在 fuzzer 页签内注册的处理器更新；
   * - 为空时表示「全部 AI 会话流量」聚合视图，使用 `allAiFuzzRuntimeIds` 的 union；
   * - 右侧 AI 发包 tab：`HTTPFlowRealTimeTableAndEditor` 按生效的 `runtime_id` 拉 history；
   * - 当存在该值时，`renderHistoryAnalysis` 也优先采用它作为流量分析抽屉的 `runtimeId`。
   */
  const [aiFuzzRuntimeId, setAiFuzzRuntimeId] = useState<string>('')
  /**
   * 整个会话期间 AI 推过的所有 `runtime_id` 累积集合（去重、保留首次出现顺序）。
   * 用于：清掉单条 tag 后，AI 发包 tab 切换为「会话全部 runtime_id 的聚合视图」。
   */
  const [allAiFuzzRuntimeIds, setAllAiFuzzRuntimeIds] = useState<string[]>([])
  /**
   * 右侧响应区当前选中来源：
   * - 用户点击「发送请求」时切到 `manual`；AI `http_flow_fuzz_status` 推送时切到 `ai`；
   * - 两个 tab 的 disable 条件：手动 tab 没发过包（`cachedTotal === 0 && !loading`）则禁用（单条响应时 `cachedTotal === 1`，仍可选中）；
   *   AI tab 没收到过任何 `runtime_id`（`allAiFuzzRuntimeIds` 为空）则禁用。
   */
  const [responseSource, setResponseSource] = useState<'manual' | 'ai'>('manual')
  const registerHTTPFuzzerStream = useMemoizedFn((token: string) => {
    const dataToken = `${token}-data`
    const errToken = `${token}-error`
    const endToken = `${token}-end`

    const flushFirstResponse = () => {
      if (!run.state.firstResponseDirty || !run.state.pendingFirstResponse) return
      if (!inViewportRef.current) return
      const src = run.state.pendingFirstResponse
      setFirstResponse({
        ...src,
        Headers: src.Headers ? src.Headers.slice() : [],
        RandomChunkedData: src.RandomChunkedData ? src.RandomChunkedData.slice() : [],
      })
      run.state.firstResponseDirty = false
    }

    const markFirstResponse = (rsp: FuzzerResponse, immediate = false) => {
      run.state.pendingFirstResponse = rsp
      run.state.firstResponseDirty = true
      if (!inViewportRef.current) return
      // 首包立即刷一次，避免响应区长时间空白；后续 upsert 走 throttle
      if (immediate) flushFirstResponse()
    }

    const updateData = () => {
      if (run.state.count <= 0) {
        return
      }

      if (
        failedFuzzerRef.current.length +
          successFuzzerRef.current.length +
          run.state.failedCount +
          run.state.successCount +
          fuzzerResChartDataBufferRef.current.length ===
        0
      ) {
        return
      }
      successCountRef.current = run.state.successCount
      failedCountRef.current = run.state.failedCount
      // 非当前可见 Tab：数据仍写入 ref，暂停 UI 刷新，切回时再 flush
      if (!inViewportRef.current) {
        return
      }
      setFailedCount(run.state.failedCount)
      setSuccessCount(run.state.successCount)
      setFuzzerListVersion((v) => v + 1)
      flushFirstResponse()
    }

    // 淘汰行在表格节流刷新前仍可能挂在界面上，字节需保底存活一段时间，避免点到旧行时编辑器内容为空
    const RELEASE_GRACE_MS = 2000
    const releaseQueue: { item: FuzzerResponse; at: number }[] = []
    let releaseTimer: NodeJS.Timeout | null = null
    const scheduleRelease = (item: FuzzerResponse) => {
      releaseQueue.push({ item, at: Date.now() })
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
            const { item } = releaseQueue.shift()!
            item.RequestRaw = null as unknown as Uint8Array
            item.ResponseRaw = null as unknown as Uint8Array
            // 淘汰之后同一条流又来了一包，会按原 UUID 重新插入。这时不能再删库。
            const uuid = item.UUID
            const cameBack =
              !!uuid &&
              (successFuzzerRef.current.some((row) => row.UUID === uuid) ||
                failedFuzzerRef.current.some((row) => row.UUID === uuid))
            if (!cameBack && item.RawScope && uuid) void fuzzerRawStore.deleteUuid(item.RawScope, uuid)
            batch--
          }
        }, 500)
      }
    }
    const dropOldest = (list: FuzzerResponse[]) => {
      if (list.length <= fuzzerTableMaxDataRef.current) return
      const oldest = list.shift()
      if (!oldest) return
      addListResponseBytes(-(oldest.BodyLength || 0))
      scheduleRelease(oldest)
    }

    const run = createHTTPFuzzerRun({
      onUpdate: updateData,
      onEnd: (reason) => {
        dCountRef.current = 0
        taskIDRef.current = ''
        retryRef.current = false
        matchRef.current = false
        setIsPause(true)
        setLoadingHistory(false)
        setLoading(false)
        setLoadingText('sending packets')
        stop()
        if (reason !== 'complete') {
          setNewCurrentPageRef.current = false
          return
        }
        if (setNewCurrentPageRef.current) {
          setNewCurrentPageRef.current = false
          getNewCurrentPage()
        } else {
          syncTotal()
        }
      },
    })
    streamRunRef.current = run

    ipcRenderer.on(errToken, (e, details) => {
      if (!run.isActive()) return
      yakitNotify('error', `${t('HTTPFuzzerPage.fuzzTestRequestFailed')}${details}`)
      run.finish('error')
    })

    ipcRenderer.on(dataToken, (e: any, data: any) => {
      if (!run.isActive()) return
      taskIDRef.current = data.TaskId

      if (runtimeIdRef.current) {
        if (!runtimeIdRef.current.includes(data.RuntimeID)) {
          runtimeIdRef.current = runtimeIdRef.current + ',' + data.RuntimeID
        }
      } else {
        runtimeIdRef.current = data.RuntimeID
      }

      if (run.state.count === 0) {
        // 重置extractedMap
        reset()
      }
      let r = {
        // 6.16
        ...data,
        Headers: data.Headers || [],
        UUID: data.UUID || randomString(16), // 新版yakit,成功和失败的数据都有UUID,旧版失败的数据没有UUID,兼容
        Count: run.state.count++,
        cellClassName: '',
      } as FuzzerResponse
      if (data.MatchedByMatcher) {
        const colors = filterColorTag(data.HitColor) || undefined
        r.cellClassName = colors
      }

      const rawScope = fuzzerPageScope(props.id)
      const tryUpsertByUUID = (list: FuzzerResponse[], item: FuzzerResponse): boolean => {
        if (!item.UUID) return false
        const idx = list.findIndex((i) => i.UUID === item.UUID)
        if (idx < 0) return false

        const existed = list[idx]
        const keepCount = existed.Count
        const existedChunks = existed.RandomChunkedData || []
        const nextChunks = item.RandomChunkedData || []

        // Streaming updates may send `ResponseRaw` only on the first packet (header),
        // and keep it empty afterwards. Preserve the first header to avoid UI losing it.
        const prevRequestRaw = existed.RequestRaw
        const prevResponseRaw = existed.ResponseRaw
        const prevHeaders = existed.Headers
        const prevContentType = existed.ContentType
        const prevStatusCode = existed.StatusCode
        const prevBodyLength = existed.BodyLength || 0
        const prevRawScope = existed.RawScope
        const prevRawVersion = existed.RawVersion

        Object.assign(existed, item)
        existed.Count = keepCount
        // 后续包通常不带这两个字段。先放回去，有新正文时 saveFuzzerRaw 再把版本加一。
        if (prevRawScope) existed.RawScope = prevRawScope
        existed.RawVersion = prevRawVersion

        if ((!existed.RequestRaw || existed.RequestRaw.length === 0) && prevRequestRaw?.length) {
          existed.RequestRaw = prevRequestRaw
        }
        if ((!existed.ResponseRaw || existed.ResponseRaw.length === 0) && prevResponseRaw?.length) {
          existed.ResponseRaw = prevResponseRaw
        }
        if ((!existed.Headers || existed.Headers.length === 0) && prevHeaders?.length) {
          existed.Headers = prevHeaders
        }
        if (!existed.ContentType && prevContentType) {
          existed.ContentType = prevContentType
        }
        if (!existed.StatusCode && prevStatusCode) {
          existed.StatusCode = prevStatusCode
        }

        if (nextChunks.length > 0) {
          const merged = existedChunks.slice()
          // 去重 key 同时纳入 Direction：请求分块与响应增量可能复用相同的 Index 序列，
          // 仅按 Index 去重会把响应 chunk 当成请求 chunk 的重复而丢弃。
          const existedKeys = new Set<string>(
            merged
              .map((c) => `${Number(c?.Index)}-${c?.Direction ?? ChunkedDataDirection.UNSPECIFIED}`)
              .filter((k) => !k.startsWith('NaN-')),
          )
          nextChunks.forEach((c) => {
            const id = Number(c?.Index)
            if (!Number.isFinite(id)) return
            const key = `${id}-${c?.Direction ?? ChunkedDataDirection.UNSPECIFIED}`
            if (existedKeys.has(key)) return
            merged.push(c)
            existedKeys.add(key)
          })
          if (merged.length > 2048) {
            existed.RandomChunkedData = merged.slice(merged.length - 2048)
            existed.ChunkedDataTruncated = true
          } else {
            existed.RandomChunkedData = merged
          }
        }

        saveFuzzerRaw(rawScope, existed)
        addListResponseBytes((existed.BodyLength || 0) - prevBodyLength)
        const first = getFirstResponse()
        if (first?.UUID && first.UUID === existed.UUID) {
          // 原地 mutate 后标记脏，由 updateData 节流刷新引用
          markFirstResponse(existed)
        }
        return true
      }

      let isNewRow = true
      if (data.Ok) {
        const upserted = tryUpsertByUUID(successFuzzerRef.current, r) || tryUpsertByUUID(failedFuzzerRef.current, r)
        if (upserted) {
          isNewRow = false
        } else {
          run.state.successCount++
          successCountRef.current = run.state.successCount
          saveFuzzerRaw(rawScope, r)
          successFuzzerRef.current.push(r)
          addListResponseBytes(r.BodyLength || 0)
          dropOldest(successFuzzerRef.current)
        }
      } else {
        const upserted = tryUpsertByUUID(failedFuzzerRef.current, r) || tryUpsertByUUID(successFuzzerRef.current, r)
        if (upserted) {
          isNewRow = false
        } else {
          run.state.failedCount++
          failedCountRef.current = run.state.failedCount
          saveFuzzerRaw(rawScope, r)
          failedFuzzerRef.current.push(r)
          addListResponseBytes(r.BodyLength || 0)
          dropOldest(failedFuzzerRef.current)
        }
      }

      if (isNewRow && !getFirstResponse().UUID) {
        markFirstResponse(r, true)
      }

      if (isNewRow) {
        fuzzerResChartDataBufferRef.current.push({
          Count: (r.Count as number) + 1,
          TLSHandshakeDurationMs: +r.TLSHandshakeDurationMs,
          TCPDurationMs: +r.TCPDurationMs,
          ConnectDurationMs: +r.ConnectDurationMs,
          DurationMs: +r.DurationMs,
        } as FuzzerResChartData)
        if (fuzzerResChartDataBufferRef.current.length > 5000) {
          fuzzerResChartDataBufferRef.current.shift()
        }
      }

      r = null as unknown as FuzzerResponse

      if (run.state.successCount + run.state.failedCount >= 1) {
        run.update()
      } else {
        updateData()
      }
    })

    ipcRenderer.on(endToken, () => {
      run.finish('complete', 500)
      // A MCP execution is identified by FuzzerIndex. Release the slot only
      // after the normal fuzzer completion event, so a queued command cannot
      // overwrite that identifier while this task is still being persisted.
      if (mcpExecutionSlotRef.current.release()) {
        queueMicrotask(() => startMcpExecutionRef.current())
      }
      stop()
      logger(httpFuzzerLog({ content: t('HTTPFuzzerPage.send_complete'), status: 'end' }))
    })

    return () => {
      run.dispose()
      streamRunRef.current = null
      if (releaseTimer) clearInterval(releaseTimer)
      releaseQueue.length = 0
      ipcRenderer.invoke('cancel-HTTPFuzzer', token)
      ipcRenderer.removeAllListeners(errToken)
      ipcRenderer.removeAllListeners(dataToken)
      ipcRenderer.removeAllListeners(endToken)
      void fuzzerRawStore.deleteScope(fuzzerPageScope(props.id))
    }
  })

  useEffect(() => {
    return () => {
      restoreOpRef.current += 1
      streamCleanupRef.current?.()
      streamCleanupRef.current = undefined
    }
  }, [])

  const [extractedMap, { setAll, reset }] = useMap<string, string>()
  useEffect(() => {
    const handleFetchExtracted = (_: unknown, data: { type: string; extractedMap: Map<string, string> }) => {
      if (data.type === 'fuzzer') {
        setExtractedMap(data.extractedMap)
      }
    }
    ipcRenderer.on('fetch-extracted-to-table', handleFetchExtracted)
    return () => {
      ipcRenderer.removeListener?.('fetch-extracted-to-table', handleFetchExtracted)
    }
  }, [])

  useEffect(() => {
    // 监听每次发送请求里的丢弃包数量
    const handleSetDroppedCount = (content: string) => {
      try {
        const data: WebFuzzerDroppedProps = JSON.parse(content)
        // data.fuzzer_index 存在代表是序列的丢弃数据
        if (data.fuzzer_index) return
        if (data.fuzzer_tab_index === props.id) {
          setDroppedCount(Number(data.discard_count) || 0)
        }
      } catch (error) {}
    }
    emiter.on('onGetDiscardPackageCount', handleSetDroppedCount)
    return () => {
      emiter.off('onGetDiscardPackageCount', handleSetDroppedCount)
    }
  }, [props.id])

  const setExtractedMap = useMemoizedFn((extractedMap: Map<string, string>) => {
    if (inViewport) setAll(extractedMap)
  })
  const onlyOneResponse = useMemo(() => {
    return failedFuzzer.length + successFuzzer.length === 1
  }, [failedFuzzer, successFuzzer])

  // 编辑器改动过请求草稿且尚未重新发包时，重挂不应用旧历史覆盖用户编辑
  const hasUnsentRequestEditRef = useRef(false)
  const flushFuzzerSettingInfoRef = useRef<() => void>(() => {})
  // 必须在 useDebounceFn 之前注册：ahooks useDebounceFn 内部 useUnmount 会先 cancel，提前注册才能先 flush 再 cancel
  useEffect(() => {
    return () => flushFuzzerSettingInfoRef.current()
  }, [])
  const {
    run: sendFuzzerSettingInfo,
    flush: flushFuzzerSettingInfo,
    cancel: cancelFuzzerSettingInfo,
  } = useDebounceFn(
    () => {
      const webFuzzerPageInfo: WebFuzzerPageInfoProps = {
        pageId: props.id,
        advancedConfigValue,
        request: requestRef.current,
        advancedConfigShow,
        hotPatchCode: hotPatchCodeRef.current,
        browserTransformSelection,
        lastSelectedHistory: {
          id: hasUnsentRequestEditRef.current ? undefined : getCurrentSelectId(),
          showAll: getShowAll(),
        },
      }
      onUpdateFuzzerSequenceDueToDataChanges(props.id || '', webFuzzerPageInfo)
    },
    { wait: 500 },
  )
  flushFuzzerSettingInfoRef.current = flushFuzzerSettingInfo
  cancelFuzzerSettingInfoRef.current = cancelFuzzerSettingInfo
  useEffect(() => registerWorkspaceEditor(flushFuzzerSettingInfo), [flushFuzzerSettingInfo])
  useUpdateEffect(() => {
    if (skipRemoteSettingSyncRef.current) {
      skipRemoteSettingSyncRef.current = false
      return
    }
    sendFuzzerSettingInfo()
  }, [advancedConfigValue, browserTransformSelection])

  /**
   * 因为页面数据变化更新fuzzer序列化
   */
  const onUpdateFuzzerSequenceDueToDataChanges = useMemoizedFn((key: string, param: WebFuzzerPageInfoProps) => {
    const currentItem: PageNodeItemProps | undefined = queryPagesDataById(YakitRoute.HTTPFuzzer, key)
    if (!currentItem) return
    const newCurrentItem: PageNodeItemProps = {
      ...currentItem,
      pageParamsInfo: {
        webFuzzerPageInfo: {
          ...(currentItem.pageParamsInfo?.webFuzzerPageInfo || {}),
          pageId: param.pageId,
          advancedConfigValue: {
            ...param.advancedConfigValue,
          },
          advancedConfigShow: {
            ...(param.advancedConfigShow as AdvancedConfigShowProps),
          },
          request: param.request,
          hotPatchCode: param.hotPatchCode,
          browserTransformSelection: param.browserTransformSelection,
          lastSelectedHistory: param.lastSelectedHistory,
        },
      },
    }
    updatePagesDataCacheById(YakitRoute.HTTPFuzzer, { ...newCurrentItem })
  })

  const onChangeHotPatchEnabled = useMemoizedFn((enabled: boolean) => {
    setAdvancedConfigValue((prev) => ({
      ...prev,
      disableHotPatch: !enabled,
    }))
  })

  const hotPatchTrigger = useMemoizedFn(() => {
    emiter.emit('sequenceOrCodeSendSwitchTypeToFuzzer', JSON.stringify({ type: 'hot-patch' }))
  })
  const getShareContent = useMemoizedFn((callback) => {
    const advancedConfiguration = { ...advancedConfigValue }
    delete advancedConfiguration.batchTarget
    const params: ShareValueProps = {
      advancedConfigShow,
      request: requestRef.current,
      advancedConfiguration: advancedConfiguration,
    }
    callback(params)
  })

  const cachedTotal = useMemo(
    () => successFuzzer?.length + failedFuzzer?.length,
    [successFuzzer?.length, failedFuzzer?.length],
  )

  const setNewCurrentPageRef = useRef(false)
  const [currentPage, setCurrentPage] = useState<number>(0)
  const [total, setTotal] = useState<number>(0)
  const [showAll, setShowAll, getShowAll] = useGetSetState<boolean>(false)
  const skipNextSyncTotalRef = useRef(false)
  const buildHistoryQueryParams = useMemoizedFn((pageInt: number, limitInt: number, all: boolean) => {
    return {
      FuzzerTabIndex: all ? '' : props.id,
      Pagination: { Page: pageInt, Limit: limitInt },
    }
  })
  /** 按历史序列位置 pageInt 加载单个历史数据包详情 */
  const getList = useMemoizedFn((pageInt: number) => {
    const opGen = ++restoreOpRef.current
    loadingRef.current = true
    setLoadingHistory(true)
    setLoadingText(t('HTTPFuzzerPage.loadingData'))
    setLoading(true)
    const params = buildHistoryQueryParams(pageInt, 1, showAll)
    ipcRenderer
      .invoke('QueryHistoryHTTPFuzzerTaskEx', params)
      .then((data: { Data: HTTPFuzzerTaskDetail[]; Total: number; Pagination: PaginationSchema }) => {
        if (restoreOpRef.current !== opGen) return
        setTotal(Number(data.Total) || 0)
        if (data.Data.length > 0) {
          loadHistory(data.Data[0].BasicInfo.Id)
        } else {
          loadingRef.current = false
          setLoadingHistory(false)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (restoreOpRef.current !== opGen) return
        loadingRef.current = false
        setLoading(false)
        setLoadingHistory(false)
        failed(t('YakitNotification.loadFailed', { error: err + '' }))
      })
  })
  /** 上一个数据包：到第一条时禁用 */
  const onPrePage = useMemoizedFn(() => {
    setCurrentPage(currentPage - 1)
    getList(currentPage - 1)
  })
  /** 下一个数据包：到最后一条或没有历史时禁用 */
  const onNextPage = useMemoizedFn(() => {
    setCurrentPage(currentPage + 1)
    getList(currentPage + 1)
  })
  /** 仅同步 total，不处理 showAll 自动切换 */
  const syncTotal = useMemoizedFn(() => {
    if (skipNextSyncTotalRef.current) {
      skipNextSyncTotalRef.current = false
      return
    }
    ipcRenderer.invoke('QueryHistoryHTTPFuzzerTaskEx', buildHistoryQueryParams(1, 1, showAll)).then((data) => {
      setTotal(Number(data.Total) || 0)
    })
  })
  /**
   * 按 id 在指定作用域（all / 当前 tab）的历史列表中查找其绝对位置并同步 currentPage，
   * 避免上一条/下一条因作用域切换或缓存恢复指向错误记录。
   * 采用「首页大 Limit 命中优先 + 未命中按大 Limit 逐页兜底」：
   * 绝大多数情况下首页一次即可命中；最坏探测次数 ≈ total / LIMIT，相比小 Limit 大幅减少。
   * 注：currentPage 的语义是「选中记录在当前作用域列表中的绝对位置（1..total）」，
   */
  const resyncCurrentPage = useMemoizedFn((id: number, all: boolean) => {
    const LIMIT = 200
    ipcRenderer
      .invoke('QueryHistoryHTTPFuzzerTaskEx', buildHistoryQueryParams(1, LIMIT, all))
      .then((data: { Data: HTTPFuzzerTaskDetail[]; Total: number; Pagination: PaginationSchema }) => {
        const idx = data.Data.findIndex((d) => d.BasicInfo.Id === id)
        if (idx >= 0) {
          setCurrentPage(idx + 1)
          return
        }
        const total = Number(data.Total) || 0
        const maxPage = Math.max(1, Math.ceil(total / LIMIT))
        let p = 2
        const probe = () => {
          if (p > maxPage) {
            // 选中记录已不在当前作用域列表（如被删除），回到未选中态
            setCurrentSelectId(undefined)
            setCurrentPage(0)
            return
          }
          ipcRenderer
            .invoke('QueryHistoryHTTPFuzzerTaskEx', buildHistoryQueryParams(p, LIMIT, all))
            .then((res: { Data: HTTPFuzzerTaskDetail[]; Total: number }) => {
              const i = res.Data.findIndex((d) => d.BasicInfo.Id === id)
              if (i >= 0) {
                setCurrentPage((p - 1) * LIMIT + i + 1)
              } else {
                p += 1
                probe()
              }
            })
        }
        probe()
      })
  })
  useEffect(() => {
    syncTotal()
  }, [showAll])

  useUpdateEffect(() => {
    hasUnsentRequestEditRef.current = false
  }, [currentSelectId])

  useUpdateEffect(() => {
    sendFuzzerSettingInfo()
  }, [currentSelectId, showAll])

  /**
   * 初次加载且可见时恢复上次的历史选中状态：
   * 1. 从页面缓存读取上次的 {id, showAll}，先同步「查看全部」开关；
   * 2. 有 id 则先探测该记录是否仍存在，存在才恢复选中并加载，不存在则清掉缓存的脏 id；
   * 3. 没有 id（上次无选中）只恢复 showAll，不自动选中。
   */
  const autoSelectHistoryRef = useRef(false)
  useEffect(() => {
    if (autoSelectHistoryRef.current) return
    if (!inViewport) return
    autoSelectHistoryRef.current = true
    // 新任务或手动历史操作已开始时，首次显示也不再自动恢复旧选中记录。
    if (restoreOpRef.current !== 0) return

    const last = initWebFuzzerPageInfo().lastSelectedHistory
    if (!last) return
    setShowAll(last.showAll)
    if (!last.id) return
    const id = last.id
    const opGen = restoreOpRef.current

    /** 记录已不存在时，清掉缓存里的脏 id（保留 showAll）并提示用户 */
    const clearStaleId = () => {
      if (restoreOpRef.current !== opGen) return
      const current = queryPagesDataById(YakitRoute.HTTPFuzzer, props.id)
      if (!current?.pageParamsInfo.webFuzzerPageInfo) return
      updatePagesDataCacheById(YakitRoute.HTTPFuzzer, {
        ...current,
        pageParamsInfo: {
          ...current.pageParamsInfo,
          webFuzzerPageInfo: {
            ...current.pageParamsInfo.webFuzzerPageInfo,
            lastSelectedHistory: { id: undefined, showAll: last.showAll },
          },
        },
      })
      yakitNotify('warning', t('HTTPFuzzerPage.historyNotFound'))
    }

    // 先探测这条历史是否仍存在（可能已被删除），存在才恢复，避免 loadHistory 拿到空数据卡 loading。
    // 探测期间用户可能发送新请求或切换历史，这些都会自增 restoreOpRef。
    // 迟到回调须核对操作版本，避免销毁当前响应流。
    // 只有响应里明确没有记录才清缓存；超时、断连等错误只提示，保留选中状态，下次进入可再恢复。
    ipcRenderer
      .invoke('GetHistoryHTTPFuzzerTask', { Id: id })
      .then((data: { OriginRequest?: HistoryHTTPFuzzerTask }) => {
        if (restoreOpRef.current !== opGen) return
        if (!data?.OriginRequest) {
          clearStaleId()
          return
        }
        loadHistory(id)
        // currentPage 是位置信息、不能记缓存，按 id 在当前作用域重新查位置同步
        resyncCurrentPage(id, last.showAll)
      })
      .catch(() => {
        if (restoreOpRef.current !== opGen) return
        yakitNotify('warning', t('HTTPFuzzerPage.historyRestoreFailed'))
      })
  }, [inViewport])

  const webFuzzerNewEditorRef = useRef<any>()

  /**
   * @@description 获取高级配置中的Form values
   */
  const onGetFormValue = useMemoizedFn((val: AdvancedConfigValueProps) => {
    const newValue: AdvancedConfigValueProps = {
      ...val,
      fuzzTagMode: val.fuzzTagMode === undefined ? 'standard' : val.fuzzTagMode,
      fuzzTagSyncIndex: !!val.fuzzTagSyncIndex,
      minDelaySeconds: val.minDelaySeconds ? Number(val.minDelaySeconds) : 0,
      maxDelaySeconds: val.maxDelaySeconds ? Number(val.maxDelaySeconds) : 0,
      timeout: val.timeout ? Number(val.timeout) : 0,
      dialTimeoutSeconds: val.dialTimeoutSeconds ? Number(val.dialTimeoutSeconds) : 0,
      repeatTimes: val.repeatTimes ? Number(val.repeatTimes) : 0,
      randomChunkedMinLength: val.randomChunkedMinLength
        ? Number(val.randomChunkedMinLength)
        : defaultAdvancedConfigValue.randomChunkedMinLength,
      randomChunkedMaxLength: val.randomChunkedMaxLength
        ? Number(val.randomChunkedMaxLength)
        : defaultAdvancedConfigValue.randomChunkedMaxLength,
      randomChunkedMinDelay: val.randomChunkedMinDelay
        ? Number(val.randomChunkedMinDelay)
        : defaultAdvancedConfigValue.randomChunkedMinDelay,
      randomChunkedMaxDelay: val.randomChunkedMaxDelay
        ? Number(val.randomChunkedMaxDelay)
        : defaultAdvancedConfigValue.randomChunkedMaxDelay,
    }
    setAdvancedConfigValue(newValue)
  })

  const httpResponse: FuzzerResponse = useMemo(() => {
    return redirectedResponse ? redirectedResponse : _firstResponse
  }, [redirectedResponse, _firstResponse])
  /**多条数据返回的第一条数据 */
  const multipleReturnsHttpResponse: FuzzerResponse = useMemo(() => {
    return successFuzzer.length > 0 ? successFuzzer[0] : emptyFuzzer
  }, [successFuzzer])

  const onShowResponseMatcherAndExtraction = useMemoizedFn((params: ShowResponseMatcherAndExtractionProps) => {
    try {
      const { activeType, activeKey, order } = params
      setShowMatcherAndExtraction(true)
      setActiveType(activeType)

      switch (activeType) {
        case 'extractors':
          setActiveKey(activeKey)
          break
        case 'matchers':
          setDefActiveKeyAndOrder({
            order: order || 0,
            defActiveKey: activeKey,
          })
          break
        default:
          break
      }
    } catch (err) {
      debugToPrintLog(err)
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
  const onChangeHotPatchCode = useMemoizedFn((v: string) => {
    setHotPatchCodeRef(v)
    sendFuzzerSettingInfo()
  })
  const setHotPatchCode = useMemoizedFn((v: string) => {
    onChangeHotPatchCode(v)
    setRefreshTrigger((previous) => !previous)
    sendFuzzerSettingInfo()
  })
  const onChangeHotPatchCodeWithParamGetter = useMemoizedFn((v: string) => {
    hotPatchCodeWithParamGetterRef.current = v
    setTimeout(() => {
      if (webFuzzerNewEditorRef.current?.reqEditor) {
        setEditorContext(webFuzzerNewEditorRef.current.reqEditor, 'hotPatchCodeWithParam', v)
      }
    }, 500)
  })
  const setHotPatchCodeWithParamGetter = useMemoizedFn((v: string) => {
    onChangeHotPatchCodeWithParamGetter(v)
    sendFuzzerSettingInfo()
  })
  const onSetRequest = useMemoizedFn((i: string) => {
    if (i !== requestRef.current) {
      hasUnsentRequestEditRef.current = true
    }
    requestRef.current = i
    sendFuzzerSettingInfo()
  })

  const onApplyApiDocRequest = useMemoizedFn((request: string, isHttps: boolean) => {
    requestRef.current = request
    isHttpsRef.current = isHttps
    setAdvancedConfigValue((prev) => ({ ...prev, isHttps }))
    refreshRequest()
    sendFuzzerSettingInfo()
  })

  const onCasualReplaceReviewEnqueued = useMemoizedFn((payload: WebFuzzerCasualReplaceReviewPayload) => {
    /** 提案与基线完全一致时不入队，避免 mount→自动 done 闪一帧 overlay */
    const incoming = payload.change.request?.raw ?? ''
    const normIncoming = String(incoming).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    const normOriginal = String(payload.original ?? '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
    if (normOriginal === normIncoming) {
      if (casualReviewSessionIdRef.current != null) {
        setCasualReviewQueue([])
        casualReviewSessionIdRef.current = null
      }
      return
    }

    if (casualReviewSessionIdRef.current == null) {
      casualReviewQueueIdRef.current += 1
      casualReviewSessionIdRef.current = `r-${casualReviewQueueIdRef.current}`
    }
    const id = casualReviewSessionIdRef.current
    setCasualReviewQueue([{ id, payload }])
  })

  const onCasualRoundApplyMerged = useMemoizedFn((mergedRaw: string, done?: boolean) => {
    const head = casualReviewQueue[0]
    if (!head) return
    applyHttpFuzzRequestChangeToWebFuzzerPage(
      props.id,
      {
        ...head.payload.change,
        request: { ...head.payload.change.request, raw: mergedRaw },
      },
      { skipReplaceDedup: true },
    )
    setCasualEditorApplyNonce((n) => n + 1)
    if (done) {
      setCasualReviewQueue([])
      casualReviewSessionIdRef.current = null
    }
  })

  useLayoutEffect(() => {
    if (!props.id) return
    const unregisterApply = registerWebFuzzerPageApplyRequestFromCard(props.id, (raw, extras) => {
      if (extras?.isHttps !== undefined) {
        setAdvancedConfigValue((prev) => {
          if (prev.isHttps === extras.isHttps) return prev
          return {
            ...prev,
            isHttps: extras.isHttps!,
            ...(!extras.isHttps
              ? {
                  isGmTLS: false,
                  randomJA3: false,
                }
              : {}),
          }
        })
      }
      onSetRequest(raw)
      refreshRequest()
    })
    const unregisterGet = registerWebFuzzerPageGetRequestString(props.id, () => requestRef.current)
    const unregisterGetIsHttps = registerWebFuzzerPageGetIsHttps(props.id, () => isHttpsRef.current)
    const unregisterCasualReview = registerWebFuzzerPageCasualReplaceReview(props.id, onCasualReplaceReviewEnqueued)
    const unregisterAIFuzzStatus = registerWebFuzzerPageOnAIFuzzStatus(props.id, (runtimeId) => {
      if (!runtimeId) return
      // 追加到会话累积集合（去重保序）
      setAllAiFuzzRuntimeIds((prev) => (prev.includes(runtimeId) ? prev : [...prev, runtimeId]))
      // 当前过滤切到该最新 runtime_id；自动切到 AI 发包 tab
      setAiFuzzRuntimeId(runtimeId)
      setResponseSource('ai')
    })
    return () => {
      unregisterApply()
      unregisterGet()
      unregisterGetIsHttps()
      unregisterCasualReview()
      unregisterAIFuzzStatus()
    }
  }, [props.id, onSetRequest, refreshRequest, onCasualReplaceReviewEnqueued])
  const onInsertYakFuzzerFun = useMemoizedFn(() => {
    if (webFuzzerNewEditorRef.current) onInsertYakFuzzer(webFuzzerNewEditorRef.current.reqEditor)
  })
  const checkRedirect = useMemo(() => {
    const arr = httpResponse?.Headers || []
    for (let index = 0; index < arr.length; index++) {
      const element = arr[index]
      if (element.Header.toLocaleLowerCase() === 'Location'.toLocaleLowerCase()) {
        return true
      }
    }
    return false
  }, [httpResponse])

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

  const requestWidth = Number(firstNodeSize?.width ?? 0)
  const compact = requestWidth < 600
  const collapseRequestOptions = collapseFuzzerRequestOptions(requestWidth)
  const fuzzTagSettings = useMemo(() => {
    const content = (
      <div className={styles['request-display-options']}>
        <div>
          <span>
            {t('HttpQueryAdvancedConfig.render_fuzz')}
            <Tooltip title={t('HttpQueryAdvancedConfig.compat_mode_tip')}>
              <InformationCircleOutlined size={14} />
            </Tooltip>
          </span>
          <YakitRadioButtons
            size="small"
            buttonStyle="solid"
            options={fuzzTagModeOptions(t)}
            value={fuzzTagMode}
            onChange={(e) => setAdvancedConfigValue((prev) => ({ ...prev, fuzzTagMode: e.target.value }))}
          />
        </div>
        {binarySettingsVisible && (
          <FuzzerBinarySwitches
            showBinary={showBinary}
            foldBinaryFuzztag={foldBinaryFuzztag}
            setFoldBinaryFuzztag={setFoldBinaryFuzztag}
          />
        )}
        {binaryVisible && foldBinaryFuzztag && (
          <div>
            {t('YakitEditor.binaryFoldThreshold')}
            <YakitSelect
              size="small"
              wrapperStyle={{ minWidth: 108 }}
              popupMatchSelectWidth={false}
              aria-label={t('YakitEditor.binaryFoldThreshold')}
              value={binaryFoldThreshold}
              onChange={setBinaryFoldThreshold}
              options={fuzzerBinaryFoldThresholdOptions(t)}
            />
          </div>
        )}
      </div>
    )
    const icon = (
      <svg {...toolbarIcon}>
        <path d="M4 8V4a2 2 0 0 1 2-2h9l5 5v13a2 2 0 0 1-2 2H5M14 2v6h6M5 12q-1 0-1 1.5T3 15q1 0 1 1.5T5 18M10 12q1 0 1 1.5T12 15q-1 0-1 1.5T10 18" />
      </svg>
    )
    return {
      toolbar: <FuzzTagSettingsButton content={content} icon={compact && icon} />,
      quickEdit: <FuzzTagSettingsButton content={content} />,
    }
  }, [
    compact,
    fuzzTagMode,
    showBinary,
    binarySettingsVisible,
    binaryVisible,
    foldBinaryFuzztag,
    binaryFoldThreshold,
    i18nRefresh,
  ])

  const firstNodeExtra = useMemo(() => {
    const privacyLabel = t('YakitButton.privacy_mode')
    return (headerVisibilityToggle?: React.ReactNode) => {
      const preDisabled = !isbuttonIsSendReqStatus || currentPage === 0 || currentPage === 1
      const nextDisabled =
        !isbuttonIsSendReqStatus || !Number(total) || currentPage === 0 || currentPage >= Number(total)

      return (
        <>
          <div className={styles['fuzzer-firstNode-extra']} style={{ gap: collapseRequestOptions ? 2 : undefined }}>
            {collapseRequestOptions && (
              <FuzzerRequestMore
                hex={hex}
                privacy={privacy}
                requestHeadersHidden={requestHeadersHidden}
                setHex={setHex}
                setPrivacy={setPrivacy}
                setRequestHeadersHidden={setRequestHeadersHidden}
              />
            )}
            <div className={styles['fuzzer-flipping-pages']}>
              <ChevronLeftIcon
                className={classNames(styles['chevron-icon'], {
                  [styles['chevron-icon-disable']]: preDisabled,
                })}
                onClick={() => {
                  if (!preDisabled) {
                    onPrePage()
                  }
                }}
              />
              <ChevronRightIcon
                className={classNames(styles['chevron-icon'], {
                  [styles['chevron-icon-disable']]: nextDisabled,
                })}
                onClick={() => {
                  if (!nextDisabled) {
                    onNextPage()
                  }
                }}
              />
            </div>
            {!collapseRequestOptions && (
              <>
                <YakitCheckableTag checked={hex} onChange={setHex} style={{ marginRight: 0 }}>
                  HEX
                </YakitCheckableTag>
                {compact ? (
                  <Tooltip title={privacyLabel} mouseLeaveDelay={0} destroyOnHidden>
                    <YakitButton
                      size="small"
                      type={privacy ? 'primary' : 'outline2'}
                      aria-label={privacyLabel}
                      aria-pressed={privacy}
                      onClick={() => setPrivacy(!privacy)}
                      icon={
                        <svg {...toolbarIcon}>
                          <path d="M12 2Q8 5 4 5v7q0 7 8 10 8-3 8-10V5q-4 0-8-3ZM12 12v5m0-2h2" />
                          <circle cx="12" cy="9.5" r="2.5" />
                        </svg>
                      }
                    />
                  </Tooltip>
                ) : (
                  <YakitCheckableTag checked={privacy} onChange={setPrivacy} style={{ marginRight: 0 }}>
                    {privacyLabel}
                  </YakitCheckableTag>
                )}
              </>
            )}
            {fuzzTagSettings.toolbar}
            {!collapseRequestOptions && headerVisibilityToggle}
            <Tooltip title={t('YakitButton.beautify')} mouseLeaveDelay={0} destroyOnHidden>
              <YakitButton
                icon={compact ? <WandOutlined /> : undefined}
                aria-label={t('YakitButton.beautify')}
                size="small"
                type="outline2"
                onMouseUp={(event) => event.currentTarget.blur()}
                onClick={async () => {
                  if (!requestRef.current) return
                  const beautifyValue = await prettifyPacketCode(requestRef.current)
                  onSetRequest(Uint8ArrayToString(beautifyValue as Uint8Array, 'utf8'))
                  refreshRequest()
                }}
              >
                {!compact && t('YakitButton.beautify')}
              </YakitButton>
            </Tooltip>
            <div className={styles['hot-patch-trigger']} onMouseEnter={() => setHotCodeTemplateMounted(true)}>
              <YakitButton
                size="small"
                type="primary"
                className={styles['hot-patch-trigger-main']}
                onClick={() => hotPatchTrigger()}
              >
                {t('HTTPFuzzerPage.hotReload')}
              </YakitButton>
              {hotCodeTemplateMounted ? (
                <React.Suspense fallback={null}>
                  <HotCodeTemplate
                    type="fuzzer"
                    hotPatchTempLocal={hotPatchTempLocal}
                    onSetHotPatchTempLocal={setHotPatchTempLocal}
                    onClickHotCode={(temp, tempName) => {
                      setHotPatchCode(temp)
                      setSelectedHotPatchTemplateName(tempName || '')
                      hotPatchTrigger()
                    }}
                    onDeleteLocalTempOk={() => {
                      setSelectedHotPatchTemplateName('')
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
                </React.Suspense>
              ) : (
                <YakitButton
                  size="small"
                  type="primary"
                  className={styles['hot-patch-trigger-dropdown']}
                  icon={<ChevronDownOutlined color="currentColor" />}
                  onClick={() => setHotCodeTemplateMounted(true)}
                />
              )}
            </div>
            <YakitPopover
              trigger={'click'}
              classNames={{ root: styles['build-request-popover'] }}
              content={
                <div style={{ width: 400 }}>
                  <Form
                    layout={'vertical'}
                    onFinish={(v) => {
                      setAdvancedConfigValue({
                        ...advancedConfigValue,
                        isHttps: false,
                      })
                      ipcRenderer
                        .invoke('Codec', {
                          ...v,
                          Text: v.Text.trim(),
                        })
                        .then((e) => {
                          if (e?.Result) {
                            requestRef.current = e.Result
                            if (v.Text.includes('https://')) {
                              setAdvancedConfigValue({
                                ...advancedConfigValue,
                                isHttps: true,
                              })
                            }
                            refreshRequest()
                          }
                        })
                        .catch((e) => {
                          failed(e.message)
                        })
                        .finally(() => {})
                    }}
                    size={'small'}
                  >
                    <Form.Item name="Type" initialValue="packet-from-url">
                      <YakitRadioButtons
                        buttonStyle="solid"
                        options={[
                          {
                            value: 'packet-from-url',
                            label: 'URL',
                          },
                          {
                            value: 'packet-from-curl',
                            label: 'cURL',
                          },
                        ]}
                      />
                    </Form.Item>
                    <Form.Item name="Text">
                      <YakitInput size="small" />
                    </Form.Item>
                    <Form.Item style={{ marginBottom: 8, marginTop: 8 }}>
                      <YakitButton type={'primary'} htmlType={'submit'}>
                        {t('HTTPFuzzerPage.buildRequest')}
                      </YakitButton>
                    </Form.Item>
                  </Form>
                </div>
              }
            >
              <YakitButton size={'small'} type={'primary'}>
                {t('HTTPFuzzerPage.buildRequest')}
              </YakitButton>
            </YakitPopover>
          </div>
          <div className={styles['resize-card-icon']} onClick={() => setFirstFull(!firstFull)}>
            {firstFull ? <ArrowsRetractIcon /> : <ArrowsExpandIcon />}
          </div>
        </>
      )
    }
  }, [
    isbuttonIsSendReqStatus,
    currentPage,
    total,
    compact,
    collapseRequestOptions,
    fuzzTagSettings,
    privacy,
    hex,
    requestHeadersHidden,
    hotPatchTempLocal,
    hotCodeTemplateMounted,
    advancedConfigValue,
    firstFull,
    i18nRefresh,
  ])

  const secondNodeTitle = useMemoizedFn(() => {
    return (
      <>
        <SecondNodeTitle
          cachedTotal={cachedTotal}
          onlyOneResponse={onlyOneResponse}
          rsp={httpResponse}
          successFuzzerLength={getSuccessCount()}
          failedFuzzerLength={getFailedCount()}
          showSuccess={showSuccess}
          setShowSuccess={(v) => {
            setShowSuccess(v)
            setQuery(undefined)
          }}
          showConcurrentAndLoad={true}
          selectionByteCount={onlyOneResSelectionByteCount}
        />
      </>
    )
  })

  const matchSubmitFun = useMemoizedFn(() => {
    matchRef.current = true
    setRedirectedResponse(undefined)
    sendFuzzerSettingInfo()
    onValidateHTTPFuzzer()
    setNewCurrentPageRef.current = true
  })

  const onCommitResponseSearch = useMemoizedFn((keyword: string) => {
    setDefaultResponseSearch(keyword)
  })

  const onSetTableQuery = useMemoizedFn((q: HTTPFuzzerPageTableQuery) => {
    setQuery({ ...q })
  })

  const getSuccessResponses = useMemoizedFn(() => successFuzzerRef.current)

  const retryFailedSubmit = useMemoizedFn(() => {
    if (loading) {
      yakitNotify('info', t('HTTPFuzzerPage.waitCurrentTaskFinish'))
      return
    }
    if (failedCountRef.current > 0) {
      retryRef.current = true
      setRedirectedResponse(undefined)
      sendFuzzerSettingInfo()
      onValidateHTTPFuzzer()
      setNewCurrentPageRef.current = true
    } else {
      yakitNotify('info', t('HTTPFuzzerPage.retryNoFailedTask'))
    }
  })

  const matchSubmitFromExtra = useMemoizedFn(() => {
    if (advancedConfigValue.matchers.length > 0) {
      matchSubmitFun()
    } else {
      emiter.emit('onOpenMatchingAndExtractionCard', props.id)
    }
  })

  const secondNodeExtra = useMemoizedFn(() => (
    <>
      <SecondNodeExtra
        onlyOneResponse={onlyOneResponse}
        cachedTotal={cachedTotal}
        rsp={httpResponse}
        isHttps={advancedConfigValue.isHttps}
        request={requestRef.current}
        searchDraftRef={responseSearchDraftRef}
        onCommitSearch={onCommitResponseSearch}
        failedCount={getFailedCount()}
        getSuccessResponses={getSuccessResponses}
        secondNodeSize={secondNodeSize}
        query={query}
        setQuery={onSetTableQuery}
        sendPayloadsType="fuzzer"
        setShowExtra={setShowExtra}
        showResponseInfoSecondEditor={showResponseInfoSecondEditor}
        setShowResponseInfoSecondEditor={setShowResponseInfoSecondEditor}
        showSuccess={showSuccess}
        retrySubmit={retryFailedSubmit}
        isShowMatch={!loading}
        matchSubmit={matchSubmitFromExtra}
        extractedMap={extractedMap}
        pageId={props.id}
        noPopconfirm={isbuttonIsSendReqStatus}
        retryNoPopconfirm={!canPlayAgain}
        cancelCurrentHTTPFuzzer={cancelCurrentHTTPFuzzer}
        resumeAndPause={resumeAndPause}
        onShowAll={jumpHTTPHistoryAnalysis}
      />
      <div className={styles['resize-card-icon']} onClick={() => setSecondFull((prev) => !prev)}>
        {secondFull ? <ArrowsRetractIcon /> : <ArrowsExpandIcon />}
      </div>
    </>
  ))

  /** end 结束后选中最新历史：先取总数，再按升序末位（Page=total, Limit=1）取最新一条 */
  const getNewCurrentPage = useMemoizedFn(() => {
    logger(
      httpFuzzerLog({
        title: t('HTTPFuzzerPage.run_function_start'),
        content: 'getNewCurrentPage',
      }),
    )
    if (showAll) {
      skipNextSyncTotalRef.current = true
      setShowAll(false)
    }
    const unpinSettle = pinSubPageKeepAlive(props.id || '')
    ipcRenderer
      .invoke('QueryHistoryHTTPFuzzerTaskEx', {
        FuzzerTabIndex: props.id,
        Pagination: { Page: 1, Limit: 1, Order: 'desc', OrderBy: 'created_at' },
      })
      .then((data: { Data: HTTPFuzzerTaskDetail[]; Total: number; Pagination: PaginationSchema }) => {
        const t = Number(data.Total) || 0
        setTotal(t)
        if (t <= 0) return
        const latest = data.Data[0]
        if (latest) {
          hasUnsentRequestEditRef.current = false
          setCurrentPage(t)
          setCurrentSelectId(latest.BasicInfo.Id)
          // 同步落盘最新历史 id，避免 .finally(unpinSettle) 立即淘汰后台页签时漏写缓存
          sendFuzzerSettingInfo()
          flushFuzzerSettingInfo()
        }
      })
      .finally(unpinSettle)
    logger(
      httpFuzzerLog({
        title: t('HTTPFuzzerPage.run_function_end'),
        content: 'getNewCurrentPage',
      }),
    )
  })
  // 跳转插件调试页面
  const handleSkipPluginDebuggerPage = async (tempType: 'path' | 'raw') => {
    const requests = getFuzzerRequestParams()
    const params = {
      Requests: { Requests: Array.isArray(requests) ? requests : [getFuzzerRequestParams()] },
      TemplateType: tempType,
    }
    try {
      const { Status, YamlContent } = await ipcRenderer.invoke('ExportHTTPFuzzerTaskToYaml', params)
      if (Status.Ok) {
        setVisibleDrawer(true)
        setPluginDebugCode(YamlContent)
      } else {
        throw new Error(Status.Reason)
      }
    } catch (error) {
      yakitFailed(error + '')
    }
  }
  /**同步WF数据 */
  const onSynWF = useMemoizedFn(() => {
    const m = showYakitModal({
      title: (modalT) => modalT('HTTPFuzzerPage.syncConfig'),
      content: (
        <React.Suspense>
          <WebFuzzerSynSetting pageId={props.id} onClose={() => m.destroy()} />
        </React.Suspense>
      ),
      onCancel: () => m.destroy(),
      footer: null,
      bodyStyle: { padding: 0 },
    })
  })
  const advancedConfigVisible = useCreation(() => {
    switch (advancedConfigShowType) {
      case 'config':
        return advancedConfigShow.config
      case 'rule':
        return advancedConfigShow.rule
      case 'hot-patch':
        return advancedConfigShow['hot-patch']
      case 'api-doc':
        return advancedConfigShow['api-doc']
      case 'ai':
        return advancedConfigShow.ai
      default:
        return false
    }
  }, [advancedConfigShowType, advancedConfigShow])

  useEffect(() => {
    if (advancedConfigShowType === 'ai') {
      setShowFreeChat(true)
    }
  }, [advancedConfigShowType, setShowFreeChat])

  const hotPatchVisible = useCreation(
    () => advancedConfigShowType === 'hot-patch' && advancedConfigVisible,
    [advancedConfigShowType, advancedConfigVisible],
  )
  const apiDocVisible = useCreation(
    () => advancedConfigShowType === 'api-doc' && advancedConfigVisible,
    [advancedConfigShowType, advancedConfigVisible],
  )
  /** 首次打开 API 文档后保活，切走用 visible 隐藏，避免 doc 会话状态丢失 */
  const [apiDocKeepAlive, setApiDocKeepAlive] = useState(false)
  useEffect(() => {
    if (apiDocVisible) setApiDocKeepAlive(true)
  }, [apiDocVisible])
  /** 首次打开热加载后保活 */
  const [hotPatchKeepAlive, setHotPatchKeepAlive] = useState(false)
  useEffect(() => {
    if (hotPatchVisible) setHotPatchKeepAlive(true)
  }, [hotPatchVisible])
  /** AI 侧栏展示时，与热加载一样允许拖动顶部分栏宽度 */
  const aiTopPanelResizable = useCreation(
    () => advancedConfigShowType === 'ai' && advancedConfigVisible,
    [advancedConfigShowType, advancedConfigVisible],
  )
  const defaultTopPanelFirstRatio = useMemo(() => (i18n.language.startsWith('zh') ? '300px' : '460px'), [i18n.language])
  const [hotPatchTopPanelFirstRatio, setHotPatchTopPanelFirstRatio] = useState<string>(defaultTopPanelFirstRatio)
  const topPanelFirstRatio = useCreation(() => {
    if (!advancedConfigVisible) {
      return '0px'
    }
    return hotPatchVisible || aiTopPanelResizable ? hotPatchTopPanelFirstRatio : defaultTopPanelFirstRatio
  }, [
    advancedConfigVisible,
    hotPatchVisible,
    aiTopPanelResizable,
    hotPatchTopPanelFirstRatio,
    defaultTopPanelFirstRatio,
  ])

  const onTopPanelResize = useMemoizedFn(({ firstSizeNum }) => {
    if (!hotPatchVisible && !aiTopPanelResizable) return
    setHotPatchTopPanelFirstRatio(`${firstSizeNum}px`)
  })

  useShortcutKeyTrigger(
    'sendRequest*httpFuzzer',
    useMemoizedFn(() => {
      if (canTriggerSendShortcut(inViewport, isbuttonIsSendReqStatus, loadingHistory)) {
        sendRequest()
      }
    }),
  )

  const { start, stop } = useLogger(
    (logFn) => {
      // 日志超过一万条，记录长度
      if (successFuzzerRef.current.length < 10000 && failedFuzzerRef.current.length < 10000) return
      logFn(
        httpFuzzerLog({
          title: t('HTTPFuzzerPage.success_and_failure_length'),
          content: t('HTTPFuzzerPage.success_and_failure_length', {
            success: successFuzzerRef.current.length,
            failed: failedFuzzerRef.current.length,
          }),
        }),
      )
    },
    [],
    { immediate: false },
  )

  /**
   * AI 发包 tab 实际拉表的 `runtimeId`：
   * - `aiFuzzRuntimeId` 存在 → 单条过滤；
   * - 否则用 `allAiFuzzRuntimeIds` 的逗号串作为聚合视图；
   * - `HTTPFlowRealTimeTableAndEditor` 内部 `getRunTimeIdObj` 会自动按 `,` 拆成 `RuntimeIDs[]`。
   */
  const effectiveAiRuntimeId = useMemo(() => {
    if (aiFuzzRuntimeId) return aiFuzzRuntimeId
    return allAiFuzzRuntimeIds.join(',')
  }, [aiFuzzRuntimeId, allAiFuzzRuntimeIds])

  /** AI tab 顶部的运行时过滤标签：只在单条模式下展示，点 X 切回到会话聚合视图；窄宽度下由表头布局与 ellipsis 收窄。 */
  const aiFilterTagDom = useMemo(() => {
    if (!aiFuzzRuntimeId) return null
    return (
      <span style={{ display: 'flex', minWidth: 0, maxWidth: '100%', overflow: 'hidden' }}>
        <Tooltip title={aiFuzzRuntimeId} placement="top">
          <YakitTag
            color="info"
            closable
            onClose={() => setAiFuzzRuntimeId('')}
            style={{ minWidth: 0, maxWidth: '100%', overflow: 'hidden' }}
          >
            <span className="content-ellipsis">{aiFuzzRuntimeId}</span>
          </YakitTag>
        </Tooltip>
      </span>
    )
  }, [aiFuzzRuntimeId])

  /**
   * AI 发包 tab 的精简列：仅展示 序号 / 方法 / 状态码 / Host / IP / 操作；
   * 其余列由 `defaultExcludeColumnsKey` 一次性排除，避免被全局列设置覆盖。
   *（`Payloads` 等由 HTTPFlowTable 内 `noColumnsKey` 另行合并。）
   */
  const aiFuzzTableExcludeColumnsKey = useMemo(
    () => [
      'Url',
      'Path',
      'FromPlugin',
      'Tags',
      'BodyLength',
      'HtmlTitle',
      'GetParamsTotal',
      'ContentType',
      'PathSuffix',
      'DurationMs',
      'UpdatedAt',
      'RequestSizeVerbose',
    ],
    [],
  )

  const sendRequest = useMemoizedFn(() => {
    logger(
      httpFuzzerLog({
        status: 'start',
        content: t('HTTPFuzzerPage.send_request'),
      }),
    )
    const { repeatTimes, resNumlimit, concurrent } = advancedConfigValue
    logger(
      httpFuzzerLog({
        title: t('HTTPFuzzerPage.parameter'),
        content: JSON.stringify({
          repeatTimes,
          resNumlimit,
          concurrent,
        }),
      }),
    )
    // 手动发包：响应区切回手动 tab；后续 `start()` 把 loading 置 true，让 tab 由 disabled 变为可用
    setResponseSource('manual')
    start()
    setRedirectedResponse(undefined)
    sendFuzzerSettingInfo()
    onValidateHTTPFuzzer()
    setNewCurrentPageRef.current = true
  })

  const openAiPanel = useMemoizedFn(() => {
    // 走外层页签入口：同时更新页签高亮、内层面板 type 与显隐，避免同步 effect 把 AI 面板拉回原页签
    emiter.emit('sequenceOrCodeSendSwitchTypeToFuzzer', JSON.stringify({ type: 'ai' }))
    setShowFreeChat(true)
  })

  const onAiTest = useMemoizedFn((template: WebFuzzerAiTestTemplate) => {
    if (!requestRef.current?.trim()) {
      yakitNotify('info', t('HTTPFuzzerPage.editAndSendRequest'))
      return
    }
    openAiPanel()
    historyAIReActChatBridge.setMention({
      mentionId: focusModeLoop,
      mentionType: 'focusMode',
      mentionName: focusModeLoop,
    })
    historyAIReActChatBridge.handleStart({
      qs: template.prompt,
      focusMode: focusModeLoop,
    })
  })

  const jumpHTTPHistoryAnalysis = useMemoizedFn(() => {
    setTrafficAnalysisVisible(true)
  })

  const concatRuntimeIds = useMemoizedFn(() => {
    return [...new Set([...successFuzzerRef.current, ...failedFuzzerRef.current].map(({ RuntimeID }) => RuntimeID))]
  })

  const getContainerSizeLive = useSize(inViewport ? fuzzerRef : null)
  const getContainerSize = useLastValidSize(getContainerSizeLive)
  // 抽屉展示高度
  const showHeight = useMemo(() => getContainerSize?.height || 400, [getContainerSize])

  /* 流量分析遮罩层 */
  const renderHistoryAnalysis = useMemoizedFn(() => {
    const currentItem: PageNodeItemProps | undefined = queryPagesDataById(YakitRoute.HTTPFuzzer, props.id)
    if (!trafficAnalysisVisible || !currentItem) return
    // 当 AI `http_flow_fuzz_status` 推送过 `runtime_id` 时，优先采用 AI 侧的，避免被本地发包累计的 runtimeId 串覆盖
    const runtimeIds = aiFuzzRuntimeId
      ? [aiFuzzRuntimeId]
      : allAiFuzzRuntimeIds.length > 0
        ? allAiFuzzRuntimeIds
        : concatRuntimeIds()
    const params = {
      webFuzzer: true,
      runtimeId: runtimeIds,
      sourceType: 'scan',
      verbose: `${currentItem.pageName}-${t('HTTPFuzzerPage.allTraffic')}`,
      pageId: currentItem.pageId,
    }
    return (
      <YakitDrawer
        title={`${t('HTTPFuzzerPage.trafficAnalysisMode')}-${currentItem.pageName}`}
        getContainer={fuzzerRef.current || document.body}
        placement="bottom"
        mask={false}
        keyboard={false}
        height={showHeight}
        open={true}
        onClose={() => setTrafficAnalysisVisible(false)}
        className={styles['http-traffic-analysis-overlay']}
      >
        <React.Suspense fallback={<YakitSpin spinning={true} />}>
          <HTTPHistoryAnalysis pageId={currentItem.pageId} params={params} closable={false} />
        </React.Suspense>
      </YakitDrawer>
    )
  })

  const moreLimtAlertMsg = useMemo(
    () => (
      <div style={{ fontSize: 12 }}>
        {t('HTTPFuzzerPage.response_overflow', { maxData: fuzzerTableMaxData })}
        <YakitButton type="text" onClick={jumpHTTPHistoryAnalysis} style={{ padding: 0 }}>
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
        <YakitButton type="text" onClick={jumpHTTPHistoryAnalysis} style={{ padding: 0 }}>
          {t('YakitRoute.historyAnalyzer')}
        </YakitButton>
        {t('HTTPFuzzerPage.performAction')}
      </div>
    ),
    [i18nRefresh],
  )

  const renderTLSTags = useMemo(
    () => (
      <>
        {advancedConfigValue.randomJA3 && (
          <YakitTag
            closable
            onClose={() => {
              setAdvancedConfigValue({
                ...advancedConfigValue,
                randomJA3: false,
              })
            }}
          >
            {t('HttpQueryAdvancedConfig.random_tls')}
          </YakitTag>
        )}
        {advancedConfigValue.isGmTLS && (
          <YakitTag
            closable
            onClose={() => {
              setAdvancedConfigValue({
                ...advancedConfigValue,
                isGmTLS: false,
              })
            }}
          >
            {t('HttpQueryAdvancedConfig.guomi_tls')}
          </YakitTag>
        )}
      </>
    ),
    [advancedConfigValue, i18nRefresh],
  )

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

  const [skipSaveHTTPFlow, setSkipSaveHTTPFlow] = useState<boolean>(false)
  useEffect(() => {
    if (inViewport) {
      ipcRenderer.invoke('GetGlobalNetworkConfig', {}).then((res) => {
        setSkipSaveHTTPFlow(res.SkipSaveHTTPFlow)
      })
    }
  }, [inViewport])

  const advancedConfigShowVisible = useCreation(
    () => advancedConfigVisible && !['api-doc', 'hot-patch'].includes(advancedConfigShowType),
    [advancedConfigVisible, advancedConfigShowType],
  )
  /** 首次打开配置/规则/AI 后保活；切到 api-doc/热加载时用 visible 隐藏，并保留上一 showType */
  type ConfigPanelType = 'config' | 'rule' | 'ai'
  const [configKeepAlive, setConfigKeepAlive] = useState(false)
  const [keepConfigType, setKeepConfigType] = useState<ConfigPanelType>('config')
  useEffect(() => {
    if (!advancedConfigShowVisible) return
    setConfigKeepAlive(true)
    if (advancedConfigShowType === 'config' || advancedConfigShowType === 'rule' || advancedConfigShowType === 'ai') {
      setKeepConfigType(advancedConfigShowType)
    }
  }, [advancedConfigShowVisible, advancedConfigShowType])
  const configShowFormType: ConfigPanelType = advancedConfigShowVisible
    ? (advancedConfigShowType as ConfigPanelType)
    : keepConfigType
  const leftPanelSuspenseFallback = <>{t('YakitSpin.loading')}...</>

  const oneStoredRaw = useFuzzerResponseRaw(
    onlyOneResponse ? httpResponse.UUID : undefined,
    httpResponse.RawVersion,
    inViewport,
    httpResponse.RawScope || fuzzerPageScope(props.id),
  )
  const oneResponsePacket = httpResponse.ResponseRaw?.byteLength ? httpResponse.ResponseRaw : oneStoredRaw
  const oneResponseValue = useMemo(() => {
    if (!onlyOneResponse) return undefined
    return {
      originValue: Uint8ArrayToString(oneResponsePacket),
      originalPackage: oneResponsePacket,
    }
  }, [onlyOneResponse, oneResponsePacket])

  const matcherValue = useMemo(
    () => ({
      matchersList: advancedConfigValue.matchers || [],
    }),
    [advancedConfigValue.matchers],
  )
  const extractorValue = useMemo(
    () => ({
      extractorList: advancedConfigValue.extractors || [],
    }),
    [advancedConfigValue.extractors],
  )
  const onSaveMatcherAndExtraction = useMemoizedFn((matcher, extractor) => {
    setAdvancedConfigValue({
      ...advancedConfigValue,
      matchers: matcher.matchersList,
      extractors: extractor.extractorList,
    })
  })

  const sampleStoredRaw = useFuzzerResponseRaw(
    multipleReturnsHttpResponse.UUID,
    multipleReturnsHttpResponse.RawVersion,
    configKeepAlive && inViewport,
    multipleReturnsHttpResponse.RawScope || fuzzerPageScope(props.id),
  )
  const defaultHttpResponse = useMemo(() => {
    if (!configKeepAlive) return ''
    const raw = sampleStoredRaw.byteLength
      ? sampleStoredRaw
      : multipleReturnsHttpResponse.ResponseRaw || new Uint8Array()
    return Uint8ArrayToString(raw) || ''
  }, [configKeepAlive, sampleStoredRaw, multipleReturnsHttpResponse.ResponseRaw])

  return (
    <>
      <div className={styles['http-fuzzer-body']} ref={fuzzerRef}>
        <YakitResizeBox
          freeze={hotPatchVisible || aiTopPanelResizable}
          firstRatio={topPanelFirstRatio}
          secondRatio={advancedConfigVisible ? `calc(100% - ${defaultTopPanelFirstRatio})` : '100%'}
          firstMinSize={advancedConfigVisible ? defaultTopPanelFirstRatio : 0}
          isRecalculateWH={false}
          firstNodeStyle={{ overflowY: 'auto' }}
          lineDirection="right"
          lineStyle={{ display: hotPatchVisible || aiTopPanelResizable ? '' : 'none' }}
          onMouseUp={onTopPanelResize}
          firstNode={
            <>
              {/* 左侧 Tab：懒加载；各自 Suspense，避免 sibling suspend 冲掉保活树 */}
              {configKeepAlive && (
                <React.Suspense fallback={leftPanelSuspenseFallback}>
                  <HttpQueryAdvancedConfig
                    advancedConfigValue={advancedConfigValue}
                    visible={advancedConfigShowVisible}
                    onInsertYakFuzzer={onInsertYakFuzzerFun}
                    onValuesChange={onGetFormValue}
                    defaultHttpResponse={defaultHttpResponse}
                    webFuzzerValue={requestRef.current}
                    outsideShowResponseMatcherAndExtraction={onlyOneResponse && !!httpResponse.UUID}
                    onShowResponseMatcherAndExtraction={onShowResponseMatcherAndExtraction}
                    inViewportCurrent={inViewport === true}
                    id={props.id}
                    matchSubmitFun={matchSubmitFun}
                    showFormContentType={configShowFormType}
                    fuzzerAiSlot={renderHistoryAIReActChat({
                      externalParameters: {
                        isOpen: false,
                        footerLeftTypes: getFooterLeftTypesWithItem({
                          type: AIInputInnerFeatureEnum.AIFocusMode,
                          props: { value: focusModeLoop, disabled: true },
                        }),
                        rightIcon: {
                          history: true,
                          dataDetails: { type: 'text2' },
                          add: (
                            <Tooltip title={t('HTTPFuzzerPage.AI_new_conversation')}>
                              <YakitButton
                                type="text2"
                                icon={<PlusOutlined color="currentColor" />}
                                onClick={() => historyAIReActChatBridge.onNewChat()}
                              />
                            </Tooltip>
                          ),
                          close: (
                            <YakitButton
                              type="text2"
                              icon={<XOutlined color="currentColor" />}
                              onClick={() => emiter.emit('onSetAdvancedConfigShow', JSON.stringify({ type: 'ai' }))}
                            />
                          ),
                          taskDetails: true,
                        },
                      },
                    })}
                    proxyListRef={proxyListRef}
                    isbuttonIsSendReqStatus={isbuttonIsSendReqStatus}
                    cachedTotal={cachedTotal}
                  />
                </React.Suspense>
              )}
              {hotPatchKeepAlive && (
                <React.Suspense fallback={leftPanelSuspenseFallback}>
                  <HTTPFuzzerHotPatchSidebar
                    pageId={props.id}
                    visible={hotPatchVisible}
                    inViewport={inViewport}
                    hotPatchCode={hotPatchCodeRef.current}
                    hotPatchCodeWithParamGetter={hotPatchCodeWithParamGetterRef.current}
                    selectedTemplateName={selectedHotPatchTemplateName}
                    onChangeCode={onChangeHotPatchCode}
                    onChangeHotPatchCodeWithParamGetterCode={onChangeHotPatchCodeWithParamGetter}
                    onSaveCode={(code) => {
                      setHotPatchCode(code)
                    }}
                    onSaveHotPatchCodeWithParamGetterCode={(code) => {
                      setHotPatchCodeWithParamGetter(code)
                      setRemoteValue(FuzzerRemoteGV.WEB_FUZZ_HOTPATCH_WITH_PARAM_CODE, code)
                    }}
                    hotPatchEnabled={hotPatchEnabled}
                    onHotPatchEnabledChange={onChangeHotPatchEnabled}
                    onSelectedTemplateNameChange={setSelectedHotPatchTemplateName}
                    onInsert={(tag) => {
                      if (webFuzzerNewEditorRef.current.reqEditor)
                        monacoEditorWrite(webFuzzerNewEditorRef.current.reqEditor, tag)
                    }}
                  />
                </React.Suspense>
              )}
              {apiDocKeepAlive && (
                <React.Suspense fallback={leftPanelSuspenseFallback}>
                  <WebFuzzerApiDoc visible={apiDocVisible} onApplyRequest={onApplyApiDocRequest} />
                </React.Suspense>
              )}
            </>
          }
          secondNode={
            <div className={styles['http-fuzzer-page']}>
              <div className={styles['fuzzer-heard']}>
                <div className={styles['fuzzer-heard-left']}>
                  <FuzzerRequestToolbar
                    loading={loading}
                    loadingHistory={loadingHistory}
                    isPause={isPause}
                    cachedTotal={cachedTotal}
                    sendShortcut={convertKeyboardToUIKey(
                      getHttpFuzzerShortcutKeyEvents()['sendRequest*httpFuzzer'].keys,
                    )}
                    onSend={sendRequest}
                    onResumeAndPause={resumeAndPause}
                    onCancel={cancelCurrentHTTPFuzzer}
                    aiMenu={<WebFuzzerAiTestMenu inViewport={inViewport} onSelect={onAiTest} />}
                  />
                  <PacketScanButton
                    packetGetter={() => {
                      return {
                        httpRequest: StringToUint8Array(requestRef.current),
                        https: advancedConfigValue.isHttps,
                      }
                    }}
                  />
                  <div className={styles['fuzzer-heard-force']}>
                    <span className={styles['fuzzer-heard-https']}>{t('HttpQueryAdvancedConfig.force_https')}</span>
                    <YakitCheckbox
                      checked={advancedConfigValue.isHttps}
                      onChange={(e) => {
                        const isHttps = e.target.checked
                        setAdvancedConfigValue({
                          ...advancedConfigValue,
                          isHttps,
                          ...(!isHttps
                            ? {
                                isGmTLS: false,
                                randomJA3: false,
                              }
                            : {}),
                        })
                      }}
                    />
                  </div>
                  <Divider type="vertical" style={{ margin: 0, top: 1 }} />
                  <div className={styles['display-flex']}>
                    <YakitPopover
                      trigger={'click'}
                      placement={'leftTop'}
                      destroyOnHidden={true}
                      onOpenChange={setHistorySelectorOpen}
                      content={
                        <div style={{ width: 400 }}>
                          {historySelectorOpen && (
                            <React.Suspense fallback={null}>
                              <HTTPFuzzerHistorySelector
                                currentSelectId={currentSelectId}
                                onSelect={(e, page) => {
                                  cancelCurrentHTTPFuzzer()
                                  setCurrentPage(page)
                                  loadHistory(e)
                                }}
                                showAll={showAll}
                                onShowAllChange={(v) => {
                                  if (v === false) {
                                    setCurrentPage(0)
                                    setCurrentSelectId(undefined)
                                  } else if (currentSelectId !== undefined) {
                                    // 切换到「查看全部」时保留选中 id，但 currentPage 需要按 id 在全部列表中的位置重新计算
                                    resyncCurrentPage(currentSelectId, true)
                                  }
                                  setShowAll(v)
                                }}
                                onDeleteAllCallback={() => {
                                  setCurrentPage(0)
                                  setCurrentSelectId(undefined)
                                  syncTotal()
                                }}
                                fuzzerTabIndex={props.id}
                              />
                            </React.Suspense>
                          )}
                        </div>
                      }
                    >
                      <YakitButton type="text" icon={<ClockOutlined size={16} />} style={{ padding: '4px 0px' }}>
                        {t('YakitButton.history')}
                      </YakitButton>
                    </YakitPopover>
                  </div>
                  <div
                    className={styles['blasting-example']}
                    onClick={() => {
                      const m = showYakitModal({
                        type: 'white',
                        title: (modalT) => modalT('HTTPFuzzerPage.webFuzzerDemo'),
                        width: 480,
                        content: <BlastingAnimationAemonstration></BlastingAnimationAemonstration>,
                        footer: null,
                        centered: true,
                        destroyOnHidden: true,
                      })
                    }}
                  >
                    {t('HTTPFuzzerPage.bruteForceExample')}
                    <QuestionMarkCircleOutlined size={16} />
                  </div>
                  {(loading || loadingHistory) && (
                    <div className={classNames(styles['spinning-text'], styles['display-flex'])}>
                      <YakitSpin size={'small'} style={{ width: 'auto' }} />
                      {loadingText}
                    </div>
                  )}

                  {onlyOneResponse && httpResponse.Ok && checkRedirect && (
                    <YakitButton
                      onClick={() => {
                        setLoading(true)
                        void fillFuzzerRaw(httpResponse)
                          .then((full) => {
                            const redirectRequestProps: RedirectRequestParams = {
                              Request: Buffer.from(full.RequestRaw).toString('utf8'),
                              Response: Buffer.from(full.ResponseRaw).toString('utf8'),
                              IsHttps: advancedConfigValue.isHttps,
                              IsGmTLS: advancedConfigValue.isGmTLS,
                              PerRequestTimeoutSeconds: advancedConfigValue.timeout,
                              Proxy: (advancedConfigValue.proxy || [])
                                .filter((item) => !item.startsWith('route'))
                                .join(','),
                              Extractors: advancedConfigValue.extractors,
                              Matchers: advancedConfigValue.matchers,
                              Params: advancedConfigValue.params || [],
                            }
                            ipcRenderer
                              .invoke('RedirectRequest', redirectRequestProps)
                              .then((rsp: FuzzerResponse) => {
                                setRedirectedResponse(rsp)
                              })
                              .catch((e) => {
                                failed(`"ERROR in: ${e}"`)
                              })
                              .finally(() => {
                                setTimeout(() => setLoading(false), 300)
                              })
                          })
                          .catch((err) => {
                            failed(t('YakitNotification.loadFailed', { error: err + '' }))
                            setTimeout(() => setLoading(false), 300)
                          })
                      }}
                      type="outline2"
                    >
                      {t('HTTPFuzzerPage.followRedirects')}
                    </YakitButton>
                  )}
                  <FuzzerExtraShow
                    droppedCount={droppedCount}
                    advancedConfigValue={advancedConfigValue}
                    setAdvancedConfigValue={setAdvancedConfigValue}
                    onlyOneResponse={onlyOneResponse}
                    httpResponse={httpResponse}
                  />
                  {renderTLSTags}
                  {renderHotPatchTag}
                  <BrowserTransformSelector value={browserTransformSelection} onChange={setBrowserTransformSelection} />
                  {httpResponse.BrowserTransformProfileId &&
                    ((httpResponse.WireRequestRaw?.length || 0) > 0 ||
                      (httpResponse.WireResponseRaw?.length || 0) > 0) && (
                      <YakitButton
                        type="text2"
                        icon={<SwitchHorizontalOutlined color="currentColor" />}
                        onClick={() => {
                          void fillFuzzerRaw(httpResponse)
                            .then((full) => {
                              showBrowserTransformPackets(
                                full,
                                browserTransformSelection?.profileId === httpResponse.BrowserTransformProfileId
                                  ? browserTransformSelection
                                  : undefined,
                              )
                            })
                            .catch((err) => {
                              failed(t('YakitNotification.loadFailed', { error: err + '' }))
                            })
                        }}
                      >
                        明文 / 线上
                      </YakitButton>
                    )}
                </div>
                <div className={styles['fuzzer-heard-right']}>
                  {fuzzerTaskId && (
                    <Tooltip title={`TaskId: ${fuzzerTaskId}`}>
                      <YakitButton type="text2" icon={<QuestionMarkCircleOutlined size={16} />} />
                    </Tooltip>
                  )}
                  {getFuzzerRequestParams && typeof getFuzzerRequestParams === 'function' ? (
                    <ShareImportExportData
                      module="fuzzer"
                      getShareContent={getShareContent}
                      getFuzzerRequestParams={
                        getFuzzerRequestParams as unknown as () => FuzzerRequestProps[] | FuzzerRequestProps
                      }
                    />
                  ) : null}
                  <Divider type="vertical" style={{ margin: 8 }} />

                  <FuncBtn
                    maxWidth={1600}
                    type="outline2"
                    icon={<SwitchHorizontalOutlined color="currentColor" />}
                    onClick={onSynWF}
                    name={t('HTTPFuzzerPage.syncConfig')}
                    style={{ marginRight: 8 }}
                  />
                  <YakitDropdownMenu
                    menu={{
                      data: [
                        { key: 'pathTemplate', label: t('HTTPFuzzerPage.generatePathTemplate') },
                        { key: 'rawTemplate', label: t('HTTPFuzzerPage.generateRawTemplate') },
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
                    <FuncBtn
                      maxWidth={1600}
                      type="primary"
                      icon={<CodeOutlined color="currentColor" />}
                      name={t('HTTPFuzzerPage.generateYamlTemplate')}
                      tooltipPlacement="topRight"
                    />
                  </YakitDropdownMenu>
                </div>
              </div>
              <YakitResizeBox
                firstMinSize={380}
                secondMinSize={500}
                isShowDefaultLineStyle={false}
                style={{ overflow: 'hidden' }}
                lineStyle={{ display: firstFull || secondFull ? 'none' : '' }}
                secondNodeStyle={{ padding: firstFull ? 0 : undefined, display: firstFull ? 'none' : '' }}
                firstNodeStyle={{ padding: secondFull ? 0 : undefined, display: secondFull ? 'none' : '' }}
                {...ResizeBoxProps}
                firstNode={
                  <div ref={firstNodeRef} style={{ height: '100%', overflow: 'hidden', position: 'relative' }}>
                    <WebFuzzerNewEditor
                      ref={webFuzzerNewEditorRef}
                      refreshTrigger={refreshTrigger}
                      casualEditorApplyNonce={casualEditorApplyNonce}
                      request={requestRef.current}
                      requestHeadersHidden={requestHeadersHidden}
                      onRequestHeadersHiddenChange={setRequestHeadersHidden}
                      setRequest={onSetRequest}
                      hex={hex}
                      isHttps={advancedConfigValue.isHttps}
                      hotPatchCode={hotPatchCodeRef.current}
                      hotPatchCodeWithParamGetter={hotPatchCodeWithParamGetterRef.current}
                      setHotPatchCode={setHotPatchCode}
                      setHotPatchCodeWithParamGetter={setHotPatchCodeWithParamGetter}
                      firstNodeExtra={firstNodeExtra}
                      pageId={props.id}
                      oneResponseValue={oneResponseValue}
                      privacy={privacy}
                      binarySettings={fuzzTagSettings.quickEdit}
                      foldBinaryFuzztag={binaryEditorFold}
                      binaryFoldThreshold={binaryFoldThreshold}
                    />
                    {casualReviewQueue[0] ? (
                      <WebFuzzerCasualReplaceReviewOverlay
                        roundKey={casualReviewQueue[0].id}
                        payload={casualReviewQueue[0].payload}
                        onApplyRound={onCasualRoundApplyMerged}
                      />
                    ) : null}
                  </div>
                }
                secondNode={
                  <div ref={secondNodeRef} style={{ height: '100%', overflow: 'hidden' }}>
                    <div
                      className={classNames(styles['resize-card'], styles['resize-card-second'])}
                      style={{ display: firstFull ? 'none' : '' }}
                    >
                      <PluginTabs
                        tabPosition="right"
                        activeKey={responseSource}
                        onChange={(key) => setResponseSource(key === 'ai' ? 'ai' : 'manual')}
                      >
                        <PluginTabs.TabPane
                          tab={t('HTTPFuzzerPage.responseTabManual')}
                          key="manual"
                          disabled={cachedTotal === 0 && !loading}
                        >
                          {onlyOneResponse ? (
                            <div style={{ height: '100%', overflow: 'hidden' }}>
                              <ResponseViewer
                                getPreviewNetwork={getPreviewNetwork}
                                pageId={props.id}
                                inViewport={inViewport}
                                keepSearchName="fuzzer-response"
                                isHttps={advancedConfigValue.isHttps}
                                ref={responseViewerRef}
                                fuzzerResponse={httpResponse}
                                request={requestRef.current}
                                responseHeadersHidden={responseHeadersHidden}
                                onResponseHeadersHiddenChange={setResponseHeadersHidden}
                                defaultResponseSearch={defaultResponseSearch}
                                system={props.system}
                                showMatcherAndExtraction={showMatcherAndExtraction}
                                setShowMatcherAndExtraction={setShowMatcherAndExtraction}
                                showExtra={showExtra}
                                setShowExtra={setShowExtra}
                                matcherValue={matcherValue}
                                extractorValue={extractorValue}
                                defActiveKey={activeKey}
                                defActiveType={activeType}
                                defActiveKeyAndOrder={defActiveKeyAndOrder}
                                onSaveMatcherAndExtraction={onSaveMatcherAndExtraction}
                                webFuzzerValue={requestRef.current}
                                showResponseInfoSecondEditor={showResponseInfoSecondEditor}
                                setShowResponseInfoSecondEditor={setShowResponseInfoSecondEditor}
                                secondNodeTitle={secondNodeTitle}
                                secondNodeExtra={secondNodeExtra}
                                onSetOnlyOneResEditor={setOnlyOneResEditor}
                                loading={loading}
                                foldBinaryFuzztag={binaryEditorFold}
                                binaryFoldThreshold={binaryFoldThreshold}
                                binarySettings={fuzzTagSettings.quickEdit}
                              />
                            </div>
                          ) : (
                            <div
                              style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}
                            >
                              <div className={classNames(styles['resize-card-heard'])}>
                                <div className={styles['resize-card-heard-title']}>{secondNodeTitle()}</div>
                                <div className={styles['resize-card-heard-extra']}></div>
                                {secondNodeExtra()}
                              </div>
                              <div style={{ flex: 1, minHeight: 0 }}>
                                {cachedTotal >= 1 ? (
                                  <>
                                    {showSuccess === 'true' && (
                                      <HTTPFuzzerPageTable
                                        getPreviewNetwork={getPreviewNetwork}
                                        // onSendToWebFuzzer={onSendToWebFuzzer}
                                        success={true}
                                        showHeaderVisibilityToggle
                                        requestHeadersHidden={previewRequestHeadersHidden}
                                        onRequestHeadersHiddenChange={setPreviewRequestHeadersHidden}
                                        responseHeadersHidden={previewResponseHeadersHidden}
                                        onResponseHeadersHiddenChange={setPreviewResponseHeadersHidden}
                                        data={successFuzzer}
                                        query={query}
                                        setQuery={setQuery}
                                        extractedMap={extractedMap}
                                        isEnd={loading}
                                        pageId={props.id}
                                        moreLimtAlertMsg={moreLimtAlertMsg}
                                        noMoreLimtAlertMsg={noMoreLimtAlertMsg}
                                        fuzzerTableMaxData={fuzzerTableMaxData}
                                        hasExtractorRules={hasExtractorRules}
                                        inViewport={inViewport}
                                      />
                                    )}
                                    {showSuccess === 'false' && (
                                      <HTTPFuzzerPageTable
                                        getPreviewNetwork={getPreviewNetwork}
                                        success={false}
                                        showHeaderVisibilityToggle
                                        requestHeadersHidden={previewRequestHeadersHidden}
                                        onRequestHeadersHiddenChange={setPreviewRequestHeadersHidden}
                                        responseHeadersHidden={previewResponseHeadersHidden}
                                        onResponseHeadersHiddenChange={setPreviewResponseHeadersHidden}
                                        data={failedFuzzer}
                                        query={query}
                                        setQuery={setQuery}
                                        isEnd={loading}
                                        extractedMap={extractedMap}
                                        pageId={props.id}
                                        inViewport={inViewport}
                                      />
                                    )}
                                    {showSuccess === 'Concurrent/Load' && (
                                      <div
                                        style={{
                                          height: '100%',
                                          overflowY: 'auto',
                                          overflowX: 'hidden',
                                        }}
                                        key={i18nRefresh}
                                      >
                                        <React.Suspense fallback={null}>
                                          <FuzzerConcurrentLoad
                                            inViewportCurrent={inViewport && currentFuzzerPage}
                                            fuzzerResChartData={fuzzerResChartData}
                                          />
                                        </React.Suspense>
                                      </div>
                                    )}
                                  </>
                                ) : (
                                  <Result
                                    status={'warning'}
                                    title={t('HTTPFuzzerPage.editAndSendRequest')}
                                    subTitle={
                                      <div>
                                        {t('HTTPFuzzerPage.fuzzTestResultsInfo')}
                                        {skipSaveHTTPFlow ? (
                                          <>
                                            {t('HTTPFuzzerPage.responseLimitExceeded')}
                                            <YakitButton
                                              type="text"
                                              icon={<CogOutlined color="currentColor" />}
                                              style={{
                                                padding: 0,
                                                height: 'auto',
                                                verticalAlign: 'top',
                                              }}
                                              onClick={() => {
                                                emiter.emit(
                                                  'openPage',
                                                  JSON.stringify({
                                                    route: YakitRoute.Settings,
                                                    params: { anchor: 'global-config' },
                                                  }),
                                                )
                                              }}
                                            >
                                              {t('HTTPFuzzerPage.saveHttpTrafficSettings')}
                                            </YakitButton>
                                          </>
                                        ) : (
                                          ''
                                        )}
                                      </div>
                                    }
                                  />
                                )}
                              </div>
                            </div>
                          )}
                        </PluginTabs.TabPane>
                        <PluginTabs.TabPane
                          tab={t('HTTPFuzzerPage.responseTabAi')}
                          key="ai"
                          disabled={allAiFuzzRuntimeIds.length === 0}
                        >
                          {/* AI tab：thin header 承载标题 + 放大/收起按钮，复用 secondFull 状态与手动 tab 共享布局切换 */}
                          <div
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              height: '100%',
                              overflow: 'hidden',
                            }}
                          >
                            <div className={classNames(styles['resize-card-heard'])}>
                              <div className={styles['resize-card-heard-title']}>{t('HTTPFuzzerPage.aiTabTitle')}</div>
                              <div className={styles['resize-card-heard-extra']}></div>
                              <div className={styles['resize-card-icon']} onClick={() => setSecondFull(!secondFull)}>
                                {secondFull ? <ArrowsRetractIcon /> : <ArrowsExpandIcon />}
                              </div>
                            </div>
                            <div style={{ flex: 1, minHeight: 0 }}>
                              {effectiveAiRuntimeId ? (
                                <React.Suspense fallback={null}>
                                  <HTTPFlowRealTimeTableAndEditor
                                    key={effectiveAiRuntimeId}
                                    wrapperStyle={{ padding: 0 }}
                                    pageType="Plugin"
                                    runtimeId={effectiveAiRuntimeId}
                                    params={{ SourceType: 'scan' }}
                                    filterTagDom={aiFilterTagDom}
                                    defaultExcludeColumnsKey={aiFuzzTableExcludeColumnsKey}
                                    httpHistoryTableTitleStyle={{
                                      paddingTop: 12,
                                      paddingLeft: 8,
                                      paddingRight: 8,
                                    }}
                                    showSourceType={false}
                                    showAdvancedSearch={false}
                                    showProtocolType={false}
                                    showColorSwatch={false}
                                    showDelAll={false}
                                    showBatchActions={false}
                                    showFlod={false}
                                    showHistoryAnalysisBtn
                                    onHistoryAnalysisClick={jumpHTTPHistoryAnalysis}
                                    titleHeight={47}
                                  />
                                </React.Suspense>
                              ) : null}
                            </div>
                          </div>
                        </PluginTabs.TabPane>
                      </PluginTabs>
                    </div>
                  </div>
                }
              />
            </div>
          }
        />
        <React.Suspense fallback={<>loading...</>}>
          <PluginDebugDrawer
            getContainer={fuzzerRef.current}
            route={YakitRoute.HTTPFuzzer}
            defaultCode={pluginDebugCode}
            visible={visibleDrawer}
            setVisible={setVisibleDrawer}
          />
        </React.Suspense>
      </div>
      {renderHistoryAnalysis()}
    </>
  )
}

/** 每个 Web Fuzzer 页签独立 WebFuzzerAiStore，避免多开时共用内存缓存导致会话数据互相覆盖 */
const HTTPFuzzerPage: React.FC<HTTPFuzzerPageProp> = (props) => {
  return (
    <HistoryAIReActChatProvider
      source={AISourceEnum.webFuzzer}
      route={YakitRoute.HTTPFuzzer}
      pageId={props.id}
      focusModeLoop="http_fuzztest"
    >
      <HTTPFuzzerPageCore {...props} />
    </HistoryAIReActChatProvider>
  )
}

export default HTTPFuzzerPage

export interface ContextMenuProp {
  text?: string
  scriptName: string
}
/** @name 自定义右键菜单执行组件 */
export const ContextMenuExecutor: React.FC<ContextMenuProp> = (props) => {
  const { scriptName, text } = props

  const [loading, setLoading] = useState<boolean>(true)
  const [value, setValue] = useState<string>('')
  useEffect(() => {
    ipcRenderer
      .invoke('Codec', { Text: text, ScriptName: scriptName })
      .then((result: { Result: string }) => {
        setValue(result.Result)
      })
      .catch((e) => {
        yakitNotify('error', `Codec ${e}`)
      })
      .finally(() => {
        setTimeout(() => {
          setLoading(false)
        }, 200)
      })
  }, [])

  return (
    <YakitSpin spinning={loading} style={{ width: '100%', height: '100%' }}>
      <div style={{ height: '100%' }}>
        <YakitEditor fontSize={14} type={'plaintext'} readOnly={true} value={value} />
      </div>
    </YakitSpin>
  )
}

interface FuzzerExtraShowProps {
  droppedCount: number
  advancedConfigValue: AdvancedConfigValueProps
  setAdvancedConfigValue: (configValue: AdvancedConfigValueProps) => void
  onlyOneResponse: boolean
  httpResponse: FuzzerResponse
}
export const FuzzerExtraShow: React.FC<FuzzerExtraShowProps> = React.memo((props) => {
  const { droppedCount, advancedConfigValue, setAdvancedConfigValue, onlyOneResponse, httpResponse } = props
  const { t, i18n } = useI18nNamespaces(['webFuzzer', 'mitm'])
  const [systemProxy, setSystemProxy] = useState<GetSystemProxyResult>()
  const divRef = useRef<HTMLDivElement>(null)
  const [inViewport = true] = useInViewport(divRef)
  const { proxyRouteOptions, comparePointUrl } = useProxy()
  useEffect(() => {
    if (!inViewport) return
    getConfigSystemProxy()
    emiter.on('onRefConfigSystemProxy', getConfigSystemProxy)
    return () => {
      emiter.off('onRefConfigSystemProxy', getConfigSystemProxy)
    }
  }, [inViewport])
  const getConfigSystemProxy = useMemoizedFn(() => {
    apiGetSystemProxy()
      .then((res: GetSystemProxyResult) => {
        setSystemProxy({
          ...res,
          CurrentProxy: res.CurrentProxy ? res.CurrentProxy : `${defHost}:${defPort}`,
        })
      })
      .catch((err) => debugToPrintLog(err))
  })
  const isShowSystemProxy = useCreation(() => {
    return systemProxy?.Enable && !advancedConfigValue.noSystemProxy && !advancedConfigValue.proxy.length
  }, [systemProxy, advancedConfigValue.noSystemProxy, advancedConfigValue.proxy])
  const onCloseRandomChunked = useMemoizedFn(() => {
    setAdvancedConfigValue({
      ...advancedConfigValue,
      enableRandomChunked: false,
    })
  })
  const proxyTooltipContent = useMemo(() => {
    return advancedConfigValue.proxy?.map((item) => {
      if (item.startsWith('route') || item.startsWith('ep')) {
        const option = proxyRouteOptions.find(({ value }) => value === item)
        if (item.startsWith('ep')) {
          return `${maskProxyPassword(comparePointUrl(item))}${
            option?.disabled ? ` (${t('ProxyConfig.disabled')})` : ''
          }`
        }
        return proxyRouteOptions.find(({ value }) => value === item)?.label
      }
      return maskProxyPassword(item)
    })
  }, [advancedConfigValue.proxy, proxyRouteOptions, comparePointUrl, t])

  return (
    <div className={styles['display-flex']} ref={divRef}>
      {droppedCount > 0 && (
        <YakitTag color="danger">{t('FuzzerExtraShow.responsesDiscarded', { droppedCount })}</YakitTag>
      )}
      {advancedConfigValue.proxy.length > 0 && (
        <Tooltip title={proxyTooltipContent}>
          <YakitTag
            className={classNames(styles['proxy-text'], 'content-ellipsis')}
            closable={true}
            onClose={() => {
              setAdvancedConfigValue({
                ...advancedConfigValue,
                proxy: [],
              })
            }}
          >
            {t('FuzzerExtraShow.proxy')}
            {(() => {
              const maxDisplay = 3 // 最多显示3条
              const { proxy } = advancedConfigValue
              const displayData = proxyTooltipContent.slice(0, maxDisplay).join(', ') // 取前3个
              const remainingCount = proxy.length - maxDisplay // 剩余数量

              return remainingCount > 0 ? `${displayData} +${remainingCount}...` : displayData
            })()}
          </YakitTag>
        </Tooltip>
      )}
      {isShowSystemProxy && (
        <YakitTag
          color="green"
          closable={true}
          onClose={() => {
            setAdvancedConfigValue({
              ...advancedConfigValue,
              noSystemProxy: true,
            })
          }}
        >
          {t('FuzzerExtraShow.systemProxy')}
          {systemProxy?.CurrentProxy}
        </YakitTag>
      )}
      {advancedConfigValue.actualHost && (
        <YakitTag color="danger" className={classNames(styles['actualHost-text'], 'content-ellipsis')}>
          {t('FuzzerExtraShow.realHost')}
          {advancedConfigValue.actualHost}
        </YakitTag>
      )}
      {onlyOneResponse && (
        <>
          {httpResponse.MatchedByMatcher && <YakitTag color="success">{t('FuzzerExtraShow.matchSuccess')}</YakitTag>}
          {!httpResponse.MatchedByMatcher && advancedConfigValue.matchers?.length > 0 && (
            <YakitTag color="danger">{t('FuzzerExtraShow.matchFailed')}</YakitTag>
          )}
        </>
      )}
      {advancedConfigValue.enableRandomChunked && (
        <YakitTag closable onClose={onCloseRandomChunked}>
          {t('FuzzerExtraShow.enableChunkedTransfer')}
        </YakitTag>
      )}
    </div>
  )
})
interface SecondNodeExtraProps {
  rsp: FuzzerResponse
  onlyOneResponse: boolean
  cachedTotal: number
  /** 响应搜索 draft 同步到父级 ref（不触发重渲），发包时可读取 */
  searchDraftRef?: React.MutableRefObject<string>
  /** 点搜索/清空时提交关键字 */
  onCommitSearch?: (keyword: string) => void
  failedCount: number
  getSuccessResponses?: () => FuzzerResponse[]
  secondNodeSize?: Size
  query?: HTTPFuzzerPageTableQuery
  setQuery: (h: HTTPFuzzerPageTableQuery) => void
  sendPayloadsType: string
  size?: YakitButtonProp['size']
  setShowExtra: (b: boolean) => void
  showResponseInfoSecondEditor: boolean
  setShowResponseInfoSecondEditor: (b: boolean) => void
  showSuccess?: FuzzerShowSuccess
  retrySubmit?: () => void
  isShowMatch?: boolean
  matchSubmit?: () => void
  pageId?: string
  extractedMap?: Map<string, string>
  noPopconfirm?: boolean
  retryNoPopconfirm?: boolean
  cancelCurrentHTTPFuzzer?: () => void
  resumeAndPause?: () => void
  isHttps?: boolean
  request?: string
  onShowAll?: () => void
}

/**
 * @description 右边的返回内容 头部 extra
 */
export const SecondNodeExtra: React.FC<SecondNodeExtraProps> = React.memo((props) => {
  const {
    rsp,
    isHttps,
    request,
    onlyOneResponse,
    cachedTotal,
    searchDraftRef,
    onCommitSearch,
    failedCount,
    getSuccessResponses,
    secondNodeSize,
    query,
    setQuery,
    sendPayloadsType,
    size = 'small',
    setShowExtra,
    showResponseInfoSecondEditor,
    setShowResponseInfoSecondEditor,
    showSuccess = 'true',
    retrySubmit,
    isShowMatch = false,
    matchSubmit,
    extractedMap,
    pageId,
    noPopconfirm = true,
    retryNoPopconfirm = true,
    cancelCurrentHTTPFuzzer,
    onShowAll,
  } = props
  const { t, i18n } = useI18nNamespaces(['webFuzzer', 'history', 'yakitUi'])
  const [open, setOpen] = useState(false)
  const composingRef = useRef(false)
  const [searchValue, setSearchValue] = useState('')
  const [color, setColor] = useState<string[]>()
  const [keyWord, setKeyWord] = useState<string>()
  const [statusCode, setStatusCode] = useState<string>()
  const [bodyLength, setBodyLength] = useState<HTTPFuzzerPageTableQuery>({
    afterBodyLength: undefined,
    beforeBodyLength: undefined,
    // bodyLengthUnit: "B"
  })
  const [durationMsLength, setDurationMsLength] = useState<HTTPFuzzerPageTableQuery>({
    afterDurationMs: undefined,
    beforeDurationMs: undefined,
  })
  const [extractedResults, setExtractedResults] = useState<string>()

  const [responseExtractorVisible, setResponseExtractorVisible] = useState<boolean>(false)
  // 行上的 ResponseRaw 已经外置。打开提取器前从库里补回，null 表示这一次还没补完。
  const [extractorResponses, setExtractorResponses] = useState<FuzzerResponse[] | null>(null)
  const bodyLengthRef = useRef<any>()
  const durationMsRef = useRef<any>()

  const [exportDataVisible, setExportDataVisible] = useState<boolean>(false)

  const onSearchValueChange = useMemoizedFn((value: string) => {
    setSearchValue(value)
    if (searchDraftRef) searchDraftRef.current = value
    if (value === '') onCommitSearch?.('')
  })
  const onSearch = useMemoizedFn(() => {
    onCommitSearch?.(searchValue)
  })
  const successResponses = useMemoizedFn(() => getSuccessResponses?.() || [])
  useEffect(() => {
    if (!responseExtractorVisible) {
      setExtractorResponses(null)
      return
    }
    let cancel = false
    setExtractorResponses(null)
    void fillFuzzerRawList(successResponses())
      .then((rows) => {
        if (!cancel) setExtractorResponses(rows)
      })
      .catch((err) => {
        if (cancel) return
        failed(t('YakitNotification.loadFailed', { error: err + '' }))
        setResponseExtractorVisible(false)
        setExtractorResponses(null)
      })
    return () => {
      cancel = true
    }
  }, [responseExtractorVisible])

  useEffect(() => {
    setStatusCode(query?.StatusCode)
    setKeyWord(query?.keyWord)
    setColor(query?.Color)
    setBodyLength({
      afterBodyLength: query?.afterBodyLength,
      beforeBodyLength: query?.beforeBodyLength,
      // bodyLengthUnit: query?.bodyLengthUnit || "B"
    })
    setDurationMsLength({
      afterDurationMs: query?.afterDurationMs,
      beforeDurationMs: query?.beforeDurationMs,
    })
    setExtractedResults(query?.ExtractedResults)
  }, [query])

  // 导出数据的回调
  useEffect(() => {
    emiter.on('onGetExportFuzzerCallBack', onGetExportFuzzerCallBackEvent)
    return () => {
      emiter.off('onGetExportFuzzerCallBack', onGetExportFuzzerCallBackEvent)
    }
  }, [])

  const onGetExportFuzzerCallBackEvent = useMemoizedFn((v) => {
    try {
      const obj: { listTable: any; type: ExportDataType; pageId: string } = JSON.parse(v)
      if (obj.pageId === pageId) {
        const { listTable, type } = obj
        const newListTable = listTable.map((item) => ({
          ...item,
          RequestRaw: StringToUint8Array(item.RequestRaw),
          ResponseRaw: StringToUint8Array(item.ResponseRaw),
        }))
        if (type === 'all') {
          exportHTTPFuzzerResponse(newListTable, extractedMap)
        } else if (type === 'extracted') {
          exportExtractedDataResponse(newListTable, extractedMap)
        } else {
          exportPayloadResponse(newListTable)
        }
      }
    } catch (error) {
      debugToPrintLog(error)
    }
  })

  const renderExtractedDataBtn = useMemoizedFn(() => (
    <YakitButton
      size={size}
      type={'primary'}
      onClick={() => {
        setExportDataVisible(false)
        emiter.emit(
          'onGetExportFuzzer',
          JSON.stringify({
            pageId,
            type: 'extracted',
          }),
        )
      }}
    >
      {t('SecondNodeExtra.exportExtractedData')}
    </YakitButton>
  ))

  // const onViewExecResults = useMemoizedFn(() => {
  //     showYakitModal({
  //         title: "提取结果",
  //         width: "60%",
  //         footer: <></>,
  //         content: <ExtractionResultsContent list={rsp.ExtractedResults} />
  //     })
  // })
  const showSearchIcon = useMemo(() => +(secondNodeSize?.width || 0) <= 730, [secondNodeSize])
  useEffect(() => {
    if (!showSearchIcon) {
      setOpen(false)
      composingRef.current = false
    }
  }, [showSearchIcon])

  if (onlyOneResponse) {
    const searchNode = (
      <YakitInput.Search
        size="small"
        placeholder={t('SecondNodeExtra.enterTargetResponse')}
        value={searchValue}
        onChange={(e) => {
          const { value } = e.target
          onSearchValueChange(value)
        }}
        style={{ maxWidth: 200 }}
        onSearch={() => onSearch()}
        onPressEnter={(e) => {
          e.preventDefault()
          onSearch()
        }}
        onCompositionStart={() => {
          composingRef.current = true
        }}
        onCompositionEnd={() => {
          composingRef.current = false
        }}
      />
    )
    return (
      <div className={styles['fuzzer-secondNode-extra']}>
        {!rsp.IsTooLargeResponse ? (
          <>
            {!showSearchIcon && searchNode}
            {showSearchIcon && (
              <YakitPopover
                content={searchNode}
                open={open}
                onOpenChange={(next) => {
                  // 组合期间忽略“关闭”请求
                  if (!next && composingRef.current) return
                  setOpen(next)
                }}
              >
                <YakitButton icon={<SearchOutlined size={16} />} size={size} type="outline2" />
              </YakitPopover>
            )}
            <Divider
              type="vertical"
              style={{ margin: 0, top: 1, backgroundColor: 'var(--Colors-Use-Neutral-Border)' }}
            />
            <ChromeSvgIcon
              className={styles['extra-chrome-btn']}
              onClick={() => {
                ipcRenderer
                  .invoke('ExtractUrl', { Request: request, IsHTTPS: isHttps })
                  .then((data: { Url: string }) => {
                    openExternalWebsite(data.Url)
                  })
                  .catch((error) => {
                    yakitNotify('error', error + '')
                  })
              }}
            />
            {((rsp.Payloads && rsp.Payloads.length > 0) ||
              rsp.ExtractedResults.filter((i) => i.Key !== '' || i.Value !== '').length > 0) && (
              <YakitButton type="outline2" size={size} onClick={() => setShowExtra(true)}>
                {t('SecondNodeExtra.viewExtractionResults')}
              </YakitButton>
            )}
          </>
        ) : (
          <YakitDropdownMenu
            menu={{
              data: [
                { key: 'tooLargeResponseHeaderFile', label: t('SecondNodeExtra.viewHeader') },
                { key: 'tooLargeResponseBodyFile', label: t('SecondNodeExtra.viewBody') },
              ],
              onClick: ({ key }) => {
                switch (key) {
                  case 'tooLargeResponseHeaderFile':
                    ipcRenderer
                      .invoke('is-file-exists', rsp.TooLargeResponseHeaderFile)
                      .then((flag: boolean) => {
                        if (flag) {
                          openABSFileLocated(rsp.TooLargeResponseHeaderFile)
                        } else {
                          failed(t('SecondNodeExtra.targetFileNotExist'))
                        }
                      })
                      .catch(() => {})
                    break
                  case 'tooLargeResponseBodyFile':
                    ipcRenderer
                      .invoke('is-file-exists', rsp.TooLargeResponseBodyFile)
                      .then((flag: boolean) => {
                        if (flag) {
                          openABSFileLocated(rsp.TooLargeResponseBodyFile)
                        } else {
                          failed(t('SecondNodeExtra.targetFileNotExist'))
                        }
                      })
                      .catch(() => {})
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
            <YakitButton type="primary" size="small">
              {t('SecondNodeExtra.fullResponse')}
            </YakitButton>
          </YakitDropdownMenu>
        )}
        <YakitButton
          type="primary"
          onClick={() => {
            void fillFuzzerRaw(rsp)
              .then((full) => analyzeFuzzerResponse(full))
              .catch((err) => {
                failed(t('YakitNotification.loadFailed', { error: err + '' }))
              })
          }}
          size={size}
        >
          {t('YakitButton.detail')}
        </YakitButton>
        <Tooltip
          title={
            showResponseInfoSecondEditor ? t('SecondNodeExtra.hideResponseInfo') : t('SecondNodeExtra.showResponseInfo')
          }
        >
          <YakitButton
            type="text2"
            size="small"
            icon={<AnnotationOutlined color="currentColor" />}
            isActive={showResponseInfoSecondEditor}
            onClick={() => {
              setRemoteValue(HTTP_PACKET_EDITOR_Response_Info, `${!showResponseInfoSecondEditor}`)
              setShowResponseInfoSecondEditor(!showResponseInfoSecondEditor)
            }}
          />
        </Tooltip>
      </div>
    )
  }
  if ((!onlyOneResponse && cachedTotal > 1 && showSuccess === 'true') || sendPayloadsType === 'concurrencyAllRes') {
    const searchNode = (
      <YakitInput.Search
        size={size === 'small' ? 'small' : 'middle'}
        placeholder={t('YakitInput.searchKeyWordPlaceholder')}
        value={keyWord}
        onChange={(e) => {
          setKeyWord(e.target.value)
        }}
        style={{ minWidth: 130 }}
        onSearch={(v) => {
          setQuery({
            ...query,
            keyWord: v,
          })
          setKeyWord(v)
        }}
        onPressEnter={(e) => {
          e.preventDefault()
          setQuery({
            ...query,
            keyWord: keyWord,
          })
        }}
      />
    )

    return (
      <div className={styles['fuzzer-secondNode-extra']}>
        {+(secondNodeSize?.width || 0) >= 700 && searchNode}
        {+(secondNodeSize?.width || 0) < 700 && (
          <YakitPopover
            trigger={'click'}
            content={searchNode}
            onOpenChange={(b) => {
              if (!b) {
                setQuery({
                  ...query,
                  keyWord: keyWord,
                })
              }
            }}
          >
            <YakitButton
              icon={<SearchOutlined color="currentColor" />}
              size={size}
              type="outline2"
              isHover={!!query?.keyWord}
            />
          </YakitPopover>
        )}
        <YakitPopover
          content={
            <div className={styles['second-node-search-content']}>
              <div className={styles['second-node-search-item']}>
                <span>{t('SecondNodeExtra.highlightColor')}</span>
                <YakitSelect
                  size="small"
                  mode="tags"
                  options={availableColors.map((i) => ({ value: i.searchWord, label: i.render(t) }))}
                  allowClear
                  value={color}
                  onChange={setColor}
                ></YakitSelect>
              </div>
              <div className={styles['second-node-search-item']}>
                <span>{t('SecondNodeExtra.statusCode')}</span>
                <YakitInput
                  value={statusCode}
                  onChange={(e) => {
                    let val = e.target.value
                    // 只允许输入数字、逗号和连字符，去掉所有其他字符
                    val = val.replace(/[^0-9,-]/g, '')
                    setStatusCode(val)
                  }}
                  placeholder={t('YakitInput.supportInputFormat')}
                ></YakitInput>
              </div>
              <div className={styles['second-node-search-item']}>
                <span>{t('SecondNodeExtra.responseSize')}</span>
                <BodyLengthInputNumber ref={bodyLengthRef} query={bodyLength} setQuery={() => {}} showFooter={false} />
              </div>
              <div className={styles['second-node-search-item']}>
                <span>{t('SecondNodeExtra.latency')}</span>
                <DurationMsInputNumber
                  ref={durationMsRef}
                  query={durationMsLength}
                  setQuery={() => {}}
                  showFooter={false}
                />
              </div>
              <div className={styles['second-node-search-item']}>
                <span>{t('SecondNodeExtra.extractData')}</span>
                <YakitInput
                  value={extractedResults}
                  onChange={(e) => {
                    const val = e.target.value
                    setExtractedResults(val)
                  }}
                  placeholder={t('YakitInput.searchKeyWordPlaceholder')}
                ></YakitInput>
              </div>
            </div>
          }
          onOpenChange={(b) => {
            if (!b) {
              const l = bodyLengthRef?.current?.getValue() || {}
              const d = durationMsRef?.current?.getValue() || {}
              setQuery({
                ...l,
                ...d,
                keyWord: keyWord,
                StatusCode: statusCode,
                Color: color,
                ExtractedResults: extractedResults,
              })
            }
          }}
        >
          <YakitButton
            icon={<FilterOutlined color="currentColor" />}
            size={size}
            type="outline2"
            isHover={
              !!(
                (query?.StatusCode?.length || 0) > 0 ||
                query?.afterBodyLength ||
                query?.beforeBodyLength ||
                query?.afterDurationMs ||
                query?.beforeDurationMs ||
                (query?.Color?.length || 0) > 0 ||
                (query?.ExtractedResults?.length || 0) > 0
              )
            }
          />
        </YakitPopover>
        <Divider type="vertical" style={{ margin: 0, top: 1 }} />
        {isShowMatch && (
          <>
            {+(secondNodeSize?.width || 0) >= 610 ? (
              <>
                {noPopconfirm ? (
                  <YakitButton
                    type="primary"
                    size={size}
                    onClick={() => {
                      matchSubmit && matchSubmit()
                    }}
                  >
                    {t('SecondNodeExtra.matchAndExtract')}
                  </YakitButton>
                ) : (
                  <YakitPopconfirm
                    title={t('SecondNodeExtra.matchOnlyConfirm')}
                    onConfirm={() => {
                      cancelCurrentHTTPFuzzer && cancelCurrentHTTPFuzzer()
                      matchSubmit && matchSubmit()
                    }}
                    placement="top"
                  >
                    <YakitButton type="primary" size={size}>
                      {t('SecondNodeExtra.matchAndExtract')}
                    </YakitButton>
                  </YakitPopconfirm>
                )}
              </>
            ) : (
              <>
                {noPopconfirm ? (
                  <Tooltip title={t('SecondNodeExtra.matchAndExtract')}>
                    <YakitButton
                      type="outline2"
                      size={size}
                      icon={<PlugsOutlined color="currentColor" />}
                      onClick={() => {
                        matchSubmit && matchSubmit()
                      }}
                    />
                  </Tooltip>
                ) : (
                  <YakitPopconfirm
                    title={t('SecondNodeExtra.matchOnlyConfirm')}
                    onConfirm={() => {
                      cancelCurrentHTTPFuzzer && cancelCurrentHTTPFuzzer()
                      matchSubmit && matchSubmit()
                    }}
                    placement="top"
                  >
                    <Tooltip title={t('SecondNodeExtra.matchAndExtract')}>
                      <YakitButton type="outline2" size={size} icon={<PlugsOutlined color="currentColor" />} />
                    </Tooltip>
                  </YakitPopconfirm>
                )}
              </>
            )}
          </>
        )}
        {/* {+(secondNodeSize?.width || 0) >= 610 ? (
                    <YakitButton
                        type='outline2'
                        size={size}
                        onClick={() => {
                            if (successFuzzer.length === 0) {
                                showYakitModal({
                                    title: t("SecondNodeExtra.noWebFuzzerResponse"),
                                    content: <></>,
                                    footer: null
                                })
                                return
                            }
                            setResponseExtractorVisible(true)
                        }}
                    >
                        {t("SecondNodeExtra.extractResponseData")}
                    </YakitButton>
                ) : (
                    <Tooltip title={t("SecondNodeExtra.extractResponseData")}>
                        <YakitButton
                            type='outline2'
                            size={size}
                            icon={<OutlineBeakerIcon />}
                            onClick={() => {
                                if (successFuzzer.length === 0) {
                                    showYakitModal({
                                        title: t("SecondNodeExtra.noWebFuzzerResponse"),
                                        content: <></>,
                                        footer: null
                                    })
                                    return
                                }
                                setResponseExtractorVisible(true)
                            }}
                        />
                    </Tooltip>
                )} */}
        {onShowAll ? (
          +(secondNodeSize?.width || 0) >= 610 ? (
            <YakitButton type="outline2" size={'small'} onClick={onShowAll}>
              {t('HTTPFuzzerPage.trafficAnalysis')}
            </YakitButton>
          ) : (
            <Tooltip title={t('HTTPFuzzerPage.trafficAnalysis')}>
              <YakitButton type="outline2" onClick={onShowAll} icon={<PublicHTTPHistoryIcon />} size={size} />
            </Tooltip>
          )
        ) : null}
        {+(secondNodeSize?.width || 0) >= 610 ? (
          <YakitPopover
            title={t('SecondNodeExtra.exportData')}
            trigger={['click']}
            content={
              <>
                <Space>
                  <YakitButton
                    size={size}
                    type={'primary'}
                    onClick={() => {
                      setExportDataVisible(false)
                      emiter.emit(
                        'onGetExportFuzzer',
                        JSON.stringify({
                          pageId,
                          type: 'all',
                        }),
                      )
                    }}
                  >
                    {t('SecondNodeExtra.exportAll')}
                  </YakitButton>
                  <YakitButton
                    size={size}
                    type={'primary'}
                    onClick={() => {
                      setExportDataVisible(false)
                      emiter.emit(
                        'onGetExportFuzzer',
                        JSON.stringify({
                          pageId,
                          type: 'payload',
                        }),
                      )
                    }}
                  >
                    {t('SecondNodeExtra.exportPayloadOnly')}
                  </YakitButton>
                  {renderExtractedDataBtn()}
                </Space>
              </>
            }
            open={exportDataVisible}
            onOpenChange={(visible) => {
              setExportDataVisible(visible)
            }}
          >
            <YakitButton type="outline2" size={size}>
              {t('SecondNodeExtra.exportData')}
            </YakitButton>
          </YakitPopover>
        ) : (
          <YakitPopover
            title={t('SecondNodeExtra.exportData')}
            trigger={['click']}
            content={
              <>
                <Space>
                  <YakitButton
                    size={size}
                    type={'primary'}
                    onClick={() => {
                      setExportDataVisible(false)
                      emiter.emit(
                        'onGetExportFuzzer',
                        JSON.stringify({
                          pageId,
                          type: 'all',
                        }),
                      )
                    }}
                  >
                    {t('SecondNodeExtra.exportAll')}
                  </YakitButton>
                  <YakitButton
                    size={size}
                    type={'primary'}
                    onClick={() => {
                      setExportDataVisible(false)
                      emiter.emit(
                        'onGetExportFuzzer',
                        JSON.stringify({
                          pageId,
                          type: 'payload',
                        }),
                      )
                    }}
                  >
                    {t('SecondNodeExtra.exportPayloadOnly')}
                  </YakitButton>
                  {renderExtractedDataBtn()}
                </Space>
              </>
            }
            open={exportDataVisible}
            onOpenChange={(visible) => {
              setExportDataVisible(visible)
            }}
          >
            <Tooltip title={t('SecondNodeExtra.exportData')}>
              <YakitButton type="outline2" icon={<ExportOutlined />} size={size} />
            </Tooltip>
          </YakitPopover>
        )}
        <YakitModal
          title={t('SecondNodeExtra.extractFromResponsePacket')}
          onCancel={() => setResponseExtractorVisible(false)}
          open={responseExtractorVisible}
          width="80%"
          maskClosable={false}
          footer={null}
          closable={true}
          bodyStyle={{ padding: 0 }}
        >
          {responseExtractorVisible && extractorResponses && extractorResponses.length > 0 ? (
            <React.Suspense fallback={null}>
              <WebFuzzerResponseExtractor responses={extractorResponses} sendPayloadsType={sendPayloadsType} />
            </React.Suspense>
          ) : null}
        </YakitModal>
      </div>
    )
  }
  if (!onlyOneResponse && cachedTotal > 1 && showSuccess === 'false') {
    return (
      <>
        {!!failedCount && (
          <Tooltip title={t('SecondNodeExtra.exportPayload')}>
            <YakitButton
              style={{ marginRight: 10 }}
              type="outline2"
              icon={<ExportOutlined />}
              size={size}
              onClick={() => {
                emiter.emit(
                  'onGetExportFuzzer',
                  JSON.stringify({
                    pageId,
                    type: 'payload',
                  }),
                )
              }}
            />
          </Tooltip>
        )}
        {retryNoPopconfirm ? (
          <YakitButton
            type={'primary'}
            size="small"
            onClick={() => {
              retrySubmit && retrySubmit()
            }}
            disabled={failedCount === 0}
          >
            {t('YakitButton.retryAll')}
          </YakitButton>
        ) : (
          // <YakitPopconfirm
          //     title={"操作一键重试会结束暂停状态，是否确定操作？"}
          //     onConfirm={() => {
          //         resumeAndPause && resumeAndPause()
          //         setTimeout(() => {
          //             retrySubmit && retrySubmit()
          //         }, 300)
          //     }}
          //     placement='top'
          // >
          //     <YakitButton
          //         type={"primary"}
          //         size='small'
          //         disabled={failedFuzzer.length === 0}
          //     >
          //         一键重试
          //     </YakitButton>
          // </YakitPopconfirm>
          <YakitButton type={'primary'} size="small" disabled={true}>
            {t('YakitButton.retryAll')}
          </YakitButton>
        )}
      </>
    )
  }
  return <></>
})

export type FuzzerShowSuccess = 'true' | 'false' | 'Concurrent/Load'
interface SecondNodeTitleProps {
  cachedTotal: number
  rsp: FuzzerResponse
  onlyOneResponse: boolean
  successFuzzerLength: number
  failedFuzzerLength: number
  showSuccess: FuzzerShowSuccess
  setShowSuccess: (b: FuzzerShowSuccess) => void
  size?: YakitButtonProp['size']
  showConcurrentAndLoad: boolean
  selectionByteCount?: number
}

/**
 * @description 右边的返回内容 头部left内容
 */
export const SecondNodeTitle: React.FC<SecondNodeTitleProps> = React.memo((props) => {
  const {
    cachedTotal,
    rsp,
    onlyOneResponse,
    successFuzzerLength,
    failedFuzzerLength,
    showSuccess,
    setShowSuccess,
    size = 'small',
    showConcurrentAndLoad,
    selectionByteCount,
  } = props
  const { t, i18n } = useI18nNamespaces(['webFuzzer'])

  if (onlyOneResponse) {
    if (rsp.IsTooLargeResponse) {
      return (
        <YakitTag style={{ marginLeft: 8 }} color="danger">
          {t('SecondNodeTitle.oversizedResponse')}
        </YakitTag>
      )
    }
    return (
      <>
        {rsp.IsHTTPS && <YakitTag>{rsp.IsHTTPS ? 'https' : ''}</YakitTag>}
        {selectionByteCount ? (
          <ByteCountTag selectionByteCount={selectionByteCount || 0} itemKey="webfuzzerOneRes"></ByteCountTag>
        ) : (
          <YakitTag>
            {rsp.BodyLength}bytes / {rsp.DurationMs}ms
          </YakitTag>
        )}
        {rsp.IsAutoFixContentType && (
          <YakitTag color="danger">
            <Tooltip title={t('SecondNodeTitle.contentTypeModified')}>Content-Type</Tooltip>
          </YakitTag>
        )}
      </>
    )
  }
  if (cachedTotal >= 1) {
    const options = [
      {
        value: 'true',
        label: t('SecondNodeTitle.success', { count: successFuzzerLength > 9999 ? '9999+' : successFuzzerLength }),
      },
      {
        value: 'false',
        label: t('SecondNodeTitle.failure', { count: failedFuzzerLength > 9999 ? '9999+' : failedFuzzerLength }),
      },
    ]

    if (showConcurrentAndLoad) {
      options.push({
        value: 'Concurrent/Load',
        label: t('SecondNodeTitle.concurrencyLoad'),
      })
    }

    return (
      <div className={styles['second-node-title']}>
        <YakitRadioButtons
          size={size === 'small' ? 'small' : 'middle'}
          value={showSuccess}
          onChange={(e) => {
            setShowSuccess(e.target.value)
          }}
          buttonStyle="solid"
          options={options}
        />
      </div>
    )
  }
  return <></>
})

let fizzOverlayRoot: Root | null = null
let fizzOverlayDomNode: HTMLDivElement | null = null
export const onAddOverlayWidget = (editor, rsp, isShow?: boolean) => {
  // 先移除旧的 widget 和卸载 React Root
  onRemoveOverlayWidget(editor)
  if (!isShow) return

  fizzOverlayDomNode = document.createElement('div')
  fizzOverlayRoot = createRoot(fizzOverlayDomNode)
  fizzOverlayRoot.render(
    <YakitAntdProvider>
      <EditorOverlayWidget rsp={rsp} />
    </YakitAntdProvider>,
  )

  const fizzOverlayWidget = {
    getDomNode() {
      return fizzOverlayDomNode!
    },
    getId() {
      return 'monaco.fizz.overlaywidget'
    },
    getPosition() {
      return {
        preference: monaco.editor.OverlayWidgetPositionPreference.TOP_RIGHT_CORNER,
      }
    },
  }
  editor.addOverlayWidget(fizzOverlayWidget)
}
const onRemoveOverlayWidget = (editor) => {
  editor.removeOverlayWidget({
    getId() {
      return 'monaco.fizz.overlaywidget'
    },
  })
  if (fizzOverlayRoot) {
    fizzOverlayRoot.unmount()
    fizzOverlayRoot = null
  }
  fizzOverlayDomNode = null
}

interface EditorOverlayWidgetProps {
  rsp: FuzzerResponse
}

const EditorOverlayWidget: React.FC<EditorOverlayWidgetProps> = React.memo((props) => {
  const { rsp } = props
  const { t, i18n } = useI18nNamespaces(['webFuzzer'])
  if (!rsp) return <></>
  return (
    <div className={styles['editor-overlay-widget']}>
      {Number(rsp.DNSDurationMs) > 0 ? (
        <span>
          {t('EditorOverlayWidget.dnsTime')}
          {rsp.DNSDurationMs}ms
        </span>
      ) : (
        ''
      )}
      {rsp.RemoteAddr && (
        <span>
          {t('EditorOverlayWidget.remoteAddress')}
          {rsp.RemoteAddr}
        </span>
      )}
      {rsp.Proxy && (
        <span>
          {t('EditorOverlayWidget.proxy')}
          {rsp.Proxy}
        </span>
      )}
      {Number(rsp.FirstByteDurationMs) > 0 ? (
        <span>
          {t('EditorOverlayWidget.responseTime')}
          {rsp.FirstByteDurationMs}ms
        </span>
      ) : (
        ''
      )}
      {Number(rsp.TotalDurationMs) > 0 ? (
        <span>
          {t('EditorOverlayWidget.totalTime')}
          {rsp.TotalDurationMs}ms
        </span>
      ) : (
        ''
      )}
      {rsp.Url && <span>URL:{rsp.Url.length > 30 ? rsp.Url.substring(0, 30) + '...' : rsp.Url}</span>}
    </div>
  )
})

interface ResponseViewerProps {
  ref?: React.ForwardedRef<MatcherAndExtractionRefProps>
  fuzzerResponse: FuzzerResponse
  getPreviewNetwork?: () => PreviewNetwork | undefined
  defaultResponseSearch: string
  system?: string
  showMatcherAndExtraction: boolean
  setShowMatcherAndExtraction: (b: boolean) => void
  showExtra: boolean
  setShowExtra: (b: boolean) => void
  matcherValue: MatcherValueProps
  extractorValue: ExtractorValueProps
  defActiveKey: string
  defActiveType: MatchingAndExtraction
  defActiveKeyAndOrder: MatcherActiveKey
  onSaveMatcherAndExtraction: (matcherValue: MatcherValueProps, extractorValue: ExtractorValueProps) => void
  webFuzzerValue: string
  isHttps?: boolean
  request: string
  /** 当前页签的响应头显示状态 */
  responseHeadersHidden?: boolean
  onResponseHeadersHiddenChange?: (hidden: boolean) => void
  showResponseInfoSecondEditor: boolean
  setShowResponseInfoSecondEditor: (b: boolean) => void
  secondNodeTitle?: () => JSX.Element
  secondNodeExtra?: () => JSX.Element
  onSetOnlyOneResEditor: (editor: IMonacoEditor) => void
  /** 是否正在流式加载中，用于控制自动滚动到底部 */
  loading?: boolean

  keepSearchName?: string
  pageId?: string
  /** 隐藏页签时不把原文留在详情状态里 */
  inViewport?: boolean
  /** undefined 不渲染二进制组件，false 只展示不折叠，true 按阈值折叠 */
  foldBinaryFuzztag?: boolean
  binaryFoldThreshold?: number
  binarySettings?: React.ReactElement
}

export const ResponseViewer: React.FC<ResponseViewerProps> = React.memo(
  React.forwardRef((props, ref) => {
    const {
      fuzzerResponse,
      defaultResponseSearch,
      showExtra,
      setShowExtra,
      extractorValue,
      matcherValue,
      defActiveKey,
      defActiveType,
      defActiveKeyAndOrder,
      onSaveMatcherAndExtraction,
      showResponseInfoSecondEditor,
      setShowResponseInfoSecondEditor,
      isHttps,
      secondNodeTitle,
      secondNodeExtra,
      webFuzzerValue,
      request,
      responseHeadersHidden,
      onResponseHeadersHiddenChange,
      inViewport = true,
      keepSearchName,
      onSetOnlyOneResEditor,
      loading,
      pageId,
      foldBinaryFuzztag,
      binaryFoldThreshold,
      binarySettings,
    } = props
    const { t, i18nRefresh } = useI18nNamespaces(['webFuzzer'])
    const rawScope = fuzzerResponse?.RawScope || (pageId ? fuzzerPageScope(pageId) : undefined)
    const storedRaw = useFuzzerResponseRaw(
      fuzzerResponse?.UUID,
      fuzzerResponse?.RawVersion,
      inViewport !== false,
      rawScope,
    )
    const responsePacket = fuzzerResponse?.ResponseRaw?.byteLength ? fuzzerResponse.ResponseRaw : storedRaw

    const [showMatcherAndExtraction, setShowMatcherAndExtraction] = useControllableValue<boolean>(props, {
      defaultValuePropName: 'showMatcherAndExtraction',
      valuePropName: 'showMatcherAndExtraction',
      trigger: 'setShowMatcherAndExtraction',
    })
    const [reason, setReason] = useState<string>(t('ResponseViewer.unknownReason'))

    const [activeKey, setActiveKey] = useState<string>('')
    const [activeType, setActiveType] = useState<MatchingAndExtraction>('matchers')
    const [activeKeyAndOrder, setDefActiveKeyAndOrder] = useState<MatcherActiveKey>({
      order: 0,
      defActiveKey: '',
    })
    useEffect(() => {
      setActiveKey(defActiveKey)
    }, [defActiveKey])
    useEffect(() => {
      setActiveType(defActiveType)
    }, [defActiveType])
    useEffect(() => {
      setDefActiveKeyAndOrder(defActiveKeyAndOrder)
    }, [defActiveKeyAndOrder])

    useEffect(() => {
      try {
        let r = t('ResponseViewer.unknownReason')
        r = fuzzerResponse!.Reason
        setReason(r)
        setShowExtra(
          (fuzzerResponse.Payloads && fuzzerResponse.Payloads.length > 0) ||
            fuzzerResponse.ExtractedResults.filter((i) => i.Key !== '' || i.Value !== '').length > 0,
        )
      } catch (e) {}
    }, [fuzzerResponse, i18nRefresh])

    const responseEditorRightMenu: OtherMenuListProps = useMemo(() => {
      return {
        overlayWidgetv: {
          menu: [
            {
              key: 'is-show-add-overlay-widgetv',
              label: showResponseInfoSecondEditor
                ? t('ResponseViewer.hideResponseInfo')
                : t('ResponseViewer.showResponseInfo'),
            },
          ],
          onRun: () => {
            setRemoteValue(HTTP_PACKET_EDITOR_Response_Info, `${!showResponseInfoSecondEditor}`)
            setShowResponseInfoSecondEditor(!showResponseInfoSecondEditor)
          },
        },
        showMatcherAndExtraction: {
          menu: [
            { type: 'divider' },
            {
              key: 'show-matchers',
              label: t('ResponseViewer.matcher'),
            },
            {
              key: 'show-extractors',
              label: t('ResponseViewer.extractor'),
            },
          ],
          onRun: (editor, key) => {
            switch (key) {
              case 'show-matchers':
                setShowMatcherAndExtraction(true)
                setActiveType('matchers')
                break
              case 'show-extractors':
                setShowMatcherAndExtraction(true)
                setActiveType('extractors')
                break
              default:
                break
            }
          },
        },
      }
    }, [showResponseInfoSecondEditor, i18nRefresh])
    const ResizeBoxProps = useCreation(() => {
      const p = {
        firstRatio: '100%',
        secondRatio: '0%',
      }
      if (showMatcherAndExtraction) {
        p.secondRatio = '50%'
        p.firstRatio = '50%'
      }
      if (showExtra) {
        p.firstRatio = '80%'
        p.secondRatio = '20%'
      }
      return p
    }, [showMatcherAndExtraction, showExtra])
    const show = useMemo(() => showMatcherAndExtraction || showExtra, [showMatcherAndExtraction, showExtra])
    const otherEditorProps = useCreation(() => {
      const overlayWidget = {
        onAddOverlayWidget: (editor, isShow) => onAddOverlayWidget(editor, fuzzerResponse, isShow),
      }
      return overlayWidget
    }, [fuzzerResponse])
    const onClose = useMemoizedFn(() => {
      setShowMatcherAndExtraction(false)
    })

    // 一个响应的编辑器美化渲染缓存：首帧同步读取本地镜像
    const [resTypeOptionVal, setResTypeOptionVal] = useState<RenderTypeOptionVal | undefined>(
      () =>
        (getEditorViewCache(FuzzerRemoteGV.WebFuzzerOneResEditorBeautifyRender) || undefined) as
          | RenderTypeOptionVal
          | undefined,
    )
    // 编辑器编码
    const [codeKey, setCodeKey] = useState<string>('')
    const [codeLoading, setCodeLoading] = useState<boolean>(false)
    const [codeValue, setCodeValue] = useState<string>('')
    useEffect(() => {
      if (responsePacket.byteLength || fuzzerResponse?.UUID) {
        getRemoteValue(FuzzerRemoteGV.WebFuzzerOneResEditorBeautifyRender).then((res) => {
          setResTypeOptionVal(res || undefined)
          setEditorViewCache(FuzzerRemoteGV.WebFuzzerOneResEditorBeautifyRender, res || '')
        })
        getRemoteValue(FuzzerRemoteGV.FuzzerCodeEnCoding).then((res) => {
          if (res) {
            setCodeKey(res)
            if (res !== 'utf-8') {
              setCodeLoading(true)
            }
          } else {
            setCodeKey('utf-8')
          }
        })
      }
    }, [fuzzerResponse, responsePacket])

    // 仅当存在响应方向的 chunk（SSE 等响应增量）时才算流式响应；
    // 请求分块（Direction=REQUEST）不应触发流式响应展示路径。
    // 整批任务还在跑时 loading 仍为 true。当前这条已经收到结束标记，就不再当流式：
    // 编辑器改用拼好的全文，增量追加随之停止，末尾正文不会被清掉。
    const responseChunks = (fuzzerResponse?.RandomChunkedData || []).filter(isResponseChunkedData)
    const currentResponseOpen = responseChunks.length > 0 && !responseChunks[responseChunks.length - 1]?.IsFinal
    const isStreamingResponse = !!loading && currentResponseOpen

    const assembledResponsePackage = useCreation(() => {
      const header = responsePacket
      // 仅拼接响应方向的 chunk（SSE 等响应增量）。请求分块（Direction=REQUEST，
      // 随机分块传输发送的请求 body）不能拼到响应里，否则会出现「开启分块传输后
      // 响应回显请求 body」的 bug。缺省 Direction（兼容旧后端）按响应处理。
      const chunks = (fuzzerResponse?.RandomChunkedData || []).filter(isResponseChunkedData)
      if (chunks.length === 0) return header

      const bodyParts = chunks
        .slice()
        .sort((a, b) => (Number(a?.Index) || 0) - (Number(b?.Index) || 0))
        .map((c) => c?.Data || new Uint8Array())
        .filter((d) => d.length > 0)
      if (bodyParts.length === 0) return header

      const bodyLen = bodyParts.reduce((acc, cur) => acc + cur.length, 0)
      const body = new Uint8Array(bodyLen)
      let offset = 0
      bodyParts.forEach((p) => {
        body.set(p, offset)
        offset += p.length
      })

      const maxBodyBytes = 5 * 1024 * 1024
      const boundedBody = body.length > maxBodyBytes ? body.subarray(body.length - maxBodyBytes) : body

      const out = new Uint8Array(header.length + boundedBody.length)
      out.set(header, 0)
      out.set(boundedBody, header.length)
      return out
    }, [responsePacket, fuzzerResponse?.RandomChunkedData, fuzzerResponse?.BodyLength, fuzzerResponse?.DurationMs])

    // 切走页签时原文 hook 会把已读响应头丢掉。流式正文是追加进编辑器的，基座一变空，已追加的 body 就被覆盖，
    // 且增量下标不会回头。响应头文本不变就沿用同一个字符串，编辑器不会重建。
    const streamingHeaderRef = useRef<{ uuid?: string; text: string }>({ text: '' })
    if (streamingHeaderRef.current.uuid !== fuzzerResponse?.UUID) {
      streamingHeaderRef.current = { uuid: fuzzerResponse?.UUID, text: '' }
    }
    if (isStreamingResponse && responsePacket.byteLength) {
      const text = Uint8ArrayToString(responsePacket)
      if (text !== streamingHeaderRef.current.text) streamingHeaderRef.current.text = text
    }
    const streamingHeaderText = streamingHeaderRef.current.text

    const responseHeaderString = useCreation(() => {
      if (isStreamingResponse) return streamingHeaderText
      return Uint8ArrayToString(responsePacket)
    }, [isStreamingResponse, streamingHeaderText, responsePacket])

    const responseRawString = useCreation(() => {
      // Streaming mode: the body is appended into Monaco via `useChunkAutoScrollToBottom`,
      // so keep the base `originValue` stable as the header to avoid wiping the editor.
      if (isStreamingResponse) return responseHeaderString
      return Uint8ArrayToString(assembledResponsePackage)
    }, [isStreamingResponse, responseHeaderString, assembledResponsePackage])

    const copyUrl = useMemoizedFn(() => {
      copyAsUrl({ Request: request, IsHTTPS: !!isHttps }, 'withQuery')
    })
    const copyUrlWithoutQuery = useMemoizedFn(() => {
      copyAsUrl({ Request: request, IsHTTPS: !!isHttps }, 'withoutQuery')
    })
    const onClickOpenBrowserMenu = useMemoizedFn(() => {
      ipcRenderer
        .invoke('ExtractUrl', { Request: request, IsHTTPS: !!isHttps })
        .then((data: { Url: string }) => {
          openExternalWebsite(data.Url)
        })
        .catch((e) => {
          yakitNotify('error', t('ResponseViewer.copyUrlFailed'))
        })
    })

    const editorDownBodyParams = useMemo(() => {
      return {
        HiddenIndex: fuzzerResponse.HiddenIndex,
        RuntimeId: fuzzerResponse.RuntimeID,
        IsRequest: false,
      }
    }, [fuzzerResponse.HiddenIndex, fuzzerResponse.RuntimeID])

    // 计算当前显示的值
    // - 流式阶段：强制用 header 作为稳定的 base（body 由 hook 增量追加）
    // - 非流式阶段：支持编码转换；codeValue 未准备好时兜底展示原始内容
    // 超限后只剩尾段。已经追加过的前段留在编辑器里，基座继续用响应头。
    const keepAppendedBody = !!fuzzerResponse?.ChunkedDataTruncated && !!streamingHeaderText && !currentResponseOpen
    const showHeaderBase = isStreamingResponse || keepAppendedBody
    const currentOriginValue = showHeaderBase
      ? streamingHeaderText
      : codeKey === 'utf-8'
        ? responseRawString
        : codeValue || responseRawString

    const currentOriginalPackage = showHeaderBase ? responsePacket : assembledResponsePackage

    // 自动滚动到底部 hook（仅在流式加载时启用）
    const { handleEditorMount } = useChunkAutoScrollToBottom({
      chunkedData: fuzzerResponse.RandomChunkedData,
      id: fuzzerResponse?.UUID,
      onEditorMount: onSetOnlyOneResEditor,
      resetKey: showHeaderBase ? streamingHeaderText : undefined,
    })

    return (
      <>
        <YakitResizeBox
          isVer={true}
          lineStyle={{ display: !show ? 'none' : '', background: 'var(--Colors-Use-Basic-Background)' }}
          firstNodeStyle={{ padding: !show ? 0 : undefined, background: 'var(--Colors-Use-Basic-Background)' }}
          firstNode={
            <NewHTTPPacketEditor
              showHeaderVisibilityToggle
              headerVisibilityInMore
              responseHeadersHidden={responseHeadersHidden}
              onResponseHeadersHiddenChange={onResponseHeadersHiddenChange}
              keepSearchName={keepSearchName}
              language={fuzzerResponse?.DisableRenderStyles ? 'text' : undefined}
              isShowBeautifyRender={!fuzzerResponse?.IsTooLargeResponse}
              defaultHttps={isHttps}
              url={fuzzerResponse.Url}
              getPreviewNetwork={props.getPreviewNetwork}
              previewResponseId={fuzzerResponse.UUID}
              defaultSearchKeyword={defaultResponseSearch}
              originValue={currentOriginValue}
              originalPackage={currentOriginalPackage}
              readOnly={true}
              isResponse={true}
              loading={codeLoading}
              showDefaultExtra={false}
              title={secondNodeTitle && secondNodeTitle()}
              AfterBeautifyRenderBtn={
                <React.Suspense fallback={null}>
                  <CodingPopover
                    key="coding"
                    originValue={currentOriginalPackage}
                    onSetCodeLoading={setCodeLoading}
                    codeKey={codeKey}
                    onSetCodeKey={(codeKey) => {
                      setCodeKey(codeKey)
                      setRemoteValue(FuzzerRemoteGV.FuzzerCodeEnCoding, codeKey)
                    }}
                    onSetCodeValue={setCodeValue}
                  />
                </React.Suspense>
              }
              extraEnd={secondNodeExtra && secondNodeExtra()}
              editorOperationRecord="HTTP_FUZZER_PAGE_EDITOR_RECORF_RESPONSE"
              emptyOr={
                !fuzzerResponse?.Ok && (
                  <Result
                    status={
                      reason.includes('tcp: i/o timeout') ||
                      reason.includes('empty response') ||
                      reason.includes('no such host') ||
                      reason.includes('cannot create proxy')
                        ? 'warning'
                        : 'error'
                    }
                    title={t('ResponseViewer.requestFailedOrServerError')}
                    // no such host
                    subTitle={(() => {
                      const reason = fuzzerResponse?.Reason || 'unknown'
                      if (reason.includes('tcp: i/o timeout')) {
                        return t('ResponseViewer.networkTimeout')
                      }
                      if (reason.includes('no such host')) {
                        return t('ResponseViewer.dnsOrHostError')
                      }
                      if (reason.includes('cannot create proxy')) {
                        return t('ResponseViewer.cannotSetProxy')
                      }
                      if (reason.includes('empty response')) {
                        return t('ResponseViewer.serverNoResponse')
                      }
                      return undefined
                    })()}
                    style={{ height: '100%', backgroundColor: 'var(--Colors-Use-Basic-Background)' }}
                  >
                    <>
                      {t('ResponseViewer.detailedReason')}
                      {fuzzerResponse.Reason}
                    </>
                  </Result>
                )
              }
              isAddOverlayWidget={showResponseInfoSecondEditor}
              contextMenu={responseEditorRightMenu}
              webFuzzerValue={webFuzzerValue}
              foldBinaryFuzztag={foldBinaryFuzztag}
              extraEditorProps={{
                isShowSelectRangeMenu: true,
                pageId,
                binaryFoldThreshold,
                binarySettings,
              }}
              typeOptionVal={resTypeOptionVal}
              onTypeOptionVal={(typeOptionVal) => {
                if (typeOptionVal !== undefined) {
                  setResTypeOptionVal(typeOptionVal)
                  setRemoteValue(FuzzerRemoteGV.WebFuzzerOneResEditorBeautifyRender, typeOptionVal)
                  setEditorViewCache(FuzzerRemoteGV.WebFuzzerOneResEditorBeautifyRender, typeOptionVal)
                } else {
                  setResTypeOptionVal(undefined)
                  setRemoteValue(FuzzerRemoteGV.WebFuzzerOneResEditorBeautifyRender, '')
                  setEditorViewCache(FuzzerRemoteGV.WebFuzzerOneResEditorBeautifyRender, '')
                }
              }}
              onClickUrlMenu={copyUrl}
              onClickUrlWithoutQueryMenu={copyUrlWithoutQuery}
              onClickOpenBrowserMenu={onClickOpenBrowserMenu}
              downbodyParams={editorDownBodyParams}
              onEditor={handleEditorMount}
              onClickOpenPacketNewWindowMenu={() => {
                openPacketNewWindow({
                  request: {
                    originValue: request,
                  },
                  response: {
                    originValue: codeKey === 'utf-8' ? responseRawString : codeValue,
                    originalPackage: assembledResponsePackage,
                    url: fuzzerResponse.Url,
                    previewNetwork: props.getPreviewNetwork?.(),
                    previewResponseId: fuzzerResponse.UUID,
                    defaultHttps: isHttps,
                  },
                })
              }}
              fixContentType={fuzzerResponse.FixContentType}
              originalContentType={fuzzerResponse.OriginalContentType}
              fixContentTypeHoverMessage={
                fuzzerResponse.IsSetContentTypeOptions === true ? t('ResponseViewer.xContentTypeOptionsNotice') : ''
              }
              {...otherEditorProps}
            />
          }
          secondNode={
            <>
              {showMatcherAndExtraction ? (
                <React.Suspense fallback={null}>
                  <MatcherAndExtraction
                    ref={ref}
                    onClose={onClose}
                    onSave={onSaveMatcherAndExtraction}
                    httpResponse={Uint8ArrayToString(assembledResponsePackage)}
                    httpRequest={request}
                    isHttps={isHttps}
                    matcherValue={matcherValue}
                    extractorValue={extractorValue}
                    defActiveKey={activeKey}
                    defActiveType={activeType}
                    defActiveKeyAndOrder={activeKeyAndOrder}
                    pageType="webfuzzer"
                  />
                </React.Suspense>
              ) : (
                <></>
              )}
              {showExtra ? (
                <ResponseViewerSecondNode fuzzerResponse={fuzzerResponse} onClose={() => setShowExtra(false)} />
              ) : (
                <></>
              )}
            </>
          }
          secondNodeStyle={{
            display: show ? '' : 'none',
            padding: 0,
            border: '1px solid var(--Colors-Use-Neutral-Border)',
            borderRadius: '0px 0px 0px 4px',
          }}
          lineDirection="bottom"
          secondMinSize={showMatcherAndExtraction ? 300 : 100}
          {...ResizeBoxProps}
        />
      </>
    )
  }),
)

interface ResponseViewerSecondNodeProps {
  fuzzerResponse: FuzzerResponse
  onClose: () => void
}
type tabType = 'payload' | 'extractContent'
const ResponseViewerSecondNode: React.FC<ResponseViewerSecondNodeProps> = React.memo((props) => {
  const { fuzzerResponse, onClose } = props
  const { t, i18n } = useI18nNamespaces(['webFuzzer'])
  const [type, setType] = useState<tabType>('payload')
  const option = useMemo(() => {
    return [
      {
        icon: <OutlinePayloadIcon />,
        value: 'payload',
        label: 'Payload',
      },
      {
        icon: <BeakerOutlined color="currentColor" />,
        value: 'extractContent',
        label: t('ResponseViewerSecondNode.extractContent'),
      },
    ]
  }, [])
  return (
    <div className={styles['payload-extract-content']}>
      <div className={styles['payload-extract-content-heard']}>
        <div className={styles['payload-extract-content-heard-tab']}>
          {option.map((item) => (
            <div
              key={item.value}
              className={classNames(styles['payload-extract-content-heard-tab-item'], {
                [styles['payload-extract-content-heard-tab-item-active']]: type === item.value,
              })}
              onClick={() => {
                setType(item.value as tabType)
              }}
            >
              <span className={styles['tab-icon']}>{item.icon}</span>
              {item.label}
            </div>
          ))}
        </div>
        <YakitButton type="text2" icon={<XOutlined color="currentColor" />} size="small" onClick={() => onClose()} />
      </div>
      <div className={styles['payload-extract-content-body']} style={{ display: type === 'payload' ? '' : 'none' }}>
        {fuzzerResponse.Payloads?.map((item, index) => (
          <p key={index}>{item}</p>
        ))}
        {fuzzerResponse.Payloads?.length === 0 && t('ResponseViewerSecondNode.none')}
      </div>
      <div
        className={classNames(styles['payload-extract-content-body'], 'yakit-descriptions')}
        style={{ display: type === 'extractContent' ? '' : 'none', padding: 0 }}
      >
        <Descriptions bordered size="small" column={2}>
          {fuzzerResponse.ExtractedResults.map((item, index) => (
            <Descriptions.Item label={<YakitCopyText showText={item.Key} />} span={2} key={index}>
              {item.Value ? <YakitCopyText showText={item.Value} /> : ''}
            </Descriptions.Item>
          ))}
        </Descriptions>

        {fuzzerResponse.ExtractedResults?.length === 0 && t('ResponseViewerSecondNode.none')}
      </div>
    </div>
  )
})

export const ByteCountTag: React.FC<{ selectionByteCount?: number; itemKey: string; style?: CSSProperties }> = ({
  selectionByteCount = 0,
  itemKey,
  style = {},
}) => {
  return selectionByteCount > 0 ? (
    <YakitTag key={itemKey} style={style}>
      {selectionByteCount} bytes
    </YakitTag>
  ) : (
    <></>
  )
}
