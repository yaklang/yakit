import type { AdvancedConfigValueProps } from '@/pages/fuzzer/HttpQueryAdvancedConfig/HttpQueryAdvancedConfigType'
import type { BrowserTransformSelectionContract } from '@/pages/browserExtension/browserTransformContract'
import { YakitRoute } from '@/enums/yakitRoute'
import { subscribeWithSelector, persist, type StorageValue } from 'zustand/middleware'
import type { AdvancedConfigShowProps } from '@/pages/fuzzer/HTTPFuzzerPage'
import { yakitNotify } from '@/utils/notification'
import { setRemoteProjectValue } from '@/utils/kv'
import { isMemfit } from '@/utils/envfile'
import debounce from 'lodash/debounce'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import cloneDeep from 'lodash/cloneDeep'
import isEqual from 'lodash/isEqual'
import { createWithEqualityFn } from 'zustand/traditional'
import type { HybridScanControlAfterRequest, HybridScanModeType } from '@/models/HybridScan'
import { defaultAdvancedConfigValue, defaultPostTemplate } from '@/defaultConstants/HTTPFuzzerPage'
import type { HTTPResponseMatcher } from '@/pages/fuzzer/MatcherAndExtractionCard/MatcherAndExtractionCardType'
import type { PluginSourceType } from '@/pages/pluginHub/type'
import { currentWebFuzzerProject, type WebFuzzerProject } from './webFuzzerProject'
import type { SyntaxFlowScanModeType } from '@/pages/yakRunnerCodeScan/YakRunnerCodeScanType'
import type { ConcurrencyAdvancedConfigValue } from '@/pages/fuzzer/FuzzerSequence/FuzzerPageConcurrency'
import type { FilterLibRuleKind } from '@/pages/ruleManagement/RuleManagementType'
import { JSONParseLog } from '@/utils/tool'
import type { configManagementTabType } from '.'
import type { AIMentionCommandParams } from '@/pages/ai-agent/components/aiMilkdownInput/aiMilkdownMention/aiMentionPlugin'
import type { IrifyAiCodeAuditStyle } from '@/pages/irifyAiCodeAudit/irifyAiCodeAuditStyle'
import i18n from '@/i18n/i18n'
import type { YakExecutorParam } from '@/pages/invoker/YakExecutorParams'
import type { CodecResponseProps, RightItemsProps } from '@/pages/codec/NewCodec'
import type { AISession } from '@/pages/ai-agent/type/aiChat'
import { omitAIAgentDraftSessionId, serializeAIAgentTabCache } from './aiAgentTabCache'
import { dedupePageNodesByPageId } from '@/pages/layout/mainOperatorContent/cacheNodeDedupe'
import { blockWorkspaceEdit, blockWorkspaceSave, flushWorkspaceDrafts } from './webFuzzerHandoff'
import { applyRemoteFuzzerSequenceCache, flushFuzzerSequenceCache } from './fuzzerSequence'
const tOriginal = i18n.getFixedT(null, 'store')

/**
 * @description 页面暂存数据
 * @property {PageNodeItemProps[]} pageNodeList 页面的一些信息
 * @property {string} routeKey 路由
 * @property {boolean} singleNode 是否为单开页面,单开页面的逻辑暂时没有写
 */
export interface PageProps {
  pageList: PageNodeItemProps[]
  routeKey: string
  singleNode: boolean
  currentSelectPageId: string
}

export interface PageNodeItemProps {
  id: string
  routeKey: string
  pageGroupId: string
  pageId: string
  pageName: string
  pageParamsInfo: PageParamsInfoProps
  sortFieId: number
  expand?: boolean
  color?: string
  // pageChildrenList: PageNodeItemProps[]
}

