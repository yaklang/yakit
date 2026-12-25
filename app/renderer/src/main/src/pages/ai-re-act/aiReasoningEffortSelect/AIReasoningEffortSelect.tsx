import type { FC } from 'react'
import { useId, useRef } from 'react'
import type { AIReasoningEffortSelectProps } from './type'
import { ExclamationOutlined, InformationCircleOutlined, RefreshOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import classNames from 'classnames'
import { Tooltip } from 'antd'
import {
  capabilityFromPersistedEfforts,
  effortCapabilityFromResponse,
  effortProbeErrorsFromCapability,
  formatEffortProbeErrorMessage,
  getReasoningEffortLabel,
  mergeEffortCapability,
  resolveReasoningEffortView,
} from '@/pages/ai-agent/aiModelList/aiModelForm/reasoningEffort'
import { useReasoningEffortProbe } from '@/pages/ai-agent/aiModelList/aiModelForm/useReasoningEffortProbe'
import { providerToListAiModelConfig } from '@/pages/ai-agent/aiModelList/aiModelForm/providerConfig'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { ReasoningEffortControl } from './ReasoningEffortSegmentedControl'
import styles from './AIReasoningEffortSelect.module.scss'

export const AIReasoningEffortSelect: FC<AIReasoningEffortSelectProps> = ({
  className,
  model,
  disabled: disabledProp,
  probing,
  probeResponse,
  capability: capabilityProp,
  onRefresh,
  onChange,
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'configNetwork'])
  const titleId = useId()
  const externallyControlled = capabilityProp !== undefined || probeResponse !== undefined || onRefresh !== undefined
  const internalProbeRef = useRef<() => void>(() => undefined)
  const modelKey =
    !externallyControlled && model?.ModelName && model.Provider?.Type
      ? JSON.stringify([model.ProviderId, providerToListAiModelConfig(model.Provider), model.ModelName])
      : undefined
  const internalProbe = useReasoningEffortProbe({
    modelKey,
    request: modelKey && model?.Provider && model.ModelName ? { Config: model.Provider, Model: model.ModelName } : null,
    enabled: !externallyControlled && !!modelKey,
    onCacheMiss: () => internalProbeRef.current(),
  })
  internalProbeRef.current = internalProbe.probe
  const persistedCapability = capabilityFromPersistedEfforts(model?.EffortProbed, model?.ProbedExtendedEfforts)
  const resolvedCapability = capabilityProp
    ? capabilityProp
    : probeResponse
      ? mergeEffortCapability(persistedCapability, effortCapabilityFromResponse(probeResponse))
      : internalProbe.capability
        ? mergeEffortCapability(persistedCapability, internalProbe.capability)
        : (persistedCapability ?? ({ status: 'unknown' } as const))
  const activeProbing = !!probing || internalProbe.probing
  const view = resolveReasoningEffortView(t, resolvedCapability, model?.Provider.ReasoningEffort)
  const effortValue = view.value
  const locked = disabledProp || !model
  const selectDisabled = locked || view.disabled
  const handleRefresh = onRefresh ?? (externallyControlled ? undefined : internalProbe.forceRefresh)
  const probeErrors = !activeProbing ? effortProbeErrorsFromCapability(resolvedCapability) : []

  const onEffortSelect = (value: string) => {
    if (selectDisabled || activeProbing || value === effortValue) return
    const option = view.options.find((item) => String(item.value) === value)
    if (option?.disabled) return
    // no-set 不落库（undefined），与模型表单 formValueToAIConfigProvider 保存语义一致
    onChange((m) => ({
      ...m,
      Provider: { ...m.Provider, ReasoningEffort: value === 'no-set' ? undefined : value },
    }))
  }

  return (
    <div
      className={classNames(styles['reasoning-effort-select'], className)}
      onClick={(event) => event.stopPropagation()}
      aria-disabled={selectDisabled}
    >
      <div className={styles['effort-heading']}>
        <div className={styles['effort-heading-left']}>
          <span id={titleId}>{t('AIReasoningEffort.selectQuality')}</span>
          <Tooltip title={t('AIReasoningEffort.tooltip')}>
            <InformationCircleOutlined className={styles['effort-info-icon']} size={12} color="currentColor" />
          </Tooltip>
        </div>
        <div className={styles['effort-heading-right']}>
          {probeErrors.length > 0 && (
            <Tooltip
              classNames={{ root: styles['effort-error-tooltip'] }}
              title={
                <div className={styles['effort-error-details']}>
                  {probeErrors.map(({ value, message }, index) => (
                    <div key={value ?? index}>
                      {value && <strong>{getReasoningEffortLabel(t, value)}</strong>}
                      <div>
                        {message ? formatEffortProbeErrorMessage(message) : t('AIReasoningEffort.probeUnsupported')}
                      </div>
                    </div>
                  ))}
                </div>
              }
              destroyOnHidden
            >
              <YakitTag className={styles['effort-error-tag']} size="small" color="serious" fullRadius border={false}>
                <ExclamationOutlined size={12} color="currentColor" />
                Error
              </YakitTag>
            </Tooltip>
          )}
          {handleRefresh && (
            <Tooltip title={t('ConfigNetworkPage.effortReprobe')}>
              <YakitButton
                className={styles['effort-refresh']}
                type="text2"
                size="small"
                aria-label={t('ConfigNetworkPage.effortReprobe')}
                icon={<RefreshOutlined color="currentColor" />}
                loading={activeProbing}
                disabled={locked}
                onClick={handleRefresh}
              />
            </Tooltip>
          )}
        </div>
      </div>
      <ReasoningEffortControl
        view={view}
        capability={resolvedCapability}
        probing={activeProbing}
        readOnly={locked}
        selectDisabled={selectDisabled}
        retryDisabled={locked}
        onSelect={onEffortSelect}
        onRetry={handleRefresh}
        ariaLabelledby={titleId}
        className={styles['effort-control']}
      />
    </div>
  )
}
