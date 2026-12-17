/**
 * @description 记录录屏
 */

import type { SequenceProps } from '@/pages/fuzzer/FuzzerSequence/FuzzerSequenceType'
import { currentWebFuzzerProject, type WebFuzzerProject } from './webFuzzerProject'
import { subscribeWithSelector, persist, createJSONStorage } from 'zustand/middleware'
import debounce from 'lodash/debounce'
import isEqual from 'lodash/isEqual'
import { blockWorkspaceEdit, blockWorkspaceSave, workspacePhase } from './webFuzzerHandoff'
import { yakitNotify } from '@/utils/notification'
import { createWithEqualityFn } from 'zustand/traditional'
import i18n from '@/i18n/i18n'
const tOriginal = i18n.getFixedT(null, 'store')

interface FuzzerSequenceProps {
  fuzzerSequenceList: FuzzerSequenceListProps[]
  fuzzerSequenceCacheData: FuzzerSequenceCacheDataProps[]

  addFuzzerSequenceList: (f: FuzzerSequenceListProps) => void
  /**删除 fuzzerSequenceList 的同时也会删除 fuzzerSequenceCacheData中的 groupId相同的数据*/
  removeFuzzerSequenceList: (f: FuzzerSequenceListProps) => void

  setFuzzerSequenceList: (v: FuzzerSequenceListProps[]) => void
  setFuzzerSequenceCacheData: (v: FuzzerSequenceCacheDataProps[]) => void
  queryFuzzerSequenceCacheDataByGroupId: (groupId: string) => SequenceProps[]
  addFuzzerSequenceCacheData: (groupId: string, v: SequenceProps[]) => void
  updateFuzzerSequenceCacheData: (groupId: string, v: SequenceProps[]) => void
  removeFuzzerSequenceCacheData: (groupId: string) => void
  clearFuzzerSequence: () => void
  /**只保留传入的groupId的数据 */
  onlySaveFuzzerSequenceCacheDataIncomingGroupId: (groupId: string) => void
  /**删除组内的其他数据，只保留组内的传入id的数据 */
  removeGroupOther: (groupId: string, id: string) => void
  /**通过传入id的数据，删除组内的数据 */
  removeWithinGroupDataById: (groupId: string, id: string) => void
}

export interface FuzzerListProps {}
export interface FuzzerSequenceListProps {
  groupId: string
}

export interface FuzzerSequenceCacheDataProps {
  groupId: string
  cacheData: SequenceProps[]
}

// disabled 只描述本轮运行时的可编辑状态。同步到项目会误报人工编辑，还会让重开的步骤保持禁用。
const savedSteps = (steps: SequenceProps[]) => steps.map(({ disabled: _disabled, ...step }) => step)

