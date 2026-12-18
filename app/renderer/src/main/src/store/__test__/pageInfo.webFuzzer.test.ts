import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultAdvancedConfigValue } from '@/defaultConstants/HTTPFuzzerPage'
import { YakitRoute } from '@/enums/yakitRoute'
import { FuzzerRemoteGV } from '@/enums/fuzzer'
import type { PageNodeItemProps, PageProps } from '../pageInfo'
import type * as PageInfoModule from '../pageInfo'

const write = vi.hoisted(() => vi.fn())
vi.mock('@/utils/kv', () => ({ setRemoteProjectValue: write }))
vi.mock('@/utils/envfile', () => ({ isMemfit: () => false }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/utils/tool', () => ({ JSONParseLog: JSON.parse }))
vi.mock('@/i18n/i18n', () => ({ default: { getFixedT: () => (key: string) => key } }))
vi.mock('@/defaultConstants/HTTPFuzzerPage', () => ({
  defaultAdvancedConfigValue: {
    proxy: [],
    dnsServers: [],
    etcHosts: [],
    resNumlimit: 2000,
    noSystemProxy: false,
    disableUseConnPool: false,
  },
  defaultPostTemplate: '',
}))

let api: typeof PageInfoModule
let unsubscribe: () => void
const page = (...ids: string[]): PageProps => ({
  routeKey: YakitRoute.HTTPFuzzer,
  singleNode: false,
  currentSelectPageId: ids[0] || '',
  pageList: ids.map(
    (id, index) =>
      ({
        id,
        pageId: id,
        pageName: id,
        routeKey: YakitRoute.HTTPFuzzer,
        pageGroupId: '0',
        sortFieId: index + 1,
        pageParamsInfo: {},
      }) as PageNodeItemProps,
  ),
})
const setPage = (value: PageProps) => api.usePageInfo.getState().setPagesData(YakitRoute.HTTPFuzzer, value)
const saved = () => JSON.parse(write.mock.calls.at(-1)![1]) as { id: string; verbose: string }[]

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  sessionStorage.clear()
  write.mockReset().mockResolvedValue(undefined)
  api = await import('../pageInfo')
  const { openWebFuzzerProject } = await import('../webFuzzerProject')
  openWebFuzzerProject('project')
  unsubscribe = api.usePageInfo.subscribe(
    (state) => state.pages.get(YakitRoute.HTTPFuzzer),
    (next) => api.saveFuzzerCache(next!),
  )
})
afterEach(() => {
  unsubscribe()
  api.saveFuzzerCache.cancel()
  vi.useRealTimers()
})

