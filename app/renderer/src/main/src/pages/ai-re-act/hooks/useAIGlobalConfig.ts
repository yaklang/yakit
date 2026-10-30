import { useCreation, useMemoizedFn } from 'ahooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { AIGlobalConfig, AIModelConfig, ServerAIGlobalConfig } from '@/pages/ai-agent/aiModelList/utils'
import { grpcGetAIGlobalConfig, grpcSetAIGlobalConfig } from '@/pages/ai-agent/aiModelList/utils'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'
import { AIModelTypeInterFileNameEnum } from '@/pages/ai-agent/defaultConstant'
import { shallow } from 'zustand/shallow'
import cloneDeep from 'lodash/cloneDeep'
import type { API } from '@/services/swagger/resposeType'
import { debugToPrintLogs } from '@/utils/logCollection'
import { yakitNotify } from '@/utils/notification'
import i18n from '@/i18n/i18n'

/** 与 getFileNameByModelType 对应的配置字段；直接用常量避免动态 import 整份 AIModelForm */
const AI_MODEL_CONFIG_KEYS = [
  AIModelTypeInterFileNameEnum.IntelligentModels,
  AIModelTypeInterFileNameEnum.LightweightModels,
  AIModelTypeInterFileNameEnum.VisionModels,
] as const

let saveQueue: Promise<unknown> = Promise.resolve()
let saveEpoch = 0
/** 本批保存开始前的配置，成功写入后推进到最后一次已写入的快照。 */
let saveRollbackConfig: AIGlobalConfig | undefined
let canonicalRead: { epoch: number; seq: number; promise: Promise<AIGlobalConfig> } | undefined
let canonicalSeq = 0

/**
 * 这次聊天不再等待当前回读，下次点击会重新向引擎读取。
 * 回读结果仍然有效，直到出现更新的读取或写入。不改保存中的标记。
 */
export const dropCanonicalRead = (promise: Promise<AIGlobalConfig>) => {
  if (canonicalRead?.promise !== promise) return
  canonicalRead = undefined
}

/** 等待配置保存完成，读取引擎确认的主模型。 */
export const getCanonicalAIGlobalConfig = (hiddenError = false): Promise<AIGlobalConfig> => {
  const epoch = saveEpoch
  if (canonicalRead?.epoch === epoch) return canonicalRead.promise
  const seq = ++canonicalSeq
  const promise = saveQueue
    .then(() => (epoch === saveEpoch ? grpcGetAIGlobalConfig(hiddenError) : getCanonicalAIGlobalConfig(hiddenError)))
    .then((config) => {
      if (epoch !== saveEpoch) return getCanonicalAIGlobalConfig(hiddenError)
      // 更新的读取已经替换这次结果。旧响应不能盖过新结果。
      if (seq !== canonicalSeq) {
        if (canonicalRead?.epoch === epoch) return canonicalRead.promise
        const current = useAIGlobalConfigStore.getState()
        return current.persistedAiGlobalConfig ?? current.aiGlobalConfig
      }
      useAIGlobalConfigStore.setState({
        aiGlobalConfig: config,
        persistedAiGlobalConfig: config,
        configSavePending: false,
      })
      return config
    })
    .finally(() => {
      if (canonicalRead?.promise === promise) canonicalRead = undefined
    })
  canonicalRead = { epoch, seq, promise }
  return promise
}

/** int64/double 为空字符串时，SetAIGlobalConfig 无法序列化 */
const fixEmptyNumber = (config: AIGlobalConfig): AIGlobalConfig => {
  const next = cloneDeep(config)
  next.GlobalWeight = next.GlobalWeight || 0
  const numberFields = ['MaxTokens', 'Temperature', 'TopP', 'TopK', 'FrequencyPenalty'] as const
  for (const key of AI_MODEL_CONFIG_KEYS) {
    next[key] = (next[key] || []).map((model) => {
      const provider = model.Provider ? { ...model.Provider } : model.Provider
      if (provider) {
        for (const field of numberFields) {
          if ((provider[field] as unknown) === '') delete provider[field]
        }
      }
      return {
        ...model,
        ProviderId: model.ProviderId || '0',
        Provider: provider,
        ExtraParams: model.ExtraParams || [],
      }
    })
  }
  return next
}

