// @vitest-environment node
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import vm from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const source = readFileSync(path.resolve('app/main/utils/osNotification.js'), 'utf8')

function loadOsNotification({
  platform = 'win32',
  isPackaged = false,
  appName = 'yakit',
  execPath = 'C:\\dev\\electron.exe',
} = {}) {
  const handlers = new Map()
  const show = vi.fn()
  const on = vi.fn()
  const created = []
  const instances = []
  const getAllWindows = vi.fn(() => [])
  const Notification = class {
    constructor(options) {
      this.options = options
      this.close = vi.fn()
      created.push(options)
      instances.push(this)
    }
    on(event, listener) {
      on(event, listener)
    }
    show() {
      show()
    }
  }
  Notification.isSupported = () => true
  Notification.handleActivation = vi.fn()
  const app = {
    isPackaged,
    getName: () => appName,
    setAppUserModelId: vi.fn(),
    setName: vi.fn(),
    setBadgeCount: vi.fn(),
  }
  const stubs = {
    electron: {
      app,
      nativeImage: { createFromDataURL: (png) => png },
      ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
      Notification,
      BrowserWindow: { getAllWindows },
    },
    '../security': { assertTrustedAppSender: vi.fn() },
  }
  const context = {
    module: { exports: {} },
    exports: {},
    require: (id) => stubs[id] ?? require(id),
    process: { platform, env: {}, execPath },
    setImmediate,
  }
  vm.runInNewContext(source, context)
  return {
    api: context.module.exports,
    handlers,
    show,
    on,
    created,
    instances,
    stubs,
    getAllWindows,
    Notification,
    app,
  }
}

const createdId = (created, index = 0) => created[index]?.id

const winStub = () => ({
  isDestroyed: () => false,
  isVisible: () => true,
  isMinimized: () => false,
  isFocused: () => false,
  restore: vi.fn(),
  show: vi.fn(),
  focus: vi.fn(),
  webContents: { send: vi.fn() },
})