describe('Web Fuzzer cache persistence', () => {
  const prepareWithEditor = async (flushEditor: () => void) => {
    const { createWorkspaceHandoff, registerWorkspaceEditor } = await import('../webFuzzerHandoff')
    const unregister = registerWorkspaceEditor(flushEditor)
    const session = createWorkspaceHandoff({
      initialize: async () => {},
      flush: api.saveFuzzerCache.flush,
      discard: api.saveFuzzerCache.cancel,
      read: vi.fn(),
      apply: vi.fn(),
      report: vi.fn(),
      reply: async () => {},
    })
    try {
      await session.receive({ phase: 'prepare', projectId: 'project', operationId: 'op' })
    } finally {
      unregister()
      session.dispose()
    }
  }

  it('retries the same draft on the next flush after a validated prepare failed to save', async () => {
    write.mockRejectedValueOnce(new Error('offline'))
    await prepareWithEditor(() => setPage(page('draft')))
    expect(write).toHaveBeenCalledOnce()
    expect(saved()[0].id).toBe('draft')
    await api.saveFuzzerCache.flush()
    expect(write).toHaveBeenCalledTimes(2)
    expect(write.mock.calls[1]).toEqual(write.mock.calls[0])
  })

  it('keeps a pending tab edit when another editor fails validation', async () => {
    setPage(page('first'))
    setPage(page('trailing'))
    await prepareWithEditor(() => {
      throw new Error('invalid step name')
    })
    await vi.advanceTimersByTimeAsync(600)
    expect(saved()[0].id).toBe('trailing')
  })

  it.each(['stale frame', 'project changed'])('protects pending drafts during prepare: %s', async (reason) => {
    const { createWorkspaceHandoff, registerWorkspaceEditor, WorkspaceProjectMismatchError } =
      await import('../webFuzzerHandoff')
    const { useFuzzerSequence, cancelFuzzerSequenceCache, flushFuzzerSequenceCache } = await import('../fuzzerSequence')
    const editSequence = (id: string) =>
      useFuzzerSequence.getState().setFuzzerSequenceCacheData([
        {
          groupId: 'group',
          cacheData: [
            {
              id,
              pageId: id,
              name: id,
              pageName: id,
              pageGroupId: 'group',
              inheritCookies: true,
              inheritVariables: true,
            },
          ],
        },
      ])
    setPage(page('first'))
    setPage(page('pending'))
    write.mockClear()
    const unregister = registerWorkspaceEditor(() => {
      setPage(page('draft'))
      editSequence('draft')
    })
    let reject!: (error: Error) => void
    const session = createWorkspaceHandoff({
      initialize: () =>
        new Promise<void>((_, fail) => {
          reject = fail
        }),
      flush: vi.fn(),
      discard: () => {
        api.saveFuzzerCache.cancel()
        cancelFuzzerSequenceCache()
      },
      read: vi.fn(),
      apply: vi.fn(),
      report: vi.fn(),
      reply: async () => {},
    })
    try {
      const pending = session.receive({ phase: 'prepare', projectId: 'other', operationId: 'op' })
      await vi.advanceTimersByTimeAsync(600)
      expect(write).not.toHaveBeenCalled()
      await expect(api.saveFuzzerCache.flush()).rejects.toThrow('Workspace is busy')
      reject(reason === 'project changed' ? new WorkspaceProjectMismatchError(reason) : new Error(reason))
      await pending
      await vi.advanceTimersByTimeAsync(600)
      expect(write).not.toHaveBeenCalled()
      await Promise.all([api.saveFuzzerCache.flush(), flushFuzzerSequenceCache()])
      if (reason === 'project changed') {
        expect(write).not.toHaveBeenCalled()
      } else {
        expect(write).toHaveBeenCalledTimes(2)
        expect(write).toHaveBeenCalledWith(FuzzerRemoteGV.FuzzerCache, expect.stringContaining('draft'), 'project')
        expect(write).toHaveBeenCalledWith(
          FuzzerRemoteGV.FuzzerSequenceCache,
          expect.stringContaining('draft'),
          'project',
        )
      }
    } finally {
      unregister()
      session.dispose()
    }
  })

  it('drains both pending and in-flight writes before Ready, suppresses even forced writes until Synced', async () => {
    const { createWorkspaceHandoff, registerWorkspaceEditor, workspacePhase } = await import('../webFuzzerHandoff')
    let complete!: () => void
    write.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve
        }),
    )
    setPage(page('a'))
    const dispose = registerWorkspaceEditor(() => setPage(page('a', 'manual')))
    const reply = vi.fn(async () => {})
    const frame = { operationId: 'one', projectId: 'project', phase: 'prepare' } as const
    const session = createWorkspaceHandoff({
      initialize: async () => {},
      flush: api.saveFuzzerCache.flush,
      read: async () => ({ projectId: 'project', workspaceRevision: 'project/2', cache: '[]', sequence: '[]' }),
      apply: () => {
        const snapshot = page('a', 'manual', 'mcp')
        setPage(snapshot)
        api.saveFuzzerCache(snapshot, true)
        api.acceptFuzzerSnapshot(snapshot)
      },
      report: vi.fn(),
      reply,
    })
    try {
      const ready = session.receive(frame)
      await vi.advanceTimersByTimeAsync(1000)
      expect(reply).not.toHaveBeenCalled()
      expect(write).toHaveBeenCalledTimes(1)
      complete()
      await ready
      expect(saved().map((n) => n.id)).toEqual(['a', 'manual'])
      expect(reply).toHaveBeenCalledWith(expect.objectContaining({ phase: 'ready' }))
      expect(workspacePhase()).toBe('locked')
      setPage(page('stale'))
      expect(api.usePageInfo.getState().queryPagesDataById(YakitRoute.HTTPFuzzer, 'manual')).toBeDefined()
      await session.receive({ ...frame, phase: 'finish', workspaceRevision: 'project/2' })
      expect(reply).toHaveBeenLastCalledWith(
        expect.objectContaining({ phase: 'synced', workspaceRevision: 'project/2' }),
      )
      api.usePageInfo.getState().setCurrentSelectPageId(YakitRoute.HTTPFuzzer, 'mcp')
      await vi.advanceTimersByTimeAsync(1000)
      expect(write).toHaveBeenCalledTimes(2)
      expect(workspacePhase()).toBe('idle')
    } finally {
      dispose()
      session.dispose()
    }
  })

  it('does not echo restored or pushed snapshots, including subsequent selection changes', async () => {
    await api.applyRemoteFuzzerCache(async () => setPage(page('a', 'b')))
    api.usePageInfo.getState().setCurrentSelectPageId(YakitRoute.HTTPFuzzer, 'b')
    await vi.advanceTimersByTimeAsync(1000)
    expect(write).not.toHaveBeenCalled()

    await api.applyRemoteFuzzerCache(async () => setPage(page('a', 'b', 'mcp-new')))
    api.usePageInfo.getState().setCurrentSelectPageId(YakitRoute.HTTPFuzzer, 'mcp-new')
    await vi.advanceTimersByTimeAsync(1000)
    expect(write).not.toHaveBeenCalled()
  })

  it('keeps omitted profile settings inherited across unrelated edits and persists explicit resets', async () => {
    const settings = {
      proxy: ['inherited'],
      dnsServers: [],
      etcHosts: [],
      resNumlimit: 2000,
      noSystemProxy: false,
      disableUseConnPool: false,
    }
    const render = (name: string, noSystemProxy = false, proxy = ['inherited'], resNumlimit = 2000) => {
      const view = page('a', 'b')
      view.pageList[0].pageName = name
      for (const item of view.pageList) {
        item.pageParamsInfo = {
          webFuzzerPageInfo: {
            pageId: item.pageId,
            advancedConfigValue: { ...defaultAdvancedConfigValue, ...settings, noSystemProxy, proxy, resNumlimit },
            request: '',
            hotPatchCode: '',
          },
        }
      }
      return view
    }
    const initial = render('a')
    api.rememberInheritedFuzzerSettings(initial, [
      { id: 'a', pageParams: {} },
      { id: 'b', pageParams: settings },
    ])
    api.acceptFuzzerSnapshot(initial)
    setPage(render('a'))
    await api.saveFuzzerCache.flush()
    expect(write).not.toHaveBeenCalled()
    const persist = async (next: PageProps) => {
      setPage(next)
      await api.saveFuzzerCache.flush()
      return JSON.parse(write.mock.calls.at(-1)![1]).map((item: { pageParams: object }) => item.pageParams)
    }
    const [inherited, explicit] = await persist(render('renamed'))
    for (const key of Object.keys(settings)) expect(inherited).not.toHaveProperty(key)
    expect(explicit).toMatchObject(settings)
    expect((await persist(render('renamed', true, [], 1000)))[0]).toMatchObject({
      noSystemProxy: true,
      proxy: [],
      resNumlimit: 1000,
    })
    expect((await persist(render('renamed')))[0]).toMatchObject({
      noSystemProxy: false,
      proxy: ['inherited'],
      resNumlimit: 2000,
    })
  })

  it('cancels an older pending snapshot when a remote mutation is applied', async () => {
    setPage(page('a'))
    setPage(page('a', 'old-pending'))
    expect(write).toHaveBeenCalledTimes(1)
    write.mockClear()
    await api.applyRemoteFuzzerCache(async () => {
      // 等待异步恢复/默认配置时，也不能把中间态排入保存队列。
      setPage(page('a'))
      await vi.advanceTimersByTimeAsync(1000)
      setPage(page('a', 'mcp-new'))
    })
    await vi.advanceTimersByTimeAsync(1000)
    expect(write).not.toHaveBeenCalled()
    expect(api.usePageInfo.getState().queryPagesDataById(YakitRoute.HTTPFuzzer, 'mcp-new')).toBeDefined()
  })

  it('still saves manual edits made after remote application, retaining the new tab', async () => {
    const remote = page('a', 'mcp-new')
    await api.applyRemoteFuzzerCache(async () => setPage(remote))
    api.usePageInfo.getState().updatePagesDataCacheById(YakitRoute.HTTPFuzzer, {
      ...remote.pageList[0],
      pageName: '手动改名',
    })
    await vi.advanceTimersByTimeAsync(500)
    expect(write).toHaveBeenCalledTimes(1)
    expect(write.mock.calls[0][0]).toBe(FuzzerRemoteGV.FuzzerCache)
    expect(saved().map((node) => node.id)).toEqual(['a', 'mcp-new'])
    expect(saved()[0].verbose).toBe('手动改名')
    api.usePageInfo.getState().setCurrentSelectPageId(YakitRoute.HTTPFuzzer, 'mcp-new')
    await vi.advanceTimersByTimeAsync(1000)
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('persists explicit legacy cache repairs during restoration', async () => {
    const repaired = page('deduped')
    await api.applyRemoteFuzzerCache(async () => {
      setPage(repaired)
      api.saveFuzzerCache(repaired, true)
    })
    await vi.advanceTimersByTimeAsync(1000)
    expect(write).toHaveBeenCalledTimes(1)
    expect(saved().map((node) => node.id)).toEqual(['deduped'])
  })

  it('resumes saving after a failed remote application', async () => {
    await expect(
      api.applyRemoteFuzzerCache(async () => {
        throw new Error('restore failed')
      }),
    ).rejects.toThrow('restore failed')
    setPage(page('manual'))
    expect(saved().map((node) => node.id)).toEqual(['manual'])
  })

  it('does not mark a failed save as persisted', async () => {
    write.mockRejectedValueOnce(new Error('offline'))
    setPage(page('a'))
    await vi.advanceTimersByTimeAsync(500)
    setPage(page('a'))
    await vi.advanceTimersByTimeAsync(500)
    expect(write).toHaveBeenCalledTimes(2)
  })
})

