import { useEffect, useSyncExternalStore } from 'react'
import emiter from '@/utils/eventBus/eventBus'
import i18n from '@/i18n/i18n'
import { failed } from '@/utils/notification'
import { yakitManagedBrowser } from '@/services/electronBridge'
import {
  autoApproveYTrayPairings,
  callBrowserExtensionCapability,
  getBrowserExtensionSnapshot,
  type BrowserAutoApprovalError,
  type BrowserBridgeConnection,
  type BrowserExtensionSnapshot,
  type BrowserPairingRequest,
} from '@/pages/browserExtension/browserExtensionClient'

export interface AIBrowserTabPreview {
  id: number
  title: string
  url: string
  active?: boolean
  lastAccessed?: number
  favIconUrl?: string
}

export interface AIBrowserThumbnail {
  tabId: number
  title: string
  url: string
  capturedAt: number
  dataUrl: string
}

export interface AIBrowserInstance {
  id: string
  installationId: string
  name: string
  client: string
  clientVersion: string
  origin: string
  createdAt: number
  lastSeenAt: number
  online: boolean
  running: boolean
  identity?: string
  /** YTray / 托管实例 ID，离线后仍用于恢复历史 */
  managedInstanceId?: string
  connection?: BrowserBridgeConnection
  tab?: AIBrowserTabPreview
}

export const browserInstanceMentionName = (instance: AIBrowserInstance) => `${instance.identity || instance.name}`

export const formatLastSeen = (timestamp: number) => {
  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime()) || timestamp <= 0) return '-'
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

interface BrowserInstanceState {
  instances: AIBrowserInstance[]
  history: YTrayBrowserHistoryInstance[]
  pending: BrowserPairingRequest[]
  selectedId: string
  connectingId?: string
  loading: boolean
  error: string
  historyError: string
  autoApprovalErrors: Record<string, BrowserAutoApprovalError>
}

const BROWSER_INSTANCE_SELECTION_KEY = 'ai-agent.browser-instance.current'
const REFRESH_INTERVAL = 5_000
export const YTRAY_CONNECTION_TIMEOUT = 45_000

let state: BrowserInstanceState = {
  instances: [],
  history: [],
  pending: [],
  selectedId: '',
  loading: false,
  error: '',
  historyError: '',
  autoApprovalErrors: {},
}
let refreshSequence = 0
const pendingPreviews = new Map<string, string>()
let consumerCount = 0
let refreshTimer: number | undefined
let stopYTrayConnection: (() => void) | undefined
const listeners = new Set<() => void>()

const emitChange = () => listeners.forEach((listener) => listener())

const updateState = (next: Partial<BrowserInstanceState>) => {
  state = { ...state, ...next }
  emitChange()
}

const selectedIdFromStorage = () => {
  try {
    return window.localStorage.getItem(BROWSER_INSTANCE_SELECTION_KEY) || ''
  } catch {
    return ''
  }
}

const persistSelectedId = (id: string) => {
  try {
    window.localStorage.setItem(BROWSER_INSTANCE_SELECTION_KEY, id)
  } catch {
    // A browser instance can still be selected for this renderer session.
  }
}

const connectionByDevice = (snapshot: BrowserExtensionSnapshot) =>
  new Map((snapshot.status?.connections || []).map((connection) => [connection.deviceId, connection]))

const toTabPreview = (value: unknown): AIBrowserTabPreview | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const tab = value as Record<string, unknown>
  const id = Number(tab.id)
  const url = typeof tab.url === 'string' ? tab.url : ''
  if (!Number.isSafeInteger(id) || id < 1 || !url) return undefined
  return {
    id,
    url,
    active: tab.active === true,
    lastAccessed: typeof tab.lastAccessed === 'number' ? tab.lastAccessed : undefined,
    title: typeof tab.title === 'string' && tab.title.trim() ? tab.title : url,
    favIconUrl: typeof tab.favIconUrl === 'string' ? tab.favIconUrl : undefined,
  }
}

