import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import { yakitNotify } from '@/utils/notification'
import TaskDetailsPopover from '../TaskDetailsPopover'

const store = createStore(() => ({
  currentChatStatus: { questionID: '' },
  sessionTaskList: [] as { task_id: string }[],
}))

vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', () => ({ useCurrentStore: () => store }))
vi.mock('@/pages/ai-re-act/hooks/useCurrentSessionId', () => ({ default: () => 'session-1' }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/pages/ai-agent/chatTemplate/aiTaskExecutionDetails/AITaskExecutionDetails', () => ({
  AITaskExecutionDetails: ({ taskId }: { taskId: string }) => <output data-testid="task-id">{taskId}</output>,
}))

afterEach(() => {
  cleanup()
  store.setState({ currentChatStatus: { questionID: '' }, sessionTaskList: [] })
  vi.clearAllMocks()
})

describe('TaskDetailsPopover', () => {
  it.each([
    ['', 'latest'],
    ['active', 'active'],
  ])('点击时优先使用当前问题 %j，空闲时取最近的历史任务', async (questionID, expected) => {
    render(<TaskDetailsPopover />)
    store.setState({ currentChatStatus: { questionID }, sessionTaskList: [{ task_id: 'old' }, { task_id: 'latest' }] })
    fireEvent.click(screen.getByRole('button'))
    expect(await screen.findByTestId('task-id')).toHaveTextContent(expected)
    expect(yakitNotify).not.toHaveBeenCalled()
  })

  it('没有任务时提示且不打开详情，任务到达后可再次点击打开', async () => {
    render(<TaskDetailsPopover />)
    fireEvent.click(screen.getByRole('button'))
    expect(yakitNotify).toHaveBeenCalledWith('error', 'taskId不存在')
    expect(screen.queryByTestId('task-id')).not.toBeInTheDocument()

    store.setState({ sessionTaskList: [{ task_id: 'restored' }] })
    fireEvent.click(screen.getByRole('button'))
    expect(await screen.findByTestId('task-id')).toHaveTextContent('restored')
  })
})
