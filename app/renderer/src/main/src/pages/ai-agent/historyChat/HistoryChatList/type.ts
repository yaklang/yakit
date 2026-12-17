import type { OpenWorkspaceDialog } from '../../aiWorkspace/SessionSpace/useSessionMenu'
import type { AISession } from '../../type/aiChat'

export interface HistoryChatListItemProps {
  item: AISession
  isActive: boolean
  handleSetActiveChat: (session: AISession) => void
  getPopupContainer?: () => HTMLElement
  handleOpenEditName: (session: AISession) => void
  onWorkspaceDialog?: OpenWorkspaceDialog
  handleDeleteChat: (session: AISession) => Promise<void>
  overlayClassName?: string
}
