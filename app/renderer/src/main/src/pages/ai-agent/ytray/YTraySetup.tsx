import { useRequest } from 'ahooks'
import { useState } from 'react'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitManagedBrowser } from '@/services/electronBridge'
import { failed } from '@/utils/notification'
import styles from './YTraySetup.module.scss'

export function useYTrayStatus() {
  return useRequest(() => yakitManagedBrowser.getYTrayStatus(), {
    pollingInterval: 2500,
    pollingWhenHidden: false,
  })
}

export function YTraySetup() {
  const { t } = useI18nNamespaces(['aiAgent'])
  const { data: status, refresh } = useYTrayStatus()
  const [action, setAction] = useState<'install' | 'start'>()
  const [installerOpened, setInstallerOpened] = useState(false)
  if (!status || status.state === 'unsupported') return null

  const install = status.state === 'missing' || status.state === 'downloading'
  const downloading = action === 'install' || status.state === 'downloading'
  const onAction = async () => {
    setAction(install ? 'install' : 'start')
    try {
      if (install) {
        await yakitManagedBrowser.installYTray()
        setInstallerOpened(true)
      } else {
        await yakitManagedBrowser.startYTray()
      }
    } catch (error) {
      failed(t('YTray.actionFailed', { error: String(error) }))
    } finally {
      setAction(undefined)
      refresh()
    }
  }

  return (
    <section className={styles['ytray-setup']} aria-label={t('YTray.localYTray')}>
      <div className={styles['ytray-detail']} role="status">
        <strong>{t('YTray.localYTray')}</strong>
        <span>
          {status.state === 'running'
            ? t('YTray.running')
            : downloading
              ? t('YTray.downloading', { progress: status.progress ?? 0 })
              : install
                ? t(installerOpened ? 'YTray.finishInstallation' : 'YTray.installDescription')
                : t('YTray.stopped')}
        </span>
      </div>
      {status.state !== 'running' && (
        <YakitButton size="small" loading={!!action || downloading} onClick={() => void onAction()}>
          {t(install ? 'YTray.install' : 'YTray.start')}
        </YakitButton>
      )}
    </section>
  )
}
