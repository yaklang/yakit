import { useEffect, useRef, useState } from 'react'
import { useMemoizedFn } from 'ahooks'
import type { AIModelConfig, ProbeReasoningEffortRequest, ProbeReasoningEffortResponse } from '../utils'
import { grpcProbeReasoningEffort } from '../utils'
import { applyEffortProbe, effortProbeResultFromResponse } from './reasoningEffort'
import { providerToListAiModelConfig, YAK_SCRIPT_PROVIDER } from './providerConfig'

interface ProbeOptions {
  modelKey?: string
  enabled: boolean
  open: boolean
  request: () => ProbeReasoningEffortRequest | undefined
  onResult: (response: ProbeReasoningEffortResponse) => void
  delay?: number
}

export const useReasoningEffortProbe = ({ modelKey, enabled, open, request, onResult, delay }: ProbeOptions) => {
  // 引擎缓存为准。前端只在刷新失败时保留上次确认的能力，不用它跳过下次读取。
  const confirmed = useRef(new Map<string, ProbeReasoningEffortResponse>())
  const pending = useRef(new Map<string, Promise<ProbeReasoningEffortResponse>>())
  const [state, setState] = useState<{ key: string; loading: boolean; response?: ProbeReasoningEffortResponse }>()
  const generation = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>()

  const run = useMemoizedFn(async (forceRefresh = false) => {
    if (!enabled || !open || !modelKey) return
    const params = request()
    if (!params) {
      setState(undefined)
      return
    }
    clearTimeout(timer.current)
    const id = ++generation.current
    const previous = confirmed.current.get(modelKey)
    setState({ key: modelKey, loading: true, response: previous })

    // A → B → A 复用未完成的请求；强制刷新取代之前的请求。
    let active = pending.current.get(modelKey)
    if (!active || forceRefresh) {
      active = grpcProbeReasoningEffort(forceRefresh ? { ...params, ForceRefresh: true } : params, true)
      pending.current.set(modelKey, active)
    }

    let response: ProbeReasoningEffortResponse
    try {
      response = await active
    } catch (error) {
      response = { Probed: false, ErrorMessage: String(error) }
    } finally {
      if (pending.current.get(modelKey) === active) pending.current.delete(modelKey)
    }
    if (id !== generation.current) return

    if (effortProbeResultFromResponse(response).conclusive) {
      confirmed.current.set(modelKey, response)
      onResult(response)
    } else if (previous) {
      response = {
        ...previous,
        ErrorMessage: response.ErrorMessage || response.XhighErrorMessage || response.MaxErrorMessage,
      }
    }
    setState({ key: modelKey, loading: false, response })
  })

  useEffect(() => {
    // 普通请求由新引擎优先查缓存。旧引擎会忽略 CacheOnly，折叠时不能发请求。
    if (!enabled || !modelKey || !open) return
    if (delay) {
      setState({ key: modelKey, loading: true, response: confirmed.current.get(modelKey) })
      timer.current = setTimeout(() => run(), delay)
    } else {
      void run()
    }
    return () => {
      clearTimeout(timer.current)
      generation.current++
    }
  }, [enabled, modelKey, open, delay, run])

  const current = enabled && state?.key === modelKey ? state : undefined
  const refreshEffort = useMemoizedFn(() => run(true))
  return {
    probeResponse: current?.response,
    effortProbing: open && !!current?.loading,
    refreshEffort: enabled && open ? refreshEffort : undefined,
  }
}

export const useModelEffortProbe = (
  open: boolean,
  modelKey: string | undefined,
  model: AIModelConfig | undefined,
  update: (mutate: (current: AIModelConfig) => AIModelConfig) => void,
) =>
  useReasoningEffortProbe({
    modelKey,
    open,
    enabled: !!model?.ModelName && !!model.Provider.Type && model.Provider.Type !== YAK_SCRIPT_PROVIDER,
    request: () => model && { Config: model.Provider, Model: model.ModelName },
    onResult: (response) => {
      if (!open || !model) return
      // 企业版会在新的全局配置上重放未提交操作，旧连接的探测结果不得写回。
      const connection = providerToListAiModelConfig(model.Provider)
      update((current) =>
        current.ModelName === model.ModelName && providerToListAiModelConfig(current.Provider) === connection
          ? applyEffortProbe(current, response)
          : current,
      )
    },
  })
