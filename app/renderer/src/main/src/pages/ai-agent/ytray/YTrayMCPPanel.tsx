import { useState } from 'react'
import { DesktopComputerOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import { SystemInfo } from '@/constants/hardware'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitManagedBrowser } from '@/services/electronBridge'
import { failed } from '@/utils/notification'
import { parseMCPImportConfig } from '../aiMCP/mcpImportConfig'
import { grpcAddMCPServer, grpcGetAllMCPServers, grpcUpdateMCPServer } from '../aiMCP/utils'
import type { MCPServer } from '../type/aiMCP'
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

export function YTrayMCPPanel({ servers, onRefresh }: { servers: MCPServer[]; onRefresh: () => Promise<void> }) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const { data, mutate, refresh } = useYTrayStatus()
  const [busyId, setBusyId] = useState<YTrayMcpServiceId>()
  if (data?.state !== 'running' || !data.services?.length) return null

  const connect = async (id: YTrayMcpServiceId) => {
    if (SystemInfo.mode !== 'local') return
    const configuration = parseMCPImportConfig(await yakitManagedBrowser.getYTrayMcpConfiguration(id))
    const entry =
      'entries' in configuration && configuration.entries.length === 1 ? configuration.entries[0] : undefined
    if (!entry || !('server' in entry) || !isLocalYTrayEndpoint(entry.server.URL, id)) {
      throw new Error(t('YTray.invalidMcpConfiguration'))
    }
    if (SystemInfo.mode !== 'local') return
    const params = { ...entry.server, Name: serverNames[id] }
    const { MCPServers } = await grpcGetAllMCPServers(
      {
        Keyword: params.Name,
        Pagination: { Page: 1, Limit: 50, Order: 'desc', OrderBy: 'updated_at' },
        IsShowToolList: false,
      },
      true,
    )
    const existing = MCPServers?.find((server) => server.Name === params.Name)
    if (existing && existing.URL !== params.URL) {
      throw new Error(t('YTray.mcpNameConflict', { name: params.Name }))
    }
    if (SystemInfo.mode !== 'local') return
    const result = existing
      ? await grpcUpdateMCPServer({ ...params, ID: existing.ID }, true)
      : await grpcAddMCPServer(params, true)
    if (!result.Ok) throw new Error(result.Reason || t('YTray.invalidMcpConfiguration'))
    await onRefresh()
  }

  const run = async (id: YTrayMcpServiceId, enabled?: boolean) => {
    if (busyId) return
    setBusyId(id)
    try {
      if (enabled === undefined) {
        await connect(id)
      } else {
        const services = await yakitManagedBrowser.setYTrayMcpEnabled(id, enabled)
        mutate({ ...data, services })
        if (enabled && services.some((service) => service.id === id && service.ready)) {
          await connect(id)
        }
      }
    } catch (error) {
      failed(t('YTray.actionFailed', { error: String(error) }))
    } finally {
      setBusyId(undefined)
      refresh()
    }
  }

  return (
    <section className={styles['ytray-mcp']} aria-label={t('YTray.localYTray')}>
      <header className={styles['ytray-mcp-header']}>
        <DesktopComputerOutlined size={15} color="currentColor" />
        {t('YTray.localYTray')}
      </header>
      {data.services.map(({ id, enabled, ready }) => {
        const label = t(serviceLabels[id])
        const connected =
          ready &&
          SystemInfo.mode === 'local' &&
          servers.some(
            (server) =>
              server.Name === serverNames[id] &&
              server.Enable &&
              !server.ErrorMsg &&
              isLocalYTrayEndpoint(server.URL, id),
          )
        return (
          <div key={id} className={styles['ytray-mcp-row']}>
            <div className={styles['details']}>
              <strong>{label}</strong>
              <span>
                {t(
                  connected
                    ? 'YTray.mcpConnected'
                    : ready
                      ? 'YTray.running'
                      : enabled
                        ? 'YTray.mcpStarting'
                        : 'YTray.mcpOff',
                )}
              </span>
            </div>
            <div className={styles['ytray-mcp-actions']}>
              {ready && !connected && SystemInfo.mode === 'local' && (
                <YakitButton size="small" type="text2" disabled={!!busyId} onClick={() => void run(id)}>
                  {t('YTray.connectMcp')}
                </YakitButton>
              )}
              <YakitSwitch
                aria-label={label}
                checked={enabled}
                loading={busyId === id}
                disabled={!!busyId}
                onChange={(checked) => void run(id, checked)}
              />
            </div>
          </div>
        )
      })}
    </section>
  )
}
