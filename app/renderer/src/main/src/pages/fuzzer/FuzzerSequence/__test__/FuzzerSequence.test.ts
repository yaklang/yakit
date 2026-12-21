import { readFileSync } from 'node:fs'
import { Buffer } from 'node:buffer'
import { EventEmitter } from 'node:events'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fuzzerRawStore, fuzzerSequenceScope, saveFuzzerRaw } from '../../fuzzerRawStore'
import { editorFoldBinaryFuzztag } from '../../fuzzerBinaryFold'

// Exercise the actual parameter builder and start guard without loading Monaco/Electron.
const source = ts.createSourceFile(
  'FuzzerSequence.tsx',
  readFileSync('app/renderer/src/main/src/pages/fuzzer/FuzzerSequence/FuzzerSequence.tsx', 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
)
const declarations = (names: string[]) => {
  const result: string[] = []
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableStatement(node) &&
      node.declarationList.declarations.some((declaration) => names.includes(declaration.name.getText(source)))
    )
      result.push(node.getText(source))
    ts.forEachChild(node, visit)
  }
  visit(source)
  expect(result).toHaveLength(names.length)
  return ts.transpileModule(result.join('\n'), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
}
const findOne = (predicate: (node: ts.Node) => boolean) => {
  const matches: ts.Node[] = []
  const visit = (node: ts.Node) => {
    if (predicate(node)) matches.push(node)
    ts.forEachChild(node, visit)
  }
  visit(source)
  expect(matches).toHaveLength(1)
  return matches[0].getText(source)
}
// 序列发包的数据监听与释放队列，和 HTTPFuzzerPage 里的另一份实现分开执行
const sequenceStreamEffect = ts.transpileModule(
  findOne(
    (node) =>
      ts.isExpressionStatement(node) &&
      ts.isCallExpression(node.expression) &&
      node.expression.expression.getText(source) === 'useEffect' &&
      node.getText(source).includes('const RELEASE_GRACE_MS = 2000'),
  ),
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText

it('publishes sequence edits immediately and keeps group concurrency out of the draft', () => {
  const update = vi.fn()
  const bind = new Function(
    'useMemoizedFn',
    'isConcurrency',
    'setConcurrencyList',
    'setSequenceList',
    'updateFuzzerSequenceCacheData',
    'propsGroupId',
    'getPagesDataByGroupId',
    'YakitRoute',
    `${declarations(['setCurrentList'])}\nreturn setCurrentList`,
  )
  const list = [{ pageId: 'a' }, { pageId: '' }, { pageId: 'moved' }, { pageId: 'a' }]
  for (const concurrent of [false, true]) {
    update.mockClear()
    const setList = bind(
      (fn: unknown) => fn,
      concurrent,
      vi.fn(),
      vi.fn(),
      update,
      'g',
      () => [{ pageId: 'a' }],
      { HTTPFuzzer: 'wf' },
    )
    setList(list)
    if (concurrent) expect(update).not.toHaveBeenCalled()
    else {
      expect(update).toHaveBeenCalledWith('g', [list[0], list[3]])
      setList([{ pageId: '' }])
      expect(update).toHaveBeenLastCalledWith('g', [])
      setList([
        { pageId: '', draft: true },
        { pageId: 'a', draft: true },
        { pageId: 'moved', draft: true },
      ])
      expect(update).toHaveBeenLastCalledWith('g', [
        { pageId: '', draft: true },
        { pageId: 'a', draft: true },
      ])
    }
  }
})

it.each(['', 'old-page'])('序列请求头开关使用步骤绑定的页签，忽略请求快照中的 %s', (snapshotId) => {
  const pageId = 'bound-page'
  const info = { pageId: snapshotId, request: 'GET / HTTP/1.1\r\nAccept: */*\r\n\r\n' }
  const scope = {
    useMemoizedFn: (fn: unknown) => fn,
    getCurrentSequenceItem: () => ({ pageId }),
    getCurrentSequenceRequest: (id: string) =>
      id === pageId ? { pageParamsInfo: { webFuzzerPageInfo: info } } : undefined,
    setCurrentSelectRequest: vi.fn(),
    setHotPatchCodeRef: vi.fn(),
  }
  const load = new Function(...Object.keys(scope), `${declarations(['loadSelectedRequest'])}\nloadSelectedRequest()`)
  load(...Object.values(scope))
  expect(scope.setCurrentSelectRequest).toHaveBeenCalledWith({ ...info, pageId })
})

it('序列请求头开关同步本地状态并回写页签缓存', () => {
  const setRequestHeadersHidden = vi.fn()
  const writeHeaderHidden = vi.fn()
  const setHeaderHidden = new Function(
    'useMemoizedFn',
    'setRequestHeadersHidden',
    'writeHeaderHidden',
    `${declarations(['setHeaderHidden'])}\nreturn setHeaderHidden`,
  )((fn: unknown) => fn, setRequestHeadersHidden, writeHeaderHidden)
  setHeaderHidden('request', true)
  expect(setRequestHeadersHidden).toHaveBeenCalledExactlyOnceWith(true)
  expect(writeHeaderHidden).toHaveBeenCalledExactlyOnceWith('request', true, false)

  setRequestHeadersHidden.mockClear()
  writeHeaderHidden.mockClear()
  setHeaderHidden('response', false)
  expect(setRequestHeadersHidden).not.toHaveBeenCalled()
  expect(writeHeaderHidden).toHaveBeenCalledExactlyOnceWith('response', false, false)
})

it('序列刷新报文时清空本地请求头覆盖并重新读取页签缓存', () => {
  const setRequestHeadersHidden = vi.fn()
  const setRefreshTrigger = vi.fn()
  const requestHttpRef = { current: '' }
  const info = { request: 'GET /next HTTP/1.1\r\nHost: example.com\r\n\r\n' }
  const refreshRequest = new Function(
    'useMemoizedFn',
    'pageId',
    'queryPagesDataById',
    'YakitRoute',
    'requestHttpRef',
    'setRequestHeadersHidden',
    'setRefreshTrigger',
    'refreshTrigger',
    `${declarations(['refreshRequest'])}\nreturn refreshRequest`,
  )(
    (fn: unknown) => fn,
    'bound-page',
    () => ({ pageParamsInfo: { webFuzzerPageInfo: info } }),
    { HTTPFuzzer: 'wf' },
    requestHttpRef,
    setRequestHeadersHidden,
    setRefreshTrigger,
    false,
  )
  refreshRequest()
  expect(requestHttpRef.current).toBe(info.request)
  expect(setRequestHeadersHidden).toHaveBeenCalledExactlyOnceWith(undefined)
  expect(setRefreshTrigger).toHaveBeenCalledExactlyOnceWith(true)
})

it('序列请求编辑器保留请求头隐藏偏好并绑定页签状态', () => {
  const hook = findOne(
    (node) =>
      ts.isVariableStatement(node) &&
      node.declarationList.declarations.some(
        (declaration) => declaration.name.getText(source) === '[requestHeadersHidden, setRequestHeadersHidden]',
      ),
  )
  expect(hook).toContain('useSequenceRequestHeaders(pageId, inViewport, cachedHidden)')
  const editor = findOne(
    (node) =>
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(source) === 'WebFuzzerNewEditor',
  )
  expect(editor).toContain('preserveHeadersOnRefresh')
  expect(editor).toContain('requestHeadersHidden={requestHeadersHidden}')
  expect(editor).toContain('onRequestHeadersHiddenChange')
  expect(editor).toContain("setHeaderHidden('request', hidden)")
})

it('clears the saved draft flag when a sequence step is bound to a page', () => {
  const setCurrentSequenceItem = vi.fn()
  const setCurrentList = vi.fn()
  const setErrorIndex = vi.fn()
  const setIsShowSetting = vi.fn()
  const currentList = [{ id: 'step', pageId: '', draft: true }]
  const currentOriginList = [{ pageId: 'page-a', pageParamsInfo: { webFuzzerPageInfo: { request: '' } } }]
  const update = new Function(
    'useMemoizedFn',
    'currentList',
    'currentSequenceItem',
    'setCurrentSequenceItem',
    'setCurrentList',
    'setErrorIndex',
    'setIsShowSetting',
    'currentOriginList',
    'errorIndex',
    `${declarations(['onUpdateItemPage'])}\nreturn onUpdateItemPage`,
  )(
    (fn: unknown) => fn,
    currentList,
    { id: 'step', pageId: '' },
    setCurrentSequenceItem,
    setCurrentList,
    setErrorIndex,
    setIsShowSetting,
    currentOriginList,
    -1,
  )
  const item = {
    id: 'step',
    name: 'Step [0]',
    pageId: 'page-a',
    pageName: 'A',
    pageGroupId: 'g',
    inheritCookies: true,
    inheritVariables: true,
    draft: true,
  }
  update(item, 0)
  expect(setIsShowSetting).toHaveBeenCalledWith(true)
  expect(setCurrentSequenceItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'step', pageId: 'page-a' }))
  expect('draft' in setCurrentSequenceItem.mock.calls[0][0]).toBe(false)
  expect(setCurrentList).toHaveBeenCalledTimes(1)
  const nextList = setCurrentList.mock.calls[0][0]
  expect(nextList[0]).toMatchObject({ id: 'step', pageId: 'page-a' })
  expect('draft' in nextList[0]).toBe(false)
})

