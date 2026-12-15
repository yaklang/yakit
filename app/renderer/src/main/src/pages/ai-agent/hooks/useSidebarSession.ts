import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { shallow } from 'zustand/shallow'
import { YakitRoute } from '@/enums/yakitRoute'
import type { ChatStoreState } from '@/pages/ai-re-act/hooks/aiRender'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { usePageInfo } from '@/store/pageInfo'

const emptyFileStore = createStore<Pick<ChatStoreState, 'grpcFolders' | 'draftMaterialsUpdate'>>(() => ({
  grpcFolders: [],
  draftMaterialsUpdate: 0,
}))

export const selectSidebarPageId = (state: ReturnType<typeof usePageInfo.getState>) => {
  const routeKey = state.currentPageTabRouteKey
  // 独立会话直接使用一级页签，基础 AI 页签还要区分选中的子页。
  return routeKey === YakitRoute.AI_Agent ? state.getCurrentSelectPageId(routeKey) || routeKey : routeKey
}

export const selectSidebarTab = (state: ReturnType<typeof usePageInfo.getState>) => {
  const routeKey = state.currentPageTabRouteKey
  const pageId = selectSidebarPageId(state)
  const info = state.queryPagesDataById(YakitRoute.AI_Agent, pageId)?.pageParamsInfo.aiAgentPageInfo
  return { routeKey, pageId, sessionId: info?.session?.SessionID || info?.draftSessionId || '' }
}

export const useSidebarSession = () => {
  const currentTab = usePageInfo(selectSidebarTab, shallow)
  const { pageId, sessionId } = currentTab
  const sessionStore = useStore(globalSessionEngine.sessionStores, (stores) =>
    sessionId ? stores.get(sessionId) : undefined,
  )
  return { currentTab, pageId, sessionId, sessionStore, renderStore: sessionStore?.renderStore ?? emptyFileStore }
}
