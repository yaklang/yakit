import type { FC } from 'react'
import { XSolid } from '@yakit-libs/yakit-ui-icons/solid'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import type { GuideTooltipProps } from './type'
import styles from './GuideTooltip.module.scss'

const GuideTooltip: FC<GuideTooltipProps> = ({
  index,
  size,
  step,
  backProps,
  primaryProps,
  closeProps,
  skipProps,
  tooltipProps,
}) => (
  <div {...tooltipProps} className={styles.container} data-yakit-guide>
    <div className={styles.header}>
      <div className={styles.headerTitle}>{step.title}</div>
      <YakitButton type="text2" {...closeProps}>
        <XSolid size="16px" />
      </YakitButton>
    </div>
    <div className={styles.content}>{step.content}</div>
    <div className={styles.footer}>
      <div>
        {index + 1}/{size}
      </div>
      <div className={styles.buttons}>
        {step.showSkipButton && index < size - 1 && <YakitButton type="text2" {...skipProps} />}
        {index > 0 && <YakitButton type="outline2" {...backProps} />}
        <YakitButton {...primaryProps} />
      </div>
    </div>
  </div>
)

export default GuideTooltip
