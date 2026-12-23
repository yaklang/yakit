import { ipcRendererMock as ipc, resetIpcMocks } from '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useEditorHeaderVisibility } from '@/store/editorHeaderVisibility'
import { FuzzableParamList } from '../FuzzableParamList'
import { HTTPFlowMiniTable } from '../HTTPFlowMiniTable'

const mocks = vi.hoisted(() => ({
  columns: [] as any[],
  pipelineRenders: 0,
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))
vi.mock('@/components/TableVirtualResize/TableVirtualResize', () => ({
  TableVirtualResize: ({ columns, data }: any) => (
    <div>
      {data.map((row: any) => (
        <div key={row.key}>
          {columns.map((column: any) =>
            column.render ? <div key={column.dataKey}>{column.render(row[column.dataKey], row)}</div> : null,
          )}
        </div>
      ))}
    </div>
  ),
}))
vi.mock('@/components/yakitUI/YakitPopconfirm/YakitPopconfirm', () => ({
  YakitPopconfirm: ({ onConfirm, children }: any) => <div onClick={onConfirm}>{children}</div>,
}))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({
  YakitTag: ({ children }: any) => <span>{children}</span>,
}))
vi.mock('../HTTPFlowTable/HTTPFlowTable', () => ({
  StatusCodeToColor: () => 'red',
  onExpandHTTPFlow: vi.fn(),
}))
vi.mock('../../alibaba/ali-react-table-dist', () => {
  const pipeline: any = {
    input(options: any) {
      mocks.columns = options.columns
      mocks.pipelineRenders += 1
      return pipeline
    },
    primaryKey() {
      return pipeline
    },
    use() {
      return pipeline
    },
    getProps() {
      return {}
    },
  }
  return {
    BaseTable: () => null,
    features: {
      columnResize: () => ({}),
      columnHover: () => ({}),
      tips: () => ({}),
      sort: () => ({}),
    },
    useTablePipeline: () => pipeline,
  }
})
vi.mock('@/utils/inputUtil', () => ({ CopyableField: () => null }))
vi.mock('@/utils/showModal', () => ({ showDrawer: vi.fn() }))
vi.mock('ahooks', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useInViewport: () => [true],
  useDebounceFn: (fn: (...args: any[]) => any) => ({ run: fn }),
}))

const originalHidden = useEditorHeaderVisibility.getState().hidden

beforeEach(() => {
  vi.clearAllMocks()
  resetIpcMocks()
  mocks.columns = []
  mocks.pipelineRenders = 0
})
afterEach(() => {
  cleanup()
  useEditorHeaderVisibility.setState({ hidden: originalHidden })
})

describe('sendToWebFuzzer entries inherit shared request visibility', () => {
  it('FuzzableParamList sends the parameter template through send-to-tab', async () => {
    useEditorHeaderVisibility.setState({ hidden: { request: true, response: false } })
    const onSend = vi.fn()
    const template = 'GET /api?x=1 HTTP/1.1\r\nAccept: */*\r\n\r\n'
    render(
      <FuzzableParamList
        data={[
          {
            ParamName: 'x',
            Position: 'get',
            OriginValue: new TextEncoder().encode('1'),
            AutoTemplate: new TextEncoder().encode(template),
            IsHTTPS: true,
          },
        ]}
        sendToWebFuzzer={onSend}
      />,
    )
    await waitFor(() => expect(screen.getByText('FuzzableParamList.fuzzTestParameter')).toBeInTheDocument())
    fireEvent.click(screen.getByText('FuzzableParamList.fuzzTestParameter'))
    await waitFor(() =>
      expect(ipc.invoke).toHaveBeenCalledWith('send-to-tab', {
        type: 'fuzzer',
        data: expect.objectContaining({
          isHttps: true,
          request: template,
          requestHeadersHidden: true,
        }),
      }),
    )
    expect(onSend).toHaveBeenCalledOnce()
  })

  it('HTTPFlowMiniTable sends a selected row through send-to-tab', async () => {
    useEditorHeaderVisibility.setState({ hidden: { request: true, response: false } })
    const request = 'POST /mini HTTP/1.1\r\nAccept: */*\r\n\r\n'
    const flow = { Hash: 'h1', Id: 1, IsHTTPS: true, Request: new TextEncoder().encode(request) }
    ipc.invoke.mockImplementation((channel: string) =>
      channel === 'QueryHTTPFlows'
        ? Promise.resolve({ Data: [flow], Pagination: { Page: 1, PageSize: 10, Total: 1 }, Total: 1 })
        : Promise.resolve(undefined),
    )
    render(<HTTPFlowMiniTable source="mitm" filter={{}} onTotal={vi.fn()} onSendToWebFuzzer={vi.fn()} />)
    await waitFor(() => expect(mocks.pipelineRenders).toBeGreaterThan(1))
    const actionColumn = mocks.columns.find((column) => column.name === 'YakitTable.action')
    const view = render(<>{actionColumn.render(flow.Hash)}</>)
    fireEvent.click(view.getByRole('button', { name: 'HTTPFlowMiniTable.sendToWebFuzzer' }))
    await waitFor(() =>
      expect(ipc.invoke).toHaveBeenLastCalledWith('send-to-tab', {
        type: 'fuzzer',
        data: expect.objectContaining({
          isHttps: true,
          request,
          requestHeadersHidden: true,
        }),
      }),
    )
  })
})
