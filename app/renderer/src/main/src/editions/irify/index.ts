import { baseEdition, type EditionConfig } from '../base'
import { PublicWorkspace } from '../PublicWorkspace'

export const edition: EditionConfig = {
  ...baseEdition,
  Workspace: PublicWorkspace,
}
