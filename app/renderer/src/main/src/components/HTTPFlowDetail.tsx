import React, {
  useEffect,
  useState,
  useMemo,
  useRef,
  type ReactNode,
  type ReactElement,
  useCallback,
  type FC,
} from 'react'
import { Col, Descriptions, Row, Space, Tooltip } from 'antd'
import { Button, Card } from '@yakit-libs/yakit-ui'
import { YakitPageHeader } from './YakitPageHeader'
import { LeftOutlined, RightOutlined } from '@ant-design/icons'
import type { HTTPFlow } from './HTTPFlowTable/HTTPFlowTable'
import { type IMonacoEditor, NewHTTPCard, NewHTTPPacketEditor, type RenderTypeOptionVal } from '../utils/editors'
import { failed, yakitNotify } from '../utils/notification'
import { FuzzableParamList } from './FuzzableParamList'
import type { FuzzerResponse, RandomChunkedResponse } from '../pages/fuzzer/HTTPFuzzerPage'
import { fillFuzzerRaw } from '../pages/fuzzer/fuzzerRawStore'
import type { HTTPHistorySourcePageType, HTTPPacketFuzzable } from './HTTPHistory'
import { Buffer } from 'buffer'
import { Uint8ArrayToString } from '@/utils/str'
import { HTTPFlowForWebsocketViewer, WebSocketEditor } from '@/pages/websocket/HTTPFlowForWebsocketViewer'
import { WebsocketFrameHistory } from '@/pages/websocket/WebsocketFrameHistory'