/** 页面保存的数据*/
interface PageParamsInfoProps {
  /** YakitRoute.HTTPFuzzer webFuzzer页面缓存数据 */
  webFuzzerPageInfo?: WebFuzzerPageInfoProps
  /**批量执行页面 */
  pluginBatchExecutorPageInfo?: PluginBatchExecutorPageInfoProps
  /**专项漏洞页面 */
  pocPageInfo?: PocPageInfoProps
  /**弱口令页面 */
  brutePageInfo?: BrutePageInfoProps
  /**端口扫描页面 */
  scanPortPageInfo?: ScanPortPageInfoProps
  /**空间引擎页面 */
  spaceEnginePageInfo?: SpaceEnginePageInfoProps
  /**简易版 安全检测页面 */
  simpleDetectPageInfo?: SimpleDetectPageInfoProps
  /**webSocketFuzzer页面 */
  websocketFuzzerPageInfo?: WebsocketFuzzerPageInfoProps
  /**流量分析器页面 */
  hTTPHistoryAnalysisPageInfo?: HTTPHistoryAnalysisPageInfo
  /**新建插件页面 */
  addYakitScriptPageInfo?: AddYakitScriptPageInfoProps
  /**打开插件仓库页面 */
  pluginHubPageInfo?: PluginHubPageInfoProps
  /**新建漏洞与风险统计页面 */
  riskPageInfo?: RiskPageInfoProps
  /** hTTPHacker v1 */
  hTTPHackerPageInfo?: HTTPHackerPageInfoProps
  auditCodePageInfo?: AuditCodePageInfoProps
  codeScanPageInfo?: CodeScanPageInfoProps
  /**记事本编辑页面 */
  modifyNotepadPageInfo?: ModifyNotepadPageInfoProps
  /** hTTPHacker v2 新版 */
  mitmHackerPageInfo?: MITMHackerPageInfoProps
  /** 编辑 ai-forge 模板页面 */
  modifyAIForgePageInfo?: AIForgeEditorPageInfoProps
  /** 新增 ai-forge 模板页面 */
  addAIForgePageInfo?: AIForgeEditorPageInfoProps
  /** 编辑 ai tool 页面 */
  modifyAIToolPageInfo?: AIToolEditorPageInfoProps
  /** 新增 ai tool 页面 */
  addAIToolPageInfo?: AIToolEditorPageInfoProps
  /** 扫描历史页面 */
  yakRunnerScanHistory?: YakRunnerScanHistoryPageInfoProps
  /** 并发页面高级配置 */
  ConcurrencyAdvancedConfigValue?: ConcurrencyAdvancedConfigValue
  /** 规则管理页面 */
  ruleManagementPageInfo?: RuleManagementPageInfoProps
  /** 审计漏洞页面 */
  auditHoleInfo?: AuditHoleInfoProps
  /** 配置管理页面 */
  configManagementParams?: {
    tab?: configManagementTabType
  }
  /** 插件执行页（Plugin_OP） */
  pluginOpPageInfo?: PluginOpPageInfoProps
  /** Codec 编解码页面 */
  codecPageInfo?: CodecPageInfoProps
  /** 管理右键插件页面 */
  manageRightClickPluginsPageInfo?: ManageRightClickPluginsPageInfoProps
  /** 右键插件执行结果页面 */
  contextMenuResultPageInfo?: ContextMenuResultPageInfoProps
  /** 应用设置页面 */
  settingsPageInfo?: SettingsPageInfoProps
  /** AI Agent 页面参数 */
  aiAgentPageInfo?: AIAgentPageInfoProps
}

export interface AIForgeEditorPageInfoProps {
  /** 编辑时使用，为 forge 模板 id */
  id: number
  source: YakitRoute
  [key: string]: any
}

export interface AIToolEditorPageInfoProps {
  id: number
  source: YakitRoute
}

export interface AddYakitScriptPageInfoProps {
  /**插件类型 */
  pluginType: string
  /**插件源码 */
  code: string
  source: YakitRoute
  [key: string]: any
}
export interface SpaceEnginePageInfoProps {}

export interface SimpleDetectPageInfoProps {
  /**执行批量执行的runtimeId */
  runtimeId: string
}

export interface AIAgentPageInfoProps {
  session?: AISession
  /** 固定欢迎页当前的草稿，仅在本次运行期间有效。 */
  draftSessionId?: string
  defualtAIMentionCommandParams?: AIMentionCommandParams[]
  /**
   * 可选：从其他页面跳转到 AI Agent 并自动触发 Forge 执行
   * - 主要用于 SyntaxFlow 规则美化等场景
   */
  forgeExec?: {
    /** ForgeName 可能存在别名，按顺序尝试命中 */
    forgeNameCandidates?: string[]
    /** 需要处理的规则内容（例如 SyntaxFlow 规则文本） */
    ruleContent?: string
    /** 附加参数（KVPair 形式传给后端） */
    extraParams?: Record<string, string>
    /** 是否自动执行（无需用户再次点击提交） */
    autoRun?: boolean
  }
}

export interface WebsocketFuzzerPageInfoProps {
  wsTls?: boolean
  wsRequest?: Uint8Array
  wsToServer?: Uint8Array
}

