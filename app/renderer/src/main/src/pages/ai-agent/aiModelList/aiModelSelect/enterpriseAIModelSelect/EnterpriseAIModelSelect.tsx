import React, { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import type {
  AIModelEditContentItemProps,
  AIModelEditContentProps,
  AIModelImageCapability,
  AIModelItemProps,
  AIModelSelectListProps,
  AIModelSelectListRef,
  ModelNameListRef,
  ModelNameOptionLabelProps,
} from './EnterpriseAIModelSelectType'
import type { AIModelSelectProps } from '../AIModelSelectType'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { useCreation, useDebounceFn, useInViewport, useMemoizedFn, useRequest, useUpdateEffect } from 'ahooks'
import type { AIGlobalConfig, AIModelConfig, AIModelTypeFileName, ListAiModelItem } from '../../utils'
import {
  getModelName,
  grpcListAiModel,
  grpcProbeReasoningEffort,
  isForcedSetAIModal,
  isFreeEnd,
  isMemfitStart,
  sortMemfitNameFirst,
} from '../../utils'
import {
  buildReasoningEffortOptions,
  effortProbeResultFromResponse,
  normalizeReasoningEffort,
} from '../../aiModelForm/reasoningEffort'
import { AIReasoningEffortSelect } from '@/pages/ai-re-act/aiReasoningEffortSelect/AIReasoningEffortSelect'
import { yakitNotify } from '@/utils/notification'
import { providerToListAiModelConfig, YAK_SCRIPT_PROVIDER } from '../../aiModelForm/providerConfig'
import modelSelectStyles from '../AIModelSelect.module.scss'
import { ModelImageInputStatus } from '../../ModelImageInputStatus'
import styles from './EnterpriseAIModelSelect.module.scss'
import classNames from 'classnames'
import { AIModelTypeEnum, AIModelTypeInterFileNameEnum, AIOnlineModelIconMap } from '../../../defaultConstant'
import { AIModelFreeTag, OutlineAtomIconByStatus, setAIModal } from '../../AIModelList'
import { AIChatSelect } from '@/pages/ai-re-act/aiReviewRuleSelect/AIReviewRuleSelect'
import {
  BrainOutlined,
  CheckOutlined,
  CogOutlined,
  InformationCircleOutlined,
  PencilAltOutlined,
  PlusSmOutlined,
  RefreshOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import cloneDeep from 'lodash/cloneDeep'
import isEqual from 'lodash/isEqual'
import isNil from 'lodash/isNil'
import omit from 'lodash/omit'
import emiter from '@/utils/eventBus/eventBus'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { Tooltip } from 'antd'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { YakitRoute } from '@/enums/yakitRoute'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import useAIGlobalConfig from '@/pages/ai-re-act/hooks/useAIGlobalConfig'
import { createPortal } from 'react-dom'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { getMainOperatorPageBodyContainer } from '@/utils/getMainOperatorPageBodyContainer'

const modelConfigKeys = ['IntelligentModels', 'LightweightModels', 'VisionModels'] as const
type ModelDraftTarget = {
  id: number
  current: AIModelConfig
}
type ModelDraftTargets = Record<AIModelTypeFileName, ModelDraftTarget[]>
type ModelDraftSave = {
  config: AIGlobalConfig
  targets: ModelDraftTargets
  previous: Map<ModelDraftTarget, AIModelConfig>
  failed: boolean
}
const isSameModel = (a: AIModelConfig, b: AIModelConfig) =>
  a.ProviderId === b.ProviderId && a.ModelName === b.ModelName && !!a.IsOnline === !!b.IsOnline

const hasImageCapability = (model: AIModelImageCapability) =>
  model.SupportsImageInput !== undefined ||
  model.SupportsImageToolCalling !== undefined ||
  model.ImageTokenEstimator !== undefined

const pickImageCapability = (model: AIModelImageCapability): AIModelImageCapability => ({
  SupportsImageInput: model.SupportsImageInput,
  SupportsImageToolCalling: model.SupportsImageToolCalling,
  ImageTokenEstimator: model.ImageTokenEstimator,
})

/** 应用已记录的能力；没有记录时清除字段，等待重新探测 */
const applyImageCapability = (model: AIModelConfig, capability?: AIModelImageCapability) => {
  delete model.SupportsImageInput
  delete model.SupportsImageToolCalling
  delete model.ImageTokenEstimator
  if (!capability) return
  if (capability.SupportsImageInput !== undefined) model.SupportsImageInput = capability.SupportsImageInput
  if (capability.SupportsImageToolCalling !== undefined) {
    model.SupportsImageToolCalling = capability.SupportsImageToolCalling
  }
  if (capability.ImageTokenEstimator !== undefined) model.ImageTokenEstimator = capability.ImageTokenEstimator
}

/** 能力缓存键：同一连接下的同名模型共享能力 */
const getImageCapabilityKey = (provider: AIModelConfig['Provider'], name: string) =>
  JSON.stringify([providerToListAiModelConfig(provider), name])

// 只接受双向唯一的对应关系；探测字段和其他配置变更不作为永久身份。
const matchModelTargets = (
  models: AIModelConfig[],
  targets: ModelDraftTarget[],
  saves: ModelDraftSave[],
  key: AIModelTypeFileName,
) => {
  const matched = new Map<ModelDraftTarget, number>()
  const snapshots = targets.map((target) => [
    target.current,
    ...saves.flatMap((save) => {
      const previous = save.previous.get(target)
      const index = save.targets[key].indexOf(target)
      return previous && index >= 0 ? [previous, save.config[key][index]] : []
    }),
  ])
  for (const compare of [
    (a: AIModelConfig, b: AIModelConfig) =>
      isEqual(omit(a, ['EffortProbed', 'ProbedExtendedEfforts']), omit(b, ['EffortProbed', 'ProbedExtendedEfforts'])),
    isSameModel,
  ]) {
    const candidates = targets.map((target, targetIndex) =>
      matched.has(target)
        ? []
        : models.flatMap((model, index) =>
            ![...matched.values()].includes(index) &&
            snapshots[targetIndex].some((snapshot) => compare(model, snapshot))
              ? [index]
              : [],
          ),
    )
    candidates.forEach((indices, targetIndex) => {
      if (indices.length === 1 && candidates.filter((other) => other.includes(indices[0])).length === 1) {
        matched.set(targets[targetIndex], indices[0])
      }
    })
  }
  return matched
}

export const EnterpriseAIModelSelect: React.FC<AIModelSelectProps> = React.memo((props) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi', 'configNetwork'])
  const { isOpen = true, mountContainer, className, iconOnly } = props
  //#region AI model

  const [{ aiGlobalConfig, queryLoading }, event] = useAIGlobalConfig()
  const nextTargetIdRef = useRef(0)
  const draftTargetsRef = useRef(new WeakMap<AIModelConfig, ModelDraftTarget>())
  const sourceTargetsRef = useRef<ModelDraftTargets>({ IntelligentModels: [], LightweightModels: [], VisionModels: [] })
  const [aiDraftConfig, setAIDraftConfig] = useState(() => {
    const draft = cloneDeep(aiGlobalConfig)
    for (const key of modelConfigKeys) {
      sourceTargetsRef.current[key] = draft[key].map((model, index) => {
        const target = { id: nextTargetIdRef.current++, current: aiGlobalConfig[key][index] }
        draftTargetsRef.current.set(model, target)
        return target
      })
    }
    return draft
  })
  const getModelKey = useMemoizedFn((model: AIModelConfig) => draftTargetsRef.current.get(model)!.id)
  /** 切换模型会重命名同一条目并清空能力字段，按连接+名称记住探测结果，切回时立即恢复 */
  const imageCapabilitiesRef = useRef(new Map<string, AIModelImageCapability>())
  const rememberImageCapability = useMemoizedFn((model: AIModelConfig) => {
    if (!hasImageCapability(model)) return
    imageCapabilitiesRef.current.set(getImageCapabilityKey(model.Provider, model.ModelName), pickImageCapability(model))
  })
  const syncImageCapability = useMemoizedFn((model: AIModelConfig) => {
    // 全局配置是权威来源：能力被清除时同步删除旧缓存，避免切回后写回已清除的能力
    if (!hasImageCapability(model)) {
      imageCapabilitiesRef.current.delete(getImageCapabilityKey(model.Provider, model.ModelName))
      return
    }
    rememberImageCapability(model)
  })
  const submittedSavesRef = useRef<ModelDraftSave[]>([])
  const pendingEditsRef = useRef<
    Array<
      {
        fileName: AIModelTypeFileName
        target: ModelDraftTarget
      } & (
        | { type: 'select' }
        | { type: 'rename'; modelName: string }
        | { type: 'effort'; modelName: string; mutate: (model: AIModelConfig) => AIModelConfig }
      )
    >
  >([])

  useEffect(() => {
    // 只在最新配置上重放尚未提交的操作，避免旧草稿带回已回滚的字段。
    for (const key of modelConfigKeys) aiGlobalConfig[key].forEach(syncImageCapability)
    const next = cloneDeep(aiGlobalConfig)
    const resolved = new Map<ModelDraftTarget, AIModelConfig>()
    const ownSave = submittedSavesRef.current.findLast((save) => isEqual(save.config, aiGlobalConfig))
    for (const key of modelConfigKeys) {
      // 自己提交的乐观快照已有明确的条目顺序，无需重新按名称识别。
      const matched = ownSave
        ? new Map(
            ownSave.targets[key].flatMap((target, index) =>
              sourceTargetsRef.current[key].includes(target) ? [[target, index] as const] : [],
            ),
          )
        : matchModelTargets(aiGlobalConfig[key], sourceTargetsRef.current[key], submittedSavesRef.current, key)
      const targets = next[key].map((model, index) => {
        const target = [...matched].find(([, matchedIndex]) => matchedIndex === index)?.[0] || {
          id: nextTargetIdRef.current++,
          current: aiGlobalConfig[key][index],
        }
        target.current = aiGlobalConfig[key][index]
        resolved.set(target, model)
        draftTargetsRef.current.set(model, target)
        return target
      })
      sourceTargetsRef.current[key] = targets
    }
    // 删除或无法唯一识别的条目不能把旧操作应用到后来新增的同名模型上。
    pendingEditsRef.current = pendingEditsRef.current.filter((edit) => resolved.has(edit.target))
    for (const edit of pendingEditsRef.current) {
      const list = next[edit.fileName]
      const model = resolved.get(edit.target)!
      if (edit.type === 'select') {
        list.splice(list.indexOf(model), 1)
        list.unshift(model)
      } else if (edit.type === 'effort') {
        if (model.ModelName === edit.modelName) Object.assign(model, edit.mutate(model))
      } else if (model.ModelName !== edit.modelName) {
        rememberImageCapability(model)
        model.ModelName = edit.modelName
        delete model.EffortProbed
        delete model.ProbedExtendedEfforts
        applyImageCapability(
          model,
          imageCapabilitiesRef.current.get(getImageCapabilityKey(model.Provider, model.ModelName)),
        )
      }
    }
    const rolledBackTargets = new Set(
      submittedSavesRef.current.flatMap((save) =>
        save.failed
          ? [...save.previous]
              .filter(([target, previous]) => isSameModel(target.current, previous))
              .map(([target]) => target)
          : [],
      ),
    )
    submittedSavesRef.current = submittedSavesRef.current.filter((save) => {
      for (const target of save.previous.keys()) {
        if (!resolved.has(target) || (save.failed && rolledBackTargets.has(target))) save.previous.delete(target)
      }
      // 保存拒绝时回读尚未落地，回到任一前态后释放该条目的整条失败改名链。
      return !save.failed || save.previous.size > 0
    })
    setAIDraftConfig(next)
  }, [aiGlobalConfig])
  const [onlineLoading, setOnlineLoading] = useState<boolean>(false)
  const pendingModelRequestsRef = useRef(0)
  const pendingModelTimersRef = useRef(new Set<ReturnType<typeof setTimeout>>())
  const mountedRef = useRef(true)
  const [open, setOpen] = useState<boolean>(false)
  const [modelListSession, setModelListSession] = useState(0)

  const refRef = useRef<HTMLDivElement>(null)
  const dropdownRenderRef = useRef<HTMLDivElement>(null)
  const modelListRef = useRef<AIModelSelectListRef>(null)

  const [inViewport = true] = useInViewport(refRef)

  // 卸载后停止延迟收尾，避免定时器在组件销毁后触发状态更新。
  useEffect(() => {
    mountedRef.current = true
    const timers = pendingModelTimersRef.current
    return () => {
      mountedRef.current = false
      timers.forEach((timer) => clearTimeout(timer))
      timers.clear()
    }
  }, [])

  useEffect(() => {
    if (!inViewport) return
    event.onRefresh(false)
    getAIModelListOption()

    emiter.on('onRefreshAvailableAIModelList', onRefreshAvailableAIModelList)
    return () => {
      emiter.off('onRefreshAvailableAIModelList', onRefreshAvailableAIModelList)
    }
  }, [inViewport])

  const onRefreshAvailableAIModelList = useMemoizedFn(() => {
    setOnlineLoading(true)
    event.onRefresh(false)
    getAIModelListOption()
    if (open && selectIntelligentItem?.ModelName) probeModelEffort(selectIntelligentItem)
  })

  const getAIModelListOption = useDebounceFn(
    () => {
      pendingModelRequestsRef.current += 1
      setOnlineLoading(true)
      isForcedSetAIModal({
        t,
        pageKey: 'ai-agent',
        isOpen: isOpen,
        mountContainer: getMainOperatorPageBodyContainer(),
      })
        .catch(() => undefined)
        .finally(() => {
          // 请求比卸载慢时，finally 在 cleanup 之后才执行，不能再挂新定时器。
          if (!mountedRef.current) return
          const timer = setTimeout(() => {
            pendingModelTimersRef.current.delete(timer)
            pendingModelRequestsRef.current -= 1
            if (pendingModelRequestsRef.current === 0) setOnlineLoading(false)
          }, 200)
          pendingModelTimersRef.current.add(timer)
        })
    },
    { wait: 200, leading: true },
  ).run

  const onSetOpen = useMemoizedFn((v: boolean) => {
    // 关闭时子树可能仍被 Select 缓存，直接清理挂在 body 上的编辑浮层。
    if (!v) modelListRef.current?.closeEditor()
    // Select 会缓存关闭后的下拉内容，每次打开重建列表以清理名称缓存和旧请求。
    if (v && !open) setModelListSession((session) => session + 1)
    setOpen(v)

    if (!v) {
      // 本轮操作已提交（或已抵消），后续失败回读只保留重新打开后的新操作。
      pendingEditsRef.current = []
      if (!isEqual(aiGlobalConfig, aiDraftConfig)) onSetAI()
    }
  })
  const closeOnWidthChange = useMemoizedFn(() => onSetOpen(false))
  /**
   * 更新AI配置
   * */
  const onSetAI = useMemoizedFn(() => {
    if (intelligentModels.length === 0) return
    const save: ModelDraftSave = {
      config: cloneDeep(aiDraftConfig),
      targets: { IntelligentModels: [], LightweightModels: [], VisionModels: [] },
      previous: new Map(),
      failed: false,
    }
    for (const key of modelConfigKeys) {
      save.targets[key] = aiDraftConfig[key].map((model) => {
        const target = draftTargetsRef.current.get(model)!
        if (target.current.ModelName !== model.ModelName) save.previous.set(target, target.current)
        return target
      })
    }
    submittedSavesRef.current.push(save)
    event
      .setAIGlobalConfig(save.config)
      .then(() => {
        const index = submittedSavesRef.current.indexOf(save)
        if (index >= 0) submittedSavesRef.current.splice(0, index + 1)
      })
      .catch(() => {
        save.failed = true
      })
  })

  const isHaveData = useCreation(() => {
    return (
      aiDraftConfig.IntelligentModels.length > 0 ||
      aiDraftConfig.LightweightModels.length > 0 ||
      aiDraftConfig.VisionModels.length > 0
    )
  }, [aiDraftConfig])

  //#endregion

  const renderContent = useMemoizedFn(() => {
    const modelName = getModelName(selectIntelligentItem?.ModelName)
    return (
      <YakitSelect.Option
        value="select"
        label={
          <div className={modelSelectStyles['select-option']} title={modelName}>
            {getIconByAI(selectIntelligentItem?.Provider.Type)}
            {!iconOnly && (
              <>
                <span className={modelSelectStyles['select-option-text']}>{modelName}</span>
                <span className={modelSelectStyles['select-option-effort']}>{reasoningEffortLabel}</span>
              </>
            )}
          </div>
        }
      >
        {selectList.length}
      </YakitSelect.Option>
    )
  })
  const intelligentModels = useCreation(() => {
    return aiDraftConfig.IntelligentModels
  }, [aiDraftConfig.IntelligentModels])
  const lightweightModels = useCreation(() => {
    return aiDraftConfig.LightweightModels
  }, [aiDraftConfig.LightweightModels])
  const visionModels = useCreation(() => {
    return aiDraftConfig.VisionModels
  }, [aiDraftConfig.VisionModels])
  // 二级浮层的模型名列表不携带能力字段，按名称从全部已配置模型中查找。
  const allModels = useCreation(
    () => [...intelligentModels, ...lightweightModels, ...visionModels],
    [intelligentModels, lightweightModels, visionModels],
  )
  const imageCapabilities = useCreation(() => new Map(imageCapabilitiesRef.current), [aiDraftConfig])

  const selectIntelligentItem = useCreation(() => {
    const intelligentItem = intelligentModels[0]
    return intelligentItem
  }, [intelligentModels])
  const getEffortModelKey = (model: AIModelConfig) =>
    JSON.stringify([getModelKey(model), providerToListAiModelConfig(model.Provider), model.ModelName])
  const effortModelKey = selectIntelligentItem ? getEffortModelKey(selectIntelligentItem) : undefined
  const reasoningEffort = normalizeReasoningEffort(selectIntelligentItem?.Provider.ReasoningEffort)
  const reasoningEffortLabel = String(
    buildReasoningEffortOptions(t, selectIntelligentItem?.ProbedExtendedEfforts, reasoningEffort).find(
      (option) => option.value === reasoningEffort,
    )?.label || reasoningEffort,
  ).replace(/（[^）]*）|\([^)]*\)/g, '')
  const lastEffortModelKeyRef = useRef<string>()
  const onUpdateReasoningEffort = useMemoizedFn((mutate: (model: AIModelConfig) => AIModelConfig) => {
    const model = aiDraftConfig.IntelligentModels[0]
    if (!model || mutate(model) === model) return
    const target = draftTargetsRef.current.get(model)!
    pendingEditsRef.current.push({
      type: 'effort',
      fileName: 'IntelligentModels',
      target,
      modelName: model.ModelName,
      mutate,
    })
    setAIDraftConfig((old) => {
      const [current, ...rest] = old.IntelligentModels
      const next = mutate(current)
      draftTargetsRef.current.set(next, target)
      return { ...old, IntelligentModels: [next, ...rest] }
    })
  })
  const {
    run: probeModelEffort,
    loading: effortProbing,
    data: effortProbe,
  } = useRequest(
    (model: AIModelConfig) => {
      const modelKey = getEffortModelKey(model)
      return grpcProbeReasoningEffort({ Config: model.Provider, Model: model.ModelName }, true).then((response) => ({
        modelKey,
        response,
      }))
    },
    {
      manual: true,
      onSuccess: ({ modelKey, response }) => {
        if (modelKey !== effortModelKey) return
        const { conclusive, efforts } = effortProbeResultFromResponse(response)
        onUpdateReasoningEffort((current) =>
          getEffortModelKey(current) === modelKey
            ? { ...current, EffortProbed: conclusive, ProbedExtendedEfforts: efforts }
            : current,
        )
      },
      onError: (error, [model]) => {
        if (getEffortModelKey(model) === effortModelKey) {
          yakitNotify('error', 'grpcProbeReasoningEffort 失败:' + String(error))
        }
      },
    },
  )
  const probeResponse = effortProbe?.modelKey === effortModelKey ? effortProbe?.response : undefined
  useEffect(() => {
    if (!open || !selectIntelligentItem?.ModelName) return
    const previousKey = lastEffortModelKeyRef.current
    if (previousKey === effortModelKey) {
      if (!effortProbing && (probeResponse?.MaxSupported === false || probeResponse?.XhighSupported === false))
        probeModelEffort(selectIntelligentItem)
      return
    }
    lastEffortModelKeyRef.current = effortModelKey
    if (previousKey !== undefined || (!selectIntelligentItem.EffortProbed && !selectIntelligentItem.IsOnline))
      probeModelEffort(selectIntelligentItem)
  }, [open, effortModelKey])
  const selectList = useCreation(() => {
    const lightweightItem = lightweightModels[0]
    const visionItem = visionModels[0]
    const list: AIModelConfig[] = []
    // 顺序按照高质、轻量、视觉的优先级展示
    selectIntelligentItem && list.push(selectIntelligentItem)
    lightweightItem && list.push(lightweightItem)
    visionItem && list.push(visionItem)
    return list
  }, [selectIntelligentItem, lightweightModels, visionModels])

  const onAddModel = useMemoizedFn(() => {
    setAIModal({
      mountContainer,
      t,
      onSuccess: () => {
        onRefreshAvailableAIModelList()
      },
    })
  })
  const onSelect = useMemoizedFn(
    (
      item: AIModelConfig,
      options: {
        fileName: AIModelTypeFileName
        index: number
      },
    ) => {
      const { fileName, index } = options
      const target = draftTargetsRef.current.get(item)
      if (!target) return
      pendingEditsRef.current.push({ type: 'select', fileName, target })
      setAIDraftConfig((old) => {
        const newList = [...old[fileName]]
        newList.splice(index, 1)
        newList.unshift(item)
        return {
          ...old,
          [fileName]: newList,
        }
      })
    },
  )
  const onEdit = useMemoizedFn(
    (
      item: AIModelConfig,
      options: {
        fileName: AIModelTypeFileName
        index: number
      },
    ) => {
      const { fileName, index } = options
      const originalModel = aiDraftConfig[fileName][index]
      if (!originalModel) return
      const target = draftTargetsRef.current.get(originalModel)
      if (!target) return
      rememberImageCapability(originalModel)
      pendingEditsRef.current.push({ type: 'rename', fileName, target, modelName: item.ModelName })
      setAIDraftConfig((old) => {
        const newList = [...old[fileName]]
        // 浮层持有的 item 可能已过时，只应用名称修改；新名称需要重新探测。
        const currentModel = newList[index]
        if (!currentModel) return old
        const model = { ...currentModel, ModelName: item.ModelName }
        draftTargetsRef.current.set(model, target)
        if (model.ModelName !== currentModel.ModelName) {
          delete model.EffortProbed
          delete model.ProbedExtendedEfforts
          // 切回已记录能力的模型时立即恢复图标，避免开关闪烁
          applyImageCapability(
            model,
            imageCapabilitiesRef.current.get(getImageCapabilityKey(model.Provider, model.ModelName)),
          )
        }
        newList.splice(index, 1, model)
        return {
          ...old,
          [fileName]: newList,
        }
      })
    },
  )
  const openModelTab = useMemoizedFn(() => {
    onSetOpen(false)
    props.onOpenModelSettings?.()
    emiter.emit('openPage', JSON.stringify({ route: YakitRoute.Settings, params: { anchor: 'ai-model' } }))
  })

  return (
    <div ref={refRef} className={className}>
      {isHaveData ? (
        <AIChatSelect
          aria-label={t('AIModelSelect.selectModel')}
          variant="borderless"
          dropdownAlign={{ htmlRegion: 'visible' }}
          classNames={{ popup: { root: modelSelectStyles['model-select-popup'] } }}
          dropdownRender={() => {
            return (
              <div className={styles['drop-select-wrapper']} ref={dropdownRenderRef}>
                <div className={styles['select-title']}>
                  <div className={styles['select-title-left']}>
                    <span>{t('AIModelSelect.selectModel')}</span>
                  </div>
                  <div className={styles['select-title-right']}>
                    <Tooltip title={t('AIModelSelect.openConfigTooltip')}>
                      <YakitButton
                        size="small"
                        type="text2"
                        icon={<CogOutlined color="currentColor" />}
                        onClick={openModelTab}
                      >
                        {t('AIModelSelect.manageModels')}
                      </YakitButton>
                    </Tooltip>
                    <span className={styles['select-title-divider']} aria-hidden="true" />
                    <Tooltip title={t('AIModelList.addModel')}>
                      <YakitButton
                        size="small"
                        type="text2"
                        aria-label={t('AIModelList.addModel')}
                        icon={<PlusSmOutlined color="currentColor" />}
                        onClick={onAddModel}
                      />
                    </Tooltip>
                    <Tooltip title={t('YakitButton.refresh')}>
                      <YakitButton
                        size="small"
                        type="text2"
                        aria-label={t('YakitButton.refresh')}
                        icon={<RefreshOutlined color="currentColor" />}
                        loading={onlineLoading || queryLoading}
                        onClick={(e) => {
                          e.stopPropagation()
                          onRefreshAvailableAIModelList()
                        }}
                      />
                    </Tooltip>
                  </div>
                </div>
                <div className={styles['select-content']} onClick={(e) => e.stopPropagation()}>
                  {!!intelligentModels.length && (
                    <AIModelSelectList
                      key={modelListSession}
                      listRef={modelListRef}
                      type={AIModelTypeEnum.TierIntelligent}
                      title={t('AiAgengt.intelligentModels')}
                      subTitle={t('AIModelList.intelligentModelsDesc')}
                      list={intelligentModels}
                      allModels={allModels}
                      imageCapabilities={imageCapabilities}
                      getModelKey={getModelKey}
                      onSelect={(item, index) =>
                        onSelect(item, {
                          fileName: AIModelTypeInterFileNameEnum.IntelligentModels,
                          index,
                        })
                      }
                      onEdit={(item, index) =>
                        onEdit(item, {
                          fileName: AIModelTypeInterFileNameEnum.IntelligentModels,
                          index,
                        })
                      }
                      dropdownRef={dropdownRenderRef}
                      triggerRef={refRef}
                      open={open}
                      onWidthChange={closeOnWidthChange}
                    />
                  )}
                </div>
                {open && (
                  <AIReasoningEffortSelect
                    key={effortModelKey}
                    className={styles['reasoning-effort-footer']}
                    model={selectIntelligentItem}
                    probing={effortProbing}
                    probeResponse={probeResponse}
                    disabled={onlineLoading || queryLoading}
                    onChange={onUpdateReasoningEffort}
                  />
                )}
              </div>
            )
          }}
          open={open}
          setOpen={onSetOpen}
          optionLabelProp="label"
          value="select"
          closestClassName={`.${styles['edit-content']}`}
        >
          {renderContent()}
        </AIChatSelect>
      ) : (
        <></>
      )}
    </div>
  )
})