describe('osNotification', () => {
  it('clears unread sessions and closes their notifications only on main document navigation', () => {
    const { api, handlers, app, instances } = loadOsNotification({ platform: 'darwin' })
    const win = winStub()
    const events = new Map()
    win.webContents.on = (name, fn) => events.set(name, fn)
    api.register(win)
    const navigate = events.get('did-start-navigation')
    const notify = handlers.get('show-os-notification')
    handlers.get('set-os-notification-session')({}, 'a')
    notify({}, { sessionId: 'a', reviewId: 'q1', body: 'question' })
    notify({}, { sessionId: 'b', body: 'complete' })

    navigate({}, '', true, true)
    navigate({}, '', false, false)
    expect(app.setBadgeCount.mock.calls).toEqual([[1], [2]])
    for (const toast of instances) expect(toast.close).not.toHaveBeenCalled()

    navigate({}, '', false, true)
    expect(app.setBadgeCount).toHaveBeenLastCalledWith(0)
    for (const toast of instances) expect(toast.close).toHaveBeenCalledOnce()
    win.isFocused = () => true
    notify({}, { sessionId: 'a', body: 'new question' })
    expect(app.setBadgeCount).toHaveBeenLastCalledWith(1)
  })

  it('counts unread sessions even when system banners are unavailable, and reads only the visible one', () => {
    const { api, handlers, app, Notification } = loadOsNotification({ platform: 'darwin' })
    const win = winStub()
    const events = new Map()
    win.on = (name, fn) => events.set(name, fn)
    api.register(win)
    Notification.isSupported = () => false
    const notify = handlers.get('show-os-notification')
    const select = handlers.get('set-os-notification-session')
    select({}, 'a')
    notify({}, { sessionId: 'a', reviewId: 'q1', body: 'question' })
    notify({}, { sessionId: 'a', reviewId: 'q2', body: 'question' })
    notify({}, { sessionId: 'b', body: 'interrupted' })
    handlers.get('dismiss-os-notification')({}, { sessionId: 'a', reviewId: 'q1' })
    expect(app.setBadgeCount.mock.calls).toEqual([[1], [2]])
    win.isFocused = () => true
    events.get('focus')()
    expect(app.setBadgeCount).toHaveBeenLastCalledWith(1)
    select({}, 'b')
    expect(app.setBadgeCount).toHaveBeenLastCalledWith(0)
  })

  it('dismisses Windows toasts after native restore returns and rechecks which chat is visible', async () => {
    const { api, handlers, instances } = loadOsNotification()
    const win = winStub()
    const events = new Map()
    win.on = (name, fn) => events.set(name, fn)
    win.setOverlayIcon = vi.fn()
    win.webContents.executeJavaScriptInIsolatedWorld = async () => 'badge'
    api.register(win)
    const select = handlers.get('set-os-notification-session')
    const notify = handlers.get('show-os-notification')
    select({}, 'a')
    notify({}, { sessionId: 'a', body: 'complete' })
    win.isFocused = () => true
    events.get('restore')()
    events.get('focus')()
    expect(instances[0].close).not.toHaveBeenCalled()
    await new Promise(setImmediate)
    expect(instances[0].close).toHaveBeenCalledOnce()
    expect(win.setOverlayIcon).toHaveBeenLastCalledWith(null, '')

    win.isFocused = () => false
    notify({}, { sessionId: 'a', body: 'interrupted' })
    win.isFocused = () => true
    events.get('focus')()
    select({}, 'b')
    await new Promise(setImmediate)
    expect(instances[1].close).not.toHaveBeenCalled()
  })

  it('keeps a minimized chat unread when Windows reports focus until restore', () => {
    const { api, handlers, show, app } = loadOsNotification({ platform: 'darwin' })
    const win = winStub()
    const events = new Map()
    win.on = (name, fn) => events.set(name, fn)
    win.isFocused = () => true
    win.isMinimized = () => true
    win.isVisible = () => false
    api.register(win)
    const select = handlers.get('set-os-notification-session')
    select({}, 'a')
    handlers.get('show-os-notification')({}, { sessionId: 'a', body: 'complete' })
    expect(show).toHaveBeenCalledOnce()
    select({}, 'a')
    events.get('focus')()
    expect(app.setBadgeCount.mock.calls).toEqual([[1]])
    win.isMinimized = () => false
    win.isVisible = () => true
    events.get('restore')()
    events.get('focus')()
    expect(app.setBadgeCount.mock.calls).toEqual([[1], [0]])
  })

  it('notifies about a different chat in the foreground and opens it without approving anything', () => {
    const { api, handlers, on, app, show } = loadOsNotification({ platform: 'darwin' })
    const win = winStub()
    win.isFocused = () => true
    api.register(win)
    const select = handlers.get('set-os-notification-session')
    select({}, 'a')
    const notify = handlers.get('show-os-notification')
    notify({}, { sessionId: 'a', body: 'done' })
    notify({}, { sessionId: 'b', reviewId: 'q', body: 'answer please' })
    expect(show).toHaveBeenCalledOnce()
    expect(app.setBadgeCount.mock.calls).toEqual([[1]])
    on.mock.calls.find(([name]) => name === 'close')[1]({ reason: 'timedOut' })
    expect(app.setBadgeCount.mock.calls).toEqual([[1]])
    on.mock.calls.find(([name]) => name === 'click')[1]()
    expect(win.webContents.send).toHaveBeenCalledWith('os-notification-action', { actionId: 'open', sessionId: 'b' })
    select({}, 'b')
    expect(app.setBadgeCount).toHaveBeenLastCalledWith(0)
    handlers.get('dismiss-os-notification')({}, { sessionId: 'b', reviewId: 'q' })
  })

  it('keeps the previous chat unread while a notification opens another tab', () => {
    const { api, handlers, on, app } = loadOsNotification({ platform: 'darwin' })
    const win = winStub()
    const events = new Map()
    win.on = (name, fn) => events.set(name, fn)
    win.focus = () => {
      win.isFocused = () => true
      events.get('focus')()
    }
    api.register(win)
    const select = handlers.get('set-os-notification-session')
    select({}, 'a')
    const notify = handlers.get('show-os-notification')
    notify({}, { sessionId: 'a', body: 'question' })
    notify({}, { sessionId: 'b', body: 'complete' })
    on.mock.calls.filter(([name]) => name === 'click')[1][1]()
    expect(app.setBadgeCount).toHaveBeenLastCalledWith(2)
    select({}, 'b')
    expect(app.setBadgeCount).toHaveBeenLastCalledWith(1)
    select({}, 'a')
    expect(app.setBadgeCount).toHaveBeenLastCalledWith(0)
  })

  it('prevents late Windows badge renders and old question dismissals from overwriting newer state', async () => {
    const { api, handlers } = loadOsNotification()
    const win = winStub()
    win.setOverlayIcon = vi.fn()
    const resolves = []
    win.webContents.executeJavaScriptInIsolatedWorld = vi.fn(() => new Promise((resolve) => resolves.push(resolve)))
    api.register(win)
    const notify = handlers.get('show-os-notification')
    const dismiss = handlers.get('dismiss-os-notification')
    notify({}, { sessionId: 'a', reviewId: 'q', body: 'question' })
    notify({}, { sessionId: 'a', body: 'complete' })
    dismiss({}, { sessionId: 'a', reviewId: 'q' })
    notify({}, { sessionId: 'b', body: 'interrupted' })
    resolves[1]('badge-2')
    await new Promise(setImmediate)
    expect(win.setOverlayIcon).toHaveBeenLastCalledWith('badge-2', '2')
    dismiss({}, { sessionId: 'a' })
    dismiss({}, { sessionId: 'b' })
    resolves[0]('badge-1')
    resolves[2]('badge-1')
    await Promise.resolve()
    expect(win.setOverlayIcon.mock.calls).toEqual([
      ['badge-2', '2'],
      [null, ''],
    ])
  })

  it('sets packaged Windows AUMID to the installer appId without renaming the app', () => {
    const { api, Notification, app } = loadOsNotification({ isPackaged: true, appName: 'memfit' })
    api.bindOsNotificationRuntime()
    expect(app.setAppUserModelId).toHaveBeenCalledWith('io.yaklang.memfit')
    expect(app.setName).not.toHaveBeenCalled()
    expect(Notification.handleActivation).toHaveBeenCalledOnce()
  })

  it('uses execPath as AUMID when unpackaged on Windows', () => {
    const { api, app } = loadOsNotification({ isPackaged: false, execPath: 'C:\\dev\\electron.exe' })
    api.bindOsNotificationRuntime()
    expect(app.setAppUserModelId).toHaveBeenCalledWith('C:\\dev\\electron.exe')
  })

  it('does not set AUMID on non-Windows', () => {
    const { api, app } = loadOsNotification({ platform: 'darwin', isPackaged: true, appName: 'memfit' })
    api.bindOsNotificationRuntime()
    expect(app.setAppUserModelId).not.toHaveBeenCalled()
  })

  it('falls back to Memfit when the title is empty', () => {
    const { api, created } = loadOsNotification({ appName: 'yakit' })
    expect(api.showOsNotification(winStub(), { title: '', body: 'done' })).toEqual({ shown: true })
    expect(created[0].title).toBe('Memfit')
  })

  it('does not attach a large toast image', () => {
    const { api, created, show } = loadOsNotification()
    expect(api.showOsNotification(winStub(), { title: '问点什么', body: 'done' })).toEqual({ shown: true })
    expect(show).toHaveBeenCalledOnce()
    expect(created[0].icon).toBeUndefined()
    expect(created[0].toastXml).toBeUndefined()
    expect(created[0].title).toBe('问点什么')
  })

  it('skips the system notification when Memfit is focused', () => {
    const { api, show } = loadOsNotification()
    const win = winStub()
    win.isFocused = () => true
    expect(api.showOsNotification(win, { title: 'AI', body: 'done' })).toEqual({ shown: false, reason: 'focused' })
    expect(show).not.toHaveBeenCalled()
  })

  it('shows the system notification when Memfit is not focused', () => {
    const { api, show } = loadOsNotification()
    expect(api.showOsNotification(winStub(), { title: 'AI', body: 'done' })).toEqual({ shown: true })
    expect(show).toHaveBeenCalledOnce()
  })

  it('clicking the notification restores and focuses the window', () => {
    const { api, on } = loadOsNotification()
    const win = winStub()
    api.showOsNotification(win, { title: 'AI', body: 'need reply' })
    const click = on.mock.calls.find(([event]) => event === 'click')?.[1]
    expect(typeof click).toBe('function')
    win.isMinimized = () => true
    click()
    expect(win.restore).toHaveBeenCalledOnce()
    expect(win.show).toHaveBeenCalledOnce()
    expect(win.focus).toHaveBeenCalledOnce()
  })

  it('forwards review actions to the renderer', () => {
    const { api, on, created, getAllWindows } = loadOsNotification()
    const win = winStub()
    getAllWindows.mockReturnValue([win])
    api.showOsNotification(win, {
      title: '问点什么',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
      actions: [
        { id: 'continue', text: '立即执行' },
        { id: 'dismiss', text: '关闭' },
      ],
    })
    expect(created[0].actions).toEqual([
      { type: 'button', text: '立即执行' },
      { type: 'button', text: '关闭' },
    ])
    const action = on.mock.calls.find(([event]) => event === 'action')?.[1]
    action({ actionIndex: 0 }, 0)
    expect(win.webContents.send).toHaveBeenCalledWith('os-notification-action', {
      actionId: 'continue',
      sessionId: 's1',
      reviewId: 'rev-1',
    })
  })

  it('dispatches Windows toast activation even if the Notification instance was collected', () => {
    const { api, created, getAllWindows, Notification } = loadOsNotification()
    const win = winStub()
    getAllWindows.mockReturnValue([win])
    api.showOsNotification(win, {
      title: '问点什么',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
      actions: [
        { id: 'continue', text: '立即执行' },
        { id: 'dismiss', text: '关闭' },
      ],
    })
    const onActivation = Notification.handleActivation.mock.calls[0][0]
    onActivation({ type: 'action', actionIndex: 0, arguments: createdId(created) })
    expect(win.webContents.send).toHaveBeenCalledWith('os-notification-action', {
      actionId: 'continue',
      sessionId: 's1',
      reviewId: 'rev-1',
    })
  })

  it('dispatches the clicked review toast, not the latest pending one', () => {
    const { api, on, getAllWindows } = loadOsNotification()
    const win = winStub()
    getAllWindows.mockReturnValue([win])
    api.showOsNotification(win, {
      title: '会话一',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    api.showOsNotification(win, {
      title: '会话二',
      body: 'need reply',
      sessionId: 's2',
      reviewId: 'rev-2',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    const action = on.mock.calls.find(([event]) => event === 'action')?.[1]
    action({ actionIndex: 0 }, 0)
    expect(win.webContents.send).toHaveBeenCalledWith('os-notification-action', {
      actionId: 'continue',
      sessionId: 's1',
      reviewId: 'rev-1',
    })
    expect(win.webContents.send).not.toHaveBeenCalledWith(
      'os-notification-action',
      expect.objectContaining({ sessionId: 's2' }),
    )
  })

  it.each([
    ['activation then instance', true],
    ['instance then activation', false],
  ])('forwards only session A once when Windows fires both callbacks (%s)', (_order, activationFirst) => {
    const { api, created, on, getAllWindows, Notification } = loadOsNotification()
    const win = winStub()
    getAllWindows.mockReturnValue([win])
    api.showOsNotification(win, {
      title: '会话一',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    api.showOsNotification(win, {
      title: '会话二',
      body: 'need reply',
      sessionId: 's2',
      reviewId: 'rev-2',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    const actionA = on.mock.calls.filter(([event]) => event === 'action').map(([, fn]) => fn)[0]
    const onActivation = Notification.handleActivation.mock.calls[0][0]
    const fireActivation = () => onActivation({ type: 'action', actionIndex: 0, arguments: createdId(created, 0) })
    const fireInstance = () => actionA({ actionIndex: 0 }, 0)
    if (activationFirst) {
      fireActivation()
      fireInstance()
    } else {
      fireInstance()
      fireActivation()
    }
    expect(win.webContents.send).toHaveBeenCalledTimes(1)
    expect(win.webContents.send).toHaveBeenCalledWith('os-notification-action', {
      actionId: 'continue',
      sessionId: 's1',
      reviewId: 'rev-1',
    })
  })

  it('does not forward the same Windows toast action twice', () => {
    const { api, created, on, getAllWindows, Notification } = loadOsNotification()
    const win = winStub()
    getAllWindows.mockReturnValue([win])
    api.showOsNotification(win, {
      title: '问点什么',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    const action = on.mock.calls.find(([event]) => event === 'action')?.[1]
    const onActivation = Notification.handleActivation.mock.calls[0][0]
    action({ actionIndex: 0 }, 0)
    onActivation({ type: 'action', actionIndex: 0, arguments: createdId(created) })
    expect(win.webContents.send).toHaveBeenCalledTimes(1)
  })

  it('matches Windows toast activation by notification id, not the latest pending toast', () => {
    const { api, created, getAllWindows, Notification } = loadOsNotification()
    const win = winStub()
    getAllWindows.mockReturnValue([win])
    api.showOsNotification(win, {
      title: '会话一',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    api.showOsNotification(win, {
      title: '会话二',
      body: 'need reply',
      sessionId: 's2',
      reviewId: 'rev-2',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    const onActivation = Notification.handleActivation.mock.calls[0][0]
    onActivation({ type: 'action', actionIndex: 0, arguments: createdId(created, 0) })
    expect(win.webContents.send).toHaveBeenCalledWith('os-notification-action', {
      actionId: 'continue',
      sessionId: 's1',
      reviewId: 'rev-1',
    })
    expect(win.webContents.send).not.toHaveBeenCalledWith(
      'os-notification-action',
      expect.objectContaining({ sessionId: 's2' }),
    )
    onActivation({ type: 'action', actionIndex: 0 })
    expect(win.webContents.send).toHaveBeenCalledTimes(1)
    onActivation({
      type: 'action',
      actionIndex: 0,
      arguments: `type=action&action=0&tag=${createdId(created, 1)}`,
    })
    expect(win.webContents.send).toHaveBeenCalledWith('os-notification-action', {
      actionId: 'continue',
      sessionId: 's2',
      reviewId: 'rev-2',
    })
  })

  it('does not dismiss all toasts when sessionId is empty', () => {
    const { api, instances } = loadOsNotification()
    const win = winStub()
    api.showOsNotification(win, {
      title: '问点什么',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    api.dismissOsNotifications({ sessionId: undefined })
    expect(instances[0].close).not.toHaveBeenCalled()
  })

  it('replaces leftover review toasts when a status toast is shown for the same session', () => {
    const { api, instances } = loadOsNotification()
    const win = winStub()
    api.showOsNotification(win, {
      title: '问点什么',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    api.showOsNotification(win, { title: 'AI', body: 'done', sessionId: 's1' })
    expect(instances[0].close).toHaveBeenCalledOnce()
    expect(instances[1].close).not.toHaveBeenCalled()
  })

  it('replaces previous status toasts for the same session', () => {
    const { api, instances } = loadOsNotification()
    const win = winStub()
    api.showOsNotification(win, { title: 'AI', body: 'err-1', sessionId: 's1' })
    api.showOsNotification(win, { title: 'AI', body: 'err-2', sessionId: 's1' })
    expect(instances[0].close).toHaveBeenCalledOnce()
    expect(instances[1].close).not.toHaveBeenCalled()
  })

  it('replaces previous review toasts for the same session', () => {
    const { api, instances } = loadOsNotification()
    const win = winStub()
    api.showOsNotification(win, {
      title: '问点什么',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    api.showOsNotification(win, {
      title: '问点什么',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-2',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    expect(instances[0].close).toHaveBeenCalledOnce()
    expect(instances[1].close).not.toHaveBeenCalled()
  })

  it('dismisses leftover review toasts after the UI already continued', () => {
    const { api, created, instances, getAllWindows, Notification } = loadOsNotification()
    const win = winStub()
    getAllWindows.mockReturnValue([win])
    api.showOsNotification(win, {
      title: '问点什么',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    api.dismissOsNotifications({ sessionId: 's1' })
    expect(instances[0].close).toHaveBeenCalledOnce()
    const onActivation = Notification.handleActivation.mock.calls[0][0]
    onActivation({ type: 'action', actionIndex: 0, arguments: createdId(created) })
    expect(win.webContents.send).not.toHaveBeenCalled()
  })

  it('dismisses by session and review id together', () => {
    const { api, instances } = loadOsNotification()
    const win = winStub()
    api.showOsNotification(win, {
      title: '会话一',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    api.showOsNotification(win, {
      title: '会话二',
      body: 'need reply',
      sessionId: 's2',
      reviewId: 'rev-2',
      actions: [{ id: 'continue', text: '立即执行' }],
    })
    api.dismissOsNotifications({ sessionId: 's1', reviewId: 'rev-1' })
    expect(instances[0].close).toHaveBeenCalledOnce()
    expect(instances[1].close).not.toHaveBeenCalled()
    api.dismissOsNotifications({ sessionId: 's2', reviewId: 'rev-other' })
    expect(instances[1].close).not.toHaveBeenCalled()
  })

  it('keeps a timed-out Windows toast so dismiss can still clear Action Center', () => {
    const { api, on, instances } = loadOsNotification()
    const win = winStub()
    api.showOsNotification(win, {
      title: '问点什么',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
    })
    const close = on.mock.calls.find(([event]) => event === 'close')?.[1]
    close({ reason: 'timedOut' })
    api.dismissOsNotifications({ sessionId: 's1', reviewId: 'rev-1' })
    expect(instances[0].close).toHaveBeenCalledOnce()
  })

  it('releases a user-canceled toast so dismiss does not close it again', () => {
    const { api, on, instances } = loadOsNotification()
    const win = winStub()
    api.showOsNotification(win, {
      title: '问点什么',
      body: 'need reply',
      sessionId: 's1',
      reviewId: 'rev-1',
    })
    const close = on.mock.calls.find(([event]) => event === 'close')?.[1]
    close({ reason: 'userCanceled' })
    api.dismissOsNotifications({ sessionId: 's1', reviewId: 'rev-1' })
    expect(instances[0].close).not.toHaveBeenCalled()
  })

  it('closes a buttonless review toast by the same session and review id', () => {
    const { api, instances } = loadOsNotification()
    const win = winStub()
    api.showOsNotification(win, {
      title: '问点什么',
      body: 'need reply',
      sessionId: 'handler-session',
      reviewId: 'rev-ui-1',
    })
    api.dismissOsNotifications({ sessionId: 'handler-session', reviewId: 'rev-ui-1' })
    expect(instances[0].close).toHaveBeenCalledOnce()
  })

  it('keeps a routed completion clickable in Notification Center until read', () => {
    const { api, handlers, instances, on } = loadOsNotification({ platform: 'darwin' })
    const win = winStub()
    api.register(win)
    handlers.get('show-os-notification')({}, { sessionId: 's1', body: 'done' })
    on.mock.calls.find(([name]) => name === 'close')[1]({ reason: 'timedOut' })
    on.mock.calls.find(([name]) => name === 'click')[1]()
    expect(win.webContents.send).toHaveBeenCalledWith('os-notification-action', { actionId: 'open', sessionId: 's1' })
    win.isFocused = () => true
    handlers.get('set-os-notification-session')({}, 's1')
    expect(instances[0].close).toHaveBeenCalledOnce()
  })

  it('releases a timed-out status toast without a route or reviewId', () => {
    const { api, on, instances } = loadOsNotification()
    api.showOsNotification(winStub(), { title: 'AI 任务已完成', body: 'done', sessionId: 's1' })
    const close = on.mock.calls.find(([event]) => event === 'close')?.[1]
    close({ reason: 'timedOut' })
    api.dismissOsNotifications({ sessionId: 's1' })
    expect(instances[0].close).not.toHaveBeenCalled()
  })

  it('caps retained timed-out review toasts', () => {
    const { api, on, instances } = loadOsNotification()
    const win = winStub()
    const total = 33
    for (let i = 0; i < total; i++) {
      api.showOsNotification(win, {
        title: `会话 ${i}`,
        body: 'need reply',
        sessionId: `s${i}`,
        reviewId: `rev-${i}`,
      })
    }
    const closeHandlers = on.mock.calls.filter(([event]) => event === 'close').map(([, fn]) => fn)
    closeHandlers.forEach((close) => close({ reason: 'timedOut' }))
    api.dismissOsNotifications({ sessionId: 's0', reviewId: 'rev-0' })
    expect(instances[0].close).not.toHaveBeenCalled()
    api.dismissOsNotifications({ sessionId: `s${total - 1}`, reviewId: `rev-${total - 1}` })
    expect(instances[total - 1].close).toHaveBeenCalledOnce()
  })

  it('registers prefixed and unprefixed IPC channels', async () => {
    const { api, handlers, stubs } = loadOsNotification()
    const win = winStub()
    api.register(win)
    api.registerNewIPC(win, undefined, 'EngineLink:')
    expect(handlers.has('show-os-notification')).toBe(true)
    expect(handlers.has('dismiss-os-notification')).toBe(true)
    expect(handlers.has('EngineLink:show-os-notification')).toBe(false)
    await handlers.get('show-os-notification')({}, { title: 'AI', body: 'err' })
    expect(stubs['../security'].assertTrustedAppSender).toHaveBeenCalled()
  })
})
