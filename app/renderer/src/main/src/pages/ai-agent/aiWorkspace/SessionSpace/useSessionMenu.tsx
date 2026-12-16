import { useCallback, useState, type MouseEvent } from 'react'
import type { YakitMenuItemType, YakitMenuProp } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { usePageInfo } from '@/store/pageInfo'
import emiter from '@/utils/eventBus/eventBus'
import { yakitNotify } from '@/utils/notification'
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

const MAX_INLINE_WORKSPACES = 6
type WorkspaceDialog = { session: AISession; mode: 'create' | 'pick'; initialName?: string }
export type OpenWorkspaceDialog = (session: AISession, mode: WorkspaceDialog['mode']) => void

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
  const openWorkspaceDialog = useCallback<OpenWorkspaceDialog>((session, mode) => setDialog({ session, mode }), [])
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
  openWorkspaceDialog: OpenWorkspaceDialog
}

/** 活跃会话和历史会话共用菜单，操作对象始终是打开菜单时点中的会话。 */
export const useSessionMenu = (item: AISession, actions: SessionMenuActions) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [source, setSource] = useState<AISession>()
  const [moving, setMoving] = useState(false)
  const names = useWorkspaceNames()
  const move = useMoveSessionWorkspace()
  const setOpen = (open: boolean) => setSource(open ? item : undefined)

  const data: YakitMenuItemType[] = [{ key: 'edit', label: t('HistoryChatList.editTitle') }]
  if (source && isChatSession(item)) {
    const current = resolveWorkspaceGroupKey(source.WorkSpaceId)
    const unbound = current === UNBOUND_WORKSPACE_ID
    const label = unbound ? t('SessionSpace.addToWorkspace') : t('SessionSpace.moveToWorkspace')
    const targets = Object.keys(names).filter((id) => id !== current && id !== UNBOUND_WORKSPACE_ID)
    if (targets.length > MAX_INLINE_WORKSPACES) {
      data.push({ key: 'pick', label: label + '…', disabled: moving })
    } else {
      const children: YakitMenuItemType[] = targets.map((id) => ({ key: 'workspace-' + id, label: names[id] }))
      if (!unbound) children.push({ key: 'unbind', label: t('AIWorkspace.unboundName') })
      if (children.length) children.push({ type: 'divider' })
      children.push({ key: 'create', label: t('SessionSpace.createWorkspace') })
      data.push({ key: 'workspace', label, disabled: moving, children })
    }
  }
  data.push({ key: 'delete', label: t('HistoryChatList.delete'), type: 'danger' })

  const menu: YakitMenuProp = {
    data,
    onClick: ({ key }) => {
      setOpen(false)
      if (key === 'edit') return actions.edit()
      if (key === 'delete') return actions.confirmDelete()
      if (!source || moving) return
      if (key === 'create' || key === 'pick') return actions.openWorkspaceDialog(source, key)
      const id = key === 'unbind' ? 0 : Number(key.match(/^workspace-([1-9]\d*)$/)?.[1])
      if (!Number.isSafeInteger(id)) return
      setMoving(true)
      void move(source, { WorkSpaceId: id })
        .catch((error) => yakitNotify('error', t('SessionSpace.moveFailed', { error: String(error) })))
        .finally(() => setMoving(false))
    },
  }
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setOpen(true)
  }

  return { menu, open: !!source, setOpen, onContextMenu }
}
