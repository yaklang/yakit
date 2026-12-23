import type { FC } from 'react'
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Slider, Tooltip } from 'antd'
import {
  ExclamationOutlined,
  InformationCircleOutlined,
  QuestionMarkCircleOutlined,
  RotateCcwOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { YakitInputNumber } from '@/components/yakitUI/YakitInputNumber/YakitInputNumber'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitNotify } from '@/utils/notification'
import type { AIModelContextDraft, AIModelContextSettingsProps } from './type'
import type { ModelContextPatch } from '@/pages/ai-re-act/hooks/aiRender'
import useAIModelContext from '../../useContext/useAIModelContext'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'
import { useCurrentRawData } from '@/pages/ai-re-act/hooks/useCurrentDataBySession'
import { currentPrimaryModel, sameModel } from '@/pages/ai-re-act/hooks/modelContext'
import { formatModelContextTokens } from '../../utils/modelContextFormat'
import styles from './AIModelContextSettings.module.scss'

const AIModelContextSettings: FC<AIModelContextSettingsProps> = ({ ref, source, open = true }) => {
  const rawData = useCurrentRawData()
  const primaryModel = useAIGlobalConfigStore(currentPrimaryModel, sameModel)
  const context = useAIModelContext(source, open)
  const { editorThresholdTokens, editorDisableAutoAdjust, loading, waitingForContext, error, retry, save } = context
  const { minimumThresholdTokens } = context
  const maximumThresholdTokens = 1000000
  const normalizeTokens = (tokens: number) =>
    Math.min(maximumThresholdTokens, Math.max(minimumThresholdTokens, Math.round(tokens)))
  const defaultThresholdTokens = normalizeTokens(500000)
  const { t } = useI18nNamespaces(['aiAgent'])
  const [draft, setDraft] = useState<AIModelContextDraft>({})
  const draftRef = useRef(draft)
  const inputStart = useRef<AIModelContextDraft | undefined>(undefined)
  const clearDraft = () => {
    inputStart.current = undefined
    draftRef.current = {}
    setDraft(draftRef.current)
  }
  useEffect(clearDraft, [rawData, primaryModel])
  const updateDraft = (change: AIModelContextDraft) => {
    draftRef.current = { ...draftRef.current, ...change }
    setDraft(draftRef.current)
  }
  const finishInput = () => {
    const tokens = draftRef.current.tokens
    if (tokens !== undefined)
      updateDraft({ tokens: tokens == null || !Number.isFinite(tokens) ? undefined : normalizeTokens(tokens) })
    inputStart.current = draftRef.current
  }
  const value = draft.tokens === undefined ? editorThresholdTokens : draft.tokens
  const getDraftPatch = () => {
    const { tokens, disableAutoAdjust } = draftRef.current
    const patch: ModelContextPatch = {}
    if (tokens != null && Number.isFinite(tokens)) patch.threshold_tokens = normalizeTokens(tokens)
    if (disableAutoAdjust !== undefined) patch.disable_auto_adjust = disableAutoAdjust
    return patch
  }
  const retryFromEditor = () => {
    if (retry(getDraftPatch())) clearDraft()
  }
  useImperativeHandle(ref, () => ({
    save: () => {
      const patch = getDraftPatch()
      clearDraft()
      if (patch.threshold_tokens === editorThresholdTokens) delete patch.threshold_tokens
      if (patch.disable_auto_adjust === editorDisableAutoAdjust) delete patch.disable_auto_adjust
      if (Object.keys(patch).length) save(patch)
    },
    reset: () => updateDraft({ tokens: defaultThresholdTokens, disableAutoAdjust: false }),
  }))

  return (
    <div className={styles.settings} aria-busy={loading}>
      {loading && (
        <div className={styles.loadingOverlay}>
          <YakitSpin size="small" />
        </div>
      )}
      <div className={styles.card}>
        <div className={styles.heading}>
          <div className={styles.thresholdLabel}>
            <span>{t('AIContextUsage.threshold')}</span>
            {waitingForContext && !error && (
              <YakitPopover trigger={['hover', 'focus']} placement="top" content={t('AIContextUsage.waitingContext')}>
                <span
                  role="img"
                  aria-label={t('AIContextUsage.waitingContext')}
                  tabIndex={0}
                  className={styles.waitingIcon}
                >
                  <InformationCircleOutlined size={14} color="currentColor" />
                </span>
              </YakitPopover>
            )}
            {error && (
              <YakitPopover
                trigger={['hover', 'focus']}
                placement="top"
                destroyOnHidden
                content={
                  <div className={styles.feedback}>
                    <span>{error}</span>
                    <YakitButton className={styles.retryButton} type="primary" size="small" onClick={retryFromEditor}>
                      {t('AIContextUsage.retry')}
                    </YakitButton>
                  </div>
                }
              >
                <YakitTag
                  className={styles.errorTag}
                  size="small"
                  color="serious"
                  fullRadius
                  border={false}
                  tabIndex={0}
                >
                  <ExclamationOutlined size={12} color="currentColor" />
                  <span className={styles.errorMessage}>{error}</span>
                </YakitTag>
              </YakitPopover>
            )}
          </div>
          <YakitInputNumber
            aria-label={t('AIContextUsage.threshold')}
            value={value == null ? null : value / 1000}
            placeholder="—"
            suffix="K"
            min={minimumThresholdTokens / 1000}
            max={maximumThresholdTokens / 1000}
            controls={false}
            changeOnBlur={false}
            onFocus={() => {
              inputStart.current = draftRef.current
            }}
            onChangeCapture={(event) => {
              const input = event.target as HTMLInputElement
              const parsed = input.value.replace(/[^\w.-]+/g, '')
              if (Number(parsed) > maximumThresholdTokens / 1000 || input.value.replace(/\D/g, '').length > 4) {
                // 逐键输入 1001 时，100 已经写入草稿。撤销整次输入，保留其他字段。
                event.stopPropagation()
                const { tokens } = inputStart.current ?? draftRef.current
                const previous = tokens === undefined ? editorThresholdTokens : tokens
                input.value = previous == null ? '' : String(previous / 1000)
                updateDraft({ tokens })
                yakitNotify('warning', t('AIContextUsage.exceedsMaximum'))
              }
            }}
            onChange={(next) => updateDraft({ tokens: next == null ? null : Number(next) * 1000 })}
            onBlur={finishInput}
            onPressEnter={finishInput}
          />
          <Tooltip title={t('AIContextUsage.restoreDefault')} trigger={['hover', 'focus']}>
            <YakitButton
              type="text2"
              size="small"
              htmlType="button"
              aria-label={t('AIContextUsage.restoreDefault')}
              icon={<RotateCcwOutlined size={16} color="currentColor" />}
              onClick={() => updateDraft({ tokens: defaultThresholdTokens })}
            />
          </Tooltip>
        </div>
        <Slider
          className={styles.slider}
          ariaLabelForHandle={t('AIContextUsage.threshold')}
          min={minimumThresholdTokens}
          max={maximumThresholdTokens}
          step={1000}
          value={normalizeTokens(value ?? minimumThresholdTokens)}
          tooltip={{ open: false }}
          onChange={(next) => updateDraft({ tokens: normalizeTokens(next) })}
        />
        <div className={styles.scale} aria-hidden="true">
          <span>{formatModelContextTokens(minimumThresholdTokens)}</span>
          <span>{formatModelContextTokens((minimumThresholdTokens + maximumThresholdTokens) / 2)}</span>
          <span>{formatModelContextTokens(maximumThresholdTokens)}</span>
        </div>
        <div className={styles.automatic}>
          <div className={styles.description}>
            <span className={styles.autoAdjustLabel}>
              {t('AIContextUsage.autoAdjust')}
              <Tooltip title={t('AIContextUsage.autoAdjustTooltip')} placement="top" trigger={['hover', 'focus']}>
                <span
                  role="img"
                  aria-label={t('AIContextUsage.autoAdjust')}
                  tabIndex={0}
                  className={styles.waitingIcon}
                >
                  <QuestionMarkCircleOutlined size={14} color="currentColor" />
                </span>
              </Tooltip>
            </span>
            <span>{t('AIContextUsage.autoAdjustHelp')}</span>
          </div>
          <YakitSwitch
            aria-label={t('AIContextUsage.autoAdjust')}
            checked={!(draft.disableAutoAdjust ?? editorDisableAutoAdjust)}
            onChange={(enabled) => updateDraft({ disableAutoAdjust: !enabled })}
            wrapperClassName={styles.switch}
          />
        </div>
      </div>
    </div>
  )
}

export default AIModelContextSettings
