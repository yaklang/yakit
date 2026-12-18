import { readFileSync } from 'node:fs'
import { EventEmitter } from 'node:events'
import ts from 'typescript'
import _ from 'lodash'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHTTPFuzzerRun } from '../httpFuzzerRun'
import { fuzzerPageScope, fuzzerRawStore, saveFuzzerRaw } from '../fuzzerRawStore'
import { FuzzerResponseSizeWarnBytes } from '@/defaultConstants/HTTPFuzzerPage'
import { createMcpWebFuzzerExecutionSlot } from '../mcpWebFuzzerExecutionSlot'
import { editorFoldBinaryFuzztag, fuzzerBinarySettingsVisible } from '../fuzzerBinaryFold'
import { applyWebFuzzerPageRuntimeRefresh } from '../webFuzzerPageRefresh'
import { createWorkspaceHandoff, registerWorkspaceEditor } from '@/store/webFuzzerHandoff'

// Execute the real page control paths without loading Monaco and the Electron UI.
// This tests IPC/state integration, not React rendering or end-to-end traffic.
const source = ts.createSourceFile(
  'HTTPFuzzerPage.tsx',
  readFileSync('app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx', 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
)
const findOne = (predicate: (node: ts.Node) => boolean) => {
  const matches: ts.Node[] = []
  const visit = (node: ts.Node) => {
    predicate(node) && matches.push(node)
    ts.forEachChild(node, visit)
  }
  visit(source)
  expect(matches).toHaveLength(1)
  return matches[0].getText(source)
}

it('lets the AI sidebar use the default model selector', () => {
  const chat = findOne(
    (node) => ts.isCallExpression(node) && node.expression.getText(source) === 'renderHistoryAIReActChat',
  )
  expect(chat).not.toContain('footerRightTypes')
})

it('opens the AI panel through the outer WebFuzzer tab entry', () => {
  const declaration = findOne(
    (node) =>
      ts.isVariableStatement(node) &&
      node.declarationList.declarations.some((item) => item.name.getText(source) === 'openAiPanel'),
  )
  const emit = vi.fn()
  const setShowFreeChat = vi.fn()
  const code = ts.transpileModule(declaration, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const openAiPanel = new Function('useMemoizedFn', 'emiter', 'setShowFreeChat', `${code}\nreturn openAiPanel`)(
    (fn: unknown) => fn,
    { emit },
    setShowFreeChat,
  )
  openAiPanel()
  expect(emit).toHaveBeenCalledExactlyOnceWith('sequenceOrCodeSendSwitchTypeToFuzzer', JSON.stringify({ type: 'ai' }))
  expect(setShowFreeChat).toHaveBeenCalledWith(true)
})

it('builds request parameters with execution delays without changing saved tab settings', () => {
  const declaration = findOne(
    (node) =>
      ts.isVariableStatement(node) &&
      node.declarationList.declarations.some((item) => item.name.getText(source) === 'getFuzzerRequestParams'),
  )
  const slot = createMcpWebFuzzerExecutionSlot(() => ({
    executionId: 'delay-override',
    pageId: 'page',
    expiresAt: Date.now() + 10_000,
    minDelaySeconds: 0,
    maxDelaySeconds: 0,
  }))
  const tabSettings = { minDelaySeconds: 3, maxDelaySeconds: 5, proxy: [] }
  const bindings = {
    useMemoizedFn: (fn: unknown) => fn,
    advancedConfigValue: tabSettings,
    advancedConfigValueToFuzzerRequests: (value: typeof tabSettings) => ({
      DelayMinSeconds: value.minDelaySeconds,
      DelayMaxSeconds: value.maxDelaySeconds,
    }),
    mcpExecutionSlotRef: { current: slot },
    getProxyValue: () => ({ proxyEndpoints: '' }),
    StringToUint8Array: () => new Uint8Array(),
    requestRef: { current: 'GET /' },
    hotPatchCodeRef: { current: '' },
    hotPatchCodeWithParamGetterRef: { current: '' },
    props: { id: 'page' },
    browserTransformRequestFields: () => ({}),
    browserTransformSelection: undefined,
  }
  const code = ts.transpileModule(declaration, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const getParams = new Function(...Object.keys(bindings), `${code}\nreturn getFuzzerRequestParams`)(
    ...Object.values(bindings),
  )
  expect(getParams()).toMatchObject({ DelayMinSeconds: 3, DelayMaxSeconds: 5 })
  slot.tryStart('page', false)
  expect(getParams()).toMatchObject({ FuzzerIndex: 'delay-override', DelayMinSeconds: 0, DelayMaxSeconds: 0 })
  slot.release()
  expect(getParams()).toMatchObject({ FuzzerIndex: undefined, DelayMinSeconds: 3, DelayMaxSeconds: 5 })
  expect(tabSettings).toEqual({ minDelaySeconds: 3, maxDelaySeconds: 5, proxy: [] })
})

const controls = [
  'resetResponse',
  'cancelCurrentHTTPFuzzer',
  'submitToHTTPFuzzer',
  'resumeAndPause',
  'loadHistory',
  'getList',
]
const declarations = controls.map((name) =>
  findOne(
    (node) =>
      ts.isVariableStatement(node) &&
      node.declarationList.declarations.some((declaration) => declaration.name.getText(source) === name),
  ),
)
const streamEffect = findOne(
  (node) =>
    ts.isExpressionStatement(node) &&
    ts.isCallExpression(node.expression) &&
    node.expression.expression.getText(source) === 'useEffect' &&
    node.getText(source).includes('streamCleanupRef.current = undefined'),
)
const streamRegistration = findOne(
  (node) =>
    ts.isVariableStatement(node) &&
    node.declarationList.declarations.some(
      (declaration) => declaration.name.getText(source) === 'registerHTTPFuzzerStream',
    ),
)
const buildHistoryQueryParamsDecl = findOne(
  (node) =>
    ts.isVariableStatement(node) &&
    node.declarationList.declarations.some(
      (declaration) => declaration.name.getText(source) === 'buildHistoryQueryParams',
    ),
)
const addListResponseBytesDecl = findOne(
  (node) =>
    ts.isVariableStatement(node) &&
    node.declarationList.declarations.some(
      (declaration) => declaration.name.getText(source) === 'addListResponseBytes',
    ),
)
const executable = ts.transpileModule(
  [buildHistoryQueryParamsDecl, ...declarations, addListResponseBytesDecl, streamRegistration, streamEffect].join('\n'),
  {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  },
).outputText

const setup = (deferStreamEffect = false) => {
  const ipc = new EventEmitter()
  const invoke = vi.fn(async (channel: string): Promise<any> => {
    if (channel === 'GetHistoryHTTPFuzzerTask') return { OriginRequest: { Request: 'GET /history' } }
  })
  const tokenRef = { current: 'test-token' }
  let tokenSequence = 0
  let firstResponse: any = { RequestRaw: [] }
  let cleanup: () => void = () => {}
  let pendingStreamEffect: (() => void) | undefined
  const bindings: Record<string, any> = {
    _,
    createHTTPFuzzerRun,
    saveFuzzerRaw,
    fuzzerPageScope,
    fuzzerRawStore,
    FuzzerResponseSizeWarnBytes,
    props: { id: 'page' },
    useMemoizedFn: (fn: unknown) => fn,
    useEffect: (fn: () => () => void) => {
      const commitEffect = () => {
        cleanup = fn()
      }
      if (deferStreamEffect) pendingStreamEffect = commitEffect
      else commitEffect()
    },
    ipcRenderer: Object.assign(ipc, { invoke }),
    emptyFuzzer: { RequestRaw: [] },
    setFirstResponse: vi.fn((value) => {
      firstResponse = value
    }),
    getFirstResponse: () => firstResponse,
    setLoading: vi.fn(),
    setIsPause: vi.fn(),
    setLoadingHistory: vi.fn(),
    setLoadingText: vi.fn(),
    setSuccessCount: vi.fn(),
    setFailedCount: vi.fn(),
    setFuzzerListVersion: vi.fn(),
    // 推进假定时器超过 500ms 会触发 throttled run.update 的落点
    updateData: vi.fn(),
    setCurrentSelectId: vi.fn(),
    setBrowserTransformSelection: vi.fn(),
    updateConcurrentLoad: vi.fn(),
    setRedirectedResponse: vi.fn(),
    getNewCurrentPage: vi.fn(),
    syncTotal: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
    logger: vi.fn(),
    httpFuzzerLog: (value: unknown) => value,
    yakitNotify: vi.fn(),
    yakitFailed: vi.fn(),
    t: (value: string) => value,
    filterColorTag: () => undefined,
    // 每次发送（resetResponse 轮换 token）都会消耗一个新 token
    randomString: () => `token-${(tokenSequence += 1)}`,
    ChunkedDataDirection: { UNSPECIFIED: 0 },
    setDefaultResponseSearch: vi.fn(),
    setDroppedCount: vi.fn(),
    setFuzzerTableMaxData: vi.fn(),
    advancedConfigValue: { resNumlimit: 100, proxy: [] },
    checkProxyEndpoints: vi.fn(),
    setRemoteValue: vi.fn(),
    FuzzerRemoteGV: {},
    getFuzzerRequestParams: () => ({ Request: 'GET /new', RequestRaw: new Uint8Array([1]) }),
    fuzzerTaskId: '42',
    setHasExtractorRules: vi.fn(),
    onSaveHTTPFuzzerByPageId: vi.fn(),
    isPause: true,
    onSetFuzzerConfig: vi.fn(),
    refreshRequest: vi.fn(),
    Uint8ArrayToString: () => 'GET /history',
    showAll: false,
    setTotal: vi.fn(),
    failed: vi.fn(),
  }
  const refs = {
    streamRunRef: null,
    streamCleanupRef: undefined,
    tokenRef,
    taskIDRef: '',
    runtimeIdRef: '',
    dCountRef: 0,
    successFuzzerRef: [],
    failedFuzzerRef: [],
    fuzzerResChartDataBufferRef: [],
    successCountRef: 0,
    failedCountRef: 0,
    retryRef: false,
    matchRef: false,
    setNewCurrentPageRef: true,
    inViewportRef: true,
    restoreOpRef: 0,
    fuzzerTableMaxDataRef: 100,
    responseBytesRef: 0,
    responseSizeWarnedRef: false,
    responseSearchDraftRef: '',
    requestRef: '',
    previewNetworkRef: undefined,
    loadingRef: false,
    mcpExecutionSlotRef: createMcpWebFuzzerExecutionSlot(),
    startMcpExecutionRef: () => {},
  }
  Object.entries(refs).forEach(([key, current]) => {
    bindings[key] = key === 'tokenRef' ? tokenRef : { current }
  })
  const api = new Function(...Object.keys(bindings), `${executable}\nreturn { ${controls.join(', ')} }`)(
    ...Object.values(bindings),
  )
  const token = () => tokenRef.current as string
  const send = (id: string, ok = true) =>
    ipc.emit(
      `${token()}-data`,
      {},
      {
        UUID: id,
        TaskId: '42',
        RuntimeID: 'runtime-a',
        Ok: ok,
        RequestRaw: new Uint8Array([1]),
        ResponseRaw: new Uint8Array([2]),
      },
    )
  const emitError = (details = 'stream failed') => ipc.emit(`${token()}-error`, {}, details)
  const emitEnd = () => ipc.emit(`${token()}-end`)
  return {
    api,
    bindings,
    ipc,
    invoke,
    send,
    emitError,
    emitEnd,
    token,
    flushStreamEffect: () => {
      pendingStreamEffect?.()
      pendingStreamEffect = undefined
    },
    dispose: () => cleanup(),
  }
}

describe('HTTPFuzzerPage real IPC control paths', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it.each(['end', 'error'])('finishes a fast history %s before React runs effects', async (terminal) => {
    const { api, bindings: b, invoke, ipc, token, flushStreamEffect, dispose } = setup(true)
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'QueryHistoryHTTPFuzzerTaskEx') return { Data: [{ BasicInfo: { Id: 7 } }], Total: 1 }
      if (channel === 'GetHistoryHTTPFuzzerTask') return { OriginRequest: { Request: 'GET /history' } }
      if (channel === 'HTTPFuzzer') {
        // 主进程可以在新 token 的 passive effect 提交之前结束本地历史回放。
        void Promise.resolve().then(() => ipc.emit(`${token()}-${terminal}`, {}, 'history failed'))
      }
    })
    api.getList(1)
    await Promise.resolve()
    await Promise.resolve()
    flushStreamEffect()
    await vi.runAllTimersAsync()
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(false)
    expect(b.setLoading).toHaveBeenLastCalledWith(false)
    expect(b.setIsPause).toHaveBeenLastCalledWith(true)
    dispose()
  })

  it('keeps a fast failed history response before React runs effects', async () => {
    const { api, bindings: b, invoke, send, emitEnd, flushStreamEffect, dispose } = setup(true)
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'GetHistoryHTTPFuzzerTask') return { OriginRequest: { Request: 'GET /history' } }
      if (channel === 'HTTPFuzzer') {
        void Promise.resolve().then(() => {
          send('failed-history', false)
          emitEnd()
        })
      }
    })
    api.loadHistory(7)
    await Promise.resolve()
    flushStreamEffect()
    await vi.runAllTimersAsync()
    expect(b.failedFuzzerRef.current.map((row: any) => row.UUID)).toEqual(['failed-history'])
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(false)
    dispose()
  })

  it('cancels a pending history list query and ignores its late result after a fresh send', async () => {
    const { api, bindings: b, invoke, emitEnd, dispose } = setup()
    // 上一个 run 已结束，finish(cancel) 本身不会再次调用 onEnd。
    api.submitToHTTPFuzzer()
    emitEnd()
    await vi.runAllTimersAsync()
    let resolveList: (value: unknown) => void = () => {}
    invoke.mockImplementation((channel: string) =>
      channel === 'QueryHistoryHTTPFuzzerTaskEx'
        ? new Promise((resolve) => {
            resolveList = resolve
          })
        : Promise.resolve(undefined),
    )
    api.getList(1)
    await api.cancelCurrentHTTPFuzzer()
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(false)
    expect(b.setLoading).toHaveBeenLastCalledWith(false)
    api.submitToHTTPFuzzer()
    resolveList({ Data: [{ BasicInfo: { Id: 7 } }], Total: 1 })
    await vi.runAllTimersAsync()
    expect(invoke).not.toHaveBeenCalledWith('HTTPFuzzer', { HistoryWebFuzzerId: 7 }, expect.any(String))
    expect(b.setLoading).toHaveBeenLastCalledWith(true)
    dispose()
  })

  it('does not unlock a newer history load when a cancelled list query rejects late', async () => {
    const { api, bindings: b, invoke, dispose } = setup()
    let rejectList: (error: Error) => void = () => {}
    invoke.mockImplementation((channel: string) =>
      channel === 'QueryHistoryHTTPFuzzerTaskEx'
        ? new Promise((_resolve, reject) => {
            rejectList = reject
          })
        : Promise.resolve({ OriginRequest: { Request: 'GET /new-history' } }),
    )
    api.getList(1)
    await api.cancelCurrentHTTPFuzzer()
    api.loadHistory(8)
    rejectList(new Error('late query failure'))
    await vi.runAllTimersAsync()
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(true)
    expect(b.setLoading).toHaveBeenLastCalledWith(true)
    expect(b.failed).not.toHaveBeenCalled()
    dispose()
  })

  it('ignores pending history details and releases stream listeners after unmount', async () => {
    const { api, bindings: b, invoke, ipc, token, dispose } = setup()
    let resolveDetails: (value: unknown) => void = () => {}
    invoke.mockImplementation((channel: string) =>
      channel === 'GetHistoryHTTPFuzzerTask'
        ? new Promise((resolve) => {
            resolveDetails = resolve
          })
        : Promise.resolve(undefined),
    )
    api.loadHistory(7)
    await Promise.resolve()
    const activeToken = token()
    dispose()
    resolveDetails({ OriginRequest: { Request: 'GET /late-history' } })
    await vi.runAllTimersAsync()
    expect(b.refreshRequest).not.toHaveBeenCalled()
    expect(b.setCurrentSelectId).not.toHaveBeenCalledWith(7)
    expect(invoke).toHaveBeenCalledWith('cancel-HTTPFuzzer', activeToken)
    for (const event of ['data', 'error', 'end']) expect(ipc.listenerCount(`${activeToken}-${event}`)).toBe(0)
  })

  it('publishes gateway selection and removal to the shared cache immediately', () => {
    const declaration = findOne(
      (node) =>
        ts.isVariableStatement(node) &&
        node.declarationList.declarations.some(
          (entry) => entry.name.getText(source) === 'setBrowserTransformSelection',
        ),
    )
    const code = ts.transpileModule(declaration, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
    const cached = { pageId: 'page', pageParamsInfo: { webFuzzerPageInfo: { request: 'POST /login' } } }
    const bindings = {
      useMemoizedFn: (fn: unknown) => fn,
      queryPagesDataById: () => cached,
      updatePagesDataCacheById: vi.fn(),
      updateBrowserTransformSelection: vi.fn(),
      YakitRoute: { HTTPFuzzer: 'fuzzer' },
      props: { id: 'page' },
    }
    const setSelection = new Function(...Object.keys(bindings), `${code}\nreturn setBrowserTransformSelection`)(
      ...Object.values(bindings),
    )
    for (const selection of [{ deviceId: 'browser', profileId: 'profile', profileName: 'AES' }, undefined]) {
      setSelection(selection)
      expect(bindings.updatePagesDataCacheById).toHaveBeenLastCalledWith('fuzzer', {
        ...cached,
        pageParamsInfo: { webFuzzerPageInfo: { request: 'POST /login', browserTransformSelection: selection } },
      })
      expect(bindings.updateBrowserTransformSelection).toHaveBeenLastCalledWith(selection)
    }
  })

  it('stops A and sends B with fresh counters and row indexes without receiving end', async () => {
    const { api, bindings: b, send, dispose } = setup()
    api.submitToHTTPFuzzer()
    send('a1')
    send('a2')
    send('a3', false)
    await api.cancelCurrentHTTPFuzzer()
    expect(b.setLoading).toHaveBeenLastCalledWith(false)
    expect(b.taskIDRef.current).toBe('')
    expect(b.successFuzzerRef.current).toHaveLength(2)
    expect(b.getNewCurrentPage).not.toHaveBeenCalled()
    api.submitToHTTPFuzzer()
    send('b1')
    vi.advanceTimersByTime(500)
    expect(b.setSuccessCount).toHaveBeenLastCalledWith(1)
    expect(b.setFailedCount).toHaveBeenLastCalledWith(0)
    expect(b.successFuzzerRef.current.map((r: any) => [r.UUID, r.Count])).toEqual([['b1', 0]])
    expect(b.failedFuzzerRef.current).toEqual([])
    dispose()
  })

  it('handles terminal error immediately, preserves rows and allows another send', () => {
    const { api, bindings: b, send, emitError, dispose } = setup()
    api.submitToHTTPFuzzer()
    send('a1')
    emitError('unavailable')
    expect(b.yakitNotify).toHaveBeenCalled()
    expect(b.setLoading).toHaveBeenLastCalledWith(false)
    expect(b.setIsPause).toHaveBeenLastCalledWith(true)
    expect(b.taskIDRef.current).toBe('')
    expect(b.stop).toHaveBeenCalled()
    expect(b.successFuzzerRef.current).toHaveLength(1)
    expect(b.getNewCurrentPage).not.toHaveBeenCalled()
    send('late')
    expect(b.successFuzzerRef.current).toHaveLength(1)
    api.submitToHTTPFuzzer()
    send('b1')
    expect(b.successFuzzerRef.current[0].Count).toBe(0)
    dispose()
  })

  it('cancels delayed completion and old first-response updates on a fresh send', () => {
    const { api, bindings: b, send, emitEnd, dispose } = setup()
    api.submitToHTTPFuzzer()
    send('a1')
    b.inViewportRef.current = false
    send('a1')
    expect(b.streamRunRef.current.state.firstResponseDirty).toBe(true)
    emitEnd()
    api.submitToHTTPFuzzer()
    expect(b.taskIDRef.current).toBe('')
    expect(b.streamRunRef.current.state.pendingFirstResponse).toBeNull()
    b.inViewportRef.current = true
    vi.advanceTimersByTime(500)
    expect(b.setLoading).toHaveBeenLastCalledWith(true)
    expect(b.getFirstResponse().RequestRaw).toEqual([])
    expect(b.getNewCurrentPage).not.toHaveBeenCalled()
    send('b1')
    expect(b.getFirstResponse().UUID).toBe('b1')
    dispose()
  })

  it('does not auto-select latest history when cancellation precedes a history load', async () => {
    const { api, bindings: b, invoke, send, emitEnd, token, dispose } = setup()
    api.submitToHTTPFuzzer()
    send('a1')
    emitEnd()
    await api.cancelCurrentHTTPFuzzer()
    api.loadHistory(7)
    await vi.runAllTimersAsync()
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(true)
    expect(b.setLoadingText).toHaveBeenCalledWith('HTTPFuzzerPage.loadingData')
    expect(invoke).toHaveBeenCalledWith('HTTPFuzzer', { HistoryWebFuzzerId: 7 }, token())
    expect(b.setCurrentSelectId).toHaveBeenLastCalledWith(7)
    expect(b.setBrowserTransformSelection).toHaveBeenLastCalledWith(undefined)
    expect(b.getNewCurrentPage).not.toHaveBeenCalled()
    dispose()
  })

  it('resets history loading when HTTPFuzzer rejects and the operation is still current', async () => {
    const { api, bindings: b, invoke, dispose } = setup()
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'HTTPFuzzer') throw new Error('history failed')
      if (channel === 'GetHistoryHTTPFuzzerTask') return { OriginRequest: { Request: 'GET /history' } }
    })
    api.loadHistory(7)
    await vi.runAllTimersAsync()
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(false)
    expect(b.setLoading).toHaveBeenLastCalledWith(false)
    expect(b.loadingRef.current).toBe(false)
    expect(b.setCurrentSelectId).not.toHaveBeenCalledWith(7)
    expect(b.onSetFuzzerConfig).not.toHaveBeenCalled()
    dispose()
  })

  it('does not reset history loading when a newer operation supersedes a rejected load', async () => {
    const { api, bindings: b, invoke, dispose } = setup()
    let rejectHttp: (error: Error) => void = () => {}
    invoke.mockImplementation((channel: string) => {
      if (channel === 'HTTPFuzzer') {
        return new Promise((_resolve, reject) => {
          rejectHttp = reject
        })
      }
      return Promise.resolve(undefined)
    })
    api.loadHistory(7)
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(true)
    expect(b.setLoading).toHaveBeenLastCalledWith(true)
    b.restoreOpRef.current += 1
    rejectHttp(new Error('stale'))
    await vi.runAllTimersAsync()
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(true)
    expect(b.setLoading).not.toHaveBeenCalledWith(false)
    expect(b.loadingRef.current).toBe(true)
    expect(b.setCurrentSelectId).not.toHaveBeenCalledWith(7)
    dispose()
  })

  it('resets history loading when GetHistoryHTTPFuzzerTask rejects and the operation is still current', async () => {
    const { api, bindings: b, invoke, dispose } = setup()
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'GetHistoryHTTPFuzzerTask') throw new Error('record deleted')
    })
    api.loadHistory(7)
    await vi.runAllTimersAsync()
    expect(invoke).toHaveBeenCalledWith('HTTPFuzzer', { HistoryWebFuzzerId: 7 }, expect.any(String))
    expect(invoke).toHaveBeenCalledWith('GetHistoryHTTPFuzzerTask', { Id: 7 })
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(false)
    expect(b.setLoading).toHaveBeenLastCalledWith(false)
    expect(b.loadingRef.current).toBe(false)
    expect(b.setCurrentSelectId).not.toHaveBeenCalledWith(7)
    expect(b.onSetFuzzerConfig).not.toHaveBeenCalled()
    dispose()
  })

  it('does not reset history loading when a newer operation supersedes a rejected history query', async () => {
    const { api, bindings: b, invoke, dispose } = setup()
    let rejectTask: (error: Error) => void = () => {}
    invoke.mockImplementation((channel: string) => {
      if (channel === 'GetHistoryHTTPFuzzerTask') {
        return new Promise((_resolve, reject) => {
          rejectTask = reject
        })
      }
      return Promise.resolve(undefined)
    })
    api.loadHistory(7)
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(true)
    expect(b.setLoading).toHaveBeenLastCalledWith(true)
    b.restoreOpRef.current += 1
    rejectTask(new Error('record deleted'))
    await vi.runAllTimersAsync()
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(true)
    expect(b.setLoading).not.toHaveBeenCalledWith(false)
    expect(b.loadingRef.current).toBe(true)
    expect(b.setCurrentSelectId).not.toHaveBeenCalledWith(7)
    expect(b.onSetFuzzerConfig).not.toHaveBeenCalled()
    dispose()
  })

  it('resets history loading immediately when the history page is empty', async () => {
    const { api, bindings: b, invoke, dispose } = setup()
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'QueryHistoryHTTPFuzzerTaskEx') return { Data: [], Total: 0 }
      if (channel === 'GetHistoryHTTPFuzzerTask') return { OriginRequest: { Request: 'GET /history' } }
    })
    api.getList(2)
    await vi.runAllTimersAsync()
    expect(invoke).toHaveBeenCalledWith('QueryHistoryHTTPFuzzerTaskEx', {
      FuzzerTabIndex: 'page',
      Pagination: { Page: 2, Limit: 1 },
    })
    expect(b.setTotal).toHaveBeenCalledWith(0)
    expect(b.setLoading.mock.calls.map((call) => call[0])).toEqual([true, false])
    expect(b.setLoadingHistory.mock.calls.map((call) => call[0])).toEqual([true, false])
    expect(invoke).not.toHaveBeenCalledWith('HTTPFuzzer', expect.anything(), expect.anything())
    expect(b.failed).not.toHaveBeenCalled()
    dispose()
  })

  it('resets history loading and reports when the history page query fails', async () => {
    const { api, bindings: b, invoke, dispose } = setup()
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'QueryHistoryHTTPFuzzerTaskEx') throw new Error('query failed')
    })
    api.getList(2)
    await vi.runAllTimersAsync()
    expect(b.setLoading).toHaveBeenLastCalledWith(false)
    expect(b.setLoadingHistory).toHaveBeenLastCalledWith(false)
    expect(b.failed).toHaveBeenCalledWith('YakitNotification.loadFailed')
    expect(b.setTotal).not.toHaveBeenCalled()
    expect(invoke).not.toHaveBeenCalledWith('HTTPFuzzer', expect.anything(), expect.anything())
    dispose()
  })

  it('keeps history loading when the page has a record and hands off to loadHistory', async () => {
    const { api, bindings: b, invoke, dispose } = setup()
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'QueryHistoryHTTPFuzzerTaskEx') return { Data: [{ BasicInfo: { Id: 5 } }], Total: 3 }
      if (channel === 'GetHistoryHTTPFuzzerTask') return { OriginRequest: { Request: 'GET /history' } }
    })
    api.getList(2)
    await vi.runAllTimersAsync()
    expect(invoke).toHaveBeenCalledWith('QueryHistoryHTTPFuzzerTaskEx', {
      FuzzerTabIndex: 'page',
      Pagination: { Page: 2, Limit: 1 },
    })
    expect(b.setTotal).toHaveBeenCalledWith(3)
    expect(invoke).toHaveBeenCalledWith('HTTPFuzzer', { HistoryWebFuzzerId: 5 }, expect.any(String))
    expect(invoke).toHaveBeenCalledWith('GetHistoryHTTPFuzzerTask', { Id: 5 })
    expect(b.setLoading.mock.calls.every((call) => call[0] === true)).toBe(true)
    expect(b.setLoadingHistory.mock.calls.every((call) => call[0] === true)).toBe(true)
    expect(b.setCurrentSelectId).toHaveBeenLastCalledWith(5)
    expect(b.failed).not.toHaveBeenCalled()
    dispose()
  })

  it('restores the gateway from history and clears it when loading ordinary history', async () => {
    const { api, bindings: b, invoke, dispose } = setup()
    invoke.mockImplementation(async (channel) =>
      channel === 'GetHistoryHTTPFuzzerTask'
        ? {
            OriginRequest: {
              Request: 'POST /login',
              BrowserExtensionDeviceId: 'browser',
              BrowserTransformProfileId: 'profile',
            },
          }
        : undefined,
    )
    api.loadHistory(8)
    await vi.runAllTimersAsync()
    expect(b.setBrowserTransformSelection).toHaveBeenLastCalledWith(
      expect.objectContaining({ deviceId: 'browser', profileId: 'profile' }),
    )
    invoke.mockImplementation(async (channel) =>
      channel === 'GetHistoryHTTPFuzzerTask' ? { OriginRequest: { Request: 'GET /' } } : undefined,
    )
    api.loadHistory(9)
    await vi.runAllTimersAsync()
    expect(b.setBrowserTransformSelection).toHaveBeenLastCalledWith(undefined)
    dispose()
  })

  it('preserves retry/rematch parameters and runtime IDs without resetting on pause', async () => {
    const { api, bindings: b, invoke, send, token, dispose } = setup()
    b.runtimeIdRef.current = 'runtime-old'
    b.retryRef.current = true
    api.submitToHTTPFuzzer()
    expect(invoke).toHaveBeenLastCalledWith('HTTPFuzzer', { RetryTaskID: 42 }, token())
    expect(b.runtimeIdRef.current).toBe('runtime-old')
    send('retry1')
    await api.resumeAndPause()
    expect(invoke).toHaveBeenLastCalledWith(
      'HTTPFuzzer',
      {
        PauseTaskID: '42',
        IsPause: true,
        SetPauseStatus: true,
      },
      token(),
    )
    expect(b.successFuzzerRef.current).toHaveLength(1)
    expect(b.streamRunRef.current.isActive()).toBe(true)
    b.matchRef.current = true
    api.submitToHTTPFuzzer()
    expect(invoke).toHaveBeenLastCalledWith(
      'HTTPFuzzer',
      expect.objectContaining({
        ReMatch: true,
        HistoryWebFuzzerId: '42',
        Request: 'GET /new',
      }),
      token(),
    )
    expect(b.runtimeIdRef.current).toBe('')
    dispose()
  })

  it('ignores a late error from the previous stream after a fresh send (A→B)', () => {
    const { api, bindings: b, ipc, invoke, send, emitError, token, dispose } = setup()
    api.submitToHTTPFuzzer()
    send('a1')
    const staleToken = token()
    api.submitToHTTPFuzzer()
    expect(invoke).toHaveBeenCalledWith('cancel-HTTPFuzzer', staleToken)
    // A 的迟到 error/end/data 都落在已摘除监听的旧频道上
    ipc.emit(`${staleToken}-error`, {}, 'stale stream failure')
    ipc.emit(`${staleToken}-end`)
    ipc.emit(
      `${staleToken}-data`,
      {},
      {
        UUID: 'late-a',
        TaskId: '42',
        RuntimeID: 'runtime-a',
        Ok: true,
        RequestRaw: new Uint8Array([1]),
        ResponseRaw: new Uint8Array([2]),
      },
    )
    expect(b.yakitNotify).not.toHaveBeenCalled()
    expect(b.setLoading).toHaveBeenLastCalledWith(true)
    expect(b.streamRunRef.current.isActive()).toBe(true)
    expect(b.successFuzzerRef.current).toEqual([])
    // B 的数据仍被正常接受
    send('b1')
    expect(b.successFuzzerRef.current.map((r: any) => r.UUID)).toEqual(['b1'])
    // B 自己的 error 仍会被正常接受并终止 B
    emitError('real failure')
    expect(b.yakitNotify).toHaveBeenCalled()
    expect(b.setLoading).toHaveBeenLastCalledWith(false)
    expect(b.streamRunRef.current.isActive()).toBe(false)
    dispose()
  })

  it('holds trimmed rows for the 2s grace window, then releases them in adaptive batches', async () => {
    const { api, bindings: b, send, dispose } = setup()
    api.submitToHTTPFuzzer()
    const rows: any[] = []
    const successRef = b.successFuzzerRef as { current: any[] }
    const push = successRef.current.push.bind(successRef.current)
    successRef.current.push = (...items: any[]) => {
      rows.push(...items)
      return push(...items)
    }
    // 表格上限 100（fuzzerTableMaxDataRef.current），发送 360 行 → 最旧的 260 行被淘汰进释放队列
    for (let i = 0; i < 360; i++) send(`row-${i}`)
    expect(successRef.current).toHaveLength(100)
    const trimmed = rows.slice(0, 260)

    // 未过 2s 保护期：+500ms/+1s 两个 tick 都不释放
    vi.advanceTimersByTime(1000)
    expect(trimmed.every((row) => row.RequestRaw !== null && row.ResponseRaw !== null)).toBe(true)

    // 过期后按自适应批量释放：首个到期 tick 释放 max(50, ceil(260/5)) = 52 条
    vi.advanceTimersByTime(1000)
    expect(trimmed.filter((row) => row.RequestRaw === null)).toHaveLength(52)

    // 后续 tick 逐批清空剩余积压；清空后的空队列 tick 停表（spy 先装，避免停表 tick 落在推进窗口内漏截）
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval')
    let guard = 0
    while (trimmed.some((row) => row.RequestRaw !== null) && guard++ < 40) {
      vi.advanceTimersByTime(500)
    }
    expect(trimmed.every((row) => row.RequestRaw === null && row.ResponseRaw === null)).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(clearIntervalSpy).toHaveBeenCalled()

    // 留在表格内的 100 行不受释放影响
    expect(rows.slice(260).every((row) => row.RequestRaw !== null && row.ResponseRaw !== null)).toBe(true)
    dispose()
  })

  it('does not delete a response that is inserted again before the overflow timer', async () => {
    const { api, bindings: b, ipc, token, dispose } = setup()
    api.submitToHTTPFuzzer()
    b.fuzzerTableMaxDataRef.current = 1
    const emit = (id: string, raw: number[]) =>
      ipc.emit(
        `${token()}-data`,
        {},
        {
          UUID: id,
          TaskId: '42',
          RuntimeID: 'runtime-a',
          Ok: true,
          RequestRaw: new Uint8Array([1]),
          ResponseRaw: new Uint8Array(raw),
        },
      )
    emit('same', [1])
    emit('other', [2])
    expect(b.successFuzzerRef.current.map((row: { UUID: string }) => row.UUID)).toEqual(['other'])
    emit('same', [9])
    expect(b.successFuzzerRef.current.map((row: { UUID: string }) => row.UUID)).toEqual(['same'])
    await vi.advanceTimersByTimeAsync(2500)
    const kept = b.successFuzzerRef.current[0]
    expect(kept.RequestRaw).not.toBeNull()
    expect(Array.from((await fuzzerRawStore.get(fuzzerPageScope('page'), 'same')) || [])).toEqual([9])
    dispose()
  })

  it('keeps raw scope and version across an empty streaming update, then advances the version', async () => {
    const { api, bindings: b, ipc, token, dispose } = setup()
    api.submitToHTTPFuzzer()
    const emit = (raw?: number[]) =>
      ipc.emit(
        `${token()}-data`,
        {},
        {
          UUID: 'stream',
          TaskId: '42',
          RuntimeID: 'runtime-a',
          Ok: true,
          RequestRaw: new Uint8Array([1]),
          ResponseRaw: raw ? new Uint8Array(raw) : new Uint8Array(),
        },
      )
    emit([2])
    const row = b.successFuzzerRef.current[0]
    const scope = fuzzerPageScope('page')
    expect(row.RawScope).toBe(scope)
    expect(row.RawVersion).toBe(1)
    expect(Array.from((await fuzzerRawStore.get(scope, 'stream')) || [])).toEqual([2])
    emit()
    expect(b.successFuzzerRef.current).toHaveLength(1)
    expect(row.RawScope).toBe(scope)
    expect(row.RawVersion).toBe(1)
    expect(Array.from((await fuzzerRawStore.get(scope, 'stream')) || [])).toEqual([2])
    emit([9])
    expect(row.RawVersion).toBe(2)
    expect(Array.from((await fuzzerRawStore.get(scope, 'stream')) || [])).toEqual([9])
    dispose()
  })

  it('warns once when listed response size exceeds the limit and again after a new send', () => {
    const { api, bindings: b, ipc, token, dispose } = setup()
    api.submitToHTTPFuzzer()
    const emit = (id: string, bodyLength: number) =>
      ipc.emit(
        `${token()}-data`,
        {},
        {
          UUID: id,
          TaskId: '42',
          RuntimeID: 'runtime-a',
          Ok: true,
          BodyLength: bodyLength,
          RequestRaw: new Uint8Array([1]),
          ResponseRaw: new Uint8Array([2]),
        },
      )
    const sizeWarnings = () =>
      b.yakitNotify.mock.calls.filter(
        (call: unknown[]) => call[0] === 'warning' && call[1] === 'HTTPFuzzerPage.responseSizeTooLarge',
      )
    emit('small', 1)
    expect(sizeWarnings()).toHaveLength(0)
    emit('big', FuzzerResponseSizeWarnBytes + 1)
    expect(sizeWarnings()).toHaveLength(1)
    emit('again', 1)
    expect(sizeWarnings()).toHaveLength(1)
    api.submitToHTTPFuzzer()
    emit('big-again', FuzzerResponseSizeWarnBytes + 1)
    expect(sizeWarnings()).toHaveLength(2)
    dispose()
  })

  it('stores each response outside the list and keeps the request on the row', async () => {
    const { api, bindings: b, send, dispose } = setup()
    api.submitToHTTPFuzzer()
    send('body-1')
    const row = b.successFuzzerRef.current[0]
    expect(Array.from(row.RequestRaw)).toEqual([1])
    expect(row.ResponseRaw).toHaveLength(0)
    expect(Array.from((await fuzzerRawStore.get(fuzzerPageScope('page'), 'body-1')) || [])).toEqual([2])
    dispose()
  })

  it('decodes defaultHttpResponse only while the config panel stays open', () => {
    const declaration = findOne(
      (node) =>
        ts.isVariableStatement(node) &&
        node.declarationList.declarations.some((entry) => entry.name.getText(source) === 'defaultHttpResponse'),
    )
    const code = ts.transpileModule(declaration, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    }).outputText
    const runCase = (configKeepAlive: boolean) => {
      const decode = vi.fn(() => 'decoded-response')
      const caseBindings = {
        useMemo: (factory: () => unknown) => factory(),
        configKeepAlive,
        sampleStoredRaw: new Uint8Array(),
        multipleReturnsHttpResponse: { ResponseRaw: new Uint8Array([1, 2, 3]) },
        Uint8ArrayToString: decode,
      }
      const value = new Function(...Object.keys(caseBindings), `${code}\nreturn defaultHttpResponse`)(
        ...Object.values(caseBindings),
      )
      return { value, decode }
    }
    const closed = runCase(false)
    expect(closed.value).toBe('')
    expect(closed.decode).not.toHaveBeenCalled()
    const opened = runCase(true)
    expect(opened.value).toBe('decoded-response')
    expect(opened.decode).toHaveBeenCalledTimes(1)
  })
})

