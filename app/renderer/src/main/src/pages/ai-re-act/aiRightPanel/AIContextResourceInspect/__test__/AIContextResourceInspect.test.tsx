import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { createStore } from 'zustand/vanilla'
import { describe, expect, it, vi } from 'vitest'
import { AIChatQSDataTypeEnum } from '../../../hooks/aiRender'
import { AIContextResourceInspect } from '../AIContextResourceInspect'

const contents = new Map([
  [
    'ok',
    {
      id: 'ok',
      type: AIChatQSDataTypeEnum.TOOL_RESULT,
      data: {
        toolName: 'http',
        toolDescription: '请求',
        startTimeMS: 1,
        verboseName: { Zh: 'HTTP', En: 'HTTP' },
        tool: { status: 'success', summary: '', execError: '' },
      },
    },
  ],
  [
    'bad',
    {
      id: 'bad',
      type: AIChatQSDataTypeEnum.TOOL_RESULT,
      data: {
        toolName: 'scan',
        toolDescription: '扫描',
        startTimeMS: 2,
        verboseName: { Zh: '', En: '' },
        tool: { status: 'failed', summary: '', execError: '超时' },
      },
    },
  ],
  [
    'cancel',
    {
      id: 'cancel',
      type: AIChatQSDataTypeEnum.TOOL_RESULT,
      data: {
        toolName: 'stop',
        toolDescription: '',
        startTimeMS: 3,
        verboseName: { Zh: '停止', En: 'stop' },
        tool: { status: 'user_cancelled', summary: '', execError: '' },
      },
    },
  ],
])

const snapshotStore = createStore(() => ({ items: {} }))
const rawData: { contents?: Map<string, unknown> } = { contents }

vi.mock('../../../hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => snapshotStore,
  useCurrentRawData: () => rawData,
}))

vi.mock('@/pages/KnowledgeBase/hooks/useKnowledgeBase', () => ({
  useKnowledgeBase: (selector: (state: { knowledgeBases: [] }) => unknown) => selector({ knowledgeBases: [] }),
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string) => (key === 'AIRightPanel.toolCallFailed' ? '失败' : '成功'),
  }),
}))

vi.mock('@/components/yakitUI/YakitEmpty/YakitEmpty', () => ({
  YakitEmpty: () => <div>暂无数据</div>,
}))

vi.mock('react-virtuoso', () => ({
  Virtuoso: (props: { data?: { key: string }[]; itemContent: (index: number, row: { key: string }) => ReactNode }) => (
    <div>
      {props.data?.map((row, index) => (
        <div key={row.key}>{props.itemContent(index, row)}</div>
      ))}
    </div>
  ),
}))

describe('AIContextResourceInspect', () => {
  it('工具调用按成功/失败筛选行，并回调标题计数', () => {
    rawData.contents = contents
    const onTotalChange = vi.fn()
    const view = render(
      <AIContextResourceInspect pane="tool-calls" toolCallFilter="success" onTotalChange={onTotalChange} />,
    )
    expect(screen.getByText('HTTP')).toBeInTheDocument()
    expect(screen.queryByText('scan')).not.toBeInTheDocument()
    expect(screen.queryByText('停止')).not.toBeInTheDocument()
    expect(screen.queryByText('暂无数据')).not.toBeInTheDocument()
    expect(onTotalChange).toHaveBeenLastCalledWith(1)

    view.rerender(<AIContextResourceInspect pane="tool-calls" toolCallFilter="failed" onTotalChange={onTotalChange} />)
    expect(screen.queryByText('HTTP')).not.toBeInTheDocument()
    expect(screen.getByText('scan')).toBeInTheDocument()
    expect(screen.getByText('停止')).toBeInTheDocument()
    expect(onTotalChange).toHaveBeenLastCalledWith(2)
  })

  it('当前筛选没有工具调用时展示空态并回调 0', () => {
    rawData.contents = new Map()
    const onTotalChange = vi.fn()
    render(<AIContextResourceInspect pane="tool-calls" toolCallFilter="success" onTotalChange={onTotalChange} />)
    expect(screen.getByText('暂无数据')).toBeInTheDocument()
    expect(onTotalChange).toHaveBeenLastCalledWith(0)
  })
})
