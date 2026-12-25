import React, { type ForwardedRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import classNames from 'classnames'
import styles from './MITMServerStartForm.module.scss'
import type { ClientCertificate } from './MITMServerStartForm'
import { useMemoizedFn } from 'ahooks'
import { StringToUint8Array, Uint8ArrayToString } from '@/utils/str'
import { saveABSFileToOpen } from '@/utils/openWebsite'
import { yakitFailed } from '@/utils/notification'
import { YakitDrawer } from '@/components/yakitUI/YakitDrawer/YakitDrawer'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { Divider, Form, Modal } from 'antd'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitCheckbox } from '@/components/yakitUI/YakitCheckbox/YakitCheckbox'
import { ExclamationCircleOutlined } from '@ant-design/icons'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import { YakitAutoComplete } from '@/components/yakitUI/YakitAutoComplete/YakitAutoComplete'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { inputHTTPFuzzerHostConfigItem } from '@/pages/fuzzer/HTTPFuzzerHosts'
import { YakitRoute } from '@/enums/yakitRoute'
import emiter from '@/utils/eventBus/eventBus'
import { YakitInputNumber } from '@/components/yakitUI/YakitInputNumber/YakitInputNumber'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { cloneDeep, isEqual } from 'lodash'
import {
  type AdvancedConfigurationFromValue,
  createDefaultAdvancedConfig,
  loadAdvancedConfig,
  saveAdvancedConfig,
} from '../MITMAdvancedConfig'
import type { KVPair } from '@/models/kv'

