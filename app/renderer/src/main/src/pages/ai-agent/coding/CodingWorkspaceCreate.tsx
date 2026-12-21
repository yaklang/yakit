import { grpcCreateAIWorkSpace, grpcUpdateAIWorkSpace } from '../grpc'
import { getWorkspaceCatalog } from '../aiWorkspace/currentWorkspace'
import { refreshWorkspaceCatalog } from '../aiWorkspace/loadWorkspaceCatalog'
import CreateWorkspaceModal from '../aiWorkspace/AIWorkspaceHeader/CreateWorkspaceModal/CreateWorkspaceModal'
import type { CodingWorkspace } from './api'
import { toCodingWorkspace } from './binding'

export const CodingWorkspaceCreate = ({
  onClose,
  onCreated,
  workspace,
}: {
  onClose: () => void
  onCreated: (workspace: CodingWorkspace) => void
  workspace?: CodingWorkspace
}) => (
  <CreateWorkspaceModal
    open
    requireDirectory
    workspace={workspace && { name: workspace.Name, directories: workspace.RootPaths }}
    names={getWorkspaceCatalog().map((item) => item.name)}
    onCancel={onClose}
    onCreate={async ({ name, directories }) => {
      const input = { Name: name, Directories: directories }
      let id = workspace?.ID
      if (id) await grpcUpdateAIWorkSpace({ Id: Number(id), ...input })
      else id = String((await grpcCreateAIWorkSpace(input)).CreateID)
      await refreshWorkspaceCatalog()
      onCreated(toCodingWorkspace({ id, name, directories }))
    }}
  />
)
