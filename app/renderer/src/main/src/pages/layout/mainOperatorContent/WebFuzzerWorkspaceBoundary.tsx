import { type FC, type ReactNode, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { LockClosedOutlined, RefreshOutlined, SparklesOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { watchWorkspace, workspacePhase } from '@/store/webFuzzerHandoff'
import styles from './MainOperatorContent.module.scss'

const SHOW_DELAY_MS = 180
const MIN_VISIBLE_MS = 300
const IDLE_GRACE_MS = 180

// Only the visual feedback is delayed. Prepare always locks the editor immediately,
// and the handoff never waits for a timer before acknowledging a write.
export const WebFuzzerWorkspaceBoundary: FC<{ children: ReactNode }> = ({ children }) => {
  const { t } = useI18nNamespaces(['layout'])
  const phase = useSyncExternalStore(watchWorkspace, workspacePhase, workspacePhase)
  const busy = phase !== 'idle'
  const recovering = phase === 'recovering'
  const [mask, setMask] = useState<{ shownAt: number; recovering: boolean } | null>(null)

  useLayoutEffect(() => {
    if (!busy) {
      if (!mask) return
      const remaining = MIN_VISIBLE_MS - (performance.now() - mask.shownAt)
      const timer = setTimeout(() => setMask(null), Math.max(IDLE_GRACE_MS, remaining))
      return () => clearTimeout(timer)
    }

    // A new Prepare cancels the pending hide. Keep the same DOM node across calls.
    if (mask) {
      if (mask.recovering !== recovering) setMask({ ...mask, recovering })
      return
    }
    const show = () => setMask({ shownAt: performance.now(), recovering })
    if (recovering) return show()
    const timer = setTimeout(show, SHOW_DELAY_MS)
    return () => clearTimeout(timer)
  }, [busy, recovering, mask])

  return (
    <>
      <div data-web-fuzzer-workspace="" style={{ display: 'contents' }} inert={busy || !!mask}>
        {children}
      </div>
      {mask && (
        <div
          data-testid="web-fuzzer-workspace-mask"
          role="status"
          aria-atomic="true"
          className={styles['workspace-mask']}
        >
          <div className={styles['workspace-badge']}>
            {mask.recovering ? (
              <RefreshOutlined aria-hidden="true" color="currentColor" size={15} />
            ) : (
              <SparklesOutlined aria-hidden="true" color="currentColor" size={15} />
            )}
            <span>
              {mask.recovering
                ? t('MainOperatorContent.workspaceRecovering')
                : t('MainOperatorContent.workspaceUpdating')}
            </span>
            <span className={styles['workspace-readonly']}>
              <LockClosedOutlined aria-hidden="true" color="currentColor" size={13} />
              {t('MainOperatorContent.workspaceReadOnly')}
            </span>
          </div>
        </div>
      )}
    </>
  )
}
