import { useCallback, useState, type MouseEvent } from 'react'
import type { YakitMenuItemType, YakitMenuProp } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { usePageInfo } from '@/store/pageInfo'
import emiter from '@/utils/eventBus/eventBus'
import { yakitNotify } from '@/utils/notification'
import { useSessionDirectoryMenu } from '../../coding/directoryMenu'
import { isCodingAgent } from '../../agentMode'
import { grpcMoveAISessionWorkSpace } from '../../grpc'
import { selectSidebarTab } from '../../hooks/useSidebarSession'
import { rememberSessionWorkSpaces } from '../../sessionWorkSpaceIndex'
import type { AISession } from '../../type/aiChat'
import type { SessionWorkspaceTarget } from '../../type/aiWorkSpace'
import { isChatSession } from '../../utils/isChatSession'
import CreateWorkspaceModal from '../AIWorkspaceHeader/CreateWorkspaceModal/CreateWorkspaceModal'
import { alignCurrentWorkspace } from '../alignCurrentWorkspace'
import { getWorkspaceCatalog, setWorkspaceNames, useWorkspaceNames } from '../currentWorkspace'
import { resolveWorkspaceGroupKey, UNBOUND_WORKSPACE_ID } from '../defaultWorkspace'
import WorkspacePicker from './WorkspacePicker/WorkspacePicker'

type WorkspaceDialog = { session: AISession; mode: 'create' | 'pick'; initialName?: string }
export type OpenWorkspaceDialog = (session: AISession) => void

const useMoveSessionWorkspace = () => {
  const { t } = useI18nNamespaces(['aiAgent'])
  return async ({ SessionID: sessionId, WorkSpaceId }: AISession, target: SessionWorkspaceTarget) => {
    let workspace
    try {
      workspace = await grpcMoveAISessionWorkSpace({
        SessionID: sessionId,
        ExpectedWorkSpaceId: Number(resolveWorkspaceGroupKey(WorkSpaceId)),
        ...target,
      })
    } catch (error) {
      // 原归属已失效时关闭旧表单，避免用过期的 ExpectedWorkSpaceId 重试。
      const message = String(error)
      if (message.includes('session workspace binding changed')) {
        yakitNotify('error', t('SessionSpace.workspaceChanged'))
        emiter.emit('sessionData', JSON.stringify({ type: 'refresh' }))
        return
      }
      if (message.includes('UNIMPLEMENTED')) {
        yakitNotify('error', t('SessionSpace.moveUnsupported'))
        return
      }
      throw error
    }
    // 新建工作区时，目录变更推送可能晚于本次响应。
    const id = String(workspace.Id)
    const catalog = getWorkspaceCatalog()
    if (workspace.Id && !catalog.some((entry) => entry.id === id)) {
      setWorkspaceNames([...catalog, { id, name: workspace.Name, directories: workspace.Directories }])
    }
    const updates = { WorkSpaceId: workspace.Id }
    rememberSessionWorkSpaces([{ SessionID: sessionId, ...updates }])
    if (selectSidebarTab(usePageInfo.getState()).sessionId === sessionId) alignCurrentWorkspace(workspace.Id)
    emiter.emit('sessionData', JSON.stringify({ type: 'updateSession', sessionId, updates }))
    yakitNotify('success', t('SessionSpace.movedTo', { name: workspace.Name || t('AIWorkspace.unboundName') }))
  }
}

/** 弹窗由列表持有，行被虚拟滚动回收或从活跃变成历史时仍能继续填写。 */
export const useSessionWorkspaceModal = () => {
  const [dialog, setDialog] = useState<WorkspaceDialog>()
  const openWorkspaceDialog = useCallback<OpenWorkspaceDialog>((session) => setDialog({ session, mode: 'pick' }), [])
  const names = useWorkspaceNames()
  const move = useMoveSessionWorkspace()
  const close = () => setDialog(undefined)
  const workspaceModal =
    dialog?.mode === 'pick' ? (
      <WorkspacePicker
        session={dialog.session}
        onSelect={(id) => move(dialog.session, { WorkSpaceId: id })}
        onCreate={(initialName) => setDialog({ session: dialog.session, mode: 'create', initialName })}
        onCancel={close}
      />
    ) : (
      dialog && (
        <CreateWorkspaceModal
          open
          initialName={dialog.initialName}
          names={Object.values(names)}
          onCancel={close}
          onCreate={({ name, directories }) =>
            move(dialog.session, { NewWorkSpace: { Name: name, Directories: directories } })
          }
        />
      )
    )
  return { openWorkspaceDialog, workspaceModal }
}

interface SessionMenuActions {
  edit: () => void
  confirmDelete: () => void
  openWorkspaceDialog?: OpenWorkspaceDialog
}

export const getSessionWorkspaceAction = (session: AISession) => {
  const source = session.Source ?? session.StartParams?.Source ?? ''
  // Coding 会话的执行目录和工作树在首次启动时绑定，不能单独移动会话。
  if (!isChatSession(session) || isCodingAgent(session.StartParams) || (source !== 'ai' && source !== '')) return
  return resolveWorkspaceGroupKey(session.WorkSpaceId) === UNBOUND_WORKSPACE_ID
    ? 'SessionSpace.addToWorkspace'
    : 'SessionSpace.moveToWorkspace'
}

/** 活跃会话和历史会话共用菜单，操作对象始终是打开菜单时点中的会话。 */
export const useSessionMenu = (item: AISession, actions: SessionMenuActions) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [source, setSource] = useState<AISession>()
  const [open, setOpen] = useState(false)
  const setOpenState = (next: boolean) => {
    if (next) setSource(item)
    setOpen(next)
  }

  const data: YakitMenuItemType[] = [{ key: 'edit', label: t('HistoryChatList.editTitle') }]
  const directories = useSessionDirectoryMenu(open ? source : undefined)
  const openWith = directories.item()
  if (openWith) data.push(openWith)
  const workspaceAction = source && actions.openWorkspaceDialog && getSessionWorkspaceAction(source)
  if (workspaceAction) data.push({ key: 'pick', label: t(workspaceAction) })
  data.push({ key: 'delete', label: t('HistoryChatList.delete'), type: 'danger' })

  const menu: YakitMenuProp = {
    data,
    submenuWidth: 190,
    onClick: ({ key }) => {
      setOpenState(false)
      if (directories.open(key)) return
      if (key === 'edit') return actions.edit()
      if (key === 'delete') return actions.confirmDelete()
      if (key === 'pick' && source && workspaceAction) actions.openWorkspaceDialog?.(source)
    },
  }
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setOpenState(true)
  }

  return { menu, open, setOpen: setOpenState, onContextMenu }
}
