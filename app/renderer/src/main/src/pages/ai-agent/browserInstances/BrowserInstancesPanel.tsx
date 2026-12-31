import type React from 'react'
import { useEffect, useMemo, useState } from 'react'
import LoadingOutlined from '@ant-design/icons/lib/icons/LoadingOutlined'
import {
  CheckOutlined,
  ChevronDownOutlined,
  ChevronRightOutlined,
  GlobeOutlined,
  RefreshOutlined,
  XOutlined,
  InformationCircleOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { BrowserInstanceCard, browserProductLabel } from './BrowserInstanceCard'
import { BrowserClientIcon } from './BrowserClientIcon'
import classNames from 'classnames'
import { useMemoizedFn } from 'ahooks'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { failed, success } from '@/utils/notification'
import { isMemfit } from '@/utils/envfile'
import {
  approveBrowserExtensionPairing,
  rejectBrowserExtensionPairing,
  requestBrowserExtensionSnapshot,
  type BrowserAutoApprovalError,
  type BrowserPairingRequest,
} from '@/pages/browserExtension/browserExtensionClient'
import { useI18nNamespaces, type TFunction } from '@/i18n/useI18nNamespaces'
import {
  formatLastSeen,
  waitForYTrayBrowserConnection,
  refreshBrowserInstances,
  restoreBrowserHistory,
  useBrowserInstances,
  YTRAY_CONNECTION_TIMEOUT,
} from './browserInstanceStore'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import {
  BrowserInstancesGuideEmpty,
  BrowserInstancesGuideManual,
} from './BrowserInstancesGuideEmpty/BrowserInstancesGuideEmpty'
import AIAgentSideBox from '../components/aiAgentSideBox/AIAgentSideBox'
import { useYTrayStatus, YTraySetup } from '../ytray/YTraySetup'
import { YTrayMCPPanel } from '../ytray/YTrayMCPPanel'
import styles from './BrowserInstancesPanel.module.scss'
import { Tooltip } from 'antd'

export const pairingSubtitle = (request: BrowserPairingRequest) => {
  const parts = [browserProductLabel(request)].filter(Boolean)
  if (request.managedInstance?.manager === 'ytray') parts.push('YTray')
  else if (request.managedInstance?.manager === 'yakit') parts.push('Yakit')
  return parts.join(' · ')
}

export const openPairingWindow = async (t: TFunction) => {
  try {
    await requestBrowserExtensionSnapshot('POST', '/pairing-window', { ttlSeconds: 120 })
    await refreshBrowserInstances(true)
    success(t('BrowserInstances.pairingWindowOpened'))
  } catch (error) {
    failed(t('BrowserInstances.pairingWindowFailed', { error: `${error}` }))
  }
}

const BrowserHistoryRow: React.FC<{
  instance: YTrayBrowserHistoryInstance
  disabled?: boolean
  onRestore: () => void
}> = ({ instance, disabled, onRestore }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const label = t(isMemfit() ? 'YTray.restoreAndSelect' : 'BrowserInstances.restore')
  const title = instance.pageTitle || instance.name
  const url = instance.pageUrl || instance.startUrl

  return (
    <div className={styles['offline-row']}>
      <div className={styles['browser-avatar']}>
        <BrowserClientIcon client={instance.runtime} size={18} />
        {instance.badge && (
          <span className={styles['identity-mark']} data-identity={instance.badge}>
            {instance.badge}
          </span>
        )}
      </div>
      <div className={styles['offline-copy']}>
        <div className={styles['offline-title-row']}>
          <span className={styles['instance-title']} title={title}>
            {title}
          </span>
          <span
            className={classNames(styles['status'], {
              [styles['status-offline']]: instance.status === 'stopped',
              [styles['status-failed']]: instance.status === 'failed',
            })}
          >
            {t(instance.status === 'failed' ? 'BrowserInstances.statusFailed' : 'BrowserInstances.statusStopped')}
          </span>
          <div className={styles['offline-actions']}>
            <YakitButton
              type="outline2"
              size="small"
              icon={<RefreshOutlined color="currentColor" />}
              disabled={disabled}
              aria-label={label}
              onClick={onRestore}
            >
              {label}
            </YakitButton>
          </div>
        </div>
        <div className={styles['instance-url']} title={url}>
          {url || instance.runtime}
        </div>
        <div className={styles['offline-last-seen']}>
          {t('BrowserInstances.lastStarted', { time: formatLastSeen(instance.startedAt) })}
        </div>
      </div>
    </div>
  )
}

const BrowserPairingCard: React.FC<{
  request: BrowserPairingRequest
  autoApprovalError?: BrowserAutoApprovalError
}> = ({ request, autoApprovalError }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [action, setAction] = useState<'approve' | 'reject' | ''>('')
  const [clock, setClock] = useState(request.createdAt)
  const identity = request.managedInstance?.badge
  const seconds = Math.max(0, Math.ceil((request.expiresAt - clock) / 1_000))
  useEffect(() => {
    const update = () => setClock(Date.now())
    const initialTimer = window.setTimeout(update, 0)
    const timer = window.setInterval(update, 1_000)
    return () => {
      window.clearTimeout(initialTimer)
      window.clearInterval(timer)
    }
  }, [])
  const decide = useMemoizedFn(async (approved: boolean) => {
    setAction(approved ? 'approve' : 'reject')
    try {
      if (approved) await approveBrowserExtensionPairing(request)
      else await rejectBrowserExtensionPairing(request)
      await refreshBrowserInstances(true)
      success(
        t(approved ? 'BrowserInstances.approved' : 'BrowserInstances.rejected', {
          identity: identity || '',
        }),
      )
    } catch (error) {
      failed(t('BrowserInstances.pairingFailed', { error: `${error}` }))
    } finally {
      setAction('')
    }
  })

  const subtitle = pairingSubtitle(request)
  const code = `${request.code.slice(0, 3)} ${request.code.slice(3)}`.trim()

  return (
    <article className={styles['pairing-card']}>
      <div className={styles['pairing-body']}>
        <div className={styles['pairing-avatar']}>
          <BrowserClientIcon client={request.client} size={22} />
          {identity && (
            <span className={styles['identity-mark']} data-identity={identity}>
              {identity}
            </span>
          )}
        </div>
        <div className={styles['pairing-copy']}>
          <div className={styles['pairing-title']}>
            {t(identity ? 'BrowserInstances.pairingTitleManaged' : 'BrowserInstances.pairingTitle', { identity })}
          </div>
          {!!subtitle && (
            <span className={styles['pairing-meta']} title={subtitle}>
              {subtitle}
            </span>
          )}
          <div className={styles['pairing-code-row']}>
            <YakitTag size="small" className={styles['pairing-code']}>
              {t('BrowserInstances.verificationCode')} {code}
            </YakitTag>
            <span className={styles['pairing-expire']}>{t('BrowserInstances.expiresIn', { count: seconds })}</span>
          </div>
        </div>
      </div>
      {autoApprovalError && (
        <div className={styles['pairing-auto-error']} role="status">
          {autoApprovalError.kind === 'ytray-unavailable'
            ? t('BrowserInstances.autoApprovalUnavailable', { error: autoApprovalError.message || '' })
            : autoApprovalError.kind === 'unverified'
              ? t('BrowserInstances.autoApprovalUnverified')
              : autoApprovalError.kind === 'disabled'
                ? t('BrowserInstances.autoApprovalDisabled')
                : t('BrowserInstances.autoApprovalFailed', { error: autoApprovalError.message || '' })}
        </div>
      )}
      <div className={styles['pairing-actions']}>
        <YakitButton
          type="text2"
          className={styles['pairing-action-btn']}
          icon={<XOutlined color="currentColor" />}
          loading={action === 'reject'}
          disabled={Boolean(action)}
          onClick={() => void decide(false)}
        >
          {t('BrowserInstances.reject')}
        </YakitButton>
        <YakitButton
          type="text2"
          className={styles['pairing-action-btn']}
          icon={<CheckOutlined color="currentColor" />}
          loading={action === 'approve'}
          disabled={seconds <= 0 || action === 'reject'}
          onClick={() => void decide(true)}
        >
          {t('BrowserInstances.approve')}
        </YakitButton>
      </div>
    </article>
  )
}

// YTray 历史和扩展连接分别刷新，切换分组前保留原卡片及其位置。
function usePendingRows<T extends { id: string }>(items: T[], completed: (item: T) => boolean, timeout: number) {
  const [pending, setPending] = useState<{ item: T; following: Set<string>; deadline: number }[]>([])
  const finish = useMemoizedFn((id: string) => setPending((rows) => rows.filter(({ item }) => item.id !== id)))

  const first = pending[0]
  useEffect(() => {
    if (!first) return
    const timer = window.setTimeout(() => finish(first.item.id), first.deadline - Date.now())
    return () => window.clearTimeout(timer)
  }, [first, finish])

  const active = pending.filter(({ item }) => !completed(item))
  useEffect(() => {
    if (active.length !== pending.length) setPending(active)
  }, [active, pending])

  const rows = [...items]
  for (const { item, following } of active) {
    if (rows.some(({ id }) => id === item.id)) continue
    // 前面的实例可能已经切换分组，按仍在列表中的后续实例定位。
    const next = rows.findIndex(({ id }) => following.has(id))
    if (next === -1) rows.push(item)
    else rows.splice(next, 0, item)
  }
  const start = (item: T) => {
    const index = rows.findIndex(({ id }) => id === item.id)
    if (index === -1) return
    const following = new Set(rows.slice(index + 1).map(({ id }) => id))
    const row = { item, following, deadline: Date.now() + timeout }
    setPending((current) => (current.some((entry) => entry.item.id === item.id) ? current : [...current, row]))
  }
  return { rows, start, finish, busy: (id: string) => active.some(({ item }) => item.id === id) }
}

const BrowserRow = ({ status, children }: React.PropsWithChildren<{ status?: string }>) => (
  <div className={styles['browser-row']} aria-busy={!!status}>
    <div inert={!!status}>{children}</div>
    {status && (
      <span role="status" className={styles['operation-mask']}>
        <LoadingOutlined spin aria-hidden="true" />
        {status}
      </span>
    )}
  </div>
)

export const BrowserInstancesPanel: React.FC = () => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const memfit = isMemfit()
  const {
    instances,
    history: saved,
    historyError,
    pending,
    loading,
    error,
    autoApprovalErrors,
    connectingId,
  } = useBrowserInstances()
  const ytrayStatus = useYTrayStatus(memfit)
  const { data: ytray, loading: checkingYTray, refresh: refreshYTray } = ytrayStatus
  const [onlineExpanded, setOnlineExpanded] = useState(true)
  const [pendingExpanded, setPendingExpanded] = useState(true)
  const [historyExpanded, setHistoryExpanded] = useState(true)
  const [manualVisible, setManualVisible] = useState(false)
  const [launchedId, setLaunchedId] = useState<string>()
  const connected = useMemo(() => instances.filter((instance) => instance.online), [instances])
  const isConnected = (item: YTrayBrowserHistoryInstance) =>
    connected.some((instance) => instance.managedInstanceId?.toLowerCase() === item.id.toLowerCase())
  const opening = usePendingRows(
    saved.filter((item) => !isConnected(item)),
    isConnected,
    YTRAY_CONNECTION_TIMEOUT,
  )
  const closing = usePendingRows(
    connected,
    (item) =>
      !connected.some(({ id }) => id === item.id) &&
      (item.connection?.managedInstance?.manager !== 'ytray' ||
        saved.some(({ id }) => id.toLowerCase() === item.managedInstanceId?.toLowerCase())),
    10_000,
  )
  const online = closing.rows
  const history = opening.rows
  const showSetup = memfit && ytray !== undefined && ytray.state !== 'unsupported'
  const awaitingYTray = memfit && !ytray && checkingYTray
  const showHistoryError = Boolean(
    historyError && !awaitingYTray && !ytray?.reconnecting && (!showSetup || ytray.state === 'running'),
  )
  const hasContent = Boolean(online.length || pending.length || history.length || showHistoryError)
  const awaitInstance = (instanceId: string, isNew = false) => {
    setLaunchedId(isNew ? instanceId : undefined)
    setOnlineExpanded(true)
    waitForYTrayBrowserConnection(instanceId)
  }
  const restore = async (instance: YTrayBrowserHistoryInstance) => {
    if (opening.busy(instance.id) || historyError) return
    opening.start(instance)
    try {
      await restoreBrowserHistory(instance.id)
      if (memfit) awaitInstance(instance.id)
      else await refreshBrowserInstances(true)
      success(t('BrowserInstances.restoreStarted', { name: instance.name }))
    } catch (error) {
      opening.finish(instance.id)
      failed(t('BrowserInstances.restoreFailed', { error: `${error}` }))
    }
  }
  return (
    <AIAgentSideBox
      className={styles['browser-instances-panel']}
      title={t('BrowserInstances.title')}
      titleExtra={
        <Tooltip title={t('BrowserInstances.connectionHelp')}>
          <YakitButton
            type="text2"
            icon={<InformationCircleOutlined color="currentColor" size={16} />}
            aria-label={t('BrowserInstances.connectionHelp')}
            onClick={() => setManualVisible(true)}
          />
        </Tooltip>
      }
      extra={
        <YakitButton
          type="text2"
          icon={<RefreshOutlined color="currentColor" size={16} />}
          loading={loading}
          aria-label={t('BrowserInstances.refresh')}
          onClick={() => {
            if (memfit) refreshYTray()
            void refreshBrowserInstances()
          }}
        />
      }
    >
      {showSetup && (
        <YTraySetup
          status={ytray}
          onRefresh={refreshYTray}
          onLaunch={(id) => awaitInstance(id, true)}
          launching={!!connectingId && connectingId === launchedId}
        />
      )}
      {memfit && ytray?.state === 'running' && (
        <div className={styles['ytray-mcp-panel']}>
          <YTrayMCPPanel status={ytrayStatus} showGuide />
        </div>
      )}
      <YakitSpin spinning={loading && !hasContent} wrapperClassName={styles['panel-spin']}>
        <div className={styles['panel-body']}>
          {!!error && (
            <div className={styles['service-unavailable']} role="alert">
              <GlobeOutlined color="currentColor" />
              <div>
                <strong>{t('BrowserInstances.bridgeUnavailable')}</strong>
                <span title={error}>{error}</span>
              </div>
              <YakitButton type="text2" size="small" onClick={() => void refreshBrowserInstances()}>
                {t('BrowserInstances.retry')}
              </YakitButton>
            </div>
          )}
          {!hasContent && !showSetup && !awaitingYTray && (
            <BrowserInstancesGuideEmpty onOpenManual={() => setManualVisible(true)} />
          )}
          {hasContent && (
            <>
              {showHistoryError && (
                <div className={styles['service-unavailable']} role="status">
                  <GlobeOutlined color="currentColor" />
                  <div>
                    <strong>{t(showSetup ? 'YTray.historyUnavailable' : 'BrowserInstances.ytrayUnavailable')}</strong>
                    {!showSetup && <span>{t('BrowserInstances.ytrayUnavailableHint')}</span>}
                  </div>
                  <YakitButton type="text2" size="small" onClick={() => void refreshBrowserInstances()}>
                    {t('BrowserInstances.retry')}
                  </YakitButton>
                </div>
              )}
              {!!pending.length && (
                <section className={styles['instance-section']}>
                  <button
                    type="button"
                    className={styles['section-toggle']}
                    onClick={() => setPendingExpanded((value) => !value)}
                    aria-expanded={pendingExpanded}
                  >
                    {pendingExpanded ? (
                      <ChevronDownOutlined color="currentColor" size={9} />
                    ) : (
                      <ChevronRightOutlined color="currentColor" size={9} />
                    )}
                    <span>{t('BrowserInstances.pendingApproval')}</span>
                    <YakitTag fullRadius size="small">
                      {pending.length}
                    </YakitTag>
                  </button>
                  {pendingExpanded && (
                    <div className={styles['browser-card-list']}>
                      {pending.map((request) => (
                        <BrowserPairingCard
                          key={request.id}
                          request={request}
                          autoApprovalError={autoApprovalErrors[request.id]}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}
              {!!online.length && (
                <section className={styles['instance-section']}>
                  <button
                    type="button"
                    className={styles['section-toggle']}
                    onClick={() => setOnlineExpanded((value) => !value)}
                    aria-expanded={onlineExpanded}
                  >
                    {onlineExpanded ? (
                      <ChevronDownOutlined color="currentColor" size={9} />
                    ) : (
                      <ChevronRightOutlined color="currentColor" size={9} />
                    )}
                    <span>{t('BrowserInstances.current')}</span>
                    <YakitTag fullRadius size="small">
                      {online.length}
                    </YakitTag>
                  </button>
                  {onlineExpanded && (
                    <div className={styles['browser-card-list']}>
                      {online.map((instance) => (
                        <BrowserRow
                          key={instance.id}
                          status={closing.busy(instance.id) ? t('YTray.closing') : undefined}
                        >
                          <BrowserInstanceCard
                            instance={instance}
                            onClosingChange={(busy) => (busy ? closing.start(instance) : closing.finish(instance.id))}
                          />
                        </BrowserRow>
                      ))}
                    </div>
                  )}
                </section>
              )}
              {!!history.length && (
                <section className={styles['instance-section']}>
                  <button
                    type="button"
                    className={styles['section-toggle']}
                    onClick={() => setHistoryExpanded((value) => !value)}
                    aria-expanded={historyExpanded}
                  >
                    {historyExpanded ? (
                      <ChevronDownOutlined color="currentColor" size={9} />
                    ) : (
                      <ChevronRightOutlined color="currentColor" size={9} />
                    )}
                    <span>{t('BrowserInstances.others')}</span>
                    <YakitTag fullRadius size="small">
                      {history.length}
                    </YakitTag>
                  </button>
                  {historyExpanded && (
                    <div className={styles['offline-list']}>
                      {history.map((instance) => (
                        <BrowserRow
                          key={instance.id}
                          status={opening.busy(instance.id) ? t('YTray.opening') : undefined}
                        >
                          <BrowserHistoryRow
                            instance={instance}
                            disabled={Boolean(historyError) || opening.busy(instance.id)}
                            onRestore={() => void restore(instance)}
                          />
                        </BrowserRow>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </YakitSpin>
      <BrowserInstancesGuideManual open={manualVisible} onClose={() => setManualVisible(false)} />
    </AIAgentSideBox>
  )
}
