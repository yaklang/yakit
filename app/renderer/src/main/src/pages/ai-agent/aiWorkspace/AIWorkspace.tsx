import { useContext, useEffect, useMemo, useRef, useState, type DragEvent, type FC } from 'react'
import { useCreation, useMemoizedFn } from 'ahooks'
import { useStore } from 'zustand'
import { XOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import type { FileNodeProps } from '@/pages/yakRunner/FileTree/FileTreeType'
import { SplitView } from '@/pages/yakRunner/SplitView/SplitView'
import { SlidePanels } from '@/components/SlidePanels/SlidePanels'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import emiter from '@/utils/eventBus/eventBus'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import { useSidebarSession } from '../hooks/useSidebarSession'
import { draftForWorkspace } from '../coding/binding'
import { isChatSession } from '../utils/isChatSession'
import { CodingDirectoryContext, useDirectoryMenu } from '../coding/directoryMenu'
import { useCodingSidebar } from '../coding/sidebar'
import AIAgentContext from '../useContext/AIAgentContext'
import AIAgentSideBox from '../components/aiAgentSideBox/AIAgentSideBox'
import FolderDropZone from '../components/FolderDropZone/FolderDropZone'
import FileTreeSystemListWrapper from '../components/aiFileSystemList/FileTreeSystemListWrapper/FileTreeSystemListWrapper'
import FileTreeDrop from '../aiChatWelcome/FileTreeDrop/FileTreeDrop'
import FileTreeSearchView from '../aiChatWelcome/FileTreeList/FileTreeSearchView/FileTreeSearchView'
import {
  FileTreeSearchScope,
  type FileTreeSearchScopeValue,
} from '../aiChatWelcome/FileTreeList/FileTreeSearchView/constants'
import { openSidebarFilePreview } from '../aiChatWelcome/FileTreeList/sidebarFilePreview'
import AIWorkspaceHeader from './AIWorkspaceHeader/AIWorkspaceHeader'
import { getCurrentWorkspace, useCurrentWorkspace } from './currentWorkspace'
import { UNBOUND_WORKSPACE_ID } from './defaultWorkspace'
import { addToCurrentWorkspace, removeFromCurrentWorkspace, useWorkspaceDirectories } from './workspaceSelection'
import SessionSpace from './SessionSpace/SessionSpace'
import styles from './AIWorkspace.module.scss'

const removeWorkspaceRoot = async (path: string, element: HTMLDivElement | null) => {
  const workspaceId = getCurrentWorkspace()?.id
  if (!element?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return removeFromCurrentWorkspace(path)
  }

  const animation = element.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(-6px)' }], {
    duration: 150,
    easing: 'ease-out',
    fill: 'forwards',
  })
  try {
    await animation.finished
  } catch {
    // 动画取消时仍按当前工作空间判断是否移除。
  }
  if (getCurrentWorkspace()?.id === workspaceId) await removeFromCurrentWorkspace(path)
  const current = getCurrentWorkspace()
  if (current?.id !== workspaceId || current?.directories.includes(path)) animation.cancel()
}

