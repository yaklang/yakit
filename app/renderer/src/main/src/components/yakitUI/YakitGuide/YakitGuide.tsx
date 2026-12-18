import { useImperativeHandle } from 'react'
import type { FC } from 'react'
import Joyride, { ACTIONS, EVENTS } from 'react-joyride'
import type { CallBackProps } from 'react-joyride'
import GuideTooltip from './GuideTooltip/GuideTooltip'
import { useGuideProgress } from './hooks/useGuideProgress'
import type { YakitGuideProps } from './type'

const spotlightPadding = 2
// Joyride 会叠加高亮留白，圆角箭头的描边距定位框外沿还有 1px。
const arrowOffset = 12 - spotlightPadding - 1

const YakitGuide: FC<YakitGuideProps> = ({ cacheKey, steps, inViewport = true, showSkipButton = false, ref }) => {
  const { index, visible, goTo, finish, replay } = useGuideProgress(cacheKey, inViewport && steps.length > 0)
  useImperativeHandle(ref, () => ({ replay }))

  const handleCallback = ({ action, type, index }: CallBackProps) => {
    if (type === EVENTS.TOUR_END) return finish()
    if (type !== EVENTS.STEP_AFTER) return
    if (action === ACTIONS.CLOSE || (action === ACTIONS.NEXT && index === steps.length - 1)) {
      finish()
    } else {
      goTo(index + (action === ACTIONS.PREV ? -1 : 1))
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
      locale={{ back: '上一步', next: '下一步', last: '完成', close: '关闭', skip: '跳过' }}
      showSkipButton={showSkipButton}
      disableCloseOnEsc
      disableOverlayClose
      disableScrolling
      disableScrollParentFix
    />
  )
}

export default YakitGuide