it.each([false, true])('applies saved step labels without disturbing group concurrency (%s)', (concurrent) => {
  const select = vi.fn()
  const setList = vi.fn()
  const bind = new Function(
    'useMemoizedFn',
    'isConcurrency',
    'setSequenceList',
    'getCurrentSequenceItem',
    'setCurrentSequenceItem',
    'propsGroupId',
    'randomString',
    `${declarations(['applySequenceSnapshot', 'emptySequenceStep'])}\nreturn applySequenceSnapshot`,
  )
  const apply = bind(
    (fn: unknown) => fn,
    concurrent,
    setList,
    () => ({ id: 'second' }),
    select,
    'g',
    () => 'empty',
  )
  const saved = [
    { id: 'first', pageId: 'a' },
    { id: 'second', pageId: 'a', name: 'Revised' },
  ]
  apply(saved)
  expect(setList).toHaveBeenLastCalledWith(saved)
  if (!concurrent) expect(select).toHaveBeenLastCalledWith(saved[1])
  apply([])
  expect(setList).toHaveBeenLastCalledWith([expect.objectContaining({ pageId: '', pageGroupId: 'g' })])
  if (concurrent) expect(select).not.toHaveBeenCalled()
  else expect(select).toHaveBeenLastCalledWith(expect.objectContaining({ pageId: '' }))
})

