import type { FC } from 'react'
import classNames from 'classnames'
import { Tooltip } from 'antd'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import YakitSolidLoading from '@/components/yakitUI/YakitSolidLoading/YakitSolidLoading'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import {
  formatEffortProbeErrorMessage,
  getReasoningEffortDescription,
  getReasoningEffortLabel,
  type EffortCapability,
  type ReasoningEffortOption,
  type ReasoningEffortView,
} from '@/pages/ai-agent/aiModelList/aiModelForm/reasoningEffort'
import styles from './ReasoningEffortSegmentedControl.module.scss'

export interface ReasoningEffortSegmentedControlProps {
  options: ReasoningEffortOption[]
  value: string
  onChange?: (value: string) => void
  disabled?: boolean
  /** 重新探测期间保留旧选项但禁止交互并降低视觉权重 */
  dimmed?: boolean
  ariaLabelledby?: string
  ariaLabel?: string
}

/** 思考强度分段选择器：单行等宽分段，light / dark 均使用 Yakit 语义色 */
export const ReasoningEffortSegmentedControl: FC<ReasoningEffortSegmentedControlProps> = ({
  options,
  value,
  onChange,
  disabled = false,
  dimmed = false,
  ariaLabelledby,
  ariaLabel,
}) => {
  const { t } = useI18nNamespaces(['configNetwork'])
  const blocked = disabled || dimmed

  return (
    <div
      className={classNames(styles['segmented-track'], dimmed && styles['segmented-track-dimmed'])}
      role="group"
      aria-labelledby={ariaLabelledby}
      aria-label={ariaLabelledby ? undefined : ariaLabel}
      aria-disabled={blocked}
    >
      {options.map((option) => {
        const optionValue = String(option.value)
        const active = value === optionValue
        const optionDisabled = blocked || !!option.disabled
        const label = option.label || getReasoningEffortLabel(t, optionValue)
        const description = getReasoningEffortDescription(t, optionValue)
        return (
          <Tooltip key={optionValue} title={description || undefined} mouseEnterDelay={0.35}>
            <button
              type="button"
              className={classNames(styles['segmented-item'], active && styles['segmented-item-active'])}
              aria-pressed={active}
              disabled={optionDisabled}
              onClick={() => {
                if (optionDisabled || active) return
                onChange?.(optionValue)
              }}
            >
              <span className={styles['segmented-item-label']}>{label}</span>
            </button>
          </Tooltip>
        )
      })}
    </div>
  )
}

export interface ReasoningEffortControlProps {
  view: ReasoningEffortView
  capability: EffortCapability
  probing?: boolean
  /** 全局配置缺少厂商类型或模型名称，尚未触发探测 */
  unconfigured?: boolean
  /** 只读 / 锁定态：未知能力下展示当前档位而非等待探测 */
  readOnly?: boolean
  selectDisabled?: boolean
  retryDisabled?: boolean
  onSelect?: (value: string) => void
  onRetry?: () => void
  ariaLabelledby?: string
  className?: string
}

/** 思考强度统一状态机：分段控件、探测骨架、全部不支持、失败重试与等待状态共用 30px 轨道高度 */
export const ReasoningEffortControl: FC<ReasoningEffortControlProps> = ({
  view,
  capability,
  probing = false,
  unconfigured = false,
  readOnly = false,
  selectDisabled = false,
  retryDisabled = false,
  onSelect,
  onRetry,
  ariaLabelledby,
  className,
}) => {
  const { t } = useI18nNamespaces(['configNetwork'])
  const currentLabel = getReasoningEffortLabel(t, view.value)
  const errorMessage = capability.errorMessage ? formatEffortProbeErrorMessage(capability.errorMessage) : ''

  if (unconfigured) {
    return (
      <div className={classNames(styles['control'], className)}>
        <div className={styles['status-bar']} role="status">
          <span className={styles['status-text']}>{t('ConfigNetworkPage.effortSelectModelFirst')}</span>
        </div>
      </div>
    )
  }

  if (probing && view.options.length === 0) {
    return (
      <div className={classNames(styles['control'], className)}>
        <div className={styles['probing-bar']} role="status" aria-label={t('ConfigNetworkPage.reasoningEffortProbing')}>
          <span className={styles['probing-shimmer']} aria-hidden="true" />
          <YakitSolidLoading inline size={12} />
          <span className={styles['status-text']}>{t('ConfigNetworkPage.reasoningEffortProbing')}</span>
        </div>
      </div>
    )
  }

  if (!probing && capability.status === 'probed' && view.allUnsupported) {
    return (
      <div className={classNames(styles['control'], className)}>
        <div className={styles['status-bar']} role="status">
          <span className={styles['status-text']}>{t('ConfigNetworkPage.effortUnsupportedAll')}</span>
        </div>
      </div>
    )
  }

  if (!probing && capability.status === 'failed' && view.options.length === 0) {
    return (
      <div className={classNames(styles['control'], className)}>
        <div className={classNames(styles['status-bar'], styles['status-bar-error'])} role="status">
          <Tooltip title={errorMessage || undefined}>
            <span className={styles['status-text']}>{t('ConfigNetworkPage.effortProbeFailed')}</span>
          </Tooltip>
          {view.value !== 'no-set' && (
            <span className={styles['current-effort']}>
              {t('ConfigNetworkPage.effortCurrentValue', { effort: currentLabel })}
            </span>
          )}
          {onRetry && (
            <YakitButton
              className={styles['retry-button']}
              type="text2"
              size="small"
              disabled={retryDisabled}
              onClick={onRetry}
            >
              {t('ConfigNetworkPage.effortRetryProbe')}
            </YakitButton>
          )}
        </div>
      </div>
    )
  }

  if (!probing && capability.status === 'unknown' && view.options.length === 0) {
    return (
      <div className={classNames(styles['control'], className)}>
        <div className={styles['status-bar']} role="status">
          <span className={styles['status-text']}>
            {readOnly
              ? t('ConfigNetworkPage.effortCurrentValue', { effort: currentLabel })
              : t('ConfigNetworkPage.effortPendingProbe')}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className={classNames(styles['control'], className)}>
      <ReasoningEffortSegmentedControl
        options={view.options}
        value={view.value}
        disabled={selectDisabled || probing}
        dimmed={probing}
        ariaLabelledby={ariaLabelledby}
        ariaLabel={t('ConfigNetworkPage.effortLabel')}
        onChange={onSelect}
      />
      {view.adjusted && !view.allUnsupported && (
        <div className={styles['hint']} role="status">
          {t('ConfigNetworkPage.effortAdjusted', { effort: currentLabel })}
        </div>
      )}
    </div>
  )
}
