import type { FC } from 'react'
import classNames from 'classnames'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { SessionStatusFilter as SessionStatusFilterValue } from '../type'
import styles from './SessionStatusFilter.module.scss'

export interface SessionStatusFilterProps {
  value: SessionStatusFilterValue
  totalCount: number
  activeCount: number
  idleCount: number
  onChange: (value: SessionStatusFilterValue) => void
}

const SessionStatusFilter: FC<SessionStatusFilterProps> = ({ value, totalCount, activeCount, idleCount, onChange }) => {
  const { t } = useI18nNamespaces(['aiAgent'])

  return (
    <div className={styles['status-filter']} role="tablist" aria-label={t('SessionSpace.statusFilter')}>
      <div className={classNames(styles['status-thumb'], styles[`status-thumb-${value}`])} aria-hidden="true" />
      <StatusFilterItem
        active={value === 'all'}
        label={t('SessionSpace.unlimited')}
        count={totalCount}
        onClick={() => onChange('all')}
      />
      <StatusFilterItem
        active={value === 'active'}
        label={t('SessionSpace.active')}
        count={activeCount}
        onClick={() => onChange('active')}
      />
      <StatusFilterItem
        active={value === 'idle'}
        label={t('SessionSpace.inactive')}
        count={idleCount}
        onClick={() => onChange('idle')}
      />
    </div>
  )
}

const StatusFilterItem: FC<{
  active: boolean
  label: string
  count: number
  onClick: () => void
}> = ({ active, label, count, onClick }) => (
  <div
    role="tab"
    aria-selected={active}
    className={classNames(styles['status-item'], { [styles['status-item-active']]: active })}
    onClick={onClick}
  >
    {label}
    <span className={styles['status-count']}>{count}</span>
  </div>
)

export default SessionStatusFilter
