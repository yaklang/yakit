import { useLayoutEffect, useMemo, useRef, useState, type FC } from 'react'
import classNames from 'classnames'
import { Tooltip } from 'antd'
import {
  DotsHorizontalOutlined,
  MessageCirclePlusOutlined,
  SearchOutlined,
  SearchXOutlined,
  TrashOutlined,
  XOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { DingTalkSocialColorful, FeishuSocialColorful } from '@yakit-libs/yakit-ui-icons/colorful'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import type { YakitMenuItemType } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitRadioButtons } from '@/components/yakitUI/YakitRadioButtons/YakitRadioButtons'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { AI_AGENT_HISTORY_AI_SOURCES } from '@/pages/ai-re-act/hooks/useGetChatDataStoreKey'
import ClearHistoryChatsButton, {
  useClearHistoryChats,
  type HistoryClearTarget,
} from '../../../historyChat/ClearHistoryChatsButton'
import type { AISession } from '../../../type/aiChat'
import type { SessionListDispatcher } from '../../../historyChat/HistoryChatList/hook/useSessionList'
import type { HistorySourceFilter } from '../../../historyChat/source'
import { isDefaultWorkspaceName } from '../../defaultWorkspace'
import { useCurrentWorkspace, useWorkspaceNames } from '../../currentWorkspace'
import type { SessionScope } from '../type'
import styles from './SessionSpaceToolbar.module.scss'

export interface SessionSpaceToolbarProps {
  scope: SessionScope
  search: string
  sessions: AISession[]
  visibleSessions: AISession[]
  dispatcher: Pick<SessionListDispatcher, 'setSessions' | 'resetPagination'>
  onScopeChange: (scope: SessionScope) => void
  onSearchChange: (search: string) => void
  onSearchReset: () => void
  onNewChat: () => void
  sourceFilter: HistorySourceFilter
  onSourceFilter: (filter: HistorySourceFilter) => void
  historyListReady?: boolean
}

