import { useLayoutEffect } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { isCodingAgent } from '../agentMode'
import type { AIAgentContextDispatcher, AIAgentContextStore, AIAgentContextValue } from '../useContext/AIAgentContext'

// 独立侧栏位于聊天页 Provider 外。按页签共享现有上下文，后台任务不会切换前台项目。
const codingTabs = createStore(() => new Map<string, AIAgentContextValue>())

export function useRegisterCodingSidebar(
  pageId: string,
  store: AIAgentContextStore,
  dispatcher: AIAgentContextDispatcher,
) {
  useLayoutEffect(() => {
    if (!isCodingAgent(store.setting)) return
    codingTabs.setState((tabs) => new Map(tabs).set(pageId, { store, dispatcher }), true)
    return () => {
      codingTabs.setState((tabs) => {
        const next = new Map(tabs)
        next.delete(pageId)
        return next
      }, true)
    }
  }, [pageId, store, dispatcher])
}

export const useCodingSidebar = (pageId: string) => useStore(codingTabs, (tabs) => tabs.get(pageId))
