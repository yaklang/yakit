import PublicMenu from '@/pages/layout/publicMenu/PublicMenu'
import type { WorkspaceProps } from './base'
import { DefaultWorkspaceLayout } from './DefaultWorkspaceLayout'

export const PublicWorkspace = ({ openPage, registerLabels, menuVisible, content }: WorkspaceProps) => (
  <DefaultWorkspaceLayout
    menu={<PublicMenu onMenuSelect={openPage} setRouteToLabel={registerLabels} />}
    menuVisible={menuVisible}
    content={content}
  />
)
