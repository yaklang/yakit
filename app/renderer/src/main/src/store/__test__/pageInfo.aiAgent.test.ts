import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { YakitRoute } from '@/enums/yakitRoute'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { FuzzerRemoteGV } from '@/enums/fuzzer'
import type { PageNodeItemProps } from '../pageInfo'
import type * as PageInfoModule from '../pageInfo'
import type { AISession } from '@/pages/ai-agent/type/aiChat'

const kv = vi.hoisted(() => ({ set: vi.fn(), project: vi.fn() }))
const isMemfit = vi.hoisted(() => vi.fn(() => true))
vi.mock('@/utils/envfile', () => ({ isMemfit }))
const notifications = vi.hoisted(() => ({
  notify: vi.fn(),
  translate: vi.fn((key: string, options?: { error: string }) => `${key}: ${options?.error ?? ''}`),
}))
vi.mock('@/utils/kv', () => ({ setRemoteValue: kv.set, setRemoteProjectValue: kv.project }))
vi.mock('@/utils/notification', () => ({ yakitNotify: notifications.notify }))
vi.mock('@/utils/tool', () => ({ JSONParseLog: JSON.parse }))
vi.mock('@/i18n/i18n', () => ({ default: { getFixedT: () => notifications.translate } }))
vi.mock('@/defaultConstants/HTTPFuzzerPage', () => ({ defaultAdvancedConfigValue: {}, defaultPostTemplate: '' }))

const session: AISession = {
  Id: 'session-record',
  SessionID: 'session-one',
  Title: 'Conversation',
  question: 'Hello',
  CreatedAt: 1,
  UpdatedAt: 2,
  TitleInitialized: true,
  LastUsedAt: 2,
  Source: 'ai',
}
const node = (pageId: string): PageNodeItemProps => ({
  id: pageId,
  pageId,
  routeKey: YakitRoute.AI_Agent,
  pageName: pageId,
  pageGroupId: '0',
  sortFieId: 1,
  pageParamsInfo: { aiAgentPageInfo: { session } },
})

let api: typeof PageInfoModule
let unsubscribe: () => void
beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  sessionStorage.clear()
  isMemfit.mockReturnValue(true)
  notifications.notify.mockClear()
  notifications.translate.mockClear()
  kv.set.mockReset().mockResolvedValue(undefined)
  kv.project.mockReset().mockResolvedValue(undefined)
  api = await import('../pageInfo')
  unsubscribe = api.usePageInfo.subscribe((state) => state.pages.get(YakitRoute.AI_Agent), api.saveAIAgentCache)
})
afterEach(() => {
  unsubscribe?.()
  api.saveAIAgentCache.cancel()
  api.saveFuzzerCache.cancel()
  vi.useRealTimers()
})

const savedPages = (): PageNodeItemProps[] =>
  JSON.parse(kv.project.mock.calls.filter(([key]) => key === RemoteAIAgentGV.AIAgentTabs).at(-1)![1]).pageList