// 恢复 effect 提取：autoSelectHistoryRef 声明 + 含它的 useEffect
const autoSelectRefDecl = findOne(
  (node) =>
    ts.isVariableStatement(node) &&
    node.declarationList.declarations.some((d) => d.name.getText(source) === 'autoSelectHistoryRef'),
)
const autoSelectEffect = findOne(
  (node) =>
    ts.isExpressionStatement(node) &&
    ts.isCallExpression(node.expression) &&
    node.expression.expression.getText(source) === 'useEffect' &&
    node.getText(source).includes('autoSelectHistoryRef'),
)
const autoSelectCode = ts.transpileModule(`${autoSelectRefDecl}\n${autoSelectEffect}`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText

const setupAutoSelect = (
  overrides: {
    lastSelectedHistory?: any
    invokeImpl?: (channel: string) => Promise<any>
    inViewport?: boolean
    priorOperations?: number
  } = {},
) => {
  const invoke = vi.fn(
    overrides.invokeImpl ||
      (async (channel: string) => {
        if (channel === 'GetHistoryHTTPFuzzerTask') return { OriginRequest: { Request: 'GET /history' } }
        if (channel === 'QueryHistoryHTTPFuzzerTaskEx') return { Data: [{ BasicInfo: { Id: 5 } }], Total: 1 }
        return undefined
      }),
  )
  const cached = {
    pageParamsInfo: { webFuzzerPageInfo: { lastSelectedHistory: overrides.lastSelectedHistory } },
  }
  const bindings: Record<string, any> = {
    useRef: (init: any) => ({ current: init }),
    useEffect: (fn: () => any) => fn(),
    initWebFuzzerPageInfo: () => ({ lastSelectedHistory: overrides.lastSelectedHistory }),
    setShowAll: vi.fn(),
    loadHistory: vi.fn(),
    resyncCurrentPage: vi.fn(),
    ipcRenderer: { invoke },
    queryPagesDataById: vi.fn(() => cached),
    updatePagesDataCacheById: vi.fn(),
    yakitNotify: vi.fn(),
    t: (value: string) => value,
    YakitRoute: { HTTPFuzzer: 'fuzzer' },
    props: { id: 'page' },
    inViewport: overrides.inViewport ?? true,
    restoreOpRef: { current: overrides.priorOperations ?? 0 },
  }
  new Function(...Object.keys(bindings), `${autoSelectCode}`)(...Object.values(bindings))
  return { bindings, invoke }
}

describe('auto-select history on initial load', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('keeps a background execution when the tab enters the viewport for the first time', async () => {
    const { bindings, invoke } = setupAutoSelect({
      lastSelectedHistory: { id: 5, showAll: false },
      priorOperations: 1,
    })
    await vi.runAllTimersAsync()
    expect(invoke).not.toHaveBeenCalled()
    expect(bindings.loadHistory).not.toHaveBeenCalled()
    expect(bindings.setShowAll).not.toHaveBeenCalled()
    expect(bindings.updatePagesDataCacheById).not.toHaveBeenCalled()
  })

  it('restores the last selected history when the record still exists', async () => {
    const { bindings, invoke } = setupAutoSelect({
      lastSelectedHistory: { id: 5, showAll: false },
    })
    await vi.runAllTimersAsync()
    expect(bindings.setShowAll).toHaveBeenLastCalledWith(false)
    expect(invoke).toHaveBeenCalledWith('GetHistoryHTTPFuzzerTask', { Id: 5 })
    expect(bindings.loadHistory).toHaveBeenCalledWith(5)
    expect(bindings.resyncCurrentPage).toHaveBeenCalledWith(5, false)
    expect(bindings.yakitNotify).not.toHaveBeenCalled()
  })

  it('clears stale id and warns when the record no longer exists', async () => {
    const { bindings, invoke } = setupAutoSelect({
      lastSelectedHistory: { id: 99, showAll: true },
      invokeImpl: async (channel: string) => {
        if (channel === 'GetHistoryHTTPFuzzerTask') return { OriginRequest: undefined }
        return undefined
      },
    })
    await vi.runAllTimersAsync()
    expect(bindings.setShowAll).toHaveBeenLastCalledWith(true)
    expect(invoke).toHaveBeenCalledWith('GetHistoryHTTPFuzzerTask', { Id: 99 })
    expect(bindings.loadHistory).not.toHaveBeenCalled()
    expect(bindings.resyncCurrentPage).not.toHaveBeenCalled()
    expect(bindings.updatePagesDataCacheById).toHaveBeenCalledWith(
      'fuzzer',
      expect.objectContaining({
        pageParamsInfo: {
          webFuzzerPageInfo: { lastSelectedHistory: { id: undefined, showAll: true } },
        },
      }),
    )
    expect(bindings.yakitNotify).toHaveBeenCalledWith('warning', 'HTTPFuzzerPage.historyNotFound')
  })

  it('only restores showAll when there is no cached id', async () => {
    const { bindings, invoke } = setupAutoSelect({
      lastSelectedHistory: { id: undefined, showAll: true },
    })
    await vi.runAllTimersAsync()
    expect(bindings.setShowAll).toHaveBeenLastCalledWith(true)
    expect(invoke).not.toHaveBeenCalledWith('GetHistoryHTTPFuzzerTask', expect.anything())
    expect(bindings.loadHistory).not.toHaveBeenCalled()
    expect(bindings.resyncCurrentPage).not.toHaveBeenCalled()
  })

  it('does nothing when there is no cached lastSelectedHistory', async () => {
    const { bindings } = setupAutoSelect({ lastSelectedHistory: undefined })
    await vi.runAllTimersAsync()
    expect(bindings.setShowAll).not.toHaveBeenCalled()
    expect(bindings.loadHistory).not.toHaveBeenCalled()
  })

  it('does nothing when not in viewport', async () => {
    const { bindings } = setupAutoSelect({
      lastSelectedHistory: { id: 5, showAll: false },
      inViewport: false,
    })
    await vi.runAllTimersAsync()
    expect(bindings.setShowAll).not.toHaveBeenCalled()
    expect(bindings.loadHistory).not.toHaveBeenCalled()
  })

  it('skips restore when the user sends a new request during the probe', async () => {
    const { bindings, invoke } = setupAutoSelect({
      lastSelectedHistory: { id: 5, showAll: false },
    })
    // 模拟探测期间用户发起新请求（resetResponse 自增 restoreOpRef）
    bindings.restoreOpRef.current += 1
    await vi.runAllTimersAsync()
    expect(invoke).toHaveBeenCalledWith('GetHistoryHTTPFuzzerTask', { Id: 5 })
    expect(bindings.loadHistory).not.toHaveBeenCalled()
    expect(bindings.resyncCurrentPage).not.toHaveBeenCalled()
    expect(bindings.yakitNotify).not.toHaveBeenCalled()
  })

  it('skips stale-id cleanup when the user sends a new request during the probe', async () => {
    const { bindings } = setupAutoSelect({
      lastSelectedHistory: { id: 99, showAll: true },
      invokeImpl: async (channel: string) => {
        if (channel === 'GetHistoryHTTPFuzzerTask') return { OriginRequest: undefined }
        return undefined
      },
    })
    bindings.restoreOpRef.current += 1
    await vi.runAllTimersAsync()
    expect(bindings.loadHistory).not.toHaveBeenCalled()
    expect(bindings.updatePagesDataCacheById).not.toHaveBeenCalled()
    expect(bindings.yakitNotify).not.toHaveBeenCalled()
  })

  it('keeps the cached id and shows a different notice when the probe fails', async () => {
    const { bindings } = setupAutoSelect({
      lastSelectedHistory: { id: 5, showAll: false },
      invokeImpl: async (channel: string) => {
        if (channel === 'GetHistoryHTTPFuzzerTask') throw new Error('timeout')
        return undefined
      },
    })
    await vi.runAllTimersAsync()
    expect(bindings.loadHistory).not.toHaveBeenCalled()
    expect(bindings.resyncCurrentPage).not.toHaveBeenCalled()
    expect(bindings.updatePagesDataCacheById).not.toHaveBeenCalled()
    expect(bindings.yakitNotify).toHaveBeenCalledWith('warning', 'HTTPFuzzerPage.historyRestoreFailed')
  })

  it('skips the probe-error notice when the user sends a new request during the probe', async () => {
    const { bindings } = setupAutoSelect({
      lastSelectedHistory: { id: 5, showAll: true },
      invokeImpl: async (channel: string) => {
        if (channel === 'GetHistoryHTTPFuzzerTask') throw new Error('disconnected')
        return undefined
      },
    })
    bindings.restoreOpRef.current += 1
    await vi.runAllTimersAsync()
    expect(bindings.updatePagesDataCacheById).not.toHaveBeenCalled()
    expect(bindings.yakitNotify).not.toHaveBeenCalled()
  })
})

