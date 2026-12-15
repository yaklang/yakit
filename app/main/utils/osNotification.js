const { app, ipcMain, Notification, BrowserWindow } = require('electron')
const { assertTrustedAppSender } = require('../security')

const CHANNEL = 'show-os-notification'
const DISMISS_CHANNEL = 'dismiss-os-notification'
const ACTION_CHANNEL = 'os-notification-action'
const APP_NAME = 'Memfit'
const liveNotifications = new Set()
const pendingActions = []
let activationBound = false
let toastAumidBound = false

// 与 packageScript/electron-builder.config.js 的 appId / extraMetadata.name 对齐
const PACKAGED_APP_AUMID = {
  yakit: 'io.yaklang.yakit',
  enpritrace: 'io.yaklang.enpritrace',
  enpritraceagent: 'io.yaklang.enpritraceagent',
  irify: 'io.yaklang.irify',
  irifyee: 'io.yaklang.irifyee',
  memfit: 'io.yaklang.memfit',
}

const packagedToastAumid = () => {
  const name = typeof app?.getName === 'function' ? String(app.getName() || '').toLowerCase() : ''
  if (PACKAGED_APP_AUMID[name]) return PACKAGED_APP_AUMID[name]
  return name ? `io.yaklang.${name}` : ''
}

const applyWindowsToastAumid = () => {
  if (toastAumidBound || process.platform !== 'win32') return
  toastAumidBound = true
  if (typeof app?.setAppUserModelId !== 'function') return
  const aumid = app.isPackaged ? packagedToastAumid() : process.execPath
  if (!aumid) return
  // 只设 AUMID，不改 app 名 / userData / YAKIT_HOME。快捷方式启动时 Windows 也会注入同一 appId。
  app.setAppUserModelId(aumid)
}

const isUsableWindow = (win) => !!win && !win.isDestroyed()

const isMemfitFocused = (win) => {
  const windows = typeof BrowserWindow?.getAllWindows === 'function' ? BrowserWindow.getAllWindows() : []
  const list = windows.length ? windows : isUsableWindow(win) ? [win] : []
  return list.some((item) => isUsableWindow(item) && typeof item.isFocused === 'function' && item.isFocused())
}

const sanitizeText = (value) => (typeof value === 'string' ? value.trim() : '')

const sendActionToRenderers = (payload) => {
  const windows = typeof BrowserWindow?.getAllWindows === 'function' ? BrowserWindow.getAllWindows() : []
  for (const item of windows) {
    if (!isUsableWindow(item) || typeof item.webContents?.send !== 'function') continue
    item.webContents.send(ACTION_CHANNEL, payload)
  }
}

const closeLiveNotification = (entry) => {
  try {
    if (typeof entry?.notification?.close === 'function') entry.notification.close()
  } catch {
    // 系统通知已被用户关掉时忽略
  }
  liveNotifications.delete(entry)
}

const isReviewToast = (item) => !!sanitizeText(item?.reviewId)

const matchesDismiss = (item, sessionId, reviewId) => {
  if (!sessionId && !reviewId) return false
  if (reviewId) return isReviewToast(item) && item.reviewId === reviewId
  return item.sessionId === sessionId
}

const dismissOsNotifications = (payload = {}) => {
  const sessionId = sanitizeText(payload.sessionId)
  const reviewId = sanitizeText(payload.reviewId)
  for (const entry of [...liveNotifications]) {
    if (matchesDismiss(entry, sessionId, reviewId)) closeLiveNotification(entry)
  }
  for (let i = pendingActions.length - 1; i >= 0; i--) {
    if (!matchesDismiss(pendingActions[i], sessionId, reviewId)) continue
    pendingActions[i].disposed = true
    pendingActions.splice(i, 1)
  }
}