it('does not retry failed saves in the next project or when the same project is reopened', async () => {
  const { openWebFuzzerProject } = await import('../webFuzzerProject')
  write.mockRejectedValueOnce(new Error('offline'))
  setPage(page('from-a'))
  await vi.advanceTimersByTimeAsync(600)
  expect(write.mock.calls[0][2]).toBe('project')
  openWebFuzzerProject('project-b')
  await api.applyRemoteFuzzerCache(async () => setPage(page('from-b')))
  await api.saveFuzzerCache.flush()
  openWebFuzzerProject('project-reopened')
  await api.saveFuzzerCache.flush()
  expect(write).toHaveBeenCalledTimes(1)
})

it('does not rewrite a failed local value after a same-project remote snapshot', async () => {
  write.mockRejectedValueOnce(new Error('offline'))
  setPage(page('a', 'stale-failed'))
  await vi.advanceTimersByTimeAsync(600)
  expect(write).toHaveBeenCalledTimes(1)
  write.mockClear()
  write.mockResolvedValue(undefined)
  const remote = page('a', 'remote')
  await api.applyRemoteFuzzerCache(async () => {
    setPage(remote)
    api.acceptFuzzerSnapshot(remote)
  })
  await api.saveFuzzerCache.flush()
  expect(write).not.toHaveBeenCalled()
  expect(api.usePageInfo.getState().queryPagesDataById(YakitRoute.HTTPFuzzer, 'remote')).toBeDefined()
  expect(api.usePageInfo.getState().queryPagesDataById(YakitRoute.HTTPFuzzer, 'stale-failed')).toBeUndefined()
})