// 把真实的 resetResponse / loadHistory 和恢复 effect 接到同一次执行里。
// 桩掉 loadHistory 时，草稿被写成历史包、迟到回调换 token、连接失败清缓存都不会被测到。
const restoreFlowCode = ts.transpileModule(
  [declarations[0], declarations[4], autoSelectRefDecl, autoSelectEffect].join('\n'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } },
).outputText

const setupRestoreFlow = (
  options: {
    deferProbe?: boolean
    failProbe?: boolean
  } = {},
) => {
  const page = {
    pageParamsInfo: {
      webFuzzerPageInfo: {
        request: 'POST /draft-b',
        lastSelectedHistory: { id: 5, showAll: false },
      },
    },
  }
  let tokenSequence = 0
  const tokenRef = { current: 'token-0' }
  const requestRef = { current: 'POST /draft-b' }
  const restoreOpRef = { current: 0 }
  let resolveProbe: (value: unknown) => void = () => {}
  const probe = new Promise((resolve) => {
    resolveProbe = resolve
  })
  const invoke = vi.fn(async (channel: string) => {
    if (channel === 'GetHistoryHTTPFuzzerTask') {
      if (options.failProbe) throw new Error('timeout')
      if (options.deferProbe) return probe
      return { OriginRequest: { Request: 'GET /history-a', IsHTTPS: false } }
    }
    return undefined
  })
  const cleanups: Array<() => void> = []
  const bindings: Record<string, any> = {
    useMemoizedFn: (fn: unknown) => fn,
    useRef: (init: any) => ({ current: init }),
    useEffect: (fn: () => any) => {
      const cleanup = fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    },
    ipcRenderer: { invoke },
    randomString: () => `token-${++tokenSequence}`,
    registerHTTPFuzzerStream: vi.fn(() => () => {}),
    streamCleanupRef: { current: undefined },
    emptyFuzzer: { RequestRaw: [] },
    setFirstResponse: vi.fn(),
    setLoading: vi.fn(),
    setLoadingHistory: vi.fn(),
    setLoadingText: vi.fn(),
    setSuccessCount: vi.fn(),
    setFailedCount: vi.fn(),
    setFuzzerListVersion: vi.fn(),
    setCurrentSelectId: vi.fn(),
    setBrowserTransformSelection: vi.fn(),
    updateConcurrentLoad: vi.fn(),
    setRedirectedResponse: vi.fn(),
    setDroppedCount: vi.fn(),
    setFuzzerTableMaxData: vi.fn(),
    advancedConfigValue: { resNumlimit: 100 },
    onSetFuzzerConfig: vi.fn(),
    refreshRequest: vi.fn(),
    Uint8ArrayToString: () => 'GET /raw-history',
    reset: vi.fn(),
    initWebFuzzerPageInfo: () => page.pageParamsInfo.webFuzzerPageInfo,
    setShowAll: vi.fn(),
    resyncCurrentPage: vi.fn(),
    queryPagesDataById: () => page,
    updatePagesDataCacheById: (_route: string, next: { pageParamsInfo: typeof page.pageParamsInfo }) => {
      page.pageParamsInfo = next.pageParamsInfo
    },
    yakitNotify: vi.fn(),
    t: (value: string) => value,
    YakitRoute: { HTTPFuzzer: 'fuzzer' },
    props: { id: 'page' },
    fuzzerRawStore,
    fuzzerPageScope,
    inViewport: true,
    streamRunRef: { current: null },
    tokenRef,
    taskIDRef: { current: '' },
    runtimeIdRef: { current: '' },
    dCountRef: { current: 0 },
    successFuzzerRef: { current: [] },
    failedFuzzerRef: { current: [] },
    fuzzerResChartDataBufferRef: { current: [] },
    responseBytesRef: { current: 0 },
    responseSizeWarnedRef: { current: false },
    successCountRef: { current: 0 },
    failedCountRef: { current: 0 },
    retryRef: { current: false },
    restoreOpRef,
    loadingRef: { current: false },
    requestRef,
  }
  const api = new Function(...Object.keys(bindings), `${restoreFlowCode}\nreturn { resetResponse, loadHistory }`)(
    ...Object.values(bindings),
  )
  return { api, bindings, invoke, page, requestRef, tokenRef, resolveProbe }
}

