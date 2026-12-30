const { app, ipcMain, Notification, BrowserWindow, nativeImage } = require('electron')
const { assertTrustedAppSender } = require('../security')

const CHANNEL = 'show-os-notification'
const DISMISS_CHANNEL = 'dismiss-os-notification'
const SESSION_CHANNEL = 'set-os-notification-session'
const ACTION_CHANNEL = 'os-notification-action'
const APP_NAME = 'Memfit'
const liveNotifications = new Set()
const MAX_LIVE_NOTIFICATIONS = 32
const pendingActions = []
let activationBound = false
let toastAumidBound = false
let toastSeq = 0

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

// Windows 最小化后可能仍报告焦点。只有用户能看见当前会话时才算已读。
const isViewingWindow = (win) => isUsableWindow(win) && win.isVisible() && !win.isMinimized() && win.isFocused()

const isMemfitFocused = (win) => {
  const windows = typeof BrowserWindow?.getAllWindows === 'function' ? BrowserWindow.getAllWindows() : []
  const list = windows.length ? windows : isUsableWindow(win) ? [win] : []
  return list.some(isViewingWindow)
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

const nextToastId = () => {
  toastSeq += 1
  return `n${toastSeq.toString(36)}${Date.now().toString(36)}`
}

/** 超时提醒会在应用内处理完后 close() 清理；极端情况下也不能让主进程对象无界增长。 */
const trackLiveNotification = (entry) => {
  liveNotifications.add(entry)
  while (liveNotifications.size > MAX_LIVE_NOTIFICATIONS) {
    const oldest = liveNotifications.values().next().value
    if (!oldest) break
    liveNotifications.delete(oldest)
  }
}

const matchesDismiss = (item, sessionId, reviewId) => {
  if (!sessionId && !reviewId) return false
  if (sessionId && item.sessionId !== sessionId) return false
  if (reviewId && item.reviewId !== reviewId) return false
  return true
}

const pendingFromToastId = (toastId) => {
  const id = sanitizeText(toastId)
  if (!id) return undefined
  return pendingActions.find((item) => item.toastId === id)
}

const toastIdFromActivation = (details) => {
  const args = sanitizeText(details?.arguments)
  if (!args) return ''
  const ids = pendingActions.map((item) => item.toastId).filter(Boolean)
  if (ids.includes(args)) return args
  const tagged = /(?:^|[?&])tag=([^&]*)/.exec(args)
  const tag = sanitizeText(tagged ? tagged[1] : '')
  if (ids.includes(tag)) return tag
  return ''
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
    // Windows 先走全局回调再派发实例事件；按 toast id 查找，对不上则忽略，避免批到另一会话。
    // 进程重启后 pendingActions 为空：Action Center 残留通知点按钮不会继续/取消审核。
    const pending = pendingFromToastId(toastIdFromActivation(details))
    if (!pending) return
    const actionIndex = typeof details.actionIndex === 'number' ? details.actionIndex : -1
    dispatchActionFromPending(pending, actionIndex)
  })
}

/** 绑定 toast 激活，并在 win32 显式设置与安装包一致的 AUMID（不改 app 名）。 */
const bindOsNotificationRuntime = () => {
  applyWindowsToastAumid()
  bindWindowsActivation()
}

