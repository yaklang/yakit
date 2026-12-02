import type { FC } from 'react'
import { Draggable } from '@hello-pangea/dnd'
import { useCreation } from 'ahooks'
import { Tooltip } from 'antd'
import classNames from 'classnames'
import { MessageCircleTextOutlined, XOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitRoute } from '@/enums/yakitRoute'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { firstTabRouteIcons } from '@/routes/firstTabRouteIcons'
import { SubTabCountDropdown } from '../SubTabCountDropdown'
import { getItemStyle } from '../getItemStyle'
import type { MemfitTabItemProps } from './type'
import tabStyles from '../MainOperatorContent.module.scss'
import styles from './MemfitTabItem.module.scss'

const tooltipClassNames = { root: tabStyles['toolTip-overlay'] }

const MemfitTabItem: FC<MemfitTabItemProps> = (props) => {
  const { className, index, item, currentTabKey, onSelect, onRemove, onContextMenu, isFixed } = props
  const { t, i18nRefresh } = useI18nNamespaces(['yakitRoute', 'layout'])
  const { route, routeKey, verbose, verboseKey } = item
  const title = useCreation(() => (verboseKey ? t(verboseKey) : verbose || ''), [verboseKey, verbose, i18nRefresh])
  const active = useCreation(() => routeKey === currentTabKey, [routeKey, currentTabKey])
  const icon =
    route === YakitRoute.AI_Agent && !isFixed ? (
      <MessageCircleTextOutlined size={16} color="currentColor" />
    ) : (
      firstTabRouteIcons[route]
    )

  const content = (
    <>
      <div className={styles.label}>
        {icon && (
          <span className={styles.icon} aria-hidden="true">
            {icon}
          </span>
        )}
        <span className={styles.title}>{title}</span>
        <SubTabCountDropdown item={item} onSelect={onSelect} />
      </div>
      {!isFixed && (
        <YakitButton
          type="text2"
          icon={<XOutlined size={16} color="currentColor" />}
          className={styles.close}
          aria-label={t('MainOperatorContent.closeCurrentTab')}
          onClick={(event) => {
            event.stopPropagation()
            onRemove(item)
          }}
        />
      )}
    </>
  )

  if (isFixed) {
    return (
      <Tooltip title={title} classNames={tooltipClassNames} destroyOnHidden placement="top">
        <div
          className={classNames(className, styles.tab, { [styles.active]: active })}
          onClick={() => onSelect(item, item.routeKey)}
        >
          {content}
        </div>
      </Tooltip>
    )
  }

  return (
    <Draggable draggableId={item.routeKey} index={index}>
      {(provided, snapshot) => (
        <Tooltip title={title} classNames={tooltipClassNames} destroyOnHidden placement="top">
          <div
            ref={provided.innerRef}
            {...provided.draggableProps}
            {...provided.dragHandleProps}
            style={getItemStyle(snapshot.isDragging, provided.draggableProps.style)}
            className={classNames(className, styles.tab, {
              [styles.active]: active,
              [styles.dragging]: snapshot.isDragging,
            })}
            onClick={() => onSelect(item, item.routeKey)}
            onContextMenu={onContextMenu}
          >
            {content}
          </div>
        </Tooltip>
      )}
    </Draggable>
  )
}

export default MemfitTabItem
