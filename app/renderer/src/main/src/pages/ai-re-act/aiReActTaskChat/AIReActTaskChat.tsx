import { ExperimentalCodingSetting } from '@/pages/ai-agent/coding/CodingAgentControls'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type {
  AIInputSettingFormProps,
  AIInputSettingPopoverProps,
  AIReActTaskChatLeftSideProps,
  AIReActTaskChatProps,
} from './AIReActTaskChatType'
import styles from './AIReActTaskChat.module.scss'
import { AIChatLeftSide } from '@/pages/ai-agent/chatTemplate/AIAgentChatTemplate'
import { useControllableValue, useCreation, useMemoizedFn } from 'ahooks'
import classNames from 'classnames'
import { ChevrondownButton } from '../aiReActChat/AIReActComponent'
import {
  ArrowsExpandOutlined,
  AdjustmentsOutlined,
  ArrowsCollapseOutlined,
  CogOutlined,
  RotateCcwOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'

import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { AIInputEventHotPatchTypeEnum, AITaskStatus } from '../hooks/grpcApi'
import type { AIInputEvent } from '../hooks/grpcApi'
import { Form } from 'antd'
import useAIAgentStore from '@/pages/ai-agent/useContext/useStore'
import AIModelContextSettings from '@/pages/ai-agent/components/AIModelContextSettings/AIModelContextSettings'
import type { AIModelContextSettingsRef } from '@/pages/ai-agent/components/AIModelContextSettings/type'
import emiter from '@/utils/eventBus/eventBus'
import { YakitResizeBox } from '@/components/yakitUI/YakitResizeBox/YakitResizeBox'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import useAIGlobalConfig from '../hooks/useAIGlobalConfig'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import useAIAgentDispatcher from '@/pages/ai-agent/useContext/useDispatcher'
import has from 'lodash/has'
import { AITaskContent } from '../aiTaskContent/AITaskContent'
import { useCurrentStore } from '../hooks/useCurrentDataBySession'
import useCurrentSessionId from '../hooks/useCurrentSessionId'
import { useStore } from 'zustand'
import { AIAgentSettingDefault } from '@/pages/ai-agent/defaultConstant'
import { isChatSession } from '@/pages/ai-agent/utils/isChatSession'
import { yakitNotify } from '@/utils/notification'
import { openAIBashGuardRulesDrawer } from '@/pages/ai-agent/aiBashGuardRules/openAIBashGuardRulesDrawer'
import { useAIGlobalConfigStore } from '@/store/aiGlobalConfig'

const AIReActTaskChat: React.FC<AIReActTaskChatProps> = React.memo((props) => {
  const { setShowFreeChat, setTimeLine, onTaskTabsChange } = props

  const [leftExpand, setLeftExpand] = useState(true)
  const [expand, setExpand] = useState(false)
  const [hasTabs, setHasTabs] = useState(false)

  const onIsExpand = useMemoizedFn(() => {
    setLeftExpand(expand)
    setShowFreeChat(expand)
    setExpand((v) => !v)
  })

  useEffect(() => {
    setTimeLine(leftExpand)
  }, [leftExpand])

  const onTabsChange = useMemoizedFn((tabsLength: number) => {
    const next = tabsLength > 0
    setHasTabs(next)
    onTaskTabsChange?.(next)
  })

  // 无 tab：任务规划宽度强制为 0（覆盖 secondMinSize 默认 100px）；有 tab：时间线 30% + 规划区
  const firstNodeStyle = useCreation(() => {
    if (!hasTabs) {
      return {
        width: '100%',
        overflow: 'hidden',
        maxWidth: leftExpand ? '' : '30px',
        borderRight: leftExpand ? 'none' : '1px solid var(--Colors-Use-Neutral-Border)',
      }
    }
    return {
      width: leftExpand ? '30%' : undefined,
      overflow: 'hidden',
      maxWidth: leftExpand ? '' : '30px',
      borderRight: leftExpand ? 'none' : '1px solid var(--Colors-Use-Neutral-Border)',
    }
  }, [hasTabs, leftExpand])

  const secondNodeStyle = useCreation(() => {
    if (!hasTabs) {
      return {
        width: 0,
        minWidth: 0,
        maxWidth: 0,
        padding: 0,
        overflow: 'hidden' as const,
        flex: 'none',
      }
    }
    return {
      width: leftExpand ? '100%' : 'calc(100% - 30px)',
      padding: 0,
      overflow: 'auto hidden' as const,
    }
  }, [hasTabs, leftExpand])

  return (
    <div className={styles['ai-re-act-task-chat']}>
      <YakitResizeBox
        firstRatio={hasTabs ? '30%' : '100%'}
        secondRatio={hasTabs ? undefined : '0%'}
        lineDirection="right"
        firstMinSize={leftExpand ? (hasTabs ? 300 : 280) : 30}
        secondMinSize={hasTabs ? 100 : 0}
        lineStyle={{ width: hasTabs && leftExpand ? 4 : 0 }}
        freeze={hasTabs && leftExpand}
        isRecalculateWH={false && hasTabs}
        firstNodeStyle={firstNodeStyle}
        secondNodeStyle={secondNodeStyle}
        firstNode={<AIReActTaskChatLeftSide leftExpand={leftExpand} setLeftExpand={setLeftExpand} />}
        secondNode={
          <AITaskContent
            onTabsChange={onTabsChange}
            tabBarExtraContent={
              <YakitButton
                type="text2"
                icon={expand ? <ArrowsCollapseOutlined /> : <ArrowsExpandOutlined color="currentColor" />}
                onClick={onIsExpand}
              />
            }
          />
        }
      />
    </div>
  )
})

export default AIReActTaskChat

/**
 * 命令执行安全规则（总开关与内置规则开关）的会话同步（热更新 + 页面设置）。
 * autoSync 时让会话跟随全局：任务运行中保持原值，空闲后才同步；因此需要常驻挂载（紧凑布局下弹窗会被卸载）。
 */
export const useCommandRulesSync = (autoSync = false) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const { onSend, setSetting, setSettingForSession, setActiveChat } = useAIAgentDispatcher()
  const sessionId = useCurrentSessionId()
  const store = useCurrentStore()
  const execute = useStore(store, (state) => state.execute)
  const taskRunning = useStore(store, (state) => state.currentChatStatus.status === AITaskStatus.inProgress)
  const sessionLoading = useStore(store, (state) => state.initLoading || state.grpcLoadMoreLoading)
  const { setting, activeChat } = useAIAgentStore()
  const [aiGlobalConfigData] = useAIGlobalConfig()
  const configSavePending = useAIGlobalConfigStore((state) => state.configSavePending)
  const globalRulesDisabled = !!aiGlobalConfigData.aiGlobalConfig.DisableCommandSecurityRules
  const globalBuiltinDisabled = !!aiGlobalConfigData.aiGlobalConfig.DisableBuiltinSyntaxFlowRules

  const onHotConfigChange = useMemoizedFn(
    (
      hotpatchType: AIInputEventHotPatchTypeEnum,
      params: AIInputEvent['Params'],
      target?: { sessionId: string; store: typeof store },
    ) => {
      if (!(target?.store ?? store).getState().execute) return true
      const token = target?.sessionId ?? sessionId
      if (!token) return false
      const info: AIInputEvent = {
        IsConfigHotpatch: true,
        HotpatchType: hotpatchType,
        Params: params,
      }
      // 发送被拒绝时保留会话原配置，避免恢复时与后端缓存不一致。
      if (!onSend({ token, type: 'casual', params: info })) return false
      const currentSessionId = target?.sessionId ?? activeChat?.SessionID
      if (!currentSessionId) return true
      setActiveChat((current) =>
        current && current.SessionID === currentSessionId
          ? { ...current, StartParams: { ...current.StartParams, ...params } }
          : current,
      )
      emiter.emit(
        'sessionData',
        JSON.stringify({ type: 'updateSession', sessionId: currentSessionId, updates: { StartParams: params } }),
      )
      return true
    },
  )

  const sessionNotReady = execute && (sessionLoading || !sessionId || !!activeChat?.isDraftSession)
  const commandRulesDisabled = !aiGlobalConfigData.aiGlobalConfigRef.current || sessionNotReady || configSavePending
  const syncCommandRules = useMemoizedFn(
    (disabled: boolean, builtinDisabled = globalBuiltinDisabled, target = { sessionId, store }) => {
      const next = { DisableCommandSecurityRules: disabled, DisableBuiltinSyntaxFlowRules: builtinDisabled }
      if (!onHotConfigChange(AIInputEventHotPatchTypeEnum.HotPatchType_SyntaxFlowRules, next, target)) {
        yakitNotify('error', t('AIBashGuardRules.sessionSyncFailed'))
        return false
      }
      if (setSettingForSession) {
        setSettingForSession(target.sessionId, (value) => ({ ...value, ...next }))
      } else if (target.sessionId === sessionId) {
        setSetting?.((value) => ({ ...value, ...next }))
      }
      return true
    },
  )

  useEffect(() => {
    if (!autoSync || commandRulesDisabled || taskRunning) return
    const { DisableCommandSecurityRules: current, DisableBuiltinSyntaxFlowRules: currentBuiltin } = setting
    if (
      (current === globalRulesDisabled && currentBuiltin === globalBuiltinDisabled) ||
      (current === undefined && !execute)
    )
      return
    syncCommandRules(globalRulesDisabled)
  }, [
    autoSync,
    commandRulesDisabled,
    taskRunning,
    globalRulesDisabled,
    globalBuiltinDisabled,
    setting.DisableCommandSecurityRules,
    setting.DisableBuiltinSyntaxFlowRules,
    sessionId,
    execute,
  ])

  return { onHotConfigChange, syncCommandRules, commandRulesDisabled, globalRulesDisabled }
}

