import { describe, expect, it, vi } from 'vitest'
import {
  applyFilterURL,
  buildAISelectedHTTPFlowQuery,
  buildHTTPFlowDeleteAllQuery,
  buildHTTPFlowProjectKey,
  buildHTTPFlowColorTags,
  buildHTTPFlowTableAdvancedQuery,
  buildLegacyHTTPFlowTableFilterConfig,
  buildRuleSummaryList,
  filterHTTPFlowsByFavoriteAndTags,
  findHTTPFlowSelectionIndex,
  getClassNameData,
  groupHTTPFlowFieldTags,
  hasActiveHTTPFlowTableFilterConfig,
  isHTTPFlowTableActive,
  mergeRuleSummaryItems,
  normalizeHTTPFlowTotal,
  patchHTTPFlowTags,
  parseMITMLogResetSignal,
  safeParseHTTPFlowTableCache,
  shouldClearMITMResetBoundary,
  selectHTTPFlowTableResizeAction,
  splitHTTPFlowTableShieldData,
  uniqStrings,
  mergeIncludeIds,
  parseIncludeIds,
  resolveMitmViewAttachNotice,
  shouldClearHistorySearchInput,
  shouldCloseViewAttach,
  shouldIgnoreEmptyKeywordIdSearch,
  shouldNotifySameViewAttach,
  withIncludeId,
  resolveHTTPFlowTableBatchSelection,
  shouldRefreshOnDeleteUpdate,
} from '@/components/HTTPFlowTable/HTTPFlowTable.utils'
import { HTTP_FLOW_FAVORITE_TAG, type HTTPFlow } from '@/components/HTTPFlowTable/HTTPFlowTable.constants'
import { updateSelectedResourceIds } from '@/components/useResourceSelection'

describe('AI HTTP flow selection', () => {
  it('queries selected IDs across runtime scopes while retaining the table filters', () => {
    expect(
      buildAISelectedHTTPFlowQuery(
        { RuntimeId: 'one', RuntimeIDs: ['two'], SourceType: 'mitm', IncludeId: [3, 8], Keyword: 'text' },
        ['3', '7', '3'],
      ),
    ).toEqual({ IncludeId: ['3'], Keyword: 'text' })
  })

  it('keeps distinct int64 IDs and intersects with the exact ID filter', () => {
    const ids = ['9007199254740992', '9007199254740993']
    expect(buildAISelectedHTTPFlowQuery({}, [...ids, ids[0]])).toEqual({ IncludeId: ids })
    const filter = withIncludeId({}, parseIncludeIds('9007199254740993'))
    expect(buildAISelectedHTTPFlowQuery(filter, ids)).toEqual({ IncludeId: [ids[1]] })
    expect(buildAISelectedHTTPFlowQuery(filter, [ids[0]])).toBeUndefined()
    expect(buildAISelectedHTTPFlowQuery({ IncludeId: [Number(ids[1])] }, ids)).toBeUndefined()
  })

  it('does not produce an unrestricted query for an empty selection or intersection', () => {
    expect(buildAISelectedHTTPFlowQuery({ RuntimeId: 'one' }, [])).toBeUndefined()
    expect(buildAISelectedHTTPFlowQuery({ IncludeId: [3] }, ['7'])).toBeUndefined()
  })

  it('updates loaded rows while retaining selections from other result sets', () => {
    const selected = ['1', '2']
    const added = updateSelectedResourceIds(selected, ['2', '3'], true)
    expect(added).toEqual(['1', '2', '3'])
    expect(updateSelectedResourceIds(added, ['2', '3'], false)).toEqual(['1'])
    expect(updateSelectedResourceIds(selected, ['3'], false)).toBe(selected)
  })
})