it('flushes a pending display name once even if blur follows the workspace handoff', () => {
  const update = vi.fn()
  const pending = { current: 'Review' }
  const save = new Function(
    'useMemoizedFn',
    'pendingName',
    'item',
    'onUpdateItem',
    't',
    `${declarations(['saveName'])}\nreturn saveName`,
  )(
    (fn: unknown) => fn,
    pending,
    { id: 'step', name: 'Draft' },
    update,
    (key: string) => key,
  )
  save()
  save()
  expect(update).toHaveBeenCalledExactlyOnceWith({ id: 'step', name: 'Review' })
  pending.current = '  '
  expect(save).toThrow('name_cannot_be_empty')
  expect(update).toHaveBeenCalledTimes(1)
})

it('discards an invalid pending name when the edit popover closes so snapshots and prepare stay unblocked', () => {
  const update = vi.fn()
  const setName = vi.fn()
  const setEditNameVisible = vi.fn()
  const pending = { current: '   ' }
  const item = { id: 'step', name: 'Saved' }
  const onChange = new Function(
    'useMemoizedFn',
    'pendingName',
    'item',
    'onUpdateItem',
    't',
    'setName',
    'setEditNameVisible',
    `${declarations(['saveName', 'onEditNameOpenChange'])}\nreturn onEditNameOpenChange`,
  )(
    (fn: unknown) => fn,
    pending,
    item,
    update,
    (key: string) => key,
    setName,
    setEditNameVisible,
  )
  onChange(false)
  expect(pending.current).toBeUndefined()
  expect(setName).toHaveBeenCalledExactlyOnceWith('Saved')
  expect(setEditNameVisible).toHaveBeenCalledExactlyOnceWith(false)
  expect(update).not.toHaveBeenCalled()

  // 关闭后快照更新 item.name 应能同步到输入框；再次打开弹窗并 prepare 时不应再抛非法草稿。
  const snapshotItem = { id: 'step', name: 'FromSnapshot' }
  const save = new Function(
    'useMemoizedFn',
    'pendingName',
    'item',
    'onUpdateItem',
    't',
    `${declarations(['saveName'])}\nreturn saveName`,
  )(
    (fn: unknown) => fn,
    pending,
    snapshotItem,
    update,
    (key: string) => key,
  )
  const effectCode = (needle: string) =>
    ts.transpileModule(
      findOne(
        (node) =>
          ts.isExpressionStatement(node) &&
          ts.isCallExpression(node.expression) &&
          node.expression.expression.getText(source) === 'useEffect' &&
          node.getText(source).includes(needle),
      ),
      { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
    ).outputText
  const registered: Array<() => void> = []
  setName.mockClear()
  new Function(
    'useEffect',
    'pendingName',
    'setName',
    'item',
    'editNameVisible',
    'registerWorkspaceEditor',
    'saveName',
    `${effectCode('pendingName.current === undefined')}\n${effectCode('registerWorkspaceEditor(saveName)')}`,
  )(
    (fn: () => unknown) => {
      fn()
    },
    pending,
    setName,
    snapshotItem,
    true,
    (fn: () => void) => {
      registered.push(fn)
      return () => {}
    },
    save,
  )
  expect(setName).toHaveBeenCalledExactlyOnceWith('FromSnapshot')
  expect(registered).toHaveLength(1)
  expect(() => registered[0]()).not.toThrow()
  expect(update).not.toHaveBeenCalled()
})

describe('browser gateway group execution boundary', () => {
  it.each([false, true])(
    'rejects an entire mixed group before state changes or IPC (concurrency=%s)',
    (isConcurrency) => {
      const selection = { deviceId: 'browser', profileId: 'profile', profileName: 'AES' }
      const pages = ['ordinary', 'gateway'].map((pageId) => ({
        pageId,
        pageParamsInfo: {
          webFuzzerPageInfo: {
            advancedConfigValue: { proxy: [], resNumlimit: 100 },
            request: 'POST /login',
            hotPatchCode: '',
            browserTransformSelection: pageId === 'gateway' ? selection : undefined,
          },
        },
      }))
      const bindings = {
        Buffer,
        isConcurrency,
        currentList: pages.map(({ pageId }) => ({ pageId, id: pageId })),
        useMemoizedFn: (fn: unknown) => fn,
        getCurrentGroupSequence: () => pages,
        yakitNotify: vi.fn(),
        t: (key: string) => key,
        setLoading: vi.fn(),
        onClearRef: vi.fn(),
        ipcRenderer: { invoke: vi.fn() },
        startConcurrency: vi.fn(),
        fuzzerTableMaxDataRef: { current: new Map() },
        hotPatchCodeWithParamGetterRef: { current: '' },
        getProxyValue: () => ({ proxyEndpoints: '' }),
        advancedConfigValueToFuzzerRequests: () => ({ Concurrent: 20, Extractors: [], Matchers: [] }),
        setRequest: vi.fn(),
        resetResponse: vi.fn(),
        updateConcurrentLoad: vi.fn(),
        resetDroppedCount: vi.fn(),
        cancelPendingRawDeletes: vi.fn(),
        rawScopesRef: { current: new Set<string>() },
        fuzzerRawStore,
        fuzzerSequenceScope,
        props: { groupId: 'group' },
        selectGroupId: 'group',
        droppedSequenceIndexMapRef: { current: new Map() },
        setShowAllRes: vi.fn(),
        setCurrentSelectResponse: vi.fn(),
        setCurrentList: vi.fn(),
        fuzzerIndexModeRef: { current: new Map() },
        pageGroupData: undefined,
        fuzzTokenRef: { current: 'token' },
        setHasExtractorRules: vi.fn(),
      }
      const api = new Function(
        ...Object.keys(bindings),
        `${declarations(['getHttpParams', 'onStartExecution'])}\nreturn {getHttpParams, onStartExecution}`,
      )(...Object.values(bindings))
      api.onStartExecution()
      expect(bindings.yakitNotify).toHaveBeenCalledWith('error', 'FuzzerSequence.browserGatewayUnsupported')
      expect(bindings.setLoading).not.toHaveBeenCalled()
      expect(bindings.onClearRef).not.toHaveBeenCalled()
      expect(bindings.ipcRenderer.invoke).not.toHaveBeenCalled()
      expect(bindings.startConcurrency).not.toHaveBeenCalled()
      expect(bindings.setRequest).not.toHaveBeenCalled()
      // Explicitly disabling the binding restores ordinary group parameter construction.
      pages[1].pageParamsInfo.webFuzzerPageInfo.browserTransformSelection = undefined
      expect(api.getHttpParams()).toEqual(
        pages.map(({ pageId }) =>
          expect.objectContaining({
            FuzzerTabIndex: pageId,
            Concurrent: 20,
            RequestRaw: Buffer.from('POST /login'),
          }),
        ),
      )
      api.onStartExecution()
      const requests = expect.objectContaining({
        Requests: expect.arrayContaining([
          expect.objectContaining({ FuzzerTabIndex: 'ordinary', Concurrent: 20 }),
          expect.objectContaining({ FuzzerTabIndex: 'gateway', Concurrent: 20 }),
        ]),
      })
      if (isConcurrency) expect(bindings.startConcurrency).toHaveBeenCalledWith(requests)
      else expect(bindings.ipcRenderer.invoke).toHaveBeenCalledWith('HTTPFuzzerSequence', requests, 'token')
      expect(bindings.cancelPendingRawDeletes).toHaveBeenCalledTimes(1)
      expect(bindings.fuzzerTableMaxDataRef.current.get('ordinary')).toBe(100)
      expect(bindings.fuzzerTableMaxDataRef.current.get('gateway')).toBe(100)
    },
  )
})

describe('hot patch default', () => {
  const hotPatchEnabledCode = declarations(['hotPatchEnabled'])
  const evaluate = (advancedConfigValue: unknown) =>
    new Function('advancedConfigValue', 'defaultAdvancedConfigValue', `${hotPatchEnabledCode}; return hotPatchEnabled`)(
      advancedConfigValue,
      { disableHotPatch: true },
    )

  it('treats a missing hot patch state as disabled', () => {
    expect(evaluate(undefined)).toBe(false)
    expect(evaluate({})).toBe(false)
  })

  it('follows an explicit disableHotPatch value', () => {
    expect(evaluate({ disableHotPatch: false })).toBe(true)
    expect(evaluate({ disableHotPatch: true })).toBe(false)
  })
})

describe('FuzzerSequence response release queue', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const alive = (rows: { RequestRaw: unknown; ResponseRaw: unknown }[]) =>
    rows.every((row) => row.RequestRaw !== null && row.ResponseRaw !== null)
  const releasedCount = (rows: { RequestRaw: unknown; ResponseRaw: unknown }[]) =>
    rows.filter((row) => row.RequestRaw === null && row.ResponseRaw === null).length

  const setup = () => {
    const ipc = new EventEmitter()
    let cleanup = () => {}
    const track = (list: any[]) => {
      const trimmed: any[] = []
      const shift = list.shift.bind(list)
      list.shift = () => {
        const item = shift()
        if (item) trimmed.push(item)
        return item
      }
      return trimmed
    }
    const rawEvictGenerationRef = { current: new Map<string, number>() }
    const alphaRows: any[] = []
    const betaRows: any[] = []
    const trimmedAlpha = track(alphaRows)
    const trimmedBeta = track(betaRows)
    const successBufferRef = {
      current: new Map<string, any[]>([
        ['alpha', alphaRows],
        ['beta', betaRows],
      ]),
    }
    const rawScopesRef = { current: new Set<string>() }
    const bindings: Record<string, any> = {
      useEffect: (fn: () => () => void) => {
        cleanup = fn() || (() => {})
      },
      fuzzTokenRef: { current: 'seq-token' },
      ipcRenderer: Object.assign(ipc, { invoke: vi.fn(), removeAllListeners: vi.fn() }),
      successCountRef: { current: new Map() },
      failedCountRef: { current: new Map() },
      onSetFirstAsSelected: vi.fn(),
      countRef: { current: new Map() },
      runtimeIdBufferRef: { current: new Map() },
      filterColorTag: () => undefined,
      successBufferRef,
      saveFuzzerRaw,
      fuzzerSequenceScope,
      fuzzerRawStore,
      props: { groupId: 'group' },
      selectGroupId: 'group',
      rawScopesRef,
      rawEvictGenerationRef,
      cancelPendingRawDeletes: (scopes?: string[]) => {
        const targets = scopes?.length ? scopes : [...rawScopesRef.current]
        targets.forEach((scope) => {
          const generations = rawEvictGenerationRef.current
          generations.set(scope, (generations.get(scope) || 0) + 1)
        })
      },
      fuzzerTableMaxDataRef: {
        current: new Map<string, number>([
          ['alpha', 100],
          ['beta', 100],
        ]),
      },
      DefFuzzerTableMaxData: 2000,
      failedBufferRef: { current: new Map() },
      fuzzerIndexArr: { current: [] as string[] },
      fuzzerResChartDataBufferRef: { current: new Map() },
      setLoading: vi.fn(),
      yakitNotify: vi.fn(),
      t: (key: string) => key,
    }
    new Function(...Object.keys(bindings), sequenceStreamEffect)(...Object.values(bindings))
    const send = (fuzzerIndex: string, id: string) =>
      ipc.emit(
        'seq-token-data',
        {},
        {
          Request: { FuzzerIndex: fuzzerIndex },
          Response: {
            UUID: id,
            Ok: true,
            RuntimeID: `runtime-${fuzzerIndex}`,
            RequestRaw: new Uint8Array([1]),
            ResponseRaw: new Uint8Array([2]),
          },
        },
      )
    return { bindings, send, trimmedAlpha, trimmedBeta, alphaRows, betaRows, dispose: () => cleanup() }
  }

  it('keeps in-use rows and releases staggered multi-index overflow after 2s in 500ms batches', () => {
    const { bindings, send, trimmedAlpha, trimmedBeta, alphaRows, betaRows, dispose } = setup()
    for (let i = 0; i < 160; i++) send('alpha', `alpha-${i}`)
    const early = trimmedAlpha.slice()
    expect(early).toHaveLength(60)
    expect(alphaRows).toHaveLength(100)

    // 2s 保护期内（含 500ms/1000ms/1500ms tick）不释放；此间错峰入队
    vi.advanceTimersByTime(1000)
    expect(alive(early)).toBe(true)
    for (let i = 0; i < 40; i++) send('alpha', `alpha-late-${i}`)
    for (let i = 0; i < 200; i++) send('beta', `beta-${i}`)
    const late = trimmedAlpha.slice(60)
    expect(late).toHaveLength(40)
    expect(trimmedBeta).toHaveLength(100)
    const inUseAlpha = alphaRows.slice()
    const inUseBeta = betaRows.slice()
    vi.advanceTimersByTime(999)
    expect(alive(early)).toBe(true)
    expect(alive(late)).toBe(true)
    expect(alive(trimmedBeta)).toBe(true)

    // t=2000：队列 200，本拍 batch = max(50, ceil(200/5)) = 50，只清已到期的队头
    vi.advanceTimersByTime(1)
    expect(releasedCount(early)).toBe(50)
    expect(alive(early.slice(50))).toBe(true)
    expect(alive(late)).toBe(true)
    expect(alive(trimmedBeta)).toBe(true)

    // 未到下一个 500ms tick 不再释放
    vi.advanceTimersByTime(499)
    expect(releasedCount(early)).toBe(50)
    // t=2500：batch 仍是 50，但队头之后的行未过保护期，只清掉剩余 10 条到期行
    vi.advanceTimersByTime(1)
    expect(releasedCount(early)).toBe(60)
    expect(alive(late)).toBe(true)
    expect(alive(trimmedBeta)).toBe(true)
    expect(alive(inUseAlpha)).toBe(true)
    expect(alive(inUseBeta)).toBe(true)

    // t=3000：后入队的 alpha/beta 一起到期，本拍只释放 50（40 条 late + 10 条 beta）
    vi.advanceTimersByTime(500)
    expect(releasedCount(late)).toBe(40)
    expect(releasedCount(trimmedBeta)).toBe(10)
    expect(alive(trimmedBeta.slice(10))).toBe(true)

    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval')
    let guard = 0
    while (trimmedBeta.some((row) => row.RequestRaw !== null) && guard++ < 20) {
      vi.advanceTimersByTime(500)
    }
    expect(releasedCount(trimmedBeta)).toBe(100)
    expect(alive(inUseAlpha)).toBe(true)
    expect(alive(inUseBeta)).toBe(true)
    expect(alphaRows).toHaveLength(100)
    expect(betaRows).toHaveLength(100)
    expect(bindings.fuzzerIndexArr.current).toEqual(['alpha', 'beta'])
    vi.advanceTimersByTime(500)
    expect(clearIntervalSpy).toHaveBeenCalled()
    dispose()
  })

  it('keeps the request on the row and stores the response', async () => {
    const { bindings, send, alphaRows, dispose } = setup()
    send('alpha', 'alpha-body')
    const row = alphaRows[0]
    expect(Array.from(row.RequestRaw)).toEqual([1])
    expect(row.ResponseRaw).toHaveLength(0)
    expect(
      Array.from((await fuzzerRawStore.get(fuzzerSequenceScope('group', 'sequence', 'alpha'), 'alpha-body')) || []),
    ).toEqual([2])
    expect(bindings.rawScopesRef.current.has(fuzzerSequenceScope('group', 'sequence', 'alpha'))).toBe(true)
    dispose()
  })

  it('does not delete a newer response when sequence release runs after the next execution', async () => {
    const { bindings, send, trimmedAlpha, dispose } = setup()
    bindings.fuzzerTableMaxDataRef.current.set('alpha', 1)
    send('alpha', 'same')
    send('alpha', 'next')
    expect(trimmedAlpha.map((row) => row.UUID)).toEqual(['same'])
    const scope = fuzzerSequenceScope('group', 'sequence', 'alpha')
    bindings.cancelPendingRawDeletes([scope])
    await fuzzerRawStore.save(scope, 'same', new Uint8Array([9]))
    await vi.advanceTimersByTimeAsync(2500)
    expect(trimmedAlpha[0].ResponseRaw).toBeNull()
    expect(Array.from((await fuzzerRawStore.get(scope, 'same')) || [])).toEqual([9])
    dispose()
  })

  it('does not delete a response that is back in the sequence table', async () => {
    const { bindings, send, alphaRows, dispose } = setup()
    bindings.fuzzerTableMaxDataRef.current.set('alpha', 1)
    send('alpha', 'same')
    send('alpha', 'next')
    const scope = fuzzerSequenceScope('group', 'sequence', 'alpha')
    alphaRows.push({ UUID: 'same', RawScope: scope, RequestRaw: new Uint8Array([1]), ResponseRaw: new Uint8Array([2]) })
    await fuzzerRawStore.save(scope, 'same', new Uint8Array([9]))
    await vi.advanceTimersByTimeAsync(2500)
    expect(Array.from((await fuzzerRawStore.get(scope, 'same')) || [])).toEqual([9])
    dispose()
  })

  it('does not let a concurrency overflow timer delete the next run', async () => {
    const rawEvictGenerationRef = { current: new Map<string, number>() }
    const rawScopesRef = { current: new Set<string>() }
    const successBufferRef = { current: new Map<string, { UUID?: string; RawScope?: string }[]>() }
    const failedBufferRef = { current: new Map<string, { UUID?: string; RawScope?: string }[]>() }
    const api = new Function(
      'useMemoizedFn',
      'fuzzerRawStore',
      'rawEvictGenerationRef',
      'rawScopesRef',
      'successBufferRef',
      'failedBufferRef',
      `${declarations(['responseStillListed', 'cancelPendingRawDeletes', 'scheduleOverflowDelete'])}\nreturn {cancelPendingRawDeletes, scheduleOverflowDelete, successBufferRef}`,
    )((fn: unknown) => fn, fuzzerRawStore, rawEvictGenerationRef, rawScopesRef, successBufferRef, failedBufferRef)
    const scope = fuzzerSequenceScope('group', 'concurrency', 'overflow')
    await fuzzerRawStore.save(scope, 'stale', new Uint8Array([1]))
    api.scheduleOverflowDelete(scope, 'stale')
    await vi.advanceTimersByTimeAsync(2000)
    expect(await fuzzerRawStore.get(scope, 'stale')).toBeUndefined()

    await fuzzerRawStore.save(scope, 'same', new Uint8Array([1]))
    api.scheduleOverflowDelete(scope, 'same')
    api.cancelPendingRawDeletes([scope])
    await fuzzerRawStore.save(scope, 'same', new Uint8Array([9]))
    await vi.advanceTimersByTimeAsync(2000)
    expect(Array.from((await fuzzerRawStore.get(scope, 'same')) || [])).toEqual([9])

    await fuzzerRawStore.save(scope, 'back', new Uint8Array([7]))
    api.successBufferRef.current.set('overflow', [{ UUID: 'back', RawScope: scope }])
    api.scheduleOverflowDelete(scope, 'back')
    await vi.advanceTimersByTimeAsync(2000)
    expect(Array.from((await fuzzerRawStore.get(scope, 'back')) || [])).toEqual([7])
    await fuzzerRawStore.deleteScope(scope)
  })

  it('still deletes another scope when only one scope starts again', async () => {
    const rawEvictGenerationRef = { current: new Map<string, number>() }
    const rawScopesRef = { current: new Set<string>() }
    const successBufferRef = { current: new Map<string, { UUID?: string; RawScope?: string }[]>() }
    const failedBufferRef = { current: new Map<string, { UUID?: string; RawScope?: string }[]>() }
    const api = new Function(
      'useMemoizedFn',
      'fuzzerRawStore',
      'rawEvictGenerationRef',
      'rawScopesRef',
      'successBufferRef',
      'failedBufferRef',
      `${declarations(['responseStillListed', 'cancelPendingRawDeletes', 'scheduleOverflowDelete'])}\nreturn {cancelPendingRawDeletes, scheduleOverflowDelete, successBufferRef}`,
    )((fn: unknown) => fn, fuzzerRawStore, rawEvictGenerationRef, rawScopesRef, successBufferRef, failedBufferRef)
    const rerun = fuzzerSequenceScope('group', 'concurrency', 'rerun')
    const other = fuzzerSequenceScope('group', 'concurrency', 'other')
    await fuzzerRawStore.save(rerun, 'old', new Uint8Array([1]))
    await fuzzerRawStore.save(other, 'old', new Uint8Array([2]))
    api.scheduleOverflowDelete(rerun, 'old')
    api.scheduleOverflowDelete(other, 'old')
    api.cancelPendingRawDeletes([rerun])
    await fuzzerRawStore.save(rerun, 'old', new Uint8Array([9]))
    await vi.advanceTimersByTimeAsync(2000)
    expect(Array.from((await fuzzerRawStore.get(rerun, 'old')) || [])).toEqual([9])
    expect(await fuzzerRawStore.get(other, 'old')).toBeUndefined()
  })

  it('drops the previous concurrency responses on batch rematch and keeps another mode', async () => {
    const rawEvictGenerationRef = { current: new Map<string, number>() }
    const rawScopesRef = { current: new Set<string>() }
    const currentList = [
      { id: 'node-a', pageId: 'page-a' },
      { id: 'node-b', pageId: 'page-b' },
    ]
    const bindings = {
      useMemoizedFn: (fn: unknown) => fn,
      fuzzerRawStore,
      fuzzerSequenceScope,
      rawEvictGenerationRef,
      rawScopesRef,
      props: { groupId: 'group' },
      currentList,
      pageGroupData: { pageParamsInfo: { ConcurrencyAdvancedConfigValue: { matchers: [], extractors: [] } } },
      getHttpParams: () => [{ FuzzerIndex: 'node-a' }],
      onClearRef: vi.fn(),
      resetResponse: vi.fn(),
      resetDroppedCount: vi.fn(),
      droppedSequenceIndexMapRef: { current: new Map() },
      updateConcurrentLoad: vi.fn(),
      getAllConcurrencyResponse: () => ({ successFuzzer: [{ TaskId: 'task' }] }),
      startConcurrency: vi.fn(),
      setHasExtractorRules: vi.fn(),
      yakitFailed: vi.fn(),
    }
    const submit = new Function(
      ...Object.keys(bindings),
      `${declarations(['cancelPendingRawDeletes', 'onConcurrencyMatchSubmit'])}\nreturn onConcurrencyMatchSubmit`,
    )(...Object.values(bindings))
    const scopeA = fuzzerSequenceScope('group', 'concurrency', 'node-a')
    const scopeB = fuzzerSequenceScope('group', 'concurrency', 'node-b')
    const sequenceScope = fuzzerSequenceScope('group', 'sequence', 'node-a')
    rawScopesRef.current.add(scopeA)
    rawScopesRef.current.add(scopeB)
    rawScopesRef.current.add(sequenceScope)
    await fuzzerRawStore.save(scopeA, 'old-a', new Uint8Array([1]))
    await fuzzerRawStore.save(scopeB, 'old-b', new Uint8Array([2]))
    await fuzzerRawStore.save(sequenceScope, 'keep', new Uint8Array([3]))
    submit()
    await vi.advanceTimersByTimeAsync(400)
    expect(await fuzzerRawStore.get(scopeA, 'old-a')).toBeUndefined()
    expect(await fuzzerRawStore.get(scopeB, 'old-b')).toBeUndefined()
    expect(Array.from((await fuzzerRawStore.get(sequenceScope, 'keep')) || [])).toEqual([3])
    await fuzzerRawStore.save(scopeA, 'new-a', new Uint8Array([9]))
    expect(Array.from((await fuzzerRawStore.get(scopeA, 'new-a')) || [])).toEqual([9])
    expect(bindings.startConcurrency).toHaveBeenCalled()
  })
})

