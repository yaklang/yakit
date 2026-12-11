import PluginTabs from '@/components/businessUI/PluginTabs/PluginTabs'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { HorizontalScrollCard } from '../horizontalScrollCard/HorizontalScrollCard'
import styles from './PluginExecuteResult.module.scss'
import type {
  AuditHoleTableOnTabProps,
  PluginExecuteCodeProps,
  PluginExecuteCustomTableProps,
  PluginExecuteLogProps,
  PluginExecutePortTableProps,
  PluginExecuteResultProps,
  PluginExecuteResultTabContentProps,
  PluginExecuteWebsiteTreeProps,
  VulnerabilitiesRisksTableProps,
} from './PluginExecuteResultType'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import {
  useControllableValue,
  useCreation,
  useDebounceEffect,
  useDebounceFn,
  useInterval,
  useMemoizedFn,
  useUpdateEffect,
} from 'ahooks'
import emiter from '@/utils/eventBus/eventBus'
import type { RouteToPageProps } from '@/pages/layout/publicMenu/PublicMenu'
import { YakitRoute } from '@/enums/yakitRoute'
import { TableVirtualResize } from '@/components/TableVirtualResize/TableVirtualResize'
import type { SortProps } from '@/components/TableVirtualResize/TableVirtualResizeType'
import { formatJson } from '@/pages/yakitStore/viewers/base'
import { EngineConsole } from '@/components/baseConsole/BaseConsole'
import { WebTree } from '@/components/WebTree/WebTree'
import classNames from 'classnames'
import ReactResizeDetector from 'react-resize-detector'
import { YakitResizeBox } from '@/components/yakitUI/YakitResizeBox/YakitResizeBox'
import { ViewGridSolid } from '@yakit-libs/yakit-ui-icons/solid'
import { ExportExcel } from '@/components/DataExport/DataExport'
import type { QueryPortsRequest } from '@/pages/assetViewer/PortAssetPage'
import type { HoldGRPCStreamProps, StreamResult } from '@/hook/useHoldGRPCStream/useHoldGRPCStreamType'
import { YakitEditor } from '@/components/yakitUI/YakitEditor/YakitEditor'
import { PortTable } from '@/pages/assetViewer/PortTable/PortTable'
import { defQueryPortsRequest } from '@/pages/assetViewer/PortTable/utils'
import cloneDeep from 'lodash/cloneDeep'
import { yakitFailed } from '@/utils/notification'
import { sorterFunction } from '@/pages/fuzzer/components/HTTPFuzzerPageTable/HTTPFuzzerPageTable'
import { YakitRiskTable } from '@/pages/risks/YakitRiskTable/YakitRiskTable'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import type { QueryRisksRequest } from '@/pages/risks/YakitRiskTable/YakitRiskTableType'
import { defQueryRisksRequest } from '@/pages/risks/YakitRiskTable/constants'
import { TableTotalAndSelectNumber } from '@/components/TableTotalAndSelectNumber/TableTotalAndSelectNumber'
import { apiQueryRisksTotalByRuntimeId } from '@/pages/risks/YakitRiskTable/utils'
import {
  ChartPieOutlined,
  DocumentTextOutlined,
  LogOutlined,
  TableOutlined,
  TerminalOutlined,
  DocumentDuplicateOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { LocalList, LocalPluginLog, LocalText } from './LocalPluginLog'
import { CodeScanResult } from '@/pages/yakRunnerCodeScan/CodeScanResultTable/CodeScanResultTable'
import { YakitAuditHoleTable } from '@/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable'
import { HTTPFlowRealTimeTableAndEditor } from '@/components/HTTPHistory'
import { ErrorBoundary } from 'react-error-boundary'
import moment from 'moment'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { JSONParseLog } from '@/utils/tool'
import { setClipboardText } from '@/utils/clipboard'
import useGetSetState from '@/pages/pluginHub/hooks/useGetSetState'

const { ipcRenderer } = window.require('electron')

export const PluginExecuteResult: React.FC<PluginExecuteResultProps> = React.memo((props) => {
  const {
    streamInfo,
    runtimeId,
    loading,
    defaultActiveKey,
    pluginExecuteResultWrapper = '',
    PluginTabsRightNode,
    isCrawler = false,
    pluginType,
  } = props
  const { t, i18n } = useI18nNamespaces(['yakitRoute'])
  const handleChangeActiveKeyRef = useRef<boolean>(false)
  const [activeKey, setActiveKey] = useState<string | undefined>(undefined)
  const prevLoadingRef = useRef<boolean>(false)
  const [allTotal, setAllTotal] = useState<number>(0)
  const [tempTotal, setTempTotal] = useState<number>(0) // 在risk表没有展示之前得临时显示在tab上得小红点计数
  const [interval, setInterval] = useState<number | undefined>(1000)

  useUpdateEffect(() => {
    setAllTotal(0)
    setTempTotal(0)
    if (streamInfo.tabsState.find((item) => item.type === 'ssa-risk')) {
      setInterval(undefined)
    } else {
      setInterval(1000)
    }
  }, [runtimeId])
  useInterval(() => {
    if (runtimeId) getTotal()
  }, interval)

  const getTotal = useMemoizedFn(() => {
    apiQueryRisksTotalByRuntimeId(runtimeId).then((allRes) => {
      if (+allRes.Total > 0) {
        setTempTotal(+allRes.Total)
      }
    })
  })

  /**
   * 漏洞风险tab没有点击之前，tabContent不会渲染展示；不会请求数据
   * 强制渲染得话，组件内部不会请求数据
   * 采取：没有点击漏洞风险tab之前，由外面根据runtimeId查询是否有数据，有数据就展示对应得tab,以里面传出来得total为准，total>0后停止外面得useInterval，
   */
  const onSetRiskTotal = useMemoizedFn((total) => {
    if (total > 0) {
      setAllTotal(total)
      if (interval) setInterval(undefined)
    }
  })

  const renderTabContent = (ele: HoldGRPCStreamProps.InfoTab) => {
    switch (ele.type) {
      case 'risk':
        return runtimeId ? (
          <VulnerabilitiesRisksTable runtimeId={runtimeId} allTotal={allTotal} setAllTotal={onSetRiskTotal} />
        ) : (
          <></>
        )
      case 'port':
        return runtimeId ? <PluginExecutePortTable runtimeId={runtimeId} /> : <></>
      case 'http':
        return runtimeId ? (
          <PluginExecuteHttpFlow
            runtimeId={runtimeId}
            website={!!streamInfo.tabsInfoState['website']?.targets}
            isCrawler={isCrawler}
            pageType="Plugin"
          />
        ) : (
          <></>
        )
      case 'log':
        return <PluginExecuteLog loading={loading} messageList={streamInfo.logState} />
      case 'console':
        return <EngineConsole isMini={true} />
      case 'table': {
        const tableInfo: HoldGRPCStreamProps.InfoTable = streamInfo.tabsInfoState[ele.tabName] || {
          columns: [],
          data: [],
          name: '',
        }
        // 过滤掉数据中含有对象与数组的数据
        // tableInfo.data = tableInfo.data.filter((item) =>
        //   Object.values(item).every((value) => !(typeof value === 'object')),
        // )
        return <PluginExecuteCustomTable tableInfo={tableInfo} />
      }
      case 'text': {
        const textInfo: HoldGRPCStreamProps.InfoText = streamInfo.tabsInfoState[ele.tabName] || {
          content: '',
        }
        return <PluginExecuteCode content={textInfo.content} />
      }
      case 'result': {
        const { customProps } = ele
        return <CodeScanResult {...(customProps || {})} isExecuting={loading} runtimeId={runtimeId} />
      }
      case 'ssa-risk':
        return <AuditHoleTableOnTab runtimeId={runtimeId} />
      default:
        return <></>
    }
  }

  const showTabs = useMemo(() => {
    let tabs = streamInfo.tabsState
    // Codec 插件不展示 HTTP 流量 tab
    if (pluginType === 'codec') {
      tabs = tabs.filter((item) => item.type !== 'http')
    }
    if (!tempTotal && !tabs.find((item) => item.type === 'ssa-risk')) {
      return tabs.filter((item) => item.tabName !== t('YakitRoute.vulnerabilityAndrisk'))
    }
    return tabs
  }, [streamInfo.tabsState, tempTotal, pluginType, i18n.language])
  const showTabsRef = useRef(showTabs)
  showTabsRef.current = showTabs

  const tabBarRender = useMemoizedFn((tab: HoldGRPCStreamProps.InfoTab, length: number) => {
    if (tab.type === 'risk') {
      return (
        <>
          {tab.tabName}
          <span className={styles['plugin-execute-result-tabBar']}>{length}</span>
        </>
      )
    }
    if (tab.type === 'table') {
      return (
        <span className={styles['tab-with-icon']}>
          <TableOutlined color="currentColor" />
          {tab.tabName}
        </span>
      )
    }
    if (tab.type === 'text') {
      return (
        <span className={styles['tab-with-icon']}>
          <DocumentTextOutlined color="currentColor" />
          {tab.tabName}
        </span>
      )
    }

    return tab.tabName
  })
  const cardState = useCreation(() => {
    return streamInfo.cardState.filter((item) => {
      if (item.tag === 'no display') return false

      // “漏洞/风险/指纹”是汇总卡片；没有发现任何结果时不展示它。
      const card = item.info[0]
      const isEmptyRiskSummary =
        item.info.length === 1 &&
        (item.tag === '漏洞/风险/指纹' || card?.Id === '漏洞/风险/指纹') &&
        String(card?.Data ?? '').trim() !== '' &&
        Number(card?.Data) === 0

      return !isEmptyRiskSummary
    })
  }, [streamInfo.cardState])
  const showRiskTotal = useCreation(() => {
    if (allTotal > 0) return allTotal
    return tempTotal
  }, [allTotal, tempTotal])
  // 初始化 activeKey：兼容外部传入 defaultActiveKey 和 codec 插件逻辑
  useEffect(() => {
    if (defaultActiveKey) {
      setActiveKey(defaultActiveKey)
    } else if (pluginType === 'codec') {
      setActiveKey('执行结果')
    } else {
      const logTab = showTabsRef.current.find((tab) => tab.type === 'log')
      if (logTab) setActiveKey(logTab.tabName)
    }
  }, [defaultActiveKey, pluginType])

  // 插件执行结束后（loading: true -> false），自动切换到最合适的 Tab
  useEffect(() => {
    if (prevLoadingRef.current && !loading && !handleChangeActiveKeyRef.current) {
      const tabs = showTabsRef.current
      const builtinTypes = new Set(['http', 'log', 'console', 'risk'])
      const customTabs = tabs.filter((tab) => !builtinTypes.has(tab.type))

      // 统一收口：只有未手动切换过 Tab 时，才执行 setActiveKey
      const safeSetActiveKey = (key: string | undefined) => {
        if (!handleChangeActiveKeyRef.current) setActiveKey(key)
      }

      if (customTabs.length > 0) {
        safeSetActiveKey(customTabs[0].tabName)
      } else {
        const httpTab = tabs.find((tab) => tab.type === 'http')
        if (httpTab && runtimeId) {
          ipcRenderer
            .invoke('QueryHTTPFlows', {
              RuntimeId: runtimeId,
              Pagination: { Page: 1, Limit: 1, Order: 'desc', OrderBy: 'Id' },
            })
            .then((rsp: { Total: number }) => {
              if (rsp.Total > 0) {
                safeSetActiveKey(httpTab.tabName)
              } else {
                const logTab = tabs.find((tab) => tab.type === 'log')
                safeSetActiveKey(logTab?.tabName || tabs[0]?.tabName)
              }
            })
            .catch(() => {
              const logTab = tabs.find((tab) => tab.type === 'log')
              safeSetActiveKey(logTab?.tabName || tabs[0]?.tabName)
            })
        } else {
          const logTab = tabs.find((tab) => tab.type === 'log')
          safeSetActiveKey(logTab?.tabName || tabs[0]?.tabName)
        }
      }
    }
    prevLoadingRef.current = loading
  }, [loading])

  return (
    <div className={classNames(styles['plugin-execute-result'], pluginExecuteResultWrapper)}>
      {cardState.length > 0 && (
        <div className={styles['plugin-execute-result-wrapper']}>
          <HorizontalScrollCard title={'Data Card'} data={cardState} />
        </div>
      )}
      {showTabs.length > 0 && (
        <PluginTabs
          activeKey={activeKey}
          onChange={(key) => {
            handleChangeActiveKeyRef.current = true
            setActiveKey(key)
          }}
          tabBarExtraContent={{ right: PluginTabsRightNode }}
          items={showTabs.map((ele) => ({
            key: ele.tabName,
            label: tabBarRender(ele, showRiskTotal),
            children: renderTabContent(ele),
            className: styles['plugin-execute-result-tabPane'],
          }))}
        ></PluginTabs>
      )}
    </div>
  )
})
const PluginExecutePortTable: React.FC<PluginExecutePortTableProps> = React.memo((props) => {
  const { runtimeId } = props
  const { t } = useI18nNamespaces(['plugin'])
  const [params, setParams] = useState<QueryPortsRequest>({
    ...cloneDeep(defQueryPortsRequest),
    RuntimeId: runtimeId,
  })
  const onJumpPort = useMemoizedFn(() => {
    const info: RouteToPageProps = {
      route: YakitRoute.DB_Ports,
    }
    emiter.emit('menuOpenPage', JSON.stringify(info))
  })
  return (
    <PortTable
      query={params}
      setQuery={setParams}
      tableTitleExtraOperate={
        <>
          <YakitButton type="primary" icon={<ViewGridSolid color="currentColor" />} size="small" onClick={onJumpPort}>
            {t('PluginExecutePortTable.portAssetManagement')}
          </YakitButton>
        </>
      }
      containerClassName={styles['plugin-execute-port-table-container']}
      btnSize="small"
      detailBodyClassName={styles['plugin-execute-port-table-detail-body']}
    />
  )
})
/**HTTP 流量 */
export const PluginExecuteHttpFlow: React.FC<PluginExecuteWebsiteTreeProps> = React.memo((props) => {
  const {
    runtimeId,
    filterTagDom,
    website = false,
    isCrawler = false,
    sourceType,
    showAdvancedSearch = false,
    showSetting = false,
    pageType,
    onSetSelectedHttpFlowIds,
    onRegisterTableSelectApi,
    aiFlowSelection,
  } = props
  const { t } = useI18nNamespaces(['plugin'])

  const [height, setHeight] = useState<number>(300) //表格所在div高度

  const webTreeRef = useRef<any>()
  // 被点击的树节点URL参数
  const [includeInUrl, setIncludeInUrl] = useState<string[]>([])
  const [treeQueryparams, setTreeQueryparams] = useState<string>('')
  const [refreshTreeFlag, setRefreshTreeFlag] = useState<boolean>(false)
  const httpFlowParams = useMemo(() => {
    if (sourceType !== undefined) {
      return { SourceType: sourceType }
    }
    return { SourceType: isCrawler ? 'basic-crawler' : 'scan' }
  }, [sourceType, isCrawler])
  // 流量表筛选条件 改变 控制webtree刷新
  const onQueryParams = useMemoizedFn((queryParams: string, execFlag?: boolean) => {
    const treeQuery = JSONParseLog(queryParams, { page: 'PluginExecuteHttpFlow', fun: 'onQueryParams-treeQuery' }) || {}
    delete treeQuery.IncludeInUrl
    setTreeQueryparams(JSON.stringify(treeQuery))
    setRefreshTreeFlag(!!execFlag)
  })

  return (
    <div className={styles['plugin-execute-http-flow']}>
      <YakitResizeBox
        lineDirection="right"
        firstNodeStyle={{
          display: website ? '' : 'none',
        }}
        firstMinSize={website ? 300 : 0}
        lineStyle={{ display: website ? '' : 'none' }}
        secondNodeStyle={{ padding: 0 }}
        secondRatio={website ? '80%' : '100%'}
        firstNode={
          <div className={styles['plugin-execute-web-tree']}>
            <ReactResizeDetector
              onResize={(w, h) => {
                if (!w || !h) {
                  return
                }
                setHeight(h)
              }}
              handleHeight={true}
              refreshMode={'debounce'}
              refreshRate={50}
            />
            <WebTree
              ref={webTreeRef}
              height={height}
              searchPlaceholder={t('PluginExecuteHttpFlow.httpSearchPlaceholder')}
              treeExtraQueryparams={treeQueryparams}
              refreshTreeFlag={refreshTreeFlag}
              onSelectNodesKeys={(selectKeys) => setIncludeInUrl(selectKeys.map((i) => i + ''))}
              runTimeId={runtimeId}
            />
          </div>
        }
        secondNode={
          <HTTPFlowRealTimeTableAndEditor
            wrapperStyle={{ padding: 0 }}
            containerClassName={styles['current-http-table-container']}
            includeInUrl={includeInUrl}
            onQueryParams={onQueryParams}
            pageType={pageType}
            runtimeId={runtimeId}
            filterTagDom={filterTagDom}
            params={httpFlowParams}
            onSetSelectedHttpFlowIds={onSetSelectedHttpFlowIds}
            onRegisterTableSelectApi={onRegisterTableSelectApi}
            aiFlowSelection={aiFlowSelection}
            httpHistoryTableTitleStyle={{
              paddingTop: 12,
              paddingLeft: aiFlowSelection ? 0 : 8,
              paddingRight: 8,
            }}
            showSourceType={false}
            showAdvancedSearch={showAdvancedSearch}
            showProtocolType={false}
            showColorSwatch={false}
            showDelAll={false}
            showSetting={showSetting}
            showBatchActions={false}
            showFlod={false}
            titleHeight={47}
          />
        }
      ></YakitResizeBox>
    </div>
  )
})
/** 基础插件信息 / 日志 */
export const PluginExecuteLog: React.FC<PluginExecuteLogProps> = React.memo((props) => {
  const { loading, messageList, wrapperClassName } = props
  const { t, i18nRefresh } = useI18nNamespaces(['plugin'])
  const [activeKey, setActiveKey] = useState<string>('plugin-log')

  const list: StreamResult.Log[] = useCreation(() => {
    return (
      (messageList || [])
        .filter((i) => {
          return !((i?.level || '').startsWith('json-feature') || (i?.level || '').startsWith('feature-'))
        })
        // .splice(0, 25)
        .reverse()
    )
  }, [messageList])

  const echartsLists: StreamResult.Log[] = useCreation(() => {
    return messageList.filter((ele) => ele.level === 'json-graph')
  }, [messageList])
  const textLists: StreamResult.Log[] = useCreation(() => {
    const textTypes = ['text', 'code']
    return messageList.filter((ele) => textTypes.includes(ele.level))
  }, [messageList])
  const logTabs = useCreation(() => {
    const tab = [
      {
        name: t('PluginExecuteLog.plugin_log'),
        icon: <LogOutlined color="currentColor" size={16} />,
        number: 0,
        type: 'plugin-log',
      },
    ]
    if (echartsLists.length) {
      tab.push({
        name: t('PluginExecuteLog.statistical_chart'),
        icon: <ChartPieOutlined color="currentColor" />,
        number: echartsLists.length,
        type: 'echarts-statistics',
      })
    }
    if (textLists.length) {
      tab.push({
        name: t('PluginExecuteLog.output_text'),
        icon: <TerminalOutlined color="currentColor" />,
        number: textLists.length,
        type: 'output-text',
      })
    }
    return tab
  }, [echartsLists, textLists, i18nRefresh])

  const renderTabContent = (type: string) => {
    switch (type) {
      case 'plugin-log': {
        const currentTime = moment().format('YYYY-MM-DD')
        return (
          <LocalPluginLog
            loading={loading}
            list={list}
            heard={
              <>
                {' '}
                {currentTime} {t('PluginExecuteLog.log_query_result')}
              </>
            }
          />
        )
      }
      case 'echarts-statistics':
        return <LocalList list={echartsLists} />
      case 'output-text':
        return <LocalText list={textLists} />
      default:
        return <></>
    }
  }
  const onTabChange = useMemoizedFn((key: string) => {
    setActiveKey(key)
  })

  return (
    <>
      <PluginTabs
        activeKey={activeKey}
        onChange={onTabChange}
        type="line"
        wrapperClassName={classNames(styles['plugin-execute-log'], wrapperClassName)}
        items={logTabs.map((ele) => ({
          key: ele.type,
          label: (
            <div
              className={classNames(styles['log-tab-name'], {
                [styles['log-tab-name-active']]: activeKey === ele.type,
              })}
            >
              {ele.icon} {ele.name}
              {!!ele.number && <div className={styles['tab-number']}>{ele.number}</div>}
            </div>
          ),
          children: renderTabContent(ele.type),
        }))}
      ></PluginTabs>
    </>
  )
})

/**漏洞与风险tab表 */
export const VulnerabilitiesRisksTable: React.FC<VulnerabilitiesRisksTableProps> = React.memo((props) => {
  const { runtimeId, runTimeIDs, focusRiskId, onFocusRiskIdConsumed, filterTagDom, aiRiskSelection } = props
  const { t, i18n } = useI18nNamespaces(['plugin', 'yakitUi', 'yakitRoute'])
  const [riskLoading, setRiskLoading] = useState<boolean>(false)
  const [allTotal, setAllTotal] = useControllableValue<number>(props, {
    defaultValue: 0,
    valuePropName: 'allTotal',
    trigger: 'setAllTotal',
  })
  const [query, setQuery] = useState<QueryRisksRequest>({
    ...defQueryRisksRequest,
    RuntimeId: runtimeId,
    RuntimeIds: runTimeIDs,
  })

  useUpdateEffect(() => {
    setQuery((pre) => ({ ...pre, RuntimeId: runtimeId }))
  }, [runtimeId])

  useUpdateEffect(() => {
    setQuery((pre) => ({ ...pre, RuntimeIds: runTimeIDs }))
  }, [runTimeIDs])

  const onJumpRisk = useMemoizedFn(() => {
    const info: RouteToPageProps = {
      route: YakitRoute.DB_Risk,
    }
    emiter.emit('menuOpenPage', JSON.stringify(info))
  })
  return (
    <div className={styles['risks-table']}>
      <YakitSpin spinning={riskLoading}>
        <YakitRiskTable
          aiRiskSelection={aiRiskSelection}
          focusRiskId={focusRiskId}
          onFocusRiskIdConsumed={onFocusRiskIdConsumed}
          query={query}
          setQuery={setQuery}
          advancedQuery={true}
          setRiskLoading={setRiskLoading}
          renderTitle={
            <div
              className={classNames(styles['table-renderTitle'], {
                [styles['table-renderTitle-ai']]: !!aiRiskSelection,
              })}
            >
              <div className={styles['table-renderTitle-left']}>
                {aiRiskSelection ? (
                  aiRiskSelection.renderCount(allTotal)
                ) : (
                  <>
                    <span>{t('YakitRoute.vulnerabilityAndrisk')}</span>
                    <TableTotalAndSelectNumber total={allTotal} />
                  </>
                )}
                {filterTagDom}
              </div>
              <YakitButton type="outline2" size="small" onClick={onJumpRisk}>
                {t('YakitButton.view_all_button')}
              </YakitButton>
            </div>
          }
          riskWrapperClassName={styles['risks-table-wrapper']}
          tableVirtualResizeProps={{
            containerClassName: styles['table-container'],
            titleHeight: 44,
            ...(aiRiskSelection ? {} : { rowSelection: undefined }),
          }}
          yakitRiskDetailsBorder={false}
          excludeColumnsKey={aiRiskSelection ? [] : ['action']}
          allTotal={allTotal}
          setAllTotal={setAllTotal}
        />
      </YakitSpin>
    </div>
  )
})

/**审计漏洞tab表 */
export const AuditHoleTableOnTab: React.FC<AuditHoleTableOnTabProps> = React.memo((props) => {
  const { runtimeId } = props
  const { t } = useI18nNamespaces(['plugin', 'yakitUi', 'yakitRoute'])
  const [allTotal, setAllTotal] = useState<number>(0)

  const onJumpAuditHole = useMemoizedFn(() => {
    emiter.emit(
      'openPage',
      JSON.stringify({
        route: YakitRoute.YakRunner_Audit_Hole,
        params: {
          RuntimeID: [runtimeId],
        },
      }),
    )
  })

  const query = useMemo(() => {
    return {
      RuntimeID: [runtimeId],
    }
  }, [runtimeId])
  return (
    <div className={styles['risks-table']}>
      <YakitAuditHoleTable
        query={query}
        setAllTotal={setAllTotal}
        renderTitle={
          <div className={styles['table-renderTitle']}>
            <div className={styles['table-renderTitle-left']}>
              <span>{t('YakitRoute.vulnerabilityAndrisk')}</span>
              <TableTotalAndSelectNumber total={allTotal} />
            </div>
            <YakitButton type="outline2" size="small" onClick={onJumpAuditHole}>
              {t('YakitButton.view_all_button')}
            </YakitButton>
          </div>
        }
        riskWrapperClassName={styles['risks-table-wrapper']}
      />
    </div>
  )
})

/**插件执行的tab content 结构 */
const PluginExecuteResultTabContent: React.FC<PluginExecuteResultTabContentProps> = React.memo((props) => {
  const { title, extra, children, className = '' } = props
  return (
    <div className={styles['plugin-execute-result-tab-content']}>
      {(title || extra) && (
        <div className={styles['plugin-execute-result-tab-content-head']}>
          <div>{title}</div>
          <div>{extra}</div>
        </div>
      )}
      <div className={classNames(styles['plugin-execute-result-tab-content-body'], className)}>{children}</div>
    </div>
  )
})

const PluginExecuteCustomTable: React.FC<PluginExecuteCustomTableProps> = React.memo((props) => {
  const {
    tableInfo: { columns = [], data = [], name = '' },
  } = props
  const { t } = useI18nNamespaces(['plugin', 'yakitUi'])
  const [tableData, setTableData, getTableData] = useGetSetState(data)
  const [columnsData, setColumnsData] = useState(columns)

  const [sorterTable, setSorterTable] = useState<SortProps>()

  const [query, setQuery] = useState<any>({}) // 设置表头查询条件
  const [loading, setLoading] = useState<boolean>(false)

  const firstItemRef = useRef<any>()

  useEffect(() => {
    setTimeout(() => {
      const item = data[0]
      firstItemRef.current = data[0]
      onSetColumns(item)
    }, 500)
  }, [])
  useDebounceEffect(
    () => {
      if (!firstItemRef.current) {
        firstItemRef.current = data[0]
        onSetColumns(firstItemRef.current)
      }
      queryData()
    },
    [data],
    { wait: 300, leading: true },
  )
  useUpdateEffect(() => {
    update()
  }, [query, sorterTable])
  const onSetColumns = useMemoizedFn((item) => {
    if (!item) return
    const newColumns = columns.map((ele) => ({
      ...ele,
      // 所有列均启用排序，数字列按数值排序，字符串列按字符序排序
      sorterProps: {
        sorter: true,
      },
      filterProps: {
        filtersType: 'input',
      },
      // 每列筛选旁增加复制按钮，点击复制该列数据到剪贴板
      afterIconExtra: (
        <div
          className={styles['custom-table-copy-column']}
          onClick={(e) => {
            e.stopPropagation()
            const colData = getTableData()
              .map((row) => row[ele.dataKey])
              .join('\n')
            setClipboardText(colData)
          }}
        >
          <DocumentDuplicateOutlined size={16} />
        </div>
      ),
    }))
    setColumnsData(newColumns)
  })
  const update = useDebounceFn(
    () => {
      setLoading(true)
      new Promise((resolve, reject) => {
        try {
          queryData()
          resolve(true)
        } catch (error) {
          reject(error)
        }
      })
        .catch((e) => {
          yakitFailed(t('YakitNotification.search_failed', { error: e }))
        })
        .finally(() => {
          setTimeout(() => {
            setLoading(false)
          }, 200)
        })
    },
    {
      wait: 200,
    },
  ).run
  // 搜索
  const queryData = useMemoizedFn(() => {
    try {
      let list: any = []
      const length = data.length
      const queryHaveValue = {}
      // 找出有查询条件
      for (const key in query) {
        const objItem = query[key]
        if (objItem) {
          queryHaveValue[key] = query[key]
        }
      }
      // 所有查询条件为空时，返回原始数据
      if (Object.getOwnPropertyNames(queryHaveValue).length === 0) {
        list = [...data]
      } else {
        // 搜索
        for (let index = 0; index < length; index++) {
          const elementArrayItem = data[index]
          let isAdd: boolean[] = []
          for (const key in queryHaveValue) {
            const objItem = queryHaveValue[key]
            const isHave = `${elementArrayItem[key]}`.includes(objItem)
            isAdd.push(isHave)
          }
          // 所有条件都满足
          if (!isAdd.includes(false)) {
            list.push(elementArrayItem)
          }
          isAdd = []
        }
      }
      const newDataTable = sorterTable?.order === 'none' ? list : sorterFunction(list, sorterTable, '') || []
      setTableData(newDataTable)
    } catch (error) {
      yakitFailed(t('YakitNotification.search_failed', { error: `${error}` }))
    }
  })
  const getData = useMemoizedFn(() => {
    return new Promise((resolve) => {
      const header = columns.map((ele) => ele.title)
      const exportData = formatJson(header, data)
      const params = {
        header,
        exportData,
        response: {
          Pagination: {
            Page: 1,
          },
          Data: data,
          Total: data.length,
        },
      }
      resolve(params)
    })
  })
  const onTableChange = useMemoizedFn((page: number, limit: number, sorter: SortProps, filters: any, extra?: any) => {
    setQuery(filters)
    setSorterTable(sorter)
  })
  return (
    <ErrorBoundary
      FallbackComponent={({ error, resetErrorBoundary }) => {
        if (!error) {
          return <div>{t('YakitNotification.unknown_error')}</div>
        }
        return (
          <div>
            <p>{t('PluginExecuteCustomTable.logicCrashRetry')}</p>
            <pre>{error?.message}</pre>
          </div>
        )
      }}
    >
      <PluginExecuteResultTabContent
        // title={name}
        title={
          <span className={styles['table-title']}>
            Total<span className={styles['table-title-number']}>{data.length}</span>
          </span>
        }
        extra={
          <ExportExcel
            btnProps={{
              size: 'small',
              type: 'outline2',
            }}
            getData={getData}
            fileName={name || t('PluginExecuteCustomTable.outputTable')}
            text={t('PluginExecuteCustomTable.exportAll')}
          />
        }
        className={styles['plugin-execute-custom-table']}
      >
        <TableVirtualResize
          loading={loading}
          isRefresh={loading}
          isShowTitle={false}
          enableDrag={true}
          data={tableData}
          renderKey={'uuid'}
          pagination={{
            page: 1,
            limit: 50,
            total: data.length,
            onChange: () => {},
          }}
          columns={columnsData}
          containerClassName={styles['custom-table-container']}
          onChange={onTableChange}
        />
      </PluginExecuteResultTabContent>
    </ErrorBoundary>
  )
})

const PluginExecuteCode: React.FC<PluginExecuteCodeProps> = React.memo((props) => {
  const { content } = props
  return (
    <>
      <YakitEditor readOnly={true} value={content} type="plaintext" />
    </>
  )
})
