import type { FC, KeyboardEvent, ReactNode } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useCreation } from 'ahooks'
import { useStore } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import moment from 'moment'
import classNames from 'classnames'
import { ChevronDownOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { CheckCircleSolid } from '@yakit-libs/yakit-ui-icons/solid'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import useAIAgentDispatcher from '@/pages/ai-agent/useContext/useDispatcher'
import {
  AIGoalTimeAction,
  AITaskStatus,
  AIInputEventHotPatchTypeEnum,
  AIInputEventSyncTypeEnum,
} from '@/pages/ai-re-act/hooks/grpcApi'
import type { AIGoalTimePatch } from '@/pages/ai-re-act/hooks/grpcApi'
import { selectWaitingReview } from '@/pages/ai-re-act/hooks/chatStore'
import { useSyncLoadingState } from '@/pages/ai-re-act/hooks/useSyncLoadingState'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { useCurrentRawData, useCurrentStore } from '@/pages/ai-re-act/hooks/useCurrentDataBySession'
import useCurrentSessionId from '@/pages/ai-re-act/hooks/useCurrentSessionId'
import WelcomeDurationPanel from '../../aiChatWelcome/WelcomeDurationButton/WelcomeDurationPanel/WelcomeDurationPanel'
import durationStyles from '../../aiChatWelcome/WelcomeDurationButton/WelcomeDurationPanel/WelcomeDurationPanel.module.scss'
import GoalTimeAdjustments from './GoalTimeAdjustments/GoalTimeAdjustments'
import RunningGoalDuration from './RunningGoalDuration/RunningGoalDuration'
import type { AIAgentChatData } from '@/pages/ai-agent/type/aiChat'
import type { AIRunningStatusProps } from './type'
import panelStyles from '../AIContextUsage/AIContextUsage.module.scss'
import styles from './AIRunningStatus.module.scss'

const formatTimerValue = (seconds?: number) => {
  if (seconds === undefined) return '—'
  const minutes = Math.floor(seconds / 60)
  if (seconds > 3600) return `${Math.floor(minutes / 60)}h${minutes % 60}m${seconds % 60}s`
  return minutes ? `${minutes}m${seconds % 60}s` : `${seconds}s`
}

const formatWorkDuration = (seconds?: number, maxUnits?: number) => {
  if (seconds === undefined) return '—'
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor(seconds / 3600) % 24
  const minutes = Math.floor(seconds / 60) % 60
  const parts = [`${seconds % 60}s`]
  if (days || hours || minutes) parts.unshift(`${minutes}m`)
  if (days || hours) parts.unshift(`${hours}h`)
  if (days) parts.unshift(`${days}d`)
  return parts.slice(0, maxUnits).join('')
}

const readGoalTiming = ({ agentPolicySnapshot, agentPolicySnapshotReceivedAtMs }: AIAgentChatData) => {
  if (agentPolicySnapshot?.goal.enabled !== true) return
  const timeLimit = agentPolicySnapshot.goal.time_limit
  if (timeLimit?.mode === 'disabled') return { panel: timeLimit.mode }
  if ((timeLimit?.configured_duration_seconds ?? 0) === 0) return { panel: undefined }
  if (timeLimit?.mode !== 'deadline') {
    return { panel: timeLimit?.mode === 'never_ending' ? timeLimit.mode : undefined }
  }
  if (
    !agentPolicySnapshot.goal.effective ||
    !(timeLimit.deadline_at > 0 && agentPolicySnapshot.server_time > 0) ||
    agentPolicySnapshotReceivedAtMs === undefined
  ) {
    return { panel: timeLimit.mode }
  }

  const remainingAtReceipt = timeLimit.deadline_at - agentPolicySnapshot.server_time
  return {
    panel: timeLimit.mode,
    deadlineAt: timeLimit.deadline_at,
    deadlineMs: agentPolicySnapshotReceivedAtMs + remainingAtReceipt * 1000,
  }
}

const AIRunningStatus: FC<AIRunningStatusProps> = ({ className }) => {
  const store = useCurrentStore()
  const rawData = useCurrentRawData()
  const execute = useStore(store, (state) => state.execute)
  const waitingReview = useStore(store, selectWaitingReview)
  const pendingReply = useStore(store, (state) => state.pendingReply)
  const chatStatus = useStore(store, (state) => state.currentChatStatus.status)
  const execution = useStore(store, (state) => state.sessionSnapshot?.execution)
  const round = useStore(store, (state) => state.sessionSnapshot?.current_round)
  const roundStartAt = useStore(store, (state) => state.sessionSnapshot?.current_round_start_at)
  const agentPolicySnapshotUpdate = useStore(store, (state) => state.agentPolicySnapshotUpdate)
  const timing = useCreation(() => readGoalTiming(rawData), [rawData, agentPolicySnapshotUpdate])
  const running =
    (chatStatus === AITaskStatus.inProgress || pendingReply) &&
    (execution === undefined || execution.status === 'processing')
  if (!execute || (!waitingReview && !running)) return null

  return (
    <RunningStatusButton
      className={classNames(className, waitingReview && styles.review)}
      waitingReview={waitingReview}
      timing={timing}
      round={round}
      roundStartAt={roundStartAt}
      executionSeconds={execution?.execution_seconds}
    />
  )
}

const RunningStatusButton = ({
  className,
  waitingReview,
  timing,
  round,
  roundStartAt,
  executionSeconds,
}: AIRunningStatusProps & {
  waitingReview: boolean
  timing: ReturnType<typeof readGoalTiming>
  round?: number
  roundStartAt?: number
  executionSeconds?: number
}) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const store = useCurrentStore()
  const receivedAtMs = useStore(store, (state) => state.sessionSnapshotReceivedAtMs)
  const [nowMs, setNowMs] = useState(Date.now) // 让已用时间在两次后端快照之间也能每秒刷新
  useEffect(() => {
    const waitingForRoundStart = roundStartAt === undefined
    if (waitingForRoundStart && (receivedAtMs === undefined || executionSeconds === undefined)) return
    let timer: number
    const tick = () => {
      const now = Date.now()
      setNowMs(now)
      const anchor = waitingForRoundStart ? receivedAtMs! : roundStartAt * 1000
      timer = window.setTimeout(tick, 1000 - (Math.max(0, now - anchor) % 1000))
    }
    tick()
    return () => window.clearTimeout(timer)
  }, [receivedAtMs, executionSeconds, roundStartAt])
  const secondsSinceSnapshot = receivedAtMs === undefined ? 0 : Math.max(0, Math.floor((nowMs - receivedAtMs) / 1000))
  const used =
    roundStartAt === undefined
      ? executionSeconds === undefined
        ? undefined
        : executionSeconds + secondsSinceSnapshot
      : roundStartAt > 0
        ? Math.max(0, Math.floor(nowMs / 1000) - roundStartAt)
        : undefined
  const badgeElapsed = formatWorkDuration(used, 2)
  const roundLabel = round == null ? undefined : t('AIRunningStatus.round', { round })
  const stateLabel = waitingReview ? t('SessionSpace.waitingReview') : t('AIRunningStatus.state')
  const label =
    round != null && !waitingReview
      ? t('AIRunningStatus.label', { round, time: badgeElapsed })
      : `${stateLabel} ${roundLabel ? `${roundLabel} · ` : ''}${badgeElapsed}`
  // 避免按钮为 Fragment 额外包裹 span，影响状态点和文字的间距。
  const content = [
    <span key="dot" className={styles.dot} aria-hidden="true" />,
    (timing || waitingReview) && (
      <span key="label" className={styles.label}>
        {stateLabel}
      </span>
    ),
    roundLabel && (
      <span key="round" className={styles.round}>
        {roundLabel}
      </span>
    ),
    (used !== undefined || timing?.panel) && (
      <span key="time" className={timing && roundLabel ? styles.time : undefined}>
        {roundLabel && <span className={styles.round}>· </span>}
        {badgeElapsed}
      </span>
    ),
  ]
  if (waitingReview && !timing?.panel) {
    return (
      <span
        role="status"
        aria-label={label}
        data-ai-running-status
        className={classNames(styles.roundBadge, className)}
      >
        {content}
      </span>
    )
  }
  return (
    <RunningTimePopover
      key={timing?.panel ? 'timing' : 'duration'}
      className={className}
      timing={timing}
      used={used}
      roundLabel={roundLabel}
      label={label}
    >
      {content}
    </RunningTimePopover>
  )
}

