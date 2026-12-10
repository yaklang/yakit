import { type Dispatch, type SetStateAction, createContext } from 'react'
import type { AIAgentSetting } from '../aiAgentType'
import type { AISession } from '../type/aiChat'
import type { AIChatIPCStartParams } from '@/pages/ai-re-act/hooks/type'
import { AIAgentSettingDefault } from '../defaultConstant'
import type { useChatIPC } from '@/pages/ai-re-act/hooks/useChatIPC'
import type { ChatMultiSessionController, PendingAIChat } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'

export interface AIAgentContextStore {
  /** 全局配置 */
  setting: AIAgentSetting
  /** 当前展示对话 */
  activeChat?: AISession
  /** 一级页新建/历史开新 Tab；嵌入页页内切换 */
  openChatInNewTab?: boolean
  /** 所属一级 Tab routeKey，多开时事件只回本实例 */
  pageId?: string
  pendingChat?: PendingAIChat
}

/** 上层 onStart 入参：route/pageId 由 useChatIPC 注入，调用方无需传递 */
export interface UseChatIPCStartParams
  extends
    Omit<AIChatIPCStartParams, 'route' | 'pageId'>,
    Omit<NonNullable<Parameters<ChatMultiSessionController['handleStartSession']>[1]>, 'onLinkSuccess'> {
  /** 后台绑定仍发布会话；foreground 为 false 时不得抢占当前视图。 */
  onLinkSuccess?: (sessionId: string, foreground: boolean) => void
}
export interface AIAgentContextDispatcher extends Omit<
  ReturnType<typeof useChatIPC>,
  'pendingChat' | 'detachPendingChat'
> {
  setSetting: Dispatch<SetStateAction<AIAgentSetting>>
  /** 按目标 SessionID 更新页面设置；若父级已切换到其他会话则忽略，避免旧会话异步回调污染新会话。 */
  setSettingForSession?: (sessionId: string, action: SetStateAction<AIAgentSetting>) => void
  getSetting: () => AIAgentSetting
  setActiveChat: Dispatch<SetStateAction<AISession | undefined>>
}

export interface AIAgentContextValue {
  store: AIAgentContextStore
  dispatcher: AIAgentContextDispatcher
}

export default createContext<AIAgentContextValue>({
  store: {
    setting: { ...AIAgentSettingDefault },
    activeChat: undefined,
  },
  dispatcher: {
    setSetting: () => {},
    setSettingForSession: () => {},
    getSetting: () => AIAgentSettingDefault,
    setActiveChat: () => {},

    onStart: () => false,
    cancelPendingChat: () => {},
    onSend: () => false,
    onClose: () => {},
    onUpdatePageId: () => {},
  },
})
