import { useLayoutEffect } from 'react'
import { isApplyingWorkspaceSnapshot, registerWorkspaceEditor, watchWorkspace } from '@/store/webFuzzerHandoff'
import emiter from '@/utils/eventBus/eventBus'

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
