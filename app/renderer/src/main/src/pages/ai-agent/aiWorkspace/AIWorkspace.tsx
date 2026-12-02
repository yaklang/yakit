import { useState, type FC } from 'react'
import { useCreation, useMemoizedFn } from 'ahooks'
import { useStore } from 'zustand'
import type { FileNodeProps } from '@/pages/yakRunner/FileTree/FileTreeType'
import { SplitView } from '@/pages/yakRunner/SplitView/SplitView'
import emiter from '@/utils/eventBus/eventBus'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { useCurrentRawData, useCurrentStore } from '@/pages/ai-re-act/hooks/useCurrentDataBySession'
import useCurrentSessionId from '@/pages/ai-re-act/hooks/useCurrentSessionId'
import AIAgentSideBox from '../components/aiAgentSideBox/AIAgentSideBox'
import FileTreeSystemListWrapper from '../components/aiFileSystemList/FileTreeSystemListWrapper/FileTreeSystemListWrapper'
import { useCustomFolder } from '../components/aiFileSystemList/store/useCustomFolder'
import FileTreeDrop from '../aiChatWelcome/FileTreeDrop/FileTreeDrop'
import { AITabsEnum } from '../defaultConstant'
import AIWorkspaceHeader from './AIWorkspaceHeader/AIWorkspaceHeader'
import SessionSpace from './SessionSpace/SessionSpace'
import styles from './AIWorkspace.module.scss'

const AIWorkspace: FC = () => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [selected, setSelected] = useState<FileNodeProps | undefined>()
  const sessionId = useCurrentSessionId()
  const store = useCurrentStore()
  const rawData = useCurrentRawData()
  const draftMaterialsUpdate = useStore(store, (state) => state.draftMaterialsUpdate)
  const customFolder = useCustomFolder()
  const addedFilePaths = useCreation(
    () => rawData.draftMaterials.files.map((file) => file.path),
    [sessionId, draftMaterialsUpdate],
  )

  const onSelect = useMemoizedFn((node?: FileNodeProps) => {
    setSelected(node)
    if (node && !node.isFolder) {
      emiter.emit('switchAIActTab', JSON.stringify({ key: AITabsEnum.File_Preview, value: node.path }))
    }
  })
  const onRemoveAddedFile = useMemoizedFn((path: string) => {
    emiter.emit('removeAIFileMaterial', JSON.stringify({ sessionId, path }))
  })

  return (
    <AIAgentSideBox header={<AIWorkspaceHeader />}>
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
                    path={customFolder}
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
    </AIAgentSideBox>
  )
}

export default AIWorkspace
