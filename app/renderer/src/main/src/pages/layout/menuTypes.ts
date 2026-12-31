import type { YakitRoute } from '@/enums/yakitRoute'

export interface RouteToPageProps {
  route: YakitRoute
  pluginId?: number
  pluginName?: string
}
