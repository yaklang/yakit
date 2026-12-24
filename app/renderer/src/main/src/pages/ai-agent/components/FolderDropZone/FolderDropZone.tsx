import type { FC } from 'react'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { FileTreeColorful, FolderDropColorful, RocketColorful } from './icon'
import styles from './FolderDropZone.module.scss'

interface FolderDropZoneProps {
  mode: 'create' | 'open'
  dragging?: boolean
  onClick: () => void
}

const FolderDropZone: FC<FolderDropZoneProps> = ({ mode, dragging, onClick }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const create = mode === 'create'

  return (
    <button
      type="button"
      className={styles.zone}
      data-dragging={dragging}
      aria-label={t(create ? 'AIWorkspace.addWorkspace' : 'AIWorkspace.selectFolder')}
      onClick={onClick}
    >
      <span className={styles.illustration} aria-hidden="true">
        <FolderDropColorful />
        <RocketColorful className={styles.rocket} />
        <FileTreeColorful />
      </span>
      <span>{t(create ? 'AIWorkspace.unboundDropHint' : 'AIWorkspace.emptyPathDropHint')}</span>
      <span className={styles.action}>
        {t('AIWorkspace.or')}
        <span>{t(create ? 'AIWorkspace.unboundCreateHint' : 'AIWorkspace.uploadFolderHint')}</span>
      </span>
    </button>
  )
}

export default FolderDropZone