interface UseAIGlobalConfigData {
  aiGlobalConfig: AIGlobalConfig
  queryLoading: boolean
  updateLoading: boolean
  aiGlobalConfigRef: React.MutableRefObject<AIGlobalConfig | undefined>
  /** 模型总数 */
  total: number
}
interface UseAIGlobalConfigEvents {
  /** 刷新，会设置全局变量中的值和ref */
  onRefresh: (isShowLoading?: boolean) => void
  /** 设置到数据库和全局变量中 */
  setAIGlobalConfig: (data: Partial<AIGlobalConfig>) => Promise<void>
  /** 获取最新的值,不会设置全局变量中的值,会设置ref */
  getLastAIGlobalConfig: () => Promise<AIGlobalConfig>
  /** 企业版登录后获取服务端 AI 配置并合并到本地配置 */
  getAIGlobalConfigAfterLogin: (data: API.SystemConfigList[]) => Promise<void>
  /** 设置到全局变量中 */
  setConfigStore: (data: AIGlobalConfig) => void
}
interface UseAIGlobalConfigParams {
  isShowLoading?: boolean
}
function useAIGlobalConfig(params?: UseAIGlobalConfigParams): [UseAIGlobalConfigData, UseAIGlobalConfigEvents]

/** TODO - 待优化:每次使用这个hooks都会刷新一下数据 */
function useAIGlobalConfig(params) {
  const { isShowLoading } = params || {}
  const { aiGlobalConfig, isInit, setConfig, setQueryLoading, queryLoading } = useAIGlobalConfigStore(
    (s) => ({
      isInit: s.isInit,
      setConfig: s.setAIGlobalConfig,
      aiGlobalConfig: s.aiGlobalConfig,
      queryLoading: s.queryLoading, // 提升到全局，是为了避免外界父组件调用子组件的刷新，拿不到最新的loading
      setQueryLoading: s.setQueryLoading,
    }),
    shallow,
  )
  const [updateLoading, setUpdateLoading] = useState<boolean>(false)
  const [total, setTotal] = useState<number>(0)

  const aiGlobalConfigRef = useRef<AIGlobalConfig>()

  useEffect(() => {
    isInit && getAIGlobalConfig(isShowLoading !== false)
  }, [isInit])
  /** 刷新，会设置全局变量中的值和ref */
  const applyFetchedConfig = useMemoizedFn((res: AIGlobalConfig, applyEpoch?: number) => {
    if (applyEpoch !== undefined && applyEpoch !== saveEpoch) return
    setConfig(res)
    aiGlobalConfigRef.current = res
    setTotal(
      (res.IntelligentModels?.length || 0) + (res.LightweightModels?.length || 0) + (res.VisionModels?.length || 0),
    )
  })

  const getAIGlobalConfig = useMemoizedFn((isShowLoading?: boolean) => {
    const epoch = saveEpoch
    const showLoading = isShowLoading !== false
    showLoading && setQueryLoading(true)
    // 刷新在保存期间触发时，先等当前写入完成，避免读到旧数据库配置。
    getCanonicalAIGlobalConfig()
      .then((res) => applyFetchedConfig(res, epoch))
      .catch(() => undefined)
      .finally(() => {
        showLoading &&
          setTimeout(() => {
            setQueryLoading(false)
          }, 200)
      })
  })

  const setAIGlobalConfig = useMemoizedFn(async (data: Partial<AIGlobalConfig>): Promise<void> => {
    const epoch = ++saveEpoch
    const previous = useAIGlobalConfigStore.getState()
    if (!previous.configSavePending) {
      saveRollbackConfig = previous.persistedAiGlobalConfig ?? previous.aiGlobalConfig
    }
    const next: AIGlobalConfig = {
      ...previous.aiGlobalConfig,
      ...data,
    }
    const snapshot = fixEmptyNumber(next)
    useAIGlobalConfigStore.setState({ configSavePending: true })
    aiGlobalConfigRef.current = snapshot
    setConfig(snapshot)
    setUpdateLoading(true)

    const task = saveQueue.then(async () => {
      await grpcSetAIGlobalConfig(snapshot)
      saveRollbackConfig = snapshot
    })
    saveQueue = task.catch(() => undefined)
    try {
      await task
    } catch (err) {
      if (epoch === saveEpoch) {
        getCanonicalAIGlobalConfig()
          .then((res) => applyFetchedConfig(res, epoch))
          .catch(() => {
            if (epoch !== saveEpoch) return
            const restored = saveRollbackConfig ?? previous.aiGlobalConfig
            const persisted = useAIGlobalConfigStore.getState().persistedAiGlobalConfig
            useAIGlobalConfigStore.setState({
              aiGlobalConfig: restored,
              persistedAiGlobalConfig: restored === persisted ? persisted : undefined,
              configSavePending: false,
            })
            applyFetchedConfig(restored, epoch)
          })
      }
      throw err
    } finally {
      setTimeout(() => {
        setUpdateLoading(false)
      }, 200)
    }
    if (epoch !== saveEpoch) return
    try {
      const config = await getCanonicalAIGlobalConfig(true)
      if (epoch !== saveEpoch) return
      // 回读若已被更新的读取替换，沿用 store 里的新快照，避免晚到的旧值盖回去。
      const current = useAIGlobalConfigStore.getState()
      const confirmed = current.configSavePending ? config : (current.persistedAiGlobalConfig ?? config)
      if (current.configSavePending) {
        useAIGlobalConfigStore.setState({
          aiGlobalConfig: confirmed,
          persistedAiGlobalConfig: confirmed,
          configSavePending: false,
        })
      }
      applyFetchedConfig(confirmed, epoch)
    } catch {
      if (epoch !== saveEpoch) return
      // 写入已成功。只在后台重试回读，表单可以正常关闭。
      void getCanonicalAIGlobalConfig(true).then(
        (config) => applyFetchedConfig(config, epoch),
        () => {
          if (epoch !== saveEpoch) return
          useAIGlobalConfigStore.setState({ configSavePending: false, persistedAiGlobalConfig: undefined })
          yakitNotify('warning', i18n.t('AIModelGlobalConfig.savedRefreshFailed', { ns: 'aiAgent' }))
        },
      )
    }
  })

  /** 获取最新的值,不会设置全局变量中的值,会设置ref */
  const getLastAIGlobalConfig = useMemoizedFn(() => {
    return new Promise<AIGlobalConfig>((resolve, reject) => {
      grpcGetAIGlobalConfig()
        .then((res) => {
          aiGlobalConfigRef.current = cloneDeep(res)
          resolve(res)
        })
        .catch(reject)
    })
  })

  /** 设置到全局变量中 */
  const setConfigStore = useMemoizedFn((data: AIGlobalConfig) => {
    setConfig(data)
    aiGlobalConfigRef.current = cloneDeep(data)
  })

  /** 企业版登录后获取服务端 AI 配置并合并到本地配置 */
  const getAIGlobalConfigAfterLogin = useMemoizedFn(async (data: API.SystemConfigList[]) => {
    try {
      if (!data?.length) return
      const currentConfig = await getLastAIGlobalConfig()
      const nextConfig: AIGlobalConfig = cloneDeep(currentConfig)

      const aiConfig = data.find((item) => item.configName === 'AI')
      if (!aiConfig?.content) return

      let serverConfig: ServerAIGlobalConfig = {}
      try {
        serverConfig = JSON.parse(aiConfig.content)
      } catch (error) {}

      // 必须同步遍历：forEach(async) 不会被外层 await，会导致 merge 未完成就 setAIGlobalConfig
      for (const key of AI_MODEL_CONFIG_KEYS) {
        const serverModels = (serverConfig[key] || []).map((model) => ({
          ...model,
          IsOnline: true,
        }))
        const mergedModels = (currentConfig[key] || []).reduce((list, item) => {
          if (!item.IsOnline) {
            list.push(item)
            return list
          }
          const hit = serverModels.find(({ ModelName }) => ModelName === item.ModelName)
          if (hit) {
            list.push({ ...hit, ContextOwnerId: item.ContextOwnerId })
          }
          return list
        }, [] as AIModelConfig[])

        const appendServerModels = serverModels.filter(
          (model) => !mergedModels.some(({ ModelName, IsOnline }) => ModelName === model.ModelName && IsOnline),
        )
        nextConfig[key] = [...mergedModels, ...appendServerModels]
      }

      await setAIGlobalConfig(nextConfig)
    } catch (err) {
      debugToPrintLogs({
        page: 'useAIGlobalConfig',
        fun: 'getAIGlobalConfigAfterLogin',
        content: err,
      })
    }
  })

  const data: UseAIGlobalConfigData = useMemo(() => {
    return {
      aiGlobalConfig,
      queryLoading,
      updateLoading,
      aiGlobalConfigRef,
      total,
    }
  }, [aiGlobalConfig, queryLoading, updateLoading, aiGlobalConfigRef, total])

  const event: UseAIGlobalConfigEvents = useCreation(() => {
    return {
      onRefresh: (isShowLoading) => getAIGlobalConfig(isShowLoading),
      setAIGlobalConfig: (res) => setAIGlobalConfig(res),
      getLastAIGlobalConfig: () => getLastAIGlobalConfig(),
      getAIGlobalConfigAfterLogin: (data) => getAIGlobalConfigAfterLogin(data),
      setConfigStore: (res) => setConfigStore(res),
    }
  }, [])

  return [data, event] as const
}

export default useAIGlobalConfig
