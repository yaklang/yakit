import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VirtuosoMockContext } from 'react-virtuoso'
import { createStore } from 'zustand/vanilla'
import { AIAgentSideList } from '../AIAgentSideList'
import emiter from '@/utils/eventBus/eventBus'
import { YakitRoute } from '@/enums/yakitRoute'

const session = { SessionID: 'history-session', Title: '历史对话测试', Source: 'ai', UpdatedAt: 1 }
const sessionStores = createStore(() => new Map())

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))
vi.mock('@/components/yakitSideTab/YakitSideTab', () => ({
  YakitSideTab: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
vi.mock('../aiChatWelcome/FileTreeList/FileTreeList', () => ({ default: () => null }))
vi.mock('../browserInstances/BrowserInstancesPanel', () => ({ BrowserInstancesPanel: () => null }))
vi.mock('../aiChatWelcome/AIChatWelcomeSideSetting', () => ({ SideSettingButton: () => null }))
vi.mock('../UtilModals', () => ({ EditChatNameModal: () => null }))
vi.mock('../grpc', () => ({ grpcDeleteAISession: vi.fn(), grpcUpdateAISessionTitle: vi.fn() }))
vi.mock('../historyChat/utils', async () => ({
  ...(await import('../historyChat/deleteSource')),
  handAIHistoryChatRemove: vi.fn(),
  AISessionDeleteCancelledError: class extends Error {},
}))
vi.mock('../historyChat/HistoryChatList/hook/useSessionList', () => ({
  default: () => [
    { sessions: [session] },
    { setSessions: vi.fn(), getSessions: () => [session], loadHistoryData: async () => 1 },
  ],
}))
vi.mock('@/store/pageInfo', () => ({
  usePageInfo: Object.assign(() => YakitRoute.AI_Agent, { getState: () => ({ pages: new Map() }) }),
}))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: {
    get sessionStores() {
      return sessionStores
    },
    getSessionExecute: () => false,
  },
}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentSessionId', () => ({ default: () => '' }))

afterEach(() => vi.restoreAllMocks())

const renderSidebar = () =>
  render(
    <VirtuosoMockContext.Provider value={{ viewportHeight: 480, itemHeight: 32 }}>
      <AIAgentSideList show setShow={vi.fn()} />
    </VirtuosoMockContext.Provider>,
  )

describe('独立工作区侧栏导航', () => {
  it('没有聊天页 Provider 时，点击历史会话打开对应 AI 页面', async () => {
    const emit = vi.spyOn(emiter, 'emit')
    renderSidebar()
    fireEvent.click(await screen.findByText(session.Title))
    expect(emit).toHaveBeenCalledWith(
      'openPage',
      JSON.stringify({
        route: YakitRoute.AI_Agent,
        params: { aiAgentPageInfo: { session } },
      }),
    )
  })

  it('没有聊天页 Provider 时，新建按钮打开 AI 欢迎页', async () => {
    const emit = vi.spyOn(emiter, 'emit')
    renderSidebar()
    fireEvent.click(screen.getByRole('button', { name: 'HistoryChat.newChat' }))
    expect(emit).toHaveBeenCalledWith(
      'openPage',
      JSON.stringify({
        route: YakitRoute.AI_Agent,
        params: { aiAgentPageInfo: {} },
      }),
    )
  })
})