it('keeps pending and in-flight saves bound to the project that created them', async () => {
  const { openWebFuzzerProject } = await import('../webFuzzerProject')
  let reject!: (reason: Error) => void
  write.mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail
      }),
  )
  setPage(page('from-a'))
  setPage(page('from-a', 'pending'))
  await vi.advanceTimersByTimeAsync(600)
  openWebFuzzerProject('project-b')
  reject(new Error('late failure'))
  await vi.advanceTimersByTimeAsync(1)
  await api.saveFuzzerCache.flush()
  expect(write).toHaveBeenCalledTimes(1)
  setPage(page('from-b'))
  await api.saveFuzzerCache.flush()
  expect(saved().map((n) => n.id)).toEqual(['from-b'])
  expect(write.mock.calls.at(-1)![2]).toBe('project-b')
})

it('propagates a failed save to the project switch and retries only in the original session', async () => {
  write.mockRejectedValue(new Error('offline'))
  setPage(page('draft'))
  await vi.advanceTimersByTimeAsync(600)
  await expect(api.flushWebFuzzerBeforeProjectSwitch()).rejects.toThrow('offline')
  write.mockResolvedValue(undefined)
  await api.flushWebFuzzerBeforeProjectSwitch()
  expect(write.mock.calls.map((args) => args[2])).toEqual(['project', 'project', 'project'])
  expect(saved()[0].id).toBe('draft')
})

it('falls back to legacy writes without project metadata when older engines omit project identity', async () => {
  const { openWebFuzzerProject } = await import('../webFuzzerProject')
  openWebFuzzerProject(async () => '')
  setPage(page('legacy-draft'))
  await vi.advanceTimersByTimeAsync(600)
  await api.flushWebFuzzerBeforeProjectSwitch()
  expect(write).toHaveBeenCalledWith(FuzzerRemoteGV.FuzzerCache, expect.stringContaining('legacy-draft'), undefined)
})