export interface CodecPageInfoProps {
  /** 编解码运行顺序，对应 NewCodec 的 RightItemsProps[] */
  rightItems?: RightItemsProps[]
  /** 输入框内容 */
  inputEditor?: string
  /** 执行输出，结构同 Codec 的 CodecResponseProps */
  outputResponse?: CodecResponseProps
}

export interface HTTPHistoryAnalysisPageInfo {
  verbose?: string
  webFuzzer?: boolean
  runtimeId?: string[]
  sourceType?: string
  pageId?: string
  matchers?: HTTPResponseMatcher[]
}

export interface PluginBatchExecutorPageInfoProps {
  /**执行批量执行的runtimeId */
  runtimeId: string
  /**批量执行结果的默认选中的tab默认值 */
  defaultActiveKey: string
  /**是否为https */
  https: boolean
  /**选中的数据History id */
  httpFlowIds: []
  /**请求包 */
  request: Uint8Array
  /**执行任务的状态 */
  hybridScanMode: HybridScanModeType
}
export interface WebFuzzerPageInfoProps {
  pageId: string
  /** 当前标签的请求头显示状态；新标签默认显示。 */
  requestHeadersHidden?: boolean
  /** 当前标签的响应头显示状态；新标签默认显示。 */
  responseHeadersHidden?: boolean
  /** 快速预览的请求头显示状态；新标签默认显示。 */
  previewRequestHeadersHidden?: boolean
  /** 快速预览的响应头显示状态；新标签默认显示。 */
  previewResponseHeadersHidden?: boolean
  browserTransformSelection?: BrowserTransformSelectionContract
  advancedConfigValue: AdvancedConfigValueProps
  request: string
  advancedConfigShow?: AdvancedConfigShowProps | null
  //高级配置中变量的二级Panel 展开项
  variableActiveKeys?: string[]
  // 热加载代码
  hotPatchCode: string
  // 共用热加载代码开关
  sharedHotReloadCode?: boolean
  /** 最后选中的历史记录，用于初次加载时恢复选中与「查看全部」开关状态 */
  lastSelectedHistory?: { id?: number; showAll: boolean }
}

export interface PocPageInfoProps {
  /** type 1会打开漏洞检测类型选择  2直接带着数据打开poc页面*/
  type?: number
  /**按组搜的选中 */
  selectGroup?: string[]
  /**按关键字搜的选中/poc内置组*/
  selectGroupListByKeyWord?: string[]
  formValue?: HybridScanControlAfterRequest
  /**是否为https */
  https: boolean
  /**选中的数据History id */
  httpFlowIds: []
  /**请求包 */
  request: Uint8Array
  /**执行批量执行的runtimeId */
  runtimeId: string
  /**执行任务的状态 */
  hybridScanMode: HybridScanModeType
  /**按关键词搜索的列表，搜索框的默认值, */
  defGroupKeywords?: string
}

export interface BrutePageInfoProps {
  /**输入目标 */
  targets: string
}

export interface ScanPortPageInfoProps {
  /**输入目标 */
  targets: string
}

export interface PluginHubPageInfoProps {
  /**切换到插件仓库指定tab */
  tabActive: PluginSourceType
  /**
   * @param uuid 打开插件的uuid
   * @param name 打开插件的name
   * @param tabActive 主动跳到详情里的指定 tab 上
   * @description tabActive-如果想打开指定 tab 页面里的指定子 tab，可以使用'/'进行分割，例如：'log/check'，log是主tab，check是子tab
   */
  detailInfo?: { uuid: string; name: string; tabActive?: string; isCorePlugin?: boolean }
  /**是否刷新列表(传 true-刷新列表和高级筛选, false-刷新列表, 不传不刷新) */
  refeshList?: boolean
  /**是否打开管理分组抽屉 */
  openGroupDrawer?: boolean
}

export interface RiskPageInfoProps {
  /**漏洞危险等级 */
  SeverityList?: string[]
}

export interface AuditHoleInfoProps {
  /** 漏洞危险等级 */
  Severity?: string[]
  RuntimeID?: string[]
}

interface ImmediatelyLaunchedInfo {
  host?: string
  port?: string
  enableInitialPlugin?: boolean
}
export interface HTTPHackerPageInfoProps {
  immediatelyLaunchedInfo?: ImmediatelyLaunchedInfo
}

