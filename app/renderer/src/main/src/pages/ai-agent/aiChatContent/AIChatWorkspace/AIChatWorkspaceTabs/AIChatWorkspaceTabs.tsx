import React, { useEffect, useLayoutEffect, useRef } from 'react'
import { useMemoizedFn } from 'ahooks'
import classNames from 'classnames'
import { Tooltip } from 'antd'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import type { YakitMenuItemType } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { AITabsEnum } from '../../../defaultConstant'
import type { AITabsEnumType } from '../../../aiAgentType'
import type { AIAgentFilePreviewHighlight } from '../../type'
import type { FileNodeProps } from '@/pages/yakRunner/FileTree/FileTreeType'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import {
  BugOutlined,
  FlowOutlined,
  NewspaperOutlined,
  ScrollTextOutlined,
  XOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { FileDefault, KeyToIcon } from '@/pages/yakRunner/FileTree/icon'
import useListenWidth from '@/pages/pluginHub/hooks/useListenWidth'
import styles from '../AIChatWorkspace.module.scss'

export interface AIChatWorkspaceTab {
  key: string
  type: AITabsEnumType
  label: string
  file?: FileNodeProps
  /** 文件预览：搜索命中高亮 */
  fileHighlights?: AIAgentFilePreviewHighlight[]
  taskId?: string
  taskGoal?: string
  runtimeId?: string
  /** 打开漏洞页签后选中该条；表格消费后清空，避免粘性聚焦 */
  focusRiskId?: string
}

export interface AIChatWorkspaceTabsProps {
  tabs: AIChatWorkspaceTab[]
  activeKey: string
  onActiveChange: (key: string) => void
  onClose: (key: string) => void
  onCloseOthers: (key: string) => void
  onCloseRight: (key: string) => void
  onCloseAll: () => void
}

const TabIcons: Record<AITabsEnumType, React.ReactNode> = {
  [AITabsEnum.File_Preview]: null,
  [AITabsEnum.Task_Detail]: <ScrollTextOutlined color="currentColor" />,
  [AITabsEnum.HTTP]: <FlowOutlined color="currentColor" />,
  [AITabsEnum.Risk]: <BugOutlined color="currentColor" />,
  [AITabsEnum.Operation_Log]: <NewspaperOutlined color="currentColor" />,
}

const getFileTabIcon = (file?: FileNodeProps) => {
  const iconKey = file?.icon && KeyToIcon[file.icon] ? file.icon : FileDefault
  return <img src={KeyToIcon[iconKey].iconPath} alt="" />
}

/** 工作区页签栏：展示页签列表与右键关闭菜单（关闭/关闭其他/关闭右侧/关闭全部） */
export const AIChatWorkspaceTabs: React.FC<AIChatWorkspaceTabsProps> = React.memo((props) => {
  const { tabs, activeKey, onActiveChange, onClose, onCloseOthers, onCloseRight, onCloseAll } = props
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi', 'yakitRoute'])
  const tabBarRef = useRef<HTMLDivElement>(null)
  const tabListRef = useRef<HTMLDivElement>(null)
  const scrollbarRef = useRef<HTMLDivElement>(null)
  const viewportWidth = useListenWidth(tabBarRef)
  const contentWidth = useListenWidth(tabListRef)
  const frameRef = useRef<number | null>(null)
  const scrollSourceRef = useRef<HTMLDivElement | null>(null)
  const lastWriteRef = useRef<{ element: HTMLDivElement; left: number } | null>(null)

  const onTabScroll = useMemoizedFn(({ currentTarget }: React.UIEvent<HTMLDivElement>) => {
    // 忽略上一次同步触发的 scroll 事件，避免覆盖另一端刚刚发生的滚动。
    const lastWrite = lastWriteRef.current
    if (lastWrite?.element === currentTarget) {
      lastWriteRef.current = null
      if (lastWrite.left === currentTarget.scrollLeft) return
    }
    scrollSourceRef.current = currentTarget
    if (frameRef.current !== null) return

    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null
      const source = scrollSourceRef.current
      const target = source === tabBarRef.current ? scrollbarRef.current : tabBarRef.current
      // 新页签先扩大列表，等浮层的滚动范围一致后再同步。
      if (!source || !target || source.scrollWidth !== target.scrollWidth) return
      const left = source.scrollLeft
      if (target.scrollLeft === left) return
      lastWriteRef.current = { element: target, left }
      target.scrollLeft = left
    })
  })

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
    },
    [],
  )

  // 页签增减时，滚动范围可能先于浮层更新；以页签列表的实际位置为准。
  useLayoutEffect(() => {
    if (scrollbarRef.current && tabBarRef.current) scrollbarRef.current.scrollLeft = tabBarRef.current.scrollLeft
  }, [contentWidth, viewportWidth])

  /** 仅在 activeKey 实际变化时滚入可视区域；勿依赖 tabs 引用，避免打断用户滚轮或滚到旧激活页签 */
  useLayoutEffect(() => {
    const bar = tabBarRef.current
    if (!bar || !activeKey) return
    const items = bar.querySelectorAll<HTMLElement>('[data-tab-key]')
    if (items[items.length - 1]?.dataset.tabKey === activeKey) {
      bar.scrollLeft = bar.scrollWidth - bar.clientWidth
      return
    }
    Array.from(items)
      .find((item) => item.dataset.tabKey === activeKey)
      ?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [activeKey])

  /** 在页签栏上滚动鼠标滚轮时，将纵向 delta 转为横向滚动 */
  useEffect(() => {
    const el = tabBarRef.current
    const viewport = el?.parentElement
    if (!el || !viewport) return
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      if (el.scrollWidth <= el.clientWidth) return
      event.preventDefault()
      el.scrollLeft += event.deltaY
    }
    viewport.addEventListener('wheel', onWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', onWheel)
  }, [])

  const getTabContextMenu = useMemoizedFn((tabKey: string): YakitMenuItemType[] => {
    const index = tabs.findIndex((item) => item.key === tabKey)
    const hasRight = index >= 0 && index < tabs.length - 1
    return [
      { key: 'close', label: t('AIChatWorkspace.close') },
      { key: 'closeOthers', label: t('AIChatWorkspace.closeOthers') },
      { key: 'closeRight', label: t('AIChatWorkspace.closeRight'), disabled: !hasRight },
      { key: 'closeAll', label: t('AIChatWorkspace.closeAll') },
    ]
  })

  const onTabContextMenuClick = useMemoizedFn((action: string, tabKey: string) => {
    switch (action) {
      case 'close':
        onClose(tabKey)
        break
      case 'closeOthers':
        onCloseOthers(tabKey)
        break
      case 'closeRight':
        onCloseRight(tabKey)
        break
      case 'closeAll':
        onCloseAll()
        break
      default:
        break
    }
  })

  const onCloseTab = useMemoizedFn((event: React.MouseEvent, key: string) => {
    event.stopPropagation()
    onClose(key)
  })

  return (
    <div className={styles['workspace-tab-header']}>
      <div className={styles['workspace-tab-viewport']}>
        <div
          className={styles['workspace-tab-bar']}
          ref={tabBarRef}
          data-testid="workspace-tab-bar"
          onScroll={onTabScroll}
        >
          <div className={styles['workspace-tab-list']} ref={tabListRef}>
            {tabs.map((tab) => {
              const isActive = tab.key === activeKey
              return (
                <YakitDropdownMenu
                  key={tab.key}
                  menu={{
                    data: getTabContextMenu(tab.key),
                    width: 160,
                    size: 'rightMenu',
                    onClick: ({ key, domEvent }) => {
                      domEvent.preventDefault()
                      domEvent.stopPropagation()
                      onTabContextMenuClick(key, tab.key)
                    },
                  }}
                  dropdown={{
                    trigger: ['contextMenu'],
                    placement: 'bottomLeft',
                  }}
                >
                  <Tooltip title={tab.label} placement="top">
                    <div
                      data-tab-key={tab.key}
                      className={classNames(styles['workspace-tab'], {
                        [styles['workspace-tab-active']]: isActive,
                      })}
                      onClick={() => onActiveChange(tab.key)}
                    >
                      <div className={styles['workspace-tab-pill']}>
                        <div className={styles['workspace-tab-main']}>
                          <span className={styles['workspace-tab-icon']}>
                            {tab.type === AITabsEnum.File_Preview ? getFileTabIcon(tab.file) : TabIcons[tab.type]}
                          </span>
                          <span className={classNames(styles['workspace-tab-label'], 'content-ellipsis')}>
                            {tab.type === AITabsEnum.Task_Detail ? t('AIRightPanel.taskBoard') : tab.label}
                          </span>
                          {!isActive && <div className={styles['workspace-tab-fade']} aria-hidden="true" />}
                        </div>
                        <YakitButton
                          type="text2"
                          icon={<XOutlined size={16} color="currentColor" />}
                          className={styles['workspace-tab-close']}
                          aria-label={t('AIChatWorkspace.close')}
                          onClick={(event) => onCloseTab(event, tab.key)}
                        />
                      </div>
                    </div>
                  </Tooltip>
                </YakitDropdownMenu>
              )
            })}
          </div>
        </div>
        <div
          className={styles['workspace-tab-scrollbar']}
          ref={scrollbarRef}
          hidden={!tabs.length || !viewportWidth || contentWidth <= viewportWidth}
          data-testid="workspace-tab-scrollbar"
          aria-hidden="true"
          tabIndex={-1}
          onScroll={onTabScroll}
        >
          <div style={{ width: contentWidth }} />
        </div>
      </div>
      {tabs.length > 0 && (
        <Tooltip title={t('AIChatWorkspace.closeAll')}>
          <YakitButton
            type="text2"
            icon={<XOutlined size={16} color="currentColor" />}
            aria-label={t('AIChatWorkspace.closeAll')}
            onClick={onCloseAll}
          />
        </Tooltip>
      )}
    </div>
  )
})
