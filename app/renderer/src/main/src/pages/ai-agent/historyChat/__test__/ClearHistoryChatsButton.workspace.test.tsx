import type { ComponentProps } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClearHistoryChatsButton from '../ClearHistoryChatsButton'
import type { AISession } from '../../type/aiChat'
import type { AISource } from '@/pages/ai-re-act/hooks/grpcApi'
import emiter from '@/utils/eventBus/eventBus'
import { ReActChatEventEnum } from '../../defaultConstant'

const mocks = vi.hoisted(() => ({
  remove: vi.fn().mockResolvedValue(undefined),
  closeDeletedSessionTabs: vi.fn().mockResolvedValue(undefined),
  deleteSession: vi.fn().mockResolvedValue(undefined),
  deleteLocal: vi.fn().mockResolvedValue(undefined),
  clearImage: vi.fn(),
  notify: vi.fn(),
  setSessions: vi.fn(),
  setActiveChat: vi.fn(),
  sessions: [] as AISession[],
  route: [] as string[],
  activeChat: undefined as AISession | undefined,
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('../../useContext/useStore', () => ({ default: () => ({ activeChat: mocks.activeChat, pageId: 'page' }) }))
vi.mock('../../useContext/useDispatcher', () => ({
  default: () => ({ getSetting: () => ({ Source: 'ai' }), setActiveChat: mocks.setActiveChat }),
}))
vi.mock('@/pages/ai-re-act/hooks/useGetChatDataStoreKey', () => ({
  default: () => 'aiChatDataStore',
  getImageStoreKeyByAISource: () => 'aiChatDataStore',
}))
vi.mock('@/store/pageInfo', () => ({
  usePageInfo: Object.assign(() => 'ai-agent', { getState: () => ({ pages: new Map() }) }),
}))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: {
    getSessionIdsBySourceAndRoute: () => mocks.route,
    getSession: () => undefined,
    deleteSessions: (...args: unknown[]) => mocks.deleteLocal(...args),
  },
}))
vi.mock('../../grpc', () => ({ grpcDeleteAISession: (...args: unknown[]) => mocks.deleteSession(...args) }))
vi.mock('../../components/aiMilkdownInput/aiCustomFile/hooks/useDeleteAIImageByNode', () => ({
  handleClearAIImage: (...args: unknown[]) => mocks.clearImage(...args),
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: (...args: unknown[]) => mocks.notify(...args) }))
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
  mocks.activeChat = undefined
  vi.spyOn(emiter, 'emit')
})

afterEach(() => {
  vi.mocked(emiter.emit).mockRestore()
})

const expectActiveChatReset = () => {
  expect(emiter.emit).toHaveBeenCalledWith(
    'onReActChatEvent',
    JSON.stringify({ type: ReActChatEventEnum.NEW_CHAT, pageId: 'page' }),
  )
  expect(mocks.setActiveChat).toHaveBeenCalledWith(undefined)
}

