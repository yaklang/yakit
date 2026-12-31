import MemfitWorkspace from '@/pages/MemfitWorkspace/MemfitWorkspace'
import type { WorkspaceProps } from '../base'
import { PublicWorkspace } from '../PublicWorkspace'

export const MemfitEditionWorkspace = ({ content, ...props }: WorkspaceProps) => (
  <PublicWorkspace {...props} content={<MemfitWorkspace>{content}</MemfitWorkspace>} />
)
