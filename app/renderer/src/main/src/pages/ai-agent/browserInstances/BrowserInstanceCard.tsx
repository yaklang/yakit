import type React from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CloseOutlined,
  DotsHorizontalOutlined,
  GlobeOutlined,
  PaperAirplaneOutlined,
  RefreshOutlined,
  PositionOutlined,
  TrashOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import classNames from 'classnames'
import { useMemoizedFn } from 'ahooks'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import { YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import emiter from '@/utils/eventBus/eventBus'
import { usePageInfo } from '@/store/pageInfo'
import { selectCanSendToAIChat } from '../utils/selectCanSendToAIChat'
import { failed, success } from '@/utils/notification'
import { isMemfit } from '@/utils/envfile'
import { callBrowserExtensionCapability } from '@/pages/browserExtension/browserExtensionClient'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { AIMentionCommandParams } from '../components/aiMilkdownInput/aiMilkdownMention/aiMentionPlugin'
import {
  browserInstanceMentionName,
  readBrowserThumbnail,
  refreshBrowserInstances,
  restoreBrowserHistory,
  selectBrowserInstance,
  useBrowserInstances,
  type AIBrowserInstance,
  type AIBrowserThumbnail,
} from './browserInstanceStore'
import styles from './BrowserInstancesPanel.module.scss'
import { Tooltip } from 'antd'

export const browserProductLabel = (instance: { client?: string; clientVersion?: string }) => {
  const client = (instance.client || '').trim()
  const version = (instance.clientVersion || '').trim()
  if (!client || /extension|protocol/i.test(client)) return version || client
  if (version && !version.toLowerCase().includes(client.toLowerCase())) return `${client} ${version}`
  return version || client
}

const browserInstanceMention = (instance: AIBrowserInstance): AIMentionCommandParams => ({
  mentionId: instance.id,
  mentionType: 'browser',
  mentionName: browserInstanceMentionName(instance),
})

const insertBrowserInstanceMention = (instance: AIBrowserInstance) => {
  selectBrowserInstance(instance.id)
  emiter.emit(
    'setAIInputByType',
    JSON.stringify({
      type: 'mention',
      params: browserInstanceMention(instance),
    }),
  )
}

const browserBadgeFromName = (name: string) => {
  const matched = name.trim().match(/^(?:浏览器|瀏覽器|Browser)\s+([A-Z]{1,2})$/i)
  return matched?.[1]?.toUpperCase()
}

export const matchBrowserHistory = (
  instance: AIBrowserInstance,
  history: YTrayBrowserHistoryInstance[] | undefined = [],
) => {
  const items = history ?? []
  const badge = instance.identity || browserBadgeFromName(instance.name)
  return (
    (instance.managedInstanceId ? items.find((item) => item.id === instance.managedInstanceId) : undefined) ||
    items.find((item) => item.id === instance.id) ||
    (badge ? items.find((item) => item.badge?.toUpperCase() === badge) : undefined) ||
    (instance.name ? items.find((item) => item.name === instance.name) : undefined)
  )
}

interface BrowserStatusProps {
  instance: AIBrowserInstance
}

const BrowserStatus: React.FC<BrowserStatusProps> = ({ instance }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  return (
    <span className={classNames(styles['status'], { [styles['status-offline']]: !instance.online })}>
      {t(instance.online ? 'BrowserInstances.inUse' : 'BrowserInstances.offline')}
    </span>
  )
}

const BrowserFavicon: React.FC<{ src?: string; className?: string }> = ({ src, className }) => {
  const [broken, setBroken] = useState(false)
  useEffect(() => {
    setBroken(false)
  }, [src])
  if (!src || broken) return <GlobeOutlined className={className} color="currentColor" />
  return <img className={className} src={src} alt="" onError={() => setBroken(true)} />
}

const thumbnailCache = new Map<string, AIBrowserThumbnail>()
const thumbnailRequests = new Map<string, Promise<AIBrowserThumbnail | undefined>>()
const THUMBNAIL_CACHE_TTL = 4_000
const THUMBNAIL_REFRESH_INTERVAL = 5_000

const thumbnailCacheKey = (instance: AIBrowserInstance) =>
  `${instance.id}:${instance.tab?.id || 0}:${instance.tab?.url || ''}`

const loadBrowserThumbnail = (instance: AIBrowserInstance) => {
  const key = thumbnailCacheKey(instance)
  const cached = thumbnailCache.get(key)
  if (cached && Date.now() - cached.capturedAt < THUMBNAIL_CACHE_TTL) return Promise.resolve(cached)
  const pending = thumbnailRequests.get(key)
  if (pending) return pending
  const request = readBrowserThumbnail(instance)
    .then((thumbnail) => {
      if (!thumbnail) return undefined
      thumbnailCache.set(key, thumbnail)
      if (thumbnailCache.size > 12) thumbnailCache.delete(thumbnailCache.keys().next().value!)
      return thumbnail
    })
    .finally(() => thumbnailRequests.delete(key))
  thumbnailRequests.set(key, request)
  return request
}

const BrowserPreviewPopover: React.FC<
  React.PropsWithChildren<{
    instance: AIBrowserInstance
    thumbnail?: AIBrowserThumbnail
    refreshThumbnail: () => Promise<AIBrowserThumbnail | undefined>
  }>
> = ({ instance, thumbnail, refreshThumbnail, children }) => {
  const [visible, setVisible] = useState(false)
  const [loading, setLoading] = useState(false)
  const requestId = useRef(0)
  const canCapture = Boolean(
    instance.online && instance.tab?.active && (instance.connection?.capabilities || []).includes('browser.thumbnail'),
  )
  const canPreview = Boolean(thumbnail?.dataUrl || canCapture)

  const onVisibleChange = (next: boolean) => {
    setVisible(next)
    if (!next || !canCapture) return
    const currentRequest = ++requestId.current
    setLoading(true)
    void refreshThumbnail()
      .catch(() => undefined)
      .finally(() => {
        if (requestId.current === currentRequest) setLoading(false)
      })
  }

  if (!canPreview) return <>{children}</>
  return (
    <YakitPopover
      placement="rightTop"
      trigger="hover"
      visible={visible}
      mouseEnterDelay={0.18}
      mouseLeaveDelay={0.08}
      onVisibleChange={onVisibleChange}
      overlayClassName={styles['preview-popover-overlay']}
      destroyTooltipOnHide
      content={
        <div className={styles['preview-popover']}>
          <div className={styles['preview-canvas']}>
            {thumbnail?.dataUrl ? (
              <img src={thumbnail.dataUrl} alt={thumbnail.title} />
            ) : (
              <div className={styles['preview-loading']}>
                {loading ? <YakitSpin spinning /> : <GlobeOutlined color="currentColor" />}
              </div>
            )}
          </div>
          <div className={styles['preview-caption']} title={instance.tab?.title}>
            {instance.identity && <span>{instance.identity}</span>}
            <strong>{instance.tab?.title}</strong>
          </div>
        </div>
      }
    >
      <span className={styles['preview-trigger']}>{children}</span>
    </YakitPopover>
  )
}

const BrowserCardPreview: React.FC<{
  instance: AIBrowserInstance
  thumbnail?: AIBrowserThumbnail
}> = ({ instance, thumbnail }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  return (
    <div className={styles['page-preview']}>
      {thumbnail?.dataUrl ? (
        <img className={styles['page-preview-image']} src={thumbnail.dataUrl} alt={thumbnail.title} />
      ) : (
        <BrowserFavicon src={instance.tab?.favIconUrl} className={styles['page-preview-favicon']} />
      )}
      {!thumbnail?.dataUrl && (
        <span>
          {instance.tab?.title ||
            (instance.online ? t('BrowserInstances.waitingAuthorization') : t('BrowserInstances.instanceOffline'))}
        </span>
      )}
    </div>
  )
}

export interface BrowserInstanceCardProps {
  instance: AIBrowserInstance
  onClosingChange?: (closing: boolean) => void
  removal?: { name: string; disabled?: boolean; onRemove: () => void }
  variant?: 'material'
}

export const BrowserInstanceCard: React.FC<BrowserInstanceCardProps> = ({
  instance,
  removal,
  variant,
  onClosingChange,
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const isMaterial = variant === 'material'
  const canSendToChat = usePageInfo(selectCanSendToAIChat)
  const { history = [], historyError = '' } = useBrowserInstances() || {}
  const restorable = useMemo(
    () => (instance.online ? undefined : matchBrowserHistory(instance, history)),
    [history, instance],
  )
  const [focusing, setFocusing] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const closePending = useRef(false)
  const thumbnailKey = thumbnailCacheKey(instance)
  const thumbnailRequestId = useRef(0)
  const [thumbnail, setThumbnail] = useState<AIBrowserThumbnail | undefined>(() => thumbnailCache.get(thumbnailKey))
  const canFocus = Boolean(
    instance.online && instance.tab && (instance.connection?.capabilities || []).includes('browser.takeover'),
  )
  const canClose = Boolean(
    instance.online && (instance.connection?.capabilities || []).includes('browser.instance.close'),
  )
  const canThumbnail = Boolean(
    instance.online && instance.tab?.active && (instance.connection?.capabilities || []).includes('browser.thumbnail'),
  )
  const focusBrowser = useMemoizedFn(async () => {
    if (!canFocus || !instance.tab) return
    setFocusing(true)
    try {
      await callBrowserExtensionCapability(
        instance.id,
        'browser.takeover',
        { tabId: instance.tab.id, frameId: 0 },
        15_000,
      )
    } catch (error) {
      failed(t('BrowserInstances.focusFailed', { error: `${error}` }))
    } finally {
      setFocusing(false)
    }
  })
  const refreshThumbnail = useMemoizedFn(async () => {
    const currentRequest = ++thumbnailRequestId.current
    const value = await loadBrowserThumbnail(instance)
    if (thumbnailRequestId.current === currentRequest && value) setThumbnail(value)
    return value
  })
  const restoreOffline = useMemoizedFn(async () => {
    if (restoring || historyError) return
    if (!restorable) {
      failed(t('BrowserInstances.restoreFailed', { error: t('BrowserInstances.restoreNotFound') }))
      return
    }
    setRestoring(true)
    try {
      await restoreBrowserHistory(restorable.id)
      await refreshBrowserInstances(true)
      success(t('BrowserInstances.restoreStarted', { name: restorable.name || instance.name }))
    } catch (error) {
      failed(t('BrowserInstances.restoreFailed', { error: `${error}` }))
    } finally {
      setRestoring(false)
    }
  })
  const confirmClose = useMemoizedFn(() => {
    if (closePending.current) return
    const modal = YakitModalConfirm({
      width: 430,
      title: t('BrowserInstances.closeTitle'),
      content: t('BrowserInstances.closeConfirm'),
      onOkText: t('BrowserInstances.close'),
      showConfirmLoading: !onClosingChange,
      onOk: async () => {
        if (closePending.current) return
        closePending.current = true
        if (onClosingChange) {
          modal.destroy()
          onClosingChange(true)
        }
        try {
          await callBrowserExtensionCapability(instance.id, 'browser.instance.close', {}, 8_000)
          void refreshBrowserInstances(true)
        } catch (error) {
          onClosingChange?.(false)
          failed(t('BrowserInstances.closeFailed', { error: `${error}` }))
        } finally {
          closePending.current = false
          if (!onClosingChange) modal.destroy()
        }
      },
    })
  })

  useEffect(() => {
    thumbnailRequestId.current += 1
    setThumbnail(thumbnailCache.get(thumbnailKey))
    if (!canThumbnail) return
    let timer: number | undefined
    let cancelled = false
    const refresh = async () => {
      try {
        await refreshThumbnail()
        if (!cancelled) timer = window.setTimeout(() => void refresh(), THUMBNAIL_REFRESH_INTERVAL)
      } catch {
        // A failed preview is terminal until the tab changes or the user retries by hovering.
      }
    }
    void refresh()
    return () => {
      cancelled = true
      thumbnailRequestId.current += 1
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [canThumbnail, thumbnailKey, refreshThumbnail])

  const productLabel = browserProductLabel(instance)
  const moreMenu = (
    <Tooltip title={t('BrowserInstances.more')}>
      <span className={styles['card-action-trigger']}>
        <YakitDropdownMenu
          menu={{
            width: 136,
            data: [
              ...(canClose
                ? [
                    {
                      key: 'close',
                      label: t('BrowserInstances.close'),
                      itemIcon: <CloseOutlined color="currentColor" />,
                      type: 'danger' as const,
                    },
                  ]
                : []),
            ],
            onClick: ({ key }) => {
              if (key === 'close') confirmClose()
            },
          }}
          dropdown={{ trigger: ['click'], placement: 'bottomRight' }}
        >
          <YakitButton
            type="text2"
            size="small"
            icon={<DotsHorizontalOutlined color="currentColor" />}
            aria-label={t('BrowserInstances.more')}
          />
        </YakitDropdownMenu>
      </span>
    </Tooltip>
  )

  return (
    <div
      className={classNames(styles['browser-card'], {
        [styles['material-card']]: isMaterial,
        [styles['online-card']]: instance.online && !isMaterial,
      })}
      data-identity={instance.identity || undefined}
    >
      <BrowserPreviewPopover instance={instance} thumbnail={thumbnail} refreshThumbnail={refreshThumbnail}>
        <span className={styles['preview-shell']}>
          <BrowserCardPreview instance={instance} thumbnail={thumbnail} />
          {instance.identity && (
            <span className={styles['identity-mark']} data-identity={instance.identity}>
              {instance.identity}
            </span>
          )}
        </span>
      </BrowserPreviewPopover>
      <div className={styles['card-body']}>
        <div className={styles['card-header']}>
          <span className={styles['instance-title']} title={instance.tab?.title || instance.name}>
            {instance.tab?.title || instance.name}
          </span>
          <div className={styles['card-actions']}>
            {removal && (
              <YakitButton
                className={styles.remove}
                type="text2"
                size="small"
                icon={<TrashOutlined size={16} color="currentColor" />}
                aria-label={`${t('YakitButton.delete')} ${removal.name}`}
                disabled={removal.disabled}
                onClick={removal.onRemove}
              />
            )}
            {!isMaterial && !removal && !instance.online && (
              <YakitButton
                type="outline2"
                size="small"
                icon={<RefreshOutlined color="currentColor" />}
                loading={restoring}
                disabled={Boolean(historyError)}
                aria-label={t('BrowserInstances.restore')}
                onClick={() => void restoreOffline()}
              >
                {t('BrowserInstances.restore')}
              </YakitButton>
            )}
            {!isMaterial && !removal && instance.online && (
              <>
                {canSendToChat && (
                  <Tooltip title={t(isMemfit() ? 'YTray.useBrowser' : 'BrowserInstances.reference')}>
                    <YakitButton
                      type="text2"
                      icon={<PaperAirplaneOutlined color="currentColor" />}
                      aria-label={t(isMemfit() ? 'YTray.useBrowser' : 'BrowserInstances.reference')}
                      onClick={() => insertBrowserInstanceMention(instance)}
                    />
                  </Tooltip>
                )}
                <Tooltip title={t('BrowserInstances.focus')}>
                  <span className={styles['card-action-trigger']}>
                    <YakitButton
                      type="text2"
                      icon={<PositionOutlined color="currentColor" />}
                      disabled={!canFocus}
                      loading={focusing}
                      aria-label={t('BrowserInstances.focus')}
                      onClick={focusBrowser}
                    />
                  </span>
                </Tooltip>
                {moreMenu}
              </>
            )}
          </div>
        </div>
        <div className={styles['instance-url-row']} title={instance.tab?.url || instance.origin}>
          <BrowserFavicon src={instance.tab?.favIconUrl} />
          <span className={styles['instance-url']}>
            {instance.tab?.url || (instance.online ? t('BrowserInstances.noAuthorizedPage') : instance.origin)}
          </span>
        </div>
        <div className={styles['instance-meta']}>
          <BrowserStatus instance={instance} />
          {!!productLabel && <span className={styles['browser-product']}>{productLabel}</span>}
        </div>
      </div>
    </div>
  )
}
