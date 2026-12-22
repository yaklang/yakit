import { useLayoutEffect, useState } from 'react'
import { isApplyingWorkspaceSnapshot, registerWorkspaceEditor, watchWorkspace } from '@/store/webFuzzerHandoff'
import emiter from '@/utils/eventBus/eventBus'

export const useSequenceRequestHeaders = (pageId: string, inViewport: boolean, cachedHidden: boolean) => {
  const [hidden, setHidden] = useState<boolean>()
  // 当前步骤的手动选择优先于后台回写；重新进入时读取对应页签的缓存。
  useLayoutEffect(() => setHidden(undefined), [pageId, inViewport])
  return [hidden ?? cachedHidden, setHidden] as const
}

export const useSequenceEditor = (
  pageId: string | undefined,
  { flush, cancel }: { flush: () => void; cancel: () => void },
  refresh: () => void,
) => {
  // ahooks 在被动 effect 清理时会取消防抖，必须先提交当前页草稿。
  useLayoutEffect(() => {
    const unregister = registerWorkspaceEditor(flush)
    const unwatch = watchWorkspace(() => {
      if (isApplyingWorkspaceSnapshot()) cancel()
    })
    const onRefresh = (id: string) => {
      if (id !== pageId) return
      cancel()
      refresh()
    }
    emiter.on('onRefreshWebFuzzerPage', onRefresh)
    return () => {
      unregister()
      unwatch()
      emiter.off('onRefreshWebFuzzerPage', onRefresh)
      flush()
      cancel()
    }
  }, [pageId, flush, cancel, refresh])
}
