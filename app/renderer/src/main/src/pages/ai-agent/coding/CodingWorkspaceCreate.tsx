import { grpcCreateAIWorkSpace } from '../grpc'
import { getWorkspaceCatalog } from '../aiWorkspace/currentWorkspace'
import { refreshWorkspaceCatalog } from '../aiWorkspace/loadWorkspaceCatalog'
import CreateWorkspaceModal from '../aiWorkspace/AIWorkspaceHeader/CreateWorkspaceModal/CreateWorkspaceModal'
import type { CodingWorkspace } from './api'
import { toCodingWorkspace } from './binding'

export const CodingWorkspaceCreate = ({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (workspace: CodingWorkspace) => void
}) => (
  <CreateWorkspaceModal
    open
    requireDirectory
    names={getWorkspaceCatalog().map((item) => item.name)}
    onCancel={onClose}
    onCreate={async ({ name, directories }) => {
      const { CreateID } = await grpcCreateAIWorkSpace({ Name: name, Directories: directories })
      await refreshWorkspaceCatalog()
      onCreated(toCodingWorkspace({ id: String(CreateID), name, directories }))
    }}
  />
)