export interface MITMHackerPageInfoProps {
  // 传空对象直接启动mitm 不传表示打开mitm
  immediatelyLaunchedInfo?: ImmediatelyLaunchedInfo
}

export interface AuditCodePageInfoProps {
  Schema: string
  // 基础路径 / 由Path、Variable、Value组成完整路径信息
  Path: string
  Variable?: string
  Value?: string
  // 正常操作查询
  Location: string
  Query?: { Key: string; Value: any }[]
  // 文件与高亮信息
  CodeRange?: string
  // 漏洞/规则 树所选中的下拉列表
  runtimeId?: string
  // 左侧tab选中
  leftTabActive?: string
  // 只看新增
  isShowCompare?: boolean
  refreshRiskOrRuleList?: boolean
  /** Irify「AI 代码审计」入口风格：'code'=AI 代码审计；'skill'=AI Skill 安全分析。
   *  仅用于 Irify_AI_Code_Audit 页面，决定默认 focus mode loop 与引导蒙版的预选。 */
  auditStyle?: IrifyAiCodeAuditStyle
}

export interface CodeScanPageInfoProps {
  projectName?: string
  projectId?: number
  historyName?: string[]
  codeScanMode?: SyntaxFlowScanModeType
  runtimeId?: string

  // rule 相关过滤条件
  RuleIds?: number[]
  GroupNames?: string[]
  Keyword?: string
  FilterLibRuleKind?: FilterLibRuleKind
  // 所选规则总数(PS：在页面跳转时如若存在GroupNames则需要查询其total进行展示)
  selectTotal?: number
  // 是否排除合规检测
  Purpose?: string[]
}

export interface ModifyNotepadPageInfoProps {
  /**需要跳转定位的dom元素id */
  domId?: string
  /**笔记本 线上:hash(string) 本地:Id(number)*/
  notepadHash?: string | number
  /**笔记本标题 */
  title?: string
  /**搜索关键词 */
  keyWordInfo?: { keyWord: string; position: number; line?: number }
  /**自动带入内容 */
  content?: string
}

export interface YakRunnerScanHistoryPageInfoProps {
  Programs: string[]
  ProjectIds: number[]
  SelectedProgramName?: string
}

export interface RuleManagementPageInfoProps {
  RuleNames?: string[]
}

export interface PluginOpPageInfoProps {
  pluginId: string
  pluginName: string
  Input: string
  ExecParams: YakExecutorParam[]
  Code: string
  PluginType: string
  autoExecute: boolean
  noHTTPRequestTemplate: boolean
}

export interface ManageRightClickPluginsPageInfoProps {
  tab: string
}

export interface SettingsPageInfoProps {
  /** 定位到侧栏某一设置项 */
  anchor?: string
  /** 定位到页内某一小标题 */
  section?: string
}

export interface ContextMenuResultPageInfoProps {
  executionID: string
  pluginName: string
}

interface PageInfoStoreProps {
  pages: Map<string, PageProps>

  selectGroupId: Map<string, string>

  currentPageTabRouteKey: YakitRoute | string

  /**设置 pages数据，例如：fuzzer缓存页面；未分组的关闭其他页面只保留当前页面*/
  setPagesData: (key: string, p: PageProps) => void
  /**设置组内的数据，例如:组内的关闭其他页面 */
  setPageNodeInfoByPageGroupId: (key, gId: string, list: PageNodeItemProps[]) => void

  /**通过组的id获取组下的页面数据 */
  getPagesDataByGroupId: (key: string, gId: string) => PageNodeItemProps[]
  /**通过id获取页面数据 */
  queryPagesDataById: (key: string, pageId: string) => PageNodeItemProps | undefined
  /**新增缓存页面数据 */
  addPagesDataCache: (key: string, v: PageNodeItemProps) => void
  /**更新缓存页面数据 */
  updatePagesDataCacheById: (key: string, v: PageNodeItemProps) => void
  /** 删除页面缓存数据*/
  removePagesDataCacheById: (key: string, id: string) => void
  /** 通过组id 删除组数据以及组下的页面缓存数据 */
  removePagesDataCacheByGroupId: (key: string, gId: string) => void

  /**设置页面中选中的组id */
  setSelectGroupId: (key: string, s: string) => void
  /**删除选中组 */
  removeCurrentSelectGroupId: (key: string) => void

