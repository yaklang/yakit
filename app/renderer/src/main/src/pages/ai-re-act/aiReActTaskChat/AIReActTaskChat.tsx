import React, { useEffect, useRef, useState } from 'react'
import type {
  AIInputSettingFormProps,
  AIInputSettingPopoverProps,
  AIManualAdditionPopoverProps,
  AIManualAdditionProps,
  AIReActTaskChatLeftSideProps,
  AIReActTaskChatProps,
} from './AIReActTaskChatType'
import styles from './AIReActTaskChat.module.scss'
import { AIChatLeftSide } from '@/pages/ai-agent/chatTemplate/AIAgentChatTemplate'
import { useControllableValue, useCreation, useMemoizedFn } from 'ahooks'
import classNames from 'classnames'
import { ChevrondownButton } from '../aiReActChat/AIReActComponent'
import { OutlineArrowscollapseIcon, OutlineArrowsexpandIcon, OutlineInformationcircleIcon } from '@/assets/icon/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { type AIChatQSData, AIChatQSDataTypeEnum } from '../hooks/aiRender'
import { type AIInputEvent, AIInputEventHotPatchTypeEnum, AIInputEventSyncTypeEnum } from '../hooks/grpcApi'
import { Form, Tooltip } from 'antd'
import useAIAgentStore from '@/pages/ai-agent/useContext/useStore'
import emiter from '@/utils/eventBus/eventBus'
import { randomString } from '@/utils/randomUtil'
import { YakitResizeBox } from '@/components/yakitUI/YakitResizeBox/YakitResizeBox'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import useAIGlobalConfig from '../hooks/useAIGlobalConfig'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { YakitInputNumber } from '@/components/yakitUI/YakitInputNumber/YakitInputNumber'
import useRuntimeContextSizeLimit from '@/pages/ai-agent/useContext/useRuntimeContextSizeLimit'
import { mergeAISessionUpdates } from '@/pages/ai-agent/historyChat/sessionUpdates'
import { v4 as uuidv4 } from 'uuid'
import moment from 'moment'
import { YakitSwitch } from '@/components/yakitUI/YakitSwitch/YakitSwitch'
import useAIAgentDispatcher from '@/pages/ai-agent/useContext/useDispatcher'
import has from 'lodash/has'
import { AITaskContent } from '../aiTaskContent/AITaskContent'
import { useCurrentMeta, useCurrentStore } from '../hooks/useCurrentDataBySession'
import { useStore } from 'zustand'
import useCurrentSessionId from '../hooks/useCurrentSessionId'
import { ModelContextSettings } from './ModelContextSettings'
import { globalSessionEngine } from '../hooks/ChatMultiSessionController'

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
                icon={expand ? <OutlineArrowscollapseIcon /> : <OutlineArrowsexpandIcon />}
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

export const AIManualAdditionPopover: React.FC<AIManualAdditionPopoverProps> = React.memo((props) => {
  const { children, chatType } = props
  const [manualAdditionVisible, setManualAdditionVisible] = useControllableValue<boolean>(props, {
    defaultValue: false,
    valuePropName: 'visible',
    trigger: 'setVisible',
  })

  return (
    <YakitPopover
      visible={manualAdditionVisible}
      content={<AIManualAddition chatType={chatType} onCancel={() => setManualAdditionVisible(false)} />}
      onVisibleChange={setManualAdditionVisible}
      trigger={'click'}
    >
      {children}
    </YakitPopover>
  )
})

