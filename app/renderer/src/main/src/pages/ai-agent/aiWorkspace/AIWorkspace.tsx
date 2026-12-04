import { useState, type FC } from 'react'
import { useCreation, useMemoizedFn } from 'ahooks'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { XOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import type { FileNodeProps } from '@/pages/yakRunner/FileTree/FileTreeType'
import { SplitView } from '@/pages/yakRunner/SplitView/SplitView'
import { SlidePanels } from '@/components/SlidePanels/SlidePanels'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import emiter from '@/utils/eventBus/eventBus'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import useCurrentSessionId from '@/pages/ai-re-act/hooks/useCurrentSessionId'
import AIAgentSideBox from '../components/aiAgentSideBox/AIAgentSideBox'
import FileTreeSystemListWrapper from '../components/aiFileSystemList/FileTreeSystemListWrapper/FileTreeSystemListWrapper'
import FileTreeDrop from '../aiChatWelcome/FileTreeDrop/FileTreeDrop'
import FileTreeSearchView from '../aiChatWelcome/FileTreeList/FileTreeSearchView/FileTreeSearchView'
import {
  FileTreeSearchScope,
  type FileTreeSearchScopeValue,
} from '../aiChatWelcome/FileTreeList/FileTreeSearchView/constants'
import { AITabsEnum } from '../defaultConstant'
import AIWorkspaceHeader from './AIWorkspaceHeader/AIWorkspaceHeader'
import { addToCurrentWorkspace, removeFromCurrentWorkspace, useWorkspaceDirectories } from './workspaceSelection'
import SessionSpace from './SessionSpace/SessionSpace'
import styles from './AIWorkspace.module.scss'

/** 没有会话 store 时占位，避免 useStore 因条件调用而违规 */
const emptyMaterialsStore = createStore(() => ({ draftMaterialsUpdate: 0 }))

const AIWorkspace: FC = () => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const [selected, setSelected] = useState<FileNodeProps | undefined>()
  const [isSearchView, setIsSearchView] = useState(false)
  const [searchScope, setSearchScope] = useState<FileTreeSearchScopeValue>(FileTreeSearchScope.UserFolder)
  const [searchScopePath, setSearchScopePath] = useState<string>()
  const sessionId = useCurrentSessionId()
  const sessionStore = useStore(globalSessionEngine.sessionStores, (stores) =>
    sessionId ? stores.get(sessionId) : undefined,
  )
  const workspaceDirectories = useWorkspaceDirectories()
  const materialsStore =
    sessionStore?.renderStore ?? (emptyMaterialsStore as unknown as NonNullable<typeof sessionStore>['renderStore'])
  const draftMaterialsUpdate = useStore(materialsStore, (state) => state.draftMaterialsUpdate)
  const addedFilePaths = useCreation(() => {
    if (!sessionStore || !sessionId) return []
    return globalSessionEngine.getSession(sessionId)?.rawData.draftMaterials.files.map((file) => file.path) ?? []
  }, [sessionId, sessionStore, draftMaterialsUpdate])

  const onSelect = useMemoizedFn((node?: FileNodeProps) => {
    setSelected(node)
    if (node && !node.isFolder) {
      emiter.emit('switchAIActTab', JSON.stringify({ key: AITabsEnum.File_Preview, value: node.path }))
    }
  })
  const onRemoveAddedFile = useMemoizedFn((path: string) => {
    emiter.emit('removeAIFileMaterial', JSON.stringify({ sessionId, path }))
  })
  const openSearch = useMemoizedFn((scope: FileTreeSearchScopeValue, path?: string) => {
    setSearchScope(scope)
    setSearchScopePath(path)
    setIsSearchView(true)
  })

  return (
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
        : { header: <AIWorkspaceHeader /> })}
    >
      <SlidePanels
        showSecond={isSearchView}
        data-testid="ai-workspace-view-track"
        first={
          <SplitView
            isVertical
            minWidth={0}
            minHeight={80}
            defaultSizes={[1, 3]}
            className={styles['ai-workspace-split']}
            sashClassName={styles['ai-workspace-sash']}
            elements={[
              {
                element: (
                  <FileTreeDrop className={styles['folder-pane']}>
                    {({ setDragSource }) => (
                      <FileTreeSystemListWrapper
                        variant="sidebar"
                        isOpen
                        title={t('FileTreeSystem.myOpenedFiles')}
                        path={workspaceDirectories}
                        onOpenFile={() => addToCurrentWorkspace(false)}
                        onOpenFolder={() => addToCurrentWorkspace(true)}
                        onTitleSearch={() => openSearch(FileTreeSearchScope.UserFolder)}
                        onRootSearch={(path) => openSearch(FileTreeSearchScope.UserFolder, path)}
                        onRemoveRoot={removeFromCurrentWorkspace}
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
                ),
              },
              {
                element: <SessionSpace />,
              },
            ]}
          />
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
}

export default AIWorkspace
