import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { AIModelEditContentItemProps, AIModelSelectProps, ModelNameOptionLabelProps } from './AIModelSelectType'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { useCreation, useDebounceFn, useInViewport, useMemoizedFn, useRequest } from 'ahooks'
import type { AIGlobalConfig, AIModelConfig, ListAiModelItem } from '../utils'
import {
  getModelName,
  grpcListAiModel,
  isForcedSetAIModal,
  isFreeEnd,
  isMemfitStart,
  sortMemfitNameFirst,
} from '../utils'
import styles from './AIModelSelect.module.scss'
import { ModelImageInputStatus, shouldShowModelImageStatus } from '../ModelImageInputStatus'
import classNames from 'classnames'
import { AIOnlineModelIconMap, defaultAIGlobalConfig } from '../../defaultConstant'
import { AIModelFreeTag, OutlineAtomIconByStatus, setAIModal } from '../AIModelList'
import { AIChatSelect } from '@/pages/ai-re-act/aiReviewRuleSelect/AIReviewRuleSelect'
import {
  CheckOutlined,
  CogOutlined,
  InformationCircleOutlined,
  RefreshOutlined,
  RotateCcwOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import cloneDeep from 'lodash/cloneDeep'
import isEqual from 'lodash/isEqual'
import emiter from '@/utils/eventBus/eventBus'
import { YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { Tooltip } from 'antd'
import { YakitRoute } from '@/enums/yakitRoute'
import type { TFunction } from '@/i18n/useI18nNamespaces'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import useAIGlobalConfig from '@/pages/ai-re-act/hooks/useAIGlobalConfig'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { providerToListAiModelConfig, YAK_SCRIPT_PROVIDER } from '../aiModelForm/providerConfig'
import { yakitNotify } from '@/utils/notification'
import { getMainOperatorPageBodyContainer } from '@/utils/getMainOperatorPageBodyContainer'
import { EnterpriseAIModelSelect } from './enterpriseAIModelSelect/EnterpriseAIModelSelect'
import { isEnterpriseOrSimpleEdition } from '@/utils/envfile'
import { AIReasoningEffortSelect } from '@/pages/ai-re-act/aiReasoningEffortSelect/AIReasoningEffortSelect'
import {
  capabilityFromPersistedEfforts,
  effortCapabilityFromResponse,
  effortProbeResultFromResponse,
  getReasoningEffortLabel,
  mergeEffortCapability,
  resolveReasoningEffortView,
} from '../aiModelForm/reasoningEffort'
import { useReasoningEffortProbe } from '../aiModelForm/useReasoningEffortProbe'

const getModelListConfig = (model?: AIModelConfig) => providerToListAiModelConfig(model?.Provider)
// 按模型名称和连接生成思考档位的缓存键，用于探测去重和结果匹配。
const getModelEffortKey = (model: AIModelConfig, name = model.ModelName) =>
  JSON.stringify([model.ProviderId, getModelListConfig(model), name])

export const onOpenConfigModal = (mountContainer, t: TFunction) => {
  const m = YakitModalConfirm({
    title: (modalT) => modalT('AIModelSelect.configTitle'),
    width: 420,
    onOkText: (modalT) => modalT('AIModelSelect.toConfigure'),
    content: (modalT) => <div>{modalT('AIModelSelect.configDesc')}</div>,
    closable: false,
    maskClosable: false,
    keyboard: false,
    cancelButtonProps: { style: { display: 'none' } },
    getContainer: mountContainer,
    onOk: () => {
      setAIModal({
        mountContainer,
        t,
        onSuccess: () => {
          setTimeout(() => {
            emiter.emit('onRefreshAIModelList')
            emiter.emit('onRefreshAvailableAIModelList')
          }, 200)
        },
      })
      m.destroy()
    },
  })
}

export const AIModelSelect: React.FC<AIModelSelectProps> = React.memo((props) => {
  return isEnterpriseOrSimpleEdition() ? <EnterpriseAIModelSelect {...props} /> : <CurrentAIModelSelect {...props} />
})

const CurrentAIModelSelect: React.FC<AIModelSelectProps> = React.memo((props) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi', 'configNetwork'])
  const { isOpen = true, className, iconOnly } = props
  const [aiDraftConfig, setAIDraftConfig] = useState<AIGlobalConfig>(() => cloneDeep(defaultAIGlobalConfig))
  const [open, setOpen] = useState(false)
  const [modelNames, setModelNames] = useState<string[]>([])
  const [modelCapabilities, setModelCapabilities] = useState<Map<string, ListAiModelItem>>(() => new Map())
  const refRef = useRef<HTMLDivElement>(null)
  const savedConfigRef = useRef<AIGlobalConfig>()
  const modelEffortsRef = useRef(new Map<string, AIModelConfig>())
  const lastEffortOpenKeyRef = useRef<string>()
  const [inViewport = true] = useInViewport(refRef)
  const [{ aiGlobalConfig }, event] = useAIGlobalConfig()

  // 配置与保存基线统一从全局配置同步，可用性检查不回写选择草稿。
  useEffect(() => {
    if (isEqual(savedConfigRef.current, aiGlobalConfig)) return
    const config = cloneDeep(aiGlobalConfig)
    for (const model of config.IntelligentModels) {
      const key = getModelEffortKey(model)
      if (!modelEffortsRef.current.has(key)) continue
      const savedModel = savedConfigRef.current?.IntelligentModels.find((item) => getModelEffortKey(item) === key)
      if (!isEqual(savedModel, model)) modelEffortsRef.current.delete(key)
    }
    savedConfigRef.current = config
    setAIDraftConfig(config)
  }, [aiGlobalConfig])
  // 与选择器显示值保持同源：当前选中的高质模型是配置中的首项。
  const selectIntelligentItem = aiDraftConfig.IntelligentModels[0]
  const effortModelKey = selectIntelligentItem ? getModelEffortKey(selectIntelligentItem) : undefined
  const modelListConfig = useCreation(
    () => getModelListConfig(selectIntelligentItem),
    [selectIntelligentItem?.Provider],
  )

  const { run: getAIModelListOption, cancel: cancelGetAIModelListOption } = useDebounceFn(
    () => {
      isForcedSetAIModal({
        t,
        pageKey: 'ai-agent',
        isOpen,
        mountContainer: getMainOperatorPageBodyContainer(),
      }).catch(() => undefined)
    },
    { wait: 200, leading: true },
  )

  useEffect(() => {
    if (!inViewport) return
    getAIModelListOption()
    return cancelGetAIModelListOption
  }, [inViewport])

  const {
    run: getModelNameList,
    cancel: cancelModelNameList,
    loading: modelNamesLoading,
  } = useRequest((config: string) => grpcListAiModel({ Config: config, IncludeCapabilities: true }), {
    manual: true,
    onBefore: () => {
      setModelNames([])
      setModelCapabilities(new Map())
    },
    onSuccess: ({ ModelName, Models }) => {
      setModelNames(sortMemfitNameFirst(ModelName || []))
      const capabilities = new Map<string, ListAiModelItem>()
      for (const model of Models ?? []) {
        if (model.ModelName) capabilities.set(model.ModelName, model)
      }
      setModelCapabilities(capabilities)
    },
    onError: () => {},
  })

  useEffect(() => {
    if (open && modelListConfig) {
      getModelNameList(modelListConfig)
    } else {
      setModelNames([])
      setModelCapabilities(new Map())
    }
    return cancelModelNameList
  }, [open, modelListConfig, getModelNameList, cancelModelNameList])

  const onUpdateReasoningEffort = useMemoizedFn((mutate: (model: AIModelConfig) => AIModelConfig) => {
    setAIDraftConfig((old) => {
      const [currentModel, ...rest] = old.IntelligentModels
      if (!currentModel) return old
      const nextModel = mutate(currentModel)
      if (nextModel === currentModel) return old
      return { ...old, IntelligentModels: [nextModel, ...rest] }
    })
  })

  const effortProbeRequest = useCreation(
    () =>
      selectIntelligentItem?.ModelName
        ? { Config: selectIntelligentItem.Provider, Model: selectIntelligentItem.ModelName }
        : null,
    [selectIntelligentItem?.Provider, selectIntelligentItem?.ModelName],
  )

  const {
    capability: probedCapability,
    probeResponse,
    probing: effortProbing,
    probe: probeModelEffort,
    forceRefresh: forceRefreshModelEffort,
  } = useReasoningEffortProbe({
    modelKey: effortModelKey,
    request: effortProbeRequest,
    enabled: !!effortModelKey,
    onResult: (key, response) => {
      const capability = effortCapabilityFromResponse(response)
      if (capability.status === 'failed') return
      if (capability.status === 'legacy') {
        const { conclusive, efforts } = effortProbeResultFromResponse(response)
        onUpdateReasoningEffort((current) =>
          getModelEffortKey(current) === key
            ? { ...current, EffortProbed: conclusive, ProbedExtendedEfforts: efforts }
            : current,
        )
        return
      }
      if (capability.status !== 'probed') return
      const { efforts } = effortProbeResultFromResponse(response)
      onUpdateReasoningEffort((current) => {
        if (getModelEffortKey(current) !== key) return current
        const view = resolveReasoningEffortView(t, capability, current.Provider.ReasoningEffort)
        if (!view.adjusted) {
          return { ...current, EffortProbed: true, ProbedExtendedEfforts: efforts }
        }
        const Provider = { ...current.Provider }
        if (view.value === 'no-set') delete Provider.ReasoningEffort
        else Provider.ReasoningEffort = view.value
        return { ...current, EffortProbed: true, ProbedExtendedEfforts: efforts, Provider }
      })
    },
    onError: (_key, error, mode) => {
      if (mode !== 'cache') {
        yakitNotify('error', 'grpcProbeReasoningEffort 失败:' + String(error))
      }
    },
  })

  const persistedCapability = capabilityFromPersistedEfforts(
    selectIntelligentItem?.EffortProbed,
    selectIntelligentItem?.ProbedExtendedEfforts,
  )
  const effortCapability = probedCapability
    ? mergeEffortCapability(persistedCapability, probedCapability)
    : (persistedCapability ?? ({ status: 'unknown' } as const))
  const effortView = resolveReasoningEffortView(t, effortCapability, selectIntelligentItem?.Provider.ReasoningEffort)
  const reasoningEffortLabel = getReasoningEffortLabel(t, effortView.value)

  useEffect(() => {
    if (!open || !selectIntelligentItem?.ModelName) {
      if (!open) lastEffortOpenKeyRef.current = undefined
      return
    }
    if (lastEffortOpenKeyRef.current === effortModelKey) return
    lastEffortOpenKeyRef.current = effortModelKey
    probeModelEffort()
  }, [open, effortModelKey, selectIntelligentItem?.ModelName, probeModelEffort])

  const { run: onRefreshModels } = useDebounceFn(
    () => {
      if (!open || !modelListConfig || modelNamesLoading || resetLoading) return
      getModelNameList(modelListConfig)
      if (selectIntelligentItem?.ModelName) forceRefreshModelEffort()
    },
    { wait: 500, leading: true, trailing: false },
  )

  const onSetOpen = useMemoizedFn((value: boolean) => {
    setOpen(value)
    if (value) return
    cancelResetModel()
    cancelModelNameList()
    if (!selectIntelligentItem || isEqual(savedConfigRef.current, aiDraftConfig)) return
    const config = cloneDeep(aiDraftConfig)
    event.setAIGlobalConfig(config).catch(() => undefined)
  })

  useLayoutEffect(() => {
    if (!open || !refRef.current) return
    let previousWidth: number | undefined
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const width = entry.contentRect.width
      if (previousWidth !== undefined && width !== previousWidth) onSetOpen(false)
      previousWidth = width
    })
    observer.observe(refRef.current)
    return () => observer.disconnect()
  }, [open, selectIntelligentItem?.ModelName, selectIntelligentItem?.SupportsImageInput, reasoningEffortLabel])

  /** 图标只认模型列表返回的当前连接能力，不再回落配置或缓存 */
  const getDisplayModel = (name: string) => {
    const listed = modelCapabilities.get(name)
    if (!listed) return undefined
    return {
      ModelName: name,
      SupportsImageInput: listed.SupportsImageInput,
      SupportsImageToolCalling: listed.SupportsImageToolCalling,
    }
  }

  const onSelectModelName = useMemoizedFn((ModelName: string) => {
    if (!selectIntelligentItem || selectIntelligentItem.ModelName === ModelName) return
    modelEffortsRef.current.set(getModelEffortKey(selectIntelligentItem), selectIntelligentItem)
    // 只查当前连接的思考档位缓存和 IntelligentModels；识图能力由 ListAiModel 提供
    const key = getModelEffortKey(selectIntelligentItem, ModelName)
    const nextModel =
      modelEffortsRef.current.get(key) ??
      aiDraftConfig.IntelligentModels.find((model) => getModelEffortKey(model) === key)
    const listed = modelCapabilities.get(ModelName)
    setAIDraftConfig((old) => {
      const [currentModel, ...rest] = old.IntelligentModels
      if (!currentModel || currentModel.ModelName === ModelName) return old
      const model = {
        ...currentModel,
        ModelName,
        Provider: { ...currentModel.Provider, ReasoningEffort: nextModel?.Provider.ReasoningEffort },
        EffortProbed: nextModel?.EffortProbed,
        ProbedExtendedEfforts: nextModel?.ProbedExtendedEfforts,
        SupportsImageInput: listed?.SupportsImageInput,
        SupportsImageToolCalling: listed?.SupportsImageToolCalling,
        ImageTokenEstimator: nextModel?.ImageTokenEstimator,
      }
      if (model.Provider.ReasoningEffort === undefined) delete model.Provider.ReasoningEffort
      if (model.EffortProbed === undefined) delete model.EffortProbed
      if (model.ProbedExtendedEfforts === undefined) delete model.ProbedExtendedEfforts
      if (model.SupportsImageInput === undefined) delete model.SupportsImageInput
      if (model.SupportsImageToolCalling === undefined) delete model.SupportsImageToolCalling
      if (model.ImageTokenEstimator === undefined) delete model.ImageTokenEstimator
      return { ...old, IntelligentModels: [model, ...rest] }
    })
  })

  const {
    run: resetModel,
    cancel: cancelResetModel,
    loading: resetLoading,
  } = useRequest(() => event.getLastAIGlobalConfig(), {
    manual: true,
    onSuccess: (config) => {
      // 点击时获取最新配置，再查找内置高质模型；不使用首次加载的缓存。
      const builtinIndex = config.IntelligentModels.findIndex((model) =>
        model.ExtraParams?.some(({ Key, Value }) => Key === 'isBuildin' && Value === 'true'),
      )
      if (builtinIndex === -1) {
        yakitNotify('warning', t('AIModelSelect.noBuiltinModel'))
        return
      }
      const models = [...config.IntelligentModels]
      const [builtinModel] = models.splice(builtinIndex, 1)
      models.unshift(builtinModel)
      // 重置只更新草稿，关闭时仍与全局保存基线比较并统一持久化。
      setAIDraftConfig({ ...config, IntelligentModels: models })
      // 连接变化时由 effect 加载；同一连接则直接刷新，避免重复请求。
      const builtinModelListConfig = getModelListConfig(builtinModel)
      if (builtinModelListConfig && builtinModelListConfig === modelListConfig) {
        getModelNameList(builtinModelListConfig)
      }
    },
    onError: () => {},
  })

  const { run: onResetModel } = useDebounceFn(
    () => {
      if (!open || resetLoading || modelNamesLoading) return
      resetModel()
    },
    { wait: 500, leading: true, trailing: false },
  )

  const openModelTab = useMemoizedFn(() => {
    onSetOpen(false)
    props.onOpenModelSettings?.()
    emiter.emit('openPage', JSON.stringify({ route: YakitRoute.Settings, params: { anchor: 'ai-model' } }))
  })
  const modelNameOptions = useCreation(
    () =>
      (selectIntelligentItem?.Provider.Type === YAK_SCRIPT_PROVIDER
        ? [selectIntelligentItem.ModelName]
        : modelNames
      ).map((name) => ({
        model: getDisplayModel(name),
        value: name,
      })),
    [modelNames, modelCapabilities, selectIntelligentItem?.ModelName, selectIntelligentItem?.Provider.Type],
  )
  const isHaveData =
    aiDraftConfig.IntelligentModels.length > 0 ||
    aiDraftConfig.LightweightModels.length > 0 ||
    aiDraftConfig.VisionModels.length > 0
  const modelName = getModelName(selectIntelligentItem?.ModelName)

  return (
    <div ref={refRef} className={className}>
      {isHaveData && (
        <AIChatSelect
          aria-label={t('AIModelSelect.selectModel')}
          variant="borderless"
          dropdownAlign={{ htmlRegion: 'visible' }}
          classNames={{
            popup: { root: classNames(styles['model-select-popup'], styles['community-model-select-popup']) },
          }}
          dropdownRender={() => (
            <div className={styles['drop-select-wrapper']} onClick={(e) => e.stopPropagation()}>
              <div className={styles['select-title']}>
                <div className={styles['select-title-left']}>
                  <span>{t('AIModelSelect.modelTitle')}</span>
                  <Tooltip title={t('AIModelList.intelligentModelsDesc')}>
                    <InformationCircleOutlined className={styles['select-title-info']} size={12} color="currentColor" />
                  </Tooltip>
                </div>
                <div className={styles['select-title-right']}>
                  <Tooltip title={t('AIModelSelect.resetModelTooltip')}>
                    <YakitButton
                      icon={<RotateCcwOutlined color="currentColor" />}
                      iconPosition="end"
                      size="small"
                      type="text2"
                      loading={resetLoading}
                      disabled={resetLoading || modelNamesLoading}
                      onClick={onResetModel}
                    >
                      {t('AIModelSelect.resetModel')}
                    </YakitButton>
                  </Tooltip>
                  <span className={styles['select-title-divider']} aria-hidden="true" />
                  <Tooltip title={t('AIModelSelect.openConfigTooltip')}>
                    <YakitButton
                      size="small"
                      type="text2"
                      aria-label={t('AIModelSelect.manageModels')}
                      icon={<CogOutlined color="currentColor" />}
                      onClick={openModelTab}
                    />
                  </Tooltip>
                  <Tooltip title={t('YakitButton.refresh')}>
                    <YakitButton
                      size="small"
                      type="text2"
                      aria-label={t('YakitButton.refresh')}
                      icon={<RefreshOutlined color="currentColor" />}
                      loading={modelNamesLoading}
                      disabled={!modelListConfig || resetLoading || modelNamesLoading}
                      onClick={onRefreshModels}
                    />
                  </Tooltip>
                </div>
              </div>
              <div className={styles['model-name-content']}>
                <YakitSpin size="small" spinning={modelNamesLoading || resetLoading}>
                  <AIModelEditContentItem
                    options={modelNameOptions}
                    value={selectIntelligentItem?.ModelName || ''}
                    onChange={onSelectModelName}
                    listClassName={styles['model-name-list']}
                    emptyTips={
                      !modelNamesLoading && (
                        <>
                          {t('AIModelSelect.emptyModels')}
                          <YakitButton
                            size="small"
                            type="text"
                            disabled={!modelListConfig || resetLoading || modelNamesLoading}
                            onClick={onRefreshModels}
                          >
                            {t('YakitButton.refresh')}
                          </YakitButton>
                        </>
                      )
                    }
                  />
                </YakitSpin>
              </div>
              {open && (
                <AIReasoningEffortSelect
                  key={selectIntelligentItem?.ModelName}
                  model={selectIntelligentItem}
                  capability={effortCapability}
                  probing={effortProbing}
                  probeResponse={probeResponse}
                  disabled={!selectIntelligentItem || resetLoading || modelNamesLoading}
                  onRefresh={forceRefreshModelEffort}
                  onChange={onUpdateReasoningEffort}
                />
              )}
            </div>
          )}
          open={open}
          setOpen={onSetOpen}
          optionLabelProp="label"
          value="select"
        >
          <YakitSelect.Option
            value="select"
            label={
              <div className={styles['select-option']} title={modelName}>
                {getIconByAI(selectIntelligentItem?.Provider.Type)}
                {!iconOnly && (
                  <>
                    <span className={styles['select-option-text']}>{modelName}</span>
                    {selectIntelligentItem && (
                      <span className={styles['select-option-effort']}>{reasoningEffortLabel}</span>
                    )}
                  </>
                )}
              </div>
            }
          >
            {selectIntelligentItem?.ModelName}
          </YakitSelect.Option>
        </AIChatSelect>
      )}
    </div>
  )
})

