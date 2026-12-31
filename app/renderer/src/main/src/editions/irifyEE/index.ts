import { baseEdition, type EditionConfig } from '../base'
import { EnterpriseWorkspace } from '../EnterpriseWorkspace'

export const edition: EditionConfig = {
  ...baseEdition,
  Workspace: EnterpriseWorkspace,
}
