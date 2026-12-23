import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useRequest } from 'ahooks'
import { ChevronRightOutlined, DesktopComputerOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import { SystemInfo } from '@/constants/hardware'
import { LocalGVS } from '@/enums/localGlobal'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitManagedBrowser } from '@/services/electronBridge'
import { failed } from '@/utils/notification'
import { parseMCPImportConfig } from '../aiMCP/mcpImportConfig'
import { grpcAddMCPServer, grpcGetAllMCPServers, grpcUpdateMCPServer } from '../aiMCP/utils'
import type { MCPServer } from '../type/aiMCP'
import AIEntryGuide from '../components/AIEntryGuide/AIEntryGuide'
import { useYTrayStatus } from './YTraySetup'
import styles from './YTraySetup.module.scss'

const serverNames: Record<YTrayMcpServiceId, string> = {
  instances: 'ytray',
  browser: 'ytray-browser',
  computer: 'ytray-system',
}

const servicePaths: Record<YTrayMcpServiceId, string[]> = {
  instances: ['/mcp'],
  browser: ['/mcp', '/browser/mcp'],
  computer: ['/system/mcp'],
}

const serviceLabels = {
  instances: 'YTray.mcpInstances',
  browser: 'YTray.mcpBrowser',
  computer: 'YTray.mcpComputer',
} as const

function isLocalYTrayEndpoint(url: string, id: YTrayMcpServiceId) {
  try {
    const endpoint = new URL(url)
    return (
      endpoint.protocol === 'http:' &&
      endpoint.hostname === '127.0.0.1' &&
      !!endpoint.port &&
      !endpoint.username &&
      !endpoint.password &&
      !endpoint.search &&
      !endpoint.hash &&
      servicePaths[id].includes(endpoint.pathname)
    )
  } catch {
    return false
  }
}

