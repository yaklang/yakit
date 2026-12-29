import type { CSSProperties, FC, PointerEvent } from 'react'
import { useId, useRef } from 'react'
import { ExclamationOutlined, QuestionMarkCircleOutlined, RefreshOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { YakitAlert } from '@/components/yakitUI/YakitAlert/YakitAlert'
import YakitSolidLoading from '@/components/yakitUI/YakitSolidLoading/YakitSolidLoading'
import classNames from 'classnames'
import { Tooltip } from 'antd'
import {
  buildReasoningEffortOptions,
  effortStatus,
  normalizeReasoningEffort,
} from '@/pages/ai-agent/aiModelList/aiModelForm/reasoningEffort'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { AIReasoningEffortSelectProps } from './type'
import styles from './AIReasoningEffortSelect.module.scss'

const COLOR_THRESHOLD = 0.75
const MIN_DOT_SPEED = 0.5

const getProbeErrorMessage = (message: string) => {
  try {
    const detail = JSON.parse(message)?.error?.message
    return typeof detail === 'string' ? detail : message
  } catch {
    return message
  }
}

type SliderProps = Pick<AIReasoningEffortSelectProps, 'disabled' | 'probing' | 'probeResponse' | 'onRefresh'> & {
  inline?: boolean
  id?: string
  'aria-describedby'?: string
  value?: string
  extended?: string[]
  onChange?: (value: string) => void
}

export const ReasoningEffortSlider: FC<SliderProps> = ({
  inline,
  id,
  'aria-describedby': describedBy,
  value,
  extended,
  disabled,
  probing,
  probeResponse,
  onChange,
  onRefresh,
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'configNetwork'])
  const titleId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const railRef = useRef<HTMLSpanElement>(null)
  const dragIndex = useRef<number>()
  const current = normalizeReasoningEffort(value)
  const status = effortStatus(probeResponse)
  const options = probing && !probeResponse ? [] : buildReasoningEffortOptions(t, extended, probeResponse, current)
  const selectedIndex = options.findIndex((option) => option.value === current)
  const index = selectedIndex >= 0 ? selectedIndex : options.findIndex((option) => option.value === 'no-set')
  const label = String(options[index]?.label ?? '')
  const max = options.length - 1
  const progress = max > 0 ? index / max : 0
  const colorful = progress >= COLOR_THRESHOLD
  const dotSpeed = colorful
    ? MIN_DOT_SPEED + ((progress - COLOR_THRESHOLD) / (1 - COLOR_THRESHOLD)) * (1 - MIN_DOT_SPEED)
    : undefined
  // Prompt Bar 拖动时连续跟随指针，仅在跨过刻度中点时更新模型值，松开后吸附到选中的档位。
  const moveThumb = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || probing || !railRef.current) return
    const track = event.currentTarget
    const { left, width } = railRef.current.getBoundingClientRect()
    const position = Math.min(1, Math.max(0, (event.clientX - left) / Math.max(1, width)))
    track.style.setProperty('--pb-drag', String(position))
    const next = Math.round(position * max)
    if (next === dragIndex.current) return
    dragIndex.current = next
    onChange?.(options[next].value)
  }

  const errors: { name?: string; message: string }[] = []
  if (probeResponse?.ErrorMessage) {
    errors.push({ message: getProbeErrorMessage(probeResponse.ErrorMessage) })
  } else if (probeResponse && probeResponse.Probed === undefined) {
    const addError = (name: string, message?: string) => {
      errors.push({ name, message: message ? getProbeErrorMessage(message) : t('AIReasoningEffort.probeUnsupported') })
    }
    if (probeResponse.MaxSupported === false) addError(t('ConfigNetworkPage.effortMax'), probeResponse.MaxErrorMessage)
    if (probeResponse.XhighSupported === false)
      addError(t('ConfigNetworkPage.effortXhigh'), probeResponse.XhighErrorMessage)
  }

  const errorDetails = (
    <div className={styles['effort-error-details']}>
      {errors.map(({ name, message }) => (
        <div key={name ?? message}>
          {name && <strong>{name}</strong>}
          <div>{message}</div>
        </div>
      ))}
    </div>
  )

  if (inline && !probing && status === 'failed' && max <= 0) {
    return (
      <YakitAlert
        className={styles['effort-error-alert']}
        type="error"
        closable={false}
        message={t('AIReasoningEffort.failed')}
        action={
          <div className={styles['effort-error-actions']}>
            <Tooltip classNames={{ root: styles['effort-error-tooltip'] }} title={errorDetails} destroyOnHidden>
              <YakitButton type="text" colors="infoBlue" size="small" htmlType="button">
                {t('AIReasoningEffort.error')}
              </YakitButton>
            </Tooltip>
            {onRefresh && (
              <Tooltip title={t('AIReasoningEffort.refresh')}>
                <YakitButton
                  type="text2"
                  size="small"
                  htmlType="button"
                  aria-label={t('AIReasoningEffort.refresh')}
                  icon={<RefreshOutlined size={14} color="currentColor" />}
                  disabled={disabled}
                  onClick={onRefresh}
                />
              </Tooltip>
            )}
          </div>
        }
      />
    )
  }

  return (
    <div
      className={classNames(styles.effort, inline && styles.inline)}
      data-colorful={colorful ? '' : undefined}
      aria-busy={!!probing}
    >
      <div className={styles['effort-heading']}>
        {!inline && (
          <div className={styles.title}>
            <span id={titleId}>{t('AIReasoningEffort.selectQuality')}</span>
            <Tooltip title={t('AIReasoningEffort.tooltip')} trigger={['hover', 'focus']}>
              <span role="img" aria-label={t('AIReasoningEffort.selectQuality')} tabIndex={0} className={styles.help}>
                <QuestionMarkCircleOutlined size={14} color="currentColor" />
              </span>
            </Tooltip>
          </div>
        )}
        {max > 0 && (
          <div className={styles.level}>
            <span key={label}>{label}</span>
          </div>
        )}
        <div className={styles.actions}>
          {probing ? (
            <YakitSolidLoading inline size={14} aria-label={t('AIReasoningEffort.probing')} />
          ) : (
            <>
              {errors.length > 0 && (
                <Tooltip classNames={{ root: styles['effort-error-tooltip'] }} title={errorDetails} destroyOnHidden>
                  <YakitTag
                    className={styles['effort-error-tag']}
                    size="small"
                    color="serious"
                    fullRadius
                    border={false}
                  >
                    <ExclamationOutlined size={12} color="currentColor" />
                    {t('AIReasoningEffort.error')}
                  </YakitTag>
                </Tooltip>
              )}
              {onRefresh && (
                <Tooltip title={t('AIReasoningEffort.refresh')}>
                  <YakitButton
                    type="text2"
                    size="small"
                    htmlType="button"
                    aria-label={t('AIReasoningEffort.refresh')}
                    icon={<RefreshOutlined size={14} color="currentColor" />}
                    disabled={disabled}
                    onClick={onRefresh}
                  />
                </Tooltip>
              )}
            </>
          )}
        </div>
      </div>
      {max > 0 ? (
        <div
          className={styles.track}
          style={{ '--pb-position': `var(--pb-drag, ${progress})`, '--pb-dot-speed': dotSpeed } as CSSProperties}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary || disabled || probing) return
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            dragIndex.current = index
            inputRef.current?.focus({ preventScroll: true })
            moveThumb(event)
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) moveThumb(event)
          }}
          onLostPointerCapture={(event) => {
            dragIndex.current = undefined
            event.currentTarget.style.removeProperty('--pb-drag')
          }}
        >
          <span ref={railRef} className={styles.rail} aria-hidden="true">
            <span className={styles.fill}>
              <span className={styles.tint} />
            </span>
            {options.map((item, i) => (
              <span
                key={item.value}
                className={styles.tick}
                data-filled={i <= index ? '' : undefined}
                style={{ left: (100 * i) / max + '%' }}
              />
            ))}
            <span className={styles.thumb} />
          </span>
          <input
            ref={inputRef}
            id={id}
            type="range"
            min={0}
            max={max}
            step={1}
            value={index}
            disabled={disabled || probing}
            aria-labelledby={inline ? undefined : titleId}
            aria-describedby={describedBy}
            aria-valuetext={label}
            onKeyDown={(event) => {
              if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key))
                event.stopPropagation()
            }}
            onChange={(event) => {
              if (!disabled && !probing) onChange?.(options[event.target.valueAsNumber].value)
            }}
          />
        </div>
      ) : (
        <div className={styles.status} role="status">
          {t(
            probing
              ? 'AIReasoningEffort.probing'
              : status === 'probed'
                ? 'AIReasoningEffort.unsupported'
                : status === 'failed'
                  ? 'AIReasoningEffort.failed'
                  : 'AIReasoningEffort.unknown',
          )}
        </div>
      )}
    </div>
  )
}

export const AIReasoningEffortSelect: FC<AIReasoningEffortSelectProps> = ({
  className,
  model,
  disabled,
  onChange,
  ...props
}) => (
  <div
    className={classNames(styles['reasoning-effort-select'], className)}
    onClick={(event) => event.stopPropagation()}
  >
    <ReasoningEffortSlider
      {...props}
      value={model?.Provider.ReasoningEffort}
      extended={
        model?.EffortProbed || model?.ProbedExtendedEfforts?.length ? (model.ProbedExtendedEfforts ?? []) : undefined
      }
      disabled={disabled || !model}
      onChange={(value) =>
        onChange((current) => ({
          ...current,
          Provider: { ...current.Provider, ReasoningEffort: value === 'no-set' ? undefined : value },
        }))
      }
    />
  </div>
)
