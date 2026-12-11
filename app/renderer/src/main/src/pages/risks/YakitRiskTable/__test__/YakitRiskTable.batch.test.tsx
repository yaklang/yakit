import type React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QueryRisksRequest, QueryRisksResponse } from '../YakitRiskTableType'
import type { Risk } from '../../schema'
import { YakitRiskTable } from '../YakitRiskTable'
import { DISPOSAL_STATUS_OPTIONS } from '../constants'
import { buildBatchScopes } from '@/components/BatchScopeSelector/batchScope'

const rows: Risk[] = [
  { Id: 11, Hash: 'risk-11', IP: '127.0.0.1', Title: 'risk 11', RiskType: 'SQL注入', CreatedAt: 1 },
  { Id: 22, Hash: 'risk-22', IP: '127.0.0.2', Title: 'risk 22', RiskType: 'XSS', CreatedAt: 2 },
]

const mocks = vi.hoisted(() => ({
  enterprise: true,
  language: 'zh',
  batchSetRiskTags: vi.fn(),
  deleteRisk: vi.fn(),
  queryRisks: vi.fn(),
  showModal: vi.fn(),
  confirmModal: vi.fn(),
  destroyModal: vi.fn(),
  emit: vi.fn(),
  intervalCallbacks: [] as Array<() => void>,
  queryIncrement: vi.fn(),
  queryRiskTypes: vi.fn(),
  queryRiskTags: vi.fn(),
  uploadRisk: vi.fn(),
  notify: vi.fn(),
  sendToChild: vi.fn(),
  enpriTrace: true,
  loggedIn: true,
  token: 'token-1',
  project: {
    ProjectName: 'project-1',
    ExternalModule: 'module-1',
    ExternalProjectCode: 'code-1',
  } as any,
  rightMenu: undefined as any,
  columns: [] as any[],
  rowSelection: undefined as any,
  refreshRisks: undefined as (() => void) | undefined,
}))

vi.hoisted(() => {
  Object.defineProperty(window, 'require', {
    configurable: true,
    value: () => ({ ipcRenderer: { invoke: vi.fn(), on: vi.fn(), removeAllListeners: vi.fn() } }),
  })
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => ({ fillStyle: '', fillRect: vi.fn() }),
  })
})

vi.mock('lottie-web', () => ({ default: { loadAnimation: vi.fn(), destroy: vi.fn() } }))

vi.mock('ahooks', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDebounceEffect: vi.fn(),
  useDebounceFn: (fn: (...args: unknown[]) => unknown) => ({ run: fn }),
  useInViewport: () => [true],
  useInterval: (callback: () => void) => {
    mocks.intervalCallbacks.push(callback)
  },
}))

vi.mock('react-resize-detector', () => ({ default: () => null }))

vi.mock('antd', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  Badge: ({ children }: React.PropsWithChildren) => children,
  Divider: () => <span />,
  Tooltip: ({ children }: React.PropsWithChildren) => children,
}))

vi.mock('@yakit-libs/yakit-ui-icons/outline', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChevronDownOutlined: () => null,
  ChevronLeftOutlined: () => null,
  ChevronRightOutlined: () => null,
  ClockOutlined: () => null,
  EyeOutlined: () => null,
  OpenOutlined: () => null,
  PlayOutlined: () => null,
  RefreshOutlined: () => null,
  SearchOutlined: () => null,
  TerminalOutlined: () => null,
  TrashOutlined: () => null,
  UploadOutlined: () => null,
}))

vi.mock('@yakit-libs/yakit-ui-icons/colorful', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  CriticalRiskColorful: () => null,
  DefaultRiskColorful: () => null,
  FingerprintInfoRiskColorful: () => null,
  HighRiskColorful: () => null,
  LowRiskColorful: () => null,
  MediumRiskColorful: () => null,
}))

vi.mock('@/components/TableVirtualResize/TableVirtualResize', () => ({
  TableVirtualResize: ({ renderTitle, rowSelection, data, pagination, columns, onChange, onRowContextMenu }) => {
    mocks.columns = columns
    mocks.rowSelection = rowSelection
    return (
      <div>
        {renderTitle}
        <span data-testid="loaded-count">{data.length}</span>
        <span data-testid="table-total">{pagination.total}</span>
        <button type="button" onClick={() => onChange(1, 20, undefined, { SeverityList: ['none'] })}>
          filter-none
        </button>
        <button type="button" onClick={() => onChange(1, 20, undefined, { TagList: ['自定义状态', '历史标签'] })}>
          filter-custom-status
        </button>
        <button type="button" onClick={() => pagination.onChange(1)}>
          load-table
        </button>
        <button
          type="button"
          disabled={data.length >= pagination.total}
          onClick={() => pagination.onChange(pagination.page + 1)}
        >
          load-next-page
        </button>
        <button type="button" onClick={() => rowSelection.onChangeCheckboxSingle(true, '11', rows[0])}>
          select-first
        </button>
        <button type="button" onClick={() => rowSelection.onChangeCheckboxSingle(true, '22', rows[1])}>
          select-second
        </button>
        <button type="button" onClick={() => rowSelection.onSelectAll([], rows, true)}>
          select-all
        </button>
        <button type="button" onClick={() => rowSelection.onSelectAll([], [], false)}>
          clear-selection
        </button>
        <button type="button" onClick={() => onRowContextMenu(rows[0])}>
          right-click-first
        </button>
      </div>
    )
  },
}))

vi.mock('../RiskBatchOperationsMenu', () => ({
  RiskBatchOperationsMenu: ({ onAction }: { onAction: (key: string) => void }) => (
    <div>
      <button type="button" onClick={() => onAction('modify-mark')}>
        batch-modify
      </button>
      <button type="button" onClick={() => onAction('delete')}>
        batch-delete
      </button>
      <button type="button" onClick={() => onAction('upload-data')}>
        batch-upload
      </button>
      <button type="button" onClick={() => onAction('export-csv')}>
        batch-export-csv
      </button>
    </div>
  ),
}))

vi.mock('../utils', () => ({
  apiBatchSetRiskTags: mocks.batchSetRiskTags,
  apiDeleteRisk: mocks.deleteRisk,
  apiExportHtml: vi.fn().mockResolvedValue(''),
  apiNewRiskRead: vi.fn().mockResolvedValue(null),
  apiQueryAvailableRiskType: mocks.queryRiskTypes,
  apiQueryRiskTags: mocks.queryRiskTags,
  apiQueryRisks: mocks.queryRisks,
  apiQueryRisksIncrementOrderDesc: mocks.queryIncrement,
  apiRiskFeedbackToOnline: vi.fn().mockResolvedValue(undefined),
  apiSetTagForRisk: vi.fn().mockResolvedValue(undefined),
  apiUploadRiskToOnlineBatch: mocks.uploadRisk,
}))

vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  showYakitModal: mocks.showModal,
  YakitModalConfirm: mocks.confirmModal,
}))
vi.mock('@/components/yakitUI/YakitResizeBox/YakitResizeBox', () => ({
  YakitResizeBox: ({ firstNode }: { firstNode: React.ReactNode }) => <>{firstNode}</>,
}))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({
    children,
    onClick,
    disabled,
    icon,
    'aria-label': label,
    'aria-pressed': pressed,
  }: React.PropsWithChildren<any>) => (
    <button type="button" disabled={disabled} onClick={onClick} aria-label={label} aria-pressed={pressed}>
      {icon}
      {children}
    </button>
  ),
}))
vi.mock('@/components/yakitUI/YakitInput/YakitInput', () => {
  const YakitInput = () => <input />
  YakitInput.Search = () => <input />
  YakitInput.TextArea = () => <textarea />
  return { YakitInput }
})
vi.mock('@/components/yakitUI/YakitRadioButtons/YakitRadioButtons', () => ({
  YakitRadioButtons: ({ options, onChange }: any) => (
    <div>
      {options.map((option) => (
        <button key={option.value} type="button" onClick={() => onChange({ target: { value: option.value } })}>
          type-{option.value}
        </button>
      ))}
    </div>
  ),
}))
vi.mock('@/components/yakitUI/YakitPopconfirm/YakitPopconfirm', () => ({
  YakitPopconfirm: ({ children, onConfirm }: React.PropsWithChildren<{ onConfirm: () => void }>) => (
    <div>
      {children}
      <button type="button" onClick={onConfirm}>
        confirm-clear
      </button>
    </div>
  ),
}))
vi.mock('@/pages/plugins/funcTemplate', () => ({ FuncBtn: ({ name }: { name: string }) => <button>{name}</button> }))
vi.mock('@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu', () => ({
  YakitDropdownMenu: ({ children }: React.PropsWithChildren) => children,
}))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({
  CopyComponents: () => null,
  YakitTag: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
}))
vi.mock('@/components/DataExport/DataExport', () => ({ ExportSelect: () => null }))
vi.mock('@/components/yakitUI/YakitSelect/YakitSelect', () => ({ YakitSelect: () => null }))
vi.mock('@/components/yakitUI/YakitInputNumber/YakitInputNumber', () => ({ YakitInputNumber: () => null }))
vi.mock('@/components/yakitUI/YakitDatePicker/YakitDatePicker', () => ({ YakitDatePicker: () => null }))
vi.mock('@/components/yakitUI/YakitSpin/YakitSpin', () => ({
  YakitSpin: ({ children }: React.PropsWithChildren) => children,
}))
vi.mock('@/utils/editors', () => ({ NewHTTPPacketEditor: () => null }))
vi.mock('@/pages/yakRunner/CollapseList/CollapseList', () => ({ CollapseList: () => null }))
vi.mock('@/components/yakCodemirror/YakCodemirror', () => ({ YakCodemirror: () => null }))
vi.mock('@/pages/assetViewer/reportRenders/markdownRender', () => ({ SafeMarkdown: () => null }))
vi.mock('../RiskDisposalLog', () => ({ RiskDisposalLog: () => null }))
vi.mock('@/store', () => ({
  useStore: () => ({ userInfo: { isLogin: mocks.loggedIn, token: mocks.token } }),
}))
vi.mock('@/utils/envfile', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isEnterpriseEdition: () => mocks.enterprise,
  isEnpriTrace: () => mocks.enpriTrace,
}))
vi.mock('@/pages/globalVariable', () => ({
  get NowProjectDescription() {
    return mocks.project
  },
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18n: { language: mocks.language }, i18nRefresh: 0 }),
}))
vi.mock('@/utils/eventBus/eventBus', () => ({
  default: {
    emit: mocks.emit,
    on: (name: string, callback: () => void) => {
      if (name === 'onRefRiskList') mocks.refreshRisks = callback
    },
    off: vi.fn(),
  },
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: mocks.notify }))
vi.mock('@/utils/openWebsite', () => ({
  minWinSendToChildWin: (...args: unknown[]) => mocks.sendToChild(...args),
  openRiskNewWindow: vi.fn(),
}))
vi.mock('@/components/yakitUI/YakitMenu/showByRightContext', () => ({
  showByRightContext: (config) => {
    mocks.rightMenu = config
  },
}))
vi.mock('@/utils/kv', () => ({ getRemoteValue: vi.fn().mockResolvedValue('true') }))
vi.mock('@/utils/duplex/duplex', () => ({ serverPushStatus: false }))
vi.mock('@/utils/getMainOperatorPageBodyContainer', () => ({ getMainOperatorPageBodyContainer: () => document.body }))
vi.mock('@/pages/pluginHub/utilsUI/UtilsTemplate', () => ({ NoPromptHint: () => null }))

const query: QueryRisksRequest = {
  Pagination: { Page: 1, Limit: 20, OrderBy: 'id', Order: 'desc' },
  Search: 'needle',
  Network: '10.0.0.0/8',
  Ports: '',
  RiskType: '',
  Token: '',
  WaitingVerified: false,
  Severity: '',
  FromId: 0,
  UntilId: 0,
  Tags: '',
  IsRead: '',
  Title: '',
  Ids: [],
  RiskTypeList: ['SQL注入'],
  SeverityList: [],
  TagList: [],
  IPList: [],
}

const renderTable = async () => {
  const view = render(
    <YakitRiskTable query={query} setQuery={vi.fn()} setRiskLoading={vi.fn()} allTotal={100} setAllTotal={vi.fn()} />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
  await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent('2'))
  vi.clearAllMocks()
  mocks.queryRisks.mockResolvedValue({
    Data: rows,
    Total: 100,
    Pagination: { Page: 1, Limit: 20, OrderBy: 'id', Order: 'desc' },
  })
  return view
}

const openBatchEdit = () => {
  fireEvent.click(screen.getByRole('button', { name: 'batch-modify' }))
  return mocks.showModal.mock.calls[0][0].content.props
}

interface StatefulRisk {
  Id: number
  RiskType: string
  Severity: string
  Tags: string
}

const createStatefulRiskMock = (risks: StatefulRisk[], updatedIds: number[]) => {
  mocks.batchSetRiskTags.mockImplementation(async (request) => {
    const filter = request.Filter || {}
    const pagination = filter.Pagination || {}
    const requestIds = new Set<number>(request.Ids || [])
    const filterIds = new Set<number>(filter.Ids || [])
    const candidates = risks
      .filter((risk) => (requestIds.size ? requestIds.has(risk.Id) : !filterIds.size || filterIds.has(risk.Id)))
      .filter((risk) => requestIds.size || !filter.RiskType || risk.RiskType === filter.RiskType)
      .filter((risk) => requestIds.size || !filter.Severity || risk.Severity === filter.Severity)
      .filter((risk) => requestIds.size || !filter.Tags || risk.Tags === filter.Tags)
      .sort((a, b) => (pagination.Order === 'asc' ? a.Id - b.Id : b.Id - a.Id))
    const page = Number(pagination.Page || 1)
    const limit = Number(pagination.Limit || candidates.length)
    const selected = requestIds.size ? candidates : candidates.slice((page - 1) * limit, page * limit)
    selected.forEach((risk) => {
      updatedIds.push(risk.Id)
      if (request.RiskTypeVerbose !== undefined) risk.RiskType = request.RiskTypeVerbose
      if (request.SetSeverity !== undefined) risk.Severity = request.SetSeverity
      if (request.SetTags !== undefined) risk.Tags = request.SetTags.join('|')
    })
    return { UpdatedCount: selected.length }
  })
}