export const useFuzzerSequence = createWithEqualityFn<FuzzerSequenceProps>()(
  subscribeWithSelector(
    persist(
      (set, get) => ({
        fuzzerSequenceList: [],
        fuzzerSequenceCacheData: [],
        addFuzzerSequenceList: (val) => {
          if (blockWorkspaceEdit()) return
          const s = get()
          if (!s) return
          const isHave = s.fuzzerSequenceList.filter((ele) => ele.groupId === val.groupId).length > 0
          if (isHave) return
          set({
            ...s,
            fuzzerSequenceList: [...s.fuzzerSequenceList, val],
          })
        },
        removeFuzzerSequenceList: (val) => {
          if (blockWorkspaceEdit()) return
          const s = get()
          if (!s) return
          set({
            ...s,
            fuzzerSequenceList: s.fuzzerSequenceList.filter((ele) => ele.groupId !== val.groupId),
            fuzzerSequenceCacheData: s.fuzzerSequenceCacheData.filter((ele) => ele.groupId !== val.groupId),
          })
        },
        setFuzzerSequenceList: (values) => {
          if (blockWorkspaceEdit()) return
          const s = get()
          if (!s) return
          set({
            ...s,
            fuzzerSequenceList: values,
          })
        },
        setFuzzerSequenceCacheData: (values) => {
          if (blockWorkspaceEdit()) return
          const s = get()
          if (!s) return
          set({
            ...s,
            fuzzerSequenceCacheData: values.map((group) => ({ ...group, cacheData: savedSteps(group.cacheData) })),
          })
        },
        queryFuzzerSequenceCacheDataByGroupId: (groupId) => {
          const cacheDataList = get().fuzzerSequenceCacheData
          const queryCacheData = cacheDataList.find((ele) => ele.groupId === groupId)
          return queryCacheData ? queryCacheData.cacheData : []
        },
        addFuzzerSequenceCacheData: (groupId, values) => {
          if (blockWorkspaceEdit()) return
          let allCacheList = get().fuzzerSequenceCacheData
          const index = allCacheList.findIndex((ele) => ele.groupId === groupId)
          if (index === -1) {
            allCacheList = [
              ...allCacheList,
              {
                groupId,
                cacheData: savedSteps(values),
              },
            ]
            set({
              ...get(),
              fuzzerSequenceCacheData: [...allCacheList],
            })
          }
        },
        updateFuzzerSequenceCacheData: (groupId, cacheList) => {
          if (blockWorkspaceEdit()) return
          const groups = get().fuzzerSequenceCacheData
          const index = groups.findIndex((group) => group.groupId === groupId)
          // 空视图不会持久化，刷新快照后的第一个步骤需要重新建立缓存。
          if (index === -1) {
            if (cacheList.length) get().addFuzzerSequenceCacheData(groupId, cacheList)
            return
          }
          const steps = savedSteps(cacheList)
          if (isEqual(groups[index].cacheData, steps)) return
          const next = [...groups]
          next[index] = { ...groups[index], cacheData: steps }
          set({ fuzzerSequenceCacheData: next })
        },
        removeFuzzerSequenceCacheData: (groupId) => {
          if (blockWorkspaceEdit()) return
          const newVal = get().fuzzerSequenceCacheData || []
          const newPageList = newVal.filter((ele) => ele.groupId !== groupId)
          set({
            ...get(),
            fuzzerSequenceCacheData: newPageList,
          })
        },
        clearFuzzerSequence: () => {
          if (blockWorkspaceEdit()) return
          set({
            fuzzerSequenceCacheData: [],
            fuzzerSequenceList: [],
          })
        },
        onlySaveFuzzerSequenceCacheDataIncomingGroupId: (groupId) => {
          if (blockWorkspaceEdit()) return
          const newVal = get().fuzzerSequenceCacheData || []
          const newPageList = newVal.filter((ele) => ele.groupId === groupId)
          set({
            ...get(),
            fuzzerSequenceCacheData: newPageList,
          })
        },
        removeGroupOther: (groupId, id) => {
          if (blockWorkspaceEdit()) return
          const newVal = get().fuzzerSequenceCacheData || []
          const index = newVal.findIndex((ele) => ele.groupId === groupId)
          if (index !== -1) {
            const list = newVal[index].cacheData.filter((ele) => ele.pageId === id)
            newVal[index] = {
              groupId,
              cacheData: list,
            }
            set({
              ...get(),
              fuzzerSequenceCacheData: [...newVal],
            })
          }
        },
        removeWithinGroupDataById: (groupId, id) => {
          if (blockWorkspaceEdit()) return
          const newVal = get().fuzzerSequenceCacheData || []
          const index = newVal.findIndex((ele) => ele.groupId === groupId)
          if (index !== -1) {
            const list = newVal[index].cacheData.filter((ele) => ele.pageId !== id)
            newVal[index] = {
              groupId,
              cacheData: list,
            }
            set({
              ...get(),
              fuzzerSequenceCacheData: [...newVal],
            })
          }
        },
      }),
      {
        name: 'fuzzer-sequence',
        storage: createJSONStorage(() => sessionStorage),
      },
    ),
  ),
  Object.is,
)
let remoteSequenceCacheDepth = 0

// 恢复项目缓存时，清空旧状态和应用新状态都不能触发数据库回写。
export const applyRemoteFuzzerSequenceCache = async <T>(apply: () => Promise<T>): Promise<T> => {
  saveFuzzerSequenceCache.cancel()
  currentWebFuzzerProject()?.sequence.discard()
  remoteSequenceCacheDepth++
  try {
    return await apply()
  } finally {
    remoteSequenceCacheDepth--
  }
}

try {
  /**
   *  @description 打开软化后这个订阅会一直存在，直到关闭软件;后续再看看优化方法
   */
  useFuzzerSequence.subscribe(
    (state) => state.fuzzerSequenceCacheData,
    (selectedState, previousSelectedState) => {
      const project = currentWebFuzzerProject()
      if (project && !blockWorkspaceSave() && remoteSequenceCacheDepth === 0)
        saveFuzzerSequenceCache(project, selectedState)
    },
  )
} catch (error) {
  yakitNotify('error', tOriginal('fuzzerSequence.cacheFailed', { error: String(error) }))
}

// 只接收交接期间应用的快照，避免把本地输入或视图占位项重新写回。
export const watchSequenceSnapshot = (groupId: string, apply: (steps: SequenceProps[]) => void) =>
  useFuzzerSequence.subscribe(
    (state) => state.fuzzerSequenceCacheData.find((group) => group.groupId === groupId)?.cacheData,
    (steps, previous) => {
      const phase = workspacePhase()
      if (phase !== 'syncing' && phase !== 'recovering') return
      if (!isEqual(steps ?? [], previous ?? [])) apply(steps ?? [])
    },
  )

const saveFuzzerSequenceCache = debounce(
  (project: WebFuzzerProject, values: FuzzerSequenceCacheDataProps[]) => {
    void project.sequence.enqueue(JSON.stringify(getFuzzerSequenceProcessedCacheData(values))).catch(() => {})
  },
  500,
  { leading: true },
)
export const cancelFuzzerSequenceCache = () => {
  saveFuzzerSequenceCache.cancel()
  currentWebFuzzerProject()?.sequence.discard()
}
export const flushFuzzerSequenceCache = async () => {
  saveFuzzerSequenceCache.flush()
  await currentWebFuzzerProject()?.sequence.drain()
}

/**处理WF-Sequence需要缓存的数据 */
export const getFuzzerSequenceProcessedCacheData = (selectedState) => {
  const sequenceCache = selectedState.filter((ele) => ele.cacheData.length > 0)
  return sequenceCache
}