import styles from './hTTPFlowDetail.module.scss'
import { CodingPopover } from './HTTPFlowDetailParts'
import { useDebounceEffect, useInViewport, useMemoizedFn, useUpdateEffect } from 'ahooks'
import {
  type ExtractedDataFilter,
  type HTTPFlowExtractedData,
  HTTPFlowExtractedDataTable,
  type HTTPFlowExtractedDataTableRefProps,
  type QueryMITMRuleExtractedDataRequest,
} from '@/components/HTTPFlowExtractedDataTable'
import { ChevronUpIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ChevronUpIcon'
import { ChromeSvgIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ChromeSvgIcon'
import { YakitEmpty } from './yakitUI/YakitEmpty/YakitEmpty'
import classNames from 'classnames'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { getEditorViewCache, setEditorViewCache } from '@/utils/editorViewCache'
import { useBinaryDisplayEnabled } from '@/store/binaryDisplayEnabled'
import { YakitResizeBox } from './yakitUI/YakitResizeBox/YakitResizeBox'
import { BrowserHTTPGateway } from './BrowserHTTPGateway'
import { YakitButton } from './yakitUI/YakitButton/YakitButton'
import { YakitCheckableTag } from './yakitUI/YakitTag/YakitCheckableTag'
import { CopyComponents, YakitTag } from './yakitUI/YakitTag/YakitTag'
import { YakitDropdownMenu } from './yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import { openABSFileLocated, openExternalWebsite, openPacketNewWindow } from '@/utils/openWebsite'
import emiter from '@/utils/eventBus/eventBus'
import { CloseOutlined, Log2Outlined, OpenOutlined, ChevronDownOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { useHttpFlowStore } from '@/store/httpFlow'
import { RemoteGV } from '@/yakitGV'
import type { QueryGeneralResponse } from '@/pages/invoker/schema'
import { YakitPopover } from './yakitUI/YakitPopover/YakitPopover'
import { YakitCopyText } from './yakitUI/YakitCopyText/YakitCopyText'
import YakitCollapse from './yakitUI/YakitCollapse/YakitCollapse'
import PluginTabs from './businessUI/PluginTabs/PluginTabs'
import { YakitSpin } from './yakitUI/YakitSpin/YakitSpin'
import { asynSettingState } from '@/utils/optimizeRender'
import type { HighLightText } from './yakitUI/YakitEditor/YakitEditorType'
import useGetSetState from '@/pages/pluginHub/hooks/useGetSetState'
import { useCampare } from '@/hook/useCompare/useCompare'
import { useSelectionByteCount } from './yakitUI/YakitEditor/useSelectionByteCount'
import { type TFunction, useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { formatTimestamp } from '@/utils/timeUtil'
import { JSONParseLog } from '@/utils/tool'
import { HTTPFlowCodec } from '@/utils/encodec'
import { YakitMenu, type YakitMenuItemType } from './yakitUI/YakitMenu/YakitMenu'
import { isEnterpriseEdition } from '@/utils/envfile'
import { useStore } from '@/store'
import { FlowDisposalLog } from './HTTPFlowTable/FlowDisposalLog'
import type { FlowMarkPatchPayload } from './HTTPFlowTable/HTTPFlowMark.constants'
import { mergeHTTPFlowDetailMark } from './HTTPFlowTable/HTTPFlowMark.helpers'
import { FlowMarkEditForm } from './HTTPFlowTable/FlowMarkEditForm'
import { showYakitModal } from './yakitUI/YakitModal/YakitModalConfirm'
const { TabPane } = PluginTabs
const { ipcRenderer } = window.require('electron')

const RandomChunkedDataTable = React.lazy(() => import('./HTTPFlowTable/RandomChunkedDataTable/RandomChunkedDataTable'))
export type SendToFuzzerFunc = (req: Uint8Array, isHttps: boolean) => any

export interface HTTPFlowDetailProp extends HTTPPacketFuzzable {
  id: number
  payloads?: string[]
  noHeader?: boolean
  onClose?: () => any
  defaultHeight?: number

  // 查看前/后一个请求内容
  isFront?: boolean
  isBehind?: boolean
  fetchRequest?: (kind: number) => any
  search?: string
  selectedFlow?: HTTPFlow
  onFlowMarkSuccess?: (payload: FlowMarkPatchPayload) => void

  refresh?: boolean

  historyId?: string
  downstreamProxyStr?: string
  loading?: boolean
  pageType?: HTTPHistorySourcePageType
  compactPacketToolbar?: boolean

  scrollTo?: (id: number | string) => void
  scrollID?: number | string
  analyzedIds?: number[]

  showEditTag?: boolean
  showJumpTree?: boolean
  noOpenPacketNewWindow?: boolean
  noPacketModifier?: boolean
  showHeaderInfo?: boolean

  randomChunkedData?: RandomChunkedResponse[]

  showFlod?: boolean
}

export interface FuzzerResponseToHTTPFlowDetail extends HTTPPacketFuzzable {
  response: FuzzerResponse
  onClosed?: () => any
  index?: number
  data?: FuzzerResponse[]
  randomChunkedData?: RandomChunkedResponse[]
}

export const FuzzerResponseToHTTPFlowDetail = (rsp: FuzzerResponseToHTTPFlowDetail) => {
  const { t, i18n } = useI18nNamespaces(['history', 'yakitUi'])
  const [response, setResponse] = useState<FuzzerResponse>()
  const [index, setIndex] = useState<number>()
  const [id, setId] = useState(0)
  const [loading, setLoading] = useState(false)
  const loadTicketRef = useRef(0)
  const showFilledResponse = useMemoizedFn((row: FuzzerResponse | undefined, nextIndex?: number) => {
    if (!row) return
    const ticket = ++loadTicketRef.current
    void fillFuzzerRaw(row)
      .then((full) => {
        if (ticket !== loadTicketRef.current) return
        setResponse(full)
        setIndex(nextIndex)
      })
      .catch((err) => {
        if (ticket !== loadTicketRef.current) return
        failed(t('YakitNotification.loadFailed', { error: err + '' }))
      })
  })

  useEffect(() => {
    showFilledResponse(rsp.response, rsp.index)
  }, [rsp.response, rsp.index])

  useEffect(() => {
    if (!response) {
      return
    }
    setLoading(true)
    ipcRenderer
      .invoke('ConvertFuzzerResponseToHTTPFlow', { ...response })
      .then((d: HTTPFlow) => {
        if (d.Id <= 0) {
          return
        }
        setId(d.Id)
      })
      .catch((e) => {
        failed(`${t('FuzzerResponseToHTTPFlowDetail.analyzeParameterFailed')}${e}`)
      })
  }, [response])

  const fetchInfo = (kind: number) => {
    if (index === undefined || !rsp.data || rsp.data.length === 0) return
    const nextIndex = kind === 1 ? index - 1 : kind === 2 ? index + 1 : index
    const next = rsp.data[nextIndex]
    if (!next || nextIndex === index) return
    showFilledResponse(next, nextIndex)
  }

  return (
    <HTTPFlowDetail
      onClose={rsp.onClosed}
      id={id}
      payloads={rsp?.response ? rsp.response.Payloads : undefined}
      isFront={index === undefined ? undefined : index === 0}
      isBehind={index === undefined ? undefined : index === (rsp?.data || []).length - 1}
      fetchRequest={fetchInfo}
      loading={loading}
      randomChunkedData={rsp.randomChunkedData}
    />
  )
}

export const HTTPFlowDetail: React.FC<HTTPFlowDetailProp> = (props) => {
  const { t, i18n } = useI18nNamespaces(['history'])
  const binaryDisplayEnabled = useBinaryDisplayEnabled()
  const [flow, setFlow] = useState<HTTPFlow>()
  const [loading, setLoading] = useState(false)

  const [wsReqEditor, setWsReqEditor] = useState<IMonacoEditor>()
  const [wsResEditor, setWsResEditor] = useState<IMonacoEditor>()
  const [reqEditor, setReqEditor] = useState<IMonacoEditor>()
  const [resEditor, setResEditor] = useState<IMonacoEditor>()
  const resByteCount = useSelectionByteCount(resEditor, 500)
  const reqByteCount = useSelectionByteCount(reqEditor, 500)
  const wsReqByteCount = useSelectionByteCount(wsReqEditor, 500)
  const wsResByteCount = useSelectionByteCount(wsResEditor, 500)

  const reqByte = useMemo(() => {
    if (!flow) return 0
    if (flow.IsWebsocket) return wsReqByteCount
    return reqByteCount
  }, [flow, wsReqByteCount, reqByteCount])
  const resByte = useMemo(() => {
    if (!flow) return 0
    if (flow.IsWebsocket) return wsResByteCount
    return resByteCount
  }, [flow, wsResByteCount, resByteCount])

  useEffect(() => {
    setLoading(props.loading || false)
  }, [props.loading])

  useEffect(() => {
    if (props.id <= 0) {
      return
    }
    setLoading(true)
    ipcRenderer
      .invoke('GetHTTPFlowById', { Id: props.id })
      .then((data: HTTPFlow) => {
        setFlow(data)
      })
      .catch((e) => {
        failed(`GetHTTPFlowById[${props.id}] failed`)
      })
      .finally(() => setTimeout(() => setLoading(false), 300))
    // ipcRenderer.invoke("get-http-flow", props.hash)

    return () => {}
  }, [props.id])

  const onCloseDetails = useMemoizedFn((e, res) => {
    const { type, data } = res
    if ((type === 'fuzzer' || type === 'websocket-fuzzer') && data.openFlag === false) return
    if (props.onClose) props.onClose()
  })

  useEffect(() => {
    // 发送webfuzzer后关闭详情
    ipcRenderer.on('fetch-send-to-tab', onCloseDetails)

    return () => {
      ipcRenderer.removeListener('fetch-send-to-tab', onCloseDetails)
    }
  }, [])

  // 编辑器发送到对比器
  const { compareState, setCompareLeft, setCompareRight } = useHttpFlowStore()
  const fromMITM = useMemo(() => props.pageType === 'MITM', [props.pageType])

  const sendCodeCompareMenuItem = (type: string) => {
    return {
      codeCompare: {
        menu: [
          {
            key: 'code-compare',
            label: t('HTTPFlowTable.RowContextMenu.sendToComparer'),
            children: [
              {
                key: 'code-compare-left',
                label: t('HTTPFlowTable.RowContextMenu.sendToComparerLeft'),
                // disabled: [false, true, false][compareState]
              },
              {
                key: 'code-compare-right',
                label: t('HTTPFlowTable.RowContextMenu.sendToComparerRight'),
                // disabled: [false, false, true][compareState]
              },
            ],
          },
        ],
        onRun: (editor, key) => {
          if (type === 'response' && flow?.Response) {
            if (key === 'code-compare-left') {
              setCompareLeft({
                content: Buffer.from(flow?.Response).toString('utf8'),
                language: 'http',
              })
            } else {
              setCompareRight({
                content: Buffer.from(flow?.Response).toString('utf8'),
                language: 'http',
              })
              props.onClose?.()
            }
            return
          }

          if (type === 'request' && flow?.Request) {
            if (key === 'code-compare-left') {
              setCompareLeft({
                content: Buffer.from(flow?.Request).toString('utf8'),
                language: 'http',
              })
            } else {
              setCompareRight({
                content: Buffer.from(flow?.Request).toString('utf8'),
                language: 'http',
              })
              props.onClose?.()
            }
            return
          }
        },
      },
    }
  }

  const formatUpdatedAt = useMemo(() => formatTimestamp(flow?.UpdatedAt || 0), [flow])
  return (
    <YakitSpin
      spinning={loading}
      style={{ width: '100%', marginBottom: 24 }}
      tip={t('HTTPFlowDetail.analyzingDetailedParameters')}
    >
      {flow ? (
        <>
          {props.noHeader ? undefined : (
            <YakitPageHeader
              title={t('HTTPFlowDetail.requestDetails')}
              subTitle={`${props.id}${
                (props.payloads || []).length > 0 ? `  Payload: ${props.payloads?.join(',')}` : ''
              }`}
              style={{ padding: 0, paddingBottom: 5 }}
              extra={
                props.fetchRequest ? (
                  <Space>
                    <Tooltip title={t('HTTPFlowDetail.previousRequest')}>
                      <YakitButton
                        type="text"
                        disabled={!!props.isFront}
                        icon={<LeftOutlined />}
                        onClick={() => {
                          props?.fetchRequest!(1)
                        }}
                      ></YakitButton>
                    </Tooltip>
                    <Tooltip title={t('HTTPFlowDetail.nextRequest')}>
                      <YakitButton
                        type="text"
                        disabled={!!props.isBehind}
                        icon={<RightOutlined />}
                        onClick={() => {
                          props?.fetchRequest!(2)
                        }}
                      ></YakitButton>
                    </Tooltip>
                  </Space>
                ) : (
                  <></>
                )
              }
            />
          )}
          <Space direction={'vertical'} style={{ width: '100%' }}>
            <Descriptions
              column={4}
              bordered={true}
              size={'small'}
              className={classNames(styles['detail-header-info'], 'yakit-descriptions')}
            >
              <Descriptions.Item key={'method'} span={1} label={t('HTTPFlowDetail.hTTPMethod')}>
                <YakitTag color="blue">{flow.Method}</YakitTag>
              </Descriptions.Item>
              <Descriptions.Item
                key={'UpdatedAt'}
                span={1}
                label={t('HTTPFlowTable.updatedAt')}
                style={{ padding: '0 0 0 16px' }}
              >
                <span style={{ fontSize: 12 }}>{formatUpdatedAt}</span>
              </Descriptions.Item>
              <Descriptions.Item key={'url'} span={2} label={t('HTTPFlowDetail.requestURL')}>
                <div style={{ display: 'flex' }}>
                  <Tooltip title={flow.Url} styles={{ body: { maxHeight: 300, overflowY: 'auto' } }}>
                    <span className="content-ellipsis">{flow.Url}</span>
                  </Tooltip>
                  <CopyComponents copyText={flow.Url} />
                </div>
              </Descriptions.Item>
              {(props?.payloads || []).length > 0 && (
                <Descriptions.Item key={'payloads'} span={4} label={'Payloads'}>
                  <YakitCopyText showText={props.payloads?.join(',') || ''}></YakitCopyText>
                </Descriptions.Item>
              )}
              <Descriptions.Item key={'https'} span={1} label={'HTTPS'}>
                <YakitTag color="blue">{flow.IsHTTPS ? 'True' : 'False'}</YakitTag>
              </Descriptions.Item>
              <Descriptions.Item key={'status'} span={1} label={'StatusCode'}>
                <YakitTag color="blue">{flow.StatusCode}</YakitTag>
              </Descriptions.Item>
              <Descriptions.Item key={'size'} span={1} label={t('HTTPFlowDetail.bodySize')}>
                <YakitTag color="blue">{flow.BodySizeVerbose}</YakitTag>
              </Descriptions.Item>
              <Descriptions.Item key={'type'} span={1} label={'Content-Type'}>
                <Tooltip title={flow.ContentType}>
                  <YakitTag
                    color="blue"
                    className="content-ellipsis"
                    style={{
                      maxWidth: '100%',
                      display: 'inline-block',
                      lineHeight: '12px',
                    }}
                  >
                    {flow.ContentType}
                  </YakitTag>
                </Tooltip>
              </Descriptions.Item>
            </Descriptions>
            <div style={{ width: '100%', overflow: 'auto' }} className={styles['flow-detail-tabs']}>
              {flow.GetParams.length > 0 || flow.PostParams.length > 0 || flow.CookieParams.length > 0 ? (
                <PluginTabs>
                  {flow.GetParams.length > 0 && (
                    <TabPane key={'get'} tab={t('HTTPFlowDetail.gETParameters')}>
                      <FuzzableParamList
                        data={flow.GetParams}
                        sendToWebFuzzer={() => {
                          if (props.onClose) props.onClose()
                        }}
                      />
                    </TabPane>
                  )}
                  {flow.PostParams.length > 0 && (
                    <TabPane key={'post'} tab={t('HTTPFlowDetail.pOSTParameters')}>
                      <FuzzableParamList
                        data={flow.PostParams}
                        sendToWebFuzzer={() => {
                          if (props.onClose) props.onClose()
                        }}
                      />
                    </TabPane>
                  )}
                  {flow.CookieParams.length > 0 && (
                    <TabPane key={'cookie'} tab={t('HTTPFlowDetail.cookieParameters')}>
                      <FuzzableParamList
                        data={flow.CookieParams}
                        sendToWebFuzzer={() => {
                          if (props.onClose) props.onClose()
                        }}
                      />
                    </TabPane>
                  )}
                </PluginTabs>
              ) : (
                ''
              )}
            </div>
            <Row gutter={8}>
              <Col span={12}>
                <Card
                  data-antd-card
                  title={
                    <>
                      {t('HTTPFlowDetail.rawHTTPRequest')}
                      {reqByte > 0 && <YakitTag style={{ marginLeft: 8 }}>{reqByte} bytes</YakitTag>}
                    </>
                  }
                  size={'small'}
                  styles={{ body: { padding: 0 } }}
                >
                  <div style={{ height: 350 }}>
                    {flow.IsWebsocket ? (
                      <WebSocketEditor flow={flow} value={flow.RequestString} onSetEditor={setWsReqEditor} />
                    ) : (
                      <NewHTTPPacketEditor
                        fromMITM={fromMITM}
                        readOnly={true}
                        // 关闭时传 undefined：回退旧展示（直接显示 fuzztag 原文）；开启后长标签按默认阈值折叠。
                        foldBinaryFuzztag={binaryDisplayEnabled || undefined}
                        noHeader={true}
                        originValue={flow.RequestString}
                        originalPackage={flow.Request}
                        defaultHttps={flow?.IsHTTPS}
                        // actions={[...actionFuzzer]}
                        noSendToComparer={true}
                        extraEditorProps={{
                          isShowSelectRangeMenu: true,
                        }}
                        contextMenu={{
                          ...sendCodeCompareMenuItem('request'),
                        }}
                        url={flow.Url}
                        downstreamProxyStr={props.downstreamProxyStr}
                        downbodyParams={{ Id: flow.Id, IsRequest: true }}
                        contextMenuPacket={{
                          httpFlowId: flow.Id,
                          peerValue: flow.ResponseString || undefined,
                          source: props.pageType || 'History',
                        }}
                        onEditor={(editor) => {
                          setReqEditor(editor)
                        }}
                        onClickOpenPacketNewWindowMenu={() => {
                          openPacketNewWindow({
                            request: {
                              originValue: flow.RequestString,
                              originalPackage: flow.Request,
                            },
                            response: {
                              originValue: flow.ResponseString,
                              originalPackage: flow.Response,
                              url: flow.Url,
                              defaultHttps: flow.IsHTTPS,
                            },
                          })
                        }}
                      />
                    )}
                  </div>
                </Card>
              </Col>
              <Col span={12}>
                <Card
                  data-antd-card
                  title={
                    <>
                      {t('HTTPFlowDetail.rawHTTPResponse')}
                      {resByte > 0 && <YakitTag style={{ marginLeft: 8 }}>{resByte} bytes</YakitTag>}
                    </>
                  }
                  size={'small'}
                  styles={{ body: { padding: 0 } }}
                >
                  <div style={{ height: 350 }}>
                    {flow.IsWebsocket ? (
                      <WebSocketEditor flow={flow} value={flow.ResponseString} onSetEditor={setWsResEditor} />
                    ) : (
                      <NewHTTPPacketEditor
                        fromMITM={fromMITM}
                        readOnly={true}
                        noHeader={true}
                        isResponse={true}
                        originValue={flow.ResponseString}
                        defaultHttps={flow?.IsHTTPS}
                        // actions={[...actionFuzzer]}
                        webFuzzerValue={flow.RequestString || ''}
                        noSendToComparer={true}
                        extraEditorProps={{
                          isShowSelectRangeMenu: true,
                        }}
                        contextMenu={{
                          ...sendCodeCompareMenuItem('response'),
                        }}
                        url={flow.Url}
                        downstreamProxyStr={props.downstreamProxyStr}
                        downbodyParams={{ Id: flow.Id, IsRequest: false }}
                        contextMenuPacket={{
                          httpFlowId: flow.Id,
                          peerValue: flow.RequestString || undefined,
                          source: props.pageType || 'History',
                        }}
                        onEditor={(editor) => {
                          setResEditor(editor)
                        }}
                        onClickOpenPacketNewWindowMenu={() => {
                          openPacketNewWindow({
                            request: {
                              originValue: flow.RequestString,
                            },
                            response: {
                              originValue: flow.ResponseString,
                              originalPackage: flow.Response,
                              url: flow.Url,
                              defaultHttps: flow.IsHTTPS,
                            },
                          })
                        }}
                      />
                    )}
                  </div>
                </Card>
              </Col>
            </Row>
            {props.randomChunkedData && props.randomChunkedData?.length > 0 && (
              <RandomChunkedDataTable data={props.randomChunkedData} />
            )}
            <Row gutter={8}>
              <Col span={12}>
                <YakitCollapse defaultActiveKey={'request'}>
                  <YakitCollapse.YakitPanel key={'request'} header={'Request Headers'}>
                    <Descriptions
                      className={classNames(styles['http-flow-detail-descriptions'], 'yakit-descriptions')}
                      bordered={true}
                      column={2}
                      size={'small'}
                    >
                      {(flow?.RequestHeader || [])
                        .sort((i, e) => {
                          return i.Header.localeCompare(e.Header)
                        })
                        .map((i) => {
                          return (
                            <Descriptions.Item
                              key={i.Header}
                              span={2}
                              label={
                                <Tooltip title={i.Header}>
                                  <YakitTag
                                    className="content-ellipsis"
                                    style={{
                                      maxWidth: '100%',
                                      display: 'inline-block',
                                      lineHeight: '12px',
                                    }}
                                  >
                                    {i.Header}
                                  </YakitTag>
                                </Tooltip>
                              }
                            >
                              <div style={{ display: 'flex' }}>
                                <Tooltip
                                  title={i.Value}
                                  styles={{
                                    body: {
                                      maxHeight: 300,
                                      overflowY: 'auto',
                                    },
                                  }}
                                >
                                  <span className="content-ellipsis">{i.Value}</span>
                                </Tooltip>
                                <CopyComponents copyText={i.Value} />
                              </div>
                            </Descriptions.Item>
                          )
                        })}
                    </Descriptions>
                  </YakitCollapse.YakitPanel>
                </YakitCollapse>
              </Col>
              <Col span={12}>
                <YakitCollapse defaultActiveKey={'response'}>
                  <YakitCollapse.YakitPanel key={'response'} header={'Response Headers'}>
                    <Descriptions
                      className={classNames(styles['http-flow-detail-descriptions'], 'yakit-descriptions')}
                      bordered={true}
                      column={2}
                      size={'small'}
                    >
                      {(flow?.ResponseHeader || [])
                        .sort((i, e) => {
                          return i.Header.localeCompare(e.Header)
                        })
                        .map((i) => {
                          return (
                            <Descriptions.Item
                              key={i.Header}
                              span={2}
                              label={
                                <Tooltip title={i.Header}>
                                  <YakitTag
                                    className="content-ellipsis"
                                    style={{
                                      maxWidth: '100%',
                                      display: 'inline-block',
                                      lineHeight: '12px',
                                    }}
                                  >
                                    {i.Header}
                                  </YakitTag>
                                </Tooltip>
                              }
                            >
                              <div style={{ display: 'flex' }}>
                                <Tooltip
                                  title={i.Value}
                                  styles={{
                                    body: {
                                      maxHeight: 300,
                                      overflowY: 'auto',
                                    },
                                  }}
                                >
                                  <span className="content-ellipsis">{i.Value}</span>
                                </Tooltip>
                                <CopyComponents copyText={i.Value} />
                              </div>
                            </Descriptions.Item>
                          )
                        })}
                    </Descriptions>
                  </YakitCollapse.YakitPanel>
                </YakitCollapse>
              </Col>
            </Row>
          </Space>
        </>
      ) : (
        ''
      )}
    </YakitSpin>
  )
}

type HTTPFlowInfoType = 'log' | 'domains' | 'json' | 'rules' | 'codec'

export interface HistoryHighLightText extends HighLightText {
  IsMatchRequest?: boolean
}

export const HTTPFlowDetailMini: React.FC<HTTPFlowDetailProp> = (props) => {
  const { id, selectedFlow, refresh, analyzedIds, showHeaderInfo = false, showFlod = true } = props
  const { t, i18nRefresh } = useI18nNamespaces(['history', 'yakitUi'])
  const { userInfo } = useStore()
  const isEnterprise = isEnterpriseEdition()
  const ref = useRef<HTMLDivElement>(null)
  const [inViewport] = useInViewport(ref)
  const [flow, setFlow, getFlow] = useGetSetState<HTTPFlow>()
  const [flowRequestLoad, setFlowRequestLoad] = useState<boolean>(false)
  const [flowResponseLoad, setFlowResponseLoad] = useState<boolean>(false)
  const [isSelect, setIsSelect] = useState<boolean>(false)
  const [infoType, setInfoType] = useState<HTTPFlowInfoType>()
  const [infoTypeLoading, setInfoTypeLoading] = useState(false)
  const [existedInfoType, setExistedInfoType] = useState<HTTPFlowInfoType[]>([])
  const [isFold, setFold] = useState<boolean>(true)
  const [logRefreshKey, setLogRefreshKey] = useState(0)
  const lastIdRef = useRef<number>()
  const [highLightText, setHighLightText] = useState<HistoryHighLightText[]>([])
  const [highLightItem, setHighLightItem] = useState<HistoryHighLightText>()
  const [popoverVisible, setPopoverVisible] = useState<boolean>(false)

  const compareAnalyzedIds = useCampare(analyzedIds)
  useDebounceEffect(
    () => {
      if (getFlow()?.Id !== id) {
        update()
      } else if (analyzedIds) {
        const obj = getFlow()
        if (obj) {
          queryMITMRuleExtractedData(obj)
        }
      } else {
        update()
      }
    },
    [id, compareAnalyzedIds],
    { wait: 100 },
  )

  useUpdateEffect(() => {
    update(true)
  }, [refresh])

  useUpdateEffect(() => {
    const current = getFlow()
    const next = mergeHTTPFlowDetailMark(current, selectedFlow)
    if (next === current) return
    setFlow(next)
    setLogRefreshKey((key) => key + 1)
  }, [selectedFlow])

  useUpdateEffect(() => {
    setRemoteValue('HISTORY_FOLD', JSON.stringify(isFold))
    if (isFold) {
      setHighLightItem(undefined)
      setCurrId(undefined)
    }
  }, [isFold])

  useEffect(() => {
    if (inViewport) {
      getRemoteValue('HISTORY_FOLD').then((result: string) => {
        if (!result) setFold(true)
        try {
          const foldResult: boolean = JSONParseLog(result, {
            page: 'HTTPFlowDetail',
            fun: 'useEffect-inViewport',
          })
          setFold(foldResult)
        } catch (e) {
          setFold(true)
        }
      })
    }
  }, [inViewport])

  const update = useMemoizedFn((isSkip: boolean = false) => {
    if (!id) {
      setIsSelect(false)
      return
    }
    lastIdRef.current = id
    setIsSelect(true)
    getRemoteValue('IsFoldValue').then((data) => {
      if (!data) {
        return
      }
      const parseData = JSONParseLog(data, { page: 'httpFlowDetail', fun: 'update' })
      if (parseData.id == lastIdRef.current) {
        setFold(parseData.is)
      }
    })
    setFlowRequestLoad(false)
    setFlowResponseLoad(false)
    setFlow(selectedFlow)

    // 是否获取Request
    let isGetRequest: boolean = true
    let isGetResponse: boolean = true

    // 请求不为空直接使用
    if (selectedFlow?.RequestString && !isSkip) {
      isGetRequest = false
    }
    if (selectedFlow?.ResponseString && !isSkip) {
      isGetResponse = false
    }
    if (!isGetRequest && !isGetResponse && !isSkip) {
      queryMITMRuleExtractedData(selectedFlow as HTTPFlow)
    }
    // 请求或响应只要有一个为0或者为isSkip就走接口拿取数据
    if (isGetRequest || isGetResponse || isSkip) {
      isGetRequest && setFlowRequestLoad(true)
      isGetResponse && setFlowResponseLoad(true)
      ipcRenderer
        .invoke('GetHTTPFlowById', { Id: id })
        .then((i: HTTPFlow) => {
          if (+i.Id == lastIdRef.current) {
            setFlow(i)
            queryMITMRuleExtractedData(i)
          }
        })
        .catch((e: any) => {
          failed(`Query HTTPFlow failed: ${e}`)
        })
        .finally(() => {
          setTimeout(() => {
            setFlowRequestLoad(false)
            setFlowResponseLoad(false)
          }, 300)
        })
    }
  })

  const queryMITMRuleExtractedData = (i: HTTPFlow) => {
    const existedExtraInfos: HTTPFlowInfoType[] = []
    ipcRenderer
      .invoke('QueryMITMRuleExtractedData', {
        Pagination: {
          Page: 1,
          Limit: -1,
        },
        Filter: {
          TraceID: [i.HiddenIndex],
          AnalyzedIds: analyzedIds,
        },
      } as QueryMITMRuleExtractedDataRequest)
      .then((rsp: QueryGeneralResponse<HTTPFlowExtractedData>) => {
        // 定位高亮需要关掉
        setHighLightItem(undefined)
        setCurrId(undefined)

        if (rsp.Total > 0) {
          existedExtraInfos.push('rules')

          if (i?.InvalidForUTF8Request || i?.InvalidForUTF8Response) {
            setHighLightText([])
          } else {
            // 当侧边栏为关闭的时候，需要重新设置一下更新一下高亮
            if (isFold) {
              setHighLightText(
                rsp.Data.map((i) => ({
                  startOffset: i.Index,
                  highlightLength: i.Length,
                  hoverVal: i.RuleName,
                  IsMatchRequest: i.IsMatchRequest,
                })),
              )
            }
          }
        } else {
          setHighLightText([])
        }
      })
      .catch((e) => {
        failed(t('HTTPFlowDetailMini.getRuleExtractDataFailed'))
      })
      .finally(() => {
        if ((i.Domains || []).length > 0 || (i.RootDomains || []).length > 0) {
          existedExtraInfos.push('domains')
        }

        if ((i.JsonObjects || []).length > 0) {
          existedExtraInfos.push('json')
        }

        // EE：固定加入日志栏并优先展示；CE：行为与原先一致
        const baseTypes: HTTPFlowInfoType[] = existedExtraInfos.length > 0 ? [...existedExtraInfos, 'codec'] : ['codec']
        const newExistedInfoType: HTTPFlowInfoType[] = isEnterprise ? ['log', ...baseTypes] : baseTypes
        setInfoType(isEnterprise ? 'log' : newExistedInfoType[0])
        setExistedInfoType(newExistedInfoType)
      })
  }

  const onFlowMarkSuccess = useMemoizedFn((payload: FlowMarkPatchPayload) => {
    setFlow((prev) => {
      if (!prev || !payload.Ids.includes(Number(prev.Id))) return prev
      return {
        ...prev,
        ...(payload.IssueType !== undefined ? { IssueType: payload.IssueType } : {}),
        ...(payload.Severity !== undefined ? { Severity: payload.Severity } : {}),
        ...(payload.Status !== undefined ? { Status: payload.Status } : {}),
        ...(payload.StatusReason !== undefined ? { StatusReason: payload.StatusReason } : {}),
      }
    })
    props.onFlowMarkSuccess?.(payload)
  })

  const onOpenMarkEdit = useMemoizedFn(() => {
    if (!flow) return
    const flowId = Number(flow.Id) || 0
    const m = showYakitModal({
      title: `ID: ${flow.Id}`,
      maskClosable: false,
      content: (
        <FlowMarkEditForm
          info={flow}
          ids={[flowId]}
          token={userInfo.token}
          onClose={() => m.destroy()}
          onSuccess={(payload) => {
            onFlowMarkSuccess(payload)
            setLogRefreshKey((k) => k + 1)
          }}
        />
      ),
      footer: null,
      onCancel: () => m.destroy(),
    })
  })

  useEffect(() => {
    if (!infoType) {
      return
    }
    setInfoTypeLoading(true)
    setTimeout(() => setInfoTypeLoading(false), 300)
  }, [infoType])

  const httpFlowTableRef = useRef<HTTPFlowExtractedDataTableRefProps>(null)
  const [currId, setCurrId] = useState<number | undefined>()
  const [extractedData, setExtractedData] = useState<HTTPFlowExtractedData[]>([])
  const [exportMITMRuleFilter, setExportMITMRuleFilter] = useState<ExtractedDataFilter>({
    TraceID: [],
    RuleVerbose: [],
  })
  const exportMITMRuleExtractedData = useMemoizedFn(() => {
    ipcRenderer
      .invoke('ExportMITMRuleExtractedData', {
        Filter: exportMITMRuleFilter,
      })
      .then((ExportFilePath: string) => {
        openABSFileLocated(ExportFilePath)
        yakitNotify('success', t('YakitNotification.exportSuccess'))
      })
      .catch((err) => {
        yakitNotify('error', t('YakitNotification.exportFailed', { error: err + '' }))
      })
  })
  const disablePrev = useMemo(() => {
    if (flow?.InvalidForUTF8Request || flow?.InvalidForUTF8Response) {
      return true
    }
    if (extractedData.length === 0) {
      return true
    }
    if (currId === undefined) {
      return true
    }
    const currIndex = extractedData.findIndex((item) => item.Id == currId)
    if (currIndex <= 0) {
      return true
    }
  }, [flow, currId, extractedData])
  const disableNext = useMemo(() => {
    if (flow?.InvalidForUTF8Request || flow?.InvalidForUTF8Response) {
      return true
    }
    if (extractedData.length === 0) {
      return true
    }
    if (currId === undefined) {
      return true
    }
    const currIndex = extractedData.findIndex((item) => item.Id == currId)
    if (currIndex >= extractedData.length - 1) {
      return true
    }
  }, [flow, currId, extractedData])

  const extractTagsAndTypes = useCallback((str: string, splitters: string, startsWith: string) => {
    if (!str) return []
    const splitterReg = new RegExp(`["\\" + ${splitters}]`)
    return str
      .split(splitterReg)
      .map((s) => s.trim())
      .filter((s) => !!s && !s.startsWith(startsWith))
  }, [])
  const tagsFixed = useMemo(() => {
    if (!flow?.Tags) return ''
    return extractTagsAndTypes(flow?.Tags, '|', 'YAKIT_COLOR_').join(', ')
  }, [flow?.Tags])
  const contentTypeFixed = useMemo(() => {
    if (!flow?.ContentType) return ''
    // 先过滤掉 charset
    const arr = extractTagsAndTypes(flow.ContentType, ';', 'charset')
    // 只取主类型最后的部分（如 text/html -> html）
    let type = arr.length > 0 ? arr[0] : '-'
    if (type.includes('/')) {
      type = type.split('/').pop() || type
    }
    return type === 'null' ? '' : type
  }, [flow?.ContentType])

  const [decodeStr, setDecodeStr] = useState<string>('')
  const onDecode = useMemoizedFn((text: string) => {
    setDecodeStr(text)
  })

  useEffect(() => {
    setDecodeStr('')
  }, [id])

  // 呼出右边编解码组件
  const execAutoDecodeCallback = useMemoizedFn(() => {
    setFold(false)
    setInfoType('codec')
  })

  const detailRequestAndResponse = useMemoizedFn(() => {
    if (!flow) return <></>
    return (
      <HTTPFlowDetailRequestAndResponse
        flow={flow}
        flowRequestLoad={flowRequestLoad}
        flowResponseLoad={flowResponseLoad}
        highLightText={highLightText}
        highLightItem={highLightItem}
        onDecode={onDecode}
        execAutoDecodeCallback={execAutoDecodeCallback}
        {...props}
      />
    )
  })

  const getContextMenu: YakitMenuItemType[] = useMemo(() => {
    return [
      {
        key: 'deduplicate',
        label: t('HTTPFlowDetail.deduplicate'),
      },
      { label: t('HTTPFlowDetail.batchDeletion'), key: 'delete', type: 'danger' },
    ]
  }, [i18nRefresh])

  const onMultipleClick = useMemoizedFn((key: string) => {
    switch (key) {
      case 'deduplicate':
        httpFlowTableRef.current?.onDeduplicate()
        break
      case 'delete':
        httpFlowTableRef.current?.onDelete()
    }
    setPopoverVisible(false)
  })

  return isSelect ? (
    <div className={styles['http-history-box']} ref={ref}>
      {showHeaderInfo && (
        <Descriptions
          column={3}
          bordered={true}
          size={'small'}
          labelStyle={{ width: 120 }}
          className={classNames(styles['http-history-box-header'], 'yakit-descriptions')}
        >
          <Descriptions.Item key={'URL'} span={1} label={'URL'}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <Tooltip title={flow?.Url} styles={{ body: { maxHeight: 300, overflowY: 'auto' } }}>
                <span className="content-ellipsis">{flow?.Url}</span>
              </Tooltip>
              <CopyComponents copyText={flow?.Url || ''} />
            </div>
          </Descriptions.Item>
          <Descriptions.Item key={'Tags'} span={1} label={'Tags'}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <Tooltip title={tagsFixed}>
                <span className="content-ellipsis">{tagsFixed}</span>
              </Tooltip>
            </div>
          </Descriptions.Item>
          <Descriptions.Item key={'ContentType'} span={1} label={t('HTTPFlowDetailMini.responseType')}>
            {contentTypeFixed}
          </Descriptions.Item>
        </Descriptions>
      )}
      <div style={{ height: showHeaderInfo ? 'calc(100% - 50px)' : '100%' }}>
        {showFlod ? (
          <YakitResizeBox
            key={isFold + ''}
            freeze={!isFold}
            isRecalculateWH={!isFold}
            firstNode={detailRequestAndResponse()}
            firstMinSize="650px"
            firstRatio={isFold ? 'calc(100% - 36px)' : '80%'}
            secondNode={
              <div style={{ paddingRight: 2, height: '100%' }}>
                {isFold ? (
                  <div className={classNames(styles['http-history-fold-box'], styles['http-history-fold-border-box'])}>
                    <div className={classNames(styles['http-history-icon-box'])} style={{ height: 32 }}>
                      <Tooltip placement="top" title={t('HTTPFlowDetailMini.expandLeft')}>
                        <CloseOutlined
                          className={styles['fold-icon']}
                          onClick={() => {
                            setRemoteValue('IsFoldValue', JSON.stringify({ is: false, id }))
                            setFold(false)
                          }}
                          color="currentColor"
                        />
                      </Tooltip>
                    </div>
                  </div>
                ) : (
                  <div className={styles['http-history-detail-wrapper']}>
                    {!['rules', 'codec', 'log'].includes(infoType || '') &&
                      existedInfoType.filter((i) => i !== 'rules' && i !== 'log').length > 0 && (
                        <NewHTTPPacketEditor
                          fromMITM={props.pageType === 'MITM'}
                          title={
                            <Space.Compact size={'small'}>
                              {existedInfoType.map((i) => {
                                return (
                                  <YakitButton
                                    size="small"
                                    type={infoType === i ? 'primary' : 'outline2'}
                                    onClick={() => {
                                      setInfoType(i)
                                    }}
                                    key={i}
                                  >
                                    {infoTypeVerbose(i, t)}
                                  </YakitButton>
                                )
                              })}
                            </Space.Compact>
                          }
                          readOnly={true}
                          noLineNumber={true}
                          noMinimap={true}
                          refreshTrigger={infoType}
                          loading={infoTypeLoading}
                          extraEnd={
                            <div className={classNames(styles['http-history-fold-box'])}>
                              <div className={styles['http-history-icon-box']}>
                                <Tooltip placement="top" title={t('HTTPFlowDetailMini.collapseRight')}>
                                  <OpenOutlined
                                    className={styles['fold-icon']}
                                    onClick={() => {
                                      setRemoteValue('IsFoldValue', JSON.stringify({ is: true, id }))
                                      setFold(true)
                                    }}
                                    color="currentColor"
                                  />
                                </Tooltip>
                              </div>
                            </div>
                          }
                          originValue={(() => {
                            switch (infoType) {
                              case 'domains':
                                return (
                                  `# ${t('HTTPFlowDetailMini.rootDomains')}\r\n` +
                                  (flow?.RootDomains || []).join('\r\n') +
                                  `\r\n\r\n# ${t('HTTPFlowDetailMini.domain')}\r\n` +
                                  (flow?.Domains || []).join('\r\n')
                                )
                              case 'json':
                                return (flow?.JsonObjects || []).join('\r\n')
                              default:
                                return ''
                            }
                          })()}
                          editorOperationRecord="HTTP_FLOW_DETAIL_MINI"
                          isShowBeautifyRender={false}
                          onlyBasicMenu={true}
                        />
                      )}
                    {infoType === 'rules' && existedInfoType.filter((i) => i === 'rules').length > 0 && (
                      <HTTPFlowExtractedDataTable
                        ref={httpFlowTableRef}
                        hiddenIndex={flow?.HiddenIndex || ''}
                        analyzedIds={analyzedIds}
                        invalidForUTF8Request={!!flow?.InvalidForUTF8Request}
                        InvalidForUTF8Response={!!flow?.InvalidForUTF8Response}
                        onSetExportMITMRuleFilter={setExportMITMRuleFilter}
                        title={
                          <div className={styles['table-header-rules']}>
                            <Space>
                              <Space.Compact size={'small'}>
                                {existedInfoType.map((i) => {
                                  return (
                                    <YakitButton
                                      size="small"
                                      type={infoType === i ? 'primary' : 'outline2'}
                                      onClick={() => {
                                        setInfoType(i)
                                      }}
                                      key={i}
                                    >
                                      {infoTypeVerbose(i, t)}
                                    </YakitButton>
                                  )
                                })}
                              </Space.Compact>
                              <Tooltip title={t('HTTPFlowDetailMini.previousRule')}>
                                <YakitButton
                                  type="text"
                                  size="small"
                                  icon={<LeftOutlined />}
                                  disabled={disablePrev}
                                  onClick={() => {
                                    httpFlowTableRef.current?.jumpDataProjectHighLight('prev')
                                  }}
                                ></YakitButton>
                              </Tooltip>
                              <Tooltip title={t('HTTPFlowDetailMini.nextRule')}>
                                <YakitButton
                                  type="text"
                                  size="small"
                                  icon={<RightOutlined />}
                                  disabled={disableNext}
                                  onClick={() => {
                                    httpFlowTableRef.current?.jumpDataProjectHighLight('next')
                                  }}
                                ></YakitButton>
                              </Tooltip>
                            </Space>

                            <Space>
                              <YakitPopover
                                classNames={{ root: styles['http-flow-mini-drop-down-popover'] }}
                                content={
                                  <YakitMenu
                                    width={150}
                                    selectedKeys={[]}
                                    data={getContextMenu}
                                    onClick={({ key }) => {
                                      onMultipleClick(key)
                                    }}
                                  />
                                }
                                trigger="click"
                                placement="bottomLeft"
                                onOpenChange={setPopoverVisible}
                                open={popoverVisible}
                              >
                                <YakitButton type="text" size="small">
                                  {t('HTTPFlowDetailMini.more')}
                                </YakitButton>
                              </YakitPopover>
                              <YakitButton type="primary" size="small" onClick={exportMITMRuleExtractedData}>
                                {t('YakitButton.export')}
                              </YakitButton>
                              <div className={classNames(styles['http-history-fold-box'])}>
                                <div className={styles['http-history-icon-box']}>
                                  <Tooltip placement="top" title={t('HTTPFlowDetailMini.collapseRight')}>
                                    <OpenOutlined
                                      className={styles['fold-icon']}
                                      onClick={() => {
                                        setRemoteValue('IsFoldValue', JSON.stringify({ is: true, id }))
                                        setFold(true)
                                      }}
                                      color="currentColor"
                                    />
                                  </Tooltip>
                                </div>
                              </div>
                            </Space>
                          </div>
                        }
                        onSetHighLightText={setHighLightText}
                        onSetHighLightItem={setHighLightItem}
                        currId={currId}
                        onSetCurrId={setCurrId}
                        onSetExtractedData={setExtractedData}
                      />
                    )}
                    {infoType === 'codec' && (
                      <NewHTTPCard
                        title={
                          <div className={styles['table-header']} style={{ width: '100%' }}>
                            <Space>
                              <Space.Compact size={'small'}>
                                {existedInfoType.map((i) => {
                                  return (
                                    <YakitButton
                                      size="small"
                                      type={infoType === i ? 'primary' : 'outline2'}
                                      onClick={() => {
                                        setInfoType(i)
                                      }}
                                      key={i}
                                    >
                                      {infoTypeVerbose(i, t)}
                                    </YakitButton>
                                  )
                                })}
                              </Space.Compact>
                            </Space>
                            <Space>
                              <div className={classNames(styles['http-history-fold-box'])}>
                                <div className={styles['http-history-icon-box']}>
                                  <Tooltip placement="top" title={t('HTTPFlowDetailMini.collapseRight')}>
                                    <OpenOutlined
                                      className={styles['fold-icon']}
                                      onClick={() => {
                                        setRemoteValue('IsFoldValue', JSON.stringify({ is: true, id }))
                                        setFold(true)
                                      }}
                                      color="currentColor"
                                    />
                                  </Tooltip>
                                </div>
                              </div>
                            </Space>
                          </div>
                        }
                        children={<HTTPFlowCodec data={decodeStr} />}
                      />
                    )}
                    {infoType === 'log' && isEnterprise && (
                      <NewHTTPCard
                        title={
                          <div className={styles['table-header']} style={{ width: '100%' }}>
                            <Space>
                              <Button.Group size={'small'}>
                                {existedInfoType.map((i) => {
                                  return (
                                    <YakitButton
                                      size="small"
                                      type={infoType === i ? 'primary' : 'outline2'}
                                      onClick={() => {
                                        setInfoType(i)
                                      }}
                                      key={i}
                                    >
                                      {infoTypeVerbose(i, t)}
                                    </YakitButton>
                                  )
                                })}
                              </Button.Group>
                            </Space>
                            <Space>
                              <YakitButton type="text" size="small" onClick={onOpenMarkEdit}>
                                {t('HTTPFlowTable.RowContextMenu.modifyMark')}
                              </YakitButton>
                              <div className={classNames(styles['http-history-fold-box'])}>
                                <div className={styles['http-history-icon-box']}>
                                  <Tooltip placement="top" title={t('HTTPFlowDetailMini.collapseRight')}>
                                    <OpenOutlined
                                      className={styles['fold-icon']}
                                      onClick={() => {
                                        setRemoteValue('IsFoldValue', JSON.stringify({ is: true, id }))
                                        setFold(true)
                                      }}
                                      color="currentColor"
                                    />
                                  </Tooltip>
                                </div>
                              </div>
                            </Space>
                          </div>
                        }
                        children={
                          flow ? (
                            <FlowDisposalLog flow={flow} isLogin={!!userInfo.isLogin} refreshKey={logRefreshKey} />
                          ) : null
                        }
                      />
                    )}
                    {existedInfoType.length === 0 && (
                      <div className={styles['empty-box']}>
                        <div className={classNames(styles['empty-box-fold-box'])}>
                          <div className={styles['empty-box-icon-box']}>
                            <Tooltip placement="top" title={t('HTTPFlowDetailMini.collapseRight')}>
                              <OpenOutlined
                                className={styles['fold-icon']}
                                onClick={() => {
                                  setRemoteValue('IsFoldValue', JSON.stringify({ is: true }))
                                  setFold(true)
                                }}
                                color="currentColor"
                              />
                            </Tooltip>
                          </div>
                        </div>
                        <YakitEmpty title={t('YakitEmpty.noData')} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            }
            secondRatio={isFold ? '36px' : '20%'}
            secondMinSize={isFold ? '36px' : '350px'}
          ></YakitResizeBox>
        ) : (
          <>{detailRequestAndResponse()}</>
        )}
      </div>
    </div>
  ) : null
}

interface HTTPFlowDetailRequestAndResponseProps extends HTTPFlowDetailProp {
  flow?: HTTPFlow
  flowRequestLoad?: boolean
  flowResponseLoad?: boolean
  pageType?: HTTPHistorySourcePageType
  highLightText?: HistoryHighLightText[]
  highLightItem?: HistoryHighLightText
  onDecode: (text: string) => void
  execAutoDecodeCallback: () => void
}

interface HTTPFlowBareProps {
  Id: number
  Data: Uint8Array
  /** 解压后的明文，只给对比弹窗用；Data 仍是原始报文 */
  Decoded?: Uint8Array
}

export const HTTPFlowDetailRequestAndResponse: React.FC<HTTPFlowDetailRequestAndResponseProps> = React.memo((props) => {
  const {
    flow,
    sendToWebFuzzer,
    defaultHeight,
    search,
    id,
    highLightText,
    highLightItem,
    flowRequestLoad,
    flowResponseLoad,
    historyId,
    pageType,
    downstreamProxyStr,
    scrollTo,
    scrollID,
    showEditTag = true,
    showJumpTree = true,
    noPacketModifier = false,
    noOpenPacketNewWindow = false,
    onDecode,
    execAutoDecodeCallback,
  } = props
  const { t, i18n } = useI18nNamespaces(['history'])
  const binaryDisplayEnabled = useBinaryDisplayEnabled()
  const compactPacketToolbar = pageType === 'History' || !!props.compactPacketToolbar

  // 编辑器发送到对比器
  const { compareState, setCompareLeft, setCompareRight } = useHttpFlowStore()
  const sendCodeCompareMenuItem = (type: string) => {
    return {
      codeCompare: {
        menu: [
          {
            key: 'code-compare',
            label: t('HTTPFlowTable.RowContextMenu.sendToComparer'),
            children: [
              {
                key: 'code-compare-left',
                label: t('HTTPFlowTable.RowContextMenu.sendToComparerLeft'),
                // disabled: [false, true, false][compareState]
              },
              {
                key: 'code-compare-right',
                label: t('HTTPFlowTable.RowContextMenu.sendToComparerRight'),
                // disabled: [false, false, true][compareState]
              },
            ],
          },
        ],
        onRun: (editor, key) => {
          if (type === 'response' && flow?.Response) {
            if (key === 'code-compare-left') {
              setCompareLeft({
                content: Buffer.from(flow?.Response).toString('utf8'),
                language: 'http',
              })
            } else {
              setCompareRight({
                content: Buffer.from(flow?.Response).toString('utf8'),
                language: 'http',
              })
              props.onClose?.()
            }
            return
          }

          if (type === 'request' && flow?.Request) {
            if (key === 'code-compare-left') {
              setCompareLeft({
                content: Buffer.from(flow?.Request).toString('utf8'),
                language: 'http',
              })
            } else {
              setCompareRight({
                content: Buffer.from(flow?.Request).toString('utf8'),
                language: 'http',
              })
              props.onClose?.()
            }
            return
          }
        },
      },
    }
  }

  // 是否显示原始数据
  const [isShowBeforeData, setShowBeforeData] = useState<boolean>(false)
  // 请求/原始请求
  const [resType, setResType] = useState<'current' | 'request'>('current')
  // 响应/原始响应
  const [rspType, setRspType] = useState<'current' | 'response'>('current')
  // 编辑器展示originValue
  const [originResValue, setOriginResValue] = useState<string>('')
  const [originRspValue, setOriginRspValue] = useState<string>('')
  // 原始数据
  const [beforeResValue, setBeforeResValue] = useState<string>('')
  const [beforeRspValue, setBeforeRspValue] = useState<string>('')
  // 解压后的明文，只用于对比弹窗
  const [beforeResDecoded, setBeforeResDecoded] = useState<string>('')
  const [beforeRspDecoded, setBeforeRspDecoded] = useState<string>('')
  // 编辑器实例
  const [reqEditor, setReqEditor] = useState<IMonacoEditor>()
  const [resEditor, setResEditor] = useState<IMonacoEditor>()
  const isBrowserPlaintextFlow = flow?.Tags?.split('|').includes('[浏览器明文网关]') || false
  const requestLabel = isBrowserPlaintextFlow
    ? t('HTTPFlowDetailRequestAndResponse.plaintextRequest')
    : t('HTTPFlowDetailRequestAndResponse.request')
  const bareRequestLabel = isBrowserPlaintextFlow
    ? t('HTTPFlowDetailRequestAndResponse.wireRequest')
    : t('HTTPFlowDetailRequestAndResponse.rawRequest')
  const responseLabel = isBrowserPlaintextFlow
    ? t('HTTPFlowDetailRequestAndResponse.plaintextResponse')
    : t('HTTPFlowDetailRequestAndResponse.response')
  const bareResponseLabel = isBrowserPlaintextFlow
    ? t('HTTPFlowDetailRequestAndResponse.wireResponse')
    : t('HTTPFlowDetailRequestAndResponse.rawResponse')

  useEffect(() => {
    if (reqEditor) {
      reqEditor.onMouseUp((e) => {
        const selection = reqEditor.getSelection()
        if (selection) {
          const selectedText = reqEditor.getModel()?.getValueInRange(selection) || ''
          onDecode(selectedText)
        }
      })
    }
  }, [reqEditor])

  useEffect(() => {
    if (resEditor) {
      resEditor.onMouseUp((e) => {
        const selection = resEditor.getSelection()
        if (selection) {
          const selectedText = resEditor.getModel()?.getValueInRange(selection) || ''
          onDecode(selectedText)
        }
      })
    }
  }, [resEditor])

  useUpdateEffect(() => {
    setOriginResValue(fetchSsafeHTTPRequest() || '')
  }, [flowRequestLoad])

  // 获取request内容
  const fetchSsafeHTTPRequest = useMemoizedFn(() => {
    return (flow && (flow.SafeHTTPRequest || flow.RequestString)) || ''
  })

  const syncBarePacketFromFlowTags = useMemoizedFn(() => {
    if (id !== flow?.Id) {
      return
    }
    const existedTags = flow?.Tags ? flow.Tags.split('|').filter((i) => !!i && !i.startsWith('YAKIT_COLOR_')) : []
    const showManualModifyBare =
      existedTags.includes('[手动修改]') || existedTags.includes('[响应被丢弃]') || existedTags.includes('[规则修改]')
    const showAutoFixBare = existedTags.includes('[自动修复]')
    const showBrowserPlaintextBare = existedTags.includes('[浏览器明文网关]')
    if (showManualModifyBare || showAutoFixBare || showBrowserPlaintextBare) {
      setShowBeforeData(true)
      if (showManualModifyBare || showBrowserPlaintextBare) {
        handleGetHTTPFlowBare('request')
      } else {
        setBeforeResValue('')
        setBeforeResDecoded('')
      }
      handleGetHTTPFlowBare('response')
      return
    }
    setShowBeforeData(false)
    setBeforeResValue('')
    setBeforeRspValue('')
    setBeforeResDecoded('')
    setBeforeRspDecoded('')
  })

  // 记录上次 setOriginRspValue 设入的响应字符串，用于跳过"引用变但内容不变"的重复赋值。
  // 场景：GetHTTPFlowById 刷新详情时，即使响应内容未变也会返回新的 Uint8Array/字符串引用，
  // 若不比较会重复触发 Monaco pushEditOperations 全量替换 + getValue() 对比（对 4.9MB 是双重 4.9MB 序列化）。
  // 用字符串 !== 比较是 O(n)，但只在 effect 触发时跑一次，远比 Monaco 全量替换便宜。
  const lastRspStringRef = useRef<string>('')
  // 同一轮 commit 里 setRspType('current') 尚未生效，下方 effect 可能仍看到 rspType==='response'
  const skipStaleRspTypeEffectRef = useRef(false)

  useEffect(() => {
    // 复原数据
    setResType('current')
    setRspType('current')
    // 勿无条件 skip：Tags 单独到达时下方 effect 不跑，残留会吞掉后续切原始响应
    skipStaleRspTypeEffectRef.current = rspType === 'response' || id != flow?.Id
    setOriginResValue(fetchSsafeHTTPRequest())
    // id 比 flow 先更新，导致可能设置的内容是上一条数据的内容
    if (id == flow?.Id) {
      const rspStr = flow?.ResponseString || ''
      // 同步更新 lastRspStringRef，避免下方 [rspType, flow?.Response] effect 重复 setOriginRspValue
      lastRspStringRef.current = rspStr
      setOriginRspValue(rspStr)
    }
    // 编辑器滚轮回到顶部
    reqEditor?.setScrollTop(0)
    resEditor?.setScrollTop(0)
    syncBarePacketFromFlowTags()
    // flow.Tags 往往在 GetHTTPFlowById 之后才到，不能只依赖 id
  }, [id, flow?.Id, flow?.Tags])

  useEffect(() => {
    if (resType === 'request') {
      setOriginResValue(beforeResValue)
    } else {
      setOriginResValue(fetchSsafeHTTPRequest())
    }
  }, [resType, flow?.Request])

  useEffect(() => {
    if (skipStaleRspTypeEffectRef.current) {
      skipStaleRspTypeEffectRef.current = false
      return
    }
    if (rspType === 'response') {
      lastRspStringRef.current = beforeRspValue
      setOriginRspValue(beforeRspValue)
    } else {
      const rspStr = flow?.ResponseString || ''
      // 仅在响应字符串内容真正变化时才 setOriginRspValue，避免同内容新引用触发 Monaco 无谓全量替换
      if (rspStr !== lastRspStringRef.current) {
        lastRspStringRef.current = rspStr
        // 直接一次性赋值完整响应字符串。
        // 不再使用 asynSettingState 分片定时赋值：弱 CPU 上分片会把 1 次大渲染变成 5 次 1MB 渲染，
        // 叠加 old+content 字符串拼接的 O(n) 内存复制，总开销反而更大，且带来 5 秒间歇性卡顿、5 秒才显示完整内容。
        // 配合 Monaco 大内容降级（plaintext + 跳过装饰器 + 关 minimap/换行），一次性赋值的渲染成本已被大幅压缩。
        setOriginRspValue(rspStr)
      }
    }
    // 保留 flow?.Response 依赖：refresh 触发 GetHTTPFlowById 重新拉取同一 Id 时，
    // Response 内容可能变化（MITM 规则替换/手动改响应后刷新），必须监听才能更新编辑器内容。
  }, [rspType, flow?.Response])

  const onInitBeforeValue = useMemoizedFn((data: 'request' | 'response') => {
    if (data === 'request') {
      setBeforeResValue('')
      setBeforeResDecoded('')
    }
    if (data === 'response') {
      setBeforeRspValue('')
      setBeforeRspDecoded('')
    }
  })
  const handleGetHTTPFlowBare = useMemoizedFn((data: 'request' | 'response') => {
    ipcRenderer
      .invoke('GetHTTPFlowBare', {
        Id: parseInt(id + ''),
        BareType: data,
      })
      .then((res: HTTPFlowBareProps) => {
        if (res.Data && res.Data.length > 0) {
          const decoded = res.Decoded?.length ? Uint8ArrayToString(res.Decoded) : ''
          if (data === 'request') {
            setBeforeResValue(Uint8ArrayToString(res.Data))
            setBeforeResDecoded(decoded)
          }
          if (data === 'response') {
            setBeforeRspValue(Uint8ArrayToString(res.Data))
            setBeforeRspDecoded(decoded)
          }
        } else {
          onInitBeforeValue(data)
        }
      })
      .catch((err) => {
        onInitBeforeValue(data)
      })
      .finally(() => {})
  })
  const onScrollTo = useMemoizedFn(() => {
    if (scrollTo && scrollID) {
      scrollTo(scrollID)
      return
    }
    if (historyId) {
      emiter.emit('onScrollToByClick', JSON.stringify({ historyId, id }))
    }
  })

  // 跳转指定网站树节点
  const handleJumpWebTree = useMemoizedFn(() => {
    if (flow?.Url) {
      try {
        const url = new URL(flow.Url)
        emiter.emit('onHistoryJumpWebTree', JSON.stringify({ host: url.host }))
      } catch (error) {
        return ''
      }
    }
  })

  // 编辑器美化缓存：首帧同步读取本地镜像，避免先文本后美化的闪动
  const cachedReqTypeOptionVal = useMemo(
    () => (getEditorViewCache(RemoteGV.HistoryRequestEditorBeautify) || undefined) as RenderTypeOptionVal | undefined,
    [],
  )
  const cachedResTypeOptionVal = useMemo(
    () => (getEditorViewCache(RemoteGV.HistoryResponseEditorBeautify) || undefined) as RenderTypeOptionVal | undefined,
    [],
  )
  const [reqTypeOptionVal, setReqTypeOptionVal] = useGetSetState<RenderTypeOptionVal | undefined>(
    cachedReqTypeOptionVal,
  )
  const [resTypeOptionVal, setResTypeOptionVal] = useGetSetState<RenderTypeOptionVal | undefined>(
    cachedResTypeOptionVal,
  )
  const reqViewSyncedRef = useRef(false)
  const resViewSyncedRef = useRef(false)
  // 编辑器编码
  const [codeKey, setCodeKey] = useState<string>('utf-8')
  const [codeLoading, setCodeLoading] = useState<boolean>(false)
  const [codeValue, setCodeValue] = useState<string>('')
  useEffect(() => {
    setCodeKey('utf-8')
    const reqArr = highLightItem?.IsMatchRequest ? [highLightItem] : []
    const resArr = highLightItem ? (!highLightItem.IsMatchRequest ? [highLightItem] : []) : []
    if (reqArr.length) {
      setReqTypeOptionVal(undefined)
      setRemoteValue(RemoteGV.HistoryRequestEditorBeautify, '')
      setEditorViewCache(RemoteGV.HistoryRequestEditorBeautify, '')
    } else {
      if (!reqViewSyncedRef.current) {
        reqViewSyncedRef.current = true
        getRemoteValue(RemoteGV.HistoryRequestEditorBeautify).then((res) => {
          setReqTypeOptionVal(res || undefined)
          setEditorViewCache(RemoteGV.HistoryRequestEditorBeautify, res || '')
        })
      }
    }

    if (resArr.length) {
      setResTypeOptionVal(undefined)
      setRemoteValue(RemoteGV.HistoryResponseEditorBeautify, '')
      setEditorViewCache(RemoteGV.HistoryResponseEditorBeautify, '')
    } else {
      if (!resViewSyncedRef.current) {
        resViewSyncedRef.current = true
        getRemoteValue(RemoteGV.HistoryResponseEditorBeautify).then((res) => {
          setResTypeOptionVal(res || undefined)
          setEditorViewCache(RemoteGV.HistoryResponseEditorBeautify, res || '')
        })
      }
    }
  }, [highLightItem])

  // 响应额外按钮
  const openTooLargePacketFile = (filePath: string) => {
    ipcRenderer
      .invoke('is-file-exists', filePath)
      .then((flag: boolean) => {
        if (flag) {
          openABSFileLocated(filePath)
        } else {
          failed(t('HTTPFlowDetailRequestAndResponse.targetFileNotExist'))
        }
      })
      .catch(() => {})
  }

  const secondNodeReqExtraBtn = () => {
    const extraBtn: ReactElement[] = []
    if (flow?.IsTooLargeRequest) {
      // 超大 multipart 请求的 body 已骨架化（只剩占位符），「查看 Body」无意义，
      // 用每个落盘文件 part 的一项「查看 <filename>」替换，点击直接打开本地 part 文件，
      // 和打开 TooLargeRequestHeaderFile / flat TooLargeRequestBodyFile 的机制一致。
      const multipartFiles = flow?.MultipartFiles ?? []
      const hasMultipart = multipartFiles.length > 0
      const bodyItems: YakitMenuItemType[] = hasMultipart
        ? multipartFiles.map((f) => {
            // 文件名过长时头尾截断（保留扩展名），完整名通过 tooltip 展示，避免撑宽下拉菜单
            const shortName = truncateFilename(f.Filename)
            return {
              key: `multipart-file-${f.PartIndex}`,
              label: `${shortName} (${formatMultipartFileSize(f.Size)})`,
              title: `${f.Filename} (${formatMultipartFileSize(f.Size)})`,
            }
          })
        : [{ key: 'tooLargeRequestBodyFile', label: t('HTTPFlowDetailRequestAndResponse.viewBody') }]

      extraBtn.push(
        <YakitDropdownMenu
          key="intact-req"
          menu={{
            isHint: true,
            data: [
              {
                key: 'tooLargeRequestHeaderFile',
                label: t('HTTPFlowDetailRequestAndResponse.viewHeader'),
              },
              ...bodyItems,
            ],
            onClick: ({ key }) => {
              switch (key) {
                case 'tooLargeRequestHeaderFile':
                  openTooLargePacketFile(flow.TooLargeRequestHeaderFile)
                  break
                case 'tooLargeRequestBodyFile':
                  openTooLargePacketFile(flow.TooLargeRequestBodyFile)
                  break
                default: {
                  // multipart-file-<partIndex>: open the spilled part file by
                  // its absolute FilePath from the manifest.
                  const m = /^multipart-file-(\d+)$/.exec(key)
                  if (m) {
                    const idx = parseInt(m[1], 10)
                    const f = multipartFiles.find((x) => x.PartIndex === idx)
                    if (f?.FilePath) openTooLargePacketFile(f.FilePath)
                  }
                  break
                }
              }
            },
          }}
          dropdown={{
            trigger: ['click'],
            placement: 'bottom',
          }}
        >
          <YakitButton type="primary" size="small">
            {t('HTTPFlowDetailRequestAndResponse.fullRequest')}
          </YakitButton>
        </YakitDropdownMenu>,
      )
    }
    return extraBtn
  }

  const secondNodeResExtraBtn = () => {
    const extraBtn: ReactElement[] = []
    if (flow?.IsTooLargeResponse) {
      extraBtn.push(
        <YakitDropdownMenu
          key="intact-rsp"
          menu={{
            data: [
              {
                key: 'tooLargeResponseHeaderFile',
                label: t('HTTPFlowDetailRequestAndResponse.viewHeader'),
              },
              { key: 'tooLargeResponseBodyFile', label: t('HTTPFlowDetailRequestAndResponse.viewBody') },
            ],
            onClick: ({ key }) => {
              switch (key) {
                case 'tooLargeResponseHeaderFile':
                  openTooLargePacketFile(flow.TooLargeResponseHeaderFile)
                  break
                case 'tooLargeResponseBodyFile':
                  openTooLargePacketFile(flow.TooLargeResponseBodyFile)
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
            {t('HTTPFlowDetailRequestAndResponse.fullResponse')}
          </YakitButton>
        </YakitDropdownMenu>,
      )
    } else {
      extraBtn.push(
        <Button
          key="chrome"
          className={styles['extra-chrome-btn']}
          type="text2"
          size="medium"
          icon={<ChromeSvgIcon />}
          onClick={() => {
            flow?.Url && openExternalWebsite(flow?.Url)
          }}
        />,
      )
    }
    return extraBtn
  }

  const resEditorLoading = useMemo(() => {
    return flowResponseLoad || codeLoading
  }, [flowResponseLoad, codeLoading])

  const realReqHighLightText = useMemo(() => {
    const highLightTextArr = highLightText?.filter((i) => i.IsMatchRequest)
    if (isShowBeforeData && beforeResValue.length > 0) {
      if (resType === 'current') {
        return highLightTextArr
      } else {
        return []
      }
    } else {
      return highLightTextArr
    }
  }, [isShowBeforeData, beforeResValue, resType, highLightText])
  const realReqHighLightFind = useMemo(() => {
    const highLightItemArr = highLightItem?.IsMatchRequest ? [highLightItem] : []
    if (isShowBeforeData && beforeResValue.length > 0) {
      if (resType === 'current') {
        return highLightItemArr
      } else {
        return []
      }
    } else {
      return highLightItemArr
    }
  }, [isShowBeforeData, beforeResValue, resType, highLightItem])

  const getPacketNewWindow = () => {
    openPacketNewWindow({
      showParentPacketCom: {
        components: 'HTTPFlowDetailMini',
        props: {
          noHeader: true,
          id: props.id,
          analyzedIds: props.analyzedIds,
          sendToWebFuzzer: true,
          selectedFlow: props.selectedFlow,
          downstreamProxyStr: props.downstreamProxyStr,
          pageType: pageType,
          showEditTag: false,
          showJumpTree: false,
        } satisfies HTTPFlowDetailProp,
      },
    })
  }
  const fromMITM = useMemo(() => props.pageType === 'MITM', [props.pageType])
  const packets = (
    <YakitResizeBox
      separatorNode={
        isBrowserPlaintextFlow && flow?.Id === id ? (
          <BrowserHTTPGateway
            key={id}
            id={id}
            request={fetchSsafeHTTPRequest()}
            wireRequest={beforeResValue}
            response={flow?.ResponseString || ''}
            wireResponse={beforeRspValue}
          />
        ) : undefined
      }
      style={{ flex: 1, minHeight: 0 }}
      firstNode={() => {
        if (flow === undefined) {
          return <YakitEmpty title={t('HTTPFlowDetailRequestAndResponse.selectHttpRecordToView')} />
        }
        if (flow?.IsWebsocket) {
          return (
            <HTTPFlowForWebsocketViewer
              keepSearchName={`${pageType}-request`}
              flow={flow}
              historyId={historyId}
              pageType={pageType}
              highLightText={highLightText}
              highLightItem={highLightItem}
              highLightFindClass="hight-light-rule-color"
              showJumpTree={showJumpTree}
            />
          )
        }
        return (
          <NewHTTPPacketEditor
            fromMITM={fromMITM}
            keepSearchName={`${pageType}-request`}
            showHeaderVisibilityToggle={true}
            compactPacketToolbar={compactPacketToolbar}
            isShowBeautifyRender={!flow?.IsTooLargeRequest}
            title={(() => {
              const titleEle: ReactNode[] = []
              if (!isBrowserPlaintextFlow && isShowBeforeData && beforeResValue.length > 0) {
                titleEle.push(
                  <div className={classNames(styles['type-options-checkable-tag'])} key="type-options-checkable-tag">
                    <YakitCheckableTag
                      checked={resType === 'current'}
                      onChange={(checked) => {
                        if (checked) {
                          setResType('current')
                        }
                      }}
                    >
                      {requestLabel}
                    </YakitCheckableTag>
                    <YakitCheckableTag
                      checked={resType === 'request'}
                      onChange={(checked) => {
                        if (checked) {
                          setResType('request')
                        }
                      }}
                    >
                      {bareRequestLabel}
                    </YakitCheckableTag>
                  </div>,
                )
              } else {
                titleEle.push(
                  <span style={{ fontSize: 12 }} key="Request">
                    {isBrowserPlaintextFlow ? requestLabel : 'Request'}
                  </span>,
                )
              }
              titleEle.push(
                <Tooltip title={t('HTTPFlowDetailRequestAndResponse.clickToScrollToList')} key="reqId">
                  <YakitTag color={'info'} style={{ marginLeft: 8, cursor: 'pointer' }} onClick={onScrollTo}>
                    id：{scrollID || id}
                  </YakitTag>
                </Tooltip>,
              )
              // history页面
              if (['History'].includes(pageType || '') && showJumpTree) {
                titleEle.push(
                  <Tooltip title={t('HTTPFlowDetailRequestAndResponse.jumpToWebTree')} key="jump-web-tree">
                    <Log2Outlined
                      className={styles['jump-web-tree']}
                      onClick={handleJumpWebTree}
                      color="currentColor"
                    />
                  </Tooltip>,
                )
              }
              if (flow?.IsTooLargeRequest || flow?.IsRequestOversize) {
                titleEle.push(
                  <YakitTag style={{ marginLeft: 8 }} color="danger" key={'title-IsTooLargeRequest'}>
                    {t('HTTPFlowDetailRequestAndResponse.oversizedRequest')}
                  </YakitTag>,
                )
              }
              titleEle.push(<ResByteCountTag editor={reqEditor} pageType={pageType} showJumpTree={showJumpTree} />)
              return titleEle
            })()}
            originValue={originResValue}
            originalPackage={flow.Request}
            readOnly={true}
            foldBinaryFuzztag={binaryDisplayEnabled || undefined}
            webFuzzerValue={originResValue}
            noLineNumber={true}
            sendToWebFuzzer={sendToWebFuzzer}
            downstreamProxyStr={downstreamProxyStr}
            defaultHeight={defaultHeight}
            loading={flowRequestLoad}
            defaultHttps={flow.IsHTTPS}
            noMinimap={true}
            noSendToComparer={true}
            contextMenu={{
              ...sendCodeCompareMenuItem('request'),
            }}
            // 这个为了解决不可见字符的问题
            defaultPacket={originResValue || undefined}
            extra={
              <>
                {flow.InvalidForUTF8Request ? (
                  <YakitTag color={'red'}>{t('HTTPFlowDetailRequestAndResponse.containsBinaryStream')}</YakitTag>
                ) : null}
                {secondNodeReqExtraBtn()}
              </>
            }
            defaultSearchKeyword={search}
            editorOperationRecord="HTTP_FLOW_DETAIL_REQUEST_AND_REQUEST"
            dataCompare={{
              rightCode: beforeResDecoded || beforeResValue,
              leftCode: resType === 'request' ? flow?.RequestString || '' : undefined,
              leftTitle: requestLabel,
              rightTitle: bareRequestLabel,
            }}
            onEditor={(Editor) => {
              setReqEditor(Editor)
            }}
            typeOptionVal={reqTypeOptionVal}
            onTypeOptionVal={(typeOptionVal) => {
              if (typeOptionVal !== undefined) {
                setReqTypeOptionVal(typeOptionVal)
                setRemoteValue(RemoteGV.HistoryRequestEditorBeautify, typeOptionVal)
                setEditorViewCache(RemoteGV.HistoryRequestEditorBeautify, typeOptionVal)
              } else {
                setReqTypeOptionVal(undefined)
                setRemoteValue(RemoteGV.HistoryRequestEditorBeautify, '')
                setEditorViewCache(RemoteGV.HistoryRequestEditorBeautify, '')
              }
            }}
            highLightText={realReqHighLightText}
            highLightFind={realReqHighLightFind}
            highLightFindClass="hight-light-rule-color"
            isPositionHighLightCursor={highLightItem?.IsMatchRequest ? true : false}
            url={flow.Url}
            downbodyParams={{ Id: flow.Id, IsRequest: true }}
            contextMenuPacket={{
              httpFlowId: flow.Id,
              peerValue: flow.ResponseString || undefined,
              source: pageType || 'History',
            }}
            onClickOpenPacketNewWindowMenu={getPacketNewWindow}
            noPacketModifier={noPacketModifier}
            noOpenPacketNewWindow={noOpenPacketNewWindow}
            extraEditorProps={{
              renderLineHighlight: 'none',
              isShowSelectRangeMenu: true,
              execAutoDecodeCallback,
            }}
          />
        )
      }}
      firstMinSize={300}
      secondNode={() => {
        if (flow === undefined) {
          return <YakitEmpty title={t('HTTPFlowDetailRequestAndResponse.selectHttpRecordResponseToView')} />
        }
        if (flow?.IsWebsocket) {
          return <WebsocketFrameHistory websocketHash={flow.WebsocketHash || ''} />
        }
        return (
          <NewHTTPPacketEditor
            fromMITM={fromMITM}
            downstreamProxyStr={props.downstreamProxyStr}
            keepSearchName={`${pageType}-response`}
            showHeaderVisibilityToggle={true}
            compactPacketToolbar={compactPacketToolbar}
            language={flow?.DisableRenderStyles ? 'text' : undefined}
            typeOptionVal={resTypeOptionVal}
            onTypeOptionVal={(typeOptionVal) => {
              if (typeOptionVal !== undefined) {
                setResTypeOptionVal(typeOptionVal)
                setRemoteValue(RemoteGV.HistoryResponseEditorBeautify, typeOptionVal)
                setEditorViewCache(RemoteGV.HistoryResponseEditorBeautify, typeOptionVal)
              } else {
                setResTypeOptionVal(undefined)
                setRemoteValue(RemoteGV.HistoryResponseEditorBeautify, '')
                setEditorViewCache(RemoteGV.HistoryResponseEditorBeautify, '')
              }
            }}
            isShowBeautifyRender={!flow?.IsTooLargeResponse}
            title={(() => {
              let titleEle = [
                <span style={{ fontSize: 12, display: 'inline-block', height: 20 }} key={'title-Response'}>
                  Response
                </span>,
              ]
              if (!isBrowserPlaintextFlow && isShowBeforeData && beforeRspValue.length > 0) {
                titleEle = [
                  <div className={classNames(styles['type-options-checkable-tag'])} key={'title-Res'}>
                    <YakitCheckableTag
                      checked={rspType === 'current'}
                      onChange={(checked) => {
                        if (checked) {
                          setRspType('current')
                        }
                      }}
                    >
                      {responseLabel}
                    </YakitCheckableTag>
                    <YakitCheckableTag
                      checked={rspType === 'response'}
                      onChange={(checked) => {
                        if (checked) {
                          setRspType('response')
                        }
                      }}
                    >
                      {bareResponseLabel}
                    </YakitCheckableTag>
                  </div>,
                ]
              }
              // 超大响应
              if (flow?.IsTooLargeResponse) {
                titleEle.push(
                  <YakitTag style={{ marginLeft: 8 }} color="danger" key={'title-IsTooLargeResponse'}>
                    {t('HTTPFlowDetailRequestAndResponse.oversizedResponse')}
                  </YakitTag>,
                )
              }
              titleEle.push(<ResByteCountTag editor={resEditor} pageType={pageType} showJumpTree={showJumpTree} />)

              return titleEle
            })()}
            noSendToComparer={true}
            contextMenu={{
              ...sendCodeCompareMenuItem('response'),
            }}
            extra={secondNodeResExtraBtn()}
            AfterBeautifyRenderBtn={
              <>
                {showEditTag && (
                  <YakitButton
                    size="small"
                    onClick={() => {
                      emiter.emit('onEditTag', JSON.stringify({ id: flow.Id, historyId }))
                    }}
                  >
                    {t('HTTPFlowDetailRequestAndResponse.editTag')}
                  </YakitButton>
                )}
                <CodingPopover
                  key="coding"
                  originValue={flow.Response}
                  onSetCodeLoading={setCodeLoading}
                  codeKey={codeKey}
                  onSetCodeKey={(codeKey) => {
                    setCodeKey(codeKey)
                  }}
                  onSetCodeValue={setCodeValue}
                />
              </>
            }
            isResponse={true}
            noMinimap={originRspValue.length < 1024 * 2}
            loading={resEditorLoading}
            originValue={codeKey === 'utf-8' ? originRspValue : codeValue}
            originalPackage={flow.Response}
            readOnly={true}
            defaultHeight={props.defaultHeight}
            defaultSearchKeyword={props.search}
            defaultHttps={flow.IsHTTPS}
            webFuzzerValue={flow?.RequestString || ''}
            editorOperationRecord="HTTP_FLOW_DETAIL_REQUEST_AND_RESPONSE"
            dataCompare={{
              rightCode: beforeRspDecoded || beforeRspValue,
              leftCode: rspType === 'response' ? flow?.ResponseString || '' : undefined,
              leftTitle: responseLabel,
              rightTitle: bareResponseLabel,
            }}
            onEditor={(Editor) => {
              setResEditor(Editor)
            }}
            highLightText={highLightText?.filter((i) => !i.IsMatchRequest)}
            highLightFind={highLightItem ? (!highLightItem.IsMatchRequest ? [highLightItem] : []) : []}
            highLightFindClass="hight-light-rule-color"
            isPositionHighLightCursor={highLightItem?.IsMatchRequest ? false : true}
            url={flow.Url}
            downbodyParams={{ Id: flow.Id, IsRequest: false }}
            contextMenuPacket={{
              httpFlowId: flow.Id,
              peerValue: flow.RequestString || undefined,
              source: pageType || 'History',
            }}
            onClickOpenPacketNewWindowMenu={getPacketNewWindow}
            noPacketModifier={noPacketModifier}
            noOpenPacketNewWindow={noOpenPacketNewWindow}
            extraEditorProps={{
              renderLineHighlight: 'none',
              isShowSelectRangeMenu: true,
              execAutoDecodeCallback,
            }}
          />
        )
      }}
      secondMinSize={300}
    />
  )
  return packets
})

export { CodingPopover } from './HTTPFlowDetailParts'

function infoTypeVerbose(i: HTTPFlowInfoType, t: TFunction) {
  switch (i) {
    case 'log':
      return t('HTTPFlowDetailMini.log')
    case 'domains':
      return t('HTTPFlowDetailMini.domain')
    case 'json':
      return t('HTTPFlowDetailMini.object')
    case 'rules':
      return t('HTTPFlowDetailMini.rule')
    case 'codec':
      return t('HTTPFlowDetailMini.codec')
    default:
      return '-'
  }
}

type SelectByteCountProps = () => number

const ResByteCountTag: FC<{ editor?: IMonacoEditor; pageType?: HTTPHistorySourcePageType; showJumpTree?: boolean }> = ({
  editor,
  pageType,
  showJumpTree,
}) => {
  const resByteCount = useSelectionByteCount(editor, 500)
  return resByteCount > 0 ? (
    <YakitTag style={{ marginLeft: pageType === 'History' && showJumpTree ? 8 : 0 }} key="selectionByteCount">
      {resByteCount} bytes
    </YakitTag>
  ) : (
    <></>
  )
}

// formatMultipartFileSize renders a human-readable byte size for a multipart
// file part menu item (e.g. "1.5 MB"). Kept local to avoid a new shared util.
function formatMultipartFileSize(bytes: number): string {
  if (bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let n = bytes
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)} ${units[i]}`
}

// truncateFilename 缩短过长的文件名：保留开头与结尾（通常含扩展名），中间用 "…" 占位，
// 避免下拉项被撑得过宽。完整名通过菜单项的 title（tooltip）展示。
function truncateFilename(name: string, maxLen = 28): string {
  if (!name || name.length <= maxLen) return name
  // 结尾保留约 1/3 长度，通常足以容纳扩展名
  const tail = Math.max(6, Math.floor(maxLen / 3))
  const head = maxLen - tail - 1 // 1 字符留给 "…"
  if (head < 4) return name.slice(0, maxLen - 1) + '…'
  return name.slice(0, head) + '…' + name.slice(name.length - tail)
}