import { ExportOutlined, PlusCircleOutlined, TrashOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { XSolid } from '@yakit-libs/yakit-ui-icons/solid'

const MITMAddTLS = React.lazy(() => import('./MITMAddTLS'))
const MITMFiltersModal = React.lazy(() => import('./MITMFiltersModal'))
const MITMCertificateDownloadModal = React.lazy(() => import('./MITMCertificateDownloadModal'))

const { ipcRenderer } = window.require('electron')

export interface MITMFormAdvancedConfigurationRef {
  getValue: () => AdvancedConfigurationFromValue
}

interface MITMFormAdvancedConfigurationProps {
  ref?: ForwardedRef<MITMFormAdvancedConfigurationRef>
  visible: boolean
  setVisible: (b: boolean) => void
  onSave: (v: AdvancedConfigurationFromValue) => void
  enableGMTLS: boolean
  supportsEMudhra: boolean
  supportsBoringFail?: boolean
}
const MITMFormAdvancedConfiguration: React.FC<MITMFormAdvancedConfigurationProps> = React.memo(
  React.forwardRef((props, ref) => {
    const { visible, setVisible, onSave, enableGMTLS, supportsEMudhra, supportsBoringFail } = props
    const { t, i18n } = useI18nNamespaces(['webFuzzer', 'mitm', 'yakitUi'])
    const [certs, setCerts] = useState<ClientCertificate[]>([])

    // 保存初始默认值
    const defFieldsRef = useRef<AdvancedConfigurationFromValue>(cloneDeep(createDefaultAdvancedConfig()))
    const [etcHosts, setEtcHosts] = useState<KVPair[]>([])
    const [certificateFormVisible, setCertificateFormVisible] = useState<boolean>(false)
    const [filtersVisible, setFiltersVisible] = useState<boolean>(false)

    const [downloadVisible, setDownloadVisible] = useState<boolean>(false)
    const [form] = Form.useForm()
    const enableProxyAuth = Form.useWatch<boolean>('enableProxyAuth', form)
    const overwriteSNI = Form.useWatch('OverwriteSNI', form)
    const tableRef = useRef<HTMLDivElement>(null)

    const getValue = useMemoizedFn(() => {
      const v = form.getFieldsValue()
      const value = {
        ...defFieldsRef.current,
        ...v,
        certs,
        etcHosts,
      }
      value.ExtraPorts = v.ExtraPorts || defFieldsRef.current.ExtraPorts
      value.proxyUsername = value.enableProxyAuth ? value.proxyUsername || '' : ''
      value.proxyPassword = value.enableProxyAuth ? value.proxyPassword || '' : ''
      value.SNI = value.OverwriteSNI ? value.SNI || '' : ''
      value.SNIMapping = value.SNIMapping || defFieldsRef.current.SNIMapping

      return value
    })

    useImperativeHandle(
      ref,
      () => ({
        getValue,
      }),
      [getValue],
    )

    useEffect(() => {
      defFieldsRef.current = cloneDeep(createDefaultAdvancedConfig())
      loadAdvancedConfig().then((value) => {
        defFieldsRef.current = value
        setCerts(value.certs || [])
        setEtcHosts(value.etcHosts || [])
        form.setFieldsValue(value)
      })
    }, [visible])
    /**
     * @description 单个导出证书
     */
    const onExportCerts = useMemoizedFn((item: ClientCertificate) => {
      const exportData = {
        ...item,
        CrtPem: Uint8ArrayToString(item.CrtPem),
        KeyPem: Uint8ArrayToString(item.KeyPem),
        CaCertificates:
          item.CaCertificates && item.CaCertificates.length > 0 ? Uint8ArrayToString(item.CaCertificates[0]) : '',
      }
      saveABSFileToOpen(`${item.CerName}-证书.json`, JSON.stringify(exportData))
    })
    /**
     * @description 批量导出证书
     */
    const onBatchExportCerts = useMemoizedFn(() => {
      const newCerts = certs.map((item) => ({
        ...item,
        CrtPem: Uint8ArrayToString(item.CrtPem),
        KeyPem: Uint8ArrayToString(item.KeyPem),
        CaCertificates:
          item.CaCertificates && item.CaCertificates.length > 0 ? Uint8ArrayToString(item.CaCertificates[0]) : '',
      }))
      saveABSFileToOpen(`TLS-证书.json`, JSON.stringify(newCerts))
    })
    const onImportCerts = useMemoizedFn((file: any) => {
      ipcRenderer.invoke('fetch-file-content', file.path).then((value) => {
        try {
          const values = JSON.parse(value)
          const certList: ClientCertificate[] = []
          for (let index = 0; index < values.length; index++) {
            const item = values[index]
            if (!item.CrtPem) {
              yakitFailed(t('MITMFormAdvancedConfiguration.client_certificate_pem_error'))
              break
            }
            if (!item.KeyPem) {
              yakitFailed(t('MITMFormAdvancedConfiguration.client_private_key_pem_error'))
              break
            }
            const newItem: ClientCertificate = {
              CerName: item.CerName || `证书${index}`,
              CrtPem: StringToUint8Array(item.CrtPem),
              KeyPem: StringToUint8Array(item.KeyPem),
              CaCertificates:
                item.CaCertificates && item.CaCertificates.length > 0 ? [StringToUint8Array(item.CaCertificates)] : [],
            }
            certList.push(newItem)
          }

          setCerts(certList)
        } catch (error) {
          yakitFailed(t('MITMFormAdvancedConfiguration.data_format_error'))
        }
      })
    })
    /**
     * @description 保存高级配置
     */
    const onSaveSetting = useMemoizedFn(() => {
      form.validateFields().then((formValue) => {
        const params: AdvancedConfigurationFromValue = {
          ...formValue,
          certs,
          etcHosts,
          SNIMapping: formValue.SNIMapping || defFieldsRef.current.SNIMapping,
        }
        saveAdvancedConfig(params)
        onSave(params)
      })
    })
    const onClose = useMemoizedFn((jumpPage?: boolean) => {
      const formValue = form.getFieldsValue()
      const oldValue: AdvancedConfigurationFromValue = { ...defFieldsRef.current }
      if (enableGMTLS) {
        oldValue.preferGMTLS = defFieldsRef.current.preferGMTLS
        oldValue.onlyEnableGMTLS = defFieldsRef.current.onlyEnableGMTLS
      }
      const newValue = {
        certs,
        ...formValue,
        proxyUsername: formValue.proxyUsername || '',
        proxyPassword: formValue.proxyPassword || '',
        etcHosts,
        SNI: formValue.OverwriteSNI ? formValue.SNI : '',
      }
      if (!isEqual(oldValue, newValue)) {
        Modal.confirm({
          title: t('YakitModal.friendlyReminder'),
          icon: <ExclamationCircleOutlined />,
          content: t('MITMFormAdvancedConfiguration.saveAndCloseConfirm'),
          okText: t('YakitButton.save'),
          cancelText: t('YakitButton.doNotSave'),
          closable: true,
          closeIcon: (
            <div
              onClick={(e) => {
                e.stopPropagation()
                Modal.destroyAll()
              }}
              className="modal-remove-icon"
            >
              <XSolid size={12} />
            </div>
          ),
          onOk: () => {
            onSaveSetting()
            jumpPage &&
              emiter.emit(
                'openPage',
                JSON.stringify({ route: YakitRoute.Settings, params: { anchor: 'global-config' } }),
              )
          },
          onCancel: () => {
            setVisible(false)
            jumpPage &&
              emiter.emit(
                'openPage',
                JSON.stringify({ route: YakitRoute.Settings, params: { anchor: 'global-config' } }),
              )
          },
          cancelButtonProps: { size: 'small', className: 'modal-cancel-button' },
          okButtonProps: { size: 'small', className: 'modal-ok-button' },
        })
      } else {
        setVisible(false)
        jumpPage &&
          emiter.emit('openPage', JSON.stringify({ route: YakitRoute.Settings, params: { anchor: 'global-config' } }))
      }
    })

    return (
      <YakitDrawer
        rootClassName={styles['advanced-configuration-drawer']}
        open={visible}
        onClose={() => onClose()}
        width="max(700px, 40%)"
        title={
          <div className={styles['advanced-configuration-drawer-title']}>
            <div className={styles['advanced-configuration-drawer-title-text']}>
              {t('MITMFormAdvancedConfiguration.advancedConfig')}
            </div>
            <div className={styles['advanced-configuration-drawer-title-btns']}>
              <YakitButton
                type="outline2"
                onClick={() => {
                  setVisible(false)
                }}
              >
                {t('YakitButton.cancel')}
              </YakitButton>
              <YakitButton type="primary" onClick={() => onSaveSetting()}>
                {t('YakitButton.save')}
              </YakitButton>
            </div>
          </div>
        }
        maskClosable={false}
      >
        <Form labelCol={{ span: 8 }} wrapperCol={{ span: 16 }} form={form}>
          <Form.Item
            label={t('MITMFormAdvancedConfiguration.dnsServer')}
            name="dnsServers"
            tooltip={t('MITMFormAdvancedConfiguration.specifyDnsServer')}
            initialValue={['8.8.8.8', '114.114.114.114']}
          >
            <YakitSelect
              options={['8.8.8.8', '8.8.4.4', '1.1.1.1', '1.0.0.1'].map((i) => {
                return { value: i, label: i }
              })}
              allowClear
              mode="tags"
              placeholder={t('MITMFormAdvancedConfiguration.dnsExample')}
            />
          </Form.Item>
          <Form.Item label={t('MITMFormAdvancedConfiguration.hostsConfig')} name="etcHosts">
            <div>
              <div className={styles['etcHosts-btns']}>
                <YakitButton
                  onClick={() => {
                    inputHTTPFuzzerHostConfigItem(
                      (obj) => {
                        setEtcHosts([...etcHosts.filter((i) => i.Key !== obj.Key), obj])
                      },
                      // 批量添加
                      (items) => {
                        const newKeys = items.map(({ Key }) => Key)
                        const newEtcHosts = [...etcHosts.filter(({ Key }) => !newKeys.includes(Key)), ...items]
                        setEtcHosts(newEtcHosts)
                      },
                    )
                  }}
                >
                  {t('MITMFormAdvancedConfiguration.addHostsMapping')}
                </YakitButton>
                {!!etcHosts.length && (
                  <YakitButton type="text" danger onClick={() => setEtcHosts([])}>
                    {t('YakitButton.reset')}
                  </YakitButton>
                )}
              </div>
              <div className={classNames({ [styles['etcHosts-config']]: !!etcHosts.length })}>
                {etcHosts.map((i, n) => (
                  <YakitTag
                    closable={true}
                    onClose={() => {
                      setEtcHosts(etcHosts.filter((j) => j.Key !== i.Key))
                    }}
                    key={`${i.Key}-${n}`}
                  >
                    {`${i.Key} => ${i.Value}`}
                  </YakitTag>
                ))}
              </div>
            </div>
          </Form.Item>
          <Form.Item
            label={t('AdvancedConfiguration.hosts_mapping_priority')}
            name="EnableHostsMappingBeforeDownstreamProxy"
            valuePropName="checked"
            tooltip={t('AdvancedConfiguration.hosts_mapping_priority_help')}
          >
            <YakitSwitch />
          </Form.Item>
          <Form.Item
            label={t('HttpQueryAdvancedConfig.disable_system_proxy')}
            name="DisableSystemProxy"
            valuePropName="checked"
          >
            <YakitSwitch />
          </Form.Item>
          {enableGMTLS && (
            <>
              <Form.Item
                label={t('MITMFormAdvancedConfiguration.gmTLSFirst')}
                name="preferGMTLS"
                tooltip={t('MITMFormAdvancedConfiguration.gmTLSFirstHelp')}
                valuePropName="checked"
              >
                <YakitSwitch />
              </Form.Item>
              <Form.Item
                label={t('MITMFormAdvancedConfiguration.gmTLSOnly')}
                name="onlyEnableGMTLS"
                tooltip={t('MITMFormAdvancedConfiguration.gmTLSOnlyHelp')}
                valuePropName="checked"
              >
                <YakitSwitch />
              </Form.Item>
            </>
          )}
          <Form.Item
            label={t('MITMFormAdvancedConfiguration.useEMudhra')}
            hidden={!supportsEMudhra}
            name="UseEMudhra"
            tooltip={t('MITMFormAdvancedConfiguration.useEMudhraHelp')}
            valuePropName="checked"
          >
            <YakitSwitch />
          </Form.Item>
          <Form.Item
            label={t('MITMFormAdvancedConfiguration.boringFail')}
            hidden={!supportsBoringFail}
            name="BoringFail"
            tooltip={t('MITMFormAdvancedConfiguration.boringFailHelp')}
            valuePropName="checked"
          >
            <YakitSwitch />
          </Form.Item>
          <Form.Item
            label={t('MITMFormAdvancedConfiguration.proxyAuth')}
            name="enableProxyAuth"
            tooltip={t('MITMFormAdvancedConfiguration.proxyAuthHelp')}
            valuePropName="checked"
          >
            <YakitSwitch />
          </Form.Item>
          {enableProxyAuth && (
            <>
              <Form.Item
                label={t('MITMFormAdvancedConfiguration.proxyAuthUsername')}
                rules={[{ required: enableProxyAuth, message: t('YakitForm.requiredField') }]}
                name="proxyUsername"
              >
                <YakitAutoComplete
                  options={[{ label: 'admin', value: 'admin' }]}
                  placeholder={t('YakitInput.please_enter')}
                />
              </Form.Item>
              <Form.Item
                label={t('MITMFormAdvancedConfiguration.proxyAuthPassword')}
                rules={[{ required: enableProxyAuth, message: t('YakitForm.requiredField') }]}
                name="proxyPassword"
              >
                <YakitInput placeholder={t('YakitInput.please_enter')} />
              </Form.Item>
            </>
          )}
          <Form.Item
            label={t('MITMFormAdvancedConfiguration.extraPort')}
            name="ExtraPorts"
            rules={[
              {
                validator: async (_, value) => {
                  // 允许空值
                  if (!value) {
                    return Promise.resolve()
                  }

                  // 统一转为数组处理（单个字符串也会转为数组）
                  const portList = Array.isArray(value) ? value : [value]

                  // 端口号正则（1-65535）
                  const portRegex = /^(?:[1-9]\d{0,3}|[1-5]\d{4}|6[0-4]\d{3}|65[0-4]\d{2}|655[0-2]\d|6553[0-5])$/

                  for (const port of portList) {
                    const strPort = String(port).trim()
                    if (!portRegex.test(strPort)) {
                      throw new Error(t('MITMFormAdvancedConfiguration.please_enter_a_valid_port_number_165535'))
                    }
                  }

                  return Promise.resolve()
                },
              },
            ]}
            style={{ alignItems: 'center' }}
          >
            <YakitSelect mode="tags"></YakitSelect>
          </Form.Item>
          <Form.Item
            label={t('MITMFormAdvancedConfiguration.filterWebsocket')}
            name="filterWebsocket"
            valuePropName="checked"
          >
            <YakitSwitch />
          </Form.Item>
          <Form.Item
            label={t('MITMFormAdvancedConfiguration.disableInitPage')}
            name="disableCACertPage"
            valuePropName="checked"
            tooltip={t('MITMFormAdvancedConfiguration.disableInitPageHelp')}
          >
            <YakitSwitch />
          </Form.Item>
          <Form.Item
            label={t('MITMFormAdvancedConfiguration.enableWebsocketCompression')}
            name="DisableWebsocketCompression"
            valuePropName="checked"
          >
            <YakitSwitch />
          </Form.Item>
          <Form.Item
            label={t('MITMFormAdvancedConfiguration.pluginConcurrency')}
            name="PluginConcurrency"
            style={{ alignItems: 'center' }}
            initialValue={20}
          >
            <YakitInputNumber type="horizontal" min={1} />
          </Form.Item>
          <Form.Item
            label={t('AdvancedConfiguration.sni_config')}
            tooltip={t('AdvancedConfiguration.SNI_extra')}
            className={styles['sni-rules']}
          >
            <Form.List name="SNIMapping">
              {(fields, { add, remove }) => (
                <>
                  <div className={styles['sni-rules-header']}>
                    <YakitButton
                      type="text"
                      icon={<PlusCircleOutlined size={16} />}
                      style={{ paddingLeft: 0 }}
                      onClick={() => {
                        const snimapping = form.getFieldValue('SNIMapping') || []
                        if (snimapping.length > 0) {
                          const { Key, Value } = snimapping[snimapping.length - 1]
                          if (!Key && !Value) {
                            yakitFailed(t('MITMFormAdvancedConfiguration.setBeforeAdd'))
                            return
                          }
                        }
                        add({ Key: '', Value: '' })
                        setTimeout(() => {
                          if (tableRef.current) {
                            tableRef.current.scrollTop = tableRef.current.scrollHeight
                          }
                        }, 100)
                      }}
                    >
                      {t('YakitButton.add')}
                    </YakitButton>
                    <Divider type="vertical" style={{ margin: 0 }} />
                    <YakitButton
                      type="text"
                      danger
                      onClick={() => {
                        form.setFieldsValue({ SNIMapping: [{ Key: '', Value: '' }] })
                      }}
                    >
                      {t('YakitButton.reset')}
                    </YakitButton>
                  </div>
                  <div ref={tableRef} className={styles['sni-rules-table']}>
                    <div className={styles['table-header']}>
                      <div className={styles['header-cell']}>{t('AdvancedConfiguration.host_rules')}</div>
                      <div className={styles['header-cell']}>{t('AdvancedConfiguration.SNI_value')}</div>
                    </div>
                    {fields.map((field) => (
                      <div key={field.key} className={styles['table-row']}>
                        <div className={styles['table-cell']}>
                          <Form.Item {...field} name={[field.name, 'Key']} style={{ marginBottom: 0 }}>
                            <YakitInput placeholder="*.example.com" size="small" style={{ width: '100%' }} />
                          </Form.Item>
                        </div>
                        <div className={styles['table-cell']}>
                          <Form.Item {...field} name={[field.name, 'Value']} style={{ marginBottom: 0, flex: 1 }}>
                            <YakitInput
                              placeholder={`[${t('AdvancedConfiguration.SNI_extra')}]`}
                              size="small"
                              style={{ width: '100%' }}
                            />
                          </Form.Item>
                          <YakitButton
                            type="text"
                            icon={<TrashOutlined size={16} />}
                            onClick={() => remove(field.name)}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </Form.List>
            <div className={styles['sni-force-row']}>
              <Form.Item name="OverwriteSNI" valuePropName="checked" style={{ marginBottom: 0 }}>
                <YakitCheckbox>{t('AdvancedConfiguration.mandatory_SNI')}</YakitCheckbox>
              </Form.Item>
              {overwriteSNI && (
                <Form.Item name="SNI" style={{ marginBottom: 0 }}>
                  <YakitInput size="small" placeholder="[cdn.cloudflare.com]" className={styles['sni-input']} />
                </Form.Item>
              )}
            </div>
          </Form.Item>
          <Form.Item
            label={t('MITMFormAdvancedConfiguration.clientTlsImport')}
            tooltip={t('MITMFormAdvancedConfiguration.mtlsHelp')}
            className={styles['advanced-configuration-drawer-TLS']}
          >
            <div className={styles['drawer-TLS-item']}>
              <YakitButton
                type="text"
                icon={<PlusCircleOutlined size={16} />}
                onClick={() => {
                  onClose(true)
                  // setCertificateFormVisible(true)
                }}
                style={{ paddingLeft: 0 }}
              >
                {t('YakitButton.add')}
              </YakitButton>
              {/* <div className={styles["drawer-TLS-btns"]}>
                                <YakitButton
                                    type='text'
                                    colors={certs.length > 0 ? "danger" : undefined}
                                    disabled={certs.length === 0}
                                    onClick={() => setCerts([])}
                                >
                                    清除
                                </YakitButton>
                                <Divider type='vertical' style={{margin: "0 4px"}} />
                                <Upload
                                    multiple={false}
                                    maxCount={1}
                                    showUploadList={false}
                                    beforeUpload={(f: any) => onImportCerts(f)}
                                >
                                    <YakitButton type='text' icon={<SaveIcon />}>
                                        导入配置
                                    </YakitButton>
                                </Upload>

                                <Divider type='vertical' style={{margin: "0 4px"}} />
                                <YakitButton
                                    type='text'
                                    icon={<ExportIcon />}
                                    disabled={certs.length === 0}
                                    onClick={() => onBatchExportCerts()}
                                >
                                    导出配置
                                </YakitButton>
                            </div> */}
            </div>
            <div className={styles['drawer-TLS-certs']}>
              {certs.map((item) => (
                <div className={styles['drawer-TLS-certs-item']}>
                  <div className={classNames(styles['drawer-TLS-certs-item-name'], 'content-ellipsis')}>
                    {item.CerName}
                  </div>
                  <div className={styles['drawer-TLS-certs-item-operate']}>
                    <TrashOutlined
                      size={16}
                      className={styles['trash-icon']}
                      onClick={() => {
                        setCerts(certs.filter((ele) => ele.CerName !== item.CerName))
                      }}
                    />
                    <Divider type="vertical" style={{ margin: '0 8px' }} />
                    <ExportOutlined size={16} className={styles['export-icon']} onClick={() => onExportCerts(item)} />
                  </div>
                </div>
              ))}
            </div>
            <Divider dashed style={{ margin: '16px 0' }} />
            <div>
              <YakitButton type="text" style={{ paddingLeft: 0 }} onClick={() => setFiltersVisible(true)}>
                {t('MITMFormAdvancedConfiguration.filters')}
              </YakitButton>
              <Divider type="vertical" style={{ margin: '0 4px' }} />
              <YakitButton type="text" onClick={() => setDownloadVisible(true)}>
                {t('MITMFormAdvancedConfiguration.certificateDownload')}
              </YakitButton>
            </div>
          </Form.Item>
        </Form>
        <React.Suspense fallback={<div>loading...</div>}>
          <MITMAddTLS
            visible={certificateFormVisible}
            setVisible={setCertificateFormVisible}
            certs={certs}
            setCerts={setCerts}
          />
          <MITMFiltersModal
            filterType="filter"
            visible={filtersVisible}
            setVisible={setFiltersVisible}
            isStartMITM={false}
          />
          <MITMCertificateDownloadModal visible={downloadVisible} setVisible={setDownloadVisible} />
        </React.Suspense>
      </YakitDrawer>
    )
  }),
)

export default MITMFormAdvancedConfiguration
