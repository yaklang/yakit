import { MemfitWhatsNewModal } from '@/components/layout/whatsNew/MemfitWhatsNewModal'
import { edition as defaultEdition, type EditionConfig } from '../default'

export const edition: EditionConfig = {
  ...defaultEdition,
  WhatsNewModal: MemfitWhatsNewModal,
}
