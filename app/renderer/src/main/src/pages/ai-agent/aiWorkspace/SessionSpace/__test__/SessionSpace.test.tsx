import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import emiter from '@/utils/eventBus/eventBus'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AISession } from '../../../type/aiChat'
import type * as HistoryChatUtils from '../../../historyChat/utils'
import type * as SessionActivity from '../sessionActivity'
import { getCurrentWorkspace, setCurrentWorkspace, setWorkspaceNames } from '../../currentWorkspace'
import { UNBOUND_WORKSPACE_ID } from '../../defaultWorkspace'
import SessionSpace from '../SessionSpace'

const makeSession = (id: string, title: string, workSpaceId = 11): AISession =>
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
    WorkSpaceId: workSpaceId,
    StartParams: { WorkSpaceId: 999 },
  }) as AISession

const mocks = vi.hoisted(() => {
  class AISessionDeleteCancelledError extends Error {}
  return {
    loadHistoryData: vi.fn().mockResolvedValue(0),
    refreshSession: vi.fn().mockResolvedValue(undefined),
    resetPagination: vi.fn(),
    setSessions: vi.fn(),
    setActiveChat: vi.fn(),
    getSessions: vi.fn(() => [] as AISession[]),
    onNewChat: vi.fn(),
    openAIAgentChatTab: vi.fn(),
    openChatInNewTab: false as boolean | undefined,
    listOpenChatInNewTab: undefined as boolean | undefined,
    sessions: [] as AISession[],
    kinds: {} as Record<string, string>,
    updateTitle: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    notify: vi.fn(),
    syncPage: vi.fn(),
    AISessionDeleteCancelledError,
    useSessionListArgs: [] as unknown[],
    supportsOnlyUnbound: true,
    supportsOnlyUnboundPromise: undefined as Promise<boolean> | undefined,
  }
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../../historyChat/engineOnlyUnboundWorkspace', () => ({
  engineSupportsOnlyUnboundWorkspace: () =>
    mocks.supportsOnlyUnboundPromise ?? Promise.resolve(mocks.supportsOnlyUnbound),
}))
vi.mock('../../../historyChat/HistoryChatList/hook/useSessionList', () => ({
  default: (...args: unknown[]) => {
    mocks.useSessionListArgs = args
    return [
      { sessions: mocks.sessions },
      {
        loadHistoryData: mocks.loadHistoryData,
        refreshSession: mocks.refreshSession,
        setSessions: mocks.setSessions,
        getSessions: mocks.getSessions,
        resetPagination: mocks.resetPagination,
      },
    ]
  },
}))
vi.mock('../../../historyChat/HistoryChat', () => ({
  onNewChat: (...args: unknown[]) => mocks.onNewChat(...args),
  openAIAgentChatTab: (...args: unknown[]) => mocks.openAIAgentChatTab(...args),
}))
vi.mock('../../../historyChat/HistoryChatList/HistoryChatList', () => ({
  default: ({
    sessionList,
    openChatInNewTab,
    onOpenSession,
    onWorkspaceDialog,
  }: {
    sessionList: AISession[]
    openChatInNewTab?: boolean
    onOpenSession?: (item: AISession) => void
    onWorkspaceDialog?: (item: AISession) => void
  }) => {
    mocks.listOpenChatInNewTab = openChatInNewTab
    return (
      <div>
        {sessionList.map((item) => (
          <div
            key={item.SessionID}
            role="button"
            onContextMenu={() => onWorkspaceDialog?.(item)}
            onClick={() => {
              onOpenSession?.(item)
              if (openChatInNewTab) mocks.openAIAgentChatTab(item)
            }}
          >
            {item.Title}
          </div>
        ))}
      </div>
    )
  },
}))
vi.mock('../../../useContext/useStore', () => ({
  default: () => ({ openChatInNewTab: mocks.openChatInNewTab, pageId: 'page-1', setting: { Source: 'ai' } }),
}))
vi.mock('../../../useContext/useDispatcher', () => ({
  default: () => ({
    setActiveChat: mocks.setActiveChat,
    setSetting: vi.fn(),
    getSetting: () => ({ Source: 'ai' }),
  }),
}))
vi.mock('../sessionActivity', async (importOriginal) => ({
  ...(await importOriginal<typeof SessionActivity>()),
  useSessionItemKinds: (ids: string[]) => Object.fromEntries(ids.map((id) => [id, mocks.kinds[id] ?? 'idle'])),
}))
vi.mock('../../../grpc', () => ({ grpcUpdateAISessionTitle: (...args: unknown[]) => mocks.updateTitle(...args) }))
vi.mock('../../../historyChat/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof HistoryChatUtils>()
  return {
    ...actual,
    handAIHistoryChatRemove: (...args: unknown[]) => mocks.remove(...args),
    AISessionDeleteCancelledError: mocks.AISessionDeleteCancelledError,
  }
})
vi.mock('../../../UtilModals', () => ({
  EditChatNameModal: ({
    visible,
    info,
    onCallback,
  }: {
    visible: boolean
    info: AISession
    onCallback: (result: boolean, info?: AISession) => void
  }) =>
    visible ? (
      <div>
        <button type="button" onClick={() => onCallback(true, { ...info, Title: 'Renamed' })}>
          Save title
        </button>
        <button type="button" onClick={() => onCallback(false)}>
          Cancel title
        </button>
      </div>
    ) : null,
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: (...args: unknown[]) => mocks.notify(...args) }))
vi.mock('../../../utils/syncAIAgentPageInfo', () => ({
  syncAIAgentPageInfo: (...args: unknown[]) => mocks.syncPage(...args),
}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentSessionId', () => ({
  default: () => '',
}))
vi.mock('@/utils/kv', () => ({ setRemoteValue: vi.fn() }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.kinds = {}
  mocks.openChatInNewTab = false
  mocks.listOpenChatInNewTab = undefined
  mocks.sessions = [makeSession('session-1', '历史会话一'), makeSession('session-2', '<未命名>')]
  mocks.getSessions.mockReturnValue([])
  mocks.updateTitle.mockResolvedValue(undefined)
  mocks.remove.mockResolvedValue(undefined)
  const workspace = { id: '11', name: '213', directories: ['/project'] }
  setWorkspaceNames([workspace])
  setCurrentWorkspace(workspace)
  mocks.useSessionListArgs = []
  mocks.supportsOnlyUnbound = true
  mocks.supportsOnlyUnboundPromise = undefined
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
    expect(mocks.useSessionListArgs[2]).toEqual({ WorkSpaceId: [11] })
  })

  it('按活跃筛选时当前没有运行中会话', () => {
    render(<SessionSpace />)
    fireEvent.click(screen.getByRole('tab', { name: 'SessionSpace.active 0' }))
    expect(screen.queryByText('历史会话一')).not.toBeInTheDocument()
    expect(screen.getByText('SessionSpace.noContent')).toBeInTheDocument()
  })

  it('没有会话时展示空状态', () => {
    mocks.sessions = []
    render(<SessionSpace />)
    expect(screen.getByText('SessionSpace.noContent')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'SessionSpace.unlimited 0' })).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'HistoryChat.newChat' })[1])
    expect(mocks.onNewChat).toHaveBeenCalledWith(false, 'page-1')
  })

  it('本空间只展示 source 为 ai 且 WorkSpaceId 匹配的会话，全部保留其余会话', () => {
    mocks.sessions = [
      makeSession('session-1', '当前空间'),
      makeSession('session-2', '其他空间', 22),
      { ...makeSession('session-3', '旧会话'), WorkSpaceId: 0, StartParams: { WorkSpaceId: 11 } },
      { ...makeSession('session-5', '空来源'), Source: '' },
      { ...makeSession('session-4', '飞书会话'), Source: 'im', IMSourceMeta: { Platform: 'feishu' } },
    ]
    render(<SessionSpace />)
    expect(screen.getByText('当前空间')).toBeInTheDocument()
    expect(screen.getByText('空来源')).toBeInTheDocument()
    expect(screen.queryByText('其他空间')).not.toBeInTheDocument()
    expect(screen.queryByText('旧会话')).not.toBeInTheDocument()
    expect(screen.queryByText('飞书会话')).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'SessionSpace.unlimited 2' })).toBeInTheDocument()

    fireEvent.click(screen.getByText('SessionSpace.all'))
    expect(screen.getByText('其他空间')).toBeInTheDocument()
    expect(screen.getByText('旧会话')).toBeInTheDocument()
    expect(screen.queryByText('飞书会话')).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'SessionSpace.unlimited 4' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'HistoryChat.feishuSessions' }))
    expect(screen.getByText('飞书会话')).toBeInTheDocument()
    expect(screen.queryByText('其他空间')).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'SessionSpace.all' })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: 'SessionSpace.spaceSessions' })).not.toBeChecked()
    expect(mocks.useSessionListArgs[2]).toBeUndefined()
  })

  it('未绑定本空间只展示未绑定本地会话，并传 OnlyUnboundWorkspace', async () => {
    setCurrentWorkspace({ id: '0', name: '', directories: [] })
    mocks.sessions = [
      { ...makeSession('unbound-ai', '未绑定', 0) },
      makeSession('bound', '已绑定', 11),
      { ...makeSession('unbound-empty', '空来源未绑定', 0), Source: '' },
      { ...makeSession('unbound-im', '飞书未绑定', 0), Source: 'im', IMSourceMeta: { Platform: 'feishu' } },
    ]
    let resolveSupport!: (ok: boolean) => void
    mocks.supportsOnlyUnboundPromise = new Promise((resolve) => {
      resolveSupport = resolve
    })
    render(<SessionSpace />)
    const loadsBeforeSupport = mocks.loadHistoryData.mock.calls.length
    const resetsBeforeSupport = mocks.resetPagination.mock.calls.length
    await act(async () => {
      resolveSupport(true)
    })
    await waitFor(() => expect(mocks.useSessionListArgs[2]).toEqual({ OnlyUnboundWorkspace: true }))
    expect(mocks.resetPagination.mock.calls.length).toBeGreaterThan(resetsBeforeSupport)
    expect(mocks.loadHistoryData.mock.calls.length).toBeGreaterThan(loadsBeforeSupport)
    expect(screen.getByText('未绑定')).toBeInTheDocument()
    expect(screen.getByText('空来源未绑定')).toBeInTheDocument()
    expect(screen.queryByText('已绑定')).not.toBeInTheDocument()
    expect(screen.queryByText('飞书未绑定')).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'SessionSpace.unlimited 2' })).toBeInTheDocument()
  })

  it('旧引擎未绑定本空间不传 OnlyUnboundWorkspace，仍只展示未绑定会话', async () => {
    mocks.supportsOnlyUnbound = false
    setCurrentWorkspace({ id: '0', name: '', directories: [] })
    mocks.sessions = [{ ...makeSession('unbound-ai', '未绑定', 0) }, makeSession('bound', '已绑定', 11)]
    let resolveSupport!: (ok: boolean) => void
    mocks.supportsOnlyUnboundPromise = new Promise((resolve) => {
      resolveSupport = resolve
    })
    render(<SessionSpace />)
    const loadsBeforeSupport = mocks.loadHistoryData.mock.calls.length
    const resetsBeforeSupport = mocks.resetPagination.mock.calls.length
    await act(async () => {
      resolveSupport(false)
    })
    expect(mocks.useSessionListArgs[2]).toBeUndefined()
    expect(mocks.resetPagination.mock.calls.length).toBe(resetsBeforeSupport)
    expect(mocks.loadHistoryData.mock.calls.length).toBe(loadsBeforeSupport)
    expect(screen.getByText('未绑定')).toBeInTheDocument()
    expect(screen.queryByText('已绑定')).not.toBeInTheDocument()
  })

  it('sessionData updateSession 合并已有会话标题', () => {
    render(<SessionSpace />)
    emiter.emit(
      'sessionData',
      JSON.stringify({ type: 'updateSession', sessionId: 'session-1', updates: { Title: '改名后' } }),
    )
    const update = mocks.setSessions.mock.calls.at(-1)?.[0] as (prev: AISession[]) => AISession[]
    expect(
      update([makeSession('session-1', '历史会话一'), makeSession('session-2', '其它')]).map((item) => item.Title),
    ).toEqual(['改名后', '其它'])
  })

  it('历史列表刷新时即使暂时被卸载，也保留新建工作区的表单', async () => {
    const { rerender } = render(<SessionSpace />)
    fireEvent.contextMenu(screen.getByText('历史会话一'))
    expect(await screen.findByText('SessionSpace.noAvailableWorkspace')).toBeInTheDocument()
    expect(screen.getByText('SessionSpace.moveToUnbound')).toBeInTheDocument()
    fireEvent.click(screen.getByText('SessionSpace.createWorkspace'))
    const input = await screen.findByRole('textbox', { name: 'AIWorkspace.name' })
    fireEvent.change(input, { target: { value: '未提交的名称' } })
    mocks.sessions = []
    rerender(<SessionSpace />)
    expect(screen.queryByText('历史会话一')).toBeNull()
    expect(screen.getByRole('textbox', { name: 'AIWorkspace.name' })).toHaveValue('未提交的名称')
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.cancel' }))
  })

  it('sessionData refresh 会清空并重新拉取列表', () => {
    render(<SessionSpace />)
    emiter.emit('sessionData', JSON.stringify({ type: 'refresh' }))
    expect(mocks.setSessions).toHaveBeenCalledWith([])
    expect(mocks.resetPagination).toHaveBeenCalled()
    expect(mocks.loadHistoryData).toHaveBeenCalledWith(true)
  })

  it('sessionData refresh 带 sessionId 时只刷新该会话，不清空列表', () => {
    render(<SessionSpace />)
    mocks.loadHistoryData.mockClear()
    mocks.setSessions.mockClear()
    mocks.resetPagination.mockClear()
    emiter.emit('sessionData', JSON.stringify({ type: 'refresh', sessionId: 'session-1' }))
    expect(mocks.refreshSession).toHaveBeenCalledWith('session-1')
    expect(mocks.setSessions).not.toHaveBeenCalled()
    expect(mocks.resetPagination).not.toHaveBeenCalled()
    expect(mocks.loadHistoryData).not.toHaveBeenCalled()
  })

  it('新建会话插入列表后出现在本空间', () => {
    mocks.sessions = []
    render(<SessionSpace />)
    const created = makeSession('session-new', '刚创建')
    emiter.emit('sessionData', JSON.stringify({ type: 'prependSession', payload: created }))
    expect(mocks.setSessions).toHaveBeenCalled()
    const update = mocks.setSessions.mock.calls.at(-1)?.[0] as (prev: AISession[]) => AISession[]
    expect(update([])).toEqual([created])
  })

  it('本空间新建会话沿用当前工作区', () => {
    render(<SessionSpace />)
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChat.newChat' }))
    expect(mocks.onNewChat).toHaveBeenCalledWith(false, 'page-1')
    expect(getCurrentWorkspace()?.id).toBe('11')
  })

  it('切到全部只筛选列表，点击新建才切到未绑定工作区并打开新标签', () => {
    mocks.openChatInNewTab = undefined
    mocks.onNewChat.mockImplementationOnce(getCurrentWorkspace)
    render(<SessionSpace />)
    fireEvent.click(screen.getByText('SessionSpace.all'))
    expect(getCurrentWorkspace()?.id).toBe('11')
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChat.newChat' }))
    expect(mocks.onNewChat).toHaveBeenCalledWith(true, 'page-1')
    expect(mocks.onNewChat).toHaveReturnedWith(expect.objectContaining({ id: UNBOUND_WORKSPACE_ID, directories: [] }))
  })

  it('从全部切到飞书筛选后新建会话，保留当前工作区', () => {
    render(<SessionSpace />)
    fireEvent.click(screen.getByText('SessionSpace.all'))
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChat.feishuSessions' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'HistoryChat.newChat' })[0])
    expect(mocks.onNewChat).toHaveBeenCalledWith(false, 'page-1')
    expect(getCurrentWorkspace()?.id).toBe('11')
  })

  it('侧栏没有聊天页 openChatInNewTab 时，点击历史会话打开对应 Tab', () => {
    mocks.openChatInNewTab = undefined
    render(<SessionSpace />)
    expect(mocks.listOpenChatInNewTab).toBe(true)
    fireEvent.click(screen.getByText('历史会话一'))
    expect(mocks.openAIAgentChatTab).toHaveBeenCalledWith(expect.objectContaining({ SessionID: 'session-1' }))
  })

  it('活跃会话编辑成功、取消和失败', async () => {
    const active = makeSession('session-1', '历史会话一')
    const other = makeSession('session-2', '其它空间', 22)
    mocks.sessions = [active]
    mocks.kinds = { 'session-1': 'running' }
    mocks.getSessions.mockReturnValue([active, other])
    const { rerender } = render(<SessionSpace />)

    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.editTitle', hidden: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel title' }))
    expect(mocks.updateTitle).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.editTitle', hidden: true }))
    mocks.updateTitle.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Save title' }))
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'HistoryChatList.updateTitleFailed'))
    expect(mocks.setSessions).not.toHaveBeenCalled()

    rerender(<SessionSpace />)
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.editTitle', hidden: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Save title' }))
    await waitFor(() => expect(mocks.updateTitle).toHaveBeenCalledWith({ SessionID: 'session-1', Title: 'Renamed' }))
    const update = mocks.setSessions.mock.calls.at(-1)?.[0] as (prev: AISession[]) => AISession[]
    expect(update([active, other]).map((item) => item.Title)).toEqual(['Renamed', '其它空间'])
    expect(mocks.syncPage).toHaveBeenCalledWith({ sessionId: 'session-1', title: 'Renamed', emitSessionData: false })
  })

  it('活跃会话删除按全量列表去掉该条，取消和失败不改列表', async () => {
    const active = makeSession('session-1', '历史会话一')
    const other = makeSession('session-2', '其它空间', 22)
    mocks.sessions = [active]
    mocks.kinds = { 'session-1': 'running' }
    mocks.getSessions.mockReturnValue([active, other])
    render(<SessionSpace />)

    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.delete', hidden: true }))
    mocks.remove.mockRejectedValueOnce(new mocks.AISessionDeleteCancelledError('cancel'))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(mocks.notify).not.toHaveBeenCalled()
    expect(mocks.setSessions).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'HistoryChatList.delete', hidden: true })).not.toHaveClass(
        'yakit-btn-loading',
      ),
    )

    mocks.remove.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.delete', hidden: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'HistoryChatList.deleteFailed'))
    expect(mocks.setSessions).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'HistoryChatList.delete', hidden: true })).not.toHaveClass(
        'yakit-btn-loading',
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: 'HistoryChatList.delete', hidden: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'YakitButton.ok' }))
    await waitFor(() => expect(mocks.setSessions).toHaveBeenCalledWith([other]))
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
  })
})
