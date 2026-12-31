import { MemfitWhatsNewModal } from '@/components/layout/whatsNew/MemfitWhatsNewModal'
import { baseEdition, type EditionConfig } from '../base'
import { MemfitEditionWorkspace } from './MemfitEditionWorkspace'

export const edition: EditionConfig = {
  ...baseEdition,
  Workspace: MemfitEditionWorkspace,
  WhatsNewModal: MemfitWhatsNewModal,
}
