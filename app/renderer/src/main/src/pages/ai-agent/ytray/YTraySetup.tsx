import { useRequest } from 'ahooks'
import { useState } from 'react'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitManagedBrowser } from '@/services/electronBridge'
import { failed } from '@/utils/notification'
import styles from './YTraySetup.module.scss'

export function useYTrayStatus() {
  return useRequest(async () => yakitManagedBrowser?.getYTrayStatus?.(), {
    ready: typeof yakitManagedBrowser?.getYTrayStatus === 'function',
    pollingInterval: 2500,
    pollingWhenHidden: false,
  })
}

export function YTraySetup({ onLaunch }: { onLaunch: (instanceId: string) => void }) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const { data: status, refresh } = useYTrayStatus()
  const [action, setAction] = useState<'install' | 'start' | 'launch'>()
  const [installerOpened, setInstallerOpened] = useState(false)
  const [chosenRuntimeId, setChosenRuntimeId] = useState<string>()
  if (!status || status.state === 'unsupported') return null

  const runtimes = status.runtimes ?? []
  const runtimeId = runtimes.find(({ id }) => id === chosenRuntimeId)?.id ?? status.defaultRuntimeId ?? runtimes[0]?.id
  const install = status.state === 'missing' || status.state === 'downloading'
  const downloading = action === 'install' || status.state === 'downloading'
  const onAction = async () => {
    if (action || downloading) return
    const launch = status.state === 'running'
    setAction(launch ? 'launch' : install ? 'install' : 'start')
    try {
      if (launch) {
        onLaunch(await yakitManagedBrowser.launchYTrayBrowser(runtimeId))
      } else if (install) {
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
            ? t(
                status.protocolVersion === 0
                  ? 'YTray.updateToManage'
                  : status.runtimes?.length === 0
                    ? 'YTray.noBrowserRuntime'
                    : 'YTray.running',
              )
            : downloading
              ? t('YTray.downloading', { progress: status.progress ?? 0 })
              : install
                ? t(installerOpened ? 'YTray.finishInstallation' : 'YTray.installDescription')
                : t('YTray.stopped')}
        </span>
      </div>
      <div className={styles['ytray-actions']}>
        {status.state === 'running' && runtimes.length > 1 && (
          <YakitSelect
            size="small"
            aria-label={t('YTray.browserRuntime')}
            value={runtimeId}
            options={runtimes.map(({ id, name }) => ({ value: id, label: name }))}
            onChange={setChosenRuntimeId}
            disabled={!!action}
          />
        )}
        {(status.state !== 'running' || runtimes.length > 0) && (
          <YakitButton size="small" loading={!!action || downloading} onClick={() => void onAction()}>
            {t(status.state === 'running' ? 'YTray.launchBrowser' : install ? 'YTray.install' : 'YTray.start')}
          </YakitButton>
        )}
      </div>
    </section>
  )
}