describe('sequence/concurrency keep-alive pin', () => {
  it('stays pinned when either sequence or concurrency is running across mode switches', () => {
    const pinEffect = findOne(
      (node) =>
        ts.isExpressionStatement(node) &&
        ts.isCallExpression(node.expression) &&
        node.expression.expression.getText(source) === 'useEffect' &&
        node.getText(source).includes('pinSubPageKeepAlive'),
    )
    const code = `${declarations(['anyLoading'])}\n${
      ts.transpileModule(pinEffect, {
        compilerOptions: { target: ts.ScriptTarget.ES2022 },
      }).outputText
    }`

    const run = (sequenceLoading: boolean, concurrencyLoading: boolean) => {
      const pinSubPageKeepAlive = vi.fn(() => () => {})
      new Function('props', 'sequenceLoading', 'concurrencyLoading', 'useEffect', 'pinSubPageKeepAlive', code)(
        { groupId: 'g-1' },
        sequenceLoading,
        concurrencyLoading,
        (fn: () => unknown) => fn(),
        pinSubPageKeepAlive,
      )
      return pinSubPageKeepAlive
    }

    expect(run(true, false)).toHaveBeenCalledWith('g-1')
    expect(run(false, true)).toHaveBeenCalledWith('g-1')
    expect(run(false, false)).not.toHaveBeenCalled()
  })
})

