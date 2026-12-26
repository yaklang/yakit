import type React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HTTPHistoryAnalysisPageInfo } from '@/store/pageInfo'
import { HTTPHistoryAnalysis } from '../HTTPHistoryAnalysis'

vi.hoisted(() => {
  Object.defineProperty(window, 'require', {
    configurable: true,
    value: () => ({ ipcRenderer: { invoke: vi.fn(async () => ({})) } }),
  })
})

vi.mock('@/i18n/useI18nNamespaces', () => {
  const t = (key: string) => key
  return {
    useI18nNamespaces: () => ({ t, i18n: {}, i18nRefresh: 0 }),
  }
})

vi.mock('@/components/yakitUI/YakitResizeBox/YakitResizeBox', () => ({
  YakitResizeBox: ({ firstNode }: { firstNode: React.ReactNode }) => <div>{firstNode}</div>,
}))

vi.mock('@/pages/hTTPHistoryAnalysis/HTTPHistory/HTTPHistoryFilter', () => ({
  HTTPHistoryFilter: ({ runtimeId }: { runtimeId?: string[] }) => (
    <output data-testid="runtime-id">{(runtimeId || []).join(',')}</output>
  ),
}))

vi.mock('@/store/pageInfo', () => ({
  usePageInfo: (selector: (store: { queryPagesDataById: () => undefined }) => unknown) =>
    selector({ queryPagesDataById: () => undefined }),
}))

vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn(async () => ''),
  setRemoteValue: vi.fn(),
}))

vi.mock('@/enums/history', () => ({
  RemoteHistoryGV: {
    HTTPFlowAnalysisYakitResizeBox: 'HTTPFlowAnalysisYakitResizeBox',
    HistoryAnalysisHotPatchCodeSave: 'HistoryAnalysisHotPatchCodeSave',
  },
}))

vi.mock('@/utils/notification', () => ({
  yakitNotify: vi.fn(),
}))

vi.mock('@/utils/tool', () => ({
  JSONParseLog: (value: string) => JSON.parse(value),
}))

vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: () => null,
}))

vi.mock('@/components/yakitUI/YakitButton/EditorToolbarButton', () => ({
  BeautifyButton: () => null,
}))

vi.mock('@/components/yakitUI/YakitEditor/YakitEditor', () => ({
  YakitEditor: () => null,
}))

vi.mock('@/pages/fuzzer/hotPatchShared', () => ({
  AddHotCodeTemplate: () => null,
  HotCodeTemplate: () => null,
}))

vi.mock('@/components/yakitUI/YakitPopconfirm/YakitPopconfirm', () => ({
  YakitPopconfirm: () => null,
}))

vi.mock('@/defaultConstants/mitm', () => ({
  AnalyzeHotPatchTempDefault: [],
}))

vi.mock('@/store/mitmState', () => ({
  useStore: () => ({ mitmStatus: '' }),
}))

vi.mock('@/pages/plugins/operator/localPluginExecuteDetailHeard/LocalPluginExecuteDetailHeard', () => ({
  PluginExecuteProgress: () => null,
}))

vi.mock('@/pages/plugins/operator/horizontalScrollCard/HorizontalScrollCard', () => ({
  HorizontalScrollCard: () => null,
}))

vi.mock('@/components/TableVirtualResize/TableVirtualResize', () => ({
  TableVirtualResize: () => null,
}))

vi.mock('@/components/HTTPFlowTable/HTTPFlowTable', () => ({
  ImportExportProgress: () => null,
}))

vi.mock('@/hook/useHoldGRPCStream/useHoldGRPCStream', () => ({
  default: () => ({}),
}))

vi.mock('@/hook/useCompare/useCompare', () => ({
  useCampare: (value: unknown) => value,
}))

vi.mock('@/utils/openWebsite', () => ({
  minWinSendToChildWin: vi.fn(),
  openABSFileLocated: vi.fn(),
  openPacketNewWindow: vi.fn(),
}))