const AIModelSelectList: React.FC<AIModelSelectListProps> = React.memo((props) => {
  const {
    title,
    subTitle,
    list,
    allModels,
    imageCapabilities,
    getModelKey,
    onSelect,
    type,
    onEdit,
    dropdownRef,
    triggerRef,
    open,
    onWidthChange,
    listRef,
  } = props
  const [currentSelectIndex, setCurrentSelectIndex] = useState<number>()
  const [currentItem, setCurrentItem] = useState<AIModelConfig>()

  const [editStyle, setEditStyle] = useState<React.CSSProperties>()
  const editContentRef = useRef<HTMLDivElement>(null)
  const editAnchorRef = useRef<Element>()
  const [modelNameListMap, setModelNameListMap] = useState<Map<string, ModelNameListRef>>(() => new Map())

  useLayoutEffect(() => {
    if (isNil(currentSelectIndex)) return
    const updatePosition = () => {
      const dropdownRect = dropdownRef.current?.getBoundingClientRect()
      const contentRect = editContentRef.current?.firstElementChild?.getBoundingClientRect()
      const anchorRect = editAnchorRef.current?.getBoundingClientRect()
      if (!dropdownRect || !contentRect || !anchorRect) return

      const width = 200
      const left =
        window.innerWidth - dropdownRect.right < width ? dropdownRect.left - width - 6 : dropdownRect.right + 6
      // 名称异步加载或窗口尺寸变化后重新测量，与窗口底部保持至少 8px 间距。
      const top = Math.max(0, Math.min(anchorRect.top, window.innerHeight - contentRect.height - 8))
      setEditStyle({
        transform: `translate(${Math.max(0, left)}px, ${top}px)`,
        width,
      })
    }
    updatePosition()
    let frame: number | undefined
    const onResize = () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(updatePosition)
    }
    window.addEventListener('resize', onResize)
    // scroll 不冒泡，用捕获监听下拉框及内部列表，避免 fixed 浮层脱离锚点。
    const dropdown = dropdownRef.current
    dropdown?.addEventListener('scroll', closeEditContent, true)
    return () => {
      window.removeEventListener('resize', onResize)
      dropdown?.removeEventListener('scroll', closeEditContent, true)
      if (frame !== undefined) cancelAnimationFrame(frame)
    }
  }, [currentSelectIndex, modelNameListMap])

  const hideTimerRef = useRef<NodeJS.Timeout | null>(null)

  const clearHideTimer = useMemoizedFn(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  })
  const closeEditContent = useMemoizedFn(() => {
    clearHideTimer()
    setCurrentItem(undefined)
    setCurrentSelectIndex(undefined)
    setEditStyle(undefined)
  })
  useImperativeHandle(listRef, () => ({ closeEditor: closeEditContent }), [closeEditContent])

  const resetEditContent = useMemoizedFn(() => {
    closeEditContent()
    setModelNameListMap(new Map())
  })
  // 刷新或回滚后，旧位置不再是当前编辑模型时丢弃浮层和缓存。
  useUpdateEffect(() => {
    if (isNil(currentSelectIndex) || !currentItem) return
    const item = list[currentSelectIndex]
    if (
      !item ||
      item.ProviderId !== currentItem.ProviderId ||
      item.ModelName !== currentItem.ModelName ||
      !!item.IsOnline !== !!currentItem.IsOnline ||
      (item.Provider.Type === YAK_SCRIPT_PROVIDER && !isEqual(item.Provider, currentItem.Provider)) ||
      providerToListAiModelConfig(item.Provider) !== providerToListAiModelConfig(currentItem.Provider)
    ) {
      resetEditContent()
    }
  }, [list])

  // 组件卸载时清理定时器
  useEffect(() => {
    return () => {
      clearHideTimer()
    }
  }, [])
  useEffect(() => {
    if (!open || !triggerRef.current) return
    // 输入区域宽度变化会同时关闭二级编辑浮层和一级模型选择下拉框；高度变化保留当前状态。
    const input = triggerRef.current
    let previousWidth: number | undefined
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const width = entry.contentRect.width
      if (previousWidth !== undefined && width !== previousWidth) {
        closeEditContent()
        onWidthChange()
      }
      previousWidth = width
    })
    observer.observe(input)
    return () => observer.disconnect()
  }, [open, triggerRef])
  /** 缓存中有就取缓存中的数据，反之调用接口获取数据 */
  const getModelNameList = useMemoizedFn((item: AIModelConfig) => {
    const config = providerToListAiModelConfig(item.Provider)
    if (!config || modelNameListMap.has(config)) return
    onRefreshModelNameList(item)
  })
  /** 强制刷新 */
  const onRefreshModelNameList = useMemoizedFn((item: AIModelConfig) => {
    const config = providerToListAiModelConfig(item.Provider)
    if (!config) return
    const request: ModelNameListRef = { loading: true, list: [], capabilities: new Map() }
    setModelNameListMap((current) => new Map(current).set(config, request))
    grpcListAiModel({ Config: config, IncludeCapabilities: true })
      .then(({ ModelName, Models }) => {
        const capabilities = new Map<string, ListAiModelItem>()
        for (const model of Models ?? []) {
          if (model.ModelName) capabilities.set(model.ModelName, model)
        }
        return { list: sortMemfitNameFirst(ModelName || []), capabilities }
      })
      .catch(() => ({ list: [], capabilities: new Map<string, ListAiModelItem>() }))
      .then(({ list, capabilities }) => {
        setModelNameListMap((current) => {
          // 关闭或再次刷新后，忽略已经失效的请求。
          if (current.get(config) !== request) return current
          return new Map(current).set(config, { loading: false, list, capabilities })
        })
      })
  })
  const onSelectItem = useMemoizedFn((e, item: AIModelConfig, index: number) => {
    resetEditContent()
    onSelect(item, index)
  })

  const onMouseEnterEditContent = useMemoizedFn((e) => {
    e.stopPropagation()
    clearHideTimer()
  })
  const onMouseLeaveEditContent = useMemoizedFn((e) => {
    e.stopPropagation()
    hideEditContent()
  })
  const onMouseEnterEdit = useMemoizedFn((e: React.MouseEvent, item: AIModelConfig, index: number) => {
    clearHideTimer()
    if (isEqual(currentSelectIndex, index)) return
    editAnchorRef.current = e.currentTarget
    setCurrentItem(item)
    setCurrentSelectIndex(index)
    getModelNameList(item)
  })
  const onMouseLeaveList = useMemoizedFn(() => {
    hideEditContent()
  })
  // 统一的隐藏逻辑：开启定时器，如果 150ms 内没有被再次打断，则关闭弹窗
  const hideEditContent = useMemoizedFn(() => {
    clearHideTimer()
    hideTimerRef.current = setTimeout(closeEditContent, 150)
  })
  const onEditContentChange = useMemoizedFn((v: AIModelConfig) => {
    if (isNil(currentSelectIndex)) return
    setCurrentItem(cloneDeep(v))
    onEdit(v, currentSelectIndex)
  })
  return (
    <div className={styles['ai-model-select-list-wrapper']}>
      <div className={styles['ai-model-select-list-wrapper-header']}>
        <div className={styles['ai-model-select-list-wrapper-header-title']}>
          {title}
          <Tooltip title={subTitle}>
            <InformationCircleOutlined className={styles['icon-info']} color="currentColor" />
          </Tooltip>
        </div>
      </div>
      <div className={styles['ai-online-model-list']}>
        {list.map((item, index) => (
          <div
            key={getModelKey(item)}
            className={classNames(styles['ai-online-model-list-row'])}
            onClick={(e) => onSelectItem(e, item, index)}
          >
            <AIModelItem
              type={type}
              item={item}
              checked={index === 0}
              isSelected={index === currentSelectIndex}
              onEdit={(item) => onEdit(item, index)}
              onMouseEnterEdit={(e) => onMouseEnterEdit(e, item, index)}
              onMouseLeaveEdit={onMouseLeaveList}
            />
          </div>
        ))}
      </div>
      {/* 必须通过createPortal方式建立元素(原因：初次不渲染) */}
      {createPortal(
        <div
          className={classNames(styles['edit-content'])}
          ref={editContentRef}
          style={editStyle}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onMouseUp={(e) => e.stopPropagation()}
          onMouseEnter={onMouseEnterEditContent}
          onMouseLeave={onMouseLeaveEditContent}
        >
          {!isNil(currentSelectIndex) && !!currentItem && (
            <AIModelEditContent
              modelNameData={
                modelNameListMap.get(providerToListAiModelConfig(currentItem.Provider) || '') || {
                  loading: false,
                  list: currentItem.Provider.Type === YAK_SCRIPT_PROVIDER ? [currentItem.ModelName] : [],
                  capabilities: new Map(),
                }
              }
              item={currentItem}
              allModels={allModels}
              imageCapabilities={imageCapabilities}
              onEdit={onEditContentChange}
              onRefreshModelNameList={onRefreshModelNameList}
            />
          )}
        </div>,
        document.body,
      )}
    </div>
  )
})