const openStatefulRiskBatch = async (selection: 'all' | 'explicit', targetIds: number[]) => {
  const statefulQuery = {
    ...query,
    Search: '',
    Network: '',
    RiskTypeList: ['SQL注入'],
    Pagination: { Page: 1, Limit: 20, OrderBy: 'id', Order: 'asc' },
  }
  mocks.queryRisks.mockResolvedValue({
    Data: rows,
    Total: targetIds.length,
    Pagination: statefulQuery.Pagination,
  })
  render(
    <YakitRiskTable
      query={statefulQuery}
      setQuery={vi.fn()}
      setRiskLoading={vi.fn()}
      allTotal={targetIds.length}
      setAllTotal={vi.fn()}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
  await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent('2'))
  vi.clearAllMocks()
  if (selection === 'all') {
    fireEvent.click(screen.getByRole('button', { name: 'select-all' }))
  } else {
    act(() => {
      targetIds.forEach((id) => {
        mocks.rowSelection.onChangeCheckboxSingle(true, String(id), {
          Id: id,
          Hash: `risk-${id}`,
          IP: '127.0.0.1',
          Title: `risk ${id}`,
          RiskType: 'SQL注入',
          CreatedAt: id,
        })
      })
    })
  }
  return openBatchEdit()
}

describe('YakitRiskTable 批量操作', () => {
  beforeEach(() => {
    mocks.enterprise = true
    mocks.enpriTrace = true
    mocks.loggedIn = true
    mocks.token = 'token-1'
    mocks.project = {
      ProjectName: 'project-1',
      ExternalModule: 'module-1',
      ExternalProjectCode: 'code-1',
    }
    mocks.language = 'zh'
    mocks.queryRiskTypes.mockResolvedValue([])
    mocks.queryRiskTags.mockResolvedValue({ RiskTags: [] })
    mocks.intervalCallbacks.length = 0
    mocks.queryRisks.mockResolvedValue({
      Data: rows,
      Total: 100,
      Pagination: { Page: 1, Limit: 20, OrderBy: 'id', Order: 'desc' },
    })
    mocks.batchSetRiskTags.mockResolvedValue({ UpdatedCount: 2 })
    mocks.deleteRisk.mockResolvedValue(null)
    mocks.uploadRisk.mockResolvedValue({ SuccessCount: 2, FailedCount: 0 })
    mocks.queryIncrement.mockResolvedValue({ Data: [] })
    mocks.sendToChild.mockReset()
    mocks.showModal.mockImplementation((config) => {
      return { destroy: mocks.destroyModal, config }
    })
    mocks.confirmModal.mockImplementation(() => ({ destroy: mocks.destroyModal }))
  })

  afterEach(cleanup)

  it.each([false, true])('等级筛选包含无，并将 none 传给风险查询（企业版 %s）', async (enterprise) => {
    mocks.enterprise = enterprise
    const setQuery = vi.fn()
    const { rerender } = render(
      <YakitRiskTable
        query={query}
        setQuery={setQuery}
        setRiskLoading={vi.fn()}
        allTotal={100}
        setAllTotal={vi.fn()}
      />,
    )
    expect(mocks.columns.find((column) => column.dataKey === 'Severity').filterProps.filters).toContainEqual({
      value: 'none',
      label: 'YakitTag.none',
    })
    fireEvent.click(screen.getByRole('button', { name: 'filter-none' }))
    const nextQuery = setQuery.mock.calls.at(-1)?.[0]
    expect(nextQuery).toEqual(expect.objectContaining({ SeverityList: ['none'] }))
    rerender(
      <YakitRiskTable
        query={nextQuery}
        setQuery={setQuery}
        setRiskLoading={vi.fn()}
        allTotal={100}
        setAllTotal={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() =>
      expect(mocks.queryRisks).toHaveBeenCalledWith(
        expect.objectContaining({ SeverityList: ['none'], Severity: 'none' }),
      ),
    )
  })

  it.each([false, true])('类型筛选保持显示名查询合同，缺失时回退，不展示空白项（企业版 %s）', async (enterprise) => {
    mocks.enterprise = enterprise
    mocks.queryRiskTypes.mockResolvedValue([
      { Name: 'info', Verbose: '', Total: 3 },
      { Name: 'sqli', Verbose: 'SQL注入', Total: 2 },
      { Name: 'sqli-other', Verbose: 'SQL注入', Total: 1 },
      { Name: 'custom', Verbose: '   ', Total: 1 },
      { Name: '', Verbose: '', Total: 1 },
    ])
    await renderTable()
    const filters = mocks.columns.find((column) => column.dataKey === 'RiskTypeVerbose').filterProps.filters
    expect(filters).toEqual([
      { value: 'info', label: 'info', total: 3 },
      { value: 'SQL注入', label: 'SQL注入', total: 3 },
      { value: 'custom', label: 'custom', total: 1 },
    ])
  })

  it('企业版处置状态合并预设、自定义状态和历史标签，保留翻译及统计并去重', async () => {
    mocks.queryRiskTags.mockResolvedValue({
      RiskTags: [
        { Name: '确认', Total: 3 },
        { Name: '自定义状态', Total: 2 },
        { Name: '历史标签', Total: 1 },
        { Name: '自定义状态', Total: 2 },
        { Name: ' ', Total: 1 },
      ],
    })
    await renderTable()
    expect(mocks.columns.find((column) => column.dataKey === 'Tags').filterProps.filters).toEqual([
      ...DISPOSAL_STATUS_OPTIONS.map((item) => ({
        value: item.value,
        label: item.labelKey,
        ...(item.value === '确认' ? { total: 3 } : {}),
      })),
      { value: '自定义状态', label: '自定义状态', total: 2 },
      { value: '历史标签', label: '历史标签', total: 1 },
    ])
  })

  it('自定义处置状态筛选将原始标签值传给风险查询', async () => {
    const setQuery = vi.fn()
    const props = { setQuery, setRiskLoading: vi.fn(), allTotal: 100, setAllTotal: vi.fn() }
    const { rerender } = render(<YakitRiskTable {...props} query={query} />)
    fireEvent.click(screen.getByRole('button', { name: 'filter-custom-status' }))
    const nextQuery = setQuery.mock.calls.at(-1)?.[0]
    expect(nextQuery.TagList).toEqual(['自定义状态', '历史标签'])
    rerender(<YakitRiskTable {...props} query={nextQuery} />)
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() =>
      expect(mocks.queryRisks).toHaveBeenCalledWith(
        expect.objectContaining({ TagList: ['自定义状态', '历史标签'], Tags: '自定义状态|历史标签' }),
      ),
    )
  })

  it.each(['single', 'batch'])('%s 保存自定义状态后刷新列头筛选选项', async (mode) => {
    await renderTable()
    mocks.queryRiskTags.mockResolvedValue({ RiskTags: [{ Name: '自定义状态', Total: 1 }] })
    let formProps
    if (mode === 'single') {
      const column = mocks.columns.find((item) => item.dataKey === 'RiskTypeVerbose')
      const cell = render(column.render('', rows[0]))
      fireEvent.click(cell.getByText('SQL注入'))
      formProps = mocks.showModal.mock.calls[0][0].content.props
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
      formProps = openBatchEdit()
    }
    await act(async () => {
      const info = { ...rows[0], SeverityScore: 7, Tags: '自定义状态' }
      if (mode === 'batch') {
        await formProps.batchScope.execute(info, { index: 0, page: 1, limit: 1000, start: 1, end: 1, count: 1 })
      } else await formProps.onSave(info)
    })
    await waitFor(() => {
      expect(mocks.queryRiskTags).toHaveBeenCalled()
      expect(mocks.columns.find((column) => column.dataKey === 'Tags').filterProps.filters).toContainEqual({
        value: '自定义状态',
        label: '自定义状态',
        total: 1,
      })
    })
  })

  it('保存 0 分风险时将表单保留的已有等级传给接口和本地数据', async () => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
    const column = mocks.columns.find((item) => item.dataKey === 'RiskTypeVerbose')
    const cell = render(column.render('', { ...rows[0], SeverityScore: 0, Severity: 'high' }))
    fireEvent.click(cell.getByText('SQL注入'))
    const formProps = mocks.showModal.mock.calls[0][0].content.props

    await act(async () => {
      await formProps.onSave({
        ...rows[0],
        SeverityScore: 0,
        Severity: 'high',
        Tags: '',
      })
    })

    expect(mocks.batchSetRiskTags).toHaveBeenCalledWith(expect.objectContaining({ SetSeverity: 'high' }))
    expect(mocks.queryRiskTags).toHaveBeenCalled()
  })

  it.each([
    ['zh', 'English title', '中文标题', '中文标题'],
    ['zh', 'English title', undefined, 'English title'],
    ['zh', undefined, undefined, '-'],
    ['en', 'English title', '中文标题', 'English title'],
    ['en', undefined, '中文标题', '中文标题'],
    ['en', undefined, undefined, '-'],
  ])('标题列在 %s 语言下 Title=%s TitleVerbose=%s 展示 %s', async (language, title, titleVerbose, expected) => {
    mocks.language = language
    await renderTable()
    const column = mocks.columns.find((item) => item.dataKey === 'TitleVerbose')
    const cell = render(column.render('', { ...rows[0], Title: title, TitleVerbose: titleVerbose }))
    expect(cell.container).toHaveTextContent(expected)
  })

  it('刷新风险列表时同步刷新类型和处置状态选项', async () => {
    mocks.enterprise = false
    await renderTable()
    mocks.queryRiskTypes.mockResolvedValue([{ Name: 'ssrf', Verbose: 'SSRF', Total: 2 }])
    mocks.queryRiskTags.mockResolvedValue({ RiskTags: [{ Name: '待验证', Total: 2 }] })
    act(() => mocks.refreshRisks?.())
    await waitFor(() => {
      expect(mocks.columns.find((column) => column.dataKey === 'RiskTypeVerbose').filterProps.filters).toEqual([
        { value: 'SSRF', label: 'SSRF', total: 2 },
      ])
      expect(mocks.columns.find((column) => column.dataKey === 'Tags').filterProps.filters).toEqual([
        { value: '待验证', label: '待验证', total: 2 },
      ])
    })
  })

  it('显式选择将完整 IDs 放入筛选并按服务端分页，成功后刷新列表与分组', async () => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
    fireEvent.click(screen.getByRole('button', { name: 'select-second' }))

    const formProps = openBatchEdit()
    const modalConfig = mocks.showModal.mock.calls[0][0]
    expect(modalConfig).toEqual(expect.objectContaining({ closable: false, keyboard: false, maskClosable: false }))
    expect(formProps.batchScope.total).toBe(2)
    await formProps.batchScope.execute(
      { RiskType: 'SQL注入', SeverityScore: 8.8, Tags: '确认' },
      { index: 0, page: 1, limit: 1000, start: 1, end: 2, count: 2 },
    )

    expect(mocks.batchSetRiskTags).toHaveBeenCalledTimes(1)
    const request = mocks.batchSetRiskTags.mock.calls[0][0]
    expect(request).not.toHaveProperty('Ids')
    expect(request.Filter).toEqual(
      expect.objectContaining({
        Search: 'needle',
        Network: '10.0.0.0/8',
        RiskType: 'SQL注入',
        Ids: [11, 22],
        FromId: 0,
        UntilId: 0,
        Pagination: { Page: 1, Limit: 1000, OrderBy: 'id', Order: 'desc' },
      }),
    )
    expect(mocks.queryRisks).toHaveBeenCalled()
    expect(mocks.emit).toHaveBeenCalledWith('onRefRiskFieldGroup')
  })

  it('显式只选一条时回填该条风险快照', async () => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))

    const formProps = openBatchEdit()

    expect(formProps.batchCount).toBe(1)
    expect(formProps.info).toEqual(rows[0])
    expect(formProps.info).not.toBe(rows[0])
  })

  it.each(['batch-modify', 'batch-export-csv'])('单条保存后 %s 使用最新勾选数据', async (action) => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
    const typeColumn = mocks.columns.find((column) => column.dataKey === 'RiskTypeVerbose')
    const cell = render(typeColumn.render('', rows[0]))
    fireEvent.click(cell.getByText('SQL注入'))
    const editProps = mocks.showModal.mock.calls[0][0].content.props
    await act(async () => {
      await editProps.onSave({
        ...rows[0],
        RiskType: 'SSRF',
        SeverityScore: 8.8,
        Tags: '确认',
        TagReason: '已核实',
      })
    })
    mocks.showModal.mockClear()

    fireEvent.click(screen.getByRole('button', { name: action }))
    const nextProps = mocks.showModal.mock.calls[0][0].content.props
    const savedRisk = action === 'batch-modify' ? nextProps.info : (await nextProps.getData()).response.Data[0]
    expect(savedRisk).toEqual(
      expect.objectContaining({
        Id: 11,
        RiskType: 'SSRF',
        RiskTypeVerbose: 'SSRF',
        SeverityScore: 8.8,
        Severity: 'high',
        Tags: '确认',
        TagReason: '已核实',
      }),
    )
  })

  it('显式选择多条时使用空白批量模板', async () => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
    fireEvent.click(screen.getByRole('button', { name: 'select-second' }))

    const formProps = openBatchEdit()

    expect(formProps.info).toEqual({ Id: 0, Hash: '', IP: '', Title: '', RiskType: '', CreatedAt: 0 })
  })

  it('全选即使总数为一也使用空白批量模板', async () => {
    render(
      <YakitRiskTable query={query} setQuery={vi.fn()} setRiskLoading={vi.fn()} allTotal={1} setAllTotal={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent('2'))
    vi.clearAllMocks()
    fireEvent.click(screen.getByRole('button', { name: 'select-all' }))

    const formProps = openBatchEdit()

    expect(formProps.batchCount).toBe(1)
    expect(formProps.info).toEqual({ Id: 0, Hash: '', IP: '', Title: '', RiskType: '', CreatedAt: 0 })
  })

  it('全选直接保留当前过滤与排序，不预取目标 IDs', async () => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'type-false' }))
    fireEvent.click(screen.getByRole('button', { name: 'select-all' }))

    const formProps = openBatchEdit()
    expect(formProps.batchCount).toBe(100)
    mocks.queryRisks.mockClear()
    await formProps.batchScope.execute(
      { RiskType: 'XSS', SeverityScore: 5, Tags: '待验证' },
      { index: 0, page: 1, limit: 1000, start: 1, end: 100, count: 100 },
    )

    const request = mocks.batchSetRiskTags.mock.calls[0][0]
    expect(mocks.batchSetRiskTags.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.queryRisks.mock.invocationCallOrder[0],
    )
    expect(request).not.toHaveProperty('Ids')
    expect(request.Filter).toEqual(
      expect.objectContaining({
        Search: 'needle',
        Network: '10.0.0.0/8',
        RiskType: 'SQL注入',
        IsRead: 'false',
        Ids: [],
        FromId: 0,
        UntilId: 0,
        Pagination: { Page: 1, Limit: 1000, OrderBy: 'id', Order: 'desc' },
      }),
    )
  })

  it('批量修改失败时向表单返回拒绝且不刷新', async () => {
    await renderTable()
    mocks.batchSetRiskTags.mockRejectedValueOnce(new Error('save failed'))
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))

    const formProps = openBatchEdit()
    await expect(
      formProps.batchScope.execute(
        { RiskType: 'SQL注入', SeverityScore: 4, Tags: '确认' },
        { index: 0, page: 1, limit: 1000, start: 1, end: 1, count: 1 },
      ),
    ).rejects.toThrow('save failed')

    expect(mocks.queryRisks).not.toHaveBeenCalled()
    expect(mocks.emit).not.toHaveBeenCalledWith('onRefRiskFieldGroup')
  })

  it('删除经确认后执行，并保留打开确认框时的选择范围', async () => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
    fireEvent.click(screen.getByRole('button', { name: 'batch-delete' }))

    expect(mocks.deleteRisk).not.toHaveBeenCalled()
    const confirmConfig = mocks.confirmModal.mock.calls[0][0]
    fireEvent.click(screen.getByRole('button', { name: 'select-second' }))
    await confirmConfig.onOk()

    await waitFor(() => expect(mocks.deleteRisk).toHaveBeenCalledWith({ Ids: [11] }))
    await waitFor(() => expect(mocks.emit).toHaveBeenCalledWith('onRefRiskFieldGroup'))
  })

  it('删除失败保留确认框与原范围，防止重复提交并允许重试', async () => {
    await renderTable()
    mocks.deleteRisk.mockRejectedValueOnce(new Error('delete failed')).mockResolvedValueOnce(null)
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
    fireEvent.click(screen.getByRole('button', { name: 'batch-delete' }))

    const confirmConfig = mocks.confirmModal.mock.calls[0][0]
    const firstSubmit = confirmConfig.onOk()
    const duplicatedSubmit = confirmConfig.onOk()
    await Promise.all([firstSubmit, duplicatedSubmit])
    expect(mocks.deleteRisk).toHaveBeenCalledTimes(1)
    expect(mocks.destroyModal).not.toHaveBeenCalled()
    expect(mocks.emit).not.toHaveBeenCalledWith('onRefRiskFieldGroup')

    await confirmConfig.onOk()
    expect(mocks.deleteRisk).toHaveBeenCalledTimes(2)
    expect(mocks.deleteRisk).toHaveBeenNthCalledWith(1, { Ids: [11] })
    expect(mocks.deleteRisk).toHaveBeenNthCalledWith(2, { Ids: [11] })
    expect(mocks.destroyModal).toHaveBeenCalledTimes(1)
  })

  it('清空独立使用当前过滤条件，不依赖批量选择', async () => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'confirm-clear' }))

    await waitFor(() => expect(mocks.deleteRisk).toHaveBeenCalledTimes(1))
    const request = mocks.deleteRisk.mock.calls[0][0]
    expect(request).toEqual({
      Filter: expect.objectContaining({ Search: 'needle', Network: '10.0.0.0/8', RiskType: 'SQL注入' }),
    })
    expect(request).not.toHaveProperty('Ids')
  })

  it('社区版即使收到修改标记动作也不打开弹窗', async () => {
    mocks.enterprise = false
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
    fireEvent.click(screen.getByRole('button', { name: 'batch-modify' }))

    expect(mocks.showModal).not.toHaveBeenCalled()
    expect(mocks.batchSetRiskTags).not.toHaveBeenCalled()
  })

  it('上传显式选择时只传完整 IDs，并按成功失败数提示部分失败', async () => {
    await renderTable()
    mocks.uploadRisk.mockResolvedValueOnce({ SuccessCount: '1', FailedCount: '1' })
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
    fireEvent.click(screen.getByRole('button', { name: 'select-second' }))
    fireEvent.click(screen.getByRole('button', { name: 'batch-upload' }))

    await waitFor(() => expect(mocks.uploadRisk).toHaveBeenCalledTimes(1))
    expect(mocks.uploadRisk).toHaveBeenCalledWith({
      ToOnlineWhere: {
        Token: 'token-1',
        ProjectName: 'project-1',
        ExternalModule: 'module-1',
        ExternalProjectCode: 'code-1',
      },
      UploadRisksWhere: {
        Ids: [11, 22],
        Pagination: { Page: 1, Limit: 2, OrderBy: 'id', Order: 'asc' },
      },
    })
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('warning', 'YakitRiskTable.uploadResult'))
  })

  it('全选上传覆盖筛选总数并去掉游标', async () => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'type-false' }))
    fireEvent.click(screen.getByRole('button', { name: 'select-all' }))
    fireEvent.click(screen.getByRole('button', { name: 'batch-upload' }))

    await waitFor(() => expect(mocks.uploadRisk).toHaveBeenCalledTimes(1))
    const filter = mocks.uploadRisk.mock.calls[0][0].UploadRisksWhere
    expect(filter).toEqual(
      expect.objectContaining({
        Search: 'needle',
        Network: '10.0.0.0/8',
        RiskType: 'SQL注入',
        IsRead: 'false',
        Ids: [],
      }),
    )
    expect(filter.Pagination).toEqual({ Page: 1, Limit: 100, OrderBy: 'id', Order: 'asc' })
    expect(filter).not.toHaveProperty('FromId')
    expect(filter).not.toHaveProperty('UntilId')
    expect(filter).not.toHaveProperty('RiskTypeList')
  })

  it.each([
    ['未登录', false, 'token-1', { ProjectName: 'project-1' }, 'YakitRiskTable.uploadLoginRequired'],
    ['空 token', true, '', { ProjectName: 'project-1' }, 'YakitRiskTable.uploadLoginRequired'],
    ['缺失项目', true, 'token-1', undefined, 'YakitRiskTable.uploadMissingProject'],
  ])('%s 时不发送上传请求', async (_name, loggedIn, token, project, message) => {
    mocks.loggedIn = loggedIn
    mocks.token = token
    mocks.project = project
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'right-click-first' }))
    mocks.rightMenu.onClick({ key: 'upload-data' })

    expect(mocks.uploadRisk).not.toHaveBeenCalled()
    expect(mocks.notify).toHaveBeenCalledWith('warning', message)
  })

  it('上传全部失败时显示 error 结果通知', async () => {
    await renderTable()
    mocks.uploadRisk.mockResolvedValueOnce({ SuccessCount: 0, FailedCount: 2 })
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
    fireEvent.click(screen.getByRole('button', { name: 'batch-upload' }))

    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'YakitRiskTable.uploadResult'))
  })

  it('行上传不受全选影响，防止重复提交，并在旧引擎报错后允许重试', async () => {
    let rejectUpload: (reason?: unknown) => void = () => {}
    mocks.uploadRisk.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectUpload = reject
        }),
    )
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-all' }))
    fireEvent.click(screen.getByRole('button', { name: 'right-click-first' }))
    mocks.rightMenu.onClick({ key: 'upload-data' })
    mocks.rightMenu.onClick({ key: 'upload-data' })

    expect(mocks.uploadRisk).toHaveBeenCalledTimes(1)
    expect(mocks.uploadRisk.mock.calls[0][0].UploadRisksWhere).toEqual({
      Ids: [11],
      Pagination: { Page: 1, Limit: 1, OrderBy: 'id', Order: 'asc' },
    })
    expect(mocks.notify).toHaveBeenCalledWith('warning', 'YakitRiskTable.uploadInProgress')

    await act(async () => rejectUpload({ code: 12, message: 'UNIMPLEMENTED' }))
    expect(mocks.notify).toHaveBeenCalledWith('error', 'YakitRiskTable.uploadUnsupported')

    mocks.uploadRisk.mockResolvedValueOnce({ SuccessCount: 1, FailedCount: 0 })
    mocks.rightMenu.onClick({ key: 'upload-data' })
    await waitFor(() => expect(mocks.uploadRisk).toHaveBeenCalledTimes(2))
  })

  it('CSV 弹窗固定打开时的显式选择快照', async () => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
    fireEvent.click(screen.getByRole('button', { name: 'batch-export-csv' }))

    const exportProps = mocks.showModal.mock.calls[0][0].content.props
    fireEvent.click(screen.getByRole('button', { name: 'clear-selection' }))
    fireEvent.click(screen.getByRole('button', { name: 'select-second' }))
    const result = await exportProps.getData()

    expect(result.response.Data).toEqual([rows[0]])
    expect(mocks.queryRisks).not.toHaveBeenCalled()
  })

  it('取消 CSV 弹窗后保留原批量选择', async () => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-first' }))
    fireEvent.click(screen.getByRole('button', { name: 'batch-export-csv' }))

    mocks.showModal.mock.calls[0][0].onCancel()
    mocks.showModal.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'batch-modify' }))

    expect(mocks.showModal).toHaveBeenCalledTimes(1)
    expect(mocks.showModal.mock.calls[0][0].content.props.batchCount).toBe(1)
  })

  it('全选使用打开弹窗时的总数生成范围，并让第 3 页保持原筛选排序', async () => {
    const { rerender } = await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-all' }))
    mocks.queryIncrement.mockResolvedValueOnce({
      Data: [{ Id: 33, Hash: 'risk-33', IP: '127.0.0.3', Title: 'risk 33', RiskType: 'SSRF', CreatedAt: 3 }],
    })
    mocks.queryRisks.mockResolvedValueOnce({
      Data: rows,
      Total: 101,
      Pagination: { Page: 1, Limit: 1, OrderBy: 'id', Order: 'desc' },
    })

    mocks.intervalCallbacks[0]()
    await waitFor(() => expect(mocks.queryRisks).toHaveBeenCalled())
    rerender(
      <YakitRiskTable
        query={query}
        setQuery={vi.fn()}
        setRiskLoading={vi.fn()}
        allTotal={2501}
        setAllTotal={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'batch-modify' }))
    const formProps = mocks.showModal.mock.calls[0][0].content.props
    expect(formProps.batchCount).toBe(2501)
    expect(formProps.batchScope.total).toBe(2501)
    mocks.queryRisks.mockClear()
    await formProps.batchScope.execute(
      { RiskType: 'SQL注入', SeverityScore: 7.5, Tags: '确认' },
      { index: 2, page: 3, limit: 1000, start: 2001, end: 2501, count: 501 },
    )

    const request = mocks.batchSetRiskTags.mock.calls[0][0]
    expect(request).not.toHaveProperty('Ids')
    expect(request.Filter).toEqual(
      expect.objectContaining({
        Search: 'needle',
        Network: '10.0.0.0/8',
        RiskType: 'SQL注入',
        Ids: [],
        Pagination: { Page: 3, Limit: 1000, OrderBy: 'id', Order: 'desc' },
      }),
    )
    expect(mocks.batchSetRiskTags.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.queryRisks.mock.invocationCallOrder[0],
    )
  })

  for (const selection of ['all', 'explicit'] as const) {
    it(`${selection} selection covers every original risk once when edited fields do not affect the filter`, async () => {
      const risks = Array.from({ length: 1001 }, (_, index) => ({
        Id: index + 1,
        RiskType: 'SQL注入',
        Severity: 'high',
        Tags: '待验证',
      }))
      const targetIds = risks.map((risk) => risk.Id)
      const updatedIds: number[] = []
      const formProps = await openStatefulRiskBatch(selection, targetIds)
      createStatefulRiskMock(risks, updatedIds)

      await act(async () => {
        for (const scope of buildBatchScopes(risks.length)) {
          await formProps.batchScope.execute({ RiskType: 'SQL注入', SeverityScore: 7, Tags: '确认' }, scope)
        }
      })

      expect(new Set(updatedIds).size).toBe(risks.length)
      expect(updatedIds).toHaveLength(risks.length)
      expect(risks.every((risk) => risk.Tags === '确认')).toBe(true)
    })

    // 已知 P0：可变筛选集合按页执行会遗漏原目标；生产逻辑修复后移除 fails。
    it.fails(`${selection} selection keeps the original risk set when an edited field shrinks the filter`, async () => {
      const risks = Array.from({ length: 1001 }, (_, index) => ({
        Id: index + 1,
        RiskType: 'SQL注入',
        Severity: 'high',
        Tags: '待验证',
      }))
      const targetIds = risks.map((risk) => risk.Id)
      const updatedIds: number[] = []
      const formProps = await openStatefulRiskBatch(selection, targetIds)
      createStatefulRiskMock(risks, updatedIds)

      await act(async () => {
        for (const scope of buildBatchScopes(risks.length)) {
          await formProps.batchScope.execute({ RiskType: 'XSS', SeverityScore: 7, Tags: '确认' }, scope)
        }
      })

      expect(new Set(updatedIds).size).toBe(risks.length)
      expect(updatedIds).toHaveLength(risks.length)
      expect(risks.every((risk) => risk.RiskType === 'XSS')).toBe(true)
    })
  }

  it('CSV 全选查询失败时向导出组件返回拒绝', async () => {
    await renderTable()
    fireEvent.click(screen.getByRole('button', { name: 'select-all' }))
    fireEvent.click(screen.getByRole('button', { name: 'batch-export-csv' }))

    mocks.queryRisks.mockRejectedValueOnce(new Error('export failed'))
    const exportProps = mocks.showModal.mock.calls[0][0].content.props
    await expect(exportProps.getData()).rejects.toThrow('export failed')
  })
})

