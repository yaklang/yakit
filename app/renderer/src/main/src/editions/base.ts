import type { ComponentType, ReactNode } from 'react'
import type { RouteToPageProps } from '@/pages/layout/menuTypes'

export interface WorkspaceProps {
  openPage: (info: RouteToPageProps) => void
  registerLabels: (labels: Map<string, string>) => void
  menuVisible: boolean
  content: ReactNode
}

export interface EditionConfig {
  Workspace: ComponentType<WorkspaceProps>
  WhatsNewModal: ComponentType | null
}

// 由版本入口选择工作区，公共配置不引入具体菜单和布局。
export const baseEdition = {
  WhatsNewModal: null,
}
