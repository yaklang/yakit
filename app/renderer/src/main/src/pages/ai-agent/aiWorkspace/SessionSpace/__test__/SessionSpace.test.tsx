import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AISession } from '../../../type/aiChat'
import SessionSpace from '../SessionSpace'

const makeSession = (id: string, title: string): AISession =>
  ({
    Id: id,
    SessionID: id,
    Title: title,
    TitleInitialized: true,
    question: title,
    CreatedAt: 0,
    UpdatedAt: 0,
    LastUsedAt: 0,
    Source: 'ai',
  }) as AISession

const mocks = vi.hoisted(() => ({
  loadHistoryData: vi.fn().mockResolvedValue(0),
  setSessions: vi.fn(),
  getSessions: vi.fn(() => []),
  onNewChat: vi.fn(),
  sessions: [] as AISession[],
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../../historyChat/HistoryChatList/hook/useSessionList', () => ({
  default: () => [
    { sessions: mocks.sessions },
    {
      loadHistoryData: mocks.loadHistoryData,
      setSessions: mocks.setSessions,
      getSessions: mocks.getSessions,
    },
  ],
}))
vi.mock('../../../historyChat/HistoryChat', () => ({
  onNewChat: (...args: unknown[]) => mocks.onNewChat(...args),
}))
vi.mock('../../../historyChat/HistoryChatList/HistoryChatList', () => ({
  default: ({ sessionList }: { sessionList: AISession[] }) => (
    <div>
      {sessionList.map((item) => (
        <div key={item.SessionID}>{item.Title}</div>
      ))}
    </div>
  ),
}))
vi.mock('../../../useContext/useStore', () => ({
  default: () => ({ openChatInNewTab: false, pageId: 'page-1' }),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.sessions = [makeSession('session-1', '历史会话一'), makeSession('session-2', '<未命名>')]
})

describe('SessionSpace', () => {
  it('渲染范围切换，并把会话交给 HistoryChatList', () => {
    render(<SessionSpace />)
    expect(screen.getByText('SessionSpace.spaceSessions')).toBeInTheDocument()
    expect(screen.getByText('SessionSpace.all')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'HistoryChat.newChat' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'SessionSpace.unlimited 2' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'SessionSpace.active 0' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'SessionSpace.inactive 2' })).toBeInTheDocument()
    expect(screen.getByText('历史会话一')).toBeInTheDocument()
    expect(screen.getByText('<未命名>')).toBeInTheDocument()
    expect(screen.queryByText('SessionSpace.noContent')).not.toBeInTheDocument()
    expect(mocks.loadHistoryData).toHaveBeenCalledWith(true)
  })

  it('按活跃筛选时当前没有运行中会话', () => {
    render(<SessionSpace />)
    fireEvent.click(screen.getByRole('tab', { name: 'SessionSpace.active 0' }))
    expect(screen.queryByText('历史会话一')).not.toBeInTheDocument()
  })

  it('新建会话会发事件', () => {
    render(<SessionSpace />)
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChat.newChat' }))
    expect(mocks.onNewChat).toHaveBeenCalledWith(false, 'page-1')
  })
})
