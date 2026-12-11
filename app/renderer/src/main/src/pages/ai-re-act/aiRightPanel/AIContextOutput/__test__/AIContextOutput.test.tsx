import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import emiter from '@/utils/eventBus/eventBus'
import { AIContextOutput } from '../AIContextOutput'

const { queryRisks } = vi.hoisted(() => ({ queryRisks: vi.fn() }))
const rawData = { riskRunTimeIDs: [] as string[] }
const fileStore = createStore(() => ({
  grpcFolders: [
    { path: 'dir', isFolder: true },
    ...Array.from({ length: 9 }, (_, index) => ({ path: `file-${index}.txt`, isFolder: false })),
  ],
  riskTabUpdate: 0,
}))

vi.mock('../../../hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => fileStore,
  useCurrentRawData: () => rawData,
}))
vi.mock('../queryRiskPreviews', () => ({
  queryRiskPreviews: (...args: unknown[]) => queryRisks(...args),
}))

vi.mock('../AIContextOutput.module.scss', () => ({
  default: new Proxy(
    {},
    {
      get: (_target, key) => String(key),
    },
  ),
}))

vi.mock('../../AIContextCollapse/AIContextCollapse', () => ({
  AIContextCollapse: ({ title, children }: { title: string; children: ReactNode }) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}))

vi.mock('@/pages/ai-agent/aiChatWelcome/icon', () => ({
  ColorsRiskIcon: () => <span>risk-icon</span>,
  ColorsFlowIcon: () => <span>flow-icon</span>,
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string, options?: { count?: number }) => {
      const map: Record<string, string> = {
        'AIRightPanel.sessionOutput': '本次产出',
        'AIRightPanel.trafficStats': '流量统计',
        'AIRightPanel.total': '总数',
        'AIRightPanel.aiFiles': 'AI 文件',
        'AIRightPanel.riskLevelSerious': '严重',
        'AIRightPanel.riskLevelHigh': '高危',
        'AIRightPanel.riskLevelMedium': '中危',
        'AIRightPanel.riskLevelLow': '低危',
      }
      if (key === 'AIRightPanel.foundRisks') return `发现 ${options?.count ?? 0} 个漏洞`
      return map[key] ?? key
    },
  }),
}))

