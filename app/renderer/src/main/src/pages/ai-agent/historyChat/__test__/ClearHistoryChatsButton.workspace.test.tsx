import type { ComponentProps } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ClearHistoryChatsButton from '../ClearHistoryChatsButton'
import type { AISession } from '../../type/aiChat'

const mocks = vi.hoisted(() => ({
  remove: vi.fn().mockResolvedValue(undefined),
  closeDeletedSessionTabs: vi.fn().mockResolvedValue(undefined),
  deleteSession: vi.fn().mockResolvedValue(undefined),
  setSessions: vi.fn(),
  sessions: [] as AISession[],
  route: [] as string[],
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('../../useContext/useStore', () => ({ default: () => ({ activeChat: undefined }) }))
vi.mock('../../useContext/useDispatcher', () => ({
  default: () => ({ getSetting: () => ({ Source: 'ai' }), setActiveChat: vi.fn() }),
}))
vi.mock('@/pages/ai-re-act/hooks/useGetChatDataStoreKey', () => ({
  default: () => 'aiChatDataStore',
  getImageStoreKeyByAISource: () => 'aiChatDataStore',
}))
vi.mock('@/store/pageInfo', () => ({
  usePageInfo: Object.assign(() => 'ai-agent', { getState: () => ({ pages: new Map() }) }),
}))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: { getSessionIdsBySourceAndRoute: () => mocks.route, getSession: () => undefined },
}))
vi.mock('../../grpc', () => ({ grpcDeleteAISession: (...args: unknown[]) => mocks.deleteSession(...args) }))
vi.mock('../utils', () => ({
  AISessionDeleteCancelledError: class extends Error {},
  DeleteSessionsAISourceEnum: { ai: 'ai' },
  handAIHistoryChatRemove: (...args: unknown[]) => mocks.remove(...args),
  closeDeletedSessionTabs: (...args: unknown[]) => mocks.closeDeletedSessionTabs(...args),
}))

const session = (id: string, workSpaceId?: number | string | null): AISession =>
  ({
    SessionID: id,
    Title: id,
    Source: 'ai',
    UpdatedAt: 1,
    WorkSpaceId: typeof workSpaceId === 'number' ? workSpaceId : 0,
    StartParams: { WorkSpaceId: 999 },
  }) as AISession

const renderButton = (props?: Partial<ComponentProps<typeof ClearHistoryChatsButton>>) =>
  render(
    <ClearHistoryChatsButton
      sessions={mocks.sessions}
      visibleSessions={mocks.sessions}
      aiSource={['ai']}
      dispatcher={{ setSessions: mocks.setSessions, resetPagination: vi.fn() }}
      historySourceFilter="local"
      enableHistorySourceFilter
      workSpaceId={8}
      {...props}
    />,
  )

const confirmClearAll = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'HistoryChat.clearChats' }))
  fireEvent.click(await screen.findByText('HistoryChat.clearAll'))
  fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.sessions = []
  mocks.route = []
})

describe('本空间清空', () => {
  it('Filter 带 WorkSpaceId，本空间没有会话时不传空图片列表', async () => {
    mocks.sessions = [session('other', 11)]
    renderButton()
    await confirmClearAll()
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(mocks.remove).toHaveBeenCalledWith(
      expect.objectContaining({
        grpcDeleteAISessionParams: { Filter: { Source: ['ai'], WorkSpaceId: [8] } },
        handleClearAIImageParams: undefined,
        deleteSessionsParams: { sessionIds: [], source: [] },
      }),
    )
    expect(mocks.remove.mock.calls[0][0].grpcDeleteAISessionParams).not.toHaveProperty('DeleteAll')
    expect(mocks.deleteSession).not.toHaveBeenCalled()
  })

  it('默认空间另用 SessionID 删除未绑定会话', async () => {
    mocks.sessions = [session('bound', 8), session('legacy', 0), session('other', 11)]
    renderButton({ includeUnboundWorkspace: true, workspaceNames: { '8': 'default' } })
    await confirmClearAll()
    await waitFor(() => expect(mocks.deleteSession).toHaveBeenCalled())
    const image = mocks.remove.mock.calls[0][0].handleClearAIImageParams
    expect(image.sessionID).toEqual(expect.arrayContaining(['bound', 'legacy']))
    expect(image.sessionID).not.toContain('other')
    expect(mocks.deleteSession).toHaveBeenCalledWith({ Filter: { SessionID: ['legacy'], Source: ['ai'] } }, true)
    expect(mocks.closeDeletedSessionTabs).toHaveBeenCalledWith({
      Filter: { SessionID: ['legacy'], Source: ['ai'] },
    })
  })

  it('按天清理使用秒级 BeforeTimestamp 和 WorkSpaceId，并补删未绑定会话', async () => {
    const now = Date.now()
    const seconds = (time: number) => Math.floor(time / 1000)
    mocks.sessions = [
      { ...session('old-bound', 8), UpdatedAt: seconds(now - 2 * 24 * 60 * 60 * 1000) },
      { ...session('legacy', 0), UpdatedAt: seconds(now - 2 * 24 * 60 * 60 * 1000) },
      { ...session('recent', 8), UpdatedAt: seconds(now) },
    ]
    renderButton({ includeUnboundWorkspace: true, workspaceNames: { '8': 'default' } })
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChat.clearChats' }))
    fireEvent.click(await screen.findByText('HistoryChat.oneDay'))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    const filter = mocks.remove.mock.calls[0][0].grpcDeleteAISessionParams.Filter
    const expectedSeconds = Math.floor((Date.now() - 24 * 60 * 60 * 1000) / 1000)
    expect(filter).toEqual({
      BeforeTimestamp: expect.any(Number),
      Source: ['ai'],
      WorkSpaceId: [8],
    })
    expect(Math.abs(filter.BeforeTimestamp - expectedSeconds)).toBeLessThanOrEqual(2)
    expect(filter.BeforeTimestamp).toBeLessThan(1e12)
    expect(mocks.remove.mock.calls[0][0].handleClearAIImageParams.sessionID).toEqual(['old-bound', 'legacy'])
    expect(mocks.deleteSession).toHaveBeenCalledWith({ Filter: { SessionID: ['legacy'], Source: ['ai'] } }, true)
    expect(mocks.closeDeletedSessionTabs).toHaveBeenCalledWith({
      Filter: { SessionID: ['legacy'], Source: ['ai'] },
    })
  })
})
