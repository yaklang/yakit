import { useId, useMemo, useState } from 'react'
import { ExclamationCircleOutlined, InfoCircleOutlined } from '@ant-design/icons'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { YakitRadioButtons } from '@/components/yakitUI/YakitRadioButtons/YakitRadioButtons'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { MITMContentReplacerRule as Rule } from './MITMRuleType'
import { planRuleSync } from './mitmRuleSync'
import styles from './MITMRule.module.scss'

interface RuleSyncModalProps {
  open: boolean
  download: boolean
  source: Rule[]
  target: Rule[]
  loading: boolean
  onCancel: () => void
  onConfirm: (overwrite: boolean) => void
}

export const RuleSyncModal = ({ open, download, source, target, loading, onCancel, onConfirm }: RuleSyncModalProps) => {
  const { t } = useI18nNamespaces(['yakitUi', 'mitm'])
  const modeName = useId()
  const [overwrite, setOverwrite] = useState(false)
  const { rows, counts } = useMemo(() => planRuleSync(source, target, overwrite), [source, target, overwrite])
  const warning = overwrite || counts.conflict > 0

  return (
    <YakitModal
      open={open}
      title={download ? t('MITMRule.download_title') : t('MITMRule.upload_title')}
      width={620}
      centered
      maskClosable={false}
      confirmLoading={loading}
      okText={download ? t('MITMRule.download') : t('MITMRule.confirm_upload')}
      okButtonProps={{ disabled: counts.conflict > 0 || counts.add + counts.update === 0, danger: overwrite }}
      onOk={() => onConfirm(overwrite)}
      onCancel={() => !loading && onCancel()}
    >
      <div className={styles['sync-body']}>
        {download && (
          <div className={styles['sync-mode']}>
            <span>{t('MITMRule.download_mode')}</span>
            <div>
              <YakitRadioButtons
                name={modeName}
                buttonStyle="solid"
                disabled={loading}
                value={overwrite ? 'overwrite' : 'merge'}
                onChange={(event) => setOverwrite(event.target.value === 'overwrite')}
                options={[
                  { label: t('MITMRule.merge'), value: 'merge' },
                  { label: t('MITMRule.overwrite'), value: 'overwrite' },
                ]}
              />
              <div className={styles['sync-help']}>{t('MITMRule.mode_hint')}</div>
            </div>
          </div>
        )}
        <div className={styles['sync-preview']}>
          <strong>{t(download ? 'MITMRule.download_list' : 'MITMRule.upload_list', { count: rows.length })}</strong>
          <div className={styles['sync-rows']}>
            {rows.map(({ rule, action }) => (
              <div className={styles['sync-row']} key={rule.Id}>
                <YakitTag color="main" size="small">
                  {rule.Color ? t(`YakitTable.${rule.Color}`) : t('YakitTable.noColor')}
                </YakitTag>
                <span className={styles['sync-name']} title={rule.Rule}>
                  {rule.VerboseName || rule.Rule}
                </span>
                {!overwrite && <span>{t(`MITMRule.sync_${action}`)}</span>}
              </div>
            ))}
          </div>
          <div className={styles['sync-help']}>
            {overwrite
              ? t('MITMRule.overwrite_summary', { before: target.length, after: source.length })
              : t('MITMRule.sync_summary', counts)}
          </div>
        </div>
        <div className={warning ? styles['sync-warning'] : styles['sync-info']}>
          {warning ? <ExclamationCircleOutlined /> : <InfoCircleOutlined />}
          <div>
            {counts.conflict > 0 && <div>{t('MITMRule.conflict_hint')}</div>}
            {overwrite ? t('MITMRule.overwrite_hint') : t(download ? 'MITMRule.download_hint' : 'MITMRule.upload_hint')}
          </div>
        </div>
      </div>
    </YakitModal>
  )
}
