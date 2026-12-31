import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import { failed, info } from '@/utils/notification'
import { saveABSFileToOpen } from '@/utils/openWebsite'
import { Spin } from 'antd'
import type React from 'react'
import { useEffect, useState } from 'react'
import type { MITMRuleExportProps, MITMRuleImportProps } from './MITMRuleConfigureType'
import styles from './MITMRuleConfigure.module.scss'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { useMemoizedFn } from 'ahooks'
import defaultConfig from './yakitMitmReplacerRulesConfig.json'
import { YakitEditor } from '@/components/yakitUI/YakitEditor/YakitEditor'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { JSONParseLog } from '@/utils/tool'
import { exportCloudRules, importCloudRules } from './cloudRuleConfig'

const { ipcRenderer } = window.require('electron')

export const MITMRuleExport: React.FC<MITMRuleExportProps> = (props) => {
  const { visible, setVisible, cloudRules } = props
  const { t } = useI18nNamespaces(['yakitUi', 'mitm'])
  const [value, setValue] = useState<Uint8Array>(new Uint8Array())
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    if (cloudRules) {
      setValue(Buffer.from(exportCloudRules(cloudRules)))
      setLoading(false)
      return
    }
    ipcRenderer
      .invoke('ExportMITMReplacerRules', {})
      .then((r: { JsonRaw: Uint8Array }) => {
        setValue(r.JsonRaw)
      })
      .catch((e) => {
        failed(t('YakitNotification.exportFailed', { error: e + '' }))
      })
      .finally(() => setTimeout(() => setLoading(false), 300))
  }, [visible, cloudRules])
  return (
    <YakitModal
      title={t('RuleExportAndImportButton.export_configuration_json')}
      open={visible}
      onCancel={() => setVisible(false)}
      okText={t('YakitButton.save_as')}
      width={960}
      closable={true}
      onOk={() => {
        saveABSFileToOpen(cloudRules ? 'yakit-mitm-cloud-rules.json' : 'yakit-mitm-replacer-rules-config.json', value)
      }}
      bodyStyle={{ padding: 0 }}
    >
      <Spin spinning={loading}>
        <div style={{ height: 466 }}>
          <YakitEditor type={'json'} value={Buffer.from(value).toString('utf8')} readOnly={true} />
        </div>
      </Spin>
    </YakitModal>
  )
}

export const MITMRuleImport: React.FC<MITMRuleImportProps> = (props) => {
  const { visible, setVisible, onOk, isUseDefRules, cloud, disabled } = props
  const { t } = useI18nNamespaces(['yakitUi', 'mitm'])
  const [params, setParams] = useState<{ JsonRaw: Uint8Array; ReplaceAll: boolean }>({
    JsonRaw: new Uint8Array(),
    ReplaceAll: false,
  })
  useEffect(() => {
    if (isUseDefRules) onUseDefaultConfig()
  }, [isUseDefRules])
  const [loading, setLoading] = useState(false)
  const onImport = useMemoizedFn(async () => {
    if (disabled) return
    const json = Buffer.from(params.JsonRaw).toString('utf8').trim()
    if (!json) {
      failed(t('MITMRuleImport.please_enter_data'))
      return
    }
    try {
      if (cloud) {
        const rules = importCloudRules(JSON.parse(json), params.ReplaceAll ? [] : cloud.rules)
        if (!rules) return failed(t('YakitNotification.importFailedNoError'))
        cloud.onImport(rules)
        setVisible(false)
      } else {
        const rules = JSONParseLog(json, { page: 'MITMRuleConfigure', fun: 'onImport' }).map((item, index) => ({
          ...item,
          Index: index + 1,
        }))
        await ipcRenderer.invoke('ImportMITMReplacerRules', { ...params, JsonRaw: Buffer.from(JSON.stringify(rules)) })
        if (onOk) onOk()
        else setVisible(false)
      }
      info(t('YakitNotification.imported'))
    } catch (error) {
      failed(t('YakitNotification.importFailed', { error: error + '' }))
    }
  })
  const onUseDefaultConfig = useMemoizedFn(() => {
    const value = Buffer.from(JSON.stringify(defaultConfig.map((item) => ({ ...item, NoReplace: true }))))
    setLoading(true)
    setParams({ ReplaceAll: false, JsonRaw: value })
    setTimeout(() => setLoading(false), 300)
  })
  return (
    <YakitModal
      title={t('MITMRuleImport.import_from_json')}
      subTitle={
        <div className={styles['modal-subTitle']}>
          <span>{t('MITMRuleImport.copy_json_into_box_tip')}</span>
          <YakitButton type="text" onClick={() => onUseDefaultConfig()}>
            {t('MITMRuleImport.use_default_configuration')}
          </YakitButton>
        </div>
      }
      open={visible}
      onCancel={() => setVisible(false)}
      okText={t('YakitButton.import')}
      okButtonProps={{ disabled }}
      width={960}
      closable={true}
      onOk={() => onImport()}
      footerExtra={
        <div className={styles['modal-footer-extra']}>
          <span className={styles['modal-footer-extra-text']}>{t('MITMRuleImport.overwrite_existing_rules')}</span>
          <YakitSwitch onChange={(ReplaceAll) => setParams({ ...params, ReplaceAll })} checked={params.ReplaceAll} />
        </div>
      }
      bodyStyle={{ padding: 0 }}
    >
      <Spin spinning={loading}>
        <div style={{ height: 466 }}>
          <YakitEditor
            type={'json'}
            value={Buffer.from(params.JsonRaw).toString('utf8')}
            setValue={(e) => {
              setParams({ ...params, JsonRaw: Buffer.from(e) })
            }}
          />
        </div>
      </Spin>
    </YakitModal>
  )
}
