import type { ReactNode } from 'react'

interface WorkspaceLayoutProps {
  menu: ReactNode
  menuVisible: boolean
  content: ReactNode
}

export const DefaultWorkspaceLayout = ({ menu, menuVisible, content }: WorkspaceLayoutProps) => (
  <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
    <div hidden={!menuVisible}>{menu}</div>
    {content}
  </div>
)
