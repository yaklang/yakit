import { MessageCircleDotOutlined, MessageCircleWarningOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { PointSolid } from '@yakit-libs/yakit-ui-icons/solid'
import type { SessionItemKind } from './type'
import styles from './SessionStatusIcon.module.scss'

export const SessionStatusIcon = ({ kind }: { kind: SessionItemKind }) => {
  switch (kind) {
    case 'running':
      return <PointSolid size={16} color="var(--Colors-Use-Success-Primary)" />
    case 'error':
      return <MessageCircleWarningOutlined size={16} color="var(--Colors-Use-Error-Primary)" />
    case 'review':
      return (
        <span className={styles.icon}>
          <MessageCircleDotOutlined color="currentColor" size={16} />
          <span className={styles.badge} />
        </span>
      )
    default:
      return <MessageCircleDotOutlined color="currentColor" size={16} />
  }
}