describe('batch response extract', () => {
  it('hydrates stored responses before the extractor reads them', () => {
    expect(source.getFullText()).toContain('fillFuzzerRawList(successResponses())')
  })
})

describe('keyword search across scopes', () => {
  it('reads each row from its own raw scope', () => {
    const table = readFileSync(
      'app/renderer/src/main/src/pages/fuzzer/components/HTTPFuzzerPageTable/HTTPFuzzerPageTable.tsx',
      'utf8',
    )
    expect(table).toContain('const scope = row.RawScope || fallbackScope')
    expect(table).toContain('fuzzerRawStore.getMany(scope, ids)')
    expect(table).toContain('found.set(item.key, bytes)')
  })
})

describe('history restore through the real loadHistory path', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('drops a late history restore after the user has already started another request', async () => {
    const { api, bindings, invoke, requestRef, tokenRef, resolveProbe } = setupRestoreFlow({ deferProbe: true })
    api.resetResponse()
    const tokenAfterSend = tokenRef.current
    resolveProbe({ OriginRequest: { Request: 'GET /history-a' } })
    await vi.runAllTimersAsync()
    expect(tokenRef.current).toBe(tokenAfterSend)
    expect(requestRef.current).toBe('POST /draft-b')
    expect(invoke).not.toHaveBeenCalledWith('HTTPFuzzer', { HistoryWebFuzzerId: 5 }, expect.anything())
    expect(bindings.onSetFuzzerConfig).not.toHaveBeenCalled()
    expect(bindings.refreshRequest).not.toHaveBeenCalled()
    expect(bindings.setCurrentSelectId).not.toHaveBeenCalledWith(5)
  })

  it('keeps the draft and selected id when the history probe cannot connect', async () => {
    const { bindings, invoke, page, requestRef, tokenRef } = setupRestoreFlow({ failProbe: true })
    await vi.runAllTimersAsync()
    expect(requestRef.current).toBe('POST /draft-b')
    expect(tokenRef.current).toBe('token-0')
    expect(page.pageParamsInfo.webFuzzerPageInfo.request).toBe('POST /draft-b')
    expect(page.pageParamsInfo.webFuzzerPageInfo.lastSelectedHistory.id).toBe(5)
    expect(invoke).not.toHaveBeenCalledWith('HTTPFuzzer', expect.anything(), expect.anything())
    expect(bindings.onSetFuzzerConfig).not.toHaveBeenCalled()
    expect(bindings.refreshRequest).not.toHaveBeenCalled()
    expect(bindings.yakitNotify).toHaveBeenCalledWith('warning', 'HTTPFuzzerPage.historyRestoreFailed')
    expect(bindings.yakitNotify).not.toHaveBeenCalledWith('warning', 'HTTPFuzzerPage.historyNotFound')
  })
})

