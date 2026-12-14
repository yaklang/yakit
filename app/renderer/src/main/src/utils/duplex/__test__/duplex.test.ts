import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const autoApproveYTrayPairings = vi.fn((_snapshot?: unknown) =>
  Promise.resolve({ snapshot: { pending: [] }, errors: {} }),
)
const refreshWorkspaceCatalog = vi.fn(async () => {})
vi.mock('@/pages/ai-agent/aiWorkspace/loadWorkspaceCatalog', () => ({
  refreshWorkspaceCatalog: () => refreshWorkspaceCatalog(),
}))
const onData = vi.fn()
const cancel = vi.fn()
const duplexWrite = vi.fn(async (..._args: unknown[]) => {})

vi.mock('@/pages/browserExtension/browserExtensionClient', () => ({
  autoApproveYTrayPairings: (...args: unknown[]) => autoApproveYTrayPairings(...args),
}))

vi.mock('@/services/electronBridge', () => ({
  yakitDuplex: {
    write: (...args: unknown[]) => duplexWrite(...args),
    start: vi.fn(() => Promise.resolve()),
  },
  yakitStream: {
    cancel: (...args: unknown[]) => cancel(...args),
    onData: (...args: unknown[]) => onData(...args),
    onError: () => () => {},
    onEnd: () => () => {},
  },
}))

vi.mock('@/utils/envfile', () => ({ isWFCacheEdition: () => true }))
vi.mock('@/utils/notification', () => ({
  info: vi.fn(),
  yakitFailed: vi.fn(),
  yakitNotify: vi.fn(),
}))

vi.mock('@/utils/kv', () => ({
  setRemoteValue: vi.fn(),
  getRemoteValue: vi.fn(),
}))

vi.mock('@/utils/clipboard', () => ({
  setClipboardText: vi.fn(),
}))

vi.mock('@/utils/mitmDebugHooks', () => ({
  areMITMDebugHooksEnabled: () => false,
}))

vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: () => null,
}))

vi.mock('@/components/HTTPFlowTable/HTTPFlowTable.observability', () => ({
  mitmFlowObservability: {
    setFlowCommittedMode: vi.fn(),
    recordDuplexNotification: vi.fn(),
    recordHTTPFlowCommitted: vi.fn(),
  },
}))

vi.mock('@/components/HTTPFlowTable/HTTPFlowTable.committed', () => ({
  createMITMFlowCommittedRefreshScheduler: () => ({
    request: vi.fn(),
    cancel: vi.fn(),
  }),
}))

import emiter from '@/utils/eventBus/eventBus'
import { startupDuplexConn } from '../duplex'

describe('duplex managed browser auto-approve', () => {
  let dataHandler: ((data: { MessageType: string; Timestamp?: number; Data?: Uint8Array }) => void) | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    dataHandler = undefined
    onData.mockImplementation((_token: string, handler: typeof dataHandler) => {
      dataHandler = handler
      return () => {}
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it.each(['global', 'browser_extension'] as const)(
    '%s 消息触发 autoApproveYTrayPairings 并在结束后发出 onBrowserExtensionChanged',
    async (messageType) => {
      const onChanged = vi.fn()
      emiter.on('onBrowserExtensionChanged', onChanged)

      startupDuplexConn()
      expect(onData).toHaveBeenCalled()
      expect(dataHandler).toBeTypeOf('function')

      dataHandler?.({
        MessageType: messageType,
        Timestamp: Date.now(),
        Data: new TextEncoder().encode('{}'),
      })

      await vi.waitFor(() => {
        expect(autoApproveYTrayPairings).toHaveBeenCalledTimes(1)
        expect(onChanged).toHaveBeenCalledWith('')
      })

      emiter.off('onBrowserExtensionChanged', onChanged)
    },
  )
})

it('registers the Web Fuzzer editor and routes operation frames', async () => {
  let handler: (data: { MessageType: string; Data: Uint8Array }) => void = () => {}
  onData.mockImplementation((_token, listener) => {
    handler = listener
    return () => {}
  })
  const receive = vi.fn()
  emiter.on('onWebFuzzerWorkspace', receive)
  try {
    startupDuplexConn()
    await vi.waitFor(() =>
      expect(duplexWrite).toHaveBeenCalledWith(
        expect.objectContaining({ MessageType: 'web_fuzzer_workspace/subscribe' }),
        expect.any(String),
      ),
    )
    const message = { operationId: 'op', projectId: 'a', phase: 'prepare' }
    handler({ MessageType: 'web_fuzzer_workspace', Data: new TextEncoder().encode(JSON.stringify(message)) })
    expect(receive).toHaveBeenCalledWith(message)
  } finally {
    emiter.off('onWebFuzzerWorkspace', receive)
  }
})

it('duplex 工作区变更在没有 AI stream 时仍刷新目录与会话归属', async () => {
  let handler: (data: { MessageType: string; Data: Uint8Array }) => void = () => {}
  onData.mockImplementation((_token, listener) => {
    handler = listener
    return () => {}
  })
  startupDuplexConn()
  handler({ MessageType: 'ai_workspace', Data: new TextEncoder().encode('{"action":"changed"}') })
  await vi.waitFor(() => expect(refreshWorkspaceCatalog).toHaveBeenCalledTimes(1))
})
