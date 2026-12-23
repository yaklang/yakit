import { useRequest } from 'ahooks'
import { useLayoutEffect, useRef, useState } from 'react'
import { CloudDownloadOutlined, GlobeOutlined, PlusOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitManagedBrowser } from '@/services/electronBridge'
import { failed } from '@/utils/notification'
import styles from './YTraySetup.module.scss'

const MCP_RECOVERY_MS = 30_000
type YTrayPanelStatus = YTrayStatus & { reconnecting?: boolean }

export function useYTrayStatus(enabled = true) {
  const lastRunning = useRef<YTrayStatus>()
  const recoverUntil = useRef(0)
  const request = useRequest(
    async (): Promise<YTrayPanelStatus> => {
      const status = await yakitManagedBrowser.getYTrayStatus()
      const lostServices =
        status.state === 'stopped' ||
        status.state === 'missing' ||
        (status.state === 'running' && !status.services?.length)
      if (!lastRunning.current || !lostServices) return status
      // 切换 MCP 后控制接口可能连续几次不可用，保留工具栏和服务列表，由正常轮询确认恢复。
      if (Date.now() < recoverUntil.current) return { ...lastRunning.current, reconnecting: true }
      return yakitManagedBrowser.getYTrayStatus()
    },
    {
      ready: enabled && typeof yakitManagedBrowser?.getYTrayStatus === 'function',
      pollingInterval: 2500,
      pollingWhenHidden: false,
    },
  )
  useLayoutEffect(() => {
    const status = request.data
    if (status?.reconnecting) return
    lastRunning.current = status?.state === 'running' && status.services?.length ? status : undefined
  }, [request.data])

  const setMcpEnabled = async (id: YTrayMcpServiceId, enabled: boolean) => {
    request.cancel()
    recoverUntil.current = Infinity
    try {
      return await yakitManagedBrowser.setYTrayMcpEnabled(id, enabled)
    } finally {
      recoverUntil.current = Date.now() + MCP_RECOVERY_MS
    }
  }
  return { ...request, setMcpEnabled }
}

export function YTraySetup({
  status,
  onRefresh,
  onLaunch,
  launching = false,
}: {
  status: YTrayPanelStatus
  onRefresh: () => void
  onLaunch: (instanceId: string) => void
  launching?: boolean
}) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [action, setAction] = useState<'install' | 'start' | 'launch'>()
  const [installerOpened, setInstallerOpened] = useState(false)
  const [chosenRuntimeId, setChosenRuntimeId] = useState<string>()
  const runtimes = status.runtimes ?? []
  const runtimeId = runtimes.find(({ id }) => id === chosenRuntimeId)?.id ?? status.defaultRuntimeId ?? runtimes[0]?.id
  const connected = status.state === 'running'
  const install = status.state === 'missing' || status.state === 'downloading'
  const downloading = action === 'install' || status.state === 'downloading'
  const onAction = async () => {
    if (action || downloading || (connected && launching)) return
    setAction(connected ? 'launch' : install ? 'install' : 'start')
    try {
      if (connected) {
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
      onRefresh()
    }
  }

  if (connected) {
    const hint =
      status.protocolVersion === 0
        ? t('YTray.updateToManage')
        : status.runtimes?.length === 0
          ? t('YTray.noBrowserRuntime')
          : undefined
    return (
      <section className={styles['toolbar']} aria-label={t('YTray.localYTray')}>
        <div className={styles['toolbar-header']}>
          <span className={styles['connected-label']} role="status" data-reconnecting={status.reconnecting}>
            <span aria-hidden="true" />
            <strong>YTray</strong>
            {t(status.reconnecting ? 'YTray.reconnecting' : 'YTray.running')}
          </span>
          {runtimes.length > 0 && (
            <YakitButton
              type="outline2"
              size="small"
              icon={<PlusOutlined size={14} color="currentColor" />}
              disabled={!!action || launching || status.reconnecting}
              onClick={() => void onAction()}
            >
              {t(action === 'launch' || launching ? 'YTray.opening' : 'YTray.launchBrowser')}
            </YakitButton>
          )}
        </div>
        {hint && <span className={styles['toolbar-hint']}>{hint}</span>}
        {runtimes.length > 1 && (
          <YakitSelect
            size="small"
            aria-label={t('YTray.browserRuntime')}
            value={runtimeId}
            options={runtimes.map(({ id, name }) => ({ value: id, label: name }))}
            onChange={setChosenRuntimeId}
            disabled={!!action || status.reconnecting}
          />
        )}
      </section>
    )
  }

  return (
    <section className={styles['setup-card']} aria-label={t('YTray.localYTray')}>
      <div className={styles['setup-header']}>
        <span className={styles['setup-icon']} aria-hidden="true">
          <GlobeOutlined size={18} color="currentColor" />
        </span>
        <div className={styles['details']} role="status">
          <strong>{t(install ? 'YTray.setupTitle' : 'YTray.localYTray')}</strong>
          <span>
            {downloading
              ? t('YTray.downloading', { progress: status.progress ?? 0 })
              : install
                ? t(
                    installerOpened
                      ? 'YTray.finishInstallation'
                      : status.windowsHost
                        ? 'YTray.installWindowsDescription'
                        : 'YTray.installDescription',
                  )
                : t('YTray.stopped')}
          </span>
        </div>
      </div>
      <YakitButton
        icon={install ? <CloudDownloadOutlined size={16} color="currentColor" /> : undefined}
        loading={!!action || downloading}
        onClick={() => void onAction()}
      >
        {t(install ? 'YTray.install' : 'YTray.start')}
      </YakitButton>
    </section>
  )
}