const AIModelEditContent: React.FC<AIModelEditContentProps> = React.memo((props) => {
  const { modelNameData, item, onEdit, onRefreshModelNameList } = props
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const onEditChange = useMemoizedFn((v: string, filed: keyof AIModelConfig) => {
    if (!item) return
    const newItem: Pick<AIModelConfig, 'ModelName'> = {
      ModelName: '',
    }
    switch (filed) {
      case 'ModelName':
        newItem.ModelName = v
        break
      default:
        break
    }

    onEdit?.({
      ...item,
      ...newItem,
    })
  })
  const modelNameOptions = useCreation(() => {
    // 图标只认模型列表返回的当前连接能力，不再回落配置或缓存
    return modelNameData.list.map((modelName) => {
      const listed = modelNameData.capabilities.get(modelName)
      const model = listed
        ? {
            ModelName: modelName,
            SupportsImageInput: listed.SupportsImageInput,
            SupportsImageToolCalling: listed.SupportsImageToolCalling,
          }
        : undefined
      return {
        label: <ModelNameOptionLabel name={modelName} model={model} />,
        value: modelName,
      }
    })
  }, [modelNameData.list, modelNameData.capabilities])
  const modelName = useCreation(() => item.ModelName, [item.ModelName])

  const onRefresh = useDebounceFn(
    useMemoizedFn((e) => {
      e.stopPropagation()
      onRefreshModelNameList(item)
    }),
    { wait: 200, leading: true },
  ).run
  return (
    //  ANCHOR[id=ai-model-edit-content] edit-content-wrapper
    <div className={styles['edit-content-wrapper']} role="region" aria-label={t('AIModelSelect.selectModel')}>
      <YakitSpin size="small" spinning={modelNameData.loading}>
        <AIModelEditContentItem
          filed="ModelName"
          options={modelNameOptions}
          title={
            <div className={styles['edit-title']}>
              <span>{t('AIModelSelect.selectModel')}</span>
              <YakitButton
                type="text2"
                size="small"
                aria-label={t('YakitButton.refresh')}
                disabled={item.Provider.Type === YAK_SCRIPT_PROVIDER}
                icon={<RefreshOutlined color="currentColor" />}
                onClick={onRefresh}
              />
            </div>
          }
          value={modelName}
          onChange={(v) => onEditChange(v, 'ModelName')}
          listClassName={styles['model-name-list']}
          emptyTips={
            <>
              {t('AIModelSelect.emptyModels')}
              <YakitButton size="small" onClick={onRefresh} type="text">
                {t('YakitButton.refresh')}
              </YakitButton>
            </>
          }
        />
      </YakitSpin>
    </div>
  )
})