describe('resolveHTTPFlowTableBatchSelection', () => {
  const makeFlow = (id: number): HTTPFlow => ({ Id: id }) as HTTPFlow

  it('returns selected rows for normal multi-select', () => {
    const rows = [makeFlow(1), makeFlow(2)]
    expect(
      resolveHTTPFlowTableBatchSelection({
        selectedRowKeys: ['1', '2'],
        selectedRows: rows,
        isAllSelect: false,
        total: 2,
      }),
    ).toEqual({ ok: true, rows, ids: ['1', '2'] })
  })

  it('all-select only checks total limit and returns current selection', () => {
    const rows = [makeFlow(1)]
    expect(
      resolveHTTPFlowTableBatchSelection({
        selectedRowKeys: ['1'],
        selectedRows: rows,
        isAllSelect: true,
        total: 3,
      }),
    ).toEqual({ ok: true, rows, ids: ['1'] })
  })

  it('rejects when all-select total exceeds max rows', () => {
    expect(
      resolveHTTPFlowTableBatchSelection({
        selectedRowKeys: ['1'],
        selectedRows: [makeFlow(1)],
        isAllSelect: true,
        total: 201,
      }),
    ).toEqual({ ok: false, reason: 'max_exceeded' })
  })

  it('rejects when multi-select count exceeds max rows', () => {
    expect(
      resolveHTTPFlowTableBatchSelection({
        selectedRowKeys: Array.from({ length: 201 }, (_, i) => `${i}`),
        selectedRows: [],
        isAllSelect: false,
        total: 201,
      }),
    ).toEqual({ ok: false, reason: 'max_exceeded' })
  })

  it('all-select with single row still returns selected rows', () => {
    const rows = [makeFlow(1)]
    expect(
      resolveHTTPFlowTableBatchSelection({
        selectedRowKeys: ['1'],
        selectedRows: rows,
        isAllSelect: true,
        total: 1,
      }),
    ).toEqual({ ok: true, rows, ids: ['1'] })
  })

  it('respects custom maxRows limit', () => {
    expect(
      resolveHTTPFlowTableBatchSelection({
        selectedRowKeys: ['1', '2', '3'],
        selectedRows: [makeFlow(1), makeFlow(2), makeFlow(3)],
        isAllSelect: false,
        total: 3,
        maxRows: 2,
      }),
    ).toEqual({ ok: false, reason: 'max_exceeded' })
  })
})

describe('shouldClearHistorySearchInput', () => {
  it('clears the input only when switching between ID and another search type', () => {
    expect(shouldClearHistorySearchInput('all', 'id')).toBe(true)
    expect(shouldClearHistorySearchInput('id', 'request')).toBe(true)
    expect(shouldClearHistorySearchInput('id', 'response')).toBe(true)
    expect(shouldClearHistorySearchInput('request', 'id')).toBe(true)
  })

  it('keeps the shared text when switching among keyword, request and response', () => {
    expect(shouldClearHistorySearchInput('all', 'request')).toBe(false)
    expect(shouldClearHistorySearchInput('request', 'response')).toBe(false)
    expect(shouldClearHistorySearchInput('response', 'all')).toBe(false)
    expect(shouldClearHistorySearchInput('id', 'id')).toBe(false)
  })
})

describe('withIncludeId', () => {
  it('writes ids and deletes the field when the list is empty', () => {
    expect(withIncludeId({ Keyword: 'login', IncludeId: [1] }, ['2', '3'])).toEqual({
      Keyword: 'login',
      IncludeId: ['2', '3'],
    })
    expect(withIncludeId({ Keyword: 'login', IncludeId: [1] }, [])).toEqual({
      Keyword: 'login',
      IncludeId: undefined,
    })
  })
})

describe('view attach search transitions', () => {
  it('closes the nearby tag only when sequence ids take over the filter', () => {
    expect(shouldCloseViewAttach(2, 8)).toBe(true)
    expect(shouldCloseViewAttach(0, 8)).toBe(false)
    expect(shouldCloseViewAttach(2, 0)).toBe(false)
  })

  it('keeps the nearby range when an empty ID search has no keyword ids', () => {
    expect(shouldIgnoreEmptyKeywordIdSearch('', '', 12)).toBe(true)
    expect(shouldIgnoreEmptyKeywordIdSearch('abc', '', 12)).toBe(true)
    expect(shouldIgnoreEmptyKeywordIdSearch('5', '', 12)).toBe(false)
    expect(shouldIgnoreEmptyKeywordIdSearch('', '5', 12)).toBe(false)
    expect(shouldIgnoreEmptyKeywordIdSearch('', '', 0)).toBe(false)
  })

  it('notifies MITM again only when opening the same nearby packet', () => {
    expect(shouldNotifySameViewAttach(8, 8)).toBe(true)
    expect(shouldNotifySameViewAttach(0, 8)).toBe(false)
    expect(shouldNotifySameViewAttach(8, 9)).toBe(false)
  })

  it('clears the MITM header search only when nearby view opens', () => {
    expect(resolveMitmViewAttachNotice(12)).toEqual({ viewAttachId: 12, clearSearch: true })
    expect(resolveMitmViewAttachNotice(0)).toEqual({ viewAttachId: 0, clearSearch: false })
    expect(resolveMitmViewAttachNotice('')).toEqual({ viewAttachId: 0, clearSearch: false })
  })
})

