import { useState, type ReactNode } from 'react'
import { Tooltip } from 'antd'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'

export const FuzzTagSettingsButton = ({ content, icon }: { content: ReactNode; icon?: ReactNode }) => {
  const [overlay, setOverlay] = useState<'tooltip' | 'settings' | null>(null)
  return (
    <YakitPopover
      trigger="click"
      placement="top"
      content={content}
      open={overlay === 'settings'}
      onOpenChange={(open) => setOverlay(open ? 'settings' : null)}
    >
      <span style={{ display: 'inline-flex' }}>
        <Tooltip
          title="FuzzTag"
          open={overlay === 'tooltip'}
          onOpenChange={(open) => {
            setOverlay((current) => (current === 'settings' ? current : open ? 'tooltip' : null))
          }}
          mouseLeaveDelay={0}
          destroyOnHidden
        >
          <YakitButton size="small" type="outline2" aria-label="FuzzTag" icon={icon}>
            {!icon && 'FuzzTag'}
          </YakitButton>
        </Tooltip>
      </span>
    </YakitPopover>
  )
}