const expectActiveChatKept = () => {
  expect(emiter.emit).not.toHaveBeenCalledWith(
    'onReActChatEvent',
    JSON.stringify({ type: ReActChatEventEnum.NEW_CHAT, pageId: 'page' }),
  )
  expect(mocks.setActiveChat).not.toHaveBeenCalled()
}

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
    expect(image.sessionID).toEqual(['bound'])
    expect(mocks.remove.mock.calls[0][0].deleteSessionsParams).toEqual({ sessionIds: ['bound'], source: [] })
    expect(mocks.deleteSession).toHaveBeenCalledWith({ Filter: { SessionID: ['legacy'], Source: ['ai'] } }, true)
    expect(mocks.deleteLocal).toHaveBeenCalledWith({ sessionIds: ['legacy'], source: [] })
    expect(mocks.clearImage).toHaveBeenCalledWith({ chatDataStoreKey: 'aiChatDataStore', sessionID: ['legacy'] })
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
    expect(mocks.remove.mock.calls[0][0].handleClearAIImageParams.sessionID).toEqual(['old-bound'])
    expect(mocks.remove.mock.calls[0][0].deleteSessionsParams.sessionIds).toEqual(['old-bound'])
    expect(mocks.deleteSession).toHaveBeenCalledWith({ Filter: { SessionID: ['legacy'], Source: ['ai'] } }, true)
    expect(mocks.deleteLocal).toHaveBeenCalledWith({ sessionIds: ['legacy'], source: [] })
    expect(mocks.clearImage).toHaveBeenCalledWith({ chatDataStoreKey: 'aiChatDataStore', sessionID: ['legacy'] })
    expect(mocks.closeDeletedSessionTabs).toHaveBeenCalledWith({
      Filter: { SessionID: ['legacy'], Source: ['ai'] },
    })
  })

  it('补删未绑定会话沿用确认时的来源，不改用中途切换后的来源', async () => {
    let releaseFirst: () => void = () => {}
    mocks.remove.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseFirst = resolve
        }),
    )
    mocks.sessions = [session('bound', 8), session('legacy', 0)]
    const aiSource: AISource[] = ['ai', 'im', '']
    const view = renderButton({
      aiSource,
      includeUnboundWorkspace: true,
      workspaceNames: { '8': 'default' },
    })
    await confirmClearAll()
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    view.rerender(
      <ClearHistoryChatsButton
        sessions={mocks.sessions}
        visibleSessions={mocks.sessions}
        aiSource={aiSource}
        dispatcher={{ setSessions: mocks.setSessions, resetPagination: vi.fn() }}
        historySourceFilter="feishu"
        enableHistorySourceFilter
        workSpaceId={8}
        includeUnboundWorkspace
        workspaceNames={{ '8': 'default' }}
      />,
    )
    releaseFirst()
    await waitFor(() => expect(mocks.deleteSession).toHaveBeenCalled())
    expect(mocks.deleteSession).toHaveBeenCalledWith({ Filter: { SessionID: ['legacy'], Source: ['ai', ''] } }, true)
    expect(mocks.clearImage).toHaveBeenCalledWith({ chatDataStoreKey: 'aiChatDataStore', sessionID: ['legacy'] })
  })

  it('第一次删除失败时不补删未绑定会话', async () => {
    mocks.sessions = [session('bound', 8), session('legacy', 0)]
    mocks.remove.mockRejectedValueOnce(new Error('load failed'))
    renderButton({ includeUnboundWorkspace: true, workspaceNames: { '8': 'default' } })
    await confirmClearAll()
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'HistoryChat.clearFailed'))
    expect(mocks.deleteSession).not.toHaveBeenCalled()
    expect(mocks.deleteLocal).not.toHaveBeenCalled()
    expect(mocks.clearImage).not.toHaveBeenCalled()
  })

  it('未绑定会话远端删除失败时不清理它的本地缓存和图片', async () => {
    mocks.sessions = [session('bound', 8), session('legacy', 0)]
    mocks.deleteSession.mockRejectedValueOnce(new Error('remote failed'))
    renderButton({ includeUnboundWorkspace: true, workspaceNames: { '8': 'default' } })
    await confirmClearAll()
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'HistoryChat.clearFailed'))
    expect(mocks.remove.mock.calls[0][0].handleClearAIImageParams.sessionID).toEqual(['bound'])
    expect(mocks.deleteLocal).not.toHaveBeenCalled()
    expect(mocks.clearImage).not.toHaveBeenCalled()
  })

  it('默认空间历史列表未就绪时不提交清空', async () => {
    mocks.sessions = []
    renderButton({
      aiSource: ['ai', 'im', ''],
      includeUnboundWorkspace: true,
      historyListReady: false,
      workspaceNames: { '8': 'default' },
      clearTarget: 'workspace',
    })
    const button = screen.getByRole('button', { name: 'HistoryChat.clearChats' })
    expect(button).toBeDisabled()
    fireEvent.click(button)
    const clearAll = screen.queryByText('HistoryChat.clearAll')
    if (clearAll) {
      fireEvent.click(clearAll)
      const ok = screen.queryByRole('button', { name: 'YakitButton.ok' })
      if (ok) fireEvent.click(ok)
    }
    expect(mocks.remove).not.toHaveBeenCalled()
    expect(mocks.deleteSession).not.toHaveBeenCalled()
  })

  it('本空间缺少有效 id 时不提交 DeleteAll', async () => {
    mocks.sessions = [session('local', 8)]
    renderButton({
      aiSource: ['ai', 'im', ''],
      clearTarget: 'workspace',
      workSpaceId: undefined,
    })
    await confirmClearAll()
    expect(mocks.remove).not.toHaveBeenCalled()
    expect(mocks.deleteSession).not.toHaveBeenCalled()
    expect(mocks.notify).toHaveBeenCalledWith('warning', 'HistoryChat.workspaceNotReady')
  })
})

