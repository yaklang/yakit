import type { FC } from 'react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useMemoizedFn } from 'ahooks'
import { shallow } from 'zustand/shallow'
import { useStoreWithEqualityFn } from 'zustand/traditional'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { AIChatQSDataTypeEnum } from '@/pages/ai-re-act/hooks/aiRender'
import { useCurrentRawData, useCurrentStore } from '@/pages/ai-re-act/hooks/useCurrentDataBySession'
import styles from './SessionQuestionNavigation.module.scss'
import type { SessionQuestionNavigationProps } from './type'
import QuestionPreview, { getQuestionText } from './QuestionPreview/QuestionPreview'

const SessionQuestionNavigation: FC<SessionQuestionNavigationProps> = ({ scrollToItemIndex, visibleQuestions }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const store = useCurrentStore()
  const rawData = useCurrentRawData()
  const questions = useStoreWithEqualityFn(
    store,
    (state) =>
      state.chatElements
        .map(({ token }) => state.items[token])
        .filter((item) => item?.type === AIChatQSDataTypeEnum.QUESTION),
    shallow,
  )
  const showNavigation = questions.length >= 3
  const listRef = useRef<HTMLElement>(null)
  const [fadeTop, setFadeTop] = useState(false)
  const [fadeBottom, setFadeBottom] = useState(false)
  const updateScrollEdges = useMemoizedFn(() => {
    const list = listRef.current
    if (!list) return
    setFadeTop(list.scrollTop > 0)
    setFadeBottom(list.scrollHeight - list.clientHeight - list.scrollTop > 1)
  })

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    updateScrollEdges()
    const observer = new ResizeObserver(updateScrollEdges)
    observer.observe(list)
    return () => observer.disconnect()
  }, [questions.length, updateScrollEdges])

  const locateQuestion = (token: string) => {
    const index = store.getState().chatElements.findIndex((item) => item.token === token)
    if (index >= 0) scrollToItemIndex(index, 'auto')
  }

  if (!showNavigation) return null

  return (
    <div className={styles['session-question-navigation']} data-session-question-navigation>
      <nav
        ref={listRef}
        className={styles['question-list']}
        aria-label={t('AIChatContent.userQuestions')}
        data-fade-top={fadeTop || undefined}
        data-fade-bottom={fadeBottom || undefined}
        onScroll={updateScrollEdges}
      >
        {questions.map(({ token }, index) => {
          const fallbackTitle = t('AIChatContent.questionNumber', { number: index + 1 })
          return (
            <YakitPopover
              key={token}
              placement="right"
              trigger={['hover', 'focus']}
              arrow={false}
              destroyOnHidden
              classNames={{ root: styles['question-popover'] }}
              content={<QuestionPreview token={token} fallbackTitle={fallbackTitle} />}
            >
              <div
                role="button"
                tabIndex={0}
                className={styles['question-button']}
                aria-label={getQuestionText(rawData.contents.get(token)) || fallbackTitle}
                data-visible={visibleQuestions.has(token) || undefined}
                onClick={() => locateQuestion(token)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    if (!event.repeat) locateQuestion(token)
                  }
                }}
              >
                <span className={styles['question-mark']} aria-hidden="true" />
              </div>
            </YakitPopover>
          )
        })}
      </nav>
    </div>
  )
}

export default SessionQuestionNavigation
