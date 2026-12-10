import { fireEvent, render, screen, waitFor, waitForElementToBeRemoved } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { YakitRoute } from '@/enums/yakitRoute'
import emiter from '@/utils/eventBus/eventBus'
import { AIContextHeader, useAIContextHeaderActions } from '../AIContextHeader'

const HeaderHost = (props: { small?: boolean }) => {
  const actions = useAIContextHeaderActions()
  return (
    <>
      <AIContextHeader {...props} actions={actions} />
      {actions.exportModal}
    </>
  )
}

const mocks = vi.hoisted(() => ({
  activeChat: undefined as { Id?: string; SessionID?: string } | undefined,
  openLog: vi.fn(),
  exportLogs: vi.fn(),
  notify: vi.fn(),
  failed: vi.fn(),
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string, vars?: { error?: string }) => (vars?.error ? `${key}:${vars.error}` : key),
  }),
}))
vi.mock('@/pages/ai-agent/useContext/useStore', () => ({
  default: () => ({ activeChat: mocks.activeChat }),
}))
vi.mock('@/hook/useAiChatLog/useAiChatLog.ts', () => ({
  default: () => ({ onOpenLogWindow: mocks.openLog }),
}))
vi.mock('@/pages/ai-agent/grpc', () => ({
  grpcExportAILogs: (...args: unknown[]) => mocks.exportLogs(...args),
}))
vi.mock('@/utils/notification', () => ({
  yakitNotify: (...args: unknown[]) => mocks.notify(...args),
  failed: (...args: unknown[]) => mocks.failed(...args),
}))
vi.mock('@/pages/ai-agent/components/ExportAILogsModal/ExportAILogsModal', () => ({
  ExportAILogsModal: ({
    visible,
    onOk,
    onCancel,
    loading,
  }: {
    visible: boolean
    onOk: (data: { types: string[]; outputPath: string }) => void
    onCancel: () => void
    loading?: boolean
  }) =>
    visible ? (
      <div>
        <span>{loading ? 'exporting' : 'export-idle'}</span>
        <button type="button" onClick={() => onOk({ types: ['timeline'], outputPath: '/tmp/log' })}>
          confirm-export
        </button>
        <button type="button" onClick={onCancel}>
          cancel-export
        </button>
      </div>
    ) : null,
}))

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.activeChat = { Id: '1', SessionID: 'session-1' }
  mocks.exportLogs.mockResolvedValue(undefined)
})

describe('AIContextHeader', () => {
  it('小屏不渲染标题栏', () => {
    const { container } = render(<HeaderHost small />)
    expect(container).toBeEmptyDOMElement()
  })

  it('三个入口悬停展示 Tooltip', async () => {
    render(<HeaderHost />)
    const hoverTooltip = async (label: string) => {
      if (screen.queryByRole('tooltip')) {
        await waitForElementToBeRemoved(() => screen.queryByRole('tooltip'))
      }
      fireEvent.mouseEnter(screen.getByRole('button', { name: label }))
      await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent(label))
      fireEvent.mouseLeave(screen.getByRole('button', { name: label }))
    }
    await hoverTooltip('AIRightPanel.viewLog')
    await hoverTooltip('AIRightPanel.exportLog')
    await hoverTooltip('AIRightPanel.aiSettings')
  })

  it('三个入口分别打开日志、导出和设置', () => {
    const emit = vi.spyOn(emiter, 'emit')
    render(<HeaderHost />)
    fireEvent.click(screen.getByRole('button', { name: 'AIRightPanel.viewLog' }))
    expect(mocks.openLog).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'AIRightPanel.exportLog' }))
    expect(screen.getByText('export-idle')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'AIRightPanel.aiSettings' }))
    expect(emit).toHaveBeenCalledWith(
      'openPage',
      JSON.stringify({ route: YakitRoute.Settings, params: { anchor: 'ai-config' } }),
    )
  })

  it('没有活动会话时导出失败提示', async () => {
    mocks.activeChat = undefined
    render(<HeaderHost />)
    fireEvent.click(screen.getByRole('button', { name: 'AIRightPanel.exportLog' }))
    fireEvent.click(screen.getByRole('button', { name: 'confirm-export' }))
    expect(mocks.failed).toHaveBeenCalledWith('AIChatContent.noActiveChat')
    expect(mocks.exportLogs).not.toHaveBeenCalled()
  })

  it('导出成功关闭弹窗，失败提示并收尾 loading', async () => {
    render(<HeaderHost />)
    fireEvent.click(screen.getByRole('button', { name: 'AIRightPanel.exportLog' }))
    fireEvent.click(screen.getByRole('button', { name: 'confirm-export' }))
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('success', 'YakitNotification.exportSuccess'))
    expect(screen.queryByText('export-idle')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'AIRightPanel.exportLog' }))
    mocks.exportLogs.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'confirm-export' }))
    await waitFor(() =>
      expect(mocks.failed).toHaveBeenCalledWith(expect.stringContaining('YakitNotification.exportFailed')),
    )
    expect(await screen.findByText('export-idle')).toBeInTheDocument()
  })
})