const ModelNameOptionLabel: React.FC<ModelNameOptionLabelProps> = React.memo((props) => {
  const { name, model } = props
  const isMemfit = useCreation(() => {
    return isMemfitStart(name)
  }, [name])
  const isFree = useCreation(() => {
    return isFreeEnd(name)
  }, [name])
  return (
    <div className={styles['option-label-wrapper']}>
      <span className={styles['label']}>{getModelName(name)}</span>
      {isMemfit && <div className={styles['option-icon-wrapper']}>{AIOnlineModelIconMap['aibalance']}</div>}
      <ModelImageInputStatus model={model} />
      {isFree && <AIModelFreeTag />}
    </div>
  )
})

const AIModelEditContentItem: React.FC<AIModelEditContentItemProps> = React.memo((props) => {
  const { title, options, onChange, value, listClassName = '', emptyTips } = props
  const onSelect = useMemoizedFn((v: string) => {
    onChange(v)
  })
  return (
    <div className={styles['edit-content-item']}>
      <div className={styles['edit-content-title']}>{title}</div>
      <div className={classNames(styles['edit-content-options'], listClassName)}>
        {options.map((option) => (
          <div
            key={option.value}
            className={styles['edit-content-options-item']}
            onClick={() => onSelect(option.value)}
          >
            {option.label}
            {value === option.value && <CheckOutlined className={styles['edit-content-check']} color="currentColor" />}
          </div>
        ))}
        {!options?.length && !!emptyTips && <div className={styles['edit-content-options-empty']}>{emptyTips}</div>}
      </div>
    </div>
  )
})

