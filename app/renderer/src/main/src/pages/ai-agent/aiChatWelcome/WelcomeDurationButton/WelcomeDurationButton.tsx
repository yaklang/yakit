import { useId, useRef, useState } from 'react'
import type { FC } from 'react'
import { ClockCogOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { LocalGVS } from '@/enums/localGlobal'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import AIEntryGuide from '../../components/AIEntryGuide/AIEntryGuide'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import WelcomeDurationPanel from './WelcomeDurationPanel/WelcomeDurationPanel'
import durationStyles from './WelcomeDurationPanel/WelcomeDurationPanel.module.scss'
import type { WelcomeDurationButtonProps } from './type'
import styles from './WelcomeDurationButton.module.scss'

const WelcomeDurationButton: FC<WelcomeDurationButtonProps> = ({ label, showGuide }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const buttonId = useId()
  const [open, setOpen] = useState(false)
  const submitDraft = useRef<(() => void) | null>(null)

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) submitDraft.current?.()
    setOpen(nextOpen)
  }

  const durationButton = (
    <YakitPopover
      trigger="click"
      placement="topRight"
      align={{ overflow: { shiftX: true, adjustY: true } }}
      arrow={false}
      open={open}
      onOpenChange={handleOpenChange}
      fresh
      destroyOnHidden
      classNames={{ root: durationStyles.popoverRoot }}
      content={
        <>{open && <WelcomeDurationPanel label={label} onClose={() => handleOpenChange(false)} ref={submitDraft} />}</>
      }
    >
      <YakitButton
        id={buttonId}
        type="text2"
        htmlType="button"
        radius={9999}
        className={styles.button}
        aria-label={label}
        aria-expanded={open}
        icon={<ClockCogOutlined aria-hidden color="currentColor" />}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      />
    </YakitPopover>
  )

  return (
    <>
      {durationButton}
      {showGuide && !open && (
        <AIEntryGuide
          targetId={buttonId}
          cacheKey={LocalGVS.AIWelcomeDurationGuideSeen}
          title={label}
          content={t('AIChatWelcome.durationGuideContent')}
        />
      )}
    </>
  )
}

export default WelcomeDurationButton
