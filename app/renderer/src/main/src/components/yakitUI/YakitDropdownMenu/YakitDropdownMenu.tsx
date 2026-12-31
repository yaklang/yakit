import { DropdownMenuPanel } from '@yakit-libs/yakit-ui'
import classNames from 'classnames'
import { memo, type ReactNode } from 'react'
import { YakitMenu, type YakitMenuProp } from '../YakitMenu/YakitMenu'
import { useMenuDropdown, usesAntDropdown, YakitDropdown, type YakitDropdownProps } from './YakitDropdown'
import styles from './YakitDropdownMenu.module.scss'

interface YakitDropdownMenuProps {
  dropdown?: YakitDropdownProps
  menu: YakitMenuProp
  children?: ReactNode
}

// 子菜单挂在同一弹层内，鼠标移入时父菜单不会提前关闭。
const submenuContainer = (trigger: HTMLElement) => trigger.closest<HTMLElement>('.yakit-dropdown') ?? document.body

// 0.3.0 的菜单暂不替换复杂样式、多选或子菜单，避免业务交互变化。
const canUseLibraryMenu = (menu: YakitMenuProp) =>
  !!menu.data?.length &&
  Object.keys(menu).every((key) => ['data', 'width', 'type', 'size', 'onClick'].includes(key)) &&
  menu.size !== 'rightMenu' &&
  menu.data.every((item) => item.type === 'divider' || (!item.children?.length && !item.noStyle))

export const YakitDropdownMenu = memo(({ dropdown = {}, menu, children }: YakitDropdownMenuProps) => {
  const dropdownProps = useMenuDropdown(dropdown)
  const antDropdown = usesAntDropdown(dropdown)
  const useLibraryMenu = !antDropdown && canUseLibraryMenu(menu)

  return (
    <YakitDropdown
      {...dropdownProps}
      rootClassName={classNames(styles['yakit-dropdown-menu'], dropdown.rootClassName)}
      popupRender={() =>
        useLibraryMenu ? (
          <div className={styles['library-menu']}>
            <DropdownMenuPanel
              style={{ minWidth: menu.width ?? 128 }}
              type={menu.type}
              selectable={false}
              items={menu.data?.map((item) =>
                item.type === 'divider'
                  ? { type: 'divider' }
                  : {
                      key: item.key,
                      label: item.label,
                      icon: item.itemIcon,
                      title: item.title,
                      disabled: item.disabled,
                      itemType: item.type,
                    },
              )}
              onClick={({ key, keyPath, domEvent }) => {
                menu.onClick?.({ key, keyPath, domEvent, item: domEvent.currentTarget })
                dropdownProps.onOpenChange(false, { source: 'menu' })
              }}
            />
          </div>
        ) : (
          <YakitMenu
            selectable={false}
            getPopupContainer={submenuContainer}
            {...menu}
            menuWrapperClassName={classNames(styles['yakit-dropdown-menu-div'], menu.menuWrapperClassName)}
            onClick={(info) => {
              menu.onClick?.(info)
              if (!menu.multiple && !antDropdown) dropdownProps.onOpenChange(false, { source: 'menu' })
            }}
          />
        )
      }
    >
      {children}
    </YakitDropdown>
  )
})
