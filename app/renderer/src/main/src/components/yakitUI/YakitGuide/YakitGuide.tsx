import { useImperativeHandle } from 'react'
import type { FC } from 'react'
import Joyride, { ACTIONS, EVENTS } from 'react-joyride'
import type { CallBackProps } from 'react-joyride'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import GuideTooltip from './GuideTooltip/GuideTooltip'
import { useGuideProgress } from './hooks/useGuideProgress'
import type { YakitGuideProps } from './type'

const spotlightPadding = 2
// Joyride 会叠加高亮留白，圆角箭头的描边距定位框外沿还有 1px。
const arrowOffset = 12 - spotlightPadding - 1

const YakitGuide: FC<YakitGuideProps> = ({ cacheKey, steps, inViewport = true, showSkipButton = false, ref }) => {
  const { t } = useI18nNamespaces(['yakitUi'])
  const { index, visible, goTo, finish, replay } = useGuideProgress(cacheKey, inViewport && steps.length > 0, steps)
  useImperativeHandle(ref, () => ({ replay }))

  const handleCallback = ({ action, type, index: callbackIndex }: CallBackProps) => {
    if (type === EVENTS.TOUR_END) return finish()
    if (type === EVENTS.TARGET_NOT_FOUND) {
      // 目标缺失时跳过当前步骤；末步保持当前索引，交由目标校验暂停并在恢复后继续。
      if (callbackIndex < steps.length - 1) goTo(callbackIndex + 1)
      return
    }
    if (type !== EVENTS.STEP_AFTER) return
    if (action === ACTIONS.CLOSE || (action === ACTIONS.NEXT && callbackIndex === steps.length - 1)) {
      finish()
    } else {
      goTo(callbackIndex + (action === ACTIONS.PREV ? -1 : 1))
    }
  }

  if (!visible) return null
  return (
    <Joyride
      run
      continuous
      spotlightPadding={spotlightPadding}
      floaterProps={{ styles: { arrow: { spread: 16, length: 8 } } }}
      steps={steps.map((step) => ({ disableBeacon: true, offset: arrowOffset, ...step }))}
      stepIndex={index}
      callback={handleCallback}
      tooltipComponent={GuideTooltip}
      locale={{
        back: t('YakitGuide.back'),
        next: t('YakitGuide.next'),
        last: t('YakitGuide.last'),
        close: t('YakitGuide.close'),
        skip: t('YakitGuide.skip'),
      }}
      showSkipButton={showSkipButton}
      disableCloseOnEsc
      disableOverlayClose
      disableScrolling
      disableScrollParentFix
    />
  )
}

export default YakitGuide
