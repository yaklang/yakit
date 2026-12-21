import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FC } from 'react'
import { useMemoizedFn } from 'ahooks'
import classNames from 'classnames'
import {
  ChevronDownOutlined,
  GitMergeOutlined,
  CodepenOutlined,
  FolderAddOutlined,
  MessageCirclePlusOutlined,
  PlusOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { isCodingAgent } from '../../agentMode'
import { CodingProjects } from '../../coding/CodingProjects'
import { onNewChat } from '../../historyChat/HistoryChat'
import { closeDeletedSessionTabs } from '../../historyChat/utils'
import { handleClearAIImage } from '../../components/aiMilkdownInput/aiCustomFile/hooks/useDeleteAIImageByNode'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { AISourceEnum } from '@/pages/ai-re-act/hooks/grpcApi'
import { getImageStoreKeyByAISource } from '@/pages/ai-re-act/hooks/useGetChatDataStoreKey'
import useAIAgentStore from '../../useContext/useStore'
import { SideSettingButton } from '../../aiChatWelcome/AIChatWelcomeSideSetting'
import {
  grpcCountUnboundWorkspaceSessions,
  grpcCreateAIWorkSpace,
  grpcDeleteAIWorkSpace,
  grpcListWorkspaceSessionIds,
  grpcUpdateAIWorkSpace,
  grpcWorkspaceHasRunningSession,
} from '@/pages/ai-agent/grpc'
import { YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import emiter from '@/utils/eventBus/eventBus'
import { yakitNotify } from '@/utils/notification'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { LocalGVS } from '@/enums/localGlobal'
import AIEntryGuide from '../../components/AIEntryGuide/AIEntryGuide'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import CreateWorkspaceModal from './CreateWorkspaceModal/CreateWorkspaceModal'
import type { CreateWorkspaceValue } from './CreateWorkspaceModal/CreateWorkspaceModal'
import {
  applyPendingWorkspaceAlignment,
  markWorkspaceSelected,
  workspaceChosenDuringRead,
} from '../alignCurrentWorkspace'
import { getWorkspaceCatalog, subscribeWorkspaceCatalog } from '../currentWorkspace'
import {
  beginWorkspaceCatalogLoad,
  isWorkspaceCatalogLoadCurrent,
  noteWorkspaceCatalogPublished,
  queryWorkspaceItems,
} from '../loadWorkspaceCatalog'
import { useActiveSessionCountByWorkspace } from '../SessionSpace/sessionActivity'
import WorkspaceSelectPanel from './WorkspaceSelectPanel/WorkspaceSelectPanel'
import type { WorkspaceItem } from './type'
import { UNBOUND_WORKSPACE, UNBOUND_WORKSPACE_ID, workspaceDisplayName } from '../defaultWorkspace'
import {
  addToCurrentWorkspace,
  getCurrentWorkspace,
  setCurrentWorkspace,
  setWorkspaceNames,
  subscribeCurrentWorkspace,
} from '../workspaceSelection'
import styles from './AIWorkspaceHeader.module.scss'

export interface AIWorkspaceHeaderProps {
  name?: string
  createRequest?: { id: number; paths?: string[] }
  onCreateRequestHandled?: () => void
  onSelect?: (item: WorkspaceItem) => void
  onCreateWorkspace?: (name: string) => void
}

const WORKSPACE_KEY = RemoteAIAgentGV.AIAgentSelectedWorkSpace

const AIWorkspaceHeader: FC<AIWorkspaceHeaderProps> = ({
  name,
  createRequest,
  onCreateRequestHandled,
  onSelect,
  onCreateWorkspace,
}) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const { openChatInNewTab, pageId, setting } = useAIAgentStore()
  const addButtonId = useId()
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<WorkspaceItem>()
  const [selectOpen, setSelectOpen] = useState(false)
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([])
  const workspacesRef = useRef<WorkspaceItem[]>([])
  const activeCounts = useActiveSessionCountByWorkspace()
  const panelWorkspaces = useMemo(
    () => workspaces.map((item) => ({ ...item, activeCount: activeCounts[item.id] ?? 0 })),
    [workspaces, activeCounts],
  )
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    workspacesRef.current = workspaces
  }, [workspaces])
  useEffect(
    () =>
      subscribeWorkspaceCatalog(() => {
        const items = withUnboundSessionCount(
          getWorkspaceCatalog().map((item) => ({ ...item, folderCount: item.directories.length })),
        )
        workspacesRef.current = items
        setWorkspaces(items)
      }),
    [],
  )
  const [selectedId, setSelectedId] = useState<string>()
  const selectedIdRef = useRef<string | undefined>(undefined)
  const restoredRef = useRef(false)
  const preferenceFallbackIdRef = useRef<string>()
  const loadGenerationRef = useRef(0)
  const preferenceRestoreRef = useRef<Promise<{ ok: true; value?: string } | { ok: false }>>()
  const unboundSessionCountRef = useRef<number>()
  const selected = workspaces.find((item) => item.id === selectedId)

  const withUnboundSessionCount = (items: WorkspaceItem[]) => {
    const count = unboundSessionCountRef.current
    if (count == null) return items
    return items.map((item) => (item.id === UNBOUND_WORKSPACE_ID ? { ...item, sessionCount: count } : item))
  }

  const rememberSelection = useMemoizedFn((item?: WorkspaceItem) => {
    markWorkspaceSelected()
    preferenceFallbackIdRef.current = undefined
    const changed = selectedIdRef.current !== item?.id
    selectedIdRef.current = item?.id
    setSelectedId(item?.id)
    setCurrentWorkspace(item)
    if (item) setRemoteValue(WORKSPACE_KEY, item.id)
    if (changed && item) onSelect?.(item)
  })

  const syncSelection = useMemoizedFn(async (items: WorkspaceItem[], generation: number, seq: number) => {
    const currentLoad = () => generation === loadGenerationRef.current && isWorkspaceCatalogLoadCurrent(seq)
    const liveBefore = getCurrentWorkspace()?.id
    let preferred = selectedIdRef.current
    let preferenceOk = true
    if (!restoredRef.current) {
      if (!preferenceRestoreRef.current) {
        preferenceRestoreRef.current = getRemoteValue(WORKSPACE_KEY)
          .then((value) => ({ ok: true as const, value: value || undefined }))
          .catch(() => ({ ok: false as const }))
      }
      const read = await preferenceRestoreRef.current
      if (!currentLoad()) return
      if (!read.ok) {
        preferenceRestoreRef.current = undefined
        preferenceOk = false
      } else {
        preferenceFallbackIdRef.current = undefined
        preferred = read.value
        restoredRef.current = true
      }
    }
    if (!currentLoad()) return
    if (applyPendingWorkspaceAlignment()) {
      preferenceFallbackIdRef.current = undefined
      const aligned = getCurrentWorkspace()
      const alignedItem = aligned && items.find((item) => item.id === aligned.id)
      if (alignedItem) {
        selectedIdRef.current = alignedItem.id
        setSelectedId(alignedItem.id)
        setCurrentWorkspace(alignedItem)
        return
      }
    }
    if (!preferenceOk && !selectedIdRef.current && !workspaceChosenDuringRead(liveBefore)) {
      const fallback = UNBOUND_WORKSPACE
      if (fallback) {
        preferenceFallbackIdRef.current = fallback.id
        setSelectedId(fallback.id)
        setCurrentWorkspace(fallback)
      }
      return
    }
    const chosen = workspaceChosenDuringRead(liveBefore)
    const keepId = selectedIdRef.current || chosen?.id
    const kept = keepId ? items.find((item) => item.id === keepId) : undefined
    if (kept) {
      selectedIdRef.current = kept.id
      setSelectedId(kept.id)
      setCurrentWorkspace(kept)
      return
    }
    const current = preferenceOk ? items.find((item) => item.id === preferred) : undefined
    const next = current ?? UNBOUND_WORKSPACE
    if (!next) {
      selectedIdRef.current = undefined
      setSelectedId(undefined)
      setCurrentWorkspace(undefined)
      return
    }
    const changed = selectedIdRef.current !== next.id
    selectedIdRef.current = next.id
    setSelectedId(next.id)
    setCurrentWorkspace(next)
    if (preferenceOk && !current) setRemoteValue(WORKSPACE_KEY, next.id)
    if (changed) onSelect?.(next)
  })

  const loadWorkspaces = useMemoizedFn(async () => {
    const generation = ++loadGenerationRef.current
    const seq = beginWorkspaceCatalogLoad()
    try {
      const [items, unboundCount] = await Promise.all([
        queryWorkspaceItems(),
        grpcCountUnboundWorkspaceSessions().catch(() => unboundSessionCountRef.current),
      ])
      if (generation !== loadGenerationRef.current || !isWorkspaceCatalogLoadCurrent(seq)) return workspacesRef.current
      unboundSessionCountRef.current = typeof unboundCount === 'number' ? unboundCount : undefined
      const next = withUnboundSessionCount(items)
      setWorkspaceNames(items)
      noteWorkspaceCatalogPublished(seq)
      workspacesRef.current = next
      setWorkspaces(next)
      await syncSelection(items, generation, seq)
      return generation === loadGenerationRef.current ? next : workspacesRef.current
    } catch {
      return workspacesRef.current
    } finally {
      if (generation === loadGenerationRef.current) setLoaded(true)
    }
  })

  useEffect(() => {
    loadWorkspaces()
  }, [loadWorkspaces])

  useEffect(() => {
    return subscribeCurrentWorkspace(() => {
      const current = getCurrentWorkspace()
      if (!current) return
      if (current.id === preferenceFallbackIdRef.current) return
      preferenceFallbackIdRef.current = undefined
      selectedIdRef.current = current.id
      setSelectedId(current.id)
      setWorkspaces((prev) =>
        prev.map((item) =>
          item.id === current.id
            ? { ...item, name: current.name, directories: current.directories, folderCount: current.directories.length }
            : item,
        ),
      )
    })
  }, [])

  useEffect(() => {
    if (selectOpen) loadWorkspaces()
  }, [selectOpen, loadWorkspaces])
  const label = workspaceDisplayName(name || selected?.name || '', t)

  const handleSelectWorkspace = useMemoizedFn((item: WorkspaceItem) => {
    setSelectOpen(false)
    rememberSelection(item)
  })

  const handleOpenCreate = useMemoizedFn(() => {
    setSelectOpen(false)
    setEditing(undefined)
    setCreateOpen(true)
  })

  const handleOpenEdit = useMemoizedFn((item: WorkspaceItem) => {
    if (item.id === UNBOUND_WORKSPACE_ID) return
    setSelectOpen(false)
    setCreateOpen(false)
    setEditing(item)
  })

  const handleCloseModal = useMemoizedFn(() => {
    setCreateOpen(false)
    setEditing(undefined)
    onCreateRequestHandled?.()
  })

  const handleCreateWorkspace = useMemoizedFn(async ({ name, directories }: CreateWorkspaceValue) => {
    const result = await grpcCreateAIWorkSpace({ Name: name, Directories: directories })
    const items = await loadWorkspaces()
    const created = items.find((item) => item.id === String(result.CreateID))
    if (created) rememberSelection(created)
    onCreateWorkspace?.(name)
  })

  const handleDeleteWorkspace = useMemoizedFn((item: WorkspaceItem) => {
    if (item.id === UNBOUND_WORKSPACE_ID) return
    if ((activeCounts[item.id] ?? 0) > 0) {
      yakitNotify('warning', t('AIWorkspace.deleteBlockedByRunning'))
      return
    }
    const modal = YakitModalConfirm({
      width: 420,
      type: 'white',
      onCancelText: (modalT) => modalT('YakitButton.cancel'),
      onOkText: (modalT) => modalT('YakitButton.delete'),
      okButtonProps: { colors: 'danger' },
      title: (modalT) => modalT('AIWorkspace.deleteWorkspace'),
      content: (modalT) =>
        modalT('AIWorkspace.deleteConfirm', {
          name: item.name.length > 20 ? `${item.name.slice(0, 20)}...` : item.name,
        }),
      onOk: () => {
        const workspaceId = Number(item.id)
        void grpcWorkspaceHasRunningSession(workspaceId)
          .then((running) => {
            if (running) {
              yakitNotify('warning', t('AIWorkspace.deleteBlockedByRunning'))
              modal.destroy()
              return
            }
            const index = workspaces.findIndex((workspace) => workspace.id === item.id)
            const remaining = workspaces.filter((workspace) => workspace.id !== item.id)
            const next = selectedIdRef.current === item.id ? (remaining[index] ?? remaining[index - 1]) : undefined
            return grpcListWorkspaceSessionIds(workspaceId)
              .then((remoteSessionIds) => {
                const sessionIds = [...new Set(remoteSessionIds)]
                return grpcDeleteAIWorkSpace({ Id: [workspaceId] })
                  .then(() => {
                    if (editing?.id === item.id) setEditing(undefined)
                    if (next) rememberSelection(next)
                    else if (selectedIdRef.current === item.id) {
                      selectedIdRef.current = undefined
                      setSelectedId(undefined)
                      setCurrentWorkspace(undefined)
                    }
                    loadWorkspaces()
                    emiter.emit('sessionData', JSON.stringify({ type: 'refresh' }))
                    if (sessionIds.length) {
                      handleClearAIImage(
                        {
                          chatDataStoreKey: getImageStoreKeyByAISource(AISourceEnum.aiAgent),
                          sessionID: sessionIds,
                        },
                        {
                          onError: (error) => {
                            yakitNotify('error', t('AIWorkspace.imageClearFailed', { error: error || '' }))
                          },
                        },
                      )
                      void globalSessionEngine.deleteSessions({ sessionIds, source: [] }).catch((error) => {
                        yakitNotify('error', t('AIWorkspace.updateFailed', { error: String(error) }))
                      })
                    }
                    closeDeletedSessionTabs({ Filter: { WorkSpaceId: [workspaceId] } })
                  })
                  .catch(() => {
                    // 失败提示由 grpc 层弹出，这里只关掉确认框
                  })
              })
              .catch((error) => {
                yakitNotify('error', t('AIWorkspace.deleteSessionListFailed', { error: String(error) }))
              })
              .finally(() => {
                modal.destroy()
              })
          })
          .catch((error) => {
            yakitNotify('error', t('AIWorkspace.deleteCheckFailed', { error: String(error) }))
            modal.destroy()
          })
      },
      onCancel: () => modal.destroy(),
    })
  })

  const handleUpdateWorkspace = useMemoizedFn(async ({ name, directories }: CreateWorkspaceValue) => {
    if (!editing) return
    await grpcUpdateAIWorkSpace({ Id: Number(editing.id), Name: name, Directories: directories })
    const items = await loadWorkspaces()
    const updated = items.find((item) => item.id === editing.id)
    if (updated && updated.id === selectedId) onSelect?.(updated)
  })

  const handleMenuClick = useMemoizedFn(({ key }: { key: string }) => {
    switch (key) {
      case 'workspace':
        setEditing(undefined)
        setCreateOpen(true)
        break
      case 'session':
        if (isCodingAgent(setting)) onNewChat(true, pageId, setting)
        else onNewChat(openChatInNewTab ?? true, pageId)
        break
      case 'folder':
        addToCurrentWorkspace(true)
        break
      default:
        break
    }
  })

  return (
    <div className={styles['ai-workspace-header']}>
      <YakitPopover
        trigger="click"
        placement="bottomLeft"
        arrow={false}
        open={selectOpen}
        onOpenChange={setSelectOpen}
        destroyOnHidden
        classNames={{ root: styles['workspace-select-popover'] }}
        content={
          <WorkspaceSelectPanel
            workspaces={panelWorkspaces}
            loaded={loaded}
            selectedId={selectedId}
            onSelect={handleSelectWorkspace}
            onCreate={handleOpenCreate}
            onEdit={handleOpenEdit}
            onDelete={handleDeleteWorkspace}
          />
        }
      >
        <YakitButton
          type="outline2"
          size="large"
          radius={50}
          className={styles['workspace-select']}
          aria-label={label}
          aria-haspopup="listbox"
          aria-expanded={selectOpen}
        >
          <CodepenOutlined size={16} color="currentColor" />
          <span className={styles['workspace-name']}>{label}</span>
          <ChevronDownOutlined
            className={classNames(styles['workspace-chevron'], { [styles['workspace-chevron-open']]: selectOpen })}
            size={16}
            color="currentColor"
          />
        </YakitButton>
      </YakitPopover>
      <YakitDropdownMenu
        dropdown={{ trigger: ['click'], placement: 'bottomRight' }}
        menu={{
          data: [
            {
              key: 'workspace',
              label: t('AIWorkspace.addWorkspace'),
              itemIcon: <CodepenOutlined color="currentColor" />,
            },
            {
              key: 'session',
              label: t('HistoryChat.newChat'),
              itemIcon: <MessageCirclePlusOutlined color="currentColor" />,
            },
            {
              key: 'folder',
              label: t('AIWorkspace.addFolder'),
              itemIcon: <FolderAddOutlined color="currentColor" />,
            },
          ],
          onClick: handleMenuClick,
        }}
      >
        <YakitButton
          id={addButtonId}
          type="text2"
          icon={<PlusOutlined color="currentColor" size={16} />}
          aria-label={t('AIWorkspace.add')}
        />
      </YakitDropdownMenu>
      <AIEntryGuide
        targetId={addButtonId}
        cacheKey={LocalGVS.AIWorkspaceAddGuideSeen}
        placement="right"
        title={t('AIWorkspace.addGuideTitle')}
        content={t('AIWorkspace.addGuideContent')}
      />
      {isCodingAgent(setting) && (
        <YakitPopover
          trigger="click"
          placement="bottomLeft"
          arrow={false}
          destroyOnHidden
          content={
            <div className={styles['coding-shortcuts']}>
              <CodingProjects />
            </div>
          }
        >
          <YakitButton
            type="text2"
            icon={<GitMergeOutlined size={16} />}
            title={t('CodingAgent.projects')}
            aria-label={t('CodingAgent.projects')}
          />
        </YakitPopover>
      )}
      <SideSettingButton />
      <CreateWorkspaceModal
        open={createOpen || !!editing || !!createRequest}
        requireDirectory={isCodingAgent(setting)}
        workspace={editing}
        initialDroppedPaths={editing ? undefined : createRequest?.paths}
        names={workspaces.map((item) => item.name)}
        onCancel={handleCloseModal}
        onCreate={editing ? handleUpdateWorkspace : handleCreateWorkspace}
      />
    </div>
  )
}

export default AIWorkspaceHeader
