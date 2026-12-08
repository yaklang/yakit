import type { FC } from 'react'
import { Tooltip } from 'antd'
import classNames from 'classnames'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { AIModelConfig } from './utils'
import { ModelImageInputIcon } from './ModelImageInputIcon'
import styles from './ModelImageInputStatus.module.scss'

const capabilityStatus = (value?: boolean) =>
  value === true ? 'supported' : value === false ? 'unsupported' : 'unknown'

export const ModelImageInputStatus: FC<{
  model?: Pick<AIModelConfig, 'SupportsImageInput' | 'SupportsImageToolCalling'>
  descriptionId?: string
  className?: string
  focusable?: boolean
}> = ({ model, descriptionId, className, focusable }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const inputStatus = capabilityStatus(model?.SupportsImageInput)
  // 图片输入不支持时，带图工具调用同样不可用
  const toolStatus = inputStatus === 'unsupported' ? 'unsupported' : capabilityStatus(model?.SupportsImageToolCalling)
  // 两项都不支持（或待验证）时不展示图标，任一支持即点亮绿色图标
  if (inputStatus !== 'supported' && toolStatus !== 'supported') return null

  const inputLabel = t('ModelVision.readImage')
  const toolLabel = t('ModelVision.imageTools')
  const inputStatusLabel = t(`ModelVision.${inputStatus}`)
  const toolStatusLabel = t(`ModelVision.${toolStatus}`)
  const description = `${inputLabel}: ${inputStatusLabel}; ${toolLabel}: ${toolStatusLabel}`
  // 作为选项内部装饰时，可访问名称由选项的 aria-describedby 提供，避免污染模型名称
  const decorative = !!descriptionId

  return (
    <>
      {descriptionId && (
        <span id={descriptionId} hidden>
          {description}
        </span>
      )}
      <Tooltip
        trigger={['hover', 'focus']}
        destroyOnHidden
        title={
          <dl className={styles.details}>
            <dt>{inputLabel}</dt>
            <dd>{inputStatusLabel}</dd>
            <dt>{toolLabel}</dt>
            <dd>{toolStatusLabel}</dd>
          </dl>
        }
      >
        <span
          className={classNames(styles['image-input-status'], className)}
          role={decorative ? undefined : 'img'}
          aria-hidden={decorative || undefined}
          aria-label={decorative ? undefined : description}
          tabIndex={focusable ? 0 : undefined}
          onClick={focusable ? (event) => event.stopPropagation() : undefined}
        >
          <ModelImageInputIcon className={styles.glyph} />
        </span>
      </Tooltip>
    </>
  )
}
