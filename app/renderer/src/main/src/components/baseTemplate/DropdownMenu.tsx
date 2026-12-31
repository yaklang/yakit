import type { ReactNode } from 'react'
import type { DropdownProps } from 'antd'
import { useMenuDropdown, usesAntDropdown, YakitDropdown } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdown'
import { BaseMenu, type BaseMenuProps } from './BaseMenu'

import './DropdownMenu.css'

export interface DropdownMenuProps {
  dropdown?: DropdownProps
  menu: BaseMenuProps
  onClick?: (info: string) => any
  children?: ReactNode
}
export const DropdownMenu = ({ dropdown = {}, menu, onClick, children }: DropdownMenuProps) => {
  const { popupRender, overlay, ...rest } = dropdown
  const dropdownProps = useMenuDropdown(rest)

  const renderPopup = (originNode: ReactNode) => {
    if (popupRender) return popupRender(originNode)
    if (overlay) return typeof overlay === 'function' ? overlay() : overlay
    return (
      <BaseMenu
        {...menu}
        onClick={(info) => {
          // antd 右键菜单会自行通知关闭。
          if (!usesAntDropdown(rest)) dropdownProps.onOpenChange(false, { source: 'menu' })
          onClick?.(info.key)
          menu.onClick?.(info)
        }}
      />
    )
  }

  return (
    <YakitDropdown {...dropdownProps} popupRender={renderPopup}>
      {children}
    </YakitDropdown>
  )
}