describe('mergeIncludeIds', () => {
  it('unions column ids and keyword ids and keeps the first occurrence', () => {
    expect(mergeIncludeIds(['1', '2'], ['2', '3'])).toEqual(['1', '2', '3'])
    expect(mergeIncludeIds(['4'], [])).toEqual(['4'])
    expect(mergeIncludeIds([], ['5', '5'])).toEqual(['5'])
    expect(mergeIncludeIds()).toEqual([])
  })
})

describe('parseIncludeIds', () => {
  it('parses single and comma-separated decimal IDs as strings', () => {
    expect(parseIncludeIds('12')).toEqual(['12'])
    expect(parseIncludeIds('1,2,10')).toEqual(['1', '2', '10'])
    expect(parseIncludeIds('0')).toEqual(['0'])
  })

  it('drops empty segments, non-integers, negatives and duplicates', () => {
    expect(parseIncludeIds('')).toEqual([])
    expect(parseIncludeIds('1,,2,abc,-3,1.5,2')).toEqual(['1', '2'])
  })

  it('normalizes leading zeros and rejects non-decimal or out-of-range values', () => {
    expect(parseIncludeIds(' 0007,7,000,0x10,1e2,9223372036854775807,9223372036854775808')).toEqual([
      '7',
      '0',
      '9223372036854775807',
    ])
  })
})

describe('normalizeHTTPFlowTotal', () => {
  it('normalizes proto-loader int64 strings before they enter numeric table state', () => {
    expect(normalizeHTTPFlowTotal('6085')).toBe(6085)
    expect(normalizeHTTPFlowTotal(6170)).toBe(6170)
  })

  it('rejects malformed or unsafe totals instead of displaying a concatenated value', () => {
    expect(normalizeHTTPFlowTotal('60858546822155656571112106457874364745564464544564545446568565564678855764')).toBe(0)
    expect(normalizeHTTPFlowTotal('invalid')).toBe(0)
    expect(normalizeHTTPFlowTotal(-1)).toBe(0)
  })
})

describe('groupHTTPFlowFieldTags', () => {
  it('hides zero-count system tags from filters while retaining their classification', () => {
    expect(
      groupHTTPFlowFieldTags([
        { Value: '[手动劫持]', Total: 0, Builtin: true },
        { Value: '[重发]', Total: 2, Builtin: true },
        { Value: 'custom', Total: 1, Builtin: false },
        { Value: 'unused-custom', Total: 0, Builtin: false },
      ]),
    ).toEqual({
      customTags: [{ label: 'custom', value: 'custom' }],
      visibleBuiltinTags: [{ label: '[重发]', value: '[重发]' }],
      allBuiltinTags: [
        { label: '[手动劫持]', value: '[手动劫持]' },
        { label: '[重发]', value: '[重发]' },
      ],
    })
  })

  it('does not expose the internal favorite marker as a user filter', () => {
    expect(groupHTTPFlowFieldTags([{ Value: HTTP_FLOW_FAVORITE_TAG, Total: 1, Builtin: false }])).toEqual({
      customTags: [],
      visibleBuiltinTags: [],
      allBuiltinTags: [],
    })
  })
})

describe('parseMITMLogResetSignal', () => {
  it('decodes the reset boundary envelope', () => {
    expect(parseMITMLogResetSignal('{"version":"v2","resetAtUnixSeconds":123}')).toEqual({
      version: 'v2',
      resetAtUnixSeconds: 123,
    })
  })

  it('accepts the legacy version-only event', () => {
    expect(parseMITMLogResetSignal('v2')).toEqual({ version: 'v2' })
  })
})

describe('MITM reset project boundary', () => {
  it('treats a destructive database generation change as a new ID namespace', () => {
    const oldProject = buildHTTPFlowProjectKey('project-a', 7)
    const recreatedProject = buildHTTPFlowProjectKey('project-a', 8)

    expect(shouldClearMITMResetBoundary(6512, oldProject, recreatedProject)).toBe(true)
    expect(shouldClearMITMResetBoundary(6512, oldProject, oldProject)).toBe(false)
  })

  it('does not guess when backend project identity is unavailable', () => {
    expect(buildHTTPFlowProjectKey('project-a', 0)).toBe('')
    expect(shouldClearMITMResetBoundary(6512, '', 'project-a:8')).toBe(false)
  })
})