const showOsNotification = (win, payload = {}, { focused = isMemfitFocused(win), openSession } = {}) => {
  if (typeof Notification.isSupported === 'function' && !Notification.isSupported()) {
    return { shown: false, reason: 'unsupported' }
  }
  const title = sanitizeText(payload.title)
  const body = sanitizeText(payload.body)
  if (!title && !body) return { shown: false, reason: 'empty' }
  if (focused) return { shown: false, reason: 'focused' }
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
  const toastId = nextToastId()
  const notification = new Notification({
    id: toastId,
    title: title || APP_NAME,
    body,
    urgency: payload.urgency === 'critical' ? 'critical' : 'normal',
    ...(actions.length ? { actions: actions.map(({ type, text }) => ({ type, text })) } : {}),
  })
  const liveEntry = { notification, sessionId, reviewId, toastId }
  trackLiveNotification(liveEntry)
  const pending = actions.length ? { toastId, actions, sessionId, reviewId } : undefined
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
  // 横幅消失后仍可从通知中心打开会话，保留点击监听至已读或被替换（最多 32 条）。
  notification.on('close', (details) => {
    const reason = details?.reason
    if ((reason === 'timedOut' || reason === 'applicationHidden') && (reviewId || (sessionId && openSession))) return
    release()
  })
  notification.on('failed', release)
  notification.on('click', () => {
    if (!isUsableWindow(win)) return
    if (sessionId) openSession?.(sessionId)
    focusWindow()
  })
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

// 只将本地计数传到隔离环境画图，不把会话文本或外部图像交给任务栏。
function drawNotificationBadge(count) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#e33244'
  ctx.beginPath()
  ctx.arc(16, 16, 16, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.font = `bold ${count < 10 ? 24 : count < 100 ? 20 : 15}px "Segoe UI", sans-serif`
  ctx.textAlign = 'center'
  const label = count > 99 ? '99+' : String(count)
  const metrics = ctx.measureText(label)
  ctx.fillText(label, 16, 16 + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2)
  return canvas.toDataURL()
}

const registerChannel = (win) => {
  let activeSession = ''
  // 一个会话只占一个角标。异步提问可以并存，撤回某个问题不能抹掉后来的完成或中断。
  const unread = new Map()
  const updateBadge = async () => {
    const count = unread.size
    if (process.platform !== 'win32') {
      app.setBadgeCount(count)
      return
    }
    if (!isUsableWindow(win)) return
    if (!count) {
      win.setOverlayIcon(null, '')
      return
    }
    const code = `(${drawNotificationBadge.toString()})(${count})`
    const png = await win.webContents.executeJavaScriptInIsolatedWorld(999, [{ code }])
    if (isUsableWindow(win) && unread.size === count)
      win.setOverlayIcon(nativeImage.createFromDataURL(png), String(count))
  }
  const changeBadge = () => {
    // 窗口重载、平台不支持角标时仍需正常发送通知。
    void updateBadge().catch(() => {})
  }
  const readActive = () => {
    if (activeSession && isViewingWindow(win) && unread.delete(activeSession)) {
      dismissOsNotifications({ sessionId: activeSession })
      changeBadge()
    }
  }
  const openSession = (sessionId) => {
    if (activeSession === sessionId) return
    // 点击通知先唤起窗口、后切换页签时，不能把原来的会话一并标为已读。
    activeSession = ''
    win.webContents.send(ACTION_CHANNEL, { actionId: 'open', sessionId })
  }
  const onWindowActive = () => {
    // Windows 在处理原生窗口恢复消息时同步 close 可能留下通知，下一轮再核对可见会话。
    if (process.platform === 'win32') setImmediate(readActive)
    else readActive()
  }
  win.on?.('focus', onWindowActive)
  win.on?.('restore', onWindowActive)
  win.webContents.on?.('did-start-navigation', (_event, _url, inPlace, mainFrame) => {
    if (!mainFrame || inPlace) return
    activeSession = ''
    for (const sessionId of unread.keys()) dismissOsNotifications({ sessionId })
    unread.clear()
    changeBadge()
  })
  ipcMain.handle(SESSION_CHANNEL, (event, sessionId) => {
    assertTrustedAppSender(event, SESSION_CHANNEL)
    activeSession = sanitizeText(sessionId)
    readActive()
  })
  ipcMain.handle(CHANNEL, (event, payload) => {
    assertTrustedAppSender(event, CHANNEL)
    const sessionId = sanitizeText(payload?.sessionId)
    if (!sessionId || !(sanitizeText(payload.title) || sanitizeText(payload.body)))
      return showOsNotification(win, payload)
    if (activeSession === sessionId && isViewingWindow(win)) {
      return { shown: false, reason: 'focused' }
    }
    // 系统横幅被禁用或超时消失时仍保留未读数。
    const previousCount = unread.size
    if (!unread.has(sessionId)) unread.set(sessionId, new Set())
    unread.get(sessionId).add(sanitizeText(payload.reviewId))
    if (unread.size !== previousCount) changeBadge()
    return showOsNotification(win, payload, { focused: false, openSession })
  })
  ipcMain.handle(DISMISS_CHANNEL, (event, payload) => {
    assertTrustedAppSender(event, DISMISS_CHANNEL)
    dismissOsNotifications(payload)
    const sessionId = sanitizeText(payload?.sessionId)
    const reviewId = sanitizeText(payload?.reviewId)
    const pending = unread.get(sessionId)
    if (reviewId) pending?.delete(reviewId)
    if (pending && (!reviewId || !pending.size)) {
      unread.delete(sessionId)
      changeBadge()
    }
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
