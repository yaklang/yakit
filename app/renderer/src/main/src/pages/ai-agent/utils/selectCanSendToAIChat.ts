import { YakitRoute } from '@/enums/yakitRoute'
import type { usePageInfo } from '@/store/pageInfo'

export const selectCanSendToAIChat = ({
  currentPageTabRouteKey,
  queryPagesDataById,
}: ReturnType<typeof usePageInfo.getState>) =>
  currentPageTabRouteKey === YakitRoute.AI_Agent || !!queryPagesDataById(YakitRoute.AI_Agent, currentPageTabRouteKey)
