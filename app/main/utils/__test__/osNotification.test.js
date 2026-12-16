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
  }
  const stubs = {
    electron: {
      app,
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

  it('releases a timed-out status toast without reviewId', () => {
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
