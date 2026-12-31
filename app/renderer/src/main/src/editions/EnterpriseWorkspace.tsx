import HeardMenu from '@/pages/layout/HeardMenu/HeardMenu'
import type { WorkspaceProps } from './base'
import { DefaultWorkspaceLayout } from './DefaultWorkspaceLayout'

export const EnterpriseWorkspace = ({ openPage, registerLabels, menuVisible, content }: WorkspaceProps) => (
  <DefaultWorkspaceLayout
    menu={<HeardMenu onRouteMenuSelect={openPage} setRouteToLabel={registerLabels} />}
    menuVisible={menuVisible}
    content={content}
  />
)
