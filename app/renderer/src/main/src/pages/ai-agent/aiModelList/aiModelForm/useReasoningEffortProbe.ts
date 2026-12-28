import { useEffect, useRef, useState } from 'react'
import { useMemoizedFn } from 'ahooks'
import type { AIModelConfig, ProbeReasoningEffortRequest, ProbeReasoningEffortResponse } from '../utils'
import { grpcProbeReasoningEffort } from '../utils'
import { applyEffortProbe, effortProbeResultFromResponse, effortStatus } from './reasoningEffort'
import { providerToListAiModelConfig, YAK_SCRIPT_PROVIDER } from './providerConfig'

interface ProbeOptions {
  modelKey?: string
  enabled: boolean
  open: boolean
  request: () => ProbeReasoningEffortRequest | undefined
  onResult: (response: ProbeReasoningEffortResponse) => void
  delay?: number
}

type ProbeMode = 'cache' | 'default' | 'force'
type PendingProbe = { mode: ProbeMode; task: Promise<ProbeReasoningEffortResponse> }

export const useReasoningEffortProbe = ({ modelKey, enabled, open, request, onResult, delay }: ProbeOptions) => {
  // 引擎缓存为准。前端只在刷新失败时保留上次确认的能力，不用它跳过下次读取。
  const confirmed = useRef(new Map<string, ProbeReasoningEffortResponse>())
  const pending = useRef(new Map<string, PendingProbe>())
  const [state, setState] = useState<{ key: string; loading: boolean; response?: ProbeReasoningEffortResponse }>()
  const generation = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>()

  const run = useMemoizedFn(async (mode: ProbeMode) => {
    if (!enabled || !modelKey) return
    const params = request()
    if (!params) return
    clearTimeout(timer.current)
    const id = ++generation.current
    const previous = confirmed.current.get(modelKey)
    setState({ key: modelKey, loading: true, response: previous })

    // A → B → A 复用未完成的请求；强制刷新取代之前的请求。
    let active = pending.current.get(modelKey)
    if (!active || mode === 'force') {
      const flags = mode === 'cache' ? { CacheOnly: true } : mode === 'force' ? { ForceRefresh: true } : {}
      active = { mode, task: grpcProbeReasoningEffort({ ...params, ...flags }, true) }
      pending.current.set(modelKey, active)
    }

    let response: ProbeReasoningEffortResponse
    try {
      response = await active.task
    } catch (error) {
      response = { Probed: false, ErrorMessage: String(error) }
    } finally {
      if (pending.current.get(modelKey) === active) pending.current.delete(modelKey)
    }
    if (id !== generation.current) return

    if (effortStatus(response, active.mode === 'cache') === 'unknown') {
      // 缓存未命中不等于模型不支持。折叠时不发起上游探测。
      if (!open || active.mode !== 'cache') {
        setState({ key: modelKey, loading: false })
      } else if (delay) {
        timer.current = setTimeout(() => run('default'), delay)
      } else {
        void run('default')
      }
      return
    }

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

  const lastOpenKey = useRef<string>()
  useEffect(() => {
    const closing = !open && lastOpenKey.current === modelKey
    lastOpenKey.current = open ? modelKey : undefined
    if (!enabled || !modelKey || closing) return
    void run('cache')
    return () => {
      clearTimeout(timer.current)
      generation.current++
    }
  }, [enabled, modelKey, open, run])

  const current = enabled && state?.key === modelKey ? state : undefined
  const refreshEffort = useMemoizedFn(() => run('force'))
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