describe('binary fold wiring', () => {
  const code = declarations(['globalBinaryEnabled', 'binaryEditorFold'])
  const evaluate = (globalEnabled: boolean, fuzzTagMode: string) =>
    new Function(
      'useBinaryDisplayEnabled',
      'advancedConfigValue',
      'editorFoldBinaryFuzztag',
      `${code}\nreturn { globalBinaryEnabled, binaryEditorFold }`,
    )(() => globalEnabled, { fuzzTagMode }, editorFoldBinaryFuzztag)

  it('derives one fold state from global switch and fuzzTagMode for request and response', () => {
    expect(evaluate(true, 'standard')).toEqual({ globalBinaryEnabled: true, binaryEditorFold: true })
    expect(evaluate(true, 'close')).toEqual({ globalBinaryEnabled: true, binaryEditorFold: undefined })
    expect(evaluate(false, 'standard')).toEqual({ globalBinaryEnabled: false, binaryEditorFold: undefined })
    expect(evaluate(false, 'close')).toEqual({ globalBinaryEnabled: false, binaryEditorFold: undefined })
  })

  it('passes the same fold state and 32-byte threshold to both editors', () => {
    const expectProp = (tagName: string, prop: string, value: string) => {
      const element = findOne(
        (node) =>
          (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
          node.tagName.getText(source) === tagName,
      )
      expect(element).toContain(`${prop}=${value}`)
    }

    for (const tagName of ['WebFuzzerNewEditor', 'ResponseViewer']) {
      expectProp(tagName, 'foldBinaryFuzztag', '{binaryEditorFold}')
      expectProp(tagName, 'binaryFoldThreshold', '{32}')
    }
  })
})

describe('sequence focus confirmation effect', () => {
  const focusEffect = ts.transpileModule(
    findOne(
      (node) =>
        ts.isExpressionStatement(node) &&
        ts.isCallExpression(node.expression) &&
        node.expression.expression.getText(source) === 'useEffect' &&
        node.getText(source).includes('finishSequenceFocus(focus, true)'),
    ),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
  ).outputText

  const run = (options: {
    focus?: { groupId: string; stepId: string } | null
    propsGroupId?: string
    isConcurrency?: boolean
    inViewport?: boolean
    sequenceList?: Array<{ id: string; pageId: string }>
    currentSequenceItem?: { id: string; pageId: string } | undefined
    row?: { getClientRects: () => unknown[]; scrollIntoView: (value: unknown) => void } | null
  }) => {
    const setCurrentSequenceItem = vi.fn()
    const finishSequenceFocus = vi.fn()
    const requestFrame = vi.fn((_callback: () => void) => 42)
    const cancelFrame = vi.fn()
    let cleanup: (() => void) | undefined
    const querySelector = vi.fn(() => options.row ?? null)
    const escape = vi.fn((value: string) => `escaped:${value}`)
    new Function(
      'useEffect',
      'focus',
      'propsGroupId',
      'isConcurrency',
      'inViewport',
      'sequenceList',
      'currentSequenceItem',
      'setCurrentSequenceItem',
      'fuzzerSequenceRef',
      'CSS',
      'finishSequenceFocus',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      focusEffect,
    )(
      (fn: () => (() => void) | undefined) => {
        cleanup = fn()
      },
      options.focus ?? null,
      options.propsGroupId ?? 'g',
      options.isConcurrency ?? false,
      options.inViewport ?? true,
      options.sequenceList ?? [],
      options.currentSequenceItem,
      setCurrentSequenceItem,
      { current: { querySelector } },
      { escape },
      finishSequenceFocus,
      requestFrame,
      cancelFrame,
    )
    return { setCurrentSequenceItem, finishSequenceFocus, querySelector, escape, requestFrame, cancelFrame, cleanup }
  }

  it('retries layout on the next frame and cancels the pending frame on cleanup', () => {
    const focus = { groupId: 'g', stepId: 'step' }
    const step = { id: 'step', pageId: 'page' }
    const row = { getClientRects: vi.fn().mockReturnValueOnce([]).mockReturnValue([{}]), scrollIntoView: vi.fn() }
    const options = { focus, sequenceList: [step], currentSequenceItem: step }
    const result = run({ ...options, row })
    expect(result.finishSequenceFocus).not.toHaveBeenCalled()
    result.requestFrame.mock.calls[0][0]()
    expect(result.finishSequenceFocus).toHaveBeenCalledExactlyOnceWith(focus, true)
    const hidden = run(options)
    hidden.cleanup?.()
    expect(hidden.cancelFrame).toHaveBeenCalledWith(42)
  })

  it('selects the target step, then scrolls and confirms the exact focus once the row is visible', () => {
    const focus = { groupId: 'g', stepId: 'step.1' }
    const sequenceList = [
      { id: 'other', pageId: 'page-other' },
      { id: 'step.1', pageId: 'page-target' },
    ]

    const invalidOptions: Array<Parameters<typeof run>[0]> = [
      {},
      { focus, propsGroupId: 'other' },
      { focus, isConcurrency: true },
      { focus, inViewport: false },
      {
        focus,
        sequenceList: [{ id: 'other', pageId: 'page-other' }],
        currentSequenceItem: { id: 'other', pageId: 'page-other' },
      },
    ]
    for (const options of invalidOptions) {
      const result = run({ sequenceList, ...options })
      expect(result.setCurrentSequenceItem).not.toHaveBeenCalled()
      expect(result.finishSequenceFocus).not.toHaveBeenCalled()
    }

    const selectedFirst = run({
      focus,
      sequenceList,
      currentSequenceItem: { id: 'other', pageId: 'page-other' },
    })
    expect(selectedFirst.setCurrentSequenceItem).toHaveBeenCalledExactlyOnceWith(sequenceList[1])
    expect(selectedFirst.querySelector).not.toHaveBeenCalled()
    expect(selectedFirst.finishSequenceFocus).not.toHaveBeenCalled()

    const scrollIntoView = vi.fn()
    const visible = run({
      focus,
      sequenceList,
      currentSequenceItem: sequenceList[1],
      row: { getClientRects: () => [{}], scrollIntoView },
    })
    expect(visible.setCurrentSequenceItem).not.toHaveBeenCalled()
    expect(visible.escape).toHaveBeenCalledExactlyOnceWith('step.1')
    expect(visible.querySelector).toHaveBeenCalledExactlyOnceWith('[data-sequence-step-id="escaped:step.1"]')
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' })
    expect(visible.finishSequenceFocus).toHaveBeenCalledExactlyOnceWith(focus, true)

    for (const row of [null, { getClientRects: () => [], scrollIntoView: vi.fn() }]) {
      const hidden = run({ focus, sequenceList, currentSequenceItem: sequenceList[1], row })
      expect(hidden.finishSequenceFocus).not.toHaveBeenCalled()
    }
  })
})
