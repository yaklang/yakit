import React, { useRef, useState } from 'react'
import type { FC, ReactNode } from 'react'
import { useMemoizedFn } from 'ahooks'
import classNames from 'classnames'
import { Tooltip } from 'antd'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import ContextDetailPopover from '@/pages/ai-agent/aiChatContent/AIContextToken/ContextDetailPopover'
import {
  BugOutlined,
  ChromeOutlined,
  CodepenOutlined,
  CogOutlined,
  DocumentTextOutlined,
  ExportOutlined,
  FlagOutlined,
  FlowOutlined,
  FolderOutlined,
  GitPullRequestCreateArrowOutlined,
  ScrollTextOutlined,
  SmViewGridAddOutlined,
  TerminalOutlined,
  TimelineOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import type { AIRightPanelMenuKey } from '../type'
import styles from '../AIRightPanel.module.scss'

/** 菜单项定义：key 为唯一标识（React key 用），labelKey 为 i18n 文案 key，icon 为入口图标 */
export interface MenuItemDef {
  key: AIRightPanelMenuKey
  labelKey: string
  icon: ReactNode
  total?: number
}

type MainMenuEntry = MenuItemDef | { key: 'context-detail'; labelKey: string; content: ReactNode }

/** 小屏「更多」：时间线 + 标题栏三个入口（查看日志 / 导出日志 / 设置） */
export const MORE_MENUS: MenuItemDef[] = [
  { key: 'ai-settings', labelKey: 'AIRightPanel.aiSettings', icon: <CogOutlined /> },
  { key: 'timeline', labelKey: 'AIRightPanel.timeline', icon: <TimelineOutlined /> },
  { key: 'export-log', labelKey: 'AIRightPanel.exportLog', icon: <ExportOutlined /> },
  { key: 'view-log', labelKey: 'AIRightPanel.viewLog', icon: <DocumentTextOutlined /> },
]

/** 主菜单：数据卡片下方常驻展示的功能入口（正常态与小屏态共用，小屏态仅渲染图标） */
export const MAIN_MENUS: MainMenuEntry[] = [
  { key: 'task-board', labelKey: 'AIRightPanel.taskBoard', icon: <ScrollTextOutlined /> },
  {
    key: 'context-detail',
    labelKey: 'AIContextToken.dataDetails',
    content: (
      <ContextDetailPopover iconOnly buttonProps={{ type: 'text2', className: styles['context-detail-icon'] }} />
    ),
  },
  { key: 'workspace', labelKey: 'AIRightPanel.workspace', icon: <CodepenOutlined /> },
  { key: 'code-review', labelKey: 'CodingReview.title', icon: <GitPullRequestCreateArrowOutlined /> },
  { key: 'load-skills', labelKey: 'AIRightPanel.loadSkills', icon: <SmViewGridAddOutlined /> },
  { key: 'timeline', labelKey: 'AIRightPanel.timeline', icon: <TimelineOutlined /> },
  { key: 'browser', labelKey: 'AIRightPanel.browserInstances', icon: <ChromeOutlined /> },
  { key: 'background-tasks', labelKey: 'AIRightPanel.backgroundTasks', icon: <TerminalOutlined /> },
  { key: 'task-list', labelKey: 'AIRightPanel.taskList', icon: <FlagOutlined /> },
]

/** 小屏产出入口：大屏已迁到本次产出卡片，小屏仍走图标菜单 */
export const SMALL_OUTPUT_MENUS: MenuItemDef[] = [
  { key: 'traffic', labelKey: 'AIRightPanel.traffic', icon: <FlowOutlined /> },
  { key: 'risk', labelKey: 'AIRightPanel.risk', icon: <BugOutlined /> },
  { key: 'ai-files', labelKey: 'AIRightPanel.aiFiles', icon: <FolderOutlined /> },
]

export interface MenuItemProps {
  icon: ReactNode
  label: string
  small?: boolean
  secondary?: boolean
  suffix?: ReactNode
  smallBadge?: number
  smallBadgeRisk?: boolean
  onClick?: () => void
}

export const MenuItem: FC<MenuItemProps> = React.memo(
  ({ icon, label, small, secondary, suffix, smallBadge, smallBadgeRisk, onClick }) => {
    const [tooltipOpen, setTooltipOpen] = useState(false)
    const tooltipDismissedRef = useRef(false)

    const handleMouseEnter = useMemoizedFn(() => {
      setTooltipOpen(!!small && !tooltipDismissedRef.current)
    })
    const handleMouseLeave = useMemoizedFn(() => {
      tooltipDismissedRef.current = false
      setTooltipOpen(false)
    })

    const onItemClick = useMemoizedFn(() => {
      // 点击可能让大屏切为小屏；鼠标移出前不因新入口的悬停事件重新显示提示。
      tooltipDismissedRef.current = true
      setTooltipOpen(false)
      if (onClick) {
        onClick()
      }
    })

    // 菜单容器和交互行为在两种尺寸下相同，具体内容由大小屏分支分别生成。
    const renderMenuContainer = (children: ReactNode, className?: string) => (
      <div
        className={classNames(styles['menu-item'], className)}
        aria-label={label}
        onClick={onItemClick}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        {children}
      </div>
    )

    // 正常态使用独立的文案和右侧 suffix，不渲染小屏专用结构。
    const renderNormalContent = () =>
      renderMenuContainer(
        <>
          <div className={styles['menu-item-base']}>
            <span className={classNames(styles['menu-item-icon'], secondary && styles['menu-item-icon-secondary'])}>
              {icon}
            </span>
            <span className={classNames(styles['menu-item-label'], secondary && styles['menu-item-label-secondary'])}>
              {label}
            </span>
          </div>
          {suffix}
        </>,
      )

    // 小屏态只保留图标和可选角标，不渲染正常态文案或 suffix。
    const renderSmallContent = () =>
      renderMenuContainer(
        <div className={styles['menu-item-base']}>
          <span
            className={classNames(
              styles['menu-item-icon'],
              styles['menu-item-icon-small'],
              secondary && styles['menu-item-icon-secondary'],
            )}
          >
            {icon}
            {smallBadge && (
              <span
                className={classNames(
                  styles['count-badge'],
                  smallBadgeRisk && styles['count-badge-risk'],
                  smallBadge > 99 && styles['count-badge-overflow'],
                )}
                aria-label={`${label} ${smallBadge}`}
              >
                {Math.min(smallBadge, 99)}
              </span>
            )}
          </span>
        </div>,
        styles['menu-item-small'],
      )

    return small ? (
      <Tooltip key={label} title={label} placement="left" open={tooltipOpen}>
        {renderSmallContent()}
      </Tooltip>
    ) : (
      renderNormalContent()
    )
  },
)

export interface AIContextMenuListProps {
  menus: MainMenuEntry[]
  small: boolean
  onMenuClick: (key: AIRightPanelMenuKey) => void
}

/** 主菜单区容器：panel-top + menu-group，两种模式共用 */
const AIContextMenuList: FC<AIContextMenuListProps> = ({ menus, small, onMenuClick }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const renderMenuSuffix = ({ total }: MenuItemDef) => {
    if (!total) return null
    return (
      <YakitTag fullRadius color="white" border={false}>
        {total}
      </YakitTag>
    )
  }

  return (
    <div className={classNames(styles['panel-top'], { [styles['panel-top-small']]: small })}>
      <div className={styles['menu-group']}>
        {menus.map((item) => {
          const label = t(item.labelKey)
          if ('content' in item) {
            return (
              <Tooltip key={item.key} title={label} placement="left">
                <div>{item.content}</div>
              </Tooltip>
            )
          }
          return (
            <MenuItem
              key={item.key}
              icon={item.icon}
              label={label}
              small={small}
              suffix={renderMenuSuffix(item)}
              smallBadge={small && (item.total ?? 0) > 0 ? item.total : undefined}
              smallBadgeRisk={item.key === 'risk'}
              onClick={() => onMenuClick(item.key)}
            />
          )
        })}
      </div>
    </div>
  )
}

export default AIContextMenuList
