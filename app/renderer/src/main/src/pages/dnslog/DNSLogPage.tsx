import type React from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Form, Space, Divider, Row, Col } from 'antd'
import { useCreation, useDebounceFn, useGetState, useMemoizedFn } from 'ahooks'
import { failed, warn } from '../../utils/notification'
import { formatTimestamp } from '../../utils/timeUtil'
import { getReleaseEditionName } from '@/utils/envfile'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import type { SelectOptionProps } from '@/pages/fuzzer/HTTPFuzzerPage'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import type { YakScript } from '@/pages/invoker/schema'
import { queryYakScriptList } from '@/pages/yakitStore/network'
import { YakitRadioButtons } from '@/components/yakitUI/YakitRadioButtons/YakitRadioButtons'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import { ReloadOutlined } from '@ant-design/icons'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import type { DnslogMenuToPage } from '../layout/publicMenu/MenuDNSLog'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { TableVirtualResize } from '@/components/TableVirtualResize/TableVirtualResize'
import { YakitResizeBox } from '@/components/yakitUI/YakitResizeBox/YakitResizeBox'
import { YakitCard } from '@/components/yakitUI/YakitCard/YakitCard'
import styles from './DNSLogPage.module.scss'
import { Uint8ArrayToString } from '@/utils/str'
import { YakitEditor } from '@/components/yakitUI/YakitEditor/YakitEditor'
import useGetSetState from '../pluginHub/hooks/useGetSetState'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { DNS_LOG_PAGE_UPDATE_TOKEN } from './dnslogDefaults'
import { QuitIcon } from '@yakit-libs/yakit-ui-icons/oldicon/QuitIcon'
export interface DNSLogPageProp {}

const { ipcRenderer } = window.require('electron')

const getCustomDetailType = (raw: string) => {
  if (/^[A-Za-z][A-Za-z0-9_-]* \S+ HTTP\/\d+\.\d+\r?(?:\n|$)/.test(raw)) return 'http'
  // 引擎已格式化事件对象，直接展示原文，避免重新序列化损失大整数精度。
  const trimmed = raw.trim()
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      JSON.parse(trimmed)
      return 'json'
    } catch {}
  }
  return 'plaintext'
}

/*
* message DNSLogEvent {
  string DNSType = 1;
  string Token = 2;
  string Domain = 3;
  string RemoteAddr = 4;
  string RemoteIP = 5;
  int32 RemotePort = 6;
  bytes Raw = 7;
  int64 Timestamp = 8;
}
* */
export interface DNSLogEvent {
  DNSType: string
  Token: string
  Domain: string
  RemoteAddr: string
  RemoteIP: string
  RemotePort: number
  Raw: Uint8Array
  RawStr: string // 前端展示
  Timestamp: number
  Index?: number
}

export interface SendMenuDnslogProps {
  dnsLogType: 'builtIn' | 'custom'
  token: string
  domain: string
  onlyARecord: boolean
  DNSMode?: string
  UseLocal?: boolean
  isReset?: boolean
}

export const DNS_LOG_COMMON_CACHE = 'DNS_LOG_COMMON_CACHE'

const useDNSLogData = (cacheKey: string) => {
  const [address, setAddress, getAddress] = useGetSetState({ token: '', domain: '', scriptName: '' })
  const [records, setRecords, getRecords] = useGetState<DNSLogEvent[]>([])
  const [selectCurDnss, setSelectCurDns] = useState<DNSLogEvent>()
  const [autoQuery, setAutoQuery] = useState(false)
  const [loading, setLoading] = useState(false)
  const clearTimestamp = useRef(0)

  useEffect(() => {
    getRemoteValue(cacheKey).then((data) => {
      if (!data) return
      try {
        setAutoQuery(JSON.parse(data).autoQuery)
      } catch (error) {}
    })
  }, [cacheKey])

  const changeDomain = (token = '', domain = '', scriptName = '') => {
    setAddress({ token, domain, scriptName })
    setRecords([])
    setSelectCurDns(undefined)
    setLoading(false)
    clearTimestamp.current = 0
  }

  return {
    ...address,
    getAddress,
    changeDomain,
    records,
    setRecords,
    getRecords,
    selectCurDnss,
    setSelectCurDns,
    clearTimestamp,
    cacheKey,
    autoQuery,
    setAutoQuery,
    onlyARecord: useGetSetState(false),
    loading,
    setLoading,
  }
}

