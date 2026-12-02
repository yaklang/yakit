import { useState, type FC } from 'react'
import { useMemoizedFn } from 'ahooks'
import classNames from 'classnames'
import {
  ChevronDownOutlined,
  CodepenOutlined,
  DocumentAddOutlined,
  FolderAddOutlined,
  MessageCirclePlusOutlined,
  PlusOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { onNewChat } from '../../historyChat/HistoryChat'
import { onOpenFileFolder } from '../../components/aiFileSystemList/utils'
import useAIAgentStore from '../../useContext/useStore'
import { SideSettingButton } from '../../aiChatWelcome/AIChatWelcomeSideSetting'
import CreateWorkspaceModal from './CreateWorkspaceModal/CreateWorkspaceModal'
import WorkspaceSelectPanel from './WorkspaceSelectPanel/WorkspaceSelectPanel'
import { MOCK_WORKSPACES } from './WorkspaceSelectPanel/mockWorkspaces'
import type { WorkspaceItem } from './type'
import styles from './AIWorkspaceHeader.module.scss'

export interface AIWorkspaceHeaderProps {
  name?: string
  onSelect?: (item: WorkspaceItem) => void
  onCreateWorkspace?: (name: string) => void
}

const AIWorkspaceHeader: FC<AIWorkspaceHeaderProps> = ({ name, onSelect, onCreateWorkspace }) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const { openChatInNewTab, pageId } = useAIAgentStore()
  const [createOpen, setCreateOpen] = useState(false)
  const [selectOpen, setSelectOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string>()
  const selected = MOCK_WORKSPACES.find((item) => item.id === selectedId)
  const label = name || selected?.name || t('AIWorkspace.selectPlaceholder')

  const handleSelectWorkspace = useMemoizedFn((item: WorkspaceItem) => {
    setSelectedId(item.id)
    setSelectOpen(false)
    onSelect?.(item)
  })

  const handleOpenCreate = useMemoizedFn(() => {
    setSelectOpen(false)
    setCreateOpen(true)
  })

  const handleMenuClick = useMemoizedFn(({ key }: { key: string }) => {
    switch (key) {
      case 'workspace':
        setCreateOpen(true)
        break
      case 'session':
        onNewChat(openChatInNewTab, pageId)
        break
      case 'folder':
        onOpenFileFolder(true)
        break
      case 'file':
        onOpenFileFolder(false)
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
            workspaces={MOCK_WORKSPACES}
            selectedId={selectedId}
            onSelect={handleSelectWorkspace}
            onCreate={handleOpenCreate}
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
            {
              key: 'file',
              label: t('AIWorkspace.addFile'),
              itemIcon: <DocumentAddOutlined color="currentColor" />,
            },
          ],
          onClick: handleMenuClick,
        }}
      >
        <YakitButton
          type="text2"
          icon={<PlusOutlined color="currentColor" size={16} />}
          aria-label={t('AIWorkspace.add')}
        />
      </YakitDropdownMenu>
      <SideSettingButton type="text2" />
      <CreateWorkspaceModal open={createOpen} onCancel={() => setCreateOpen(false)} onCreate={onCreateWorkspace} />
    </div>
  )
}

export default AIWorkspaceHeader