vi.mock('@/pages/fuzzer/components/HTTPFuzzerPageTable/HTTPFuzzerPageTable', () => ({
  parseStatusCodes: vi.fn(),
  sorterFunction: vi.fn(),
}))

vi.mock('@/components/baseConsole/openEngineConsole', () => ({
  emitOpenEngineConsole: vi.fn(),
}))

vi.mock('@/utils/getMainOperatorPageBodyContainer', () => ({
  getMainOperatorPageBodyContainer: () => document.body,
}))

vi.mock('@/components/yakitUI/YakitRadioButtons/YakitRadioButtons', () => ({
  YakitRadioButtons: () => null,
}))

vi.mock('@/components/yakitUI/YakitInputNumber/YakitInputNumber', () => ({
  YakitInputNumber: () => null,
}))

vi.mock('@/components/yakitUI/YakitSwitch/YakitSwitch', () => ({
  YakitSwitch: () => null,
}))

vi.mock('@/utils/editors', () => ({
  NewHTTPPacketEditor: () => null,
}))

vi.mock('@/utils/prettifyPacket', () => ({
  prettifyPacketCode: vi.fn(),
}))

vi.mock('@/utils/str', () => ({
  Uint8ArrayToString: vi.fn(),
}))

vi.mock('@/enums/yakitRoute', () => ({
  YakitRoute: { DB_HTTPHistoryAnalysis: 'db-http-request-analysis' },
}))

vi.mock('@/components/yakitUI/YakitMenu/showByRightContext', () => ({
  showByRightContext: vi.fn(),
}))

vi.mock('@/pages/fuzzer/MatcherAndExtractionCard/MatcherAndExtractionCard', () => ({
  ColorSelect: () => null,
  MatcherAndExtractionDrawer: () => null,
  MatcherItem: () => null,
}))

vi.mock('@/pages/fuzzer/MatcherAndExtractionCard/MatcherAndExtractionCardShared', () => ({
  onFilterEmptySubMatcher: vi.fn(),
}))

vi.mock('@/pages/fuzzer/MatcherAndExtractionCard/constants', () => ({
  filterModeOptions: [],
  matchersConditionOptions: [],
  matcherTypeList: [],
}))

vi.mock('@/components/yakitUI/YakitPopover/YakitPopover', () => ({
  YakitPopover: () => null,
}))

vi.mock('@/pages/fuzzer/HTTPFuzzerPage', () => ({
  getAction: () => null,
  ByteCountTag: () => null,
}))

vi.mock('@/components/yakitUI/YakitEditor/useSelectionByteCount', () => ({
  useSelectionByteCount: () => ({}),
}))

vi.mock('@/components/HTTPFlowDetail', () => ({
  HTTPFlowDetailMini: () => null,
}))

vi.mock('@/components/yakitUI/YakitEmpty/YakitEmpty', () => ({
  YakitEmpty: () => null,
}))

afterEach(cleanup)

const baseParams: HTTPHistoryAnalysisPageInfo = {
  webFuzzer: true,
  runtimeId: ['runtime-1'],
  sourceType: 'scan',
  verbose: 'sequence-analysis',
  pageId: 'fuzzer-page-1',
}

describe('HTTPHistoryAnalysis params 同步', () => {
  it('params 中 runtimeId 增长后同步传给 HTTPHistoryFilter', () => {
    const { rerender } = render(<HTTPHistoryAnalysis pageId="analysis-page-1" params={baseParams} closable={false} />)
    expect(screen.getByTestId('runtime-id')).toHaveTextContent('runtime-1')

    const nextParams = {
      ...baseParams,
      runtimeId: ['runtime-1', 'runtime-2'],
    }
    rerender(<HTTPHistoryAnalysis pageId="analysis-page-1" params={nextParams} closable={false} />)
    expect(screen.getByTestId('runtime-id')).toHaveTextContent('runtime-1,runtime-2')
  })
})
