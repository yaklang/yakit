import React, { useState } from 'react'
import { useCreation, useMemoizedFn } from 'ahooks'
import { useStore } from 'zustand'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { openSidebarFilePreview } from '@/pages/ai-agent/aiChatWelcome/FileTreeList/sidebarFilePreview'
import FileTreeSystemListWrapper from '@/pages/ai-agent/components/aiFileSystemList/FileTreeSystemListWrapper/FileTreeSystemListWrapper'
import type { FileNodeProps } from '@/pages/yakRunner/FileTree/FileTreeType'
import emiter from '@/utils/eventBus/eventBus'
import { useCurrentRawData, useCurrentStore } from '../../hooks/useCurrentDataBySession'
import useCurrentSessionId from '../../hooks/useCurrentSessionId'
import styles from './AIFilesPane.module.scss'

export const AIFilesPane: React.FC = React.memo(() => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const sessionId = useCurrentSessionId()
  const store = useCurrentStore()
  const rawData = useCurrentRawData()
  const grpcFolders = useStore(store, (state) => state.grpcFolders)
  const draftMaterialsUpdate = useStore(store, (state) => state.draftMaterialsUpdate)
  const [selected, setSelected] = useState<FileNodeProps>()
  const addedFilePaths = useCreation(
    () => rawData.draftMaterials.files.map((file) => file.path),
    [rawData, draftMaterialsUpdate],
  )

  const onSelect = useMemoizedFn((node?: FileNodeProps) => {
    setSelected(node)
    if (node && !node.isFolder) openSidebarFilePreview(node.path)
  })
  const onRemoveAddedFile = useMemoizedFn((path: string) => {
    if (!sessionId) return
    emiter.emit('removeAIFileMaterial', JSON.stringify({ sessionId, path }))
  })

  return (
    <div className={styles.pane} data-testid="ai-files-pane">
      <FileTreeSystemListWrapper
        key={sessionId}
        variant="sidebar"
        addedFilePaths={addedFilePaths}
        onRemoveAddedFile={onRemoveAddedFile}
        path={grpcFolders}
        selected={selected}
        setSelected={onSelect}
        title={t('FileTreeSystem.aiArtifacts')}
        isOpen={false}
        showTitleActions={false}
        fillHeight={false}
      />
    </div>
  )
})
