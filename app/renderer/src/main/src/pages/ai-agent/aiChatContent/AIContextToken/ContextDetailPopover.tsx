import type React from 'react'
import { memo, useCallback, useMemo, useState } from 'react'
import { useCreation, useMemoizedFn } from 'ahooks'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { PresentationChartLineOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import type { YakitButtonProp } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import type { AIAgentChatData } from '../../type/aiChat'
import { formatNumberUnits } from '../../utils'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { useRafPolling } from '@/hook/useRafPolling/useRafPolling'
import { isPerfDataChanged } from './utils'
import { CONTEXT_PERF_POLL_INTERVAL, useContextPerfStore } from './useContextPerfStore'
import type { ContextPerfPanelProps } from './useContextPerfStore'
import AIEchartsDetails from './AIEchartsDetails'
import styles from '../AIChatContent.module.scss'
import { useCurrentStore } from '@/pages/ai-re-act/hooks/useCurrentDataBySession'
import { useStore } from 'zustand'
import cloneDeep from 'lodash/cloneDeep'
import isEmpty from 'lodash/isEmpty'
import useAIAgentDispatcher from '@/pages/ai-agent/useContext/useDispatcher'
import useCurrentSessionId from '@/pages/ai-re-act/hooks/useCurrentSessionId'
import { AIInputEventSyncTypeEnum } from '@/pages/ai-re-act/hooks/grpcApi'
import { randomString } from '@/utils/randomUtil'

interface ContextDetailPopoverProps extends ContextPerfPanelProps {
  buttonProps?: Omit<YakitButtonProp, 'icon' | 'children'>
  iconOnly?: boolean
}

const ContextDetailPopover: React.FC<ContextDetailPopoverProps> = ({ buttonProps, iconOnly }) => {
  const { t } = useI18nNamespaces(['yakitUi'])
  const [visible, setVisible] = useState(false)

  const store = useCurrentStore()
  const execute = useStore(store, (state) => state.execute)
  const sessionId = useCurrentSessionId()
  const { onSend } = useAIAgentDispatcher()

  const aiPerfData = useContextPerfStore()

  const { renderNumber, aiDataRef: perfData } = useRafPolling<AIAgentChatData['aiPerfData'] | null>({
    getData: () => aiPerfData ?? null,
    interval: visible ? 200 : CONTEXT_PERF_POLL_INTERVAL,
    shouldStop: () => !execute && !visible,
    resetDeps: [execute, visible],
    shouldUpdate: (prev, next) => {
      if (!prev) return !!next
      if (!next) return false
      return isPerfDataChanged(prev, next)
    },
    clone: (data) => (data ? cloneDeep(data) : null),
  })

  const overallToken = useCreation((): [string | number, string | number, string | number] => {
    const { consumption } = perfData || {}
    if (isEmpty(consumption)) return [0, 0, 0]
    return [
      formatNumberUnits(consumption?.input_consumption || 0),
      formatNumberUnits(consumption?.output_consumption || 0),
      formatNumberUnits(consumption?.cache_hit_token || 0),
    ]
  }, [renderNumber, perfData?.consumption])

  const onClose = useCallback(() => setVisible(false), [])
  const onVisibleChange = useMemoizedFn((nextVisible: boolean) => {
    setVisible(nextVisible)
    if (!nextVisible || !sessionId) return
    onSend({
      token: sessionId,
      type: '',
      params: {
        IsSyncMessage: true,
        SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_CONSUMPTION,
        SyncID: randomString(8),
      },
    })
  })

  const popoverContent = useMemo(
    () => (
      <AIEchartsDetails
        overallToken={overallToken}
        consumption={perfData?.consumption}
        pressure={perfData?.pressure}
        firstCost={perfData?.firstCost}
        onClose={onClose}
        contextStats={perfData?.contextStats}
        contextSections={perfData?.contextSections}
        renderNumber={renderNumber}
      />
    ),
    [renderNumber, perfData, overallToken, onClose],
  )

  return (
    <YakitPopover
      content={popoverContent}
      destroyOnHidden={true}
      trigger="click"
      classNames={{ root: styles['echarts-details-popover'] }}
      open={visible}
      onOpenChange={onVisibleChange}
      arrow={false}
      align={{ offset: [0, 0] }}
    >
      <YakitButton
        type="text"
        isHover={visible}
        aria-expanded={visible}
        aria-label={iconOnly ? t('YakitButton.viewDetail') : undefined}
        icon={
          iconOnly ? (
            <PresentationChartLineOutlined size={16} style={{ color: 'var(--Colors-Use-Neutral-Text-1-Title)' }} />
          ) : undefined
        }
        {...buttonProps}
      >
        {!iconOnly && t('YakitButton.viewDetail')}
      </YakitButton>
    </YakitPopover>
  )
}

export default memo(ContextDetailPopover)