const readTabPreview = async (connection: BrowserBridgeConnection) => {
  if (!(connection.capabilities || []).includes('browser.tabs')) return undefined
  try {
    const tabs = await callBrowserExtensionCapability<unknown[]>(connection.deviceId, 'browser.tabs', {}, 8_000)
    if (!Array.isArray(tabs)) return undefined
    const previews = tabs.map(toTabPreview).filter((tab): tab is AIBrowserTabPreview => Boolean(tab))
    return (
      previews.find((tab) => tab.active) ||
      previews.sort((left, right) => (right.lastAccessed || 0) - (left.lastAccessed || 0))[0]
    )
  } catch {
    return undefined
  }
}

export const normalizeBrowserInstances = (
  snapshot: BrowserExtensionSnapshot,
  previews: Record<string, AIBrowserTabPreview | undefined> = {},
  profiles: YakitManagedBrowserProfile[] = [],
  previous: AIBrowserInstance[] = [],
): AIBrowserInstance[] => {
  const connections = connectionByDevice(snapshot)
  const previousById = new Map(previous.map((item) => [item.id, item]))
  const profilesByInstallation = new Map(
    profiles.filter((profile) => profile.installationId).map((profile) => [profile.installationId!, profile]),
  )
  return snapshot.devices
    .map((device) => {
      const connection = connections.get(device.id)
      const previousInstance = previousById.get(device.id)
      const profile = profilesByInstallation.get(device.installationId)
      return {
        ...device,
        name: profile?.name || device.name,
        client: connection?.client || device.client,
        clientVersion: connection?.clientVersion || device.clientVersion,
        online: Boolean(connection),
        running: Boolean(connection?.taskId),
        identity:
          connection?.managedInstance?.badge ||
          previousInstance?.identity ||
          (profile ? (profile.slotHint === 'left' ? 'A' : 'B') : undefined),
        managedInstanceId: connection?.managedInstance?.instanceId || previousInstance?.managedInstanceId,
        connection,
        tab: previews[device.id],
      }
    })
    .sort((left, right) => {
      if (left.online !== right.online) return left.online ? -1 : 1
      if (left.running !== right.running) return left.running ? -1 : 1
      if (left.identity && right.identity && left.identity !== right.identity) {
        return left.identity.localeCompare(right.identity)
      }
      if (left.identity !== right.identity) return left.identity ? -1 : 1
      return right.lastSeenAt - left.lastSeenAt
    })
}

const resolveSelectedId = (instances: AIBrowserInstance[]) => {
  const requested = state.selectedId || selectedIdFromStorage()
  if (requested && instances.some((instance) => instance.id === requested)) return requested
  return instances.find((instance) => instance.online)?.id || instances[0]?.id || ''
}

export const refreshBrowserInstances = async (quiet = false) => {
  const sequence = ++refreshSequence
  if (!quiet) updateState({ loading: true })
  try {
    const [initialSnapshot, profiles, historyResult] = await Promise.all([
      getBrowserExtensionSnapshot(),
      yakitManagedBrowser.list().catch(() => []),
      yakitManagedBrowser
        .listYTrayHistory()
        .then((history) => ({ history, error: '' }))
        .catch((error) => ({ history: state.history, error: `${error}` })),
    ])
    if (sequence !== refreshSequence) return
    const { snapshot, errors: autoApprovalErrors } = await autoApproveYTrayPairings(initialSnapshot)
    const bridgeError =
      snapshot.status && !snapshot.status.running ? snapshot.status.lastError || 'Browser Bridge 未运行' : ''
    const connected = snapshot.status?.connections || []
    if (sequence !== refreshSequence) return
    const previews = Object.fromEntries(state.instances.map((instance) => [instance.id, instance.tab]))
    const instances = normalizeBrowserInstances(snapshot, previews, profiles, state.instances)
    const selectedId = resolveSelectedId(instances)
    if (selectedId) persistSelectedId(selectedId)
    updateState({
      instances,
      history: historyResult.history || [],
      historyError: historyResult.error,
      autoApprovalErrors,
      pending: snapshot.pending,
      selectedId,
      loading: false,
      error: bridgeError,
    })
    for (const connection of connected) {
      const { deviceId, connectionId } = connection
      if (pendingPreviews.get(deviceId) === connectionId) continue
      pendingPreviews.set(deviceId, connectionId)
      void readTabPreview(connection).then((tab) => {
        if (pendingPreviews.get(deviceId) !== connectionId) return
        pendingPreviews.delete(deviceId)
        if (!tab) return
        updateState({
          instances: state.instances.map((instance) =>
            instance.id === deviceId && instance.connection?.connectionId === connectionId
              ? { ...instance, tab }
              : instance,
          ),
        })
      })
    }
  } catch (error) {
    if (sequence !== refreshSequence) return
    updateState({ loading: false, error: `${error}` })
  }
}