const RunningTimePopover = ({
  className,
  timing,
  used,
  roundLabel,
  label,
  children,
}: AIRunningStatusProps & {
  timing: ReturnType<typeof readGoalTiming>
  used?: number
  roundLabel?: string
  label: string
  children: ReactNode
}) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const sessionId = useCurrentSessionId()
  const rawData = useCurrentRawData()
  const { onSend } = useAIAgentDispatcher()
  const { loading, markSending } = useSyncLoadingState()
  const adjustGoalTime = (patch: AIGoalTimePatch, pendingDuration?: number) => {
    if (!sessionId || loading) return
    const sent = onSend({
      token: sessionId,
      type: '',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: AIInputEventHotPatchTypeEnum.HotPatchType_GoalTime,
        GoalTimePatch: patch,
      },
    })
    if (!sent) return
    if (pendingDuration !== undefined) rawData.pendingGoalDurationSeconds = pendingDuration
    else if (patch.Action === AIGoalTimeAction.NeverEnding) rawData.pendingGoalDurationSeconds = -1
    else if (patch.Action === AIGoalTimeAction.Disable) rawData.pendingGoalDurationSeconds = 0
    // GoalTime 的推送不带 SyncID，单独拉取策略快照以获取本次同步的回执。
    const syncId = uuidv4()
    markSending(syncId)
    onSend({
      token: sessionId,
      type: '',
      params: {
        IsSyncMessage: true,
        SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_AGENT_POLICY_SNAPSHOT_SYNC,
        SyncID: syncId,
      },
    })
  }
  const setGoalDuration = (seconds: number) => {
    if (seconds === -1) {
      adjustGoalTime({ Action: AIGoalTimeAction.NeverEnding })
      return
    }
    if (!Number.isSafeInteger(seconds) || seconds < 60) return
    adjustGoalTime(
      {
        Action: AIGoalTimeAction.SetDuration,
        DurationSeconds: seconds,
      },
      seconds,
    )
  }
  const [open, setOpen] = useState(false)
  const submitDraft = useRef<(() => void) | null>(null)
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) submitDraft.current?.()
    setOpen(nextOpen)
  }
  const { panel, deadlineMs, deadlineAt } = timing ?? {}
  const [remaining, setRemaining] = useState<number>()
  useLayoutEffect(() => {
    if (deadlineMs === undefined) {
      setRemaining(undefined)
      return
    }
    let timer: number
    const tick = () => {
      const ms = Math.max(0, deadlineMs - performance.now())
      const seconds = Math.ceil(ms / 1000)
      setRemaining(seconds)
      if (seconds > 0) timer = window.setTimeout(tick, Math.ceil(ms - (seconds - 1) * 1000))
    }
    tick()
    return () => window.clearTimeout(timer)
  }, [deadlineMs])
  const expired = remaining === 0
  const remainingTime = formatWorkDuration(remaining)
  const usedLabel = t('AIRunningStatus.used')
  const remainingLabel = t('AIRunningStatus.remaining')
  const renderUsage = () => {
    if (panel === 'never_ending') {
      return (
        <div>
          {usedLabel} {formatTimerValue(used)} · {t('AIRunningStatus.infinite')}
        </div>
      )
    }
    if (panel === 'disabled' || expired) {
      return (
        <div className={styles.targetReached}>
          {t(panel === 'disabled' ? 'AIRunningStatus.timeLimitRemoved' : 'AIRunningStatus.targetReached')}
          <CheckCircleSolid aria-hidden="true" size={16} color="var(--Colors-Use-Success-Primary)" />
        </div>
      )
    }
    if (remaining === undefined || deadlineAt === undefined) {
      return (
        <div>
          <span>{usedLabel}</span> <span>{formatTimerValue(used)}</span> · <span>{remainingLabel}</span>{' '}
          <span>{remainingTime}</span>
        </div>
      )
    }
    const deadline = moment.unix(deadlineAt)
    const today = moment.unix(deadlineAt - remaining).startOf('day')
    const daysAhead = deadline.clone().startOf('day').diff(today, 'days')
    let deadlineText = deadline.format('HH:mm')
    if (daysAhead === 1 || daysAhead === 2) {
      deadlineText = t(daysAhead === 1 ? 'AIRunningStatus.tomorrow' : 'AIRunningStatus.dayAfterTomorrow', {
        time: deadline.format('HH：mm：ss'),
      })
    } else if (daysAhead > 2) {
      deadlineText = t('AIRunningStatus.monthDay', { month: deadline.month() + 1, day: deadline.date() })
    }
    if (remaining > 5 * 3600) return t('AIRunningStatus.workUntil', { deadline: deadlineText })
    return t('AIRunningStatus.workSchedule', { deadline: deadlineText, remaining: remainingTime })
  }
  const handleKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation()
    if (event.key === 'Escape') handleOpenChange(false)
  }
  return (
    <span role="status" aria-label={label} className={className}>
      <YakitPopover
        trigger="click"
        placement="top"
        arrow={false}
        open={open}
        onOpenChange={handleOpenChange}
        fresh
        destroyOnHidden
        classNames={{ root: panel ? panelStyles.popoverRoot : durationStyles.popoverRoot }}
        content={
          panel ? (
            <YakitSpin spinning={loading}>
              <div
                aria-busy={loading}
                className={panelStyles.panel}
                onClick={(event) => event.stopPropagation()}
                onKeyDown={handleKeyDown}
              >
                <div className={panelStyles.header}>
                  <span>{t('AIRunningStatus.title')}</span>
                  {roundLabel && <span>{roundLabel}</span>}
                </div>
                <div className={panelStyles.usage}>{renderUsage()}</div>
                <div className={panelStyles.settings}>
                  {panel === 'never_ending' || panel === 'disabled' ? (
                    open && (
                      <RunningGoalDuration
                        key={panel}
                        loading={loading}
                        neverEnding={panel === 'never_ending'}
                        onSetDuration={setGoalDuration}
                      />
                    )
                  ) : (
                    <GoalTimeAdjustments loading={loading} expired={expired} onAdjust={adjustGoalTime} />
                  )}
                </div>
              </div>
            </YakitSpin>
          ) : (
            <>
              {open && (
                <WelcomeDurationPanel
                  label={t('AIMilkdownModeSlash.duration')}
                  onClose={() => handleOpenChange(false)}
                  ref={submitDraft}
                />
              )}
            </>
          )
        }
      >
        <YakitButton
          data-ai-running-status
          type="text2"
          radius={9999}
          style={{ background: 'var(--ai-running-status-bg, var(--Colors-Use-Success-Bg))' }}
          className={styles.badge}
          aria-label={label}
          aria-expanded={open}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {children}
          <span className={styles.chevron} aria-hidden="true">
            <ChevronDownOutlined size={12} color="var(--Colors-Use-Neutral-Text-3-Secondary)" />
          </span>
        </YakitButton>
      </YakitPopover>
    </span>
  )
}

export default AIRunningStatus
