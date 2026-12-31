import { Dropdown } from '@yakit-libs/yakit-ui'
import { Dropdown as AntDropdown, type DropdownProps } from 'antd'
import classNames from 'classnames'
import { useState } from 'react'
import { normalizeDropdownProps } from '@/utils/antdCompat'
import styles from './YakitDropdownMenu.module.scss'

export type YakitDropdownProps = Omit<DropdownProps, 'overlay'>

// 右键菜单要跟随鼠标坐标，组件库目前只能贴着触发元素定位。
export const usesAntDropdown = ({ trigger, align, menu }: YakitDropdownProps) =>
  trigger?.includes('contextMenu') || !!align || !!menu

// 自定义菜单需要在选中时主动关闭，同时兼容旧版 visible 写法。
export const useMenuDropdown = ({ open, visible, onOpenChange, onVisibleChange, ...props }: YakitDropdownProps) => {
  const [innerOpen, setInnerOpen] = useState(false)
  const handleOpenChange: NonNullable<YakitDropdownProps['onOpenChange']> = (next, info) => {
    setInnerOpen(next)
    onOpenChange?.(next, info)
    onVisibleChange?.(next)
  }
  return { ...props, open: open ?? visible ?? innerOpen, onOpenChange: handleOpenChange }
}

export const YakitDropdown = (props: YakitDropdownProps) => {
  if (usesAntDropdown(props)) return <AntDropdown {...props} />
  const {
    menu: _menu,
    arrow,
    autoAdjustOverflow,
    rootClassName,
    destroyOnHidden,
    ...rest
  } = normalizeDropdownProps(props)

  return (
    <Dropdown
      {...rest}
      arrow={!!arrow}
      autoAdjustOverflow={autoAdjustOverflow !== false}
      destroyOnHidden={destroyOnHidden ?? true}
      rootClassName={classNames(styles.popup, rootClassName)}
    />
  )
}
