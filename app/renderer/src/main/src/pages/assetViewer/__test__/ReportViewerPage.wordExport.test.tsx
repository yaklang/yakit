import type React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const electron = vi.hoisted(() => {
  const listeners = new Map<string, (...args: any[]) => void>()
  return {
    listeners,
    invoke: vi.fn(),
    on: vi.fn((name: string, listener: (...args: any[]) => void) => listeners.set(name, listener)),
    removeListener: vi.fn((name: string, listener: (...args: any[]) => void) => {
      if (listeners.get(name) === listener) listeners.delete(name)
    }),
  }
})
const notify = vi.hoisted(() => vi.fn())

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/notification', () => ({ yakitNotify: notify }))
vi.mock('@yakit-libs/yakit-ui-icons/oldicon', () => ({ RefreshIcon: () => null, SelectIcon: () => null }))
vi.mock('@yakit-libs/yakit-ui-icons/outline', () => ({
  ClipboardListOutlined: () => null,
  TrashOutlined: () => null,
  QuestionMarkCircleOutlined: () => null,
}))
vi.mock('../../invoker/schema', () => ({ genDefaultPagination: () => ({ Page: 1, Limit: 20 }) }))
vi.mock('@/utils/timeUtil', () => ({ formatTimestamp: () => '' }))
vi.mock('@/hook/useCompare/useCompare', () => ({ useCampare: (value: unknown) => value }))
vi.mock('ahooks', async () => {
  const ReactModule = await import('react')
  return {
    useCreation: (factory: () => unknown, dependencies: unknown[]) => ReactModule.useMemo(factory, dependencies),
    useMemoizedFn: <T extends (...args: any[]) => any>(callback: T) => {
      const callbackRef = ReactModule.useRef(callback)
      callbackRef.current = callback
      return ReactModule.useCallback(((...args: Parameters<T>) => callbackRef.current(...args)) as T, [])
    },
  }
})
vi.mock('@/utils/envfile', () => ({
  GetReleaseEdition: () => 'enterprise',
  PRODUCT_RELEASE_EDITION: { Yakit: 'yakit' },
  isCommunityIRify: () => false,
  isEnpriTraceIRify: () => false,
  isIRify: () => false,
}))
vi.mock('../../softwareSettings/projectUtils', () => ({ getEnvTypeByProjects: () => 'project' }))
vi.mock('../../graph/reportChartColors', () => ({ readReportChartColors: () => ({ primary: '#5470c6' }) }))
vi.mock('@/utils/openWebsite', () => ({ openABSFileLocated: vi.fn() }))
vi.mock('@/services/electronBridge', () => ({ yakitDialog: { showSaveDialog: vi.fn() } }))
vi.mock('@/utils/fileSystemDialog', () => ({ handleOpenFileSystemDialog: vi.fn() }))
vi.mock('../reportRenders/ReportVirtualPreview', () => ({ ReportVirtualPreview: () => <div>preview</div> }))
vi.mock('@/components/yakitUI/YakitCard/YakitCard', () => ({
  YakitCard: ({ title, extra, children }: any) => (
    <section>
      {title}
      {extra}
      {children}
    </section>
  ),
}))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({ children, onClick }: any) => <button onClick={onClick}>{children}</button>,
}))
vi.mock('@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu', () => ({
  YakitDropdownMenu: ({ menu, children }: any) => (
    <div>
      {children}
      <button onClick={() => menu.onClick({ key: 'word' })}>export-word</button>
    </div>
  ),
}))
vi.mock('@/components/yakitUI/YakitSpin/YakitSpin', () => ({
  YakitSpin: ({ children }: any) => <>{children}</>,
}))
vi.mock('@/components/yakitUI/YakitEmpty/YakitEmpty', () => ({ YakitEmpty: () => <div>empty</div> }))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({ YakitTag: ({ children }: any) => <>{children}</> }))
vi.mock('antd', () => ({
  Space: ({ children }: any) => <>{children}</>,
  Tooltip: ({ children }: any) => <>{children}</>,
}))
vi.mock('@/components/YakitResizeBox/YakitResizeBox', () => ({ YakitResizeBox: () => null }))
vi.mock('@/components/yakitUI/YakitResizeBox/YakitResizeBox', () => ({ YakitResizeBox: () => null }))
vi.mock('@/components/RollingLoadList/RollingLoadList', () => ({ RollingLoadList: () => null }))
vi.mock('@/components/yakitUI/YakitPopconfirm/YakitPopconfirm', () => ({ YakitPopconfirm: () => null }))
vi.mock('@/components/yakitUI/YakitEditor/YakitEditor', () => ({ YakitEditor: () => null }))
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  showYakitModal: () => ({ destroy: vi.fn() }),
}))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({ YakitModal: () => null }))
vi.mock('@/components/AutoCard', () => ({ AutoCard: () => null }))
vi.mock('../../yakRunnerCodeScan/CodeScanTaskListDrawer/CodeScanTaskListDrawer', () => ({
  CodeScanTaskList: () => null,
}))
vi.mock('../reportRenders/markdownRender', () => ({ SafeMarkdown: () => null }))
vi.mock('../reportRenders/jsonTableRender', () => ({
  FoldTable: () => null,
  JSONTableRender: () => null,
  ReportMergeTable: () => null,
  RiskTable: () => null,
}))
vi.mock('../../graph/PieGraph', () => ({ PieGraph: () => null }))
vi.mock('../../graph/BarGraph', () => ({ BarGraph: () => null }))
vi.mock('../reportRenders/EchartsInit', () => ({
  EchartsCard: () => null,
  EchartsOption: () => null,
  HollowPie: () => null,
  MultiPie: () => null,
  NightingleRose: () => null,
  StackedVerticalBar: () => null,
  VerticalOptionBar: () => null,
}))
vi.mock('../reportRenders/ReportExtendCard', () => ({ FoldHoleCard: () => null, FoldRuleCard: () => null }))
vi.mock('@/utils/eventBus/eventBus', () => ({ default: { on: vi.fn(), off: vi.fn(), emit: vi.fn() } }))