export const ModelNameOptionLabel: React.FC<ModelNameOptionLabelProps> = React.memo((props) => {
  const { name, id, model, descriptionId } = props
  const isMemfit = useCreation(() => {
    return isMemfitStart(name)
  }, [name])
  const isFree = useCreation(() => {
    return isFreeEnd(name)
  }, [name])
  return (
    <div id={id} className={styles['option-label-wrapper']}>
      <span className={styles['label']}>{getModelName(name)}</span>
      {isMemfit && <div className={styles['option-icon-wrapper']}>{AIOnlineModelIconMap['aibalance']}</div>}
      <ModelImageInputStatus model={model} descriptionId={descriptionId} />
      {isFree && <AIModelFreeTag />}
    </div>
  )
})

const AIModelEditContentItem: React.FC<AIModelEditContentItemProps> = React.memo((props) => {
  const { options, onChange, value, listClassName = '', emptyTips } = props
  const listId = useId()
  const onSelect = useMemoizedFn((v: string) => {
    onChange(v)
  })
  return (
    <div className={styles['edit-content-item']}>
      <div className={classNames(styles['edit-content-options'], listClassName)} role="listbox">
        {options.map((option, index) => {
          const labelId = `${listId}-model-${index}`
          const statusId = `${listId}-image-input-${index}`
          const showImageStatus = shouldShowModelImageStatus(option.model)
          return (
            <div
              key={option.value}
              className={styles['edit-content-options-item']}
              role="option"
              aria-labelledby={labelId}
              aria-describedby={showImageStatus ? statusId : undefined}
              aria-selected={value === option.value}
              onClick={() => onSelect(option.value)}
            >
              <ModelNameOptionLabel id={labelId} name={option.value} model={option.model} descriptionId={statusId} />
              <span className={styles['edit-content-check']} aria-hidden="true">
                {value === option.value && <CheckOutlined color="currentColor" />}
              </span>
            </div>
          )
        })}
        {!options?.length && !!emptyTips && <div className={styles['edit-content-options-empty']}>{emptyTips}</div>}
      </div>
    </div>
  )
})

export const getIconByAI = (value) => {
  return AIOnlineModelIconMap[value] || <OutlineAtomIconByStatus size="small" />
}