export const DNSLogPage: React.FC<DNSLogPageProp> = (props) => {
  const { t } = useI18nNamespaces(['dns', 'yakitUi'])
  const [dnsLogType, setDnsLogType] = useState<SendMenuDnslogProps['dnsLogType']>('builtIn')
  const builtIn = useDNSLogData(DNS_LOG_COMMON_CACHE)
  const custom = useDNSLogData(DNS_LOG_COMMON_CACHE + '_CUSTOM')
  const current = dnsLogType === 'builtIn' ? builtIn : custom
  const { token, domain, records, setRecords, clearTimestamp, autoQuery, setAutoQuery, loading: queryLoading } = current
  const generationId = useRef(0)
  const [generatingType, setGeneratingType] = useState<SendMenuDnslogProps['dnsLogType']>()
  const btnLoading = generatingType === dnsLogType
  const loading = queryLoading || btnLoading
  const [onlyARecord, setOnlyARecord, getOnlyARecord] = current.onlyARecord
  const [isLocal, setIsLocal, getIsLocal] = useGetState(true)
  const [expandRows, setExpandRows] = useState<string[]>([])
  const [selectedMode, setSelectedMode, getSelectedMode] = useGetState<string>() // 在组件状态中保存选中的值
  const DNS_LOG_PAGE_UPDATE_TOKEN_CACHE = 'DNS_LOG_PAGE_UPDATE_TOKEN_CACHE'
  const DNS_LOG_PAGE_UPDATE_TOKEN_SCRIPT_CACHE = 'DNS_LOG_PAGE_UPDATE_TOKEN_SCRIPT_CACHE'
  const openDetails = useRef<DNSLogEvent>()

  const cancelGeneration = () => {
    generationId.current++
    setGeneratingType(undefined)
  }

  useEffect(() => {
    // 初始化-查看菜单是否开启dnslog并请求获取参数fDNS_LOG_PAGE_UPDATE_TOKEN_SCRIPT_CACHE
    ipcRenderer.invoke('dnslog-page-to-menu')
    // 获取菜单发送的配置参数
    const onMenuSync = (_e: unknown, data: DnslogMenuToPage) => {
      if (data.isReset) {
        cancelGeneration()
        builtIn.changeDomain()
      } else {
        setOnlyARecord(data.onlyARecord)
        if (!data.token || !data.domain) return
        const address = builtIn.getAddress()
        if (address.token !== data.token || address.domain !== data.domain) {
          cancelGeneration()
          custom.changeDomain()
          builtIn.changeDomain(data.token, data.domain)
          setSelectedMode(data.dnsMode)
          setIsLocal(data.useLocal)
          queryDNSLogByToken()
        }
      }
    }
    // 查看单条数据的详情
    const onInfoDetails = (_e: unknown, info: DNSLogEvent) => {
      openDetails.current = info
      setDnsLogType('builtIn')
      if (builtIn.getRecords().length > 0) {
        openDetailsItem()
      } else if (builtIn.getAddress().token) {
        queryDNSLogByToken()
      }
    }

    ipcRenderer.on('dnslog-menu-to-page-callback', onMenuSync)
    ipcRenderer.on('dnslog-info-details-callback', onInfoDetails)
    return () => {
      generationId.current++
      ipcRenderer.removeListener('dnslog-menu-to-page-callback', onMenuSync)
      ipcRenderer.removeListener('dnslog-info-details-callback', onInfoDetails)
    }
  }, [])

  const closeBuiltIn = useMemoizedFn(() => {
    if (!builtIn.getAddress().token) return
    builtIn.changeDomain()
    setExpandRows([])
    sendMenuDnslog({ dnsLogType: 'builtIn', token: '', domain: '', onlyARecord: builtIn.onlyARecord[0], isReset: true })
  })

  const onClose = () => {
    cancelGeneration()
    if (dnsLogType === 'builtIn') closeBuiltIn()
    else custom.changeDomain()
  }

  // 打开单条数据
  const openDetailsItem = useMemoizedFn(() => {
    if (openDetails.current) {
      for (const item of builtIn.getRecords()) {
        if (item.RemoteAddr === openDetails.current.RemoteAddr && item.Timestamp === openDetails.current.Timestamp) {
          setExpandRows(item.Index !== undefined ? [`${item.Index}`] : [])
          break
        }
      }
      openDetails.current = undefined
    }
  })

  // 同步给菜单里dnslog新的参数
  const sendMenuDnslog = useMemoizedFn((data: SendMenuDnslogProps) => {
    if (data.dnsLogType !== 'builtIn') return
    ipcRenderer.invoke('dnslog-page-change-menu', data)
  })

  const [selectedScript, setSelectedScript] = useState<string>()
  const updateToken = useMemoizedFn(() => {
    // 两种域名互斥，只有最后一次生成请求可以更新页面和菜单。
    const id = ++generationId.current
    setGeneratingType(dnsLogType)
    const DNSMode = selectedMode || ''
    const UseLocal = selectedMode === '内置' ? false : isLocal
    const request =
      dnsLogType === 'builtIn'
        ? ipcRenderer.invoke('RequireDNSLogDomain', { Addr: '', DNSMode, UseLocal })
        : ipcRenderer.invoke('RequireDNSLogDomainByScript', { ScriptName: selectedScript || '' })

    request
      .then((rsp: { Domain: string; Token: string }) => {
        if (id !== generationId.current || !rsp?.Token || !rsp.Domain) return
        if (dnsLogType === 'custom') {
          closeBuiltIn()
          custom.changeDomain(rsp.Token, rsp.Domain, selectedScript)
          return
        }
        custom.changeDomain()
        builtIn.changeDomain(rsp.Token, rsp.Domain)
        sendMenuDnslog({
          dnsLogType: 'builtIn',
          token: rsp.Token,
          domain: rsp.Domain,
          onlyARecord: getOnlyARecord(),
          DNSMode,
          UseLocal,
        })
      })
      .catch((e) => {
        if (id === generationId.current) failed(`error: ${e}`)
      })
      .finally(() => {
        if (id !== generationId.current) return
        setTimeout(() => {
          if (id === generationId.current) setGeneratingType(undefined)
        }, 300)
        if (dnsLogType === 'custom') {
          if (selectedScript) {
            setRemoteValue(DNS_LOG_PAGE_UPDATE_TOKEN_SCRIPT_CACHE, JSON.stringify({ ScriptName: selectedScript }))
          }
          return
        }
        // 用于 MenuDNSLog 生成域名时读取此处数据
        setRemoteValue(
          DNS_LOG_PAGE_UPDATE_TOKEN,
          JSON.stringify({
            type: 'builtIn',
            Addr: '',
            DNSMode,
            UseLocal: DNSMode === '内置' ? false : UseLocal,
          }),
        )
        // 用于缓存历史勾选项
        setRemoteValue(
          DNS_LOG_PAGE_UPDATE_TOKEN_CACHE,
          JSON.stringify({ DNSMode: selectedMode || '', UseLocal: isLocal }),
        )
      })
  })

  const queryDNSLogByToken = (loading = true) => {
    const address = builtIn.getAddress()
    loading && builtIn.setLoading(true)

    ipcRenderer
      .invoke('QueryDNSLogByToken', {
        Token: address.token,
        DNSMode: getSelectedMode() || '',
        UseLocal: getSelectedMode() === '内置' ? false : getIsLocal(),
      })
      .then((rsp: { Events: DNSLogEvent[] }) => {
        if (builtIn.getAddress() !== address) return
        const clearTime = builtIn.clearTimestamp.current
        builtIn.setRecords(
          rsp.Events.filter((i) => {
            // 筛选时间戳之后的记录
            if (clearTime > 0 && +i.Timestamp <= clearTime) {
              return false
            }
            if (getOnlyARecord()) {
              return i.DNSType === 'A'
            }
            return true
          })
            .map((i, index) => {
              return { ...i, Index: index }
            })
            .reverse(),
        )
      })
      .finally(() => {
        if (builtIn.getAddress() !== address) return
        builtIn.setLoading(false)
        if (openDetails.current) openDetailsItem()
      })
  }

  const tokenDomain = `${domain}`

  const [platforms, setPlatforms] = useState<string[]>([])

  const querySupportedDnsLogPlatforms = () => {
    // 调用后端API获取支持的平台
    ipcRenderer
      .invoke('QuerySupportedDnsLogPlatforms', {})
      .then((rsp) => {
        if (rsp && rsp.Platforms) {
          const newArr: string[] = ['内置', ...rsp.Platforms]
          setPlatforms(newArr)
          getRemoteValue(DNS_LOG_PAGE_UPDATE_TOKEN_CACHE).then((data) => {
            if (!data) {
              setSelectedMode(newArr[0])
              sendMenuDnslog({
                dnsLogType,
                token,
                domain,
                onlyARecord,
                DNSMode: newArr[0],
                UseLocal: false,
              })
            } else {
              const obj = JSON.parse(data)
              const { DNSMode, UseLocal } = obj
              setSelectedMode(DNSMode)
              const local = DNSMode === '内置' ? false : UseLocal
              setIsLocal(local)
              sendMenuDnslog({
                dnsLogType,
                token,
                domain,
                onlyARecord,
                DNSMode: DNSMode,
                UseLocal: local,
              })
            }
          })
        }
      })
      .catch((err) => {
        failed(err)
      })
  }

  // 您可以在组件加载时调用此函数
  useEffect(() => {
    querySupportedDnsLogPlatforms()
  }, [])
  const [scriptNamesList, setScriptNamesList] = useState<SelectOptionProps[]>([]) // 代理代表
  useEffect(() => {
    queryYakScriptList(
      'yak',
      (i: YakScript[], total) => {
        if (!total || total == 0) {
          return
        }
        const scriptNames = i.map((item) => ({ label: item.ScriptName, value: item.ScriptName }))
        setScriptNamesList(scriptNames)
        getRemoteValue(DNS_LOG_PAGE_UPDATE_TOKEN_SCRIPT_CACHE).then((data) => {
          if (!data) {
            setSelectedScript(i[0].ScriptName)
          } else {
            const obj = JSON.parse(data)
            const { ScriptName } = obj
            setSelectedScript(ScriptName)
          }
        })
      },
      undefined,
      10,
      undefined,
      undefined,
      undefined,
      undefined,
      ['custom-dnslog-platform'],
    )
  }, [])

  const queryDNSLogTokenByScript = (loading = true) => {
    const address = custom.getAddress()
    loading && custom.setLoading(true)
    ipcRenderer
      .invoke('QueryDNSLogTokenByScript', { Token: address.token, ScriptName: address.scriptName })
      .then((rsp: { Events: DNSLogEvent[] }) => {
        if (custom.getAddress() !== address) return
        const clearTime = custom.clearTimestamp.current
        custom.setRecords(
          rsp.Events.filter((i) => {
            // 筛选时间戳之后的记录
            if (clearTime > 0 && +i.Timestamp <= clearTime) {
              return false
            }
            if (getOnlyARecord()) {
              return i.DNSType === 'A'
            }
            return true
          })
            .map((i, index) => {
              return { ...i, Index: index }
            })
            .reverse(),
        )
      })
      .finally(() => {
        if (custom.getAddress() !== address) return
        custom.setLoading(false)
      })
  }

  useEffect(() => {
    if (!token || !autoQuery) {
      return
    }
    dnsLogType === 'builtIn' ? queryDNSLogByToken() : queryDNSLogTokenByScript()
    const id = setInterval(() => {
      dnsLogType === 'builtIn' ? queryDNSLogByToken(false) : queryDNSLogTokenByScript(false)
    }, 5000)

    return () => {
      clearInterval(id)
    }
  }, [dnsLogType, token, autoQuery])

  const { selectCurDnss, setSelectCurDns } = current
  const detailType = useMemo(
    () => (dnsLogType === 'custom' && selectCurDnss ? getCustomDetailType(selectCurDnss.RawStr) : undefined),
    [dnsLogType, selectCurDnss],
  )
  const { run: onSetCurrentRow, cancel } = useDebounceFn(
    (rowDate: DNSLogEvent | undefined) => {
      setSelectCurDns(rowDate ? { ...rowDate, RawStr: Uint8ArrayToString(rowDate.Raw) } : undefined)
    },
    { wait: 200, leading: true },
  )
  useEffect(() => cancel, [dnsLogType, cancel])

  const ResizeBoxProps = useCreation(() => {
    const p = {
      firstRatio: '50%',
      secondRatio: '50%',
    }
    if (!selectCurDnss) {
      p.firstRatio = '100%'
      p.secondRatio = '0%'
    }
    return {
      ...p,
      secondNodeStyle: {
        display: !selectCurDnss ? 'none' : '',
        padding: !selectCurDnss ? 0 : undefined,
      },
      lineStyle: { display: !selectCurDnss ? 'none' : '' },
    }
  }, [selectCurDnss])

  const manuallyRefresh = useMemoizedFn(() => {
    if (token.length === 0) {
      warn(t('DNSLogPage.generateAvailableDomainFirst'))
      return
    }
    dnsLogType === 'builtIn' ? queryDNSLogByToken() : queryDNSLogTokenByScript()
  })

  const onClickClear = useMemoizedFn(() => {
    setSelectCurDns(undefined)
    const currentTimestamp = Math.floor(Date.now() / 1000)
    clearTimestamp.current = currentTimestamp
    setRecords((pre) => pre.filter(({ Timestamp }) => +Timestamp > currentTimestamp))
  })

  return (
    <YakitResizeBox
      isVer={true}
      firstNode={
        <YakitCard
          className={styles['DNSLogPage-card']}
          headStyle={{
            height: 100,
            minHeight: 100,
            boxSizing: 'content-box',
          }}
          bodyStyle={{ padding: 0, width: '100%', height: 'calc(100% - 100px)' }}
          title={
            <div className={styles['DNSLogPage-card-title']}>
              <Space>
                <div style={{ color: 'var(--Colors-Use-Neutral-Text-1-Title)' }}>{t('DNSLogPage.title')}</div>
                <div style={{ color: 'var(--Colors-Use-Neutral-Text-3-Secondary)' }}>
                  {t('DNSLogPage.subtitle', { edition: getReleaseEditionName() })}
                </div>
              </Space>
              <div
                style={{
                  display: 'flex',
                  gap: 16,
                  paddingTop: 12,
                  borderRadius: 4,
                }}
              >
                <YakitRadioButtons
                  value={dnsLogType}
                  onChange={(e) => setDnsLogType(e.target.value)}
                  buttonStyle="solid"
                  options={[
                    {
                      value: 'builtIn',
                      label: t('DNSLogPage.builtIn'),
                    },
                    {
                      value: 'custom',
                      label: t('DNSLogPage.custom'),
                    },
                  ]}
                />
                {dnsLogType === 'builtIn' && (
                  <Form
                    onSubmitCapture={(e) => {
                      e.preventDefault()
                      updateToken()
                    }}
                    layout="inline"
                    size={'small'}
                  >
                    <Form.Item label={<span>{t('DNSLogPage.builtInDnsLog')}</span>}>
                      <YakitSelect
                        showSearch
                        placeholder={t('YakitSelect.pleaseSelect')}
                        optionFilterProp="children"
                        value={selectedMode}
                        onChange={(value) => {
                          onClose()
                          setSelectedMode(value)
                        }} // 保存选中的值
                        style={{ width: 240 }}
                        size="small"
                      >
                        {platforms.map((item, index) => (
                          <YakitSelect.Option key={index} value={item}>
                            {item}
                          </YakitSelect.Option>
                        ))}
                      </YakitSelect>
                    </Form.Item>
                    {selectedMode !== '内置' && (
                      <Form.Item
                        style={{
                          marginBottom: 0,
                          marginRight: 10, // 添加右侧间隔isLocal
                        }}
                        label={t('DNSLogPage.useLocal')}
                      >
                        <YakitSwitch checked={isLocal} onChange={setIsLocal} />
                      </Form.Item>
                    )}
                    <Divider style={{ top: 6, margin: '0px 16px 0px 0px', height: '1em' }} type={'vertical'} />
                    <Form.Item colon={false} style={{ height: 24 }}>
                      <YakitButton type="primary" htmlType="submit" loading={btnLoading}>
                        {t('DNSLogPage.generateDomain')}
                      </YakitButton>
                    </Form.Item>
                  </Form>
                )}
                {dnsLogType === 'custom' && (
                  <Form
                    layout="inline"
                    onSubmitCapture={(e) => {
                      e.preventDefault()
                      updateToken()
                    }}
                    size={'small'}
                  >
                    <Form.Item label={<span>{t('DNSLogPage.dnslogPlugin')}</span>}>
                      <YakitSelect
                        showSearch
                        options={scriptNamesList}
                        placeholder={t('YakitSelect.pleaseSelect')}
                        size="small"
                        value={selectedScript}
                        onChange={setSelectedScript}
                        maxTagCount={10}
                        style={{ width: 240 }}
                      />
                    </Form.Item>
                    <Divider style={{ top: 6, margin: '0px 16px 0px 0px', height: '1em' }} type={'vertical'} />
                    <Form.Item colon={false} style={{ height: 24 }}>
                      <YakitButton type="primary" htmlType="submit" loading={btnLoading}>
                        {t('DNSLogPage.generateDomain')}
                      </YakitButton>
                    </Form.Item>
                  </Form>
                )}
                {token !== '' && (
                  <YakitButton danger icon={<QuitIcon />} onClick={onClose} style={{ marginLeft: -16 }}>
                    {t('YakitButton.close')}
                  </YakitButton>
                )}
              </div>
              {token !== '' && (
                <Row style={{ marginTop: 5 }} align="bottom" gutter={8}>
                  <Col style={{ fontSize: 12, color: 'var(--Colors-Use-Neutral-Text-1-Title)' }}>
                    {t('DNSLogPage.activeDomain')}
                  </Col>
                  <Col>
                    <YakitTag enableCopy={true} color="blue" copyText={tokenDomain}></YakitTag>
                  </Col>
                </Row>
              )}
            </div>
          }
        >
          <div className={styles['DNSLogPage-card-body']}>
            <TableVirtualResize<DNSLogEvent>
              isRefresh={loading}
              renderTitle={
                <div className={styles['DNSLogPage-table-title']}>
                  <Form size={'small'} layout="inline">
                    <Form.Item
                      style={{
                        marginBottom: 0,
                        marginRight: 10, // 添加右侧间隔
                      }}
                      label={t('DNSLogPage.onlyARecord')}
                    >
                      <YakitSwitch
                        checked={onlyARecord}
                        onChange={(flag) => {
                          setOnlyARecord(flag)
                          sendMenuDnslog({
                            dnsLogType,
                            token,
                            domain,
                            onlyARecord: flag,
                          })
                          if (flag) {
                            setRecords((prev) => {
                              return prev
                                .filter((i) => i.DNSType === 'A')
                                .map((i, index) => {
                                  return { ...i, Index: index }
                                })
                                .reverse()
                            })
                          } else if (token) {
                            manuallyRefresh()
                          }
                        }}
                      />
                    </Form.Item>
                    <Form.Item
                      style={{
                        marginBottom: 0,
                        marginRight: 10, // 添加右侧间隔
                      }}
                      label={t('DNSLogPage.autoRefreshRecords')}
                    >
                      <YakitSwitch
                        aria-label={t('DNSLogPage.autoRefreshRecords')}
                        checked={autoQuery}
                        onChange={(val) => {
                          setAutoQuery(val)
                          setRemoteValue(current.cacheKey, JSON.stringify({ autoQuery: val }))
                        }}
                      />
                    </Form.Item>
                  </Form>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <YakitButton type="outline1" onClick={onClickClear} danger disabled={!records.length}>
                      {t('YakitButton.reset')}
                    </YakitButton>
                    <YakitButton
                      size={'small'}
                      type={'text'}
                      onClick={manuallyRefresh}
                      icon={<ReloadOutlined style={{ position: 'relative', top: 2 }} />}
                    />
                  </div>
                </div>
              }
              renderKey="Index"
              data={records}
              pagination={{
                total: records.length,
                limit: 1,
                page: 20,
                onChange: () => {},
              }}
              loading={loading}
              columns={[
                { title: t('DNSLogPage.domain'), dataKey: 'Domain' },
                { title: t('DNSLogPage.type'), dataKey: 'DNSType' },
                { title: t('DNSLogPage.remoteIP'), dataKey: 'RemoteIP' },
                {
                  title: 'Timestamp',
                  dataKey: 'Timestamp',
                  render: (i: number) => {
                    return <YakitTag color={'blue'}>{formatTimestamp(i)}</YakitTag>
                  },
                },
              ]}
              onSetCurrentRow={onSetCurrentRow}
            />
          </div>
        </YakitCard>
      }
      secondNode={
        <>{selectCurDnss && <YakitEditor key={detailType} type={detailType} readOnly value={selectCurDnss.RawStr} />}</>
      }
      firstMinSize={80}
      secondMinSize={200}
      lineDirection="top"
      {...ResizeBoxProps}
    ></YakitResizeBox>
  )
}
