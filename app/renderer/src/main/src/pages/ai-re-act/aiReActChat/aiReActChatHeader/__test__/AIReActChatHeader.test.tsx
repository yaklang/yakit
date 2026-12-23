import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import { AIReActChatHeader } from '../AIReActChatHeader'

const store = createStore(() => ({
  chatElements: [],
  currentChatStatus: { questionID: '' },
  sessionTaskList: [] as { task_id: string }[],
}))

vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => store,
  useCurrentRawData: () => ({ contents: new Map() }),
}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentSessionId', () => ({ default: () => 'session-1' }))
vi.mock('@/pages/ai-re-act/hooks/useAIItemKind', () => ({ default: () => vi.fn() }))
vi.mock('@/pages/ai-agent/useContext/useStore', () => ({ default: () => ({ setting: {} }) }))
vi.mock('@/pages/ai-agent/historyChat/HistoryChat', () => ({ default: () => null }))
vi.mock('../../aiReActChatFocusModeTag/AIReActChatFocusModeTag', () => ({ default: () => null }))
vi.mock('@/components/historyAIReActChat/TaskDetailsPopover', () => ({
  default: () => <button>任务详情</button>,
}))

afterEach(() => {
  cleanup()
  store.setState({ currentChatStatus: { questionID: '' }, sessionTaskList: [] })
})

describe('AIReActChatHeader 任务详情入口', () => {
  it('没有任务时隐藏，恢复历史任务索引后显示，清空后重新隐藏', () => {
    render(<AIReActChatHeader isShowRetract externalParameters={{ rightIcon: { taskDetails: true } }} />)
    const entry = () => screen.queryByRole('button', { name: '任务详情' })
    expect(entry()).not.toBeInTheDocument()
    act(() => store.setState({ sessionTaskList: [{ task_id: 'history' }] }))
    expect(entry()).toBeInTheDocument()
    act(() => store.setState({ sessionTaskList: [] }))
    expect(entry()).not.toBeInTheDocument()
  })

  it('当前任务仍有入口，外部未开启任务详情时有历史数据也不显示', () => {
    store.setState({ currentChatStatus: { questionID: 'active' } })
    const { rerender } = render(
      <AIReActChatHeader isShowRetract externalParameters={{ rightIcon: { taskDetails: true } }} />,
    )
    expect(screen.getByRole('button', { name: '任务详情' })).toBeInTheDocument()
    act(() => store.setState({ currentChatStatus: { questionID: '' }, sessionTaskList: [{ task_id: 'history' }] }))
    rerender(<AIReActChatHeader isShowRetract externalParameters={{ rightIcon: { taskDetails: false } }} />)
    expect(screen.queryByRole('button', { name: '任务详情' })).not.toBeInTheDocument()
  })
})
