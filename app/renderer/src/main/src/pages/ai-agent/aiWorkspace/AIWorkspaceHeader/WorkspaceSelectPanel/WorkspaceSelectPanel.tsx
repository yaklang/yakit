import type { FC, MouseEvent } from 'react'
import classNames from 'classnames'
import { CodepenOutlined, PencilAltOutlined, PlusOutlined, TrashOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { WorkspaceItem } from '../type'
import styles from './WorkspaceSelectPanel.module.scss'

export interface WorkspaceSelectPanelProps {
  workspaces: WorkspaceItem[]
  selectedId?: string
  onSelect: (item: WorkspaceItem) => void
  onCreate: () => void
}

const WorkspaceSelectPanel: FC<WorkspaceSelectPanelProps> = ({ workspaces, selectedId, onSelect, onCreate }) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])

  return (
    <div className={styles['workspace-panel']}>
      <div className={styles['panel-header']}>
        <CodepenOutlined size={16} color="currentColor" />
        {t('AIWorkspace.switchWorkspace')}
      </div>
      <div className={styles['panel-list']}>
        {workspaces.map((item) => {
          const selected = item.id === selectedId
          const subtitle = [
            t('AIWorkspace.folderCount', { count: item.folderCount }),
            item.activeCount > 0
              ? t('AIWorkspace.activeSessionCount', { count: item.activeCount })
              : t('AIWorkspace.sessionCount', { count: item.sessionCount }),
          ].join(' · ')
          const handleAction = (event: MouseEvent) => event.stopPropagation()

          return (
            <div
              key={item.id}
              role="option"
              aria-selected={selected}
              className={classNames(styles['panel-item'], { [styles['panel-item-selected']]: selected })}
              onClick={() => onSelect(item)}
            >
              <div className={styles['item-main']}>
                <div className={classNames(styles['item-name'], 'yakit-content-single-ellipsis')} title={item.name}>
                  {item.name}
                </div>
                <div className={styles['item-subtitle']}>{subtitle}</div>
              </div>
              <div className={styles['item-actions']}>
                <YakitButton
                  type="text2"
                  size="small"
                  icon={<PencilAltOutlined color="currentColor" />}
                  aria-label={t('YakitButton.edit')}
                  onClick={handleAction}
                />
                <YakitButton
                  type="text2"
                  size="small"
                  aria-label={t('YakitButton.delete')}
                  onClick={handleAction}
                  className={styles['actions-delete']}
                  icon={<TrashOutlined color="currentColor" />}
                />
              </div>
            </div>
          )
        })}
      </div>
      <YakitButton type="text" className={styles['panel-create']} onClick={onCreate}>
        <PlusOutlined size={16} color="currentColor" />
        {t('AIWorkspace.addWorkspace')}
      </YakitButton>
    </div>
  )
}

export default WorkspaceSelectPanel
