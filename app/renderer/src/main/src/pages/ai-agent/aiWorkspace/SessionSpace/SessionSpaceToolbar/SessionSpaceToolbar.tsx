import { useState, type FC } from 'react'
import { MessageCirclePlusOutlined, SearchOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitRadioButtons } from '@/components/yakitUI/YakitRadioButtons/YakitRadioButtons'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { SessionScope } from '../type'
import styles from './SessionSpaceToolbar.module.scss'

export interface SessionSpaceToolbarProps {
  scope: SessionScope
  search: string
  onScopeChange: (scope: SessionScope) => void
  onSearchChange: (search: string) => void
  onNewChat: () => void
}

const SessionSpaceToolbar: FC<SessionSpaceToolbarProps> = ({
  scope,
  search,
  onScopeChange,
  onSearchChange,
  onNewChat,
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const [searchOpen, setSearchOpen] = useState(false)

  return (
    <>
      <div className={styles['toolbar']}>
        <YakitRadioButtons
          size="small"
          buttonStyle="solid"
          className={styles['scope-radio']}
          value={scope}
          onChange={(event) => onScopeChange(event.target.value as SessionScope)}
          options={[
            { label: t('SessionSpace.spaceSessions'), value: 'space' },
            { label: t('SessionSpace.all'), value: 'all' },
          ]}
        />
        <div className={styles['toolbar-actions']}>
          <YakitButton
            type="text"
            icon={<MessageCirclePlusOutlined color="currentColor" size={16} />}
            onClick={onNewChat}
          >
            {t('HistoryChat.newChat')}
          </YakitButton>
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