describe('来源过滤清空', () => {
  it('飞书过滤清空不重置正在查看的本地会话', async () => {
    mocks.activeChat = session('local-active', 8)
    mocks.sessions = [
      {
        ...session('feishu-1'),
        Source: 'im',
        IMSourceMeta: { Platform: 'feishu', ChatType: 'private' },
      } as AISession,
    ]
    renderButton({
      aiSource: ['ai', 'im', ''],
      historySourceFilter: 'feishu',
      workSpaceId: undefined,
    })
    await confirmClearAll()
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(mocks.remove).toHaveBeenCalledWith(
      expect.objectContaining({
        grpcDeleteAISessionParams: { Filter: { Source: ['im'], Platform: ['feishu'] } },
        handleClearAIImageParams: { chatDataStoreKey: 'aiChatDataStore', sessionID: [] },
      }),
    )
    expectActiveChatKept()
  })

  it('新入口清空飞书只清理该平台会话的图片', async () => {
    mocks.route = ['route-feishu']
    mocks.sessions = [
      {
        ...session('feishu-1'),
        Source: 'im',
        IMSourceMeta: { Platform: 'feishu', ChatType: 'private' },
      } as AISession,
      session('local-kept', 8),
    ]
    renderButton({
      aiSource: ['ai', 'im', ''],
      historySourceFilter: 'feishu',
      clearTarget: 'all',
      preciseSessionImages: true,
      workSpaceId: undefined,
    })
    await confirmClearAll()
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(mocks.remove.mock.calls[0][0].grpcDeleteAISessionParams).toEqual({
      Filter: { Source: ['im'], Platform: ['feishu'] },
    })
    expect(mocks.remove.mock.calls[0][0].handleClearAIImageParams.sessionID).toEqual(
      expect.arrayContaining(['feishu-1', 'route-feishu']),
    )
    expect(mocks.remove.mock.calls[0][0].handleClearAIImageParams.sessionID).not.toContain('local-kept')
  })

  it('新入口明确全量清理时仍传空图片 ID', async () => {
    renderButton({
      aiSource: ['ai', 'im', ''],
      historySourceFilter: 'local',
      clearTarget: 'all',
      preciseSessionImages: true,
      workSpaceId: undefined,
    })
    await confirmClearAll()
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(mocks.remove.mock.calls[0][0].grpcDeleteAISessionParams).toEqual({ DeleteAll: true })
    expect(mocks.remove.mock.calls[0][0].handleClearAIImageParams.sessionID).toEqual([])
  })

  it('本地清空全部 DeleteAll 时重置正在查看的 IM 会话', async () => {
    mocks.activeChat = {
      ...session('im-active'),
      Source: 'im',
      IMSourceMeta: { Platform: 'feishu', ChatType: 'private' },
    } as AISession
    renderButton({
      aiSource: ['ai', 'im', ''],
      historySourceFilter: 'local',
      workSpaceId: undefined,
    })
    await confirmClearAll()
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(mocks.remove.mock.calls[0][0].grpcDeleteAISessionParams).toEqual({ DeleteAll: true })
    expectActiveChatReset()
  })

  it('未开启来源过滤时按 Source 命中当前会话并重置', async () => {
    mocks.activeChat = session('local-active')
    mocks.sessions = [mocks.activeChat]
    renderButton({
      aiSource: ['ai'],
      enableHistorySourceFilter: false,
      workSpaceId: undefined,
    })
    await confirmClearAll()
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(mocks.remove.mock.calls[0][0].grpcDeleteAISessionParams).toEqual({
      Filter: { Source: ['ai'], Platform: [] },
    })
    expectActiveChatReset()
  })
})