// 按源码实际顺序抽取草稿保护、卸载 flush 与发包后同步落盘，确保 hook 顺序或同步读取前提不被改坏
const findNode = (predicate: (node: ts.Node) => boolean) => {
  const matches: ts.Node[] = []
  const visit = (node: ts.Node) => {
    predicate(node) && matches.push(node)
    ts.forEachChild(node, visit)
  }
  visit(source)
  expect(matches).toHaveLength(1)
  return matches[0]
}

const persistNodes = [
  findNode(
    (n) =>
      ts.isVariableStatement(n) &&
      n.declarationList.declarations.some((d) => d.name.getText(source) === 'hasUnsentRequestEditRef'),
  ),
  findNode(
    (n) =>
      ts.isVariableStatement(n) &&
      n.declarationList.declarations.some((d) => d.name.getText(source) === 'flushFuzzerSettingInfoRef'),
  ),
  findNode(
    (n) =>
      ts.isExpressionStatement(n) &&
      ts.isCallExpression(n.expression) &&
      n.expression.expression.getText(source) === 'useEffect' &&
      n.getText(source).includes('flushFuzzerSettingInfoRef.current()'),
  ),
  findNode(
    (n) =>
      ts.isVariableStatement(n) &&
      n.declarationList.declarations.some((d) => {
        if (!ts.isObjectBindingPattern(d.name)) return false
        const names = d.name.elements.map((el) => el.name.getText(source))
        return names.includes('sendFuzzerSettingInfo') && names.includes('flushFuzzerSettingInfo')
      }),
  ),
  findNode(
    (n) =>
      ts.isExpressionStatement(n) &&
      ts.isBinaryExpression(n.expression) &&
      n.expression.left.getText(source) === 'flushFuzzerSettingInfoRef.current' &&
      n.expression.right.getText(source) === 'flushFuzzerSettingInfo',
  ),
  findNode(
    (n) =>
      ts.isVariableStatement(n) &&
      n.declarationList.declarations.some((d) => d.name.getText(source) === 'onSetRequest'),
  ),
  findNode(
    (n) =>
      ts.isVariableStatement(n) &&
      n.declarationList.declarations.some((d) => d.name.getText(source) === 'getNewCurrentPage'),
  ),
].sort((a, b) => a.getStart(source) - b.getStart(source))

