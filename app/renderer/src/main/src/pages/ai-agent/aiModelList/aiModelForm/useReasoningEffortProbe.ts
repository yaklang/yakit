import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProbeReasoningEffortRequest, ProbeReasoningEffortResponse } from '../utils'
import { grpcProbeReasoningEffort } from '../utils'
import { effortCapabilityFromResponse, mergeEffortCapability, type EffortCapability } from './reasoningEffort'

export type EffortProbeMode = 'cache' | 'default' | 'force'

export interface UseReasoningEffortProbeOptions {
  /** 当前模型/连接唯一键；变化时自动 CacheOnly 读取后端持久化能力 */
  modelKey?: string
  request?: Pick<ProbeReasoningEffortRequest, 'Config' | 'Model'> | null
  enabled?: boolean
  onResult?: (
    key: string,
    response: ProbeReasoningEffortResponse,
    mode: EffortProbeMode,
    capability: EffortCapability,
  ) => void
  onError?: (key: string, error: unknown, mode: EffortProbeMode) => void
  /** CacheOnly 未命中（无错误）时通知，便于独立组件回退到默认缓存优先探测 */
  onCacheMiss?: (key: string) => void
}

const buildRequestParams = (
  request: Pick<ProbeReasoningEffortRequest, 'Config' | 'Model'>,
  mode: EffortProbeMode,
): ProbeReasoningEffortRequest => ({
  Config: request.Config,
  Model: request.Model,
  ...(mode === 'cache' ? { CacheOnly: true } : {}),
  ...(mode === 'force' ? { ForceRefresh: true } : {}),
})

export const useReasoningEffortProbe = ({
  modelKey,
  request,
  enabled = true,
  onResult,
  onError,
  onCacheMiss,
}: UseReasoningEffortProbeOptions) => {
  const [state, setState] = useState<{
    key?: string
    capability: EffortCapability
    response?: ProbeReasoningEffortResponse
  }>({ capability: { status: 'unknown' } })
  const [pendingByKey, setPendingByKey] = useState<Record<string, number>>({})
  const requestRef = useRef<Pick<ProbeReasoningEffortRequest, 'Config' | 'Model'> | null | undefined>(request)
  const callbacksRef = useRef({ onResult, onError, onCacheMiss })
  const currentKeyRef = useRef(modelKey)
  const seqRef = useRef(new Map<string, number>())
  const aliveRef = useRef(true)

  requestRef.current = request
  callbacksRef.current = { onResult, onError, onCacheMiss }
  currentKeyRef.current = modelKey

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  const updatePending = useCallback((key: string, delta: number) => {
    if (!aliveRef.current) return
    setPendingByKey((prev) => {
      const count = (prev[key] ?? 0) + delta
      const next = { ...prev }
      if (count > 0) next[key] = count
      else delete next[key]
      return next
    })
  }, [])

  const run = useCallback(
    (mode: EffortProbeMode) => {
      const key = currentKeyRef.current
      const currentRequest = requestRef.current
      if (!key || !currentRequest) return
      const seq = (seqRef.current.get(key) ?? 0) + 1
      seqRef.current.set(key, seq)
      updatePending(key, 1)
      const params = buildRequestParams(currentRequest, mode)
      void (async () => {
        try {
          const response = await grpcProbeReasoningEffort(params, true)
          if (!aliveRef.current || !response || typeof response !== 'object') return
          if (seqRef.current.get(key) !== seq || currentKeyRef.current !== key) return
          const capability = effortCapabilityFromResponse(response)
          if (mode === 'cache' && capability.status === 'failed' && !capability.errorMessage) {
            // CacheOnly 未命中仅表示尚无缓存，保留已有兜底能力
            callbacksRef.current.onCacheMiss?.(key)
            return
          }
          setState((prev) => ({
            key,
            response,
            capability: mergeEffortCapability(prev.key === key ? prev.capability : undefined, capability),
          }))
          callbacksRef.current.onResult?.(key, response, mode, capability)
        } catch (error) {
          if (!aliveRef.current) return
          if (seqRef.current.get(key) !== seq || currentKeyRef.current !== key) return
          if (mode !== 'cache') callbacksRef.current.onError?.(key, error, mode)
        } finally {
          updatePending(key, -1)
        }
      })()
    },
    [updatePending],
  )

  useEffect(() => {
    if (!enabled || !modelKey || !requestRef.current) return
    run('cache')
  }, [enabled, modelKey, run])

  const probe = useCallback(() => run('default'), [run])
  const forceRefresh = useCallback(() => run('force'), [run])

  const matched = state.key !== undefined && state.key === modelKey
  return {
    capability: matched ? state.capability : undefined,
    probeResponse: matched ? state.response : undefined,
    probing: !!(modelKey && (pendingByKey[modelKey] ?? 0) > 0),
    probe,
    forceRefresh,
  }
}
