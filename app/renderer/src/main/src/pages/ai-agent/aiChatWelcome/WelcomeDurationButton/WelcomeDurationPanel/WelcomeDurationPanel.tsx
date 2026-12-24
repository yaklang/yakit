import { useImperativeHandle, useState } from 'react'
import type { FC } from 'react'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import GoalDurationInputs from '@/pages/ai-agent/aiRunModeSelect/GoalDurationInputs/GoalDurationInputs'
import { useAIRunMode } from '@/pages/ai-agent/aiRunModeSelect/useAIRunMode'
import { deriveGoalTagFromStrategy } from '@/pages/ai-agent/components/aiMilkdownInput/aiMilkdownModeSlash/store/goalTag'
import {
  GOAL_DURATION_OPTIONS,
  getGoalDurationDisplayLabel,
  goalDurationKeyToSeconds,
  goalDurationSecondsToKey,
  isGoalDurationPresetKey,
} from '@/pages/ai-agent/components/aiMilkdownInput/constants'
import { ClockCogOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import type { WelcomeDurationPanelProps } from './type'
import styles from './WelcomeDurationPanel.module.scss'

const WelcomeDurationPanel: FC<WelcomeDurationPanelProps> = ({ label, onClose, ref }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const { strategy, goalDurationSeconds, onSetStrategy } = useAIRunMode()
  const savedSeconds = deriveGoalTagFromStrategy(strategy).kind === 'duration' ? goalDurationSeconds : 0
  const [draftSeconds, setDraftSeconds] = useState<number>()
  const seconds = draftSeconds ?? savedSeconds
  const durationKey = goalDurationSecondsToKey(seconds)
  const [customDuration, setCustomDuration] = useState(durationKey !== null && !isGoalDurationPresetKey(durationKey))
  const selectedKey = customDuration ? 'custom' : durationKey
  const customSeconds = seconds > 0 ? seconds : 3600

  const submitDraft = () => {
    if (seconds === savedSeconds) return
    onSetStrategy(
      { EnableGoalMode: true, GoalMinIterations: 0, GoalAcceptanceCriteria: '', GoalDurationSeconds: seconds },
      true,
    )
  }
  useImperativeHandle(ref, () => submitDraft)

  const onPickDuration = (key: (typeof GOAL_DURATION_OPTIONS)[number]) => {
    if (key === selectedKey) return
    setCustomDuration(key === 'custom')
    setDraftSeconds(key === 'custom' ? customSeconds : goalDurationKeyToSeconds(key))
  }

  return (
    <div
      className={styles.panel}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape') onClose()
      }}
    >
      <div className={styles.title}>
        <ClockCogOutlined aria-hidden color="currentColor" />
        {label}
      </div>
      <div className={styles.configuration}>
        <div className={styles.options} role="group" aria-label={label}>
          {GOAL_DURATION_OPTIONS.map((key) => (
            <YakitButton
              key={key}
              type={key === selectedKey ? 'primary' : 'secondary2'}
              radius={9999}
              aria-pressed={key === selectedKey}
              onClick={() => onPickDuration(key)}
            >
              {getGoalDurationDisplayLabel(key, t)}
            </YakitButton>
          ))}
        </div>
        {selectedKey === 'custom' && (
          <>
            <div className={styles.divider} />
            <GoalDurationInputs seconds={customSeconds} onChange={setDraftSeconds} />
          </>
        )}
      </div>
    </div>
  )
}

export default WelcomeDurationPanel
