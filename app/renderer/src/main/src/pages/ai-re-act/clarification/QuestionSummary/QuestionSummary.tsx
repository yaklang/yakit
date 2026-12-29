import { useLayoutEffect, useRef, useState } from 'react'
import classNames from 'classnames'
import { ChevronRightOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { AIChatQSDataTypeEnum, AIChatQSData } from '../../hooks/aiRender'
import { globalSessionEngine } from '../../hooks/ChatMultiSessionController'
import type { QuestionDraft } from '../../interactive-ui/types'
import { questionAnswers, questionSummaryLines } from '../../interactive-ui/utils'
import { canAnswerQuestion, questionPanelOutcome } from '../../interactive-ui/questionPanel'
import { questionStatusLabel } from '../questionStatus'
import styles from './QuestionSummary.module.scss'
import { CheckCircleOutlineIcon } from '@yakit-libs/yakit-ui-icons/oldicon'

const LONG_SUMMARY_LINE_CHARS = 72

export function QuestionSummary({
  item,
  readOnly = false,
}: {
  item: Extract<AIChatQSData, { type: AIChatQSDataTypeEnum.UI_QUESTION }>
  readOnly?: boolean
}) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const { request } = item.data
  const draft = item.uiState as QuestionDraft | undefined
  const outcome = questionPanelOutcome(item)
  const canAnswer = canAnswerQuestion(outcome, request.mode)
  const status = questionStatusLabel(outcome, request.mode, t)
  const answers = request.answers || (draft ? questionAnswers(request, draft) : [])
  const summaryLines =
    outcome === 'submitted' ? questionSummaryLines(request, answers, request.values || draft?.values || {}) : []
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const listRef = useRef<HTMLOListElement>(null)

  const heuristicCollapsible =
    summaryLines.length > 2 || summaryLines.some((line) => line.length > LONG_SUMMARY_LINE_CHARS || line.includes('\n'))
  const canCollapse = summaryLines.length > 0 && (heuristicCollapsible || overflows)
  const toggleLabel = t(expanded ? 'InteractiveUI.collapse' : 'InteractiveUI.expandDetail')

  useLayoutEffect(() => {
    const el = listRef.current
    if (!el || expanded || summaryLines.length === 0) return
    const checkOverflow = () => {
      if (!listRef.current) return
      setOverflows(listRef.current.scrollHeight > listRef.current.clientHeight + 1)
    }
    checkOverflow()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(checkOverflow)
    observer.observe(el)
    return () => observer.disconnect()
  }, [expanded, summaryLines])

  return (
    <section
      className={classNames(styles.card, canCollapse && styles.cardCollapsible)}
      aria-label={t('InteractiveUI.questionRegion')}
      data-expanded={canCollapse ? String(expanded) : undefined}
      onClick={
        canCollapse
          ? () => {
              if (typeof window !== 'undefined' && window.getSelection()?.toString()) return
              setExpanded((prev) => !prev)
            }
          : undefined
      }
    >
      <div className={styles.body}>
        {outcome === 'submitted' && (
          <CheckCircleOutlineIcon className={styles.answeredIcon} color="currentColor" size={16} />
        )}
        <div className={styles.content}>
          <span className={styles.status}>{status}</span>
          {request.replyTo?.kind === 'tool' && request.form && summaryLines.length > 0 && (
            <div className={styles.secondary}>
              <div>{request.form.title}</div>
              {request.replyTo.serverName && t('InteractiveUI.mcpAnswered', { server: request.replyTo.serverName })}
            </div>
          )}
          {summaryLines.length > 0 ? (
            <ol
              ref={listRef}
              className={classNames(styles.questionSummary, !expanded && styles.questionSummaryCollapsed)}
            >
              {summaryLines.map((line, index) => (
                <li key={index}>
                  <span className={classNames(styles.summaryLineText, !expanded && styles.summaryLineTextCollapsed)}>
                    {line}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <div className={styles.secondary}>
              {request.form?.title || (request.questions || []).map((question) => question.title).join(' / ')}
            </div>
          )}
        </div>
        {canAnswer && !readOnly && (
          <YakitButton
            type="text2"
            size="small"
            onClick={(event) => {
              event.stopPropagation()
              globalSessionEngine.openQuestion(item)
            }}
          >
            {t('InteractiveUI.expand')}
          </YakitButton>
        )}
        {canCollapse && (
          <button
            type="button"
            className={classNames(styles.collapseToggle, expanded && styles.collapseToggleExpanded)}
            aria-expanded={expanded}
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={(event) => {
              event.stopPropagation()
              setExpanded((prev) => !prev)
            }}
          >
            <ChevronRightOutlined size={14} />
          </button>
        )}
      </div>
    </section>
  )
}