export const restoreBrowserHistory = async (id: string) => {
  await yakitManagedBrowser.restoreYTray(id)
}

export const readBrowserThumbnail = async (instance: AIBrowserInstance) => {
  if (
    !instance.online ||
    !instance.tab?.active ||
    !(instance.connection?.capabilities || []).includes('browser.thumbnail')
  )
    return undefined
  return callBrowserExtensionCapability<AIBrowserThumbnail>(
    instance.id,
    'browser.thumbnail',
    { tabId: instance.tab.id },
    8_000,
  )
}

export const selectBrowserInstance = (id: string) => {
  if (!state.instances.some((instance) => instance.id === id)) return
  stopYTrayConnection?.()
  persistSelectedId(id)
  updateState({ selectedId: id, connectingId: undefined })
}

const onBrowserExtensionChanged = () => void refreshBrowserInstances(true)

const start = () => {
  consumerCount += 1
  if (consumerCount !== 1) return
  void refreshBrowserInstances()
  emiter.on('onBrowserExtensionChanged', onBrowserExtensionChanged)
  refreshTimer = window.setInterval(() => void refreshBrowserInstances(true), REFRESH_INTERVAL)
}

const stop = () => {
  consumerCount = Math.max(0, consumerCount - 1)
  if (consumerCount !== 0) return
  emiter.off('onBrowserExtensionChanged', onBrowserExtensionChanged)
  if (refreshTimer !== undefined) window.clearInterval(refreshTimer)
  refreshTimer = undefined
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const onYTrayBrowserConnected = (id: string, onConnected: (deviceId: string) => void) => {
  const instanceId = id.toLowerCase()
  let active = true
  const checkConnection = () => {
    if (!active) return
    const connected = state.instances.find(({ online, connection }) => {
      const managed = connection?.managedInstance
      return online && managed?.manager === 'ytray' && managed.instanceId.toLowerCase() === instanceId
    })
    if (!connected) return
    stopWaiting()
    onConnected(connected.id)
  }
  const unsubscribe = subscribe(checkConnection)
  const stopWaiting = () => {
    active = false
    unsubscribe()
  }
  queueMicrotask(checkConnection)
  return stopWaiting
}

export const waitForYTrayBrowserConnection = (id: string) => {
  stopYTrayConnection?.()
  const wasRefreshing = consumerCount > 0
  start()

  const unsubscribe = onYTrayBrowserConnected(id, selectBrowserInstance)
  const timer = window.setTimeout(() => {
    stopYTrayConnection?.()
    updateState({ connectingId: undefined })
    failed(i18n.t('YTray.connectionTimedOut', { ns: 'aiAgent' }))
  }, YTRAY_CONNECTION_TIMEOUT)
  stopYTrayConnection = () => {
    unsubscribe()
    window.clearTimeout(timer)
    stopYTrayConnection = undefined
    stop()
  }
  updateState({ connectingId: id })
  if (wasRefreshing && state.connectingId === id) void refreshBrowserInstances(true)
}

const getSnapshot = () => state

export const useBrowserInstances = (enabled = true) => {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  useEffect(() => {
    if (!enabled) return
    start()
    return stop
  }, [enabled])
  return current
}
