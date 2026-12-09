import { type FC, memo, type ReactNode, useEffect, useRef, useState } from 'react'
import ChatCard from './ChatCard'
import styles from './ToolInvokerCard.module.scss'
import classNames from 'classnames'
import { CopyComponents, YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { grpcQueryAIToolDetails } from '../grpc'
import {
  type AIChatQSData,
  AIChatQSDataTypeEnum,
  type AIToolResult,
  type AIYakExecFileRecord,
  type BashGuardSecurity,
  type ChatToolResult,
} from '@/pages/ai-re-act/hooks/aiRender'
import FileList from './FileList'
import emiter from '@/utils/eventBus/eventBus'
import { AITabsEnum } from '../defaultConstant'
import { useClickAway, useCreation, useMemoizedFn } from 'ahooks'
import type { AIAgentGrpcApi, AIEventQueryRequest, AIInputEvent } from '@/pages/ai-re-act/hooks/grpcApi'
import { isToolStdoutStream } from '@/pages/ai-re-act/hooks/utils'
import {
  ArrowNarrowRightOutlined,
  BanOutlined,
  ChevronsDownUpOutlined,
  ChevronsUpDownOutlined,
  ClockOutlined,
  DocumentDuplicateOutlined,
  ExclamationOutlined,
  RefreshOutlined,
  Wrench2Outlined,
} from '@yakit-libs/yakit-ui-icons/outline'

import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { Tooltip } from 'antd'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { formatTimestamp } from '@/utils/timeUtil'
import { OperationCardFooter } from './OperationCardFooter/OperationCardFooter'
import useAIAgentStore from '../useContext/useStore'
import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import { AIReferenceNode } from '@/pages/ai-re-act/aiReActChatContents/AIReActChatContents'
import { useStreamingChatContent } from './aiChatListItem/StreamingChatContent/hooks/useStreamingChatContent'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { isAuxOrChildWindow } from '@/utils/isAuxOrChildWindow'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { useUiExpand } from '@/pages/ai-re-act/hooks/useUiExpand'
import { setClipboardText } from '@/utils/clipboard'
import { success } from '@/utils/notification'
import useAINodeLabel from '@/pages/ai-re-act/hooks/useAINodeLabel'
import useCurrentSessionId from '@/pages/ai-re-act/hooks/useCurrentSessionId'
import useAIAgentDispatcher from '../useContext/useDispatcher'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { showYakitDrawer } from '@/components/yakitUI/YakitDrawer/YakitDrawer'
import { CodeComparison } from '@/pages/compare/DataCompare'
import { type BrowserHTTPTestResult, parseBrowserHTTPTestResult } from './browserHTTPTestResult'

/** @name AI工具按钮对应图标 */
const AIToolToIconMap: Record<string, ReactNode> = {
  'enough-cancel': <ArrowNarrowRightOutlined color="currentColor" />,
}

interface ToolInvokerCardProps {
  itemData: ChatToolResult
  renderNum: number
  fileList: AIYakExecFileRecord[]
}
interface PreWrapperProps {
  code: string
  autoScrollBottom?: boolean
  className?: string
  style?: React.CSSProperties
}
interface ToolStatusCardProps {
  status: AIToolResult['tool']['status'] | 'purple' | 'neutral'
  children?: ReactNode
}

interface BashGuardExecutionResult {
  result?: { security?: BashGuardSecurity } | string
  security?: BashGuardSecurity
  combined_output?: string
  stdout?: string
}

const getBashGuardSecurity = (executionResult: BashGuardExecutionResult | undefined): BashGuardSecurity | undefined => {
  // 结构化结果被规范化成文本后，security 会提升到顶层；两种形状都要兼容。
  const nested =
    executionResult?.result && typeof executionResult.result === 'object' ? executionResult.result.security : undefined
  const security = nested || executionResult?.security
  if (!security || (security.action !== 'warn' && security.action !== 'deny' && security.action !== 'ask')) {
    return undefined
  }
  return security
}
interface ToolStdoutCardProps extends ToolInvokerCardProps {}
interface ToolResultCardProps extends ToolInvokerCardProps {}

const BrowserHTTPPacketCompare: FC<{ data: BrowserHTTPTestResult }> = ({ data }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [direction, setDirection] = useState<'request' | 'response'>('request')
  const request = direction === 'request'
  const leftPacket = request ? data.plaintextRequest : data.wireResponse
  const rightPacket = request ? data.wireRequest : data.plaintextResponse
  const packetTitle = (title: string, truncated: boolean) =>
    truncated ? `${title} (${t('ToolInvokerCard.browserHTTP.truncated')})` : title

  return (
    <div className={styles['browser-http-compare']}>
      <div className={styles['browser-http-compare-toolbar']}>
        <div className={styles['browser-http-direction']}>
          <YakitButton type={request ? 'primary' : 'outline2'} onClick={() => setDirection('request')}>
            {t('ToolInvokerCard.browserHTTP.request')}
          </YakitButton>
          <YakitButton type={request ? 'outline2' : 'primary'} onClick={() => setDirection('response')}>
            {t('ToolInvokerCard.browserHTTP.response')}
          </YakitButton>
        </div>
        <span>
          {request ? t('ToolInvokerCard.browserHTTP.requestFlow') : t('ToolInvokerCard.browserHTTP.responseFlow')}
        </span>
      </div>
      <div className={styles['browser-http-compare-title']}>
        <span>
          {packetTitle(
            request ? t('ToolInvokerCard.browserHTTP.plaintextRequest') : t('ToolInvokerCard.browserHTTP.wireResponse'),
            leftPacket.truncated,
          )}
        </span>
        <span>
          {packetTitle(
            request ? t('ToolInvokerCard.browserHTTP.wireRequest') : t('ToolInvokerCard.browserHTTP.plaintextResponse'),
            rightPacket.truncated,
          )}
        </span>
      </div>
      <div className={styles['browser-http-compare-editor']}>
        <CodeComparison
          leftCode={leftPacket.raw}
          rightCode={rightPacket.raw}
          readOnly
          originalEditable={false}
          fontSize={12}
        />
      </div>
    </div>
  )
}

const BrowserHTTPResultCard: FC<{ data: BrowserHTTPTestResult }> = ({ data }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const transformState = (enabled: boolean, transformed: boolean) =>
    transformed
      ? t('ToolInvokerCard.browserHTTP.changed')
      : enabled
        ? t('ToolInvokerCard.browserHTTP.unchanged')
        : t('ToolInvokerCard.browserHTTP.disabled')
  const openPackets = useMemoizedFn(() => {
    const drawer = showYakitDrawer({
      title: t('ToolInvokerCard.browserHTTP.packetTitle'),
      width: '82%',
      bodyStyle: { padding: 0 },
      content: <BrowserHTTPPacketCompare data={data} />,
      onClose: () => drawer.destroy(),
    })
  })

  return (
    <div className={styles['browser-http-result']}>
      <div className={styles['browser-http-flow']}>
        <div>
          <strong>{t('ToolInvokerCard.browserHTTP.plainRequest')}</strong>
          <span>{data.plaintextRequest.raw.split(/\r?\n/, 1)[0]}</span>
        </div>
        <ArrowNarrowRightOutlined color="currentColor" />
        <div className={styles['browser-http-gateway']}>
          <strong>{t('ToolInvokerCard.browserHTTP.gateway')}</strong>
          <span>
            {t('ToolInvokerCard.browserHTTP.request')}
            {transformState(data.requestTransformEnabled, data.requestTransformed)} ·{' '}
            {t('ToolInvokerCard.browserHTTP.response')}
            {transformState(data.responseTransformEnabled, data.responseTransformed)}
          </span>
        </div>
        <ArrowNarrowRightOutlined color="currentColor" />
        <div>
          <strong>{t('ToolInvokerCard.browserHTTP.onlineResponse')}</strong>
          <span>HTTP {data.statusCode || '-'}</span>
        </div>
      </div>
      <div className={styles['browser-http-result-footer']}>
        <span title={data.url}>
          {data.browserRef ? `${t('ToolInvokerCard.browserHTTP.instance', { ref: data.browserRef })} · ` : ''}
          {data.url}
        </span>
        <YakitButton size="small" type="outline2" onClick={openPackets}>
          {t('ToolInvokerCard.browserHTTP.viewPackets')}
        </YakitButton>
      </div>
    </div>
  )
}

const ToolInvokerCard: FC<ToolInvokerCardProps> = (props) => {
  const { itemData } = props

  switch (itemData?.data?.type) {
    case 'stream':
      return <ToolStdoutCard {...props} />
    case 'result':
      return <ToolResultCard {...props} />
    case 'create':
      return <ToolLoadingCard {...props} />
    default:
      return null
  }
}

export default memo(ToolInvokerCard)

/** tool loading - processing params */
const ToolLoadingCard: React.FC<Omit<ToolInvokerCardProps, 'fileList'>> = memo((props) => {
  const { itemData, renderNum } = props
  const { t } = useI18nNamespaces(['aiAgent'])
  const data = useCreation(() => {
    return itemData.data
  }, [renderNum])

  const { nodeLabel } = useAINodeLabel(data.verboseName)

  const reason = useCreation(() => {
    return data?.tool?.reason || ''
  }, [renderNum])

  return (
    <ChatCard
      titleIcon={<Wrench2Outlined color="currentColor" />}
      titleText={nodeLabel || data.toolName}
      titleExtra={
        reason ? (
          <span className={styles['tool-invoker-card-reason']} title={reason}>
            {reason}
          </span>
        ) : null
      }
      titleMore={
        <div className={styles['tool-loading-status']}>
          <span className={styles['tool-loading-status-icon']}>
            <RefreshOutlined color="currentColor" />
          </span>
          <span>{t('ToolInvokerCard.paramsGenerating')}</span>
        </div>
      }
    />
  )
})

/**tool_**_stdout */
const ToolStdoutCard: React.FC<ToolStdoutCardProps> = memo((props) => {
  const { fileList, itemData, renderNum } = props
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const [expand, , expandToggle] = useUiExpand(itemData.id, false)
  // 判断路由，子窗口有些功能不展示
  const isChildWindow = useRef(isAuxOrChildWindow())
  const sessionId = useCurrentSessionId()
  const { onSend } = useAIAgentDispatcher()

  const data = useCreation(() => {
    return itemData.data
  }, [renderNum])

  const { nodeLabel } = useAINodeLabel(data.verboseName)

  const operationInfo = useCreation(() => {
    return {
      callToolId: data.callToolId,
      aiFilePath: isChildWindow.current ? '' : data.tool.dirPath,
    }
  }, [renderNum])

  // TODO - 可以修改为新版 获取流数据
  const { stream } = useStreamingChatContent({
    token: data.stream.EventUUID,
  })

  const selectors = useCreation(() => {
    return stream?.data?.selectors
  }, [stream?.data?.selectors])

  const reason = useCreation(() => {
    return data?.tool?.reason || ''
  }, [renderNum])

  const onToolExtra = useMemoizedFn((item: AIAgentGrpcApi.ReviewSelector) => {
    switch (item.value) {
      case 'enough-cancel':
        onSkip(item)
        break
      default:
        break
    }
  })
  const onSkip = useMemoizedFn((item: AIAgentGrpcApi.ReviewSelector) => {
    if (!selectors?.InteractiveId) return
    const jsonInput = {
      suggestion: item.value,
    }
    const info: AIInputEvent = {
      IsInteractiveMessage: true,
      InteractiveId: selectors.InteractiveId,
      InteractiveJSONInput: JSON.stringify(jsonInput),
    }
    onSend({ token: sessionId, type: '', params: info })
  })
  return (
    <ChatCard
      titleText={nodeLabel || data.toolName}
      titleIcon={<Wrench2Outlined color="currentColor" />}
      onClickTitle={expandToggle}
      titleMore={
        <div className={styles['tool-invoker-card-extra']}>
          {!expand && (
            <div className={classNames(styles['tool-loading-status'], styles['tool-loading-status-small'])}>
              <span className={styles['tool-loading-status-icon']}>
                <RefreshOutlined color="currentColor" />
              </span>
              <span>{t('ToolInvokerCard.executing')}</span>
            </div>
          )}
          {selectors?.selectors && (
            <div className={styles['stdout-card-extra']} onClick={(e) => e.stopPropagation()}>
              {selectors?.selectors?.map((item) => {
                return (
                  <YakitPopconfirm
                    title={t('ToolInvokerCard.skipConfirm')}
                    key={item.value}
                    onConfirm={() => onToolExtra(item)}
                  >
                    <div key={item.value} className={styles['extra-btn']}>
                      <span>{item.prompt}</span>
                      {AIToolToIconMap[item.value]}
                    </div>
                  </YakitPopconfirm>
                )
              })}
            </div>
          )}
          <Tooltip title={t(expand ? 'YakitButton.collapse' : 'YakitButton.expand')}>
            <YakitButton
              size="small"
              type="text"
              aria-label={t(expand ? 'YakitButton.collapse' : 'YakitButton.expand')}
              aria-expanded={expand}
              icon={expand ? <ChevronsDownUpOutlined /> : <ChevronsUpDownOutlined />}
              onClick={(e) => {
                e.stopPropagation()
                expandToggle()
              }}
            />
          </Tooltip>
        </div>
      }
      titleExtra={
        reason ? (
          <span className={styles['tool-invoker-card-reason']} title={reason}>
            {reason}
          </span>
        ) : null
      }
      footer={expand && <OperationCardFooter {...operationInfo} />}
    >
      {expand && (
        <>
          <ToolStatusCard status={'purple'}>
            <ToolParamsLine params={data?.tool?.reviewParams} />
            <ToolTerminalOutput content={stream?.data?.content || ''} autoScrollBottom />
            <AIReferenceNode referenceList={stream?.reference || []} sessionId={sessionId} />
          </ToolStatusCard>
          {!!fileList?.length && <FileList fileList={fileList} />}
        </>
      )}
    </ChatCard>
  )
})

/**tool result status:error/success/cancel */
const ToolResultCard: React.FC<ToolResultCardProps> = memo((props) => {
  const { renderNum, fileList, itemData } = props
  const { t, i18n } = useI18nNamespaces(['aiAgent'])
  const { activeChat } = useAIAgentStore()

  const [loading, setLoading] = useState<boolean>(false)
  const [browserHTTPDetailsRequested, setBrowserHTTPDetailsRequested] = useState(false)

  const [expand, , expandToggle] = useUiExpand(itemData.id, false)

  // 判断路由，子窗口有些功能不展示
  const isChildWindow = useRef(isAuxOrChildWindow())

  const data = useCreation(() => {
    return itemData.data
  }, [renderNum])

  const { nodeLabel } = useAINodeLabel(data.verboseName)

  const modalInfo = useCreation(() => {
    return {
      time: itemData.Timestamp,
      title: itemData.AIModelName,
      icon: itemData.AIService,
    }
  }, [])

  const operationInfo = useCreation(() => {
    return {
      callToolId: data.callToolId,
      aiFilePath: isChildWindow.current ? '' : data.tool.dirPath,
    }
  }, [renderNum])

  const httpFlowDataCount = useCreation(() => {
    return data.httpFlowDataCount
  }, [data.httpFlowDataCount])

  const riskFlowDataCount = useCreation(() => {
    return data.riskFlowDataCount
  }, [data.riskFlowDataCount])

  const summary = useCreation(() => {
    return data?.tool?.summary || ''
  }, [data?.tool?.summary])

  const reason = useCreation(() => {
    return data?.tool?.reason || ''
  }, [data?.tool?.reason])

  const content = useCreation(() => {
    return data?.tool?.toolStdoutContent?.content || ''
  }, [data?.tool?.toolStdoutContent?.content])

  const resultDetails = useCreation(() => {
    return data?.tool?.resultDetails || ''
  }, [data?.tool?.resultDetails])

  const status = useCreation(() => {
    return data?.tool?.status
  }, [data?.tool?.status])

  const executionResult = data.tool.executionResult as BashGuardExecutionResult | undefined
  const security = useCreation(() => {
    return data.toolName === 'bash' ? getBashGuardSecurity(executionResult) : undefined
  }, [data.toolName, data?.tool?.executionResult, renderNum])
  const guardAlert = security?.action === 'warn' || security?.action === 'deny' ? security.action : undefined

  const params = useCreation(() => {
    return data?.callToolId
  }, [data?.callToolId])
  const duration = useCreation(() => {
    return Math.round(data.durationSeconds * 10) / 10
  }, [data.durationSeconds])

  const sessionId = useCurrentSessionId()
  const getListToolList = useMemoizedFn(() => {
    if (!data?.callToolId || !activeChat) return
    // 查询绑定当前连接，重连后迟到的旧详情不能覆盖同 ID 的新工具卡片。
    const lifecycle = globalSessionEngine.ensureSession(sessionId).meta.lifecycle
    if (data.toolName === 'browser.http.test') setBrowserHTTPDetailsRequested(true)
    setLoading(true)
    const params: AIEventQueryRequest = {
      ProcessID: data.callToolId,
    }
    grpcQueryAIToolDetails(params)
      .then((res) => {
        if (!lifecycle.current) return
        const resultEvent = res.find((item) => item.type === AIChatQSDataTypeEnum.TOOL_CALL_RESULT)
        globalSessionEngine.updateToolResult(sessionId, itemData.id, {
          resultDetails: getResultDetails(res),
          ...(resultEvent?.type === AIChatQSDataTypeEnum.TOOL_CALL_RESULT
            ? { executionResult: resultEvent.data.executionResult }
            : {}),
        })
      })
      .finally(() =>
        setTimeout(() => {
          setLoading(false)
        }, 100),
      )
  })

  const switchAIActTab = (key: AITabsEnum) => {
    emiter.emit(
      'switchAIActTab',
      JSON.stringify({
        key,
        value: params,
      }),
    )
  }

  const getResultDetails = useMemoizedFn((list: AIChatQSData[]) => {
    const desc: string[] = []
    list.forEach((ele) => {
      const { type, data } = ele
      switch (type) {
        case AIChatQSDataTypeEnum.STREAM:
          if (isToolStdoutStream(data.NodeId)) {
            // 50KB大概字符数25600
            desc.push(data.content.slice(-25600))
          } else {
            desc.push(data.content)
          }
          break
        case AIChatQSDataTypeEnum.TOOL_CALL_RESULT:
          desc.push(data.content)
          break
        default:
          break
      }
    })
    return desc.join('\n')
  })

  const outputText = useCreation(() => {
    return resultDetails || content || ''
  }, [resultDetails, content])

  const terminalContent = useCreation(() => {
    if (!security) return summary ? `${summary}\n${outputText}` : outputText
    const output = [summary, outputText || executionResult?.combined_output || executionResult?.stdout]
      .filter(Boolean)
      .join('\n')
    const ruleLabel = security.title || security.rule
    const pattern = security.pattern?.trim()
    const patternLabel =
      pattern && pattern !== ruleLabel
        ? `${t('ToolInvokerCard.bashGuard.pattern')}${security.match ? ` (${security.match})` : ''}: ${pattern}`
        : ''
    const descriptionLabel = security.action === 'deny' ? 'reason' : 'description'
    return [
      ruleLabel && `${t('ToolInvokerCard.bashGuard.rule')}: ${ruleLabel}`,
      patternLabel,
      security.description && `${t(`ToolInvokerCard.bashGuard.${descriptionLabel}`)}: ${security.description}`,
      output && `\n${t('ToolInvokerCard.bashGuard.executionLog')}\n${output}`,
    ]
      .filter(Boolean)
      .join('\n')
      .trimStart()
  }, [security, summary, outputText, data.tool.executionResult, renderNum, t])

  const browserHTTPResult = useCreation(() => {
    return data.toolName === 'browser.http.test' ? parseBrowserHTTPTestResult(data.tool.executionResult) : undefined
  }, [data.toolName, data.tool.executionResult, renderNum])

  useEffect(() => {
    if (
      data.toolName !== 'browser.http.test' ||
      status !== 'success' ||
      browserHTTPResult ||
      browserHTTPDetailsRequested ||
      !activeChat
    )
      return
    getListToolList()
  }, [data.toolName, status, browserHTTPResult, browserHTTPDetailsRequested, activeChat])

  return (
    <ChatCard
      className={
        guardAlert ? classNames(styles['bash-guard-card'], styles[`bash-guard-card-${guardAlert}`]) : undefined
      }
      titleText={nodeLabel || data.toolName}
      titleIcon={<Wrench2Outlined color="currentColor" />}
      onClickTitle={expandToggle}
      titleMore={
        <div className={styles['tool-invoker-card-extra']}>
          {guardAlert && (
            <YakitTag
              size="small"
              color={guardAlert === 'warn' ? 'warning' : 'serious'}
              fullRadius
              className={styles['bash-guard-alert']}
            >
              {guardAlert === 'warn' ? (
                <ExclamationOutlined size={12} color="currentColor" />
              ) : (
                <BanOutlined size={12} color="currentColor" />
              )}
              {t(`ToolInvokerCard.bashGuard.${guardAlert}`)}
            </YakitTag>
          )}
          {!!riskFlowDataCount && (
            <label
              onClick={(e) => {
                e.stopPropagation()
                switchAIActTab(AITabsEnum.Risk)
              }}
            >
              {t('ToolInvokerCard.relatedRisks')} <span>{riskFlowDataCount}</span>
            </label>
          )}
          {!!httpFlowDataCount && (
            <label
              onClick={(e) => {
                e.stopPropagation()
                switchAIActTab(AITabsEnum.HTTP)
              }}
            >
              {t('ToolInvokerCard.httpTraffic')} <span>{httpFlowDataCount}</span>
            </label>
          )}
          {isChildWindow.current || (
            <Tooltip title={t('ToolInvokerCard.refreshCodeBlockData')}>
              <YakitButton
                size="small"
                type={guardAlert ? 'text2' : 'secondary2'}
                className={styles['header-icon-btn']}
                icon={<RefreshOutlined color="currentColor" />}
                onClick={(e) => {
                  e.stopPropagation()
                  getListToolList()
                }}
              />
            </Tooltip>
          )}

          <Tooltip title={expand ? '收起' : '展开'}>
            <YakitButton
              size="small"
              type={guardAlert ? 'text2' : 'secondary2'}
              icon={
                expand ? (
                  <ChevronsDownUpOutlined color="currentColor" />
                ) : (
                  <ChevronsUpDownOutlined color="currentColor" />
                )
              }
              className={styles['header-icon-btn']}
              onClick={(e) => {
                e.stopPropagation()
                expandToggle()
              }}
            />
          </Tooltip>
        </div>
      }
      titleExtra={
        reason || (security && !guardAlert) ? (
          <div className={styles['tool-invoker-card-title-extra']}>
            {reason && (
              <span className={styles['tool-invoker-card-reason']} title={reason}>
                {reason}
              </span>
            )}
            {security && !guardAlert && (
              <YakitTag
                size="small"
                border={false}
                className={classNames(styles['bash-guard-tag'], styles[`bash-guard-tag-${security.action}`])}
              >
                {t(`ToolInvokerCard.bashGuard.${security.action}`)}
              </YakitTag>
            )}
          </div>
        ) : null
      }
      footer={
        expand && (
          <div className={styles['tool-invoker-card-footer']}>
            {modalInfo?.time && (
              <div className={styles['tool-invoker-card-footer-time']}>
                <ClockOutlined color="currentColor" />
                {formatTimestamp(modalInfo.time)}
                {!!duration && (
                  <div>
                    {t('ToolInvokerCard.duration')}:<span>{duration}</span>s
                  </div>
                )}
              </div>
            )}
            <OperationCardFooter {...operationInfo} />
          </div>
        )
      }
    >
      {data.toolName === 'browser.http.test' && status === 'success' && (
        <YakitSpin spinning={loading}>
          {browserHTTPResult ? (
            <BrowserHTTPResultCard data={browserHTTPResult} />
          ) : (
            <div className={styles['browser-http-loading']}>
              {loading || (activeChat && !browserHTTPDetailsRequested)
                ? t('ToolInvokerCard.browserHTTP.loading')
                : t('ToolInvokerCard.browserHTTP.unavailable')}
            </div>
          )}
        </YakitSpin>
      )}
      {expand && (
        <ToolStatusCard status={'neutral'}>
          <YakitSpin spinning={loading}>
            <ToolParamsLine params={data?.tool?.reviewParams} />
            <ToolTerminalOutput content={terminalContent} autoScrollBottom={!guardAlert} />
          </YakitSpin>
        </ToolStatusCard>
      )}
      {expand && !!fileList?.length && <FileList fileList={fileList} />}
    </ChatCard>
  )
})

const ToolStatusCard: React.FC<ToolStatusCardProps> = memo((props) => {
  const { status, children } = props
  return (
    <div className={classNames(styles['file-system'], styles[`file-system-${status}`])}>
      <div className={styles['file-system-content']}>{children}</div>
    </div>
  )
})

/** @name 伪终端参数行：单行 JSON 预览，点击弹框展示完整 JSON */
const ToolParamsLine: FC<{ params?: Record<string, any> }> = memo(({ params }) => {
  const [open, setOpen] = useState(false)
  const { t } = useI18nNamespaces(['yakitUi'])

  if (!params || Object.keys(params).length === 0) return null

  const jsonStr = JSON.stringify(params)
  const jsonPretty = JSON.stringify(params, null, 2)

  const onCopyAll = () => {
    setClipboardText(jsonPretty, {
      hiddenHint: true,
      finalCallback: () => setTimeout(() => success(t('YakitNotification.copySuccess')), 200),
    })
  }
  const onCopyField = (value: any) => {
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
    setClipboardText(text, {
      hiddenHint: true,
      finalCallback: () => setTimeout(() => success(t('YakitNotification.copySuccess')), 200),
    })
  }

  return (
    <>
      <div className={styles['terminal-params-line']}>
        <span className={styles['params-label']}>Params:</span>
        <span className={styles['params-json']} onClick={() => setOpen(true)} title={jsonStr}>
          {jsonStr}
        </span>
      </div>
      <YakitModal
        open={open}
        title="Params"
        onCancel={() => setOpen(false)}
        cancelButtonProps={{ style: { display: 'none' } }}
        onOk={() => setOpen(false)}
        width={560}
      >
        <div className={styles['params-modal-body']}>
          <div className={styles['params-modal-json']}>
            {jsonPretty}
            <div className={styles['params-modal-copy']} onClick={onCopyAll}>
              <DocumentDuplicateOutlined color="currentColor" />
            </div>
          </div>
          {Object.entries(params).map(([key, value]) => (
            <div className={styles['params-field-item']} key={key}>
              <span className={styles['field-key']}>{key}:</span>
              <span className={styles['field-value']}>
                {typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
              </span>
              <Tooltip title={t('YakitButton.copy')}>
                <span className={styles['field-copy']} onClick={() => onCopyField(value)}>
                  <DocumentDuplicateOutlined style={{ width: 12, height: 12 }} color="currentColor" />
                </span>
              </Tooltip>
            </div>
          ))}
        </div>
      </YakitModal>
    </>
  )
})

/** @name 伪终端输出区域 */
const ToolTerminalOutput: FC<{
  content: string
  autoScrollBottom?: boolean
}> = memo(({ content, autoScrollBottom = false }) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isAtBottom, setIsAtBottom] = useState(true)
  const [isAtTop, setIsAtTop] = useState(true)
  const [isScroll, setIsScroll] = useState(false)

  useClickAway(() => {
    setIsScroll(false)
  }, containerRef)

  useEffect(() => {
    if (!autoScrollBottom) return
    const el = containerRef.current
    if (!el) return
    const handleScroll = () => {
      const threshold = 20
      const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < threshold
      const atTop = el.scrollTop < threshold
      setIsAtBottom(atBottom)
      setIsAtTop(atTop)
    }
    handleScroll()
    el.addEventListener('scroll', handleScroll)
    return () => el.removeEventListener('scroll', handleScroll)
  }, [autoScrollBottom])

  useEffect(() => {
    if (!autoScrollBottom) return
    const el = containerRef.current
    if (!el) return
    if (isAtBottom) {
      el.scrollTop = el.scrollHeight
    }
  }, [content, isAtBottom, autoScrollBottom])

  if (!content) return null

  return (
    <div className={styles['terminal-output-section']}>
      <div
        ref={containerRef}
        className={classNames(styles['output-content'], {
          [styles['output-scrollable']]: isScroll,
          [styles['output-fade-top']]: !isAtTop,
          [styles['output-fade-bottom']]: !isAtBottom,
        })}
        onClick={() => setIsScroll(true)}
      >
        {content}
        <div className={styles['terminal-copy-btn']}>
          <CopyComponents copyText={content} className={styles['terminal-copy-icon']} />
        </div>
      </div>
    </div>
  )
})

