import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { YakitRoute } from '@/enums/yakitRoute'
import type { ChatStoreState } from '@/pages/ai-re-act/hooks/aiRender'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { usePageInfo } from '@/store/pageInfo'

const emptyFileStore = createStore<Pick<ChatStoreState, 'grpcFolders' | 'draftMaterialsUpdate'>>(() => ({
  grpcFolders: [],
  draftMaterialsUpdate: 0,
}))

export const useSidebarSession = () => {
  const pageId = usePageInfo((state) => {
    const tabKey = state.currentPageTabRouteKey
    // 独立会话的一级页签 key 就是 pageId，基础 AI 页签取当前选中的子页。
    return tabKey === YakitRoute.AI_Agent ? state.getCurrentSelectPageId(tabKey) || tabKey : tabKey
  })
  const sessionId = usePageInfo((state) => {
    const info = state.queryPagesDataById(YakitRoute.AI_Agent, pageId)?.pageParamsInfo.aiAgentPageInfo
    return info?.session?.SessionID || info?.draftSessionId || ''
  })
  const sessionStore = useStore(globalSessionEngine.sessionStores, (stores) =>
    sessionId ? stores.get(sessionId) : undefined,
  )
  return { pageId, sessionId, sessionStore, renderStore: sessionStore?.renderStore ?? emptyFileStore }
}