const SessionSpaceToolbar: FC<SessionSpaceToolbarProps> = ({
  scope,
  search,
  sessions,
  visibleSessions,
  dispatcher,
  onScopeChange,
  onSearchChange,
  onSearchReset,
  onNewChat,
  sourceFilter,
  onSourceFilter,
  historyListReady = true,
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const [searchOpen, setSearchOpen] = useState(false)
  const [compact, setCompact] = useState(false)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const radioRef = useRef<HTMLDivElement>(null)
  const sourceRef = useRef<HTMLDivElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  const fullActionsWidthRef = useRef(0)
  const compactRef = useRef(false)
  const currentWorkspace = useCurrentWorkspace()
  const workspaceNames = useWorkspaceNames()
  const clearTarget: HistoryClearTarget = sourceFilter === 'local' && scope === 'space' ? 'workspace' : 'all'
  const currentWorkspaceId = Number(currentWorkspace?.id)
  const workSpaceId =
    clearTarget === 'workspace' && Number.isInteger(currentWorkspaceId) && currentWorkspaceId > 0
      ? currentWorkspaceId
      : undefined
  const includeUnboundWorkspace = workSpaceId != null && isDefaultWorkspaceName(currentWorkspace?.name)
  const closeSearch = () => {
    setSearchOpen(false)
    onSearchReset()
  }
  const toggleSearch = () => {
    if (searchOpen) closeSearch()
    else setSearchOpen(true)
  }

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current
    if (!toolbar || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const actions = actionsRef.current
      if (!compactRef.current && actions) fullActionsWidthRef.current = actions.offsetWidth
      const needed = fullActionsWidthRef.current
      if (!needed || toolbar.clientWidth === 0) return
      const radio = radioRef.current?.offsetWidth ?? 0
      const source = sourceRef.current
      const sourceWidth = source?.offsetWidth ?? 0
      const sourceMargin = source ? parseFloat(getComputedStyle(source).marginLeft) : 0
      const toolbarStyle = getComputedStyle(toolbar)
      const paddingLeft = parseFloat(toolbarStyle.paddingLeft)
      const paddingRight = parseFloat(toolbarStyle.paddingRight)
      const gapValue = parseFloat(toolbarStyle.columnGap || toolbarStyle.gap)
      const padding =
        (Number.isFinite(paddingLeft) ? paddingLeft : 0) + (Number.isFinite(paddingRight) ? paddingRight : 0)
      const gap = Number.isFinite(gapValue) ? gapValue : 0
      const margin = Number.isFinite(sourceMargin) ? sourceMargin : 0
      const available = toolbar.clientWidth - padding - radio - sourceWidth - margin - gap * 2
      const next = needed > available + 1
      if (next === compactRef.current) return
      compactRef.current = next
      setCompact(next)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(toolbar)
    measure()
    return () => observer.disconnect()
  }, [])

  const clearButtonProps = {
    sessions,
    visibleSessions,
    aiSource: AI_AGENT_HISTORY_AI_SOURCES,
    dispatcher,
    historySourceFilter: sourceFilter,
    enableHistorySourceFilter: true as const,
    clearTarget,
    workSpaceId,
    includeUnboundWorkspace,
    historyListReady,
    preciseSessionImages: true,
    workspaceNames,
    onSearchReset,
  }
  const { disabled: clearDisabled, menuData: clearMenuData } = useClearHistoryChats(clearButtonProps)
  const moreMenuData = useMemo(
    (): YakitMenuItemType[] => [
      {
        key: 'clear',
        label: t('HistoryChat.clearChats'),
        itemIcon: <TrashOutlined size={16} color="currentColor" />,
        disabled: clearDisabled,
        children: clearMenuData,
      },
      {
        key: 'new',
        label: t('HistoryChat.newChat'),
        itemIcon: <MessageCirclePlusOutlined size={16} color="currentColor" />,
      },
      {
        key: 'search',
        label: t('YakitInput.search'),
        itemIcon: searchOpen ? (
          <SearchXOutlined size={16} color="currentColor" />
        ) : (
          <SearchOutlined size={16} color="currentColor" />
        ),
      },
    ],
    [t, clearDisabled, clearMenuData, searchOpen],
  )
  const newChatButton = (
    <Tooltip title={t('HistoryChat.newChat')}>
      <YakitButton
        type="text2"
        aria-label={t('HistoryChat.newChat')}
        icon={<MessageCirclePlusOutlined color="currentColor" size={16} />}
        onClick={onNewChat}
      />
    </Tooltip>
  )
  const searchButton = (
    <YakitButton
      type="text2"
      icon={
        searchOpen ? (
          <SearchXOutlined color="currentColor" size={16} />
        ) : (
          <SearchOutlined color="currentColor" size={16} />
        )
      }
      aria-label={t('YakitInput.search')}
      onClick={toggleSearch}
    />
  )

  return (
    <>
      <div ref={toolbarRef} className={styles['toolbar']} data-toolbar>
        <div ref={radioRef} data-toolbar-radio>
          <YakitRadioButtons
            size="small"
            buttonStyle="solid"
            className={styles['scope-radio']}
            value={sourceFilter === 'local' ? scope : ''}
            onChange={(event) => onScopeChange(event.target.value as SessionScope)}
            options={[
              { label: t('SessionSpace.spaceSessions'), value: 'space' },
              { label: t('SessionSpace.all'), value: 'all' },
            ]}
          />
        </div>
        <div ref={sourceRef} className={styles['source-filter']} data-toolbar-source>
          {(
            [
              { key: 'feishu' as const, title: t('HistoryChat.feishuSessions'), icon: <FeishuSocialColorful /> },
              { key: 'dingtalk' as const, title: t('HistoryChat.dingtalkSessions'), icon: <DingTalkSocialColorful /> },
            ] as const
          ).map((item) => (
            <Tooltip key={item.key} title={item.title}>
              <YakitButton
                type="outline2"
                aria-label={item.title}
                className={classNames(styles['source-filter-item'], styles[`source-filter-item-${item.key}`], {
                  [styles['source-filter-item-active']]: sourceFilter === item.key,
                })}
                icon={item.icon}
                onClick={() => onSourceFilter(item.key)}
              />
            </Tooltip>
          ))}
        </div>
        <div ref={actionsRef} className={styles['toolbar-actions']} data-toolbar-actions>
          {compact ? (
            <YakitDropdownMenu
              dropdown={{ trigger: ['click'], placement: 'bottomRight' }}
              menu={{
                data: moreMenuData,
                onClick: ({ key }) => {
                  if (key === 'new') onNewChat()
                  if (key === 'search') toggleSearch()
                },
              }}
            >
              <YakitButton
                type="text2"
                aria-label={t('HistoryChatList.more')}
                icon={<DotsHorizontalOutlined color="currentColor" size={16} />}
              />
            </YakitDropdownMenu>
          ) : (
            <>
              <ClearHistoryChatsButton {...clearButtonProps} />
              {newChatButton}
              {searchButton}
            </>
          )}
        </div>
      </div>
      {searchOpen && (
        <div className={styles['search-row']}>
          <YakitInput
            wrapperClassName={styles['search-input']}
            prefix={<SearchOutlined className={styles['search-icon']} color="currentColor" />}
            placeholder={t('YakitInput.searchKeyWordPlaceholder')}
            allowClear
            autoFocus
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
          />
          <YakitButton
            type="text2"
            className={styles['search-close']}
            aria-label={t('YakitButton.close')}
            icon={<XOutlined color="currentColor" size={16} />}
            onClick={closeSearch}
          />
        </div>
      )}
    </>
  )
}

export default SessionSpaceToolbar