export const PreWrapper: React.FC<PreWrapperProps> = memo((props) => {
  const { code, autoScrollBottom = false, className, style } = props

  const containerRef = useRef<HTMLPreElement>(null)
  const [isAtBottom, setIsAtBottom] = useState(true)
  const [isScroll, setIsScroll] = useState(false)

  useClickAway(() => {
    setIsScroll(false)
  }, containerRef)

  // 只有开启 autoScrollBottom 才监听滚动
  useEffect(() => {
    if (!autoScrollBottom) return

    const el = containerRef.current
    if (!el) return

    const handleScroll = () => {
      const threshold = 20
      const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < threshold
      setIsAtBottom(atBottom)
    }

    el.addEventListener('scroll', handleScroll)
    return () => el.removeEventListener('scroll', handleScroll)
  }, [autoScrollBottom])

  // code 更新时：只有在底部 & 开启时才置底
  useEffect(() => {
    if (!autoScrollBottom) return

    const el = containerRef.current
    if (!el) return

    if (isAtBottom) {
      el.scrollTop = el.scrollHeight
    }
  }, [code, isAtBottom, autoScrollBottom])

  return (
    <div className={styles['pre-wrapper']}>
      <pre
        ref={containerRef}
        className={classNames(styles['file-system-wrapper'], className)}
        style={{
          ...style,
          overflow: isScroll ? 'auto' : 'hidden',
        }}
        onClick={() => setIsScroll(true)}
      >
        <code>{code}</code>
        <div className={styles['copy-btn']}>
          <CopyComponents copyText={code} className={styles['copy-icon']} />
        </div>
      </pre>
    </div>
  )
})
