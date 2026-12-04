import { useState, type FC } from 'react'
import classNames from 'classnames'
import { Tooltip } from 'antd'
import { MessageCirclePlusOutlined, SearchOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { DingTalkSocialColorful, FeishuSocialColorful } from '@yakit-libs/yakit-ui-icons/colorful'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitRadioButtons } from '@/components/yakitUI/YakitRadioButtons/YakitRadioButtons'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { AI_AGENT_HISTORY_AI_SOURCES } from '@/pages/ai-re-act/hooks/useGetChatDataStoreKey'
import ClearHistoryChatsButton from '../../../historyChat/ClearHistoryChatsButton'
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
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const [searchOpen, setSearchOpen] = useState(false)
  const currentWorkspace = useCurrentWorkspace()
  const workspaceNames = useWorkspaceNames()
  const currentWorkspaceId = Number(currentWorkspace?.id)
  const workSpaceId =
    sourceFilter === 'local' && scope === 'space' && Number.isInteger(currentWorkspaceId) && currentWorkspaceId > 0
      ? currentWorkspaceId
      : undefined
  const includeUnboundWorkspace = workSpaceId != null && isDefaultWorkspaceName(currentWorkspace?.name)

  return (
    <>
      <div className={styles['toolbar']}>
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
        <div className={styles['source-filter']}>
          {(
            [
              { key: 'feishu' as const, title: t('HistoryChat.feishuSessions'), icon: <FeishuSocialColorful /> },
              { key: 'dingtalk' as const, title: t('HistoryChat.dingtalkSessions'), icon: <DingTalkSocialColorful /> },
            ] as const
          ).map((item) => (
            <Tooltip key={item.key} title={item.title}>
              <button
                type="button"
                aria-label={item.title}
                className={classNames(styles['source-filter-item'], styles[`source-filter-item-${item.key}`], {
                  [styles['source-filter-item-active']]: sourceFilter === item.key,
                })}
                onClick={() => onSourceFilter(item.key)}
              >
                {item.icon}
              </button>
            </Tooltip>
          ))}
        </div>
        <div className={styles['toolbar-actions']}>
          <ClearHistoryChatsButton
            sessions={sessions}
            visibleSessions={visibleSessions}
            aiSource={AI_AGENT_HISTORY_AI_SOURCES}
            dispatcher={dispatcher}
            historySourceFilter={sourceFilter}
            enableHistorySourceFilter
            workSpaceId={workSpaceId}
            includeUnboundWorkspace={includeUnboundWorkspace}
            workspaceNames={workspaceNames}
            onSearchReset={onSearchReset}
          />
          <Tooltip title={t('HistoryChat.newChat')}>
            <YakitButton
              type="text2"
              aria-label={t('HistoryChat.newChat')}
              icon={<MessageCirclePlusOutlined color="currentColor" size={16} />}
              onClick={onNewChat}
            />
          </Tooltip>
          <YakitButton
            type="text2"
            icon={<SearchOutlined color="currentColor" size={16} />}
            aria-label={t('YakitInput.search')}
            isActive={searchOpen}
            onClick={() => setSearchOpen((open) => !open)}
          />
        </div>
      </div>
      {searchOpen && (
        <div className={styles['search-row']}>
          <YakitInput
            prefix={<SearchOutlined className={styles['search-icon']} color="currentColor" />}
            placeholder={t('YakitInput.searchKeyWordPlaceholder')}
            allowClear
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>
      )}
    </>
  )
}

export default SessionSpaceToolbar