describe('HTTP flow table layout bootstrap', () => {
  it('bootstraps when the first usable height arrives', () => {
    expect(selectHTTPFlowTableResizeAction(undefined, 640, true, true)).toBe('bootstrap')
    expect(selectHTTPFlowTableResizeAction(0, 640, false, true)).toBe('bootstrap')
  })

  it('does not bootstrap a hidden table', () => {
    expect(selectHTTPFlowTableResizeAction(undefined, 640, true, false)).toBe('none')
  })

  it('reconciles instead of resetting after the packet detail is collapsed', () => {
    expect(selectHTTPFlowTableResizeAction(640, 720, true, true)).toBe('reconcile')
    expect(selectHTTPFlowTableResizeAction(640, 720, false, true)).toBe('none')
    expect(selectHTTPFlowTableResizeAction(640, 600, true, true)).toBe('none')
  })
})

describe('getClassNameData', () => {
  it('preserves the array and row identity when the derived color class is unchanged', () => {
    const row = { Id: 1, Tags: '' } as HTTPFlow
    const rows = [row]

    expect(getClassNameData(rows)).toBe(rows)
    expect(getClassNameData(rows)[0]).toBe(row)
  })

  it('copies only rows whose derived color class changed', () => {
    const unchanged = { Id: 1, Tags: '' } as HTTPFlow
    const changed = { Id: 2, Tags: 'YAKIT_COLOR_RED' } as HTTPFlow
    const rows = [unchanged, changed]
    const result = getClassNameData(rows)

    expect(result).not.toBe(rows)
    expect(result[0]).toBe(unchanged)
    expect(result[1]).not.toBe(changed)
    expect(result[1].cellClassName).toBe('table-cell-bg-red')
  })
})

describe('HTTP flow color tags', () => {
  it('replaces an existing color case-insensitively and preserves ordinary tags', () => {
    expect(buildHTTPFlowColorTags('manual|yakit_color_red|important', 'blue')).toEqual([
      'manual',
      'important',
      'YAKIT_COLOR_BLUE',
    ])
  })

  it('removes only color tags', () => {
    expect(buildHTTPFlowColorTags('manual|YAKIT_COLOR_GREEN|important')).toEqual(['manual', 'important'])
  })

  it('patches by database ID without changing rows that share an empty hash', () => {
    const first = { Id: 1, Hash: '', Tags: '' } as HTTPFlow
    const second = { Id: 2, Hash: '', Tags: '' } as HTTPFlow
    const rows = [first, second]
    const result = patchHTTPFlowTags(rows, [{ Id: 2, Hash: '', Tags: 'YAKIT_COLOR_RED' }])

    expect(result).not.toBe(rows)
    expect(result[0]).toBe(first)
    expect(result[1]).toEqual({
      ...second,
      Tags: 'YAKIT_COLOR_RED',
      cellClassName: 'table-cell-bg-red',
    })
  })

  it('clears the derived row class when a color is removed', () => {
    const result = patchHTTPFlowTags(
      [{ Id: 1, Tags: 'manual|YAKIT_COLOR_RED', cellClassName: 'table-cell-bg-red' } as HTTPFlow],
      [{ Id: 1, Tags: 'manual' }],
    )

    expect(result[0].Tags).toBe('manual')
    expect(result[0].cellClassName).toBeUndefined()
  })
})

describe('HTTP flow current-row reconciliation', () => {
  it('restores the selected row by stable ID and hash after a visibility refresh', () => {
    const selected = { Id: 7, Hash: 'same-flow' } as HTTPFlow
    const rows = [
      { Id: 8, Hash: 'newer' },
      { Id: 7, Hash: 'same-flow' },
    ] as HTTPFlow[]

    expect(findHTTPFlowSelectionIndex(rows, selected)).toBe(1)
  })

  it('rejects an ID collision from a different project', () => {
    const selected = { Id: 7, Hash: 'old-project' } as HTTPFlow
    const rows = [{ Id: 7, Hash: 'new-project' }] as HTTPFlow[]

    expect(findHTTPFlowSelectionIndex(rows, selected)).toBe(-1)
  })
})

describe('filterHTTPFlowsByFavoriteAndTags', () => {
  it('preserves the input array when no client-side filter is active', () => {
    const rows = [{ Id: 1 }] as HTTPFlow[]

    expect(filterHTTPFlowsByFavoriteAndTags(rows, [], false)).toBe(rows)
  })
})

