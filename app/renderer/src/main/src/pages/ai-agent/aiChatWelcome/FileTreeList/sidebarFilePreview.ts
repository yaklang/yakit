import { YakitRoute } from '@/enums/yakitRoute'
import { usePageInfo } from '@/store/pageInfo'
import emiter from '@/utils/eventBus/eventBus'
import type { AIAgentFilePreviewHighlight } from '../../aiChatContent/type'
import { AITabsEnum } from '../../defaultConstant'
import { isChatSession } from '../../utils/isChatSession'

type OpenPreview = (payload: string) => void
let welcomePreview: OpenPreview | undefined
let pendingPreview: ((open: OpenPreview) => void) | undefined

const flushWelcomePreview = () => {
  if (!welcomePreview || !pendingPreview) return
  const pending = pendingPreview
  pendingPreview = undefined
  pending(welcomePreview)
}

/** 固定欢迎页可见时领取切页期间的文件请求。 */
export const registerWelcomeFilePreview = (open: OpenPreview) => {
  welcomePreview = open
  flushWelcomePreview()
  return () => {
    if (welcomePreview === open) welcomePreview = undefined
  }
}

export const openSidebarFilePreview = (path: string, highlights?: AIAgentFilePreviewHighlight[]) => {
  const { currentPageTabRouteKey, queryPagesDataById } = usePageInfo.getState()
  const route = YakitRoute.AI_Agent
  const preview = (open: OpenPreview) => {
    open(JSON.stringify({ key: AITabsEnum.File_Preview, value: path, highlights }))
    const hit = highlights?.[0]
    if (hit) {
      emiter.emit(
        'revealAIFilePreviewSearchHit',
        JSON.stringify({ path, lineNumber: hit.startLineNumber, column: hit.startColumn }),
      )
    }
  }

  if (currentPageTabRouteKey === route || queryPagesDataById(route, currentPageTabRouteKey)) {
    if (currentPageTabRouteKey === route && pendingPreview) pendingPreview = preview
    else preview((payload) => emiter.emit('switchAIActTab', payload))
    return
  }

  pendingPreview = preview
  const fixedSession = queryPagesDataById(route, route)?.pageParamsInfo.aiAgentPageInfo?.session
  // 普通切换保留欢迎页已有预览，固定页已进入正式会话时才走新建欢迎页入口。
  emiter.emit(isChatSession(fixedSession) ? 'menuOpenPage' : 'switchMenuItem', JSON.stringify({ route }))
  flushWelcomePreview()
}
