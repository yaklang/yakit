import type { FC } from 'react'
import { Draggable } from '@hello-pangea/dnd'
import { useCreation } from 'ahooks'
import { Tooltip } from 'antd'
import classNames from 'classnames'
import { BoxOutlined, CodepenOutlined, MessageCircleTextOutlined, XOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { SessionStatusIcon } from '@/pages/ai-agent/aiWorkspace/SessionSpace/SessionStatusIcon'
import { useAISessionStatus } from '@/pages/ai-agent/aiWorkspace/SessionSpace/useAISessionStatus'
import { YakitRoute } from '@/enums/yakitRoute'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { firstTabRouteIcons } from '@/routes/firstTabRouteIcons'
import { SubTabCountDropdown } from '../SubTabCountDropdown'
import { getItemStyle } from '../getItemStyle'
import type { MemfitTabItemProps } from './type'
import tabStyles from '../MainOperatorContent.module.scss'
import styles from './MemfitTabItem.module.scss'

const tooltipClassNames = { root: tabStyles['toolTip-overlay'] }
const tooltipStyles = {
  root: { maxWidth: '50vw' },
  body: { whiteSpace: 'normal', overflowWrap: 'anywhere' },
} as const

const tagLayouts = new WeakMap<Element, { slots: Set<HTMLDivElement>; disconnect: () => void }>()
const tagMinWidth = 24
const tagMarginLeft = 4
const tagContentGap = 4

const registerTagSlot = (slot: HTMLDivElement | null) => {
  const bar = slot?.closest(`.${tabStyles['tab-menu-first-bar']}`)
  if (!slot || !bar) return
  let layout = tagLayouts.get(bar)
  if (!layout) {
    const slots = new Set<HTMLDivElement>()
    const fitTags = () => {
      // 先恢复完整内容再统一测量，避免上一次收起文字后无法重新展开。
      for (const slot of slots) {
        slot.hidden = false
        slot.removeAttribute('data-icon-only')
      }
      const widths = Array.from(slots, (slot) => [slot, slot.getBoundingClientRect().width] as const)
      for (const [slot, width] of widths) {
        const tagWidth = width - tagMarginLeft
        if (tagWidth < tagMinWidth) slot.hidden = true
        else if (tagWidth <= tagMinWidth + tagContentGap) slot.toggleAttribute('data-icon-only', true)
      }
    }
    const resize = new ResizeObserver(fitTags)
    resize.observe(bar)
    const changes = new MutationObserver(fitTags)
    changes.observe(bar, { subtree: true, childList: true, characterData: true, attributeFilter: ['class'] })
    layout = {
      slots,
      disconnect: () => {
        resize.disconnect()
        changes.disconnect()
      },
    }
    tagLayouts.set(bar, layout)
  }
  layout.slots.add(slot)
  return () => {
    layout.slots.delete(slot)
    if (layout.slots.size === 0) {
      layout.disconnect()
      tagLayouts.delete(bar)
    }
  }
}

const MemfitTabItem: FC<MemfitTabItemProps> = (props) => {
  const { className, index, item, currentTabKey, onSelect, onRemove, onContextMenu, isFixed } = props
  const session = item.pageParams?.aiAgentPageInfo?.session
  const sessionStatus = useAISessionStatus(
    item.route === YakitRoute.AI_Agent && session?.SessionID && !session.isDraftSession ? session : undefined,
  )
  const { t, i18nRefresh } = useI18nNamespaces(['yakitRoute', 'layout'])
  const { route, routeKey, verbose, verboseKey } = item
  const title = useCreation(() => (verboseKey ? t(verboseKey) : verbose || ''), [verboseKey, verbose, i18nRefresh])
  const tooltipTitle = [title, sessionStatus?.tabLabel].filter(Boolean).join(' · ')
  const active = useCreation(() => routeKey === currentTabKey, [routeKey, currentTabKey])
  const TagIcon = sessionStatus?.focusMode ? BoxOutlined : CodepenOutlined
  const icon =
    sessionStatus && sessionStatus.status !== 'idle' ? (
      <SessionStatusIcon kind={sessionStatus.status} />
    ) : route === YakitRoute.AI_Agent && !isFixed ? (
      <MessageCircleTextOutlined size={16} color="currentColor" />
    ) : (
      firstTabRouteIcons[route]
    )

  const content = (
    <>
      <div className={styles.label}>
        {icon && (
          <span className={styles.icon} data-session-status={sessionStatus?.status} aria-hidden="true">
            {icon}
          </span>
        )}
        <span className={styles.title}>{title}</span>
        <SubTabCountDropdown item={item} onSelect={onSelect} />
      </div>
      {sessionStatus?.tabLabel && (
        <div className={styles.tagSlot} ref={registerTagSlot}>
          <YakitTag
            className={classNames(styles.context, { [styles.workspaceTag]: !sessionStatus.focusMode })}
            size="small"
            color={sessionStatus.focusMode ? 'yellow' : 'blue'}
            fullRadius
            border={false}
          >
            <TagIcon size={12} color="currentColor" />
            <span>{sessionStatus.tabLabel}</span>
          </YakitTag>
        </div>
      )}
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
      <Tooltip
        title={tooltipTitle}
        classNames={tooltipClassNames}
        styles={tooltipStyles}
        destroyOnHidden
        placement="top"
      >
        <div
          data-session-label={sessionStatus?.tabLabel ? true : undefined}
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
        <Tooltip
          title={tooltipTitle}
          classNames={tooltipClassNames}
          styles={tooltipStyles}
          destroyOnHidden
          placement="top"
        >
          <div
            ref={provided.innerRef}
            data-session-label={sessionStatus?.tabLabel ? true : undefined}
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
