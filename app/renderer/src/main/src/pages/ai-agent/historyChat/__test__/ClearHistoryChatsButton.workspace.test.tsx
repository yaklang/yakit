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
  supportsOnlyUnbound: true,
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
vi.mock('../engineOnlyUnboundWorkspace', () => ({
  engineSupportsOnlyUnboundWorkspace: () => Promise.resolve(mocks.supportsOnlyUnbound),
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
  mocks.supportsOnlyUnbound = true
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

  it('未绑定分组使用 OnlyUnboundWorkspace，不能扩大为 DeleteAll 或 ID 补删', async () => {
    mocks.sessions = [session('bound', 8), session('legacy', 0), session('other', 11)]
    renderButton({ workSpaceId: 0, clearTarget: 'workspace', includeUnboundWorkspace: true })
    await confirmClearAll()
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(mocks.remove.mock.calls[0][0]).toMatchObject({
      grpcDeleteAISessionParams: { Filter: { Source: ['ai'], OnlyUnboundWorkspace: true } },
      handleClearAIImageParams: { sessionID: ['legacy'] },
      deleteSessionsParams: { sessionIds: ['legacy'], source: [] },
    })
    expect(mocks.deleteSession).not.toHaveBeenCalled()
    expect(mocks.remove.mock.calls[0][0].grpcDeleteAISessionParams).not.toHaveProperty('DeleteAll')
  })

  it('旧引擎清空未绑定会话改为 SessionID 精确删除', async () => {
    mocks.supportsOnlyUnbound = false
    mocks.sessions = [session('bound', 8), session('legacy', 0), session('other', 11)]
    renderButton({ workSpaceId: 0, clearTarget: 'workspace', includeUnboundWorkspace: true })
    await confirmClearAll()
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(mocks.remove.mock.calls[0][0].grpcDeleteAISessionParams).toEqual({
      Filter: { Source: ['ai'], SessionID: ['legacy'] },
    })
    expect(mocks.remove.mock.calls[0][0].deleteSessionsParams).toEqual({ sessionIds: ['legacy'], source: [] })
  })

  it('旧引擎没有可删的未绑定会话时不提交 Source-only 删除', async () => {
    mocks.supportsOnlyUnbound = false
    mocks.sessions = [session('bound', 8)]
    renderButton({ workSpaceId: 0, clearTarget: 'workspace', includeUnboundWorkspace: true })
    await confirmClearAll()
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('info', 'HistoryChat.noChatsToClear'))
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('按天清理未绑定会话，保留普通工作区的会话', async () => {
    mocks.sessions = [session('bound', 8), session('legacy', 0)]
    renderButton({ workSpaceId: 0, clearTarget: 'workspace', includeUnboundWorkspace: true })
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChat.clearChats' }))
    fireEvent.click(await screen.findByText('HistoryChat.oneDay'))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    const args = mocks.remove.mock.calls[0][0]
    expect(args.grpcDeleteAISessionParams.Filter).toEqual({
      BeforeTimestamp: expect.any(Number),
      Source: ['ai'],
      OnlyUnboundWorkspace: true,
    })
    expect(args.grpcDeleteAISessionParams.Filter.BeforeTimestamp).toBeLessThan(1e12)
    expect(args.handleClearAIImageParams.sessionID).toEqual(['legacy'])
    expect(args.deleteSessionsParams.sessionIds).toEqual(['legacy'])
    expect(mocks.deleteSession).not.toHaveBeenCalled()
  })

  it('旧引擎按天清理未绑定会话使用 SessionID，不传 OnlyUnboundWorkspace', async () => {
    mocks.supportsOnlyUnbound = false
    mocks.sessions = [session('bound', 8), session('legacy', 0)]
    renderButton({ workSpaceId: 0, clearTarget: 'workspace', includeUnboundWorkspace: true })
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChat.clearChats' }))
    fireEvent.click(await screen.findByText('HistoryChat.oneDay'))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(mocks.remove.mock.calls[0][0].grpcDeleteAISessionParams.Filter).toEqual({
      BeforeTimestamp: expect.any(Number),
      Source: ['ai'],
      SessionID: ['legacy'],
    })
    expect(mocks.remove.mock.calls[0][0].grpcDeleteAISessionParams.Filter.OnlyUnboundWorkspace).toBeUndefined()
  })

  it('名为 default 的普通工作区只清理自身会话', async () => {
    mocks.sessions = [session('bound', 8), session('legacy', 0)]
    renderButton({ workspaceNames: { '8': 'default' } })
    await confirmClearAll()
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(mocks.remove.mock.calls[0][0]).toMatchObject({
      grpcDeleteAISessionParams: { Filter: { Source: ['ai'], WorkSpaceId: [8] } },
      handleClearAIImageParams: { sessionID: ['bound'] },
      deleteSessionsParams: { sessionIds: ['bound'], source: [] },
    })
    expect(mocks.deleteSession).not.toHaveBeenCalled()
  })

  it('删除未绑定会话失败时不触发额外的缓存和图片清理', async () => {
    mocks.sessions = [session('legacy', 0)]
    mocks.remove.mockRejectedValueOnce(new Error('remote failed'))
    renderButton({ workSpaceId: 0, clearTarget: 'workspace', includeUnboundWorkspace: true })
    await confirmClearAll()
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'HistoryChat.clearFailed'))
    expect(mocks.deleteSession).not.toHaveBeenCalled()
    expect(mocks.deleteLocal).not.toHaveBeenCalled()
    expect(mocks.clearImage).not.toHaveBeenCalled()
  })

  it('未绑定分组历史列表未就绪时不提交清空', async () => {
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