const dispatchActionFromPending = (pending, index) => {
  if (!pending || pending.disposed) return
  const action = pending.actions[index]
  if (!action) return
  // Windows 会同时触发 Notification `action` 与 handleActivation，只转发一次
  if (pending.dispatchedIndex === index) return
  pending.dispatchedIndex = index
  sendActionToRenderers({
    actionId: action.id,
    sessionId: pending.sessionId,
    reviewId: pending.reviewId,
  })
}

const bindWindowsActivation = () => {
  if (activationBound || typeof Notification.handleActivation !== 'function') return
  activationBound = true
  Notification.handleActivation((details) => {
    if (!details || details.type !== 'action') return
    // 仅覆盖本进程内 Notification 被 GC 的情况，落到当前内存里最近一条带按钮的 toast。
    // 进程重启后 pendingActions 为空：Action Center 残留通知点按钮不会继续/取消审核。
    // 不持久化 toast id/arguments，因此不支持冷启动激活。
    const actionIndex = typeof details.actionIndex === 'number' ? details.actionIndex : -1
    dispatchActionFromPending(pendingActions[pendingActions.length - 1], actionIndex)
  })
}

/** 绑定 toast 激活，并在 win32 显式设置与安装包一致的 AUMID（不改 app 名）。 */
const bindOsNotificationRuntime = () => {
  applyWindowsToastAumid()
  bindWindowsActivation()
}

const showOsNotification = (win, payload = {}) => {
  if (typeof Notification.isSupported === 'function' && !Notification.isSupported()) {
    return { shown: false, reason: 'unsupported' }
  }
  const title = sanitizeText(payload.title)
  const body = sanitizeText(payload.body)
  if (!title && !body) return { shown: false, reason: 'empty' }
  if (isMemfitFocused(win)) return { shown: false, reason: 'focused' }
  bindOsNotificationRuntime()

  const actions = Array.isArray(payload.actions)
    ? payload.actions
        .slice(0, 2)
        .map((item) => ({
          id: sanitizeText(item?.id),
          type: 'button',
          text: sanitizeText(item?.text),
        }))
        .filter((item) => item.id && item.text)
    : []
  const sessionId = sanitizeText(payload.sessionId)
  const reviewId = sanitizeText(payload.reviewId)
  if (sessionId) dismissOsNotifications({ sessionId })
  const notification = new Notification({
    title: title || APP_NAME,
    body,
    urgency: payload.urgency === 'critical' ? 'critical' : 'normal',
    ...(actions.length ? { actions: actions.map(({ type, text }) => ({ type, text })) } : {}),
  })
  const liveEntry = { notification, sessionId, reviewId }
  liveNotifications.add(liveEntry)
  const pending = actions.length ? { actions, sessionId, reviewId } : undefined
  if (pending) {
    pendingActions.push(pending)
    if (pendingActions.length > 8) pendingActions.shift()
  }
  const release = () => liveNotifications.delete(liveEntry)
  const focusWindow = () => {
    if (!isUsableWindow(win)) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }
  notification.on('close', release)
  notification.on('failed', release)
  notification.on('click', focusWindow)
  if (pending) {
    notification.on('action', (event, index) => {
      const resolved = typeof event?.actionIndex === 'number' ? event.actionIndex : index
      dispatchActionFromPending(pending, resolved)
      if (actions[resolved]?.id === 'continue') focusWindow()
    })
  }
  notification.show()
  return { shown: true }
}

const registerChannel = (win, prefix = '') => {
  const channel = prefix + CHANNEL
  ipcMain.handle(channel, (event, payload) => {
    assertTrustedAppSender(event, channel)
    return showOsNotification(win, payload)
  })
  const dismissChannel = prefix + DISMISS_CHANNEL
  ipcMain.handle(dismissChannel, (event, payload) => {
    assertTrustedAppSender(event, dismissChannel)
    dismissOsNotifications(payload)
    return { dismissed: true }
  })
}

module.exports = {
  CHANNEL,
  DISMISS_CHANNEL,
  bindOsNotificationRuntime,
  showOsNotification,
  dismissOsNotifications,
  register: (win) => {
    registerChannel(win)
  },
  registerNewIPC: () => {},
}