export const AIInputSettingPopover: React.FC<AIInputSettingPopoverProps> = React.memo((props) => {
  const { children } = props
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])

  const { onSend, setSetting } = useAIAgentDispatcher()

  const sessionId = useCurrentSessionId()
  const store = useCurrentStore()
  const execute = useStore(store, (state) => state.execute)

  const { setting, activeChat } = useAIAgentStore()
  const modelContextRef = useRef<AIModelContextSettingsRef | null>(null)
  const [aiGlobalConfigData, aiGlobalConfigEvent] = useAIGlobalConfig()
  const aiGlobalConfig = aiGlobalConfigData.aiGlobalConfig
  const { onHotConfigChange, syncCommandRules, commandRulesDisabled, globalRulesDisabled } = useCommandRulesSync()
  const globalSingleModelMode = !!aiGlobalConfig.SingleModelMode
  const effectiveSingleModelMode = globalSingleModelMode || !!setting.SingleModelMode
  const singleModelModeLocked = globalSingleModelMode || isChatSession(activeChat) || execute
  const allowUserPrompt = !(setting.DisallowRequireForUserPrompt ?? AIAgentSettingDefault.DisallowRequireForUserPrompt)
  // 同步完成前展示会话实际配置；后端字段是 Disable 语义。这里是总开关，不区分内置/自定义。
  const enableCommandSecurityRules = !(setting.DisableCommandSecurityRules ?? globalRulesDisabled)
  const [visible, setVisible] = useControllableValue<boolean>(props, {
    defaultValue: false,
    valuePropName: 'visible',
    trigger: 'setVisible',
  })
  const [form] = Form.useForm<AIInputSettingFormProps>()
  const commandRulesDraft = useRef<{ enabled: boolean; sessionId: string }>()

  const modelContextOpened = useRef(false)
  const saveModelContext = useMemoizedFn(() => {
    if (!modelContextOpened.current) return
    modelContextOpened.current = false
    modelContextRef.current?.save()
  })
  const bindModelContext = useMemoizedFn((instance: AIModelContextSettingsRef | null) => {
    if (instance) modelContextRef.current = instance
  })

  useLayoutEffect(() => {
    if (visible) modelContextOpened.current = true
    else {
      saveModelContext()
      saveCommandRules()
    }
  }, [visible])

  useEffect(() => {
    if (!visible) return
    form.setFieldValue('SingleModelMode', effectiveSingleModelMode)
    form.setFieldValue('AllowUserPrompt', allowUserPrompt)
  }, [visible, effectiveSingleModelMode, allowUserPrompt])

  useEffect(() => {
    if (!visible) return
    if (commandRulesDraft.current && commandRulesDraft.current.sessionId !== sessionId) {
      yakitNotify('error', t('AIBashGuardRules.sessionSyncFailed'))
      commandRulesDraft.current = undefined
    }
    if (!commandRulesDraft.current) form.setFieldValue('EnableCommandSecurityRules', enableCommandSecurityRules)
  }, [visible, enableCommandSecurityRules, sessionId])

  // 缓存弹窗打开时的文本域初始值，用于关闭时比较是否修改
  const promptSnapshotRef = useRef<{ AIPresetPrompt: string; AIPlanPrompt: string }>({
    AIPresetPrompt: '',
    AIPlanPrompt: '',
  })

  const saveCommandRules = useMemoizedFn(() => {
    const draft = commandRulesDraft.current
    commandRulesDraft.current = undefined
    if (!draft) return
    if (draft.sessionId !== sessionId || (commandRulesDisabled && draft.enabled !== enableCommandSecurityRules)) {
      yakitNotify('error', t('AIBashGuardRules.sessionSyncFailed'))
      form.setFieldValue('EnableCommandSecurityRules', enableCommandSecurityRules)
      return
    }
    if (draft.enabled === enableCommandSecurityRules) return
    const disabled = !draft.enabled
    const builtinDisabled = setting.DisableBuiltinSyntaxFlowRules ?? !!aiGlobalConfig.DisableBuiltinSyntaxFlowRules
    const target = { sessionId, store }
    if (!syncCommandRules(disabled, builtinDisabled, target)) {
      form.setFieldValue('EnableCommandSecurityRules', enableCommandSecurityRules)
      return
    }
    aiGlobalConfigEvent.setAIGlobalConfig({ DisableCommandSecurityRules: disabled }).catch((error) => {
      syncCommandRules(!enableCommandSecurityRules, builtinDisabled, target)
      yakitNotify('error', t('AIBashGuardRules.globalSaveFailed', { error: `${error}` }))
    })
  })

  useEffect(() => () => saveCommandRules(), [])

  const onValuesChange = useMemoizedFn((changedValues: Partial<AIInputSettingFormProps>) => {
    if (has(changedValues, 'AllowUserPrompt')) {
      const disallow = !changedValues.AllowUserPrompt
      if (
        store.getState().execute &&
        sessionId &&
        !onSend({
          token: sessionId,
          type: 'casual',
          params: {
            IsConfigHotpatch: true,
            HotpatchType: AIInputEventHotPatchTypeEnum.HotPatchType_AllowRequireForUserInteract,
            Params: { DisallowRequireForUserPrompt: disallow },
          },
        })
      ) {
        form.setFieldValue('AllowUserPrompt', allowUserPrompt)
      } else {
        setSetting?.((v) => ({ ...v, DisallowRequireForUserPrompt: disallow }))
        if (activeChat?.SessionID) {
          emiter.emit(
            'sessionData',
            JSON.stringify({
              type: 'updateSession',
              sessionId: activeChat.SessionID,
              updates: {
                StartParams: { ...(activeChat.StartParams || {}), DisallowRequireForUserPrompt: disallow },
              },
            }),
          )
        }
      }
    }
    if (has(changedValues, 'SingleModelMode') && !singleModelModeLocked) {
      setSetting?.((v) => ({
        ...v,
        SingleModelMode: !!changedValues.SingleModelMode,
      }))
    }
    if (has(changedValues, 'SyncPerceptionTrigger')) {
      onHotConfigChange(AIInputEventHotPatchTypeEnum.HotPatchType_SyncPerceptionTrigger, {
        SyncPerceptionTrigger: !!changedValues.SyncPerceptionTrigger,
      })
      setSetting?.((v) => ({
        ...v,
        SyncPerceptionTrigger: !!changedValues.SyncPerceptionTrigger,
      }))
    }
    if (has(changedValues, 'EnableCommandSecurityRules')) {
      commandRulesDraft.current =
        changedValues.EnableCommandSecurityRules === undefined
          ? undefined
          : { enabled: changedValues.EnableCommandSecurityRules, sessionId }
    }
  })

  // 打开弹窗时记录当前文本域快照，关闭时若有改动才保存
  const onVisibleChange = useMemoizedFn((v: boolean) => {
    if (v) {
      promptSnapshotRef.current = {
        AIPresetPrompt: aiGlobalConfig.AIPresetPrompt || '',
        AIPlanPrompt: aiGlobalConfig.AIPlanPrompt || '',
      }
      form.setFieldsValue({
        AllowUserPrompt: allowUserPrompt,
        SingleModelMode: effectiveSingleModelMode,
        AIPresetPrompt: aiGlobalConfig.AIPresetPrompt || '',
        AIPlanPrompt: aiGlobalConfig.AIPlanPrompt || '',
      })
    } else {
      saveModelContext()
      saveCommandRules()
      const values = form.getFieldsValue(['AIPresetPrompt', 'AIPlanPrompt'])
      const presetChanged = (values.AIPresetPrompt ?? '') !== promptSnapshotRef.current.AIPresetPrompt
      const planChanged = (values.AIPlanPrompt ?? '') !== promptSnapshotRef.current.AIPlanPrompt
      // 仅在内容有修改时才保存，避免无效请求
      if (presetChanged || planChanged) {
        aiGlobalConfigEvent.setAIGlobalConfig({
          ...(presetChanged ? { AIPresetPrompt: values.AIPresetPrompt ?? '' } : {}),
          ...(planChanged ? { AIPlanPrompt: values.AIPlanPrompt ?? '' } : {}),
        })
      }
    }
    setVisible(v)
  })

  const onReset = useMemoizedFn(() => {
    const defaults = {
      SingleModelMode: singleModelModeLocked ? effectiveSingleModelMode : !!AIAgentSettingDefault.SingleModelMode,
      SyncPerceptionTrigger: !!AIAgentSettingDefault.SyncPerceptionTrigger,
      AIPresetPrompt: '',
      AIPlanPrompt: '',
    }
    form.setFieldsValue(defaults)
    onValuesChange(defaults)
    modelContextRef.current?.reset()
  })

  return (
    <YakitPopover
      open={visible}
      destroyOnHidden
      arrow={false}
      placement="topLeft"
      classNames={{ root: styles['ai-input-setting-popover'] }}
      content={
        <div
          className={styles['ai-input-setting-panel']}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation()
            if (event.key === 'Escape') onVisibleChange(false)
          }}
        >
          <div className={styles['settings-header']}>
            <div className={styles['settings-title']}>
              <AdjustmentsOutlined size={16} color="currentColor" />
              <span>{t('AIReActTaskChatContent.advancedConfiguration')}</span>
            </div>
            <YakitButton
              type="text2"
              size="small"
              className={styles['settings-reset']}
              onMouseDown={(event) => {
                event.preventDefault()
              }}
              onClick={onReset}
            >
              {t('YakitButton.reset')}
              <RotateCcwOutlined size={16} color="currentColor" />
            </YakitButton>
          </div>
          <Form
            form={form}
            layout="vertical"
            onValuesChange={onValuesChange}
            initialValues={{
              AllowUserPrompt: allowUserPrompt,
              SingleModelMode: effectiveSingleModelMode,
              SyncPerceptionTrigger: setting.SyncPerceptionTrigger,
              EnablePlan: setting.EnablePlan,
              EnableCommandSecurityRules: enableCommandSecurityRules,
              AIPresetPrompt: aiGlobalConfig.AIPresetPrompt || '',
              AIPlanPrompt: aiGlobalConfig.AIPlanPrompt || '',
            }}
            className={styles['ai-input-setting-form']}
            onClick={(e) => {
              e.stopPropagation()
            }}
          >
            <div className={styles['settings-options']}>
              <ExperimentalCodingSetting />
              <Form.Item
                label={
                  <div className={styles['setting-label']}>
                    <span>{t('AIReActTaskChatContent.singleModelMode')}</span>
                    <span className={styles['setting-description']}>
                      {globalSingleModelMode
                        ? t('AIReActTaskChatContent.singleModelModeGlobalTip')
                        : singleModelModeLocked
                          ? t('AIReActTaskChatContent.singleModelModeSessionTip')
                          : t('AIReActTaskChatContent.singleModelModeDescription')}
                    </span>
                  </div>
                }
                name="SingleModelMode"
                layout="horizontal"
                valuePropName="checked"
                className={styles['inline-form-item']}
              >
                <YakitSwitch
                  aria-label={t('AIReActTaskChatContent.singleModelMode')}
                  disabled={singleModelModeLocked}
                  wrapperClassName={styles['setting-switch']}
                />
              </Form.Item>
              <Form.Item
                label={
                  <div className={styles['setting-label']}>
                    <span>{t('AIReActTaskChatContent.allowUserPrompt')}</span>
                    <span className={styles['setting-description']}>
                      {t('AIReActTaskChatContent.allowUserPromptTip')}
                    </span>
                  </div>
                }
                name="AllowUserPrompt"
                layout="horizontal"
                valuePropName="checked"
                className={styles['inline-form-item']}
              >
                <YakitSwitch
                  aria-label={t('AIReActTaskChatContent.allowUserPrompt')}
                  disabled={execute && !sessionId}
                  wrapperClassName={styles['setting-switch']}
                />
              </Form.Item>
              <Form.Item
                label={
                  <div className={styles['setting-label']}>
                    <span>{t('AIReActTaskChatContent.syncPerceptionTrigger')}</span>
                    <span className={styles['setting-description']}>
                      {t('AIReActTaskChatContent.syncPerceptionTriggerTip')}
                    </span>
                  </div>
                }
                name="SyncPerceptionTrigger"
                layout="horizontal"
                valuePropName="checked"
                className={styles['inline-form-item']}
              >
                <YakitSwitch
                  aria-label={t('AIReActTaskChatContent.syncPerceptionTrigger')}
                  wrapperClassName={styles['setting-switch']}
                />
              </Form.Item>
            </div>
            <div className={styles['model-context-settings']}>
              <AIModelContextSettings key={sessionId} ref={bindModelContext} source="settings" open={visible} />
            </div>
            <div className={styles['settings-options']}>
              <div className={styles['command-security-setting']}>
                <div className={styles['setting-label']}>
                  <span>{t('AIReActTaskChatContent.enableCommandSecurityRules')}</span>
                  <span className={styles['setting-description']}>
                    {t('AIReActTaskChatContent.enableCommandSecurityRulesTip')}
                  </span>
                  <YakitButton
                    type="text"
                    size="small"
                    icon={<CogOutlined color="currentColor" />}
                    className={styles['rule-management-button']}
                    onClick={openAIBashGuardRulesDrawer}
                  >
                    {t('AIReActTaskChatContent.configureCustomSyntaxFlowRules')}
                  </YakitButton>
                </div>
                <Form.Item name="EnableCommandSecurityRules" valuePropName="checked" noStyle>
                  <YakitSwitch
                    aria-label={t('AIReActTaskChatContent.enableCommandSecurityRules')}
                    wrapperClassName={styles['setting-switch']}
                    disabled={commandRulesDisabled}
                  />
                </Form.Item>
              </div>
            </div>
            <Form.Item
              label={t('AIReActTaskChatContent.globalDirective')}
              name="AIPresetPrompt"
              className={styles['prompt-form-item']}
            >
              <YakitInput.TextArea
                rows={2}
                isShowResize={false}
                placeholder={t('AIReActTaskChatContent.globalDirectiveDefault')}
                maxLength={500}
              />
            </Form.Item>
            <Form.Item
              label={t('AIReActTaskChatContent.planPrompt')}
              name="AIPlanPrompt"
              className={styles['prompt-form-item']}
            >
              <YakitInput.TextArea
                rows={2}
                isShowResize={false}
                placeholder={t('AIReActTaskChatContent.planPromptPlaceholder')}
                maxLength={2000}
              />
            </Form.Item>
          </Form>
        </div>
      }
      onOpenChange={onVisibleChange}
      trigger={'click'}
      afterOpenChange={(open) => {
        if (!open && !modelContextOpened.current) modelContextRef.current = null
      }}
    >
      {children}
    </YakitPopover>
  )
})

export const AIReActTaskChatLeftSide: React.FC<AIReActTaskChatLeftSideProps> = React.memo((props) => {
  const [leftExpand, setLeftExpand] = useControllableValue(props, {
    defaultValue: true,
    valuePropName: 'leftExpand',
    trigger: 'setLeftExpand',
  })

  return (
    <div
      className={classNames(styles['content-left-side'], {
        [styles['content-left-side-hidden']]: !leftExpand,
      })}
    >
      <AIChatLeftSide expand={leftExpand} setExpand={setLeftExpand} />
      <div className={styles['open-wrapper']} onClick={() => setLeftExpand(true)}>
        <ChevrondownButton />
        <div className={styles['text']}>任务列表</div>
      </div>
    </div>
  )
})
