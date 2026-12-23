import { useCreation } from 'ahooks'
import debounce from 'lodash/debounce'
import { useEffect, useState } from 'react'
import { useStore } from 'zustand'
import type { ChatStoreState, PlanItemDetailsData } from '../aiRender'
import { useCurrentRawData, useCurrentStore } from '../useCurrentDataBySession'
import useCurrentSessionId from '../useCurrentSessionId'

// 快照任务列表按更新时间升序排列。历史会话只用最近的任务打开详情，不回填运行态 questionID。
export const selectTaskDetailId = (state: ChatStoreState) =>
  state.currentChatStatus.questionID || state.sessionTaskList.at(-1)?.task_id || ''

/**
 * 读取当前会话的任务详情，监听 store 更新并防抖刷新，默认最长等待 3000ms。
 * 首次及切换任务、会话时立即读取；返回原始引用。
 */
const useCurrentTaskData = (taskId: string, debounceMs = 3000): PlanItemDetailsData | undefined => {
  const sessionId = useCurrentSessionId()
  const { taskDetailsMap } = useCurrentRawData()
  const store = useCurrentStore()
  const taskDetailsUpdate = useStore(store, (state) => state.taskDetailsUpdate)

  // 区分缺失条目与空 uuid 条目
  const [detailsSignal, setDetailsSignal] = useState('missing')

  // 同一详情页可以在实时任务和历史快照之间切换，等待时间变化时需重建防抖函数。
  const getData = useCreation(
    () =>
      debounce(
        () => {
          const taskData = taskId ? taskDetailsMap.get(taskId) : undefined
          setDetailsSignal(taskData ? `present:${taskData.uuid}` : 'missing')
        },
        debounceMs,
        { maxWait: debounceMs, leading: true },
      ),
    [taskDetailsMap, taskId, debounceMs],
  )
  useEffect(() => {
    return () => getData.cancel()
  }, [sessionId, store, getData])
  useEffect(() => {
    getData()
  }, [sessionId, store, getData, taskDetailsUpdate])

  return useCreation(() => {
    if (!taskId) return undefined
    return taskDetailsMap.get(taskId)
  }, [sessionId, taskId, taskDetailsMap, detailsSignal])
}

export default useCurrentTaskData