  /**获取当前选中组内的tab名称 返回string[] */
  getCurrentGroupAllTabName: (key) => string[]
  /**获取当前选中组*/
  getCurrentSelectGroup: (key) => PageNodeItemProps | undefined
  clearAllData: () => void
  clearDataByRoute: (key: string) => void
  /**只保留指定路由的数据 */
  clearOtherDataByRoute: (routeKey: string | string[]) => void
  /** 设置当前激活的页面id */
  setCurrentSelectPageId: (routeKey: string, pageId: string) => void
  /** 获取当前激活的页面id */
  getCurrentSelectPageId: (routeKey: string) => string
  /** 通过 RuntimeId 获取页面数据 【批量执行/安全检测(简易版)】 */
  getPageInfoByRuntimeId: (routeKey: string, pageId: string) => PageNodeItemProps | undefined
  /**展开或者收起所有的组 isExpand:true展开/false收起*/
  updateGroupExpandOrRetract: (routeKey: string, isExpand: boolean) => void

  setCurrentPageTabRouteKey: (route: YakitRoute | string) => void
  getCurrentPageTabRouteKey: () => YakitRoute | string
}
export const defPage: PageProps = {
  pageList: [],
  routeKey: '',
  singleNode: false,
  currentSelectPageId: '',
}
const pageInfoToRuntimeIdMap = {
  [YakitRoute.BatchExecutorPage]: 'pluginBatchExecutorPageInfo',
  [YakitRoute.SimpleDetect]: 'simpleDetectPageInfo',
  [YakitRoute.PoC]: 'pocPageInfo',
  [YakitRoute.YakRunner_Code_Scan]: 'codeScanPageInfo',
}
export const usePageInfo = createWithEqualityFn<PageInfoStoreProps>()(
  subscribeWithSelector(
    persist(
      (set, get) => ({
        pages: new Map(),
        selectGroupId: new Map(),
        currentPageTabRouteKey: '',

        setPagesData: (key, values) => {
          if (key === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
          const newVal = new Map(get().pages).set(key, values)
          set({
            ...get(),
            pages: newVal,
          })
        },
        setPageNodeInfoByPageGroupId: (key, groupId, list) => {
          if (key === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
          const newVal = get().pages
          const current = newVal.get(key) || cloneDeep(defPage)
          const groupList: PageNodeItemProps[] = current.pageList.filter((ele) => ele.pageGroupId !== groupId)
          const newGroupList = groupList.concat(list)
          newVal.set(key, {
            ...current,
            pageList: newGroupList,
          })
          set({
            ...get(),
            pages: newVal,
          })
        },
        getPagesDataByGroupId: (key, groupId) => {
          const { pages } = get()
          const current = pages.get(key) || cloneDeep(defPage)
          return current.pageList.filter((ele) => ele.pageGroupId === groupId)
        },
        queryPagesDataById: (key, pageId) => {
          const { pages } = get()
          const current = pages.get(key) || cloneDeep(defPage)
          return current.pageList.find((ele) => ele.pageId === pageId)
        },
        getPageInfoByRuntimeId: (routeKey, runtimeId) => {
          const { pages } = get()
          const current = pages.get(routeKey) || cloneDeep(defPage)
          return current.pageList.find(
            (ele) => ele?.pageParamsInfo[pageInfoToRuntimeIdMap[routeKey]]?.runtimeId === runtimeId,
          )
        },
        addPagesDataCache: (key, value) => {
          if (key === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
          const newVal = get().pages
          const current = newVal.get(key) || cloneDeep(defPage)
          current.pageList.push(value)
          newVal.set(key, {
            ...current,
          })
          set({
            ...get(),
            pages: new Map(newVal),
          })
        },
        updatePagesDataCacheById: (key, value) => {
          if (key === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
          const { pages } = get()
          const current: PageProps = pages.get(key) || cloneDeep(defPage)
          const updateIndex: number = current.pageList.findIndex((ele) => ele.pageId === value.pageId)
          if (updateIndex !== -1) {
            current.pageList[updateIndex] = {
              ...value,
            }
            const newVal = pages.set(key, {
              ...current,
            })
            set({
              ...get(),
              pages: newVal,
            })
          }
        },
        removePagesDataCacheById: (key, id) => {
          if (key === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
          const newVal = get().pages
          const current: PageProps = newVal.get(key) || cloneDeep(defPage)
          const newPageList = current.pageList.filter((ele) => ele.pageId !== id)
          newVal.set(key, {
            ...current,
            pageList: newPageList,
          })
          set({
            ...get(),
            pages: newVal,
          })
        },
        removePagesDataCacheByGroupId: (key, gId) => {
          if (key === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
          const newVal = get().pages
          const current: PageProps = newVal.get(key) || cloneDeep(defPage)
          const newPageList = current.pageList.filter((ele) => ele.pageGroupId !== gId)
          newVal.set(key, {
            ...current,
            pageList: newPageList,
          })
          set({
            ...get(),
            pages: newVal,
          })
        },
        setCurrentSelectGroup: (key, groupId) => {},
        setSelectGroupId: (key, val) => {
          const selectGroupId = get().selectGroupId
          selectGroupId.set(key, val)
          set({
            ...get(),
            selectGroupId,
          })
        },
        removeCurrentSelectGroupId: (key) => {
          const { selectGroupId } = get()
          if (selectGroupId.size > 0) {
            selectGroupId.delete(key)
            set({
              ...get(),
              selectGroupId,
            })
          }
        },
        getCurrentGroupAllTabName: (key) => {
          const { selectGroupId, pages } = get()
          const currentGroupId = selectGroupId.get(key)
          const currentPages: PageProps = pages.get(key) || cloneDeep(defPage)
          return currentPages.pageList.filter((ele) => ele.pageGroupId === currentGroupId).map((ele) => ele.pageName)
        },
        getCurrentSelectGroup: (key) => {
          const { selectGroupId, pages } = get()
          const currentGroupId = selectGroupId.get(key)
          const currentPages: PageProps = pages.get(key) || cloneDeep(defPage)
          return currentPages.pageList.find((ele) => ele.pageGroupId === currentGroupId)
        },
        clearAllData: () => {
          set({
            pages: new Map(),
            selectGroupId: new Map(),
          })
        },
        clearDataByRoute: (key) => {
          if (key === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
          const { selectGroupId, pages } = get()
          selectGroupId.delete(key)
          pages.delete(key)
          set({
            pages: new Map(pages),
            selectGroupId: new Map(selectGroupId),
          })
        },
        clearOtherDataByRoute: (key) => {
          const { selectGroupId, pages } = get()
          const keys = Array.isArray(key) ? key : [key]
          set({
            pages: new Map([...pages].filter(([route]) => keys.includes(route))),
            selectGroupId: new Map([...selectGroupId].filter(([route]) => keys.includes(route))),
          })
        },
        setCurrentSelectPageId: (key, pageId) => {
          const newPages = get().pages
          const currentPage = newPages.get(key) || cloneDeep(defPage)
          newPages.set(key, {
            ...currentPage,
            currentSelectPageId: pageId,
          })
          set({
            ...get(),
            pages: newPages,
          })
        },
        getCurrentSelectPageId: (key) => {
          const { pages } = get()
          const current = pages.get(key) || cloneDeep(defPage)
          return current.currentSelectPageId
        },
        updateGroupExpandOrRetract: (key, isExpand) => {
          if (key === YakitRoute.HTTPFuzzer && blockWorkspaceEdit()) return
          const newPages = get().pages
          const currentPage = newPages.get(key) || cloneDeep(defPage)
          const newPageList = currentPage.pageList.map((ele) => {
            if (ele.pageId.endsWith('group')) {
              return {
                ...ele,
                expand: isExpand,
              }
            }
            return ele
          })
          newPages.set(key, {
            ...currentPage,
            pageList: newPageList,
          })
          set({
            ...get(),
            pages: newPages,
          })
        },
        setCurrentPageTabRouteKey: (route: YakitRoute | string) => {
          set({
            ...get(),
            currentPageTabRouteKey: route,
          })
        },
        getCurrentPageTabRouteKey: () => {
          const { currentPageTabRouteKey } = get()
          return currentPageTabRouteKey
        },
      }),
      {
        name: 'page-info',
        storage: {
          getItem: async (name: string) => {
            try {
              const str = sessionStorage.getItem(name)
              if (!str) return null
              const { state } = JSONParseLog(str, { page: 'pageInfo' })
              const pages = new Map<string, PageProps>(state.pages)
              const selectGroupId = new Map<string, string>(state.selectGroupId)
              if (!isMemfit()) {
                pages.delete(YakitRoute.AI_Agent)
                selectGroupId.delete(YakitRoute.AI_Agent)
              }
              return {
                state: {
                  ...state,
                  pages,
                  selectGroupId,
                },
              }
            } catch (error) {
              yakitNotify('error', tOriginal('pageInfo.parseFailed', { error: String(error) }))
              return null
            }
          },
          setItem: async (name, value: StorageValue<PageInfoStoreProps>) => {
            const includeRoute = ([route]: [string, unknown]) => route !== YakitRoute.AI_Agent || isMemfit()
            const str = JSON.stringify({
              state: {
                ...value.state,
                pages: [...value.state.pages]
                  .filter(includeRoute)
                  .map(([route, page]) => [
                    route,
                    route === YakitRoute.AI_Agent
                      ? { ...page, pageList: page.pageList.map(omitAIAgentDraftSessionId) }
                      : page,
                  ]),
                selectGroupId: [...value.state.selectGroupId].filter(includeRoute),
              },
            })
            sessionStorage.setItem(name, str)
          },
          removeItem: async (name: string): Promise<void> => {
            sessionStorage.removeItem(name)
          },
        },
      },
    ),
  ),
  Object.is,
)

// 与 Web Fuzzer 一样，由路由数据订阅触发防抖保存。
export const saveAIAgentCache = debounce(
  (page?: PageProps) => {
    if (!isMemfit()) return
    const pageList =
      page?.pageList.filter((node) => !node.pageParamsInfo?.aiAgentPageInfo?.session?.isDraftSession) ?? []
    return setRemoteProjectValue(RemoteAIAgentGV.AIAgentTabs, serializeAIAgentTabCache(pageList)).catch((error) => {
      yakitNotify('error', tOriginal('pageInfo.aiAgentCacheFailed', { error: String(error) }))
    })
  },
  500,
  { leading: true },
)

let remoteFuzzerCacheDepth = 0
let lastFuzzerCacheValue: string | undefined
let serializationFailure: unknown

// 编辑器会补齐配置。缓存中未指定的字段继续继承用户配置，显式的 false 和 [] 则表示重置。
const profileFields = ['proxy', 'dnsServers', 'etcHosts', 'resNumlimit', 'noSystemProxy', 'disableUseConnPool'] as const
export const rememberInheritedFuzzerSettings = (
  page: PageProps,
  nodes: { id: string; pageParams?: object | null }[],
) => {
  const project = currentWebFuzzerProject()
  if (!project) return
  const source = new Map(nodes.map((node) => [node.id, node.pageParams || {}]))
  project.inheritedSettings.clear()
  for (const node of page.pageList) {
    const params = source.get(node.pageId)
    const config = node.pageParamsInfo?.webFuzzerPageInfo?.advancedConfigValue
    if (!params || !config) continue
    const inherited = new Map<string, unknown>()
    for (const key of profileFields) {
      if (!Object.hasOwn(params, key)) inherited.set(key, cloneDeep(config[key]))
    }
    if (inherited.size) project.inheritedSettings.set(node.pageId, inherited)
  }
}

const serializeFuzzerCache = (page?: PageProps, saving = false) => {
  const cache = getFuzzerProcessedCacheData(page?.pageList || [])
  const project = currentWebFuzzerProject()
  for (const node of cache) {
    const inherited = project?.inheritedSettings.get(node.id)
    if (!inherited) continue
    const params: Record<string, unknown> = node.pageParams
    for (const [key, initial] of inherited) {
      if (isEqual(initial, params[key])) delete params[key]
      // 一旦保存过显式修改，之后改回初始值也要保留该字段。
      else if (saving) inherited.delete(key)
    }
  }
  return JSON.stringify(cache)
}

const writeFuzzerCache = debounce(
  (project: WebFuzzerProject, selectedState: PageProps, force = false) => {
    if (currentWebFuzzerProject() !== project) return
    try {
      const value = serializeFuzzerCache(selectedState, true)
      serializationFailure = undefined
      if (!force && value === lastFuzzerCacheValue) return
      lastFuzzerCacheValue = value
      project.tabs.enqueue(value).catch(() => {
        if (currentWebFuzzerProject() === project && lastFuzzerCacheValue === value) lastFuzzerCacheValue = undefined
      })
    } catch (error) {
      serializationFailure = error
      yakitNotify('error', tOriginal('pageInfo.webFuzzerCacheFailed', { error: String(error) }))
    }
  },
  500,
  { leading: true },
)

/** 只保存内容变化；选中项等运行态变化不应重写整个工作区。force 用于修复损坏的历史缓存。 */
export const saveFuzzerCache = Object.assign(
  (selectedState: PageProps, force = false) => {
    if (blockWorkspaceSave() || (remoteFuzzerCacheDepth > 0 && !force)) return
    const project = currentWebFuzzerProject()
    if (project) writeFuzzerCache(project, selectedState, force)
  },
  {
    cancel: () => {
      writeFuzzerCache.cancel()
      serializationFailure = undefined
      lastFuzzerCacheValue = undefined
      currentWebFuzzerProject()?.tabs.discard()
    },
    flush: async () => {
      writeFuzzerCache.flush()
      if (serializationFailure) throw serializationFailure
      await currentWebFuzzerProject()?.tabs.drain()
    },
  },
)

export const flushWebFuzzerBeforeProjectSwitch = async () => {
  if (!currentWebFuzzerProject()) return
  await flushWorkspaceDrafts()
  await Promise.all([saveFuzzerCache.flush(), flushFuzzerSequenceCache()])
}

export const acceptFuzzerSnapshot = (page: PageProps) => {
  currentWebFuzzerProject()?.tabs.discard()
  lastFuzzerCacheValue = serializeFuzzerCache(page)
}

/** 恢复和 MCP 推送已经持久化，只应用到 UI，取消旧快照的延迟回写；不合并并发编辑。 */
export const applyRemoteFuzzerCache = async <T>(apply: () => Promise<T>): Promise<T> => {
  writeFuzzerCache.cancel()
  currentWebFuzzerProject()?.tabs.discard()
  remoteFuzzerCacheDepth++
  try {
    return await applyRemoteFuzzerSequenceCache(apply)
  } finally {
    remoteFuzzerCacheDepth--
    lastFuzzerCacheValue = serializeFuzzerCache(usePageInfo.getState().pages.get(YakitRoute.HTTPFuzzer))
  }
}

/**
 * 处理 WF 需要缓存的数据。
 */
export const getFuzzerProcessedCacheData = (pageList: PageNodeItemProps[]) => {
  // 兜底：任何保存路径都不允许把重复 pageId 写进项目库（旧版本残留、MCP 推送合并等）。
  const cache = dedupePageNodesByPageId(pageList).map((ele) => {
    const advancedConfigValue = ele.pageParamsInfo?.webFuzzerPageInfo?.advancedConfigValue || defaultAdvancedConfigValue
    const hotPatchCode = ele.pageParamsInfo?.webFuzzerPageInfo?.hotPatchCode
    return {
      groupChildren: [],
      groupId: ele.pageGroupId,
      id: ele.pageId,
      sortFieId: ele.sortFieId,
      verbose: ele.pageName,
      expand: ele.expand,
      color: ele.color,
      pageParams: {
        // Persist every editor setting, including explicit resets to defaults.
        // batchTarget is a transient uploaded file; page/request metadata is saved below.
        ...Object.fromEntries(
          Object.keys(defaultAdvancedConfigValue)
            .filter((key) => key !== 'batchTarget')
            .map((key) => [key, advancedConfigValue[key as keyof AdvancedConfigValueProps]]),
        ),
        actualHost: advancedConfigValue.actualHost || '',
        id: ele.pageId,
        isHttps: advancedConfigValue.isHttps,
        params: advancedConfigValue.params,
        extractors: advancedConfigValue.extractors,
        matchers: advancedConfigValue.matchers,
        repeatTimes: advancedConfigValue.repeatTimes,
        concurrent: advancedConfigValue.concurrent,
        proxy: advancedConfigValue.proxy,
        minDelaySeconds: advancedConfigValue.minDelaySeconds,
        maxDelaySeconds: advancedConfigValue.maxDelaySeconds,
        request: ele.pageParamsInfo?.webFuzzerPageInfo?.request || defaultPostTemplate,
        requestHeadersHidden: ele.pageParamsInfo?.webFuzzerPageInfo?.requestHeadersHidden ?? false,
        responseHeadersHidden: ele.pageParamsInfo?.webFuzzerPageInfo?.responseHeadersHidden ?? false,
        previewRequestHeadersHidden: ele.pageParamsInfo?.webFuzzerPageInfo?.previewRequestHeadersHidden ?? false,
        previewResponseHeadersHidden: ele.pageParamsInfo?.webFuzzerPageInfo?.previewResponseHeadersHidden ?? false,
        hotPatchCode: hotPatchCode,
        browserTransformSelection: ele.pageParamsInfo?.webFuzzerPageInfo?.browserTransformSelection,
        lastSelectedHistory: ele.pageParamsInfo?.webFuzzerPageInfo?.lastSelectedHistory,
      },
    }
  })
  return cache
}
