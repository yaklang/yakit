import type React from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { YakitResizeBox } from '@/components/yakitUI/YakitResizeBox/YakitResizeBox'
import { YakitCard } from '@/components/yakitUI/YakitCard/YakitCard'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { RefreshIcon, SelectIcon } from '@yakit-libs/yakit-ui-icons/oldicon'
import { Space, Tooltip } from 'antd'
import { ClipboardListOutlined, TrashOutlined, QuestionMarkCircleOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { RollingLoadList } from '@/components/RollingLoadList/RollingLoadList'
import { genDefaultPagination, type QueryGeneralRequest, type QueryGeneralResponse } from '../invoker/schema'
import { yakitNotify } from '@/utils/notification'
import type { Report } from './models'
import { formatTimestamp } from '@/utils/timeUtil'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import classNames from 'classnames'
import { useCampare } from '@/hook/useCompare/useCompare'
import { useCreation, useMemoizedFn } from 'ahooks'
import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import {
  GetReleaseEdition,
  isCommunityIRify,
  isEnpriTraceIRify,
  isIRify,
  PRODUCT_RELEASE_EDITION,
} from '@/utils/envfile'
import { openABSFileLocated } from '@/utils/openWebsite'
import { yakitDialog } from '@/services/electronBridge'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import type { ReportItem } from './reportRenders/schema'
import { YakitEmpty } from '@/components/yakitUI/YakitEmpty/YakitEmpty'
import { showYakitModal } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { YakitEditor } from '@/components/yakitUI/YakitEditor/YakitEditor'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import { SafeMarkdown } from './reportRenders/markdownRender'
import { FoldTable, JSONTableRender, ReportMergeTable, RiskTable } from './reportRenders/jsonTableRender'
import { PieGraph } from '../graph/PieGraph'
import { BarGraph } from '../graph/BarGraph'
import { readReportChartColors } from '../graph/reportChartColors'
import {
  EchartsCard,
  EchartsOption,
  HollowPie,
  MultiPie,
  NightingleRose,
  StackedVerticalBar,
  VerticalOptionBar,
} from './reportRenders/EchartsInit'
import { FoldHoleCard, FoldRuleCard } from './reportRenders/ReportExtendCard'
import { ReportVirtualPreview } from './reportRenders/ReportVirtualPreview'
import { AutoCard } from '@/components/AutoCard'
import styles from './ReportViewerPage.module.scss'
import { getEnvTypeByProjects } from '../softwareSettings/projectUtils'
import { handleOpenFileSystemDialog } from '@/utils/fileSystemDialog'
import emiter from '@/utils/eventBus/eventBus'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { CodeScanTaskList } from '../yakRunnerCodeScan/CodeScanTaskListDrawer/CodeScanTaskListDrawer'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
const { ipcRenderer } = window.require('electron')

interface ReportViewerPageProp {}
export const ReportViewerPage: React.FC<ReportViewerPageProp> = (props) => {
  const [selectReportId, setSelectReportId] = useState<number>()

  return (
    <div className={styles['reportViewerPage']}>
      <YakitResizeBox
        isVer={false}
        lineDirection="left"
        firstNode={<ReportList selectReportId={selectReportId} onSetSelectReportId={setSelectReportId} />}
        firstRatio="30%"
        firstMinSize="400px"
        firstNodeStyle={{ padding: 0 }}
        secondNode={<ReportViewer reportId={selectReportId} />}
        secondRatio="70%"
        secondMinSize="500px"
      ></YakitResizeBox>
    </div>
  )
}

interface QueryReportsRequest extends QueryGeneralRequest {
  Title: string
  Owner: string
  From: string
  Keyword: string
  Type?: 'ssa_project' | 'project'
}
interface ReportListProp {
  selectReportId?: number
  onSetSelectReportId: (selectReportId?: number) => void
}
const ReportList: React.FC<ReportListProp> = (props) => {
  const { selectReportId, onSetSelectReportId } = props
  const { t } = useI18nNamespaces(['assetViewer'])
  const [query, setQuery] = useState<QueryReportsRequest>({
    From: '',
    Keyword: '',
    Owner: '',
    Title: '',
    Pagination: genDefaultPagination(20),
  })
  const [loading, setLoading] = useState<boolean>(false)
  const [hasMore, setHasMore] = useState<boolean>(false)
  const [isRefresh, setIsRefresh] = useState<boolean>(false)
  const [response, setResponse] = useState<QueryGeneralResponse<Report>>({
    Data: [],
    Pagination: genDefaultPagination(20),
    Total: 0,
  })
  const [selectList, setSelectList] = useState<Report[]>([])
  const compareSelectList = useCampare(selectList)
  const selectedRowKeys = useCreation(() => {
    return selectList.map((item) => item.Id)
  }, [compareSelectList])
  const [createVisible, setCreateVisible] = useState<boolean>(false)

  const onCheckboxSingle = (selectedRows: Report) => {
    if (!selectedRowKeys.includes(selectedRows.Id)) {
      setSelectList((s) => [...s, selectedRows])
    } else {
      setSelectList((s) => s.filter((ele) => ele.Id !== selectedRows.Id))
    }
  }

  useEffect(() => {
    update(1)
  }, [])

  const onRefreshDBReportFun = useMemoizedFn(() => {
    update(1)
  })

  useEffect(() => {
    emiter.on('onRefreshDBReport', onRefreshDBReportFun)
    return () => {
      emiter.off('onRefreshDBReport', onRefreshDBReportFun)
    }
  }, [])

  useEffect(() => {
    ipcRenderer.on('fetch-simple-open-report', (e, reportId: number) => {
      update(1)
      reportId && onSetSelectReportId(reportId)
    })
    return () => {
      ipcRenderer.removeAllListeners('fetch-simple-open-report')
    }
  }, [])

  const update = (page: number) => {
    setLoading(true)
    const paginationProps = {
      ...query.Pagination,
      Page: page,
      Limit: 20,
    }
    const finalParams: QueryReportsRequest = {
      ...query,
      Pagination: paginationProps,
      Type: getEnvTypeByProjects(),
    }
    const isInit = page === 1
    ipcRenderer
      .invoke('QueryReports', finalParams)
      .then((res: QueryGeneralResponse<Report>) => {
        if (res.Data.length) {
          setQuery((prevQuery) => ({
            ...prevQuery,
            Pagination: {
              ...prevQuery.Pagination,
              Page: +res.Pagination.Page,
            },
          }))
        }
        const d = isInit ? res.Data : (response?.Data || []).concat(res.Data)
        const isMore = res.Data.length < res.Pagination.Limit || d.length == response.Total
        setHasMore(!isMore)
        setResponse({
          ...res,
          Data: d,
        })
        if (isInit) {
          setIsRefresh((prevIsRefresh) => !prevIsRefresh)
          setSelectList([])
        }
      })
      .catch((e) => {
        yakitNotify('error', `Query Reports Failed: ${e}`)
      })
      .finally(() => setLoading(false))
  }

  const onRemove = useMemoizedFn(() => {
    setLoading(true)
    ipcRenderer
      .invoke('DeleteReport', {
        Type: getEnvTypeByProjects(),
        IDs: selectedRowKeys,
        DeleteAll: selectedRowKeys.length === 0,
      })
      .then(() => {
        selectedRowKeys.length === 0 && onSetSelectReportId(undefined)
        if (selectReportId && selectedRowKeys.includes(selectReportId)) {
          onSetSelectReportId(undefined)
        }
        update(1)
      })
      .catch((e: any) => {})
      .finally(() => setLoading(false))
  })

  return (
    <YakitCard
      className={styles['card']}
      headStyle={{
        height: 32,
        minHeight: 32,
        boxSizing: 'content-box',
        paddingLeft: 0,
      }}
      bodyStyle={{ padding: 12, paddingLeft: 0, width: '100%', height: 'calc(100% - 32px)' }}
      title={
        <div className={styles['card-title']}>
          <span className={styles['card-title-text']}>{t('ReportViewerPage.reportList')}</span>
        </div>
      }
      extra={
        <div className={styles['card-extra']}>
          <Tooltip title={t('ReportViewerPage.clickToInspect')} placement="bottom">
            <YakitButton type="text" icon={<QuestionMarkCircleOutlined size={16} />} size="small"></YakitButton>
          </Tooltip>
          <YakitButton
            type="text"
            icon={<RefreshIcon />}
            size="small"
            onClick={() => {
              update(1)
            }}
          ></YakitButton>
          <YakitPopconfirm
            title={
              selectedRowKeys.length > 0
                ? t('ReportViewerPage.deleteSelectedConfirm')
                : t('ReportViewerPage.deleteAllConfirm')
            }
            onConfirm={onRemove}
            disabled={!response.Data.length}
          >
            <YakitButton
              type="text"
              icon={<TrashOutlined color="currentColor" />}
              danger
              size="small"
              disabled={!response.Data.length}
            ></YakitButton>
          </YakitPopconfirm>
          {isIRify() && (
            <YakitButton
              type="primary"
              icon={<ClipboardListOutlined color="currentColor" />}
              size="small"
              onClick={() => setCreateVisible(true)}
            >
              {t('ReportViewerPage.generateReport')}
            </YakitButton>
          )}
        </div>
      }
    >
      <div className={styles['card-body']}>
        <RollingLoadList<Report>
          loading={loading}
          isRef={isRefresh}
          hasMore={hasMore}
          data={response.Data}
          page={response.Pagination.Page}
          loadMoreData={() => {
            // 请求下一页数据
            update(+response.Pagination.Page + 1)
          }}
          rowKey="Id"
          defItemHeight={99}
          classNameRow={classNames(styles['list-item'], styles['list-item-hoverable'])}
          renderRow={(item: Report, index) => {
            return (
              <div onClick={() => onSetSelectReportId(item.Id)} key={item.Id}>
                <YakitCard
                  className={classNames(styles['card'], {
                    [styles['card-selected']]: selectReportId === item.Id,
                  })}
                  headClassName={styles['list-item-header']}
                  headStyle={{
                    height: 32,
                    minHeight: 32,
                    boxSizing: 'content-box',
                    borderBottom: selectReportId == item.Id ? '1px solid var(--Colors-Use-Neutral-Border)' : undefined,
                  }}
                  bodyClassName={styles['list-item-body']}
                  bodyStyle={{
                    width: '100%',
                    height: 'calc(100% - 32px)',
                  }}
                  title={
                    <div className={classNames(styles['card-title'])}>
                      <span className={classNames(styles['card-title-text'], 'content-ellipsis')}>{item.Title}</span>
                    </div>
                  }
                  extra={<YakitTag>{formatTimestamp(item.PublishedAt)}</YakitTag>}
                  style={{
                    backgroundColor: selectReportId == item.Id ? 'var(--Colors-Use-Main-Bg-Hover)' : undefined,
                  }}
                >
                  <Tooltip title={t('ReportViewerPage.selectToDelete')}>
                    <SelectIcon
                      className={classNames(styles['icon-select'], {
                        [styles['icon-select-active']]: selectedRowKeys.includes(item.Id),
                      })}
                      onClick={(e) => {
                        e.stopPropagation()
                        onCheckboxSingle(item)
                      }}
                    />
                  </Tooltip>
                  <Space wrap={false}>
                    {item.Id && <YakitTag color="red">ID:{item.Id}</YakitTag>}
                    {item.Owner && (
                      <YakitTag color="green">
                        {t('ReportViewerPage.owner')}: {item.Owner}
                      </YakitTag>
                    )}
                    {item.From && (
                      <YakitTag color="warning">
                        {t('ReportViewerPage.source')}: {item.From}
                      </YakitTag>
                    )}
                  </Space>
                </YakitCard>
              </div>
            )
          }}
        ></RollingLoadList>
      </div>
      <YakitModal
        title={t('ReportViewerPage.generateReport')}
        open={createVisible}
        width={'45%'}
        footer={null}
        onCancel={() => setCreateVisible(false)}
        bodyStyle={{ paddingTop: 0 }}
      >
        {/* <div>请选择扫描结果生成报告</div> */}
        <div className={styles['card-code-scan-task-list']}>
          <CodeScanTaskList visible={createVisible} setVisible={setCreateVisible} readonly={true} />
        </div>
      </YakitModal>
    </YakitCard>
  )
}

interface ReportViewerProp {
  reportId?: number
}
interface WordExportJob {
  jobId: string
  reportId: string
  cancelRequested: boolean
  done: Promise<void>
  finish: () => void
}

export const ReportViewer: React.FC<ReportViewerProp> = (props) => {
  const { reportId } = props
  const { t } = useI18nNamespaces(['assetViewer', 'yakitUi'])
  const [loading, setLoading] = useState(false)
  const [report, setReport] = useState<Report>({
    From: '',
    Hash: '',
    Id: 0,
    JsonRaw: '-',
    Owner: '-',
    PublishedAt: 0,
    Title: '-',
  })
  const preview = useMemo(() => {
    try {
      const items = report.JsonRaw && report.JsonRaw !== '-' ? JSON.parse(report.JsonRaw) : []
      if (!Array.isArray(items)) throw new Error('Invalid report items')
      // 与报告同步生成预览，避免新报告先挂载旧图表；导出仍使用完整 JsonRaw。
      return {
        items: items.map((item) =>
          item && typeof item.type === 'string' && typeof item.content === 'string'
            ? item
            : { type: 'unknown', content: JSON.stringify(item) ?? '' },
        ) as ReportItem[],
        failed: false,
      }
    } catch {
      return { items: [] as ReportItem[], failed: true }
    }
  }, [report.Id, report.JsonRaw])
  const wordJobRef = useRef<WordExportJob | null>(null)
  // 仅统一导出任务的身份比较，兼容数字参数与 gRPC 返回的字符串 ID。
  const reportIdRef = useRef(String(reportId || 0))
  const reportEpochRef = useRef(0)
  const mountedRef = useRef(true)
  reportIdRef.current = String(reportId || 0)
  const [wordProgress, setWordProgress] = useState<{ stage: string; completed?: number; total?: number } | null>(null)
  const [downloadLoading, setDownloadLoading] = useState<boolean>(false)

  const cancelWordJob = useMemoizedFn((job = wordJobRef.current) => {
    if (!job) return Promise.resolve()
    if (!job.cancelRequested) {
      job.cancelRequested = true
      setWordProgress(null)
      void ipcRenderer.invoke('CancelReportWord', job.jobId).catch(() => {})
    }
    return job.done
  })

  useEffect(() => {
    mountedRef.current = true
    // 只接收当前任务的进度；页面卸载时取消主进程任务，避免后台继续占用 worker。
    const onProgress = (
      _event: unknown,
      progress: { jobId: string; stage: string; completed?: number; total?: number },
    ) => {
      const job = wordJobRef.current
      if (progress.jobId === job?.jobId && job.reportId === reportIdRef.current && !job.cancelRequested) {
        setWordProgress(progress)
      }
    }
    ipcRenderer.on('ReportWordProgress', onProgress)
    return () => {
      mountedRef.current = false
      ipcRenderer.removeListener('ReportWordProgress', onProgress)
      const job = wordJobRef.current
      if (job && !job.cancelRequested) {
        job.cancelRequested = true
        void ipcRenderer.invoke('CancelReportWord', job.jobId).catch(() => {})
      }
    }
  }, [])

  useEffect(() => {
    reportEpochRef.current += 1
    const job = wordJobRef.current
    if (job && job.reportId !== String(reportId || 0)) void cancelWordJob(job)
  }, [reportId])

  useEffect(() => {
    // 报告切换可能发生在异步查询返回前，用 cancelled 防止旧结果覆盖新页面。
    if ((reportId || 0) <= 0) {
      setLoading(false)
      setReport({
        ...report,
        Id: 0,
      })
      return
    }

    let cancelled = false
    setReport((previous) => ({ ...previous, Id: 0 }))
    setLoading(true)
    ipcRenderer
      .invoke('QueryReport', { Id: reportId, Type: getEnvTypeByProjects() })
      .then((r: Report) => {
        if (!cancelled && r) setReport(r)
      })
      .catch((e) => {
        if (!cancelled) yakitNotify('error', `Query Report[${props.reportId}] failed`)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [reportId])

  useEffect(() => {
    if (preview.failed) {
      yakitNotify('error', `Parse Report[${props.reportId}]'s items failed`)
    }
  }, [preview, props.reportId])

  const downloadPdf = useMemoizedFn(async () => {
    if (!report.JsonRaw || report.JsonRaw === '-') {
      yakitNotify('error', t('ReportViewerPage.emptyReportData'))
      return
    }
    setDownloadLoading(true)
    try {
      // 先让 loading 渲染一帧，避免系统保存弹窗前无反馈
      await new Promise((resolve) => setTimeout(resolve, 0))
      const saveRes = await yakitDialog.showSaveDialog(`${report.Title}.pdf`)
      if (saveRes.canceled || !saveRes.filePath) {
        return
      }
      await ipcRenderer.invoke('PrintReportPdfFromTemplate', {
        outputPath: saveRes.filePath,
        JsonRaw: report.JsonRaw,
        reportName: report.Title,
        hideCatalog: true,
      })
      yakitNotify('success', t('ReportViewerPage.exportSuccess'))
    } catch (e) {
      yakitNotify('error', `Export PDF failed: ${e}`)
    } finally {
      setDownloadLoading(false)
    }
  })

  // 下载HTML
  const downloadHtml = () => {
    handleOpenFileSystemDialog({ title: t('ReportViewerPage.selectFolder'), properties: ['openDirectory'] }).then(
      (data) => {
        if (data.filePaths.length) {
          setDownloadLoading(true)
          const absolutePath = data.filePaths[0].replace(/\\/g, '\\')
          ipcRenderer
            .invoke('DownloadHtmlReport', {
              JsonRaw: report.JsonRaw,
              outputDir: absolutePath,
              reportName: report.Title,
            })
            .then((r) => {
              if (r?.ok) {
                yakitNotify('success', t('ReportViewerPage.exportSuccess'))
                r?.outputDir && openABSFileLocated(r.outputDir)
              }
            })
            .catch((e) => {
              yakitNotify('error', `Download Html Report failed ${e}`)
            })
            .finally(() => setDownloadLoading(false))
        }
      },
    )
  }

  const downloadWord = useMemoizedFn(async () => {
    // 正文仍由主进程完整查询；同时传递当前系列色快照，让隐藏导出页与在线图表配色一致。
    const requestedReportId = String(report.Id)
    const requestedReportEpoch = reportEpochRef.current
    if (report.Id <= 0 || reportIdRef.current !== requestedReportId) return
    const previousJob = wordJobRef.current
    if (previousJob) {
      if (previousJob.reportId === requestedReportId && !previousJob.cancelRequested) return
      // 主进程释放旧任务后再创建新任务，避免切换报告时命中全局导出互斥。
      await cancelWordJob(previousJob)
      // 多次点击可能同时等待旧任务；仅首个仍有效的请求可以占用新的任务槽位。
      if (
        !mountedRef.current ||
        wordJobRef.current ||
        reportEpochRef.current !== requestedReportEpoch ||
        reportIdRef.current !== requestedReportId ||
        String(report.Id) !== requestedReportId
      )
        return
    }
    if (!report.JsonRaw || report.JsonRaw === '-') {
      yakitNotify('error', t('ReportViewerPage.emptyReportData'))
      return
    }
    const jobId = crypto.randomUUID()
    let finishJob = () => {}
    const done = new Promise<void>((resolve) => {
      finishJob = resolve
    })
    const job: WordExportJob = {
      jobId,
      reportId: requestedReportId,
      cancelRequested: false,
      done,
      finish: finishJob,
    }
    wordJobRef.current = job
    setWordProgress({ stage: 'selecting' })
    try {
      const result = await ipcRenderer.invoke('ExportReportWord', {
        jobId,
        reportId: report.Id,
        type: getEnvTypeByProjects(),
        hash: report.Hash,
        title: report.Title,
        chartColors: readReportChartColors(),
        saveLabels: {
          title: t('ReportViewerPage.wordSaveRecoveryTitle'),
          message: t('ReportViewerPage.wordSaveRecoveryMessage'),
          retry: t('ReportViewerPage.wordSaveRetry'),
          saveAs: t('ReportViewerPage.wordSaveAs'),
          cancel: t('ReportViewerPage.wordSaveCancel'),
        },
      })
      if (result?.ok && wordJobRef.current === job && reportIdRef.current === job.reportId && !job.cancelRequested) {
        yakitNotify('success', t('ReportViewerPage.exportSuccess'))
        if (result.warnings?.length) {
          yakitNotify(
            'warning',
            t('ReportViewerPage.wordWarnings', { count: result.warnings.length }) +
              '\n' +
              result.warnings.slice(0, 3).join('\n'),
          )
        }
      }
    } catch (error) {
      if (wordJobRef.current === job && reportIdRef.current === job.reportId && !job.cancelRequested) {
        yakitNotify('error', t('ReportViewerPage.wordFailed', { error: String(error) }))
      }
    } finally {
      if (wordJobRef.current === job) {
        wordJobRef.current = null
        setWordProgress(null)
      }
      job.finish()
    }
  })

  const getDownloadMenu = useMemo(() => {
    if (GetReleaseEdition() === PRODUCT_RELEASE_EDITION.Yakit) {
      return [
        {
          key: 'pdf',
          label: 'Pdf',
        },
      ]
    } else if (isCommunityIRify() || isEnpriTraceIRify()) {
      return [
        {
          key: 'pdf',
          label: 'Pdf',
        },
        {
          key: 'html',
          label: 'HTML',
        },
        {
          key: 'word',
          label: 'Word',
        },
      ]
    } else {
      return [
        {
          key: 'html',
          label: 'HTML',
        },
        {
          key: 'word',
          label: 'Word',
        },
      ]
    }
  }, [])

  const wordProgressText = wordProgress
    ? t('ReportViewerPage.wordProgress', { stage: t('ReportViewerPage.wordStage_' + wordProgress.stage) }) +
      (wordProgress.total ? ' (' + (wordProgress.completed || 0) + '/' + wordProgress.total + ')' : '')
    : ''

  return (
    <div className={styles['report-viewer']}>
      {loading ? (
        <YakitSpin spinning={loading} wrapperClassName={styles['loading-wrapper']}></YakitSpin>
      ) : report.Id <= 0 ? (
        <YakitEmpty title={t('ReportViewerPage.selectReport')} className={styles['report-empty']}></YakitEmpty>
      ) : (
        <YakitSpin spinning={downloadLoading}>
          <YakitCard
            className={styles['card']}
            headClassName={styles['report-header']}
            headStyle={{
              height: 32,
              minHeight: 32,
              boxSizing: 'content-box',
              paddingLeft: 0,
              paddingRight: 0,
            }}
            bodyStyle={{
              padding: 0,
              paddingBottom: 12,
              paddingTop: 12,
              width: '100%',
              height: 'calc(100% - 32px)',
            }}
            title={
              <div className={styles['card-title']}>
                <span className={styles['card-title-text']} title={report.Title}>
                  {report.Title}
                </span>
                <YakitTag>{reportId}</YakitTag>
              </div>
            }
            extra={
              <div className={styles['card-extra']}>
                {wordProgress && (
                  <div className={styles['word-progress']}>
                    <Tooltip title={wordProgressText}>
                      <span className={styles['word-progress-text']} role="status" aria-live="polite">
                        {wordProgressText}
                      </span>
                    </Tooltip>
                    <YakitButton
                      size="small"
                      type="outline1"
                      colors="danger"
                      onClick={() => {
                        void cancelWordJob()
                      }}
                    >
                      {t('ReportViewerPage.cancelWord')}
                    </YakitButton>
                  </div>
                )}
                <YakitButton
                  size="small"
                  onClick={() => {
                    const m = showYakitModal({
                      title: 'RAW DATA',
                      content: (
                        <div style={{ height: 300 }}>
                          <YakitEditor value={report.JsonRaw} />
                        </div>
                      ),
                      width: '50%',
                      onOk: () => {
                        m.destroy()
                      },
                    })
                  }}
                >
                  RAW
                </YakitButton>
                <YakitDropdownMenu
                  menu={{
                    data: getDownloadMenu,
                    onClick: ({ key }) => {
                      switch (key) {
                        case 'html':
                          downloadHtml()
                          return
                        case 'word':
                          downloadWord()
                          return
                        case 'pdf':
                          downloadPdf()
                          return
                        default:
                          return
                      }
                    },
                  }}
                  dropdown={{
                    trigger: ['click'],
                    placement: 'bottom',
                  }}
                >
                  <YakitButton size="small">{t('YakitButton.download')}</YakitButton>
                </YakitDropdownMenu>
              </div>
            }
          >
            <div className={styles['card-body']} style={{ overflow: 'hidden', minHeight: 0 }}>
              <ReportVirtualPreview key={report.Id} items={preview.items} renderItem={renderPreviewItem} />
            </div>
          </YakitCard>
        </YakitSpin>
      )}
    </div>
  )
}

interface ReportItemRenderProp {
  item: ReportItem
}

// 稳定的渲染入口避免导出进度更新时重新创建整组预览组件。
const renderPreviewItem = (item: ReportItem) => <ReportItemRender item={item} />

const tryParseJSON = (raw: string) => {
  try {
    return { ok: true as const, value: JSON.parse(raw) }
  } catch (error) {
    return { ok: false as const, error }
  }
}

const parseRawView = (raw: string) => {
  try {
    const newData = JSON.parse(raw)
    if (newData.type === 'report-cover') {
      return { kind: 'cover' }
    }
    if (newData.type === 'bar-graph') {
      const color = newData?.color
      const name = (newData?.data || []).map((item) => item.name)
      const value = (newData?.data || []).map((item) => item.value)
      const title = newData?.title
      return { kind: 'bar-graph', content: { name, value, color, title } }
    }
    if (newData.type === 'pie-graph') {
      return { kind: 'pie-graph', data: newData.data, title: newData.title }
    }
    if (newData.type === 'fix-list') {
      return { kind: 'fix-list', data: newData.data }
    }
    if (newData.type === 'info-risk-list') {
      return { kind: 'info-risk-list', data: newData }
    }

    const inner = typeof newData === 'string' ? JSON.parse(newData) : newData
    const { type, data } = inner
    if (!type) {
      return { kind: 'empty' }
    }
    switch (type) {
      case 'multi-pie':
        return { kind: 'multi-pie', content: inner }
      case 'nightingle-rose':
        return { kind: 'nightingle-rose', content: inner }
      case 'general':
        return { kind: 'general', content: inner }
      case 'e-chart':
        return { kind: 'e-chart', content: inner }
      case 'year-cve':
        return { kind: 'year-cve', content: inner }
      case 'card':
        return {
          kind: 'card',
          dataTitle: inner?.name_verbose || inner?.name || '',
          dataSource: data,
        }
      case 'fix-array-list':
        return { kind: 'fix-array-list', content: inner }
      case 'risk-list':
        return { kind: 'risk-list', data: inner }
      case 'potential-risks-list':
        return { kind: 'potential-risks-list', data: inner }
      case 'search-json-table':
        return { kind: 'search-json-table', data: inner }
      default:
        return { kind: 'fallback' }
    }
  } catch {
    return { kind: 'fallback' }
  }
}

const ReportItemRender: React.FC<ReportItemRenderProp> = (props) => {
  const { type, content } = props.item
  const fallback = (
    <AutoCard style={{ width: '100%' }} size={'small'} extra={<YakitTag color="danger">{props.item.type}</YakitTag>}>
      <div style={{ height: 300 }}>
        <YakitEditor value={props.item.content} />
      </div>
    </AutoCard>
  )
  const graphFallback = (
    <div style={{ height: 300 }}>
      <YakitEditor value={props.item.content} />
    </div>
  )

  switch (type) {
    case 'markdown':
      return <SafeMarkdown source={props.item.content} />
    case 'json-table':
      return <JSONTableRender item={props.item} />
    case 'pie-graph': {
      const parsed = tryParseJSON(props.item.content)
      if (!parsed.ok) {
        return graphFallback
      }
      return <PieGraph type={'pie'} height={300} data={parsed.value as { key: string; value: number }[]} />
    }
    case 'bar-graph': {
      const parsed = tryParseJSON(props.item.content)
      if (!parsed.ok) {
        return graphFallback
      }
      return (
        <BarGraph
          type={'bar'}
          direction={props.item?.direction}
          data={parsed.value as { key: string; value: number }[]}
        />
      )
    }
    case 'raw': {
      const view = parseRawView(content)
      switch (view.kind) {
        case 'fallback':
          return fallback
        case 'empty':
          return null
        case 'cover':
          return <div style={{ height: 0 }}></div>
        case 'bar-graph':
          return <VerticalOptionBar content={view.content} />
        case 'pie-graph':
          return <HollowPie data={view.data} title={view.title} />
        case 'fix-list':
          return <FoldHoleCard data={view.data} />
        case 'info-risk-list':
          return <FoldTable data={view.data} />
        case 'multi-pie':
          return <MultiPie content={view.content} />
        case 'nightingle-rose':
          return <NightingleRose content={view.content} />
        case 'general':
          return <VerticalOptionBar content={view.content} />
        case 'e-chart':
          return <EchartsOption content={view.content} />
        case 'year-cve':
          return <StackedVerticalBar content={view.content} />
        case 'card':
          return <EchartsCard dataTitle={view.dataTitle} dataSource={view.dataSource} />
        case 'fix-array-list':
          return <FoldRuleCard content={view.content} />
        case 'risk-list':
          return <RiskTable data={view.data} />
        case 'potential-risks-list':
          return <RiskTable data={view.data} />
        case 'search-json-table':
          return <ReportMergeTable data={view.data} />
        default:
          return fallback
      }
    }
    default:
      return fallback
  }
}
