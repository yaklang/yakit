import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import { AIContextResourceStats } from '../AIContextResourceStats'

const snapshotStore = createStore(() => ({
  sessionSnapshot: undefined as Record<string, unknown> | undefined,
}))

vi.mock('../../../hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => snapshotStore,
  useCurrentRawData: () => ({ loadedSkills: { skills: [], total: 0 } }),
}))

vi.mock('../AIContextResourceStats.module.scss', () => ({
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
  ColorsToolIcon: () => <span>tool-icon</span>,
  ColorsSkillIcon: () => <span>skill-icon</span>,
  ColorsKnowledgeBaseIcon: () => <span>kb-icon</span>,
  ColorsFileSystemIcon: () => <span>file-icon</span>,
}))

vi.mock('@yakit-libs/yakit-ui-icons/colorful', () => ({
  ChromeBrowserColorful: () => <span>browser-icon</span>,
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        'AIRightPanel.loadedResources': '已加载资源',
        'AIRightPanel.toolCalls': '工具调用',
        'AIRightPanel.toolCallSuccess': '成功',
        'AIRightPanel.toolCallFailed': '失败',
        'AIRightPanel.skills': '技能',
        'AIRightPanel.knowledgeBases': '知识库',
        'AIRightPanel.mentionFiles': '@文件',
        'AIRightPanel.browsers': '浏览器',
      }
      return map[key] ?? key
    },
  }),
}))

describe('AIContextResourceStats', () => {
  it('快照全空时仍展示技能入口，计数为 0', () => {
    snapshotStore.setState({ sessionSnapshot: undefined })
    const onOpenResource = vi.fn()
    render(<AIContextResourceStats onOpenResource={onOpenResource} />)
    expect(screen.getByText('已加载资源')).toBeInTheDocument()
    expect(screen.getByText('技能').parentElement).toHaveTextContent('0')
    fireEvent.click(screen.getByText('技能'))
    expect(onOpenResource).toHaveBeenCalledWith('skills')
  })

  it('按 session_snapshot 展示工具/技能/知识库/@文件/浏览器计数', () => {
    snapshotStore.setState({
      sessionSnapshot: {
        execution: { tool_call_total: 17, tool_call_success: 16, tool_call_failed: 1 },
        capabilities: [
          { name: 's1', type: 'skill', stage: 'loaded', position: 'Dynamic' },
          { name: 's2', type: 'skill', stage: 'loaded', position: 'Dynamic' },
        ],
        attached_resources: {
          knowledge_bases: [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }, { name: 'e' }],
          files: Array.from({ length: 8 }, (_, index) => ({ path: `/f${index}` })),
          browsers: [{ device_id: 'b1' }],
        },
        background_processes: [
          { type: 'browser', process_id: 'p1', process_name: 'rod', status: 'running', started_at: 1 },
        ],
      },
    })
    const onOpenResource = vi.fn()
    render(<AIContextResourceStats onOpenResource={onOpenResource} />)
    expect(screen.getByText('已加载资源')).toBeInTheDocument()
    expect(screen.getByText('工具调用').parentElement).toHaveTextContent('17')
    expect(screen.getByText('成功').parentElement).toHaveTextContent('16')
    expect(screen.getByText('失败').parentElement).toHaveTextContent('1')
    expect(screen.getByText('技能').parentElement).toHaveTextContent('2')
    expect(screen.getByText('知识库').parentElement).toHaveTextContent('5')
    expect(screen.getByText('@文件').parentElement).toHaveTextContent('8')
    expect(screen.getByText('浏览器').parentElement).toHaveTextContent('2')
    fireEvent.click(screen.getByText('工具调用'))
    fireEvent.click(screen.getByText('技能'))
    fireEvent.click(screen.getByText('知识库'))
    fireEvent.click(screen.getByText('@文件'))
    fireEvent.click(screen.getByText('浏览器'))
    expect(onOpenResource.mock.calls.map((call) => call[0])).toEqual([
      'tools',
      'skills',
      'knowledge',
      'files',
      'browsers',
    ])
  })

  it('工具/知识库/@文件/浏览器为 0 时不展示，技能为 0 仍保留入口', () => {
    snapshotStore.setState({
      sessionSnapshot: {
        execution: { tool_call_total: 0, tool_call_success: 0, tool_call_failed: 0 },
        capabilities: [],
        attached_resources: { knowledge_bases: [], files: [], browsers: [] },
      },
    })
    const { rerender } = render(<AIContextResourceStats onOpenResource={vi.fn()} />)
    expect(screen.getByText('已加载资源')).toBeInTheDocument()
    expect(screen.getByText('技能').parentElement).toHaveTextContent('0')
    expect(screen.queryByText('工具调用')).not.toBeInTheDocument()
    expect(screen.queryByText('知识库')).not.toBeInTheDocument()
    expect(screen.getByText('技能').closest('.card')).toHaveClass('card-span')

    snapshotStore.setState({
      sessionSnapshot: {
        capabilities: [
          { name: 's1', type: 'skill', stage: 'loaded', position: 'Dynamic' },
          { name: 's2', type: 'skill', stage: 'loaded', position: 'Dynamic' },
        ],
        attached_resources: {
          knowledge_bases: [{ name: 'kb' }],
          files: [{ path: '/a' }],
          browsers: [],
        },
      },
    })
    rerender(<AIContextResourceStats onOpenResource={vi.fn()} />)
    expect(screen.getByText('已加载资源')).toBeInTheDocument()
    expect(screen.queryByText('工具调用')).not.toBeInTheDocument()
    expect(screen.queryByText('浏览器')).not.toBeInTheDocument()
    expect(screen.getByText('技能').parentElement).toHaveTextContent('2')
    expect(screen.getByText('知识库').parentElement).toHaveTextContent('1')
    const fileCard = screen.getByText('@文件').closest('.card')
    expect(fileCard).toHaveClass('card-span')
    expect(screen.getByText('技能').closest('.card')).not.toHaveClass('card-span')
  })
})