export const AIInputSettingPopover: React.FC<AIInputSettingPopoverProps> = React.memo((props) => {
  const { children } = props
  const { t } = useI18nNamespaces(['aiAgent'])

  const { onSend, setSetting, setActiveChat } = useAIAgentDispatcher()

  const sessionId = useCurrentSessionId()
  const store = useCurrentStore()

  const { setting, activeChat } = useAIAgentStore()
  const runtimeContextSizeLimit = useRuntimeContextSizeLimit()
  const [aiGlobalConfigData, aiGlobalConfigEvent] = useAIGlobalConfig()
  const aiGlobalConfig = aiGlobalConfigData.aiGlobalConfig
  const primaryModel = aiGlobalConfig.IntelligentModels?.[0]
  const effectiveSingleModel = !!aiGlobalConfig.SingleModelMode || !!setting.SingleModelMode
  const singleModelLocked = !!aiGlobalConfig.SingleModelMode || !!activeChat?.SessionID || store.getState().execute

  const [visible, setVisible] = useControllableValue<boolean>(props, {
    defaultValue: false,
    valuePropName: 'visible',
    trigger: 'setVisible',
  })
  const [form] = Form.useForm<AIInputSettingFormProps>()

  useEffect(() => {
    if (visible)
      form.setFieldsValue({ RuntimeContextSizeLimit: runtimeContextSizeLimit, SingleModelMode: effectiveSingleModel })
  }, [visible, sessionId, runtimeContextSizeLimit, effectiveSingleModel, form])

  // 缓存弹窗打开时的文本域初始值，用于关闭时比较是否修改
  const promptSnapshotRef = useRef<{ AIPresetPrompt: string; AIPlanPrompt: string }>({
    AIPresetPrompt: '',
    AIPlanPrompt: '',
  })

  const onHotConfigChange = useMemoizedFn(
    (hotpatchType: AIInputEventHotPatchTypeEnum, params: AIInputEvent['Params']) => {
      if (!store.getState().execute || !sessionId) return
      if (activeChat?.SessionID && activeChat.SessionID !== sessionId) return
      const info: AIInputEvent = {
        IsConfigHotpatch: true,
        HotpatchType: hotpatchType,
        Params: params,
      }
      // 返回值表示客户端接受发送，不代表引擎已回执或已完成上下文压缩。
      if (!onSend({ token: sessionId, type: 'casual', params: info })) return
      if (activeChat?.SessionID) {
        setActiveChat((current) =>
          current?.SessionID === sessionId ? mergeAISessionUpdates(current, { StartParams: params }) : current,
        )
        emiter.emit(
          'sessionData',
          JSON.stringify({ type: 'updateSession', sessionId, updates: { StartParams: params } }),
        )
      }
    },
  )
  const onValuesChange = useMemoizedFn((changedValues: AIInputSettingFormProps) => {
    if (has(changedValues, 'SingleModelMode') && !singleModelLocked)
      setSetting?.((v) => ({ ...v, SingleModelMode: !!changedValues.SingleModelMode }))
    const limit = changedValues.RuntimeContextSizeLimit
    if (limit && limit >= 60 && Number.isSafeInteger(limit) && Number.isSafeInteger(limit * 1024)) {
      onHotConfigChange(AIInputEventHotPatchTypeEnum.HotPatchType_RuntimeContextSizeLimit, {
        RuntimeContextSizeLimit: limit * 1024,
      })
      setSetting?.((v) => ({ ...v, RuntimeContextSizeLimit: limit }))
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
  })

  // 打开弹窗时记录当前文本域快照，关闭时若有改动才保存
  const onVisibleChange = useMemoizedFn((v: boolean) => {
    if (v) {
      promptSnapshotRef.current = {
        AIPresetPrompt: aiGlobalConfig.AIPresetPrompt || '',
        AIPlanPrompt: aiGlobalConfig.AIPlanPrompt || '',
      }
      form.setFieldsValue({
        RuntimeContextSizeLimit: runtimeContextSizeLimit,
        SingleModelMode: effectiveSingleModel,
        AIPresetPrompt: aiGlobalConfig.AIPresetPrompt || '',
        AIPlanPrompt: aiGlobalConfig.AIPlanPrompt || '',
      })
    } else {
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

  return (
    <YakitPopover
      visible={visible}
      content={
        <Form
          form={form}
          labelCol={{ span: 10 }}
          wrapperCol={{ span: 14 }}
          onValuesChange={onValuesChange}
          initialValues={{
            SingleModelMode: effectiveSingleModel,
            RuntimeContextSizeLimit: runtimeContextSizeLimit,
            SyncPerceptionTrigger: setting.SyncPerceptionTrigger,
            EnablePlan: setting.EnablePlan,
            AIPresetPrompt: aiGlobalConfig.AIPresetPrompt || '',
            AIPlanPrompt: aiGlobalConfig.AIPlanPrompt || '',
          }}
          className={styles['ai-input-setting-form']}
          onClick={(e) => {
            e.stopPropagation()
          }}
        >
          <Form.Item
            name="SingleModelMode"
            valuePropName="checked"
            label={t('BatchModel.singleMode')}
            extra={t('BatchModel.singleHelp')}
          >
            <YakitSwitch disabled={singleModelLocked} />
          </Form.Item>
          <Form.Item
            label={
              <>
                同步意图识别
                <Tooltip overlayClassName={styles['form-info-icon-tooltip']} title={'开启后回答精度更高，但速度会变慢'}>
                  <OutlineInformationcircleIcon className={styles['info-icon']} />
                </Tooltip>
              </>
            }
            name="SyncPerceptionTrigger"
            valuePropName="checked"
          >
            <YakitSwitch />
          </Form.Item>
          <Form.Item
            label={
              <>
                {t('AIChatSetting.runtimeContextSize')}
                <Tooltip title={t('AIChatSetting.runtimeContextSizeHotpatchHelp')}>
                  <OutlineInformationcircleIcon className={styles['info-icon']} />
                </Tooltip>
              </>
            }
            name="RuntimeContextSizeLimit"
          >
            <YakitInputNumber
              key={activeChat?.SessionID || 'new-session'}
              min={60}
              max={Math.floor(Number.MAX_SAFE_INTEGER / 1024)}
              precision={0}
              addonAfter="KB"
            />
          </Form.Item>
          {visible &&
            primaryModel?.ContextOwnerId &&
            (!activeChat?.SessionID || activeChat.SessionID === sessionId) && (
              <ModelContextSettings
                key={[sessionId, primaryModel.ContextOwnerId, primaryModel.ModelName].join('/')}
                model={primaryModel}
                sessionId={sessionId}
              />
            )}
          <Form.Item label={t('AIReActTaskChatContent.globalDirective')} name="AIPresetPrompt">
            <YakitInput.TextArea
              rows={2}
              isShowResize={false}
              placeholder={t('AIReActTaskChatContent.globalDirectiveDefault')}
              maxLength={500}
            />
          </Form.Item>
          <Form.Item label={t('AIReActTaskChatContent.planPrompt')} name="AIPlanPrompt">
            <YakitInput.TextArea
              rows={2}
              isShowResize={false}
              placeholder={t('AIReActTaskChatContent.planPromptPlaceholder')}
              maxLength={2000}
            />
          </Form.Item>
        </Form>
      }
      onVisibleChange={onVisibleChange}
      trigger={'click'}
      destroyTooltipOnHide={true}
    >
      {children}
    </YakitPopover>
  )
})

const AIManualAddition: React.FC<AIManualAdditionProps> = React.memo((props) => {
  const { chatType, onCancel } = props

  const { onSend } = useAIAgentDispatcher()

  const sessionId = useCurrentSessionId()
  const meta = useCurrentMeta()
  const store = useCurrentStore()
  const execute = useStore(store, (state) => state.execute)
  const syncIDUpdate = useStore(store, (state) => state.syncIDUpdate)

  const [prompt, setPrompt] = useState<string>()

  const syncIdOfAddToContext = useRef<string>('')

  useEffect(() => {
    if (syncIdOfAddToContext.current && !meta.syncIDMap?.get(syncIdOfAddToContext.current)) {
      onReset()
    }
  }, [syncIDUpdate])

  useEffect(() => {
    if (execute) return
    onReset()
  }, [execute])

  const onReset = useMemoizedFn(() => {
    onCancel()
    setPrompt('')
    if (syncIdOfAddToContext.current) syncIdOfAddToContext.current = ''
  })

  const onAddToContext = useMemoizedFn(() => {
    if (!prompt?.trim()) return
    syncIdOfAddToContext.current = randomString(8)
    const info: AIInputEvent = {
      IsSyncMessage: true,
      SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_USER_INTERVENTION,
      SyncJsonInput: JSON.stringify({ content: prompt }),

      SyncID: randomString(8),
    }
    onSend({ token: sessionId, type: 'task', params: info })
    onAddToList()
  })
  const onAddToList = useMemoizedFn(() => {
    const chatData: AIChatQSData = {
      id: uuidv4(),
      chatType,
      type: AIChatQSDataTypeEnum.USER_MANUAL_INTERVENTION,
      Timestamp: moment().unix(),
      data: { type: '加入上下文', content: prompt || '' },
      AIService: '',
      AIModelName: '',
    }
    globalSessionEngine.pushDataToSession(sessionId, chatData)
  })

  const addAndToContextLoading = useCreation(() => {
    return !!syncIdOfAddToContext.current && !!meta.syncIDMap?.get(syncIdOfAddToContext.current)
  }, [syncIDUpdate])
  return (
    <div className={styles['ai-manual-addition']} onClick={(e) => e.stopPropagation()}>
      <div className={styles['ai-manual-addition-heard']}>人工介入</div>
      <YakitInput.TextArea
        rows={5}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        isShowResize={false}
        placeholder="输入补充内容会加入上下文影响任务执行"
        maxLength={500}
        showCount
      />
      <div className={styles['ai-manual-addition-footer']}>
        <YakitButton onClick={onAddToContext} loading={addAndToContextLoading}>
          加入上下文
        </YakitButton>
      </div>
    </div>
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