describe('AI pageInfo route persistence through existing actions', () => {
  it('skips stored AI pages outside Memfit while keeping live pages and other route caches', async () => {
    const store = api.usePageInfo.getState()
    store.addPagesDataCache(YakitRoute.AI_Agent, node('cached-ai'))
    store.addPagesDataCache(YakitRoute.Settings, { ...node('settings'), routeKey: YakitRoute.Settings })
    const previousCache = sessionStorage.getItem('page-info')!
    isMemfit.mockReturnValue(false)
    kv.project.mockClear()
    store.addPagesDataCache(YakitRoute.AI_Agent, node('local-ai'))
    await vi.advanceTimersByTimeAsync(500)
    expect(store.queryPagesDataById(YakitRoute.AI_Agent, 'local-ai')).toBeDefined()
    expect(kv.project).not.toHaveBeenCalled()
    expect(JSON.parse(sessionStorage.getItem('page-info')!).state.pages.map(([route]) => route)).toEqual([
      YakitRoute.Settings,
    ])

    sessionStorage.setItem('page-info', previousCache)
    await api.usePageInfo.persist.rehydrate()
    expect(store.queryPagesDataById(YakitRoute.AI_Agent, 'cached-ai')).toBeUndefined()
    expect(store.queryPagesDataById(YakitRoute.Settings, 'settings')).toBeDefined()
  })

  it('reports cache failures with the translated message and error details', async () => {
    kv.project.mockRejectedValueOnce(new Error('offline'))
    api.usePageInfo.getState().addPagesDataCache(YakitRoute.AI_Agent, node('ai-one'))
    await vi.advanceTimersByTimeAsync(0)

    expect(notifications.translate).toHaveBeenCalledExactlyOnceWith('pageInfo.aiAgentCacheFailed', {
      error: 'Error: offline',
    })
    expect(notifications.notify).toHaveBeenCalledExactlyOnceWith('error', 'pageInfo.aiAgentCacheFailed: Error: offline')
  })

  it('saves an added page to the project cache with its existing full session metadata', () => {
    const page = node('ai-one')
    const info = { session, defualtAIMentionCommandParams: [], forgeExec: { ruleContent: 'rule' } }
    page.pageParamsInfo.aiAgentPageInfo = info
    api.usePageInfo.getState().addPagesDataCache(YakitRoute.AI_Agent, page)

    expect(api.usePageInfo.getState().queryPagesDataById(YakitRoute.AI_Agent, page.pageId)).toEqual(page)
    expect(kv.project).toHaveBeenCalledExactlyOnceWith(
      RemoteAIAgentGV.AIAgentTabs,
      JSON.stringify({ version: 1, pageList: [page] }),
    )
    expect(savedPages()[0].pageParamsInfo.aiAgentPageInfo).toEqual(info)
    expect(kv.set).not.toHaveBeenCalled()
  })

  it('keeps a draft tab in memory and persists it only after the session connects', async () => {
    const store = api.usePageInfo.getState()
    const draft = {
      ...node('new-ai'),
      pageParamsInfo: { aiAgentPageInfo: { session: { ...session, isDraftSession: true } } },
    }
    store.addPagesDataCache(YakitRoute.AI_Agent, draft)
    await vi.advanceTimersByTimeAsync(500)

    expect(store.queryPagesDataById(YakitRoute.AI_Agent, draft.pageId)).toEqual(draft)
    expect(savedPages()).toEqual([])

    const connected = {
      ...draft,
      pageParamsInfo: { aiAgentPageInfo: { session: { ...session, isDraftSession: false } } },
    }
    store.updatePagesDataCacheById(YakitRoute.AI_Agent, connected)
    await vi.advanceTimersByTimeAsync(500)

    expect(savedPages()).toEqual([connected])
  })

  it('keeps the fixed welcome draft ID in memory only', () => {
    const page = node(YakitRoute.AI_Agent)
    page.pageParamsInfo.aiAgentPageInfo = { draftSessionId: 'welcome-draft', defualtAIMentionCommandParams: [] }
    const store = api.usePageInfo.getState()
    store.addPagesDataCache(YakitRoute.AI_Agent, page)
    expect(store.queryPagesDataById(YakitRoute.AI_Agent, page.pageId)?.pageParamsInfo.aiAgentPageInfo).toEqual(
      page.pageParamsInfo.aiAgentPageInfo,
    )
    expect(savedPages()[0].pageParamsInfo.aiAgentPageInfo).toEqual({ defualtAIMentionCommandParams: [] })
    const cached = JSON.parse(sessionStorage.getItem('page-info')!)
    expect(cached.state.pages[0][1].pageList[0].pageParamsInfo.aiAgentPageInfo).toEqual({
      defualtAIMentionCommandParams: [],
    })
  })

  it('debounces title changes for 500ms and saves the latest page and session title', async () => {
    const store = api.usePageInfo.getState()
    const page = node('ai-one')
    store.addPagesDataCache(YakitRoute.AI_Agent, page)
    for (const title of ['First title', 'Final title']) {
      store.updatePagesDataCacheById(YakitRoute.AI_Agent, {
        ...page,
        pageName: title,
        pageParamsInfo: { aiAgentPageInfo: { session: { ...session, Title: title } } },
      })
    }

    await vi.advanceTimersByTimeAsync(499)
    expect(kv.project).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(kv.project).toHaveBeenCalledTimes(2)
    expect(savedPages()[0].pageName).toBe('Final title')
    expect(savedPages()[0].pageParamsInfo.aiAgentPageInfo?.session).toEqual({ ...session, Title: 'Final title' })
  })

  it('saves an empty list after deleting the last page', async () => {
    const store = api.usePageInfo.getState()
    store.addPagesDataCache(YakitRoute.AI_Agent, node('ai-one'))
    store.removePagesDataCacheById(YakitRoute.AI_Agent, 'ai-one')
    await vi.advanceTimersByTimeAsync(500)

    expect(savedPages()).toEqual([])
  })

  it('saves only the retained tab when setPagesData closes other tabs', async () => {
    const store = api.usePageInfo.getState()
    store.addPagesDataCache(YakitRoute.AI_Agent, node('ai-one'))
    store.addPagesDataCache(YakitRoute.AI_Agent, node('ai-two'))
    const page = api.usePageInfo.getState().pages.get(YakitRoute.AI_Agent)!
    store.setPagesData(YakitRoute.AI_Agent, { ...page, pageList: [page.pageList[1]] })
    await vi.advanceTimersByTimeAsync(500)

    expect(savedPages().map((item) => item.pageId)).toEqual(['ai-two'])
  })

  it.each(['clearDataByRoute', 'clearAllData', 'clearOtherDataByRoute'] as const)(
    '%s also saves deletion through the route subscription',
    async (action) => {
      const store = api.usePageInfo.getState()
      store.addPagesDataCache(YakitRoute.AI_Agent, node('ai-one'))
      if (action === 'clearAllData') store.clearAllData()
      else store[action](action === 'clearDataByRoute' ? YakitRoute.AI_Agent : YakitRoute.HTTPFuzzer)
      await vi.advanceTimersByTimeAsync(500)

      expect(savedPages()).toEqual([])
    },
  )

  it.each([
    { retained: YakitRoute.HTTPFuzzer, expected: [YakitRoute.HTTPFuzzer] },
    { retained: [YakitRoute.HTTPFuzzer, YakitRoute.AI_Agent], expected: [YakitRoute.HTTPFuzzer, YakitRoute.AI_Agent] },
  ])('retains only the requested routes and their selected groups: $expected', ({ retained, expected }) => {
    const routes = [YakitRoute.AI_Agent, YakitRoute.HTTPFuzzer, YakitRoute.Settings]
    const pages = new Map(routes.map((route) => [route, { ...api.defPage, routeKey: route }]))
    api.usePageInfo.setState({
      pages,
      selectGroupId: new Map(routes.map((route) => [route, `group-${route}`])),
    })
    api.saveAIAgentCache.cancel()
    kv.project.mockClear()

    api.usePageInfo.getState().clearOtherDataByRoute(retained)

    const result = api.usePageInfo.getState()
    expect([...result.pages.keys()].sort()).toEqual([...expected].sort())
    expect([...result.selectGroupId.keys()].sort()).toEqual([...expected].sort())
    for (const route of expected) {
      expect(result.pages.get(route)).toBe(pages.get(route))
      expect(result.selectGroupId.get(route)).toBe(`group-${route}`)
    }
    if (Array.isArray(retained)) expect(kv.project).not.toHaveBeenCalled()
  })

  it('saves AI and Fuzzer independently without unrelated route changes writing either cache', async () => {
    const { openWebFuzzerProject, closeWebFuzzerProject } = await import('../webFuzzerProject')
    const project = openWebFuzzerProject('active-project')
    const stopFuzzer = api.usePageInfo.subscribe(
      (state) => state.pages.get(YakitRoute.HTTPFuzzer),
      (page) => api.saveFuzzerCache(page!),
    )
    try {
      const store = api.usePageInfo.getState()
      store.addPagesDataCache(YakitRoute.AI_Agent, node('ai-one'))
      store.addPagesDataCache(YakitRoute.HTTPFuzzer, {
        ...node('fuzzer-one'),
        routeKey: YakitRoute.HTTPFuzzer,
        pageParamsInfo: {},
      })
      expect(kv.set).not.toHaveBeenCalled()
      expect(kv.project).toHaveBeenCalledTimes(2)
      expect(kv.project.mock.lastCall![0]).toBe(FuzzerRemoteGV.FuzzerCache)
      expect(kv.project.mock.lastCall![2]).toBe('active-project')
      expect(JSON.parse(kv.project.mock.lastCall![1])).toEqual([expect.objectContaining({ id: 'fuzzer-one' })])

      store.addPagesDataCache(YakitRoute.Settings, { ...node('settings'), routeKey: YakitRoute.Settings })
      await vi.advanceTimersByTimeAsync(500)
      expect(kv.set).not.toHaveBeenCalled()
      expect(kv.project).toHaveBeenCalledTimes(2)
      expect(savedPages().map((item) => item.pageId)).toEqual(['ai-one'])
    } finally {
      stopFuzzer()
      closeWebFuzzerProject(project)
    }
  })
})