function localMcpAddress(raw: string) {
  try {
    const url = new URL(raw)
    if (['http:', 'https:'].includes(url.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
      return url.origin + url.pathname
    }
  } catch {
    return undefined
  }
}

const getYTrayMcpServers = async () => {
  const { MCPServers } = await grpcGetAllMCPServers(
    {
      Keyword: 'ytray',
      Pagination: { Page: 1, Limit: 10000, Order: 'desc', OrderBy: 'updated_at' },
      IsShowToolList: false,
    },
    true,
  )
  return MCPServers ?? []
}

const sameEndpoint = (left: Pick<MCPServer, 'URL' | 'Type'>, right: Pick<MCPServer, 'URL' | 'Type'>) =>
  left.URL === right.URL && left.Type === right.Type

const authorization = (server: Pick<MCPServer, 'Headers'>) =>
  server.Headers?.find(({ Key }) => Key.toLowerCase() === 'authorization')?.Value

interface PortReplacement {
  service: YTrayMcpServiceId
  recordId: number
  oldURL: string
  newURL: string
}

interface YTrayMCPPanelProps {
  showGuide?: boolean
  onRefresh?: () => Promise<void>
  status?: Pick<ReturnType<typeof useYTrayStatus>, 'data' | 'mutate' | 'refresh' | 'setMcpEnabled'>
}

export const YTrayMCPPanel = ({ onRefresh, status, showGuide }: YTrayMCPPanelProps) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const triggerId = useId()
  const ownStatus = useYTrayStatus(!status)
  const { data, mutate, refresh, setMcpEnabled } = status ?? ownStatus
  const [busyId, setBusyId] = useState<YTrayMcpServiceId>()
  const [replacement, setReplacement] = useState<PortReplacement>()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const detailsRef = useRef<HTMLDivElement>(null)
  const remembered = useRef<YTrayMcpService[]>()
  const mounted = useRef(false)
  const requestId = useRef(0)
  if (data?.state === 'missing' || data?.state === 'unsupported') remembered.current = undefined
  else if (data?.state === 'running') remembered.current = data.services
  else if (data?.services?.length) remembered.current = data.services
  const services = remembered.current
  const live = data?.state === 'running' && !data.reconnecting
  const serviceIds = live
    ? services
        ?.map(({ id }) => id)
        .sort()
        .join(',')
    : undefined
  const readyIds =
    services
      ?.filter(({ ready }) => ready)
      .map(({ id }) => id)
      .sort() ?? []
  const canConnect = live && SystemInfo.mode === 'local'

  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useLayoutEffect(
    () => () => {
      requestId.current += 1
      if (mounted.current) {
        setBusyId(undefined)
        setReplacement(undefined)
      }
    },
    [live, serviceIds, canConnect],
  )

  const onEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !open) return
    event.stopPropagation()
    setOpen(false)
    triggerRef.current?.focus()
  }

  const readConfiguration = async (id: YTrayMcpServiceId) => {
    const configuration = parseMCPImportConfig(await yakitManagedBrowser.getYTrayMcpConfiguration(id))
    const entry =
      'entries' in configuration && configuration.entries.length === 1 ? configuration.entries[0] : undefined
    if (!entry || !('server' in entry) || !isLocalYTrayEndpoint(entry.server.URL, id)) {
      throw new Error(t('YTray.invalidMcpConfiguration'))
    }
    return { ...entry.server, Name: serverNames[id] }
  }

  const { data: connectedIds, refresh: refreshConnections } = useRequest(
    async () => {
      const servers = await getYTrayMcpServers()
      const matches = await Promise.all(
        readyIds.map(async (id) => {
          const server = servers.find((item) => item.Name === serverNames[id])
          if (!server?.Enable || server.ErrorMsg || !isLocalYTrayEndpoint(server.URL, id)) return
          const current = await readConfiguration(id).catch(() => undefined)
          if (current && sameEndpoint(server, current) && authorization(server) === authorization(current)) return id
        }),
      )
      return matches
    },
    {
      ready: canConnect && readyIds.length > 0,
      refreshDeps: [readyIds.join(',')],
      pollingInterval: 5000,
      pollingWhenHidden: false,
      onError: () => {},
    },
  )

  if (!data || !services?.length) return null

  const connect = async (id: YTrayMcpServiceId, isCurrent: () => boolean, approved?: PortReplacement) => {
    if (!isCurrent() || SystemInfo.mode !== 'local') return
    const params = await readConfiguration(id)
    if (!isCurrent() || SystemInfo.mode !== 'local') return
    const servers = await getYTrayMcpServers()
    if (!isCurrent() || SystemInfo.mode !== 'local') return
    const existing = servers.find((server) => server.Name === params.Name)
    if (existing && (!sameEndpoint(existing, params) || authorization(existing) !== authorization(params))) {
      if (existing.Type !== params.Type || !localMcpAddress(existing.URL)) {
        throw new Error(t('YTray.mcpNameConflict', { name: params.Name }))
      }
      const token = authorization(params)
      const sameService =
        isLocalYTrayEndpoint(existing.URL, id) &&
        !!token &&
        /^Bearer \S+$/i.test(token) &&
        authorization(existing) === token
      const confirmed =
        approved?.recordId === existing.ID && approved.oldURL === existing.URL && approved.newURL === params.URL
      if (!sameService && !confirmed) {
        setReplacement({ service: id, recordId: existing.ID, oldURL: existing.URL, newURL: params.URL })
        return
      }
    }
    const result = existing
      ? await grpcUpdateMCPServer({ ...params, ID: existing.ID }, true)
      : await grpcAddMCPServer(params, true)
    if (!result.Ok) throw new Error(result.Reason || t('YTray.invalidMcpConfiguration'))
    if (isCurrent()) await onRefresh?.()
  }

  const run = async (id: YTrayMcpServiceId, enabled?: boolean, approved?: PortReplacement) => {
    if (busyId || !live) return
    const currentRequestId = ++requestId.current
    const isCurrent = () => mounted.current && requestId.current === currentRequestId
    setBusyId(id)
    try {
      if (enabled === undefined) {
        await connect(id, isCurrent, approved)
      } else {
        const updated = await setMcpEnabled(id, enabled)
        if (!isCurrent()) return
        if (updated.length) {
          mutate((current) => {
            if (current?.state !== 'running') return current
            const services = current.services?.map((item) => updated.find((next) => next.id === item.id) ?? item)
            return { ...current, services }
          })
        }
        if (enabled && updated.some((service) => service.id === id && service.ready)) {
          await connect(id, isCurrent)
        }
      }
    } catch (error) {
      if (!mounted.current || isCurrent()) failed(t('YTray.actionFailed', { error: String(error) }))
    } finally {
      if (isCurrent()) {
        setBusyId(undefined)
        refresh()
        refreshConnections()
      }
    }
  }

  const started = services.filter(({ enabled }) => enabled).length
  const title = t('YTray.localYTray')
  const statusHint = data.reconnecting
    ? t('YTray.reconnecting')
    : data.state === 'stopped'
      ? t('YTray.stopped')
      : data.state === 'downloading'
        ? t('YTray.downloading', { progress: data.progress ?? 0 })
        : undefined

  return (
    <section className={styles['ytray-mcp']} aria-label={title}>
      <YakitPopover
        trigger="click"
        placement="rightTop"
        destroyOnHidden
        open={open}
        onOpenChange={setOpen}
        afterOpenChange={(visible) => {
          if (visible && open) detailsRef.current?.focus()
        }}
        classNames={{ root: styles['ytray-mcp-popover'] }}
        content={
          <div
            ref={detailsRef}
            className={styles['ytray-mcp-detail']}
            role="group"
            aria-label={title}
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={onEscape}
          >
            <div className={styles['ytray-mcp-detail-header']}>
              <span
                className={live ? styles['ytray-mcp-detail-dot'] : styles['ytray-mcp-detail-dot-inactive']}
                aria-hidden
              />
              <strong>{title}</strong>
              {statusHint && <span className={styles['ytray-mcp-detail-status']}>{statusHint}</span>}
            </div>
            <div className={styles['ytray-mcp-detail-card']}>
              {services.map(({ id, enabled, ready }) => {
                const label = t(serviceLabels[id])
                const connected = ready && canConnect && connectedIds?.includes(id)
                return (
                  <div key={id} className={styles['ytray-mcp-row']}>
                    <span className={styles['ytray-mcp-row-name']}>{label}</span>
                    <div className={styles['ytray-mcp-actions']}>
                      <span>
                        {statusHint ??
                          t(
                            connected
                              ? 'YTray.mcpConnected'
                              : ready
                                ? 'YTray.running'
                                : enabled
                                  ? 'YTray.mcpStarting'
                                  : 'YTray.mcpOff',
                          )}
                      </span>
                      {ready && !connected && canConnect && (
                        <YakitButton size="small" type="text2" disabled={!!busyId} onClick={() => void run(id)}>
                          {t('YTray.connectMcp')}
                        </YakitButton>
                      )}
                      <YakitSwitch
                        wrapperClassName={styles['ytray-mcp-switch']}
                        aria-label={label}
                        checked={enabled}
                        loading={busyId === id}
                        disabled={!live || !!busyId}
                        onChange={(checked) => void run(id, checked)}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        }
      >
        <button
          id={triggerId}
          ref={triggerRef}
          type="button"
          className={styles['ytray-mcp-trigger']}
          aria-expanded={open}
          onKeyDown={onEscape}
        >
          <span className={styles['ytray-mcp-trigger-info']}>
            <span className={styles['ytray-mcp-trigger-icon']} aria-hidden>
              <DesktopComputerOutlined size={14} color="currentColor" />
            </span>
            <span className={styles['ytray-mcp-trigger-name']}>{title}</span>
          </span>
          <span className={styles['ytray-mcp-trigger-meta']}>
            {statusHint ? (
              <span>{statusHint}</span>
            ) : (
              <>
                <span>{t('YTray.mcpOn')}</span>
                <em className={styles['ytray-mcp-count-on']}>{started}</em>
                <span>/</span>
                <span>{t('YTray.mcpOff')}</span>
                <em>{services.length - started}</em>
              </>
            )}
            <ChevronRightOutlined size={12} color="currentColor" />
          </span>
        </button>
      </YakitPopover>
      {showGuide && !open && (
        <AIEntryGuide
          targetId={triggerId}
          cacheKey={LocalGVS.AILocalYTrayGuideSeen}
          placement="right"
          title={title}
          content={t('YTray.localYTrayGuideContent')}
        />
      )}
      {replacement && canConnect && (
        <YakitModal
          open
          centered
          width={480}
          wrapClassName={styles['ytray-mcp-replace-modal']}
          title={t('YTray.replaceMcpTitle', { name: serverNames[replacement.service] })}
          okText={t('YTray.replaceMcp')}
          onCancel={() => setReplacement(undefined)}
          onOk={() => {
            setReplacement(undefined)
            void run(replacement.service, undefined, replacement)
          }}
        >
          <div className={styles['ytray-mcp-replace-body']}>
            <p>{t('YTray.replaceMcpHint')}</p>
            <dl>
              <dt>{t('YTray.oldMcpAddress')}</dt>
              <dd>{localMcpAddress(replacement.oldURL)}</dd>
              <dt>{t('YTray.newMcpAddress')}</dt>
              <dd>{replacement.newURL}</dd>
            </dl>
          </div>
        </YakitModal>
      )}
    </section>
  )
}
