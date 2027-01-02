import React, { useEffect, useRef, useState } from 'react'
import { Form, Space } from 'antd'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitInputNumber } from '@/components/yakitUI/YakitInputNumber/YakitInputNumber'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { AIModelConfig } from '@/pages/ai-agent/aiModelList/utils'
import { globalSessionEngine } from '../hooks/ChatMultiSessionController'

const { ipcRenderer } = window.require('electron')

interface ModelContext {
  ContextKey: string
  Provider: string
  Model: string
  ThresholdTokens: number | string
  MinimumThresholdTokens: number | string
}

export const ModelContextSettings = ({ model, sessionId }: { model: AIModelConfig; sessionId: string }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [context, setContext] = useState<ModelContext>()
  const [tokens, setTokens] = useState<number | null>(null)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'error'>('loading')
  const [revision, setRevision] = useState(0)
  const generation = useRef(0)
  const saving = useRef(false)

  useEffect(() => {
    const current = ++generation.current
    saving.current = false
    setPhase('loading')
    setContext(undefined)
    ipcRenderer
      .invoke('GetAIModelContext', { Config: model })
      .then((result: ModelContext) => {
        if (generation.current !== current) return
        if (!result?.ContextKey || result.Model !== model.ModelName || !(Number(result.ThresholdTokens) > 0)) {
          setPhase('error')
          return
        }
        setContext(result)
        setTokens(Number(result.ThresholdTokens))
        setPhase('ready')
      })
      .catch(() => {
        if (generation.current === current) setPhase('error')
      })
    return () => {
      generation.current++
    }
  }, [model, sessionId, revision])

  const min = Number(context?.MinimumThresholdTokens) || 100000
  const max = 1000000
  const valid = tokens != null && Number.isSafeInteger(tokens) && tokens >= min && tokens <= max
  const save = async () => {
    if (!context || !valid || saving.current || phase !== 'ready') return
    const current = generation.current
    saving.current = true
    setPhase('saving')
    const { ContextKey, Provider, Model } = context
    try {
      // The live hotpatch also persists the threshold. Never replay a rejected edit via the offline RPC.
      if (sessionId && globalSessionEngine.getSessionExecute(sessionId)) {
        await globalSessionEngine.saveModelThreshold(sessionId, ContextKey, tokens)
      } else {
        const result: ModelContext = await ipcRenderer.invoke('SetAIModelContext', {
          ContextKey,
          Provider,
          Model,
          ThresholdTokens: tokens,
        })
        if (result.ContextKey !== ContextKey || Number(result.ThresholdTokens) !== tokens) {
          throw new Error('Unconfirmed model threshold')
        }
      }
      if (current !== generation.current) return
      setContext({ ...context, ThresholdTokens: tokens })
      setPhase('saved')
    } catch {
      if (current === generation.current) setPhase('error')
    } finally {
      if (current === generation.current) saving.current = false
    }
  }

  return (
    <Form.Item label={t('AIChatSetting.modelThreshold')} extra={model.ModelName}>
      {phase === 'loading' ? (
        <span role="status">{t('AIChatSetting.modelLoading')}</span>
      ) : phase === 'error' ? (
        <div role="alert">
          {t('AIChatSetting.modelUnavailable')}
          <YakitButton type="text" onClick={() => setRevision((value) => value + 1)}>
            {t('AIChatSetting.modelRefresh')}
          </YakitButton>
        </div>
      ) : (
        <Space direction="vertical" size={4}>
          <YakitInputNumber
            aria-label={t('AIChatSetting.modelThreshold')}
            addonAfter="Token"
            min={min}
            max={max}
            precision={0}
            value={tokens}
            disabled={phase === 'saving'}
            onChange={(value) => {
              setTokens(value == null ? null : Number(value))
              setPhase('ready')
            }}
          />
          <YakitButton
            loading={phase === 'saving'}
            disabled={!valid || tokens === Number(context?.ThresholdTokens) || phase === 'saving'}
            onClick={save}
          >
            {t(phase === 'saved' ? 'AIChatSetting.modelSaved' : 'AIChatSetting.modelSave')}
          </YakitButton>
        </Space>
      )}
    </Form.Item>
  )
}
