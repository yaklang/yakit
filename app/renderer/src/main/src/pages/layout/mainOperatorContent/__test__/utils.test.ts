import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const notification = vi.hoisted(() => ({ yakitNotify: vi.fn() }))
vi.mock('@/utils/notification', () => notification)

let originalRequire: unknown
let ipc: { invoke: ReturnType<typeof vi.fn> }

beforeEach(() => {
  vi.resetModules()
  notification.yakitNotify.mockClear()
  originalRequire = (window as any).require
  ipc = { invoke: vi.fn() }
  ;(window as any).require = (id: string) =>
    id === 'electron' ? { ipcRenderer: ipc } : (originalRequire as (id: string) => unknown)(id)
})

afterEach(() => {
  ;(window as any).require = originalRequire
})

const load = async () => {
  const handoff = await import('@/store/webFuzzerHandoff')
  const utils = await import('../utils')
  return { ...handoff, ...utils }
}

it('blocks save and delete history requests while workspace is busy', async () => {
  const { createWorkspaceHandoff, apiSaveFuzzerConfig, apiDeleteFuzzerConfig } = await load()
  const session = createWorkspaceHandoff({
    initialize: () => new Promise<void>(() => {}),
    flush: async () => {},
    read: async () => ({ projectId: 'p', workspaceRevision: 'p/1', cache: '[]', sequence: '[]' }),
    apply: vi.fn(),
    reply: async () => {},
    report: vi.fn(),
  })
  try {
    void session.receive({ phase: 'prepare', operationId: 'op', projectId: 'p' })
    await expect(apiSaveFuzzerConfig({ Data: [] })).rejects.toThrow('Workspace is busy')
    await expect(apiDeleteFuzzerConfig({ PageId: [], DeleteAll: false })).rejects.toThrow('Workspace is busy')
    expect(ipc.invoke).not.toHaveBeenCalled()
    expect(notification.yakitNotify).not.toHaveBeenCalled()
  } finally {
    session.dispose()
  }
})

it('forwards history requests and keeps error notification behavior', async () => {
  const { apiSaveFuzzerConfig, apiDeleteFuzzerConfig } = await load()
  ipc.invoke.mockResolvedValueOnce({ ok: 1 })
  await expect(apiSaveFuzzerConfig({ Data: [] })).resolves.toEqual({ ok: 1 })
  expect(ipc.invoke).toHaveBeenCalledWith('SaveFuzzerConfig', { Data: [] })

  ipc.invoke.mockRejectedValueOnce(new Error('db'))
  await expect(apiDeleteFuzzerConfig({ PageId: ['a'], DeleteAll: false })).rejects.toThrow('db')
  expect(ipc.invoke).toHaveBeenLastCalledWith('DeleteFuzzerConfig', { PageId: ['a'], DeleteAll: false })
  expect(notification.yakitNotify).toHaveBeenCalledWith('error', '删除fuzzer历史失败:Error: db')

  notification.yakitNotify.mockClear()
  ipc.invoke.mockRejectedValueOnce(new Error('hidden'))
  await expect(apiSaveFuzzerConfig({ Data: [] }, true)).rejects.toThrow('hidden')
  expect(notification.yakitNotify).not.toHaveBeenCalled()
})