const persistCode = ts.transpileModule(persistNodes.map((n) => n.getText(source)).join('\n'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText

const setupPersistFlow = () => {
  const cleanups: Array<() => void> = []
  const events: string[] = []
  let currentSelectId: number | undefined = 5
  let showAll = false
  const requestRef = { current: 'GET /initial' }
  const onUpdateFuzzerSequenceDueToDataChanges = vi.fn((_key: string, param: any) => {
    events.push(`save:${param.lastSelectedHistory?.id ?? 'none'}`)
  })
  const unpin = vi.fn(() => {
    events.push('unpin')
  })
  const pinSubPageKeepAlive = vi.fn(() => {
    events.push('pin')
    return unpin
  })
  const invoke = vi.fn(async () => ({ Data: [{ BasicInfo: { Id: 88 } }], Total: 3 }))

  const bindings: Record<string, any> = {
    useRef: (init: any) => ({ current: init }),
    useMemoizedFn: (fn: unknown) => fn,
    useEffect: (fn: () => any) => {
      const cleanup = fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    },
    // 复现 ahooks useDebounceFn 内部 useUnmount(() => debounced.cancel()) 的清理顺序
    useDebounceFn: (fn: () => void, options?: { wait?: number }) => {
      const debounced = _.debounce(fn, options?.wait ?? 500)
      cleanups.push(() => debounced.cancel())
      return { run: debounced, flush: debounced.flush, cancel: debounced.cancel }
    },
    props: { id: 'page-1' },
    advancedConfigValue: { isHttps: false },
    advancedConfigShow: {},
    requestRef,
    hotPatchCodeRef: { current: '' },
    browserTransformSelection: undefined,
    getCurrentSelectId: () => currentSelectId,
    setCurrentSelectId: (id: number | undefined) => {
      currentSelectId = id
    },
    getShowAll: () => showAll,
    showAll,
    setShowAll: (v: boolean) => {
      showAll = v
    },
    skipNextSyncTotalRef: { current: false },
    setTotal: vi.fn(),
    setCurrentPage: vi.fn(),
    onUpdateFuzzerSequenceDueToDataChanges,
    pinSubPageKeepAlive,
    ipcRenderer: { invoke },
    logger: vi.fn(),
    httpFuzzerLog: (v: unknown) => v,
    t: (v: string) => v,
  }

  const api = new Function(
    ...Object.keys(bindings),
    `${persistCode}\nreturn { onSetRequest, getNewCurrentPage, flushFuzzerSettingInfo }`,
  )(...Object.values(bindings))

  return {
    api,
    events,
    unmount: () => cleanups.forEach((fn) => fn()),
    onUpdateFuzzerSequenceDueToDataChanges,
    pinSubPageKeepAlive,
    unpin,
  }
}

describe('keep-alive eviction persistence guards', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('clears cached lastSelectedHistory.id after editing request draft so remount keeps the draft', () => {
    const { api, onUpdateFuzzerSequenceDueToDataChanges } = setupPersistFlow()
    api.onSetRequest('POST /unsent-draft')
    api.flushFuzzerSettingInfo()

    expect(onUpdateFuzzerSequenceDueToDataChanges).toHaveBeenCalledWith(
      'page-1',
      expect.objectContaining({
        request: 'POST /unsent-draft',
        lastSelectedHistory: { id: undefined, showAll: false },
      }),
    )
  })

  it('flushes pending debounced edits on unmount before useDebounceFn cancels the timer', () => {
    const { api, unmount, onUpdateFuzzerSequenceDueToDataChanges } = setupPersistFlow()
    api.onSetRequest('POST /pending-before-evict')
    expect(onUpdateFuzzerSequenceDueToDataChanges).not.toHaveBeenCalled()

    unmount()
    expect(onUpdateFuzzerSequenceDueToDataChanges).toHaveBeenCalledTimes(1)
    expect(onUpdateFuzzerSequenceDueToDataChanges).toHaveBeenCalledWith(
      'page-1',
      expect.objectContaining({ request: 'POST /pending-before-evict' }),
    )
  })

  it('persists latest history id synchronously in getNewCurrentPage before releasing keep-alive pin', async () => {
    const { api, events, onUpdateFuzzerSequenceDueToDataChanges, pinSubPageKeepAlive, unpin } = setupPersistFlow()
    api.onSetRequest('POST /about-to-send')
    api.getNewCurrentPage()
    await vi.runAllTimersAsync()

    expect(pinSubPageKeepAlive).toHaveBeenCalledWith('page-1')
    expect(unpin).toHaveBeenCalledTimes(1)
    expect(onUpdateFuzzerSequenceDueToDataChanges).toHaveBeenLastCalledWith(
      'page-1',
      expect.objectContaining({
        lastSelectedHistory: { id: 88, showAll: false },
      }),
    )
    expect(events).toEqual(['pin', 'save:88', 'unpin'])
  })
})

const pinWiringCode = ts.transpileModule(
  [
    findNode(
      (n) =>
        ts.isVariableStatement(n) &&
        n.declarationList.declarations.some((d) => d.name.getText(source) === 'isbuttonIsSendReqStatus'),
    ),
    findNode(
      (n) =>
        ts.isVariableStatement(n) &&
        n.declarationList.declarations.some((d) => d.name.getText(source) === 'shouldPinKeepAlive'),
    ),
    findNode(
      (n) =>
        ts.isExpressionStatement(n) &&
        ts.isCallExpression(n.expression) &&
        n.expression.expression.getText(source) === 'useEffect' &&
        n.getText(source).includes('shouldPinKeepAlive'),
    ),
  ]
    .map((n) => n.getText(source))
    .join('\n'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } },
).outputText