describe('AIContextOutput', () => {
  it('展示漏洞摘要、预览列表、流量统计和与 AI Artifacts 一致的文件数量', () => {
    render(
      <AIContextOutput
        executionData={{
          http_flow_count: 5,
          risk_level_count: { critical: 4, high: 6, warning: 1, low: 3, info: 5, other: 3, total: 22 },
        }}
      />,
    )
    expect(screen.getByText('本次产出')).toBeInTheDocument()
    expect(screen.getByText('发现 22 个漏洞')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByText('6')).toBeInTheDocument()
    expect(screen.getByText('1')).toBeInTheDocument()
    expect(screen.getByText('流量统计')).toBeInTheDocument()
    expect(screen.getAllByText('总数')).toHaveLength(2)
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.getByText('AI 文件')).toBeInTheDocument()
    expect(screen.getByText('9')).toBeInTheDocument()
  })

  it('点击漏洞摘要和流量统计切换对应工作区，点击 AI 文件打开面板', () => {
    const emit = vi.spyOn(emiter, 'emit')
    const onOpenAIFiles = vi.fn()
    render(
      <AIContextOutput
        executionData={{ http_flow_count: 5, risk_level_count: { total: 1 } }}
        onOpenAIFiles={onOpenAIFiles}
      />,
    )
    fireEvent.click(screen.getByText('发现 1 个漏洞'))
    expect(emit).toHaveBeenCalledWith('switchAIActTab', JSON.stringify({ key: 'risk' }))
    fireEvent.click(screen.getByText('流量统计'))
    expect(emit).toHaveBeenCalledWith('switchAIActTab', JSON.stringify({ key: 'http' }))
    fireEvent.click(screen.getByText('AI 文件'))
    expect(onOpenAIFiles).toHaveBeenCalledTimes(1)
    emit.mockRestore()
  })

  it('漏洞预览列表展示 QueryRisks 返回的标题', async () => {
    rawData.riskRunTimeIDs = ['runtime-1']
    queryRisks.mockResolvedValueOnce({
      Data: [
        { Id: 85, Title: 'MS 默认账户', TitleVerbose: '', Severity: 'low' },
        { Id: 84, Title: 'Brother', TitleVerbose: 'Brother 打印机未授权', Severity: 'warning' },
      ],
    })
    render(<AIContextOutput executionData={{ risk_level_count: { low: 1, warning: 1, total: 2 } }} />)
    expect(await screen.findByText('MS 默认账户')).toBeInTheDocument()
    expect(screen.getByText('Brother 打印机未授权')).toBeInTheDocument()
    expect(screen.getByText('低危')).toBeInTheDocument()
    expect(screen.getByText('中危')).toBeInTheDocument()
    await waitFor(() => expect(queryRisks).toHaveBeenCalled())
    const emit = vi.spyOn(emiter, 'emit')
    fireEvent.click(screen.getByText('MS 默认账户'))
    expect(emit).toHaveBeenCalledWith('switchAIActTab', JSON.stringify({ key: 'risk', focusRiskId: '85' }))
    emit.mockRestore()
    rawData.riskRunTimeIDs = []
  })

  it('预览按会话 runtime 查询，计数用传入的 executionData', async () => {
    queryRisks.mockReset()
    rawData.riskRunTimeIDs = ['session-runtime']
    queryRisks.mockResolvedValueOnce({
      Data: [{ Id: 1, Title: '会话漏洞', TitleVerbose: '', Severity: 'low' }],
    })
    try {
      render(<AIContextOutput executionData={{ http_flow_count: 15, risk_level_count: { total: 3 } }} />)
      expect(screen.getByText('发现 3 个漏洞')).toBeInTheDocument()
      expect(screen.getByText('15')).toBeInTheDocument()
      expect(await screen.findByText('会话漏洞')).toBeInTheDocument()
      await waitFor(() => expect(queryRisks).toHaveBeenCalledWith(['session-runtime'], 3))
    } finally {
      rawData.riskRunTimeIDs = []
    }
  })

  it('total 缺失且部分等级缺失时仍按等级之和展示风险卡片', () => {
    render(<AIContextOutput executionData={{ risk_level_count: { critical: 2, warning: 1 } }} />)
    expect(screen.getByText('发现 3 个漏洞')).toBeInTheDocument()
  })

  it('没有漏洞、流量或 AI 文件时不展示本次产出', () => {
    fileStore.setState({ grpcFolders: [] })
    render(<AIContextOutput executionData={{ http_flow_count: 0, risk_level_count: { total: 0 } }} />)
    expect(screen.queryByText('本次产出')).not.toBeInTheDocument()
    fileStore.setState({
      grpcFolders: [
        { path: 'dir', isFolder: true },
        ...Array.from({ length: 9 }, (_, index) => ({ path: `file-${index}.txt`, isFolder: false })),
      ],
    })
  })

  it('没有流量时 AI 文件占整行，没有漏洞卡片', () => {
    render(<AIContextOutput executionData={{ http_flow_count: 0, risk_level_count: { total: 0 } }} />)
    expect(screen.getByText('本次产出')).toBeInTheDocument()
    expect(screen.queryByText(/发现 \d+ 个漏洞/)).not.toBeInTheDocument()
    expect(screen.queryByText('流量统计')).not.toBeInTheDocument()
    expect(screen.getByText('AI 文件')).toBeInTheDocument()
    expect(screen.getByText('9')).toBeInTheDocument()
  })

  it('没有 AI 文件时流量占整行', () => {
    fileStore.setState({ grpcFolders: [] })
    render(<AIContextOutput executionData={{ http_flow_count: 5, risk_level_count: { total: 0 } }} />)
    expect(screen.queryByText(/发现 \d+ 个漏洞/)).not.toBeInTheDocument()
    expect(screen.getByText('流量统计')).toBeInTheDocument()
    expect(screen.queryByText('AI 文件')).not.toBeInTheDocument()
    fileStore.setState({
      grpcFolders: [
        { path: 'dir', isFolder: true },
        ...Array.from({ length: 9 }, (_, index) => ({ path: `file-${index}.txt`, isFolder: false })),
      ],
    })
  })
})