const getIconByAI = (value) => {
  return AIOnlineModelIconMap[value] || <OutlineAtomIconByStatus size="small" />
}

const AIModelItem: React.FC<AIModelItemProps> = React.memo((props) => {
  const { type, item, checked, isSelected, onMouseEnterEdit, onMouseLeaveEdit } = props
  const { t } = useI18nNamespaces(['projectManage', 'yakitUi'])

  const value = useCreation(() => {
    return getModelName(item?.ModelName)
  }, [item?.ModelName])
  const aiService = useCreation(() => {
    return item.Provider?.Type
  }, [item?.Provider?.Type])
  const icon = useCreation(() => {
    if (!aiService) return <></>
    return getIconByAI(aiService)
  }, [aiService])
  const reasoningEffort = useCreation(() => {
    return normalizeReasoningEffort(item?.Provider?.ReasoningEffort)
  }, [item])
  return (
    <div
      className={classNames(styles['select-option-wrapper'], {
        [styles['select-option-wrapper-select']]: !!isSelected,
      })}
      onMouseLeave={onMouseLeaveEdit}
    >
      <div className={styles['select-option-left']}>
        {icon}
        <div className={styles['option-text']} title={value}>
          {value}
        </div>
        <ModelImageInputStatus model={item} />
        {item?.IsOnline ? (
          <YakitTag size="small" color="warning" fullRadius>
            {t('ProjectManage.server')}
          </YakitTag>
        ) : null}
        {type === AIModelTypeEnum.TierIntelligent && reasoningEffort !== 'no-set' && reasoningEffort !== 'off' && (
          <BrainOutlined className={styles['brain-icon']} color="currentColor" />
        )}
      </div>
      <div className={styles['select-option-right']}>
        {checked && <CheckOutlined className={styles['check-icon']} color="currentColor" />}
        {type === AIModelTypeEnum.TierIntelligent && (
          <YakitButton
            type="text2"
            size="small"
            className={styles['edit-icon']}
            aria-label={t('YakitButton.edit')}
            icon={<PencilAltOutlined color="currentColor" />}
            onClick={(e) => {
              e.stopPropagation()
            }}
            onMouseEnter={onMouseEnterEdit}
          />
        )}
      </div>
    </div>
  )
})