describe('shouldPinKeepAlive wiring', () => {
  it.each([
    { label: 'sending', loading: true, loadingHistory: false, isPause: true, reviews: 0, expectPinned: true },
    { label: 'paused', loading: false, loadingHistory: false, isPause: false, reviews: 0, expectPinned: true },
    { label: 'loadingHistory', loading: false, loadingHistory: true, isPause: true, reviews: 0, expectPinned: true },
    { label: 'casualReview', loading: false, loadingHistory: false, isPause: true, reviews: 1, expectPinned: true },
    { label: 'idle', loading: false, loadingHistory: false, isPause: true, reviews: 0, expectPinned: false },
  ])('pins and releases correctly when $label', ({ loading, loadingHistory, isPause, reviews, expectPinned }) => {
    const unpin = vi.fn()
    const pinSubPageKeepAlive = vi.fn(() => unpin)
    let cleanup: (() => void) | undefined
    new Function(
      'props',
      'loading',
      'loadingHistory',
      'isPause',
      'casualReviewQueue',
      'useMemo',
      'useEffect',
      'pinSubPageKeepAlive',
      pinWiringCode,
    )(
      { id: 'page-pin' },
      loading,
      loadingHistory,
      isPause,
      Array.from({ length: reviews }),
      (fn: () => unknown) => fn(),
      (fn: () => any) => {
        cleanup = fn()
      },
      pinSubPageKeepAlive,
    )

    if (expectPinned) {
      expect(pinSubPageKeepAlive).toHaveBeenCalledWith('page-pin')
      cleanup?.()
      expect(unpin).toHaveBeenCalledTimes(1)
    } else {
      expect(pinSubPageKeepAlive).not.toHaveBeenCalled()
    }
  })
})

const extractedListenerCode = ts.transpileModule(
  findNode(
    (n) =>
      ts.isExpressionStatement(n) &&
      ts.isCallExpression(n.expression) &&
      n.expression.expression.getText(source) === 'useEffect' &&
      n.getText(source).includes('fetch-extracted-to-table'),
  ).getText(source),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } },
).outputText

describe('fetch-extracted-to-table listener isolation', () => {
  it('unmounting one HTTPFuzzerPage instance does not remove another instance listener', () => {
    const ipc = new EventEmitter()
    const mountInstance = () => {
      const setExtractedMap = vi.fn()
      let unmount: (() => void) | undefined
      new Function('ipcRenderer', 'setExtractedMap', 'useEffect', extractedListenerCode)(
        ipc,
        setExtractedMap,
        (fn: () => any) => {
          unmount = fn()
        },
      )
      return { setExtractedMap, unmount: () => unmount?.() }
    }

    const first = mountInstance()
    const second = mountInstance()
    first.unmount()

    const extracted = new Map([['token', 'abc']])
    ipc.emit('fetch-extracted-to-table', {}, { type: 'fuzzer', extractedMap: extracted })

    expect(first.setExtractedMap).not.toHaveBeenCalled()
    expect(second.setExtractedMap).toHaveBeenCalledWith(extracted)
    second.unmount()
  })
})

