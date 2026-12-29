import React from 'react'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitEmpty } from '@/components/yakitUI/YakitEmpty/YakitEmpty'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import type { YakitTagColor } from '@/components/yakitUI/YakitTag/YakitTagType'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { AIChatQSDataTypeEnum } from '@/pages/ai-re-act/hooks/aiRender'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { classifyClarificationStatus } from '@/pages/ai-re-act/hooks/clarificationSnapshotHelper'
import type { AIAgentGrpcApi } from '@/pages/ai-re-act/hooks/grpcApi'
import { useCurrentRawData } from '@/pages/ai-re-act/hooks/useCurrentDataBySession'
import { canAnswerQuestion, questionPanelOutcome } from '@/pages/ai-re-act/interactive-ui/questionPanel'
import styles from './AITaskClarificationList.module.scss'

export interface AITaskClarificationListProps {
  items: AIAgentGrpcApi.SessionSnapshotClarificationItem[]
  totalCount: number
  readOnly?: boolean
}

const getStatusBadge = (
  item: AIAgentGrpcApi.SessionSnapshotClarificationItem,
  t: (key: string, options?: Record<string, unknown>) => string,
): { label: string; color?: YakitTagColor } => {
  const canonical = classifyClarificationStatus(item.state, item.resolution)
  switch (canonical) {
    case 'submitted':
      return { label: t('AITaskExecutionDetails.interactionAnswered'), color: 'success' }
    case 'skipped':
      return { label: t('AITaskExecutionDetails.interactionSkipped'), color: 'warning' }
    case 'expired':
      return { label: t('AITaskExecutionDetails.interactionAutoSkipped'), color: 'warning' }
    case 'resolved':
      return { label: t('AITaskExecutionDetails.interactionResolved'), color: 'blue' }
    case 'deferred':
      return { label: t('AITaskExecutionDetails.interactionDeferred'), color: 'purple' }
    case 'cancelled':
      return { label: t('AITaskExecutionDetails.interactionCancelled'), color: 'danger' }
    default:
      return {
        label:
          item.mode === 'blocking'
            ? t('AITaskExecutionDetails.interactionWaiting')
            : t('AITaskExecutionDetails.interactionPending'),
        color: 'main',
      }
  }
}

const getKindLabel = (
  item: AIAgentGrpcApi.SessionSnapshotClarificationItem,
  t: (key: string, options?: Record<string, unknown>) => string,
): string => {
  switch (item.kind) {
    case 'form':
      return t('InteractiveUI.queueForm')
    case 'open':
      return t('AITaskExecutionDetails.interactionOpenKind')
    case 'handoff':
      return t('AITaskExecutionDetails.interactionHandoffKind')
    default:
      return t('InteractiveUI.queueChoice')
  }
}

export const AITaskClarificationList: React.FC<AITaskClarificationListProps> = React.memo((props) => {
  const { items, totalCount, readOnly = false } = props
  const { t } = useI18nNamespaces(['aiAgent'])
  const rawData = useCurrentRawData()

  if (!items.length) {
    return (
      <div className={styles['clarification-empty']}>
        <YakitEmpty
          styles={{ image: { width: 160, height: 140 } }}
          title={t('AITaskExecutionDetails.emptyInteractionTitle')}
          description={
            totalCount > 0
              ? t('AITaskExecutionDetails.emptyInteractionFilteredDesc')
              : t('AITaskExecutionDetails.emptyInteractionDesc')
          }
        />
      </div>
    )
  }

  return (
    <div className={styles['clarification-list']} data-testid="ai-task-clarification-list">
      {items.map((item) => {
        const badge = getStatusBadge(item, t)
        const modeLabel = item.mode === 'blocking' ? t('InteractiveUI.queueBlocking') : t('InteractiveUI.queueAsync')
        const kindLabel = getKindLabel(item, t)
        const title = (item.title || '').trim() || kindLabel
        const summary = (item.summary || '').trim()
        const showSummary = summary && summary !== title
        const liveContent = rawData?.contents?.get(`ui-question:${item.id}`) ?? rawData?.contents?.get(item.id)
        const liveQuestion = liveContent?.type === AIChatQSDataTypeEnum.UI_QUESTION ? liveContent : undefined
        const canOpenLive =
          !readOnly &&
          !!liveQuestion &&
          canAnswerQuestion(questionPanelOutcome(liveQuestion), liveQuestion.data.request.mode)

        return (
          <div key={item.id} className={styles['clarification-card']} data-testid={`clarification-item-${item.id}`}>
            <div className={styles['card-header']}>
              <div className={styles['card-header-left']}>
                <YakitTag size="small" color={item.mode === 'blocking' ? 'warning' : 'info'}>
                  {modeLabel}
                </YakitTag>
                <YakitTag size="small">{kindLabel}</YakitTag>
                {item.recipient_kind === 'tool' && item.server_name && (
                  <YakitTag size="small" color="cyan">
                    {item.server_name}
                  </YakitTag>
                )}
                <span className={styles['card-title']} title={title}>
                  {title}
                </span>
              </div>
              <div className={styles['card-header-right']}>
                <YakitTag size="small" color={badge.color}>
                  {badge.label}
                </YakitTag>
                {canOpenLive && liveQuestion && (
                  <YakitButton type="text2" size="small" onClick={() => globalSessionEngine.openQuestion(liveQuestion)}>
                    {t('InteractiveUI.expand')}
                  </YakitButton>
                )}
              </div>
            </div>
            {showSummary && <div className={styles['card-summary']}>{summary}</div>}
            {item.answer && (
              <div className={styles['card-detail']}>
                <span className={styles['card-detail-label']}>
                  {t('AITaskExecutionDetails.interactionAnswerLabel')}
                </span>
                {item.answer}
              </div>
            )}
            {!item.answer && item.resolve_reason && (
              <div className={styles['card-detail']}>
                <span className={styles['card-detail-label']}>
                  {t('AITaskExecutionDetails.interactionReasonLabel')}
                </span>
                {item.resolve_reason}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
})
