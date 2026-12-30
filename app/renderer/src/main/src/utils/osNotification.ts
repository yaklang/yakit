export type OSNotificationUrgency = 'normal' | 'critical'

export interface OSNotificationAction {
  id: string
  text: string
}

export interface OSNotificationPayload {
  title: string
  body: string
  urgency?: OSNotificationUrgency
  actions?: OSNotificationAction[]
  sessionId?: string
  reviewId?: string
}

export type OSNotificationActionPayload = {
  actionId: string
  sessionId?: string
  reviewId?: string
}

type OSNotificationActionHandler = (payload: OSNotificationActionPayload) => void

const SHOW_CHANNEL = 'show-os-notification'
const ACTION_CHANNEL = 'os-notification-action'
const DISMISS_CHANNEL = 'dismiss-os-notification'
const SESSION_CHANNEL = 'set-os-notification-session'

let actionHandler: OSNotificationActionHandler | undefined
let listening = false

const listenNotificationActions = () => {
  if (listening) return
  try {
    const { ipcRenderer } = window.require('electron')
    ipcRenderer.on(ACTION_CHANNEL, (_event: unknown, payload: OSNotificationActionPayload) => {
      if (payload?.actionId) actionHandler?.(payload)
    })
    listening = true
  } catch {
    // 非 Electron 时不影响业务
  }
}

export const setOSNotificationActionHandler = (handler?: OSNotificationActionHandler) => {
  actionHandler = handler
  if (handler) listenNotificationActions()
}

export const setOSNotificationSession = (sessionId: string) => {
  try {
    const { ipcRenderer } = window.require('electron')
    void ipcRenderer.invoke(SESSION_CHANNEL, sessionId).catch(() => undefined)
  } catch {
    // 非 Electron 环境不显示系统角标。
  }
}

/** 经主进程弹出操作系统通知 */
export const showOSNotification = (payload: OSNotificationPayload) => {
  try {
    const { ipcRenderer } = window.require('electron')
    listenNotificationActions()
    void ipcRenderer.invoke(SHOW_CHANNEL, payload).catch(() => undefined)
  } catch {
    // 非 Electron 或 IPC 不可用时不影响业务
  }
}

/** 关掉已处理或过期的审核系统通知，避免右下角继续排队弹出 */
export const dismissOSNotification = (payload: { sessionId?: string; reviewId?: string }) => {
  try {
    const { ipcRenderer } = window.require('electron')
    void ipcRenderer.invoke(DISMISS_CHANNEL, payload).catch(() => undefined)
  } catch {
    // 非 Electron 或 IPC 不可用时不影响业务
  }
}

export const osNotificationBridgeTest = {
  reset() {
    actionHandler = undefined
    listening = false
  },
}
