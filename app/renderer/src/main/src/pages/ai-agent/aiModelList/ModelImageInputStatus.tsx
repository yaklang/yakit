import type { FC } from 'react'
import { Tooltip } from 'antd'
import classNames from 'classnames'
import { PhotographOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { PhotographSolid } from '@yakit-libs/yakit-ui-icons/solid'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { AIModelConfig } from './utils'
import styles from './ModelImageInputStatus.module.scss'

const capabilityStatus = (value?: boolean) =>
  value === true ? 'supported' : value === false ? 'unsupported' : 'unknown'

const inputLabels = {
  supported: 'ModelVision.imageInputSupported',
  unsupported: 'ModelVision.imageInputUnsupported',
  unknown: 'ModelVision.imageInputUnverified',
}

export const ModelImageInputStatus: FC<{
  model?: Pick<AIModelConfig, 'SupportsImageInput' | 'SupportsImageToolCalling'>
  descriptionId?: string
  className?: string
  focusable?: boolean
}> = ({ model, descriptionId, className, focusable }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const inputStatus = capabilityStatus(model?.SupportsImageInput)
  const inputLabel = t(inputLabels[inputStatus])
  const toolStatus = capabilityStatus(inputStatus === 'unsupported' ? false : model?.SupportsImageToolCalling)
  const toolLabel = t('ModelVision.imageTools')
  const toolStatusLabel = t(`ModelVision.${toolStatus}`)
  const Icon = inputStatus === 'supported' ? PhotographSolid : PhotographOutlined

  return (
    <Tooltip
      trigger={['hover', 'focus']}
      destroyOnHidden
      title={
        <dl className={styles.details}>
          <dt>{t('ModelVision.readImage')}</dt>
          <dd>{t(`ModelVision.${inputStatus}`)}</dd>
          <dt>{toolLabel}</dt>
          <dd>{toolStatusLabel}</dd>
        </dl>
      }
    >
      <span
        className={classNames(styles['image-input-status'], className)}
        data-status={inputStatus}
        role="img"
        aria-label={inputLabel}
        aria-description={`${toolLabel} · ${toolStatusLabel}`}
        tabIndex={focusable ? 0 : undefined}
        onClick={focusable ? (event) => event.stopPropagation() : undefined}
      >
        {descriptionId && (
          <span id={descriptionId} hidden>
            {inputLabel}
          </span>
        )}
        <span className={styles.glyph} aria-hidden="true">
          <Icon size={14} color="currentColor" />
        </span>
        {inputStatus === 'unknown' && (
          <span className={styles['question-mark']} aria-hidden="true">
            ?
          </span>
        )}
      </span>
    </Tooltip>
  )
}
