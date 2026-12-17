import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { shallow } from 'zustand/shallow'
import { useStoreWithEqualityFn } from 'zustand/traditional'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import type { ChatStoreState } from '@/pages/ai-re-act/hooks/aiRender'
import { sessionWorkSpaceIndex } from '../../sessionWorkSpaceIndex'
import { useCurrentWorkspace, useWorkspaceNames } from '../currentWorkspace'
import { resolveWorkspaceGroupKey, UNBOUND_WORKSPACE_ID } from '../defaultWorkspace'
import type { SessionSpaceView } from './type'
import { sessionItemKindFromState } from './sessionActivity'

// 历史页签可能早于会话注册。读取状态不能为它创建占位会话。
const emptySession = createStore<ChatStoreState | undefined>(() => undefined)

export const useSessionWorkspace = (sessionId: string, fallbackWorkspaceId?: number) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const names = useWorkspaceNames()
  const current = useCurrentWorkspace()
  const indexedId = useStore(sessionWorkSpaceIndex, (state) => state.ids[sessionId])
  const workspaceId = resolveWorkspaceGroupKey(
    indexedId ?? fallbackWorkspaceId ?? globalSessionEngine.getSession(sessionId)?.request.WorkSpaceId,
  )
  const workspaceName =
    workspaceId === UNBOUND_WORKSPACE_ID
      ? t('AIWorkspace.unboundName')
      : names[workspaceId] || (current?.id === workspaceId ? current.name : '')

  return { workspaceId, workspaceName }
}

export const useAISessionStatus = (session?: SessionSpaceView) => {
  const sessionId = session?.SessionID ?? ''
  const store = useStore(globalSessionEngine.sessionStores, (stores) => stores.get(sessionId))
  const { status, focusMode } = useStoreWithEqualityFn(
    store ?? emptySession,
    (state) => ({
      status: sessionItemKindFromState(state, !!globalSessionEngine.getSession(sessionId)?.meta.createChatQuestion),
      focusMode: state?.focusMode?.trim() || '',
    }),
    shallow,
  )
  const { workspaceId, workspaceName } = useSessionWorkspace(sessionId, session?.WorkSpaceId)
  if (!session) return undefined
  const tabLabel = focusMode || (workspaceId === UNBOUND_WORKSPACE_ID ? '' : workspaceName)
  return { status: status === 'idle' && session.kind === 'error' ? session.kind : status, tabLabel, focusMode }
}
