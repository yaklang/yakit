import type { FC, MouseEvent } from 'react'
import classNames from 'classnames'
import { Tooltip } from 'antd'
import {
  CheckOutlined,
  CodepenOutlined,
  PencilOutlined,
  PlusOutlined,
  TrashOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { WorkspaceItem } from '../type'
import { UNBOUND_WORKSPACE_ID, workspaceDisplayName } from '../../defaultWorkspace'
import styles from './WorkspaceSelectPanel.module.scss'

export interface WorkspaceSelectPanelProps {
  workspaces: WorkspaceItem[]
  selectedId?: string
  loaded?: boolean
  onSelect: (item: WorkspaceItem) => void
  onCreate: () => void
  onEdit: (item: WorkspaceItem) => void
  onDelete: (item: WorkspaceItem) => void
}

const WorkspaceSelectPanel: FC<WorkspaceSelectPanelProps> = ({
  workspaces,
  selectedId,
  loaded = false,
  onSelect,
  onCreate,
  onEdit,
  onDelete,
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])

  return (
    <div className={styles['workspace-panel']}>
      <div className={styles['panel-header']}>
        <CodepenOutlined size={16} color="currentColor" />
        {t('AIWorkspace.switchWorkspace')}
      </div>
      <div className={styles['panel-list']}>
        {loaded && workspaces.length === 0 && <div className={styles['panel-empty']}>{t('AIWorkspace.empty')}</div>}
        {workspaces.map((item) => {
          const selected = item.id === selectedId
          const displayName = workspaceDisplayName(item.name, t)
          const isUnbound = item.id === UNBOUND_WORKSPACE_ID
          const subtitle = [
            isUnbound
              ? item.sessionCount != null
                ? t('AIWorkspace.sessionCount', { count: item.sessionCount })
                : ''
              : t('AIWorkspace.folderCount', { count: item.folderCount }),
            (item.activeCount ?? 0) > 0 ? t('AIWorkspace.activeSessionCount', { count: item.activeCount }) : '',
          ]
            .filter(Boolean)
            .join(' · ')

          return (
            <div
              key={item.id}
              role="option"
              tabIndex={0}
              aria-selected={selected}
              className={classNames(styles['panel-item'], { [styles['panel-item-selected']]: selected })}
              onClick={() => onSelect(item)}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                onSelect(item)
              }}
            >
              <div className={styles['item-main']}>
                <div className={classNames(styles['item-name'], 'yakit-content-single-ellipsis')} title={displayName}>
                  {displayName}
                </div>
                <div className={styles['item-subtitle']}>{subtitle}</div>
              </div>
              {selected && (
                <CheckOutlined
                  className={classNames(styles['item-check'], { [styles['item-check-no-subtitle']]: !subtitle })}
                  size={16}
                  color="currentColor"
                />
              )}
              {item.id !== UNBOUND_WORKSPACE_ID && (
                <div className={styles['item-actions']} onClick={(event) => event.stopPropagation()}>
                  <Tooltip title={t('AIWorkspace.editWorkspace')}>
                    <YakitButton
                      type="text2"
                      className={styles['item-action']}
                      aria-label={t('AIWorkspace.editWorkspace')}
                      onClick={(event: MouseEvent) => {
                        event.stopPropagation()
                        onEdit(item)
                      }}
                    >
                      <PencilOutlined size={14} color="currentColor" />
                    </YakitButton>
                  </Tooltip>
                  <Tooltip title={t('AIWorkspace.deleteWorkspace')}>
                    <YakitButton
                      type="text2"
                      className={classNames(styles['item-action'], styles['item-action-danger'])}
                      aria-label={t('AIWorkspace.deleteWorkspace')}
                      onClick={(event: MouseEvent) => {
                        event.stopPropagation()
                        onDelete(item)
                      }}
                    >
                      <TrashOutlined size={14} color="currentColor" />
                    </YakitButton>
                  </Tooltip>
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div className={styles['panel-footer']}>
        <YakitButton type="text" className={styles['panel-action']} onClick={onCreate}>
          <PlusOutlined size={16} color="currentColor" />
          {t('AIWorkspace.addWorkspace')}
        </YakitButton>
      </div>
    </div>
  )
}

export default WorkspaceSelectPanel