it('binds an initially empty identity once for both workspace writers', async () => {
  const { openWebFuzzerProject } = await import('../webFuzzerProject')
  const project = openWebFuzzerProject(async () => '')
  expect(await project.identity).toBe('')
  expect(await project.confirmIdentity('project-a')).toBe(true)
  expect(await project.confirmIdentity('project-b')).toBe(false)
  expect(await project.identity).toBe('project-a')
  await project.tabs.enqueue('tabs')
  await project.sequence.enqueue('sequence')
  expect(write.mock.calls).toEqual([
    [FuzzerRemoteGV.FuzzerCache, 'tabs', 'project-a'],
    [FuzzerRemoteGV.FuzzerSequenceCache, 'sequence', 'project-a'],
  ])
})

it('retries resolving project identity after a transient initial failure', async () => {
  const { openWebFuzzerProject } = await import('../webFuzzerProject')
  const loadIdentity = vi
    .fn<() => Promise<string>>()
    .mockRejectedValueOnce(new Error('transient'))
    .mockResolvedValue('project-ok')
  openWebFuzzerProject(loadIdentity)
  setPage(page('retry-draft'))
  await vi.advanceTimersByTimeAsync(600)
  expect(write).not.toHaveBeenCalled()
  await api.flushWebFuzzerBeforeProjectSwitch()
  expect(loadIdentity).toHaveBeenCalledTimes(2)
  expect(write).toHaveBeenCalledWith(FuzzerRemoteGV.FuzzerCache, expect.stringContaining('retry-draft'), 'project-ok')
})

it('blocks every HTTPFuzzer page store mutation while a workspace handoff is busy and leaves other routes writable', async () => {
  const { createWorkspaceHandoff, workspacePhase } = await import('../webFuzzerHandoff')
  setPage(page('a'))
  const before = JSON.stringify(api.usePageInfo.getState().pages.get(YakitRoute.HTTPFuzzer))
  let release!: () => void
  const session = createWorkspaceHandoff({
    initialize: () =>
      new Promise<void>((resolve) => {
        release = resolve
      }),
    flush: async () => {},
    read: async () => ({ projectId: 'project', workspaceRevision: 'project/2', cache: '[]', sequence: '[]' }),
    apply: vi.fn(),
    reply: vi.fn(async () => {}),
    report: vi.fn(),
  })
  try {
    const ready = session.receive({ phase: 'prepare', operationId: 'one', projectId: 'project' })
    expect(workspacePhase()).toBe('preparing')
    const state = api.usePageInfo.getState()
    const node = page('a').pageList[0]
    state.setPagesData(YakitRoute.HTTPFuzzer, page('stale'))
    state.setPageNodeInfoByPageGroupId(YakitRoute.HTTPFuzzer, '0', [node])
    state.addPagesDataCache(YakitRoute.HTTPFuzzer, node)
    state.updatePagesDataCacheById(YakitRoute.HTTPFuzzer, { ...node, pageName: 'changed' })
    state.removePagesDataCacheById(YakitRoute.HTTPFuzzer, 'a')
    state.removePagesDataCacheByGroupId(YakitRoute.HTTPFuzzer, '0')
    state.clearDataByRoute(YakitRoute.HTTPFuzzer)
    state.updateGroupExpandOrRetract(YakitRoute.HTTPFuzzer, true)
    expect(JSON.stringify(api.usePageInfo.getState().pages.get(YakitRoute.HTTPFuzzer))).toBe(before)

    // 锁只作用于 HTTPFuzzer，其他路由仍可正常写入。
    const otherPage = { ...page('other'), routeKey: YakitRoute.AI_Agent }
    state.setPagesData(YakitRoute.AI_Agent, otherPage)
    expect(api.usePageInfo.getState().pages.get(YakitRoute.AI_Agent)).toBe(otherPage)

    release()
    await ready
    expect(workspacePhase()).toBe('locked')
    await session.receive({ phase: 'abort', operationId: 'one', projectId: 'project' })
    expect(workspacePhase()).toBe('idle')
    state.setPagesData(YakitRoute.HTTPFuzzer, page('a', 'b'))
    expect(api.usePageInfo.getState().queryPagesDataById(YakitRoute.HTTPFuzzer, 'b')).toBeDefined()
  } finally {
    session.dispose()
  }
})