const AIWorkspace: FC = () => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const [selected, setSelected] = useState<FileNodeProps | undefined>()
  const [isSearchView, setIsSearchView] = useState(false)
  const [collapsedPane, setCollapsedPane] = useState<'files' | 'sessions'>()
  const [dragging, setDragging] = useState(false)
  const [createRequest, setCreateRequest] = useState<{ id: number; paths: string[] }>()
  const [searchScope, setSearchScope] = useState<FileTreeSearchScopeValue>(FileTreeSearchScope.All)
  const [searchScopePath, setSearchScopePath] = useState<string>()
  const dragDepth = useRef(0)
  const createRequestId = useRef(0)
  const parentAgentContext = useContext(AIAgentContext)
  const { pageId, sessionId, sessionStore, renderStore } = useSidebarSession()
  const codingTab = useCodingSidebar(pageId)
  const agentContext = useMemo(
    () => (codingTab ? { ...codingTab, store: { ...codingTab.store, openChatInNewTab: true } } : parentAgentContext),
    [codingTab, parentAgentContext],
  )
  const currentWorkspace = useCurrentWorkspace()
  const isUnboundWorkspace = (currentWorkspace?.id ?? UNBOUND_WORKSPACE_ID) === UNBOUND_WORKSPACE_ID
  const coding = codingTab?.store
  const locked = isChatSession(coding?.activeChat) || !!coding?.pendingChat
  const directoryMenu = useDirectoryMenu(
    locked && coding?.setting.CodingWorkspaceID === currentWorkspace?.id ? coding?.setting : undefined,
    !!coding,
  )
  const snapshot = directoryMenu.paths
  const workspaceDirectories = useWorkspaceDirectories(snapshot)
  const hasPaths = !!(snapshot?.length || currentWorkspace?.directories?.length)

  // Only the visible, unsent draft follows the sidebar. Changing projects clears one-shot Git options.
  useEffect(() => {
    if (!codingTab || locked || !currentWorkspace) return
    const { setting } = codingTab.store
    const draft = draftForWorkspace(currentWorkspace)
    if (
      (setting.CodingWorkspaceID || '') === draft.CodingWorkspaceID &&
      (setting.CodingWorktreeID ||
        JSON.stringify(setting.CodingSourceRoots || []) === JSON.stringify(draft.CodingSourceRoots))
    )
      return
    codingTab.dispatcher.setSetting((old) => ({ ...old, ...draft }))
  }, [codingTab, locked, currentWorkspace])
  const draftMaterialsUpdate = useStore(renderStore, (state) => state.draftMaterialsUpdate)
  const addedFilePaths = useCreation(() => {
    if (!sessionStore || !sessionId) return []
    return globalSessionEngine.getSession(sessionId)?.rawData.draftMaterials.files.map((file) => file.path) ?? []
  }, [sessionId, sessionStore, draftMaterialsUpdate])

  const onSelect = useMemoizedFn((node?: FileNodeProps) => {
    setSelected(node)
    if (node && !node.isFolder) openSidebarFilePreview(node.path)
  })
  const onRemoveAddedFile = useMemoizedFn((path: string) => {
    emiter.emit('removeAIFileMaterial', JSON.stringify({ sessionId, path }))
  })
  const openSearch = useMemoizedFn((scope: FileTreeSearchScopeValue, path?: string) => {
    setSearchScope(scope)
    setSearchScopePath(path)
    setIsSearchView(true)
  })
  const openCreate = useMemoizedFn((paths: string[] = []) => {
    setCreateRequest({ id: ++createRequestId.current, paths })
  })
  const handleCreateRequestHandled = useMemoizedFn(() => setCreateRequest(undefined))
  const dropFolders = useMemoizedFn((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    dragDepth.current = 0
    setDragging(false)
    if (!Array.from(event.dataTransfer.types).includes('Files')) return
    const paths = Array.from(event.dataTransfer.files).map((file) => (file as File & { path?: string }).path || '')
    if (paths.length) openCreate(paths)
  })

  const pane = (
    <AIAgentSideBox
      {...(isSearchView
        ? {
            title: t('YakitInput.search'),
            extra: (
              <YakitButton
                type="text2"
                title={t('YakitButton.close')}
                aria-label={t('YakitButton.close')}
                icon={<XOutlined color="currentColor" size={16} />}
                onClick={() => setIsSearchView(false)}
              />
            ),
          }
        : {
            header: (
              <AIWorkspaceHeader createRequest={createRequest} onCreateRequestHandled={handleCreateRequestHandled} />
            ),
          })}
    >
      <SlidePanels
        showSecond={isSearchView}
        data-testid="ai-workspace-view-track"
        first={
          isUnboundWorkspace ? (
            <div className={styles['unbound-workspace']}>
              <div
                className={styles['unbound-create']}
                onDrop={dropFolders}
                onDragEnter={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  if (!Array.from(event.dataTransfer.types).includes('Files')) return
                  dragDepth.current += 1
                  setDragging(true)
                }}
                onDragOver={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  event.dataTransfer.dropEffect = Array.from(event.dataTransfer.types).includes('Files')
                    ? 'copy'
                    : 'none'
                }}
                onDragLeave={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  dragDepth.current = Math.max(0, dragDepth.current - 1)
                  if (!dragDepth.current) setDragging(false)
                }}
              >
                <FolderDropZone mode="create" dragging={dragging} onClick={() => openCreate()} />
              </div>
              <SessionSpace />
            </div>
          ) : (
            <SplitView
              key={hasPaths ? 'with-paths' : 'empty'}
              isVertical
              minWidth={0}
              minHeight={80}
              defaultSizes={hasPaths ? [0.7, 1.3] : [164, undefined]}
              // 标题 32px，拖放区上下边框 4px，给分隔线按钮留 8px。
              firstPaneCollapsedHeight={collapsedPane === 'files' ? 44 : undefined}
              isLastHidden={collapsedPane === 'sessions'}
              lastPaneToggle={{
                collapseLabel: t('AIWorkspace.collapseSessions'),
                expandLabel: t('AIWorkspace.expandSessions'),
                onChange: (hidden) => setCollapsedPane(hidden ? 'sessions' : undefined),
              }}
              className={styles['ai-workspace-split']}
              sashClassName={styles['ai-workspace-sash']}
              elements={[
                {
                  element: (
                    <div className={styles['folder-pane']}>
                      <FileTreeDrop>
                        {({ setDragSource }) => (
                          <FileTreeSystemListWrapper
                            variant="sidebar"
                            isOpen
                            expanded={collapsedPane !== 'files'}
                            onExpandedChange={(expanded) => setCollapsedPane(expanded ? undefined : 'files')}
                            title={t('FileTreeSystem.fileSystem')}
                            path={workspaceDirectories}
                            onOpenFolder={() => addToCurrentWorkspace(true)}
                            onTitleSearch={() => openSearch(FileTreeSearchScope.All)}
                            onRootSearch={(path) => openSearch(FileTreeSearchScope.UserFolder, path)}
                            showTitleActions={!snapshot}
                            onRemoveRoot={snapshot ? undefined : removeWorkspaceRoot}
                            removeRootLabel={t('AIWorkspace.removeFromWorkspace')}
                            selected={selected}
                            setSelected={onSelect}
                            addedFilePaths={addedFilePaths}
                            onRemoveAddedFile={onRemoveAddedFile}
                            onTreeDragStart={() => setDragSource('AIRreeToChat')}
                            onTreeDragEnd={() => setDragSource(null)}
                          />
                        )}
                      </FileTreeDrop>
                    </div>
                  ),
                },
                {
                  element: <SessionSpace />,
                },
              ]}
            />
          )
        }
        second={
          <FileTreeSearchView
            active={isSearchView}
            scopePreset={searchScope}
            scopePathPreset={searchScopePath}
            setSelected={setSelected}
          />
        }
      />
    </AIAgentSideBox>
  )
  return (
    <AIAgentContext.Provider value={agentContext}>
      <CodingDirectoryContext.Provider value={codingTab ? directoryMenu : undefined}>
        {pane}
      </CodingDirectoryContext.Provider>
    </AIAgentContext.Provider>
  )
}

export default AIWorkspace