describe('binary fold page wiring', () => {
  const foldCode = ['binarySettingsVisible', 'binaryVisible', 'binaryEditorFold']
    .map((name) =>
      findOne(
        (node) =>
          ts.isVariableStatement(node) &&
          node.declarationList.declarations.some((declaration) => declaration.name.getText(source) === name),
      ),
    )
    .join('\n')
  const transpiledFoldCode = ts.transpileModule(foldCode, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText
  const resolveFoldState = ({
    globalEnabled,
    fuzzTagMode,
    showBinary,
    fold,
  }: {
    globalEnabled: boolean
    fuzzTagMode: string
    showBinary: boolean
    fold: boolean
  }) =>
    new Function(
      'globalBinaryEnabled',
      'fuzzTagMode',
      'showBinary',
      'foldBinaryFuzztag',
      'fuzzerBinarySettingsVisible',
      'editorFoldBinaryFuzztag',
      `${transpiledFoldCode}\nreturn { binarySettingsVisible, binaryVisible, binaryEditorFold }`,
    )(globalEnabled, fuzzTagMode, showBinary, fold, fuzzerBinarySettingsVisible, editorFoldBinaryFuzztag)

  it.each([
    {
      label: 'global binary display disabled hides controls and editor folding',
      input: { globalEnabled: false, fuzzTagMode: 'standard', showBinary: true, fold: true },
      expected: { binarySettingsVisible: false, binaryVisible: false, binaryEditorFold: undefined },
    },
    {
      label: 'fuzzTagMode close hides controls and editor folding',
      input: { globalEnabled: true, fuzzTagMode: 'close', showBinary: true, fold: true },
      expected: { binarySettingsVisible: false, binaryVisible: false, binaryEditorFold: undefined },
    },
    {
      label: 'show component off keeps controls visible but disables editor components',
      input: { globalEnabled: true, fuzzTagMode: 'standard', showBinary: false, fold: true },
      expected: { binarySettingsVisible: true, binaryVisible: false, binaryEditorFold: undefined },
    },
    {
      label: 'fold component off renders inline previews without folding',
      input: { globalEnabled: true, fuzzTagMode: 'legacy', showBinary: true, fold: false },
      expected: { binarySettingsVisible: true, binaryVisible: true, binaryEditorFold: false },
    },
    {
      label: 'default enabled state folds components',
      input: { globalEnabled: true, fuzzTagMode: 'standard', showBinary: true, fold: true },
      expected: { binarySettingsVisible: true, binaryVisible: true, binaryEditorFold: true },
    },
  ])('$label', ({ input, expected }) => {
    expect(resolveFoldState(input)).toEqual(expected)
  })

  it('hides popover binary controls when binarySettingsVisible is false', () => {
    const settings = findNode(
      (node) =>
        ts.isVariableStatement(node) &&
        node.declarationList.declarations.some((declaration) => declaration.name.getText(source) === 'fuzzTagSettings'),
    ).getText(source)
    expect(settings).toContain('{binarySettingsVisible && (')
    expect(settings).toContain('{binaryVisible && (')
    expect(settings).toContain('{binaryVisible && foldBinaryFuzztag && (')
    expect(settings).not.toContain('{renderFuzz &&')
  })

  it.each(['WebFuzzerNewEditor', 'ResponseViewer'])(
    'passes binary fold tri-state, threshold and settings to %s',
    (tagName) => {
      const element = findNode(
        (node) =>
          (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
          node.tagName.getText(source) === tagName,
      ) as ts.JsxOpeningElement | ts.JsxSelfClosingElement
      const attributes = Object.fromEntries(
        element.attributes.properties
          .filter(ts.isJsxAttribute)
          .map((attr) => [attr.name.getText(source), attr.initializer?.getText(source)]),
      )
      expect(attributes).toMatchObject({
        foldBinaryFuzztag: '{binaryEditorFold}',
        binaryFoldThreshold: '{binaryFoldThreshold}',
        binarySettings: '{fuzzTagSettings.quickEdit}',
      })
    },
  )
})

const remoteSettingSyncNode = (needle: string) =>
  findNode(
    (n) =>
      ts.isExpressionStatement(n) &&
      ts.isCallExpression(n.expression) &&
      n.expression.expression.getText(source) === 'useUpdateEffect' &&
      n.getText(source).includes(needle),
  )
const remoteSettingSyncDecl = (name: string) =>
  findNode(
    (n) => ts.isVariableStatement(n) && n.declarationList.declarations.some((d) => d.name.getText(source) === name),
  )
const remoteSettingSyncCode = ts.transpileModule(
  [
    remoteSettingSyncDecl('skipRemoteSettingSyncRef'),
    remoteSettingSyncDecl('cancelFuzzerSettingInfoRef'),
    remoteSettingSyncDecl('flushFuzzerSettingInfoRef'),
    remoteSettingSyncDecl('refreshWebFuzzerPageFromStore'),
    findNode(
      (n) =>
        ts.isVariableStatement(n) &&
        n.declarationList.declarations.some((d) => {
          if (!ts.isObjectBindingPattern(d.name)) return false
          const names = d.name.elements.map((el) => el.name.getText(source))
          return names.includes('sendFuzzerSettingInfo') && names.includes('flushFuzzerSettingInfo')
        }),
    ),
    findNode(
      (n) =>
        ts.isExpressionStatement(n) &&
        ts.isBinaryExpression(n.expression) &&
        n.expression.left.getText(source) === 'flushFuzzerSettingInfoRef.current',
    ),
    findNode(
      (n) =>
        ts.isExpressionStatement(n) &&
        ts.isBinaryExpression(n.expression) &&
        n.expression.left.getText(source) === 'cancelFuzzerSettingInfoRef.current',
    ),
    remoteSettingSyncNode('skipRemoteSettingSyncRef'),
  ]
    .sort((a, b) => a.getStart(source) - b.getStart(source))
    .map((n) => n.getText(source))
    .join('\n'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } },
).outputText

describe('remote setting refresh sync suppression', () => {
  it('cancels the pending sync and skips the next update effect exactly once', () => {
    const cancel = vi.fn()
    const send = vi.fn()
    const setAdvancedConfigValue = vi.fn()
    let effect: (() => void) | undefined
    const pageInfo = {
      advancedConfigValue: { isHttps: false, concurrent: 3 },
      browserTransformSelection: { deviceId: 'device', profileId: 'profile', profileName: 'AES' },
      request: 'GET /snapshot HTTP/1.1\r\n\r\n',
      hotPatchCode: '',
    }
    const api = new Function(
      'useRef',
      'useMemoizedFn',
      'useDebounceFn',
      'useUpdateEffect',
      'YakitRoute',
      'queryPagesDataById',
      'props',
      'applyWebFuzzerPageRuntimeRefresh',
      'requestRef',
      'hotPatchCodeRef',
      'isHttpsRef',
      'setAdvancedConfigValue',
      'updateBrowserTransformSelection',
      'refreshRequest',
      'advancedConfigValue',
      'browserTransformSelection',
      `${remoteSettingSyncCode}\nreturn { refreshWebFuzzerPageFromStore, skipRemoteSettingSyncRef }`,
    )(
      (initial: unknown) => ({ current: initial }),
      (fn: unknown) => fn,
      () => ({ run: send, flush: vi.fn(), cancel }),
      (fn: () => void) => {
        effect = fn
      },
      { HTTPFuzzer: 'fuzzer' },
      () => ({ pageParamsInfo: { webFuzzerPageInfo: pageInfo } }),
      { id: 'page-1' },
      applyWebFuzzerPageRuntimeRefresh,
      { current: 'GET /old HTTP/1.1\r\n\r\n' },
      { current: '' },
      { current: false },
      setAdvancedConfigValue,
      vi.fn(),
      vi.fn(),
      {},
      undefined,
    )

    api.refreshWebFuzzerPageFromStore()
    expect(cancel).toHaveBeenCalledOnce()
    expect(api.skipRemoteSettingSyncRef.current).toBe(true)
    expect(setAdvancedConfigValue).toHaveBeenCalledWith(expect.objectContaining({ concurrent: 3 }))
    expect(setAdvancedConfigValue.mock.calls[0][0]).not.toBe(pageInfo.advancedConfigValue)

    effect?.()
    expect(send).not.toHaveBeenCalled()
    expect(api.skipRemoteSettingSyncRef.current).toBe(false)
    effect?.()
    expect(send).toHaveBeenCalledOnce()
  })
})

describe('workspace editor flush registration', () => {
  it('registers the debounced settings flush for workspace prepare and unregisters on unmount', async () => {
    const registration = findNode(
      (n) =>
        ts.isExpressionStatement(n) &&
        ts.isCallExpression(n.expression) &&
        n.expression.expression.getText(source) === 'useEffect' &&
        n.getText(source).includes('registerWorkspaceEditor(flushFuzzerSettingInfo)'),
    )
    const flushFuzzerSettingInfo = vi.fn()
    let cleanup: (() => void) | undefined
    const code = ts.transpileModule(registration.getText(source), {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText
    new Function('useEffect', 'registerWorkspaceEditor', 'flushFuzzerSettingInfo', code)(
      (fn: () => unknown) => {
        cleanup = fn() as () => void
      },
      registerWorkspaceEditor,
      flushFuzzerSettingInfo,
    )
    const hooks = () => ({
      initialize: async () => {},
      flush: async () => {},
      read: async () => ({ projectId: 'p', workspaceRevision: 'p/1', cache: '[]', sequence: '[]' }),
      apply: vi.fn(),
      reply: vi.fn(async () => {}),
      report: vi.fn(),
    })
    const first = createWorkspaceHandoff(hooks())
    try {
      await first.receive({ phase: 'prepare', operationId: 'op', projectId: 'p' })
      expect(flushFuzzerSettingInfo).toHaveBeenCalledOnce()
      await first.receive({ phase: 'abort', operationId: 'op', projectId: 'p' })

      cleanup?.()
      cleanup = undefined
      const second = createWorkspaceHandoff(hooks())
      try {
        await second.receive({ phase: 'prepare', operationId: 'op-2', projectId: 'p' })
        expect(flushFuzzerSettingInfo).toHaveBeenCalledOnce()
      } finally {
        second.dispose()
      }
    } finally {
      cleanup?.()
      first.dispose()
    }
  })
})
