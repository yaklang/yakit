import type { AISession } from '../../type/aiChat'

export interface HistoryChatListItemProps {
  item: AISession
  isActive: boolean
  handleSetActiveChat: (session: AISession) => void
  getPopupContainer?: () => HTMLElement
  handleOpenEditName: (session: AISession) => void
  handleDeleteChat: (session: AISession) => Promise<void>
  overlayClassName?: string
}