let ReportViewer: React.ComponentType<{ reportId?: number }>

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

const report = (id: number) => ({
  // 模拟真实 gRPC 响应，用数字入参搭配字符串 ID 覆盖导出及切换生命周期。
  Id: String(id),
  Hash: `hash-${id}`,
  Title: `report-${id}`,
  JsonRaw: '[]',
  From: 'test',
  Owner: 'test',
  PublishedAt: 0,
})

beforeAll(async () => {
  window.require = (() => ({ ipcRenderer: electron })) as unknown as typeof window.require
  ;({ ReportViewer } = await import('../ReportViewerPage'))
}, 60_000)

beforeEach(() => {
  electron.listeners.clear()
  electron.invoke.mockReset()
  electron.on.mockClear()
  electron.removeListener.mockClear()
  notify.mockReset()
})

describe('ReportViewer Word 导出任务生命周期', () => {
  it('切换报告时取消旧任务，并在旧调用结束前不启动新任务', async () => {
    const firstExport = deferred<any>()
    const secondExport = deferred<any>()
    electron.invoke.mockImplementation((channel: string, request?: any) => {
      if (channel === 'QueryReport') return Promise.resolve(report(request.Id))
      if (channel === 'CancelReportWord') return Promise.reject(new Error('cancel channel closed'))
      if (channel === 'ExportReportWord') return request.reportId === '1' ? firstExport.promise : secondExport.promise
      return Promise.resolve()
    })

    const view = render(<ReportViewer reportId={1} />)
    await screen.findByText('report-1')
    fireEvent.click(screen.getByRole('button', { name: 'export-word' }))
    await screen.findByRole('status')
    const firstRequest = electron.invoke.mock.calls.find(([channel]) => channel === 'ExportReportWord')?.[1]

    view.rerender(<ReportViewer reportId={2} />)
    await waitFor(() => expect(electron.invoke).toHaveBeenCalledWith('CancelReportWord', expect.any(String)))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    await screen.findByText('report-2')
    fireEvent.click(screen.getByRole('button', { name: 'export-word' }))
    fireEvent.click(screen.getByRole('button', { name: 'export-word' }))
    expect(electron.invoke.mock.calls.filter(([channel]) => channel === 'ExportReportWord')).toHaveLength(1)

    await act(async () => firstExport.resolve({ canceled: true }))
    await waitFor(() =>
      expect(electron.invoke.mock.calls.filter(([channel]) => channel === 'ExportReportWord')).toHaveLength(2),
    )
    const secondRequest = electron.invoke.mock.calls.find(
      ([channel, request]) => channel === 'ExportReportWord' && request.reportId === '2',
    )?.[1]
    expect(secondRequest).toBeDefined()

    act(() => electron.listeners.get('ReportWordProgress')?.({}, { jobId: firstRequest.jobId, stage: 'packing' }))
    expect(screen.queryByText('ReportViewerPage.wordStage_packing')).not.toBeInTheDocument()
    act(() =>
      electron.listeners.get('ReportWordProgress')?.(
        {},
        { jobId: secondRequest.jobId, stage: 'packing', completed: 1, total: 2 },
      ),
    )
    expect(screen.getByRole('status')).toHaveTextContent('(1/2)')

    await act(async () => secondExport.resolve({ ok: true }))
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith('success', 'ReportViewerPage.exportSuccess')
  })

  it('快速切回原报告时不重新展示已取消任务的迟到进度', async () => {
    const activeExport = deferred<any>()
    electron.invoke.mockImplementation((channel: string, request?: any) => {
      if (channel === 'QueryReport') return Promise.resolve(report(request.Id))
      if (channel === 'CancelReportWord') return Promise.resolve({ ok: true })
      if (channel === 'ExportReportWord') return activeExport.promise
      return Promise.resolve()
    })

    const view = render(<ReportViewer reportId={1} />)
    await screen.findByText('report-1')
    fireEvent.click(screen.getByRole('button', { name: 'export-word' }))
    const request = electron.invoke.mock.calls.find(([channel]) => channel === 'ExportReportWord')?.[1]
    view.rerender(<ReportViewer reportId={2} />)
    view.rerender(<ReportViewer reportId={1} />)
    await screen.findByText('report-1')

    act(() =>
      electron.listeners.get('ReportWordProgress')?.({}, { jobId: request.jobId, stage: 'packing', completed: 1 }),
    )
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    await act(async () => activeExport.resolve({ canceled: true }))
    expect(notify).not.toHaveBeenCalled()
  })

  it('等待旧任务结束期间卸载时不会启动新的导出', async () => {
    const activeExport = deferred<any>()
    electron.invoke.mockImplementation((channel: string, request?: any) => {
      if (channel === 'QueryReport') return Promise.resolve(report(request.Id))
      if (channel === 'CancelReportWord') return Promise.resolve({ ok: true })
      if (channel === 'ExportReportWord') return activeExport.promise
      return Promise.resolve()
    })

    const view = render(<ReportViewer reportId={1} />)
    await screen.findByText('report-1')
    fireEvent.click(screen.getByRole('button', { name: 'export-word' }))
    view.rerender(<ReportViewer reportId={2} />)
    await screen.findByText('report-2')
    fireEvent.click(screen.getByRole('button', { name: 'export-word' }))
    view.unmount()

    await act(async () => activeExport.resolve({ canceled: true }))
    expect(electron.invoke.mock.calls.filter(([channel]) => channel === 'ExportReportWord')).toHaveLength(1)
  })

  it('等待期间切走再切回同一报告时不会恢复过期的排队请求', async () => {
    const activeExport = deferred<any>()
    electron.invoke.mockImplementation((channel: string, request?: any) => {
      if (channel === 'QueryReport') return Promise.resolve(report(request.Id))
      if (channel === 'CancelReportWord') return Promise.resolve({ ok: true })
      if (channel === 'ExportReportWord') return activeExport.promise
      return Promise.resolve()
    })

    const view = render(<ReportViewer reportId={1} />)
    await screen.findByText('report-1')
    fireEvent.click(screen.getByRole('button', { name: 'export-word' }))
    view.rerender(<ReportViewer reportId={2} />)
    await screen.findByText('report-2')
    fireEvent.click(screen.getByRole('button', { name: 'export-word' }))
    view.rerender(<ReportViewer reportId={1} />)
    view.rerender(<ReportViewer reportId={2} />)
    await screen.findByText('report-2')

    await act(async () => activeExport.resolve({ canceled: true }))
    expect(electron.invoke.mock.calls.filter(([channel]) => channel === 'ExportReportWord')).toHaveLength(1)
  })

  it.each([
    ['成功和警告', (job: ReturnType<typeof deferred<any>>) => job.resolve({ ok: true, warnings: ['late'] })],
    ['失败', (job: ReturnType<typeof deferred<any>>) => job.reject(new Error('late failure'))],
  ])('新报告查询期间忽略已取消旧任务的迟到%s', async (_label, settle) => {
    const activeExport = deferred<any>()
    const secondQuery = deferred<any>()
    electron.invoke.mockImplementation((channel: string, request?: any) => {
      if (channel === 'QueryReport') return request.Id === 1 ? Promise.resolve(report(1)) : secondQuery.promise
      if (channel === 'CancelReportWord') return Promise.resolve({ ok: true })
      if (channel === 'ExportReportWord') return activeExport.promise
      return Promise.resolve()
    })

    const view = render(<ReportViewer reportId={1} />)
    await screen.findByText('report-1')
    fireEvent.click(screen.getByRole('button', { name: 'export-word' }))
    const request = electron.invoke.mock.calls.find(([channel]) => channel === 'ExportReportWord')?.[1]
    view.rerender(<ReportViewer reportId={2} />)

    act(() =>
      electron.listeners.get('ReportWordProgress')?.({}, { jobId: request.jobId, stage: 'packing', completed: 3 }),
    )
    await act(async () => settle(activeExport))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(notify).not.toHaveBeenCalled()

    await act(async () => secondQuery.resolve(report(2)))
    await screen.findByText('report-2')
  })

  it('取消选择报告时取消活动任务', async () => {
    const activeExport = deferred<any>()
    electron.invoke.mockImplementation((channel: string, request?: any) => {
      if (channel === 'QueryReport') return Promise.resolve(report(request.Id))
      if (channel === 'CancelReportWord') return Promise.resolve({ ok: true })
      if (channel === 'ExportReportWord') return activeExport.promise
      return Promise.resolve()
    })

    const view = render(<ReportViewer reportId={1} />)
    await screen.findByText('report-1')
    fireEvent.click(screen.getByRole('button', { name: 'export-word' }))
    const request = electron.invoke.mock.calls.find(([channel]) => channel === 'ExportReportWord')?.[1]
    view.rerender(<ReportViewer reportId={undefined} />)

    await waitFor(() => expect(electron.invoke).toHaveBeenCalledWith('CancelReportWord', request.jobId))
    await act(async () => activeExport.resolve({ canceled: true }))
    expect(notify).not.toHaveBeenCalled()
  })

  it('当前报告的未取消任务失败时仍显示错误通知', async () => {
    const activeExport = deferred<any>()
    electron.invoke.mockImplementation((channel: string, request?: any) => {
      if (channel === 'QueryReport') return Promise.resolve(report(request.Id))
      if (channel === 'ExportReportWord') return activeExport.promise
      return Promise.resolve()
    })

    render(<ReportViewer reportId={1} />)
    await screen.findByText('report-1')
    fireEvent.click(screen.getByRole('button', { name: 'export-word' }))
    await act(async () => activeExport.reject(new Error('packing failed')))

    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith('error', 'ReportViewerPage.wordFailed')
  })
})