describe('AI risk selection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.queryRiskTypes.mockResolvedValue([])
    mocks.queryRiskTags.mockResolvedValue({ RiskTags: [] })
    mocks.queryRisks.mockResolvedValue({ Data: rows, Total: 2, Pagination: query.Pagination })
  })
  afterEach(cleanup)
  it.each(['asc', 'desc'] as const)(
    'loads every selected risk using the initial filtered total (%s)',
    async (order) => {
      const firstId = BigInt('9007199254740992')
      const risks = Array.from({ length: 120 }, (_, index) => ({
        ...rows[0],
        Id: String(firstId + BigInt(index)),
        Title: index < 100 ? 'matching risk' : 'other risk',
      }))
      if (order === 'desc') risks.reverse()
      mocks.queryRisks.mockImplementation(async (params: QueryRisksRequest) => {
        const remaining = risks
          .filter((risk) => params.Ids.includes(risk.Id) && risk.Title === params.Search)
          .filter((risk) => !params.FromId || BigInt(risk.Id) > BigInt(params.FromId))
          .filter((risk) => !params.UntilId || BigInt(risk.Id) < BigInt(params.UntilId))
        return {
          Data: remaining.slice(0, params.Pagination.Limit),
          Total: remaining.length,
          Pagination: params.Pagination,
        }
      })
      const props = {
        query: { ...query, Search: 'matching risk', Pagination: { ...query.Pagination, Order: order } },
        setQuery: vi.fn(),
        setRiskLoading: vi.fn(),
        allTotal: 7,
        aiRiskSelection: {
          ids: risks.map((risk) => risk.Id),
          selectedOnly: true,
          onChange: vi.fn(),
          renderCount: () => null,
        },
      }
      const view = render(<YakitRiskTable {...props} />)
      fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
      await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent(/^20$/))
      for (const expected of [40, 60, 80, 100]) {
        expect(screen.getByTestId('table-total')).toHaveTextContent(/^100$/)
        expect(screen.getByRole('button', { name: 'load-next-page' })).toBeEnabled()
        fireEvent.click(screen.getByRole('button', { name: 'load-next-page' }))
        await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent(String(expected)))
      }
      expect(screen.getByTestId('table-total')).toHaveTextContent(/^100$/)
      expect(screen.getByRole('button', { name: 'load-next-page' })).toBeDisabled()
      expect(mocks.rowSelection.selectedRowKeys).toEqual(
        risks.filter((risk) => risk.Title === 'matching risk').map((risk) => risk.Id),
      )
      fireEvent.click(screen.getByRole('button', { name: 'select-all' }))
      expect(props.aiRiskSelection.onChange).toHaveBeenLastCalledWith(
        risks.filter((risk) => risk.Title === 'matching risk').map((risk) => expect.objectContaining({ Id: risk.Id })),
        true,
      )

      view.rerender(<YakitRiskTable {...props} query={{ ...props.query, Search: 'no matching risk' }} />)
      fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
      await waitFor(() => expect(screen.getByTestId('table-total')).toHaveTextContent(/^0$/))
      expect(screen.getByTestId('loaded-count')).toHaveTextContent(/^0$/)
      expect(screen.getByRole('button', { name: 'load-next-page' })).toBeDisabled()
    },
  )

  it('keeps the latest selected total when a previous selection responds late', async () => {
    const pagination: QueryRisksResponse['Pagination'] = { ...query.Pagination, OrderBy: 'id', Order: 'desc' }
    let resolvePrevious!: (response: QueryRisksResponse) => void
    mocks.queryRisks
      .mockImplementationOnce(
        () =>
          new Promise<QueryRisksResponse>((resolve) => {
            resolvePrevious = resolve
          }),
      )
      .mockResolvedValueOnce({ Data: [rows[1]], Total: 1, Pagination: pagination })
    const props = {
      query,
      setQuery: vi.fn(),
      setRiskLoading: vi.fn(),
      aiRiskSelection: { ids: ['11'], selectedOnly: true, onChange: vi.fn(), renderCount: () => null },
    }
    const view = render(<YakitRiskTable {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(mocks.queryRisks).toHaveBeenCalledOnce())
    view.rerender(<YakitRiskTable {...props} aiRiskSelection={{ ...props.aiRiskSelection, ids: ['22'] }} />)
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(screen.getByTestId('table-total')).toHaveTextContent(/^1$/))
    await act(async () => resolvePrevious({ Data: [rows[0]], Total: 100, Pagination: pagination }))
    expect(screen.getByTestId('table-total')).toHaveTextContent(/^1$/)
    expect(mocks.rowSelection.selectedRowKeys).toEqual([22])
  })

  it('restores controlled selection and exposes add/cancel in the fixed action column', async () => {
    const onChange = vi.fn()
    render(
      <YakitRiskTable
        query={query}
        setQuery={vi.fn()}
        setRiskLoading={vi.fn()}
        aiRiskSelection={{ ids: ['11'], selectedOnly: false, onChange, renderCount: () => null }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent('2'))
    expect(mocks.rowSelection.selectedRowKeys).toEqual([11])
    expect(mocks.columns.find((column) => column.dataKey === 'CreatedAt').fixed).toBeUndefined()
    const action = mocks.columns.find((column) => column.dataKey === 'action')
    expect(action.fixed).toBe('right')
    expect(action.width).toBe(70)
    const view = render(action.render(null, rows[0], 0))
    const cancel = screen.getByRole('button', { name: 'YakitButton.cancel' })
    expect(cancel).toHaveAttribute('aria-pressed', 'true')
    expect(cancel).toHaveTextContent('YakitButton.added')
    fireEvent.click(cancel)
    expect(onChange).toHaveBeenLastCalledWith([rows[0]], false)
    view.unmount()
    fireEvent.click(screen.getByRole('button', { name: 'select-second' }))
    expect(onChange).toHaveBeenLastCalledWith([rows[1]], true)
  })
  it.each([true, false])(
    'empty selected or empty session scope makes no list request (selected=%s)',
    async (selectedOnly) => {
      render(
        <YakitRiskTable
          query={query}
          setQuery={vi.fn()}
          setRiskLoading={vi.fn()}
          aiRiskSelection={{ ids: [], selectedOnly, emptyBase: true, onChange: vi.fn(), renderCount: () => null }}
        />,
      )
      fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
      await act(async () => {})
      expect(mocks.queryRisks).not.toHaveBeenCalled()
      expect(screen.getByTestId('loaded-count')).toHaveTextContent('0')
    },
  )
  it('selected query uses IDs across runtime scopes', async () => {
    render(
      <YakitRiskTable
        query={{ ...query, RuntimeId: 'runtime', RuntimeIds: ['runtime'] }}
        setQuery={vi.fn()}
        setRiskLoading={vi.fn()}
        aiRiskSelection={{ ids: ['11'], selectedOnly: true, onChange: vi.fn(), renderCount: () => null }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(mocks.queryRisks).toHaveBeenCalled())
    expect(mocks.queryRisks.mock.calls[0][0]).toMatchObject({
      Ids: ['11'],
      RuntimeId: undefined,
      RuntimeIds: undefined,
    })
    await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent('1'))
  })
})