const defaultFilterConfig: Parameters<typeof hasActiveHTTPFlowTableFilterConfig>[0] = {
  filterMode: 'shield',
  shield: {
    hostName: [] as string[],
    urlPath: [] as string[],
    fileSuffix: [] as string[],
    searchContentType: [] as string[],
    excludeKeywords: [] as string[],
    statusCode: '',
  },
  show: {
    hostName: [] as string[],
    urlPath: [] as string[],
    fileSuffix: [] as string[],
    searchContentType: [] as string[],
  },
}

describe('safeParseHTTPFlowTableCache', () => {
  it('parses valid json values', () => {
    expect(safeParseHTTPFlowTableCache('{"a":1}')).toEqual({ a: 1 })
  })

  it('returns undefined for invalid json values', () => {
    expect(safeParseHTTPFlowTableCache('{bad json')).toBeUndefined()
  })
})

describe('buildLegacyHTTPFlowTableFilterConfig', () => {
  it('builds a shield config from legacy cache values', () => {
    expect(
      buildLegacyHTTPFlowTableFilterConfig(defaultFilterConfig, {
        filterMode: 'shield',
        hostName: '["example.com"]',
        urlPath: '["/api"]',
        fileSuffix: '["js"]',
        searchContentType: 'html,json',
        excludeKeywords: '["token"]',
        statusCode: '404',
      }),
    ).toEqual({
      filterMode: 'shield',
      shield: {
        hostName: ['example.com'],
        urlPath: ['/api'],
        fileSuffix: ['js'],
        searchContentType: ['html', 'json'],
        excludeKeywords: ['token'],
        statusCode: '404',
      },
      show: defaultFilterConfig.show,
    })
  })

  it('builds a show config from legacy cache values', () => {
    expect(
      buildLegacyHTTPFlowTableFilterConfig(defaultFilterConfig, {
        filterMode: 'show',
        hostName: '["example.com"]',
        urlPath: '["/api"]',
        fileSuffix: '["js"]',
        searchContentType: 'html,json',
      }),
    ).toEqual({
      filterMode: 'show',
      shield: defaultFilterConfig.shield,
      show: {
        hostName: ['example.com'],
        urlPath: ['/api'],
        fileSuffix: ['js'],
        searchContentType: ['html', 'json'],
      },
    })
  })
})

describe('buildHTTPFlowTableAdvancedQuery', () => {
  it('maps the filter config and merges shield hosts without duplicates', () => {
    const filterConfig = {
      ...defaultFilterConfig,
      shield: {
        ...defaultFilterConfig.shield,
        hostName: ['shield-host'],
        searchContentType: ['html'],
        excludeKeywords: ['token'],
        statusCode: '500',
      },
      show: {
        ...defaultFilterConfig.show,
        hostName: ['show-host'],
        urlPath: ['/api'],
        fileSuffix: ['js'],
        searchContentType: ['json'],
      },
    }

    expect(buildHTTPFlowTableAdvancedQuery(filterConfig, ['shield-host', 'other-host'])).toEqual({
      SearchContentType: 'json',
      ExcludeContentType: ['html'],
      HostnameFilter: ['show-host'],
      ExcludeInUrl: ['shield-host', 'other-host'],
      IncludePath: ['/api'],
      ExcludePath: [],
      IncludeSuffix: ['js'],
      ExcludeSuffix: [],
      ExcludeKeywords: ['token'],
      ExcludeStatusCode: '500',
    })
  })
})

describe('hasActiveHTTPFlowTableFilterConfig', () => {
  it('returns false for the default config', () => {
    expect(hasActiveHTTPFlowTableFilterConfig(defaultFilterConfig)).toBe(false)
  })

  it('returns true when any field becomes active', () => {
    expect(
      hasActiveHTTPFlowTableFilterConfig({
        ...defaultFilterConfig,
        show: {
          ...defaultFilterConfig.show,
          hostName: ['example.com'],
        },
      }),
    ).toBe(true)
  })
})

describe('splitHTTPFlowTableShieldData', () => {
  it('splits mixed shield items into ids and hosts', () => {
    expect(splitHTTPFlowTableShieldData(['example.com', 10, 'test.local', 20])).toEqual({
      shieldIds: [10, 20],
      shieldHosts: ['example.com', 'test.local'],
    })
  })

  it('returns empty groups for empty input', () => {
    expect(splitHTTPFlowTableShieldData([])).toEqual({
      shieldIds: [],
      shieldHosts: [],
    })
  })
})

