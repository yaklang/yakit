import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  dismissOSNotification,
  osNotificationBridgeTest,
  setOSNotificationActionHandler,
  setOSNotificationSession,
  showOSNotification,
} from '../osNotification'

const ipcRenderer = {
  on: vi.fn(),
  invoke: vi.fn(() => Promise.resolve()),
}

describe('renderer osNotification bridge', () => {
  const originalRequire = (window as Window & { require?: unknown }).require

  beforeEach(() => {
    osNotificationBridgeTest.reset()
    ipcRenderer.on.mockReset()
    ipcRenderer.invoke.mockReset()
    ipcRenderer.invoke.mockResolvedValue(undefined)
    ;(window as Window & { require: unknown }).require = () => ({ ipcRenderer })
  })

  afterEach(() => {
    osNotificationBridgeTest.reset()
    if (originalRequire) (window as Window & { require: unknown }).require = originalRequire
    else delete (window as Window & { require?: unknown }).require
  })

  it('registers the action listener once across show and handler bind', () => {
    showOSNotification({ title: 'AI', body: 'done' })
    setOSNotificationActionHandler(() => undefined)
    showOSNotification({ title: 'AI', body: 'again' })
    expect(ipcRenderer.on).toHaveBeenCalledTimes(1)
    expect(ipcRenderer.on).toHaveBeenCalledWith('os-notification-action', expect.any(Function))
    expect(ipcRenderer.invoke).toHaveBeenCalledWith('show-os-notification', {
      title: 'AI',
      body: 'done',
    })
  })

  it('ignores action payloads without actionId and uses the latest handler', () => {
    const first = vi.fn()
    const second = vi.fn()
    setOSNotificationActionHandler(first)
    setOSNotificationActionHandler(second)
    const listener = ipcRenderer.on.mock.calls[0][1] as (
      event: unknown,
      payload: { actionId?: string; sessionId?: string },
    ) => void
    listener({}, { sessionId: 's1' })
    listener({}, { actionId: 'continue', sessionId: 's1' })
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith({ actionId: 'continue', sessionId: 's1' })
  })

  it('reports active chat changes including leaving the AI page', () => {
    setOSNotificationSession('chat-a')
    setOSNotificationSession('')
    expect(ipcRenderer.invoke.mock.calls).toEqual([
      ['set-os-notification-session', 'chat-a'],
      ['set-os-notification-session', ''],
    ])
  })

  it('invokes dismiss over IPC', () => {
    dismissOSNotification({ sessionId: 's1', reviewId: 'rev-1' })
    expect(ipcRenderer.invoke).toHaveBeenCalledWith('dismiss-os-notification', {
      sessionId: 's1',
      reviewId: 'rev-1',
    })
  })

  it('does not throw outside Electron', () => {
    delete (window as Window & { require?: unknown }).require
    expect(() => {
      setOSNotificationActionHandler(() => undefined)
      showOSNotification({ title: 'AI', body: 'done' })
      dismissOSNotification({ sessionId: 's1' })
    }).not.toThrow()
    expect(ipcRenderer.on).not.toHaveBeenCalled()
    expect(ipcRenderer.invoke).not.toHaveBeenCalled()
  })
})