describe('YakitRiskTable focusRiskId', () => {
  const tableProps = {
    query,
    setQuery: vi.fn(),
    setRiskLoading: vi.fn(),
    allTotal: 100,
    setAllTotal: vi.fn(),
  }

  beforeEach(() => {
    mocks.sendToChild.mockReset()
    mocks.queryRiskTypes.mockResolvedValue([])
    mocks.queryRiskTags.mockResolvedValue({ RiskTags: [] })
    mocks.queryRisks.mockResolvedValue({
      Data: rows,
      Total: 100,
      Pagination: { Page: 1, Limit: 20, OrderBy: 'id', Order: 'desc' },
    })
  })

  afterEach(cleanup)

  it('数据加载后选中指定 Id 并打开详情窗', async () => {
    const onFocusRiskIdConsumed = vi.fn()
    render(<YakitRiskTable {...tableProps} focusRiskId="11" onFocusRiskIdConsumed={onFocusRiskIdConsumed} />)
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(mocks.sendToChild).toHaveBeenCalledTimes(1))
    expect(mocks.sendToChild).toHaveBeenCalledWith({
      type: 'openRiskNewWindow',
      data: expect.objectContaining({ Id: 11 }),
    })
    expect(onFocusRiskIdConsumed).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(mocks.queryRisks.mock.calls.length).toBeGreaterThan(1))
    await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent('2'))
    expect(mocks.sendToChild).toHaveBeenCalledTimes(1)
  })

  it('当前列表没有该 Id 时提示并消费 focus，之后数据里出现也不再开窗', async () => {
    mocks.notify.mockClear()
    const onFocusRiskIdConsumed = vi.fn()
    const { rerender } = render(
      <YakitRiskTable {...tableProps} focusRiskId="99" onFocusRiskIdConsumed={onFocusRiskIdConsumed} />,
    )
    expect(onFocusRiskIdConsumed).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent('2'))
    expect(mocks.sendToChild).not.toHaveBeenCalled()
    expect(mocks.notify).toHaveBeenCalledWith('warning', 'YakitRiskTable.focus_risk_not_in_view')
    expect(onFocusRiskIdConsumed).toHaveBeenCalled()
    rerender(<YakitRiskTable {...tableProps} onFocusRiskIdConsumed={onFocusRiskIdConsumed} />)
    mocks.queryRisks.mockResolvedValue({
      Data: [...rows, { ...rows[0], Id: 99, Hash: 'risk-99', Title: 'risk 99' }],
      Total: 100,
      Pagination: { Page: 1, Limit: 20, OrderBy: 'id', Order: 'desc' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent('3'))
    expect(mocks.sendToChild).not.toHaveBeenCalled()
  })

  it('只看已选切回全部后，新列表返回前不把聚焦当成定位失败', async () => {
    mocks.notify.mockClear()
    const onFocusRiskIdConsumed = vi.fn()
    const pagination = { Page: 1, Limit: 20, OrderBy: 'id', Order: 'desc' }
    mocks.queryRisks.mockResolvedValueOnce({
      Data: [rows[0]],
      Total: 1,
      Pagination: pagination,
    })
    let resolveNext: (value: QueryRisksResponse) => void = () => undefined
    const pending = new Promise<QueryRisksResponse>((resolve) => {
      resolveNext = resolve
    })
    mocks.queryRisks.mockReturnValueOnce(pending)
    const { rerender } = render(
      <YakitRiskTable
        {...tableProps}
        aiRiskSelection={{ ids: ['11'], selectedOnly: true, onChange: vi.fn(), renderCount: () => null }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent('1'))

    rerender(
      <YakitRiskTable
        {...tableProps}
        focusRiskId="22"
        onFocusRiskIdConsumed={onFocusRiskIdConsumed}
        aiRiskSelection={{ ids: ['11'], selectedOnly: false, onChange: vi.fn(), renderCount: () => null }}
      />,
    )
    await act(async () => {})
    expect(mocks.notify).not.toHaveBeenCalled()
    expect(onFocusRiskIdConsumed).not.toHaveBeenCalled()
    expect(mocks.sendToChild).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await act(async () => {})
    expect(mocks.notify).not.toHaveBeenCalled()
    expect(onFocusRiskIdConsumed).not.toHaveBeenCalled()

    resolveNext({
      Data: rows,
      Total: 2,
      Pagination: pagination,
    })
    await waitFor(() => expect(mocks.sendToChild).toHaveBeenCalledTimes(1))
    expect(mocks.sendToChild).toHaveBeenCalledWith({
      type: 'openRiskNewWindow',
      data: expect.objectContaining({ Id: 22 }),
    })
    expect(onFocusRiskIdConsumed).toHaveBeenCalled()
    expect(mocks.notify).not.toHaveBeenCalled()
  })

  it('消费 focusRiskId 后列表刷新不再打开详情窗', async () => {
    const onFocusRiskIdConsumed = vi.fn()
    const { rerender } = render(
      <YakitRiskTable {...tableProps} focusRiskId="11" onFocusRiskIdConsumed={onFocusRiskIdConsumed} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(mocks.sendToChild).toHaveBeenCalledTimes(1))
    rerender(<YakitRiskTable {...tableProps} onFocusRiskIdConsumed={onFocusRiskIdConsumed} />)
    fireEvent.click(screen.getByRole('button', { name: 'load-table' }))
    await waitFor(() => expect(screen.getByTestId('loaded-count')).toHaveTextContent('2'))
    expect(mocks.sendToChild).toHaveBeenCalledTimes(1)
  })
})