describe('shared rule-data helpers remain exported from the unified utils file', () => {
  it('deduplicates strings', () => {
    expect(uniqStrings(['a', 'a', 'b'])).toEqual(['a', 'b'])
  })

  it('merges rule summary items by RowKey', () => {
    const prev = buildRuleSummaryList([
      {
        RuleVerbose: 'rule-A',
        DisplayData: 'v1',
        HitCount: 1,
        LatestUpdatedAt: 0,
        SampleTraceIds: ['t1'],
      },
    ])
    const next = buildRuleSummaryList([
      {
        RuleVerbose: 'rule-A',
        DisplayData: 'v1',
        HitCount: 3,
        LatestUpdatedAt: 0,
        SampleTraceIds: ['t2'],
      },
    ])

    expect(mergeRuleSummaryItems(prev, next)[0].TraceCount).toBe(3)
  })
})

describe('shouldRefreshOnDeleteUpdate', () => {
  it('returns false when source page is missing', () => {
    expect(shouldRefreshOnDeleteUpdate(undefined, 'h1', 'History', 'h2')).toBe(false)
  })

  it('returns false when current page is missing', () => {
    expect(shouldRefreshOnDeleteUpdate('History', 'h1', undefined, 'h2')).toBe(false)
  })

  it('returns true when source and current page types differ', () => {
    expect(shouldRefreshOnDeleteUpdate('MITM', 'h1', 'History', 'h2')).toBe(true)
    expect(shouldRefreshOnDeleteUpdate('History', undefined, 'MITM', undefined)).toBe(true)
  })

  it('returns false when same page type but neither side has a historyId', () => {
    expect(shouldRefreshOnDeleteUpdate('History', undefined, 'History', undefined)).toBe(false)
    expect(shouldRefreshOnDeleteUpdate('History', 'h1', 'History', undefined)).toBe(false)
    expect(shouldRefreshOnDeleteUpdate('History', undefined, 'History', 'h2')).toBe(false)
  })

  it('returns false when same page type and same historyId (same instance)', () => {
    expect(shouldRefreshOnDeleteUpdate('History', 'h1', 'History', 'h1')).toBe(false)
  })

  it('returns true when same page type but different historyId (different instance)', () => {
    expect(shouldRefreshOnDeleteUpdate('History', 'h1', 'History', 'h2')).toBe(true)
    expect(shouldRefreshOnDeleteUpdate('MITM', 'm-a', 'MITM', 'm-b')).toBe(true)
  })
})

describe('buildHTTPFlowDeleteAllQuery', () => {
  it('clears explicit ids so all-select delete follows the filter instead of selected rows', () => {
    expect(buildHTTPFlowDeleteAllQuery({ Id: [1, 2, 3] })).toEqual({ Id: [] })
  })

  it('keeps other delete conditions untouched while clearing ids', () => {
    expect(buildHTTPFlowDeleteAllQuery({ URLPrefix: 'https://example.com', Id: [1, 2] })).toEqual({
      URLPrefix: 'https://example.com',
      Id: [],
    })
  })

  it('does not mutate the original query', () => {
    const query = { Id: [1, 2], URLPrefix: 'a' }
    buildHTTPFlowDeleteAllQuery(query)
    expect(query).toEqual({ Id: [1, 2], URLPrefix: 'a' })
  })
})

describe('applyFilterURL', () => {
  it.each(['https://example.com/api/user', 'https://example.com/api/user?_=123'])(
    'removes history and appends excludeUri with the chosen URL %s',
    (filterUrl) => {
      const onRemoveHttpHistory = vi.fn()
      const appendMITMFilterItem = vi.fn()
      applyFilterURL(filterUrl, 'empty tip', { onRemoveHttpHistory, appendMITMFilterItem })
      expect(onRemoveHttpHistory.mock.calls).toEqual([[{ URLPrefix: filterUrl }]])
      expect(appendMITMFilterItem.mock.calls).toEqual([['excludeUri', filterUrl, 'empty tip']])
    },
  )

  it('skips history removal for an empty URL but still reports the empty tip', () => {
    const onRemoveHttpHistory = vi.fn()
    const appendMITMFilterItem = vi.fn()
    applyFilterURL('', 'empty tip', { onRemoveHttpHistory, appendMITMFilterItem })
    expect(onRemoveHttpHistory).not.toHaveBeenCalled()
    expect(appendMITMFilterItem.mock.calls).toEqual([['excludeUri', '', 'empty tip']])
  })
})
