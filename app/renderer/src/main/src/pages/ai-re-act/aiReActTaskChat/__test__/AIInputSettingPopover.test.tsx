import type React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import emiter from '@/utils/eventBus/eventBus'
import { AIInputEventHotPatchTypeEnum } from '../../hooks/grpcApi'
import type { AIModelContextSource } from '../../hooks/aiRender'
import { useRefreshModelContext } from '@/pages/ai-agent/useContext/useRefreshModelContext'
import { yakitNotify } from '@/utils/notification'

const mocks = vi.hoisted(() => ({
  setting: { SingleModelMode: false, SyncPerceptionTrigger: false, EnablePlan: false } as Record<string, unknown>,
  activeChat: undefined as
    | { SessionID?: string; isDraftSession?: boolean; StartParams?: Record<string, unknown> }
    | undefined,
  globalSingleModelMode: false,
  globalPresetPrompt: '',
  globalPlanPrompt: '',
  globalCommandSecurityDisabled: false,
  globalBuiltinDisabled: false,
  configSavePending: false,
  setAIGlobalConfig: vi.fn(),
  sessionId: 'session-id',
  setSetting: vi.fn(),
  setSettingForSession: vi.fn(),
  setActiveChat: vi.fn(),
  onSend: vi.fn(),
  emit: vi.fn(),
  modelContext: {
    enabled: false,
    thresholdTokens: 500000,
    editorThresholdTokens: 500000,
    minimumThresholdTokens: 100000,
    editorDisableAutoAdjust: false,
    waitingForContext: false,

    loading: false,

    retry: vi.fn(),
    save: vi.fn(),
  },
}))

const createSessionStore = () =>
  createStore(() => ({
    execute: false,
    initLoading: false,
    grpcLoadMoreLoading: false,
    currentChatStatus: { status: 'idle' },
    updateStateCount: vi.fn(),
  }))
let sessionStore = createSessionStore()

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

vi.mock('@/pages/ai-agent/useContext/useStore', () => ({
  default: () => ({ setting: mocks.setting, activeChat: mocks.activeChat }),
}))

vi.mock('@/pages/ai-agent/useContext/useAIModelContext', () => {
  const useMockModelContext = (source: AIModelContextSource, open?: boolean) => {
    useRefreshModelContext(source, open)
    return mocks.modelContext
  }
  return { default: useMockModelContext }
})
vi.mock('@/pages/ai-agent/grpc', () => ({ grpcGetAIModelContext: vi.fn() }))
vi.mock('@/store/aiGlobalConfig', () => ({
  useAIGlobalConfigStore: Object.assign((select: (state: { configSavePending: boolean }) => unknown) => select(mocks), {
    getState: () => ({ persistedAiGlobalConfig: { IntelligentModels: [] }, configSavePending: false }),
  }),
}))
const rawData = { modelContext: { status: 'idle', generation: 0 } }
const sessionMeta = { lifecycle: { current: true, closing: false } }

vi.mock('@/pages/ai-agent/useContext/useDispatcher', () => ({
  default: () => ({
    setSetting: mocks.setSetting,
    setSettingForSession: mocks.setSettingForSession,
    setActiveChat: mocks.setActiveChat,
    onSend: mocks.onSend,
  }),
}))

vi.mock('../../hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => sessionStore,
  useCurrentRawData: () => rawData,
  useCurrentMeta: () => sessionMeta,
}))

vi.mock('../../hooks/useCurrentSessionId', () => ({ default: () => mocks.sessionId }))

vi.mock('../../hooks/useAIGlobalConfig', () => ({
  default: () => [
    {
      aiGlobalConfig: {
        SingleModelMode: mocks.globalSingleModelMode,
        AIPresetPrompt: mocks.globalPresetPrompt,
        AIPlanPrompt: mocks.globalPlanPrompt,
        DisableCommandSecurityRules: mocks.globalCommandSecurityDisabled,
        DisableBuiltinSyntaxFlowRules: mocks.globalBuiltinDisabled,
      },
      aiGlobalConfigRef: { current: {} },
      queryLoading: false,
      updateLoading: false,
    },
    { setAIGlobalConfig: mocks.setAIGlobalConfig },
  ],
}))

vi.mock('@/components/yakitUI/YakitPopover/YakitPopover', () => ({
  YakitPopover: ({
    children,
    content,
    onOpenChange,
    arrow,
    open,
    destroyOnHidden,
  }: {
    children?: React.ReactNode
    content?: React.ReactNode
    onOpenChange?: (open: boolean) => void
    arrow?: boolean
    open?: boolean
    destroyOnHidden?: boolean
  }) => (
    <div data-testid="settings-popover" data-arrow={String(arrow)} data-destroy-on-hidden={String(destroyOnHidden)}>
      {children}
      {(open || !destroyOnHidden) && content}
      <button type="button" onClick={() => onOpenChange?.(true)}>
        打开设置
      </button>
      <button type="button" onClick={() => onOpenChange?.(false)}>
        关闭设置
      </button>
    </div>
  ),
}))

vi.mock('@/components/yakitUI/YakitSwitch/YakitSwitch', () => ({
  YakitSwitch: ({
    checked,
    disabled,
    onChange,
    id,
    'aria-label': ariaLabel,
  }: {
    checked?: boolean
    disabled?: boolean
    onChange?: (v: boolean) => void
    id?: string
    'aria-label'?: string
  }) => (
    <input
      type="checkbox"
      role="switch"
      id={id}
      aria-label={ariaLabel}
      checked={!!checked}
      disabled={disabled}
      onChange={(event) => onChange?.(event.target.checked)}
    />
  ),
}))

vi.mock('@/components/yakitUI/YakitInput/YakitInput', () => ({
  YakitInput: Object.assign(
    ({ suffix, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { suffix?: React.ReactNode }) => (
      <div>
        <input {...props} />
        {suffix}
      </div>
    ),
    {
      TextArea: ({
        isShowResize: _isShowResize,
        ...props
      }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
        isShowResize?: boolean
      }) => <textarea {...props} />,
    },
  ),
}))

vi.mock('@/components/yakitUI/YakitResizeBox/YakitResizeBox', () => ({ YakitResizeBox: () => null }))
vi.mock('@/pages/ai-agent/chatTemplate/AIAgentChatTemplate', () => ({ AIChatLeftSide: () => null }))
vi.mock('../../aiTaskContent/AITaskContent', () => ({ AITaskContent: () => null }))
vi.mock('../../aiReActChat/AIReActComponent', () => ({ ChevrondownButton: () => null }))
vi.mock('@/utils/eventBus/eventBus', () => ({ default: { emit: mocks.emit } }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

const { AIInputSettingPopover, useCommandRulesSync } = await import('../AIReActTaskChat')

const CommandRulesSyncHost = () => {
  useCommandRulesSync(true)
  return null
}

describe('AIInputSettingPopover', () => {
  beforeEach(() => {
    mocks.modelContext.enabled = false
    mocks.modelContext.save.mockReset()
    mocks.modelContext.editorThresholdTokens = 500000
    mocks.modelContext.editorDisableAutoAdjust = false
    mocks.setting = { SingleModelMode: false, SyncPerceptionTrigger: false, EnablePlan: false }
    mocks.activeChat = undefined
    mocks.globalSingleModelMode = false
    mocks.globalPresetPrompt = ''
    mocks.globalPlanPrompt = ''
    mocks.globalCommandSecurityDisabled = false
    mocks.globalBuiltinDisabled = false
    mocks.configSavePending = false
    mocks.setAIGlobalConfig.mockReset().mockResolvedValue(undefined)
    mocks.sessionId = 'session-id'
    mocks.setSetting.mockReset()
    mocks.setSettingForSession.mockReset().mockImplementation((targetSessionId, update) => {
      if (targetSessionId === mocks.sessionId) mocks.setSetting(update)
    })
    mocks.setActiveChat.mockReset()
    mocks.setActiveChat.mockImplementation((update) => {
      mocks.activeChat = update(mocks.activeChat)
    })
    mocks.onSend.mockReset().mockReturnValue(true)
    mocks.emit.mockClear()
    vi.mocked(yakitNotify).mockClear()
    sessionStore = createSessionStore()
  })

  it('打开刷新，阈值与自动调整在整个弹窗关闭后合并提交', () => {
    mocks.modelContext.enabled = true
    render(<AIInputSettingPopover />)
    fireEvent.click(screen.getByRole('button', { name: '打开设置' }))
    expect(rawData.modelContext.status).toBe('unbound')
    const input = screen.getByRole('spinbutton', { name: 'AIContextUsage.threshold' })
    fireEvent.change(input, { target: { value: '600' } })
    fireEvent.blur(input)
    fireEvent.click(screen.getByRole('switch', { name: 'AIContextUsage.autoAdjust' }))
    expect(mocks.modelContext.save).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '关闭设置' }))
    expect(mocks.modelContext.save).toHaveBeenCalledExactlyOnceWith({
      threshold_tokens: 600000,
      disable_auto_adjust: true,
    })
  })

  it('高级配置面板显示标题和内联说明，弹窗不显示箭头', () => {
    render(<AIInputSettingPopover visible />)

    expect(screen.getByText('AIReActTaskChatContent.advancedConfiguration')).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: /CodingAgent|codingAgent/ })).toBeNull()
    expect(screen.getByTestId('settings-popover')).toHaveAttribute('data-arrow', 'false')
    expect(screen.getByRole('button', { name: 'YakitButton.reset' })).toBeInTheDocument()
    for (const description of [
      'AIReActTaskChatContent.singleModelModeDescription',
      'AIReActTaskChatContent.syncPerceptionTriggerTip',
    ]) {
      expect(screen.getByText(description)).toBeVisible()
    }
  })

  it('欢迎页草稿重置开关与 token 阈值草稿，保留其他设置', () => {
    mocks.activeChat = { SessionID: 'draft-id', isDraftSession: true }
    mocks.setting = {
      SingleModelMode: true,
      SyncPerceptionTrigger: true,
      EnablePlan: true,
    }
    mocks.setSetting.mockImplementation((update) => {
      mocks.setting = update(mocks.setting)
    })
    render(<AIInputSettingPopover visible />)

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.reset' }))

    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.singleModelMode' })).not.toBeChecked()
    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.syncPerceptionTrigger' })).not.toBeChecked()
    expect(screen.getByRole('spinbutton', { name: 'AIContextUsage.threshold' })).toHaveValue('500')
    expect(mocks.setting).toEqual({
      SingleModelMode: false,
      SyncPerceptionTrigger: false,
      EnablePlan: true,
    })
    expect(mocks.setSetting).toHaveBeenCalledTimes(2)
    expect(mocks.onSend).not.toHaveBeenCalled()
  })

  it.each(['global', 'session'] as const)('%s 锁定单模型时重置不会修改单模型设置', (lock) => {
    mocks.globalSingleModelMode = lock === 'global'
    mocks.setting.SingleModelMode = lock === 'session'
    if (lock === 'session') mocks.activeChat = { SessionID: 'session-id', isDraftSession: false }
    mocks.setSetting.mockImplementation((update) => {
      mocks.setting = update(mocks.setting)
    })
    render(<AIInputSettingPopover visible />)

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.reset' }))

    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.singleModelMode' })).toBeChecked()
    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.singleModelMode' })).toBeDisabled()
    expect(mocks.setting.SingleModelMode).toBe(lock === 'session')
    expect(mocks.setSetting).toHaveBeenCalledTimes(1)
  })

  it('运行中重置 token 草稿并立即关闭同步意图识别', () => {
    mocks.setting.SingleModelMode = true
    mocks.activeChat = {
      SessionID: 'session-id',
      StartParams: { SyncPerceptionTrigger: true, EnablePlan: true },
    }
    sessionStore.setState({ execute: true })
    render(<AIInputSettingPopover visible />)

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.reset' }))

    expect(mocks.onSend).toHaveBeenCalledTimes(1)
    for (const [HotpatchType, Params] of [['SyncPerceptionTrigger', { SyncPerceptionTrigger: false }]]) {
      expect(mocks.onSend).toHaveBeenCalledWith({
        token: 'session-id',
        type: 'casual',
        params: { IsConfigHotpatch: true, HotpatchType, Params },
      })
    }
    expect(mocks.activeChat?.StartParams).toEqual({
      SyncPerceptionTrigger: false,
      EnablePlan: true,
    })
    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.singleModelMode' })).toBeChecked()
    expect(mocks.setSetting).toHaveBeenCalledTimes(1)
  })

  it.each([
    { name: '全局禁用、运行中会话启用', globalDisabled: true, sessionDisabled: false },
    { name: '全局启用、运行中会话禁用', globalDisabled: false, sessionDisabled: true },
  ])('运行中重置并关闭弹窗不覆盖命令执行安全规则（$name）', ({ globalDisabled, sessionDisabled }) => {
    mocks.globalCommandSecurityDisabled = globalDisabled
    mocks.setting = {
      SingleModelMode: true,
      SyncPerceptionTrigger: true,
      DisableCommandSecurityRules: sessionDisabled,
      DisableBuiltinSyntaxFlowRules: false,
    }
    mocks.activeChat = {
      SessionID: 'session-id',
      StartParams: {
        SyncPerceptionTrigger: true,
        DisableCommandSecurityRules: sessionDisabled,
        DisableBuiltinSyntaxFlowRules: false,
      },
    }
    mocks.setSetting.mockImplementation((update) => {
      mocks.setting = update(mocks.setting)
    })
    sessionStore.setState({ execute: true, currentChatStatus: { status: 'processing' } })
    render(<AIInputSettingPopover />)

    fireEvent.click(screen.getByText('打开设置'))
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.reset' }))
    fireEvent.click(screen.getByText('关闭设置'))

    const hotpatchTypes = mocks.onSend.mock.calls.map((call) => call[0].params.HotpatchType)
    expect(hotpatchTypes).not.toContain(AIInputEventHotPatchTypeEnum.HotPatchType_SyntaxFlowRules)
    expect(mocks.setAIGlobalConfig).not.toHaveBeenCalled()
    expect(mocks.setting.DisableCommandSecurityRules).toBe(sessionDisabled)
    expect(mocks.activeChat?.StartParams?.DisableCommandSecurityRules).toBe(sessionDisabled)
  })

  it('重置清空全局提示词，直到关闭弹窗才保存', () => {
    mocks.globalPresetPrompt = '已有全局指令'
    mocks.globalPlanPrompt = '已有 Plan 提示词'
    render(<AIInputSettingPopover visible />)
    fireEvent.click(screen.getByText('打开设置'))

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.reset' }))

    expect(screen.getByLabelText('AIReActTaskChatContent.globalDirective')).toHaveValue('')
    expect(screen.getByLabelText('AIReActTaskChatContent.planPrompt')).toHaveValue('')
    expect(mocks.setAIGlobalConfig).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('关闭设置'))
    expect(mocks.setAIGlobalConfig).toHaveBeenCalledExactlyOnceWith({ AIPresetPrompt: '', AIPlanPrompt: '' })
  })

  it('提示词未编辑时关闭弹窗不保存全局配置', () => {
    mocks.globalPresetPrompt = '已有全局指令'
    mocks.globalPlanPrompt = '已有 Plan 提示词'
    render(<AIInputSettingPopover visible />)

    fireEvent.click(screen.getByText('打开设置'))
    fireEvent.click(screen.getByText('关闭设置'))

    expect(mocks.setAIGlobalConfig).not.toHaveBeenCalled()
  })

  it('欢迎页草稿可开启会话级单模型模式且不发送 Hotpatch', () => {
    mocks.activeChat = { SessionID: 'draft-id', isDraftSession: true }
    render(
      <AIInputSettingPopover visible>
        <button type="button">设置</button>
      </AIInputSettingPopover>,
    )

    const singleModelSwitch = screen.getByRole('switch', { name: 'AIReActTaskChatContent.singleModelMode' })
    expect(singleModelSwitch).not.toBeDisabled()
    fireEvent.click(singleModelSwitch)

    expect(mocks.setSetting).toHaveBeenCalledTimes(1)
    const updater = mocks.setSetting.mock.calls[0][0]
    expect(updater(mocks.setting)).toMatchObject({ SingleModelMode: true })
    expect(mocks.onSend).not.toHaveBeenCalled()
  })

  it('全局开启时强制显示开启并禁用会话开关', () => {
    mocks.globalSingleModelMode = true
    render(<AIInputSettingPopover visible />)

    expect(screen.getByText('AIReActTaskChatContent.singleModelMode')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.singleModelMode' })).toBeChecked()
    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.singleModelMode' })).toBeDisabled()
  })

  it.each([false, undefined])('已有会话禁用单模型开关（isDraftSession=%s）', (isDraftSession) => {
    mocks.activeChat = { SessionID: 'existing-session', isDraftSession }
    render(<AIInputSettingPopover visible />)

    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.singleModelMode' })).toBeDisabled()
  })

  it('运行中切换同步意图识别，会话更新只携带本次变更字段', () => {
    mocks.activeChat = { SessionID: 'existing-session', StartParams: {} }
    sessionStore.setState({ execute: true })
    render(<AIInputSettingPopover visible />)

    fireEvent.click(screen.getByRole('switch', { name: 'AIReActTaskChatContent.syncPerceptionTrigger' }))

    expect(mocks.onSend).toHaveBeenCalledTimes(1)
    expect(mocks.onSend).toHaveBeenLastCalledWith({
      token: 'session-id',
      type: 'casual',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: 'SyncPerceptionTrigger',
        Params: { SyncPerceptionTrigger: true },
      },
    })
    expect(emiter.emit).toHaveBeenCalledTimes(1)
    expect(emiter.emit).toHaveBeenLastCalledWith(
      'sessionData',
      JSON.stringify({
        type: 'updateSession',
        sessionId: 'existing-session',
        updates: { StartParams: { SyncPerceptionTrigger: true } },
      }),
    )
  })

  it('同步意图识别热更新被拒绝时不记录会话参数', () => {
    mocks.activeChat = { SessionID: 'session-id', StartParams: { SyncPerceptionTrigger: false } }
    sessionStore.setState({ execute: true })
    mocks.onSend.mockReturnValue(false)
    render(<AIInputSettingPopover visible />)

    fireEvent.click(screen.getByRole('switch', { name: 'AIReActTaskChatContent.syncPerceptionTrigger' }))

    expect(mocks.onSend).toHaveBeenCalledTimes(1)
    expect(mocks.setActiveChat).not.toHaveBeenCalled()
    expect(emiter.emit).not.toHaveBeenCalled()
    expect(mocks.activeChat?.StartParams?.SyncPerceptionTrigger).toBe(false)
  })

  it('查询未就绪时仍使用 token 设置，外部关闭提交一次并销毁', () => {
    mocks.modelContext.enabled = false
    const view = render(<AIInputSettingPopover visible />)
    const input = screen.getByRole('spinbutton', { name: 'AIContextUsage.threshold' })
    expect(screen.getByTestId('settings-popover')).toHaveAttribute('data-destroy-on-hidden', 'true')
    fireEvent.change(input, { target: { value: '650' } })
    expect(mocks.modelContext.save).not.toHaveBeenCalled()
    view.rerender(<AIInputSettingPopover visible={false} />)
    expect(mocks.modelContext.save).toHaveBeenCalledExactlyOnceWith({ threshold_tokens: 650000 })
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    view.rerender(<AIInputSettingPopover visible={false} />)
    expect(mocks.modelContext.save).toHaveBeenCalledTimes(1)
    mocks.modelContext.editorThresholdTokens = 650000
    view.rerender(<AIInputSettingPopover visible />)
    expect(screen.getByRole('spinbutton', { name: 'AIContextUsage.threshold' })).toHaveValue('650')
  })

  it('token 草稿和同步意图识别分别通过会话设置与热更新保存', () => {
    mocks.activeChat = { SessionID: 'session-id', StartParams: { SyncPerceptionTrigger: false } }
    sessionStore.setState({ execute: true })
    render(<AIInputSettingPopover visible />)
    fireEvent.change(screen.getByRole('spinbutton', { name: 'AIContextUsage.threshold' }), {
      target: { value: '600' },
    })
    fireEvent.click(screen.getByRole('switch', { name: 'AIReActTaskChatContent.syncPerceptionTrigger' }))
    expect(mocks.onSend).toHaveBeenCalledTimes(1)
    expect(mocks.onSend).toHaveBeenLastCalledWith({
      token: 'session-id',
      type: 'casual',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: 'SyncPerceptionTrigger',
        Params: { SyncPerceptionTrigger: true },
      },
    })
    expect(mocks.modelContext.save).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '关闭设置' }))
    expect(mocks.modelContext.save).toHaveBeenCalledExactlyOnceWith({ threshold_tokens: 600000 })
  })

  it('聊天齿轮显示已禁用的追问设置，开启后发送 false 而不是反转语义', () => {
    mocks.setting.DisallowRequireForUserPrompt = true
    render(<AIInputSettingPopover visible />)
    const control = screen.getByRole('switch', { name: 'AIReActTaskChatContent.allowUserPrompt' })
    expect(control).not.toBeChecked()
    fireEvent.click(control)
    expect(mocks.setSetting.mock.calls[0][0](mocks.setting)).toMatchObject({
      DisallowRequireForUserPrompt: false,
    })
    expect(mocks.onSend).not.toHaveBeenCalled()
  })

  it('追问热更新被拒绝时恢复开关且不保存会话参数', () => {
    mocks.setting.DisallowRequireForUserPrompt = false
    mocks.activeChat = { SessionID: 'session-id', StartParams: { DisallowRequireForUserPrompt: false } }
    mocks.setSetting.mockImplementation((update) => {
      mocks.setting = update(mocks.setting)
    })
    sessionStore.setState({ execute: true })
    mocks.onSend.mockReturnValue(false)
    render(<AIInputSettingPopover visible />)
    const control = screen.getByRole('switch', { name: 'AIReActTaskChatContent.allowUserPrompt' })
    expect(control).toBeChecked()
    fireEvent.click(control)
    expect(mocks.onSend).toHaveBeenCalledTimes(1)
    expect(mocks.setSetting).not.toHaveBeenCalled()
    expect(emiter.emit).not.toHaveBeenCalled()
    expect(mocks.setting.DisallowRequireForUserPrompt).toBe(false)
    expect(control).toBeChecked()
    fireEvent.click(control)
    expect(mocks.onSend).toHaveBeenCalledTimes(2)
    expect(mocks.onSend).toHaveBeenLastCalledWith({
      token: 'session-id',
      type: 'casual',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: AIInputEventHotPatchTypeEnum.HotPatchType_AllowRequireForUserInteract,
        Params: { DisallowRequireForUserPrompt: true },
      },
    })
    expect(mocks.setSetting).not.toHaveBeenCalled()
    expect(control).toBeChecked()
  })

  it('已连接会话启用与禁用都发送热更新，并同步恢复时使用的启动参数', () => {
    mocks.setting.DisallowRequireForUserPrompt = true
    mocks.activeChat = { SessionID: 'session-id', StartParams: { ReviewPolicy: 'manual' } }
    sessionStore.setState({ execute: true })
    render(<AIInputSettingPopover visible />)
    const control = screen.getByRole('switch', { name: 'AIReActTaskChatContent.allowUserPrompt' })
    for (const disallow of [false, true]) {
      fireEvent.click(control)
      expect(mocks.onSend).toHaveBeenLastCalledWith({
        token: 'session-id',
        type: 'casual',
        params: {
          IsConfigHotpatch: true,
          HotpatchType: AIInputEventHotPatchTypeEnum.HotPatchType_AllowRequireForUserInteract,
          Params: { DisallowRequireForUserPrompt: disallow },
        },
      })
      const [event, payload] = mocks.emit.mock.calls.at(-1)!
      expect(event).toBe('sessionData')
      expect(JSON.parse(payload as string)).toMatchObject({
        sessionId: 'session-id',
        updates: { StartParams: { ReviewPolicy: 'manual', DisallowRequireForUserPrompt: disallow } },
      })
    }
  })

  it('设置广播或切换会话后重新显示实际开关值', () => {
    mocks.setting.DisallowRequireForUserPrompt = true
    const view = render(<AIInputSettingPopover visible />)
    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.allowUserPrompt' })).not.toBeChecked()
    mocks.setting = { ...mocks.setting, DisallowRequireForUserPrompt: false }
    view.rerender(<AIInputSettingPopover visible setVisible={() => {}} />)
    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.allowUserPrompt' })).toBeChecked()
  })

  it('正式会话尚未建立时禁用开关，避免丢失配置更新', () => {
    sessionStore.setState({ execute: true })
    mocks.sessionId = ''
    render(<AIInputSettingPopover visible />)
    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.allowUserPrompt' })).toBeDisabled()
  })

  it.each([false, true])('运行中切换命令规则（初始禁用：%s），关闭弹窗后提交', (disabled) => {
    mocks.setting.DisableCommandSecurityRules = disabled
    mocks.globalCommandSecurityDisabled = disabled
    mocks.activeChat = { SessionID: 'session-id', StartParams: { ReviewPolicy: 'manual' } }
    sessionStore.setState({ execute: true })
    render(<AIInputSettingPopover visible />)

    const control = screen.getByRole('switch', { name: 'AIReActTaskChatContent.enableCommandSecurityRules' })
    expect(control).toHaveProperty('checked', !disabled)
    fireEvent.click(control)
    expect(control).toHaveProperty('checked', disabled)
    expect(mocks.onSend).not.toHaveBeenCalled()
    expect(mocks.setAIGlobalConfig).not.toHaveBeenCalled()
    expect(mocks.setSetting).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('关闭设置'))

    expect(mocks.onSend).toHaveBeenCalledExactlyOnceWith({
      token: 'session-id',
      type: 'casual',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: AIInputEventHotPatchTypeEnum.HotPatchType_SyntaxFlowRules,
        Params: { DisableCommandSecurityRules: !disabled, DisableBuiltinSyntaxFlowRules: false },
      },
    })
    expect(mocks.setAIGlobalConfig).toHaveBeenCalledExactlyOnceWith({ DisableCommandSecurityRules: !disabled })
    expect(mocks.activeChat?.StartParams?.DisableCommandSecurityRules).toBe(!disabled)
  })

  it('命令执行安全规则切换后恢复原值，关闭弹窗不发送更新', () => {
    mocks.setting.DisableCommandSecurityRules = false
    sessionStore.setState({ execute: true })
    render(<AIInputSettingPopover visible />)

    const control = screen.getByRole('switch', { name: 'AIReActTaskChatContent.enableCommandSecurityRules' })
    fireEvent.click(control)
    fireEvent.click(control)
    fireEvent.click(screen.getByText('关闭设置'))

    expect(mocks.onSend).not.toHaveBeenCalled()
    expect(mocks.setSetting).not.toHaveBeenCalled()
    expect(mocks.setAIGlobalConfig).not.toHaveBeenCalled()
  })

  it('编辑其他设置不会清除命令规则草稿，新会话关闭后保存但不发送热更新', () => {
    mocks.setSetting.mockImplementation((update) => {
      mocks.setting = update(mocks.setting)
    })
    const view = render(<AIInputSettingPopover visible />)

    fireEvent.click(screen.getByRole('switch', { name: 'AIReActTaskChatContent.enableCommandSecurityRules' }))
    fireEvent.click(screen.getByRole('switch', { name: 'AIReActTaskChatContent.allowUserPrompt' }))
    view.rerender(<AIInputSettingPopover visible setVisible={() => {}} />)
    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.enableCommandSecurityRules' })).not.toBeChecked()
    expect(mocks.setAIGlobalConfig).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('关闭设置'))
    expect(mocks.onSend).not.toHaveBeenCalled()
    expect(mocks.setting.DisableCommandSecurityRules).toBe(true)
    expect(mocks.setAIGlobalConfig).toHaveBeenCalledExactlyOnceWith({ DisableCommandSecurityRules: true })
  })

  it('外部关闭弹窗时只提交一次命令执行安全规则草稿', () => {
    mocks.setting.DisableCommandSecurityRules = false
    mocks.activeChat = {
      SessionID: 'session-id',
      StartParams: { DisableCommandSecurityRules: false, DisableBuiltinSyntaxFlowRules: false },
    }
    sessionStore.setState({ execute: true })
    const view = render(<AIInputSettingPopover visible />)

    fireEvent.click(screen.getByRole('switch', { name: 'AIReActTaskChatContent.enableCommandSecurityRules' }))
    expect(mocks.onSend).not.toHaveBeenCalled()
    view.rerender(<AIInputSettingPopover visible={false} />)
    view.rerender(<AIInputSettingPopover visible={false} />)

    expect(mocks.onSend).toHaveBeenCalledExactlyOnceWith({
      token: 'session-id',
      type: 'casual',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: AIInputEventHotPatchTypeEnum.HotPatchType_SyntaxFlowRules,
        Params: { DisableCommandSecurityRules: true, DisableBuiltinSyntaxFlowRules: false },
      },
    })
    expect(mocks.setAIGlobalConfig).toHaveBeenCalledExactlyOnceWith({ DisableCommandSecurityRules: true })
  })

  it('紧凑布局关闭更多菜单卸载设置时提交命令规则草稿', () => {
    mocks.setting.DisableCommandSecurityRules = false
    sessionStore.setState({ execute: true })
    const view = render(<AIInputSettingPopover visible />)

    fireEvent.click(screen.getByRole('switch', { name: 'AIReActTaskChatContent.enableCommandSecurityRules' }))
    expect(mocks.onSend).not.toHaveBeenCalled()
    view.unmount()

    expect(mocks.onSend).toHaveBeenCalledExactlyOnceWith({
      token: 'session-id',
      type: 'casual',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: AIInputEventHotPatchTypeEnum.HotPatchType_SyntaxFlowRules,
        Params: { DisableCommandSecurityRules: true, DisableBuiltinSyntaxFlowRules: false },
      },
    })
    expect(mocks.setAIGlobalConfig).toHaveBeenCalledExactlyOnceWith({ DisableCommandSecurityRules: true })
  })

  it('提交前会话变为未就绪时提示失败，不保存规则变更', () => {
    mocks.setting.DisableCommandSecurityRules = false
    sessionStore.setState({ execute: true })
    render(<AIInputSettingPopover visible />)

    fireEvent.click(screen.getByRole('switch', { name: 'AIReActTaskChatContent.enableCommandSecurityRules' }))
    act(() => sessionStore.setState({ initLoading: true }))
    fireEvent.click(screen.getByText('关闭设置'))

    expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.sessionSyncFailed')
    expect(mocks.onSend).not.toHaveBeenCalled()
    expect(mocks.setSetting).not.toHaveBeenCalled()
    expect(mocks.setAIGlobalConfig).not.toHaveBeenCalled()
  })

  it('编辑过程中切换会话时不将草稿发送给新会话', () => {
    mocks.setting.DisableCommandSecurityRules = false
    sessionStore.setState({ execute: true })
    const view = render(<AIInputSettingPopover visible />)

    fireEvent.click(screen.getByRole('switch', { name: 'AIReActTaskChatContent.enableCommandSecurityRules' }))
    mocks.sessionId = 'another-session'
    view.rerender(<AIInputSettingPopover visible setVisible={() => {}} />)
    fireEvent.click(screen.getByText('关闭设置'))

    expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.sessionSyncFailed')
    expect(mocks.onSend).not.toHaveBeenCalled()
    expect(mocks.setAIGlobalConfig).not.toHaveBeenCalled()
  })

  it('命令执行安全规则热更新失败时恢复开关并提示', () => {
    mocks.setting.DisableCommandSecurityRules = false
    mocks.activeChat = {
      SessionID: 'session-id',
      StartParams: { DisableCommandSecurityRules: false, DisableBuiltinSyntaxFlowRules: false },
    }
    sessionStore.setState({ execute: true })
    mocks.onSend.mockReturnValue(false)
    render(<AIInputSettingPopover visible />)

    const control = screen.getByRole('switch', { name: 'AIReActTaskChatContent.enableCommandSecurityRules' })
    fireEvent.click(control)
    expect(mocks.onSend).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('关闭设置'))

    expect(mocks.onSend).toHaveBeenCalledExactlyOnceWith({
      token: 'session-id',
      type: 'casual',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: AIInputEventHotPatchTypeEnum.HotPatchType_SyntaxFlowRules,
        Params: { DisableCommandSecurityRules: true, DisableBuiltinSyntaxFlowRules: false },
      },
    })
    expect(control).toBeChecked()
    expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.sessionSyncFailed')
    expect(mocks.setSetting).not.toHaveBeenCalled()
    expect(mocks.setAIGlobalConfig).not.toHaveBeenCalled()
    expect(mocks.emit).not.toHaveBeenCalled()
  })

  it.each([false, true])('热更新已发送而全局保存失败时恢复原会话（按 key 重挂载切换会话：%s）', async (switched) => {
    const original = { DisableCommandSecurityRules: false, DisableBuiltinSyntaxFlowRules: true }
    const requestCache = new Map<string, Record<string, unknown>>([['session-id', { ...original }]])
    Object.assign(mocks.setting, original)
    mocks.activeChat = { SessionID: 'session-id', StartParams: original }
    mocks.setSetting.mockImplementation((update) => {
      mocks.setting = update(mocks.setting)
      requestCache.set(mocks.sessionId, { ...mocks.setting })
    })
    sessionStore.setState({ execute: true, currentChatStatus: { status: 'processing' } })
    let rejectSave!: (error: Error) => void
    mocks.setAIGlobalConfig.mockReturnValueOnce(new Promise((_resolve, reject) => (rejectSave = reject)))
    const view = render(<AIInputSettingPopover key="session-id" />)
    const switchName = 'AIReActTaskChatContent.enableCommandSecurityRules'

    fireEvent.click(screen.getByText('打开设置'))
    fireEvent.click(screen.getByRole('switch', { name: switchName }))
    fireEvent.click(screen.getByText('关闭设置'))
    expect(mocks.onSend.mock.calls[0][0].params.Params).toEqual({ ...original, DisableCommandSecurityRules: true })
    expect(mocks.setAIGlobalConfig).toHaveBeenCalledExactlyOnceWith({ DisableCommandSecurityRules: true })
    expect(mocks.activeChat?.StartParams?.DisableCommandSecurityRules).toBe(true)

    const newSession = { SessionID: 'another-session', StartParams: { DisableCommandSecurityRules: true } }
    if (switched) {
      mocks.sessionId = newSession.SessionID
      mocks.activeChat = newSession
      mocks.setting = { ...newSession.StartParams }
      requestCache.set(newSession.SessionID, { ...newSession.StartParams })
      sessionStore = createSessionStore()
      // 模拟父级按 key={activeChat.SessionID} 卸载会话 A、挂载会话 B
      view.rerender(<AIInputSettingPopover key={newSession.SessionID} visible />)
      expect(screen.getByRole('switch', { name: switchName })).not.toBeChecked()
    }
    await act(async () => rejectSave(new Error('write-failed')))

    expect(mocks.onSend).toHaveBeenCalledTimes(2)
    expect(mocks.onSend).toHaveBeenLastCalledWith({
      token: 'session-id',
      type: 'casual',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: AIInputEventHotPatchTypeEnum.HotPatchType_SyntaxFlowRules,
        Params: original,
      },
    })
    const expected = switched ? newSession.StartParams : original
    expect(mocks.activeChat?.StartParams).toEqual(expected)
    expect(mocks.setting).toMatchObject(expected)
    expect(requestCache.get(switched ? newSession.SessionID : 'session-id')).toMatchObject(expected)
    expect(mocks.globalCommandSecurityDisabled).toBe(false)
    expect(yakitNotify).toHaveBeenCalledWith('error', 'AIBashGuardRules.globalSaveFailed')
    if (!switched) view.rerender(<AIInputSettingPopover key="session-id" visible />)
    expect(screen.getByRole('switch', { name: switchName })).toHaveProperty('checked', !switched)
  })

  describe('会话跟随全局命令规则开关', () => {
    const hotpatch = (disabled: boolean, builtin = false) => ({
      token: 'session-id',
      type: 'casual',
      params: {
        IsConfigHotpatch: true,
        HotpatchType: AIInputEventHotPatchTypeEnum.HotPatchType_SyntaxFlowRules,
        Params: { DisableCommandSecurityRules: disabled, DisableBuiltinSyntaxFlowRules: builtin },
      },
    })

    beforeEach(() => {
      mocks.setSetting.mockImplementation((update) => {
        mocks.setting = update(mocks.setting)
      })
    })

    it.each([true, false])('已连接的空闲会话立即跟随全局变为 %s，且无需挂载设置弹窗', (disabled) => {
      mocks.globalCommandSecurityDisabled = disabled
      mocks.setting.DisableCommandSecurityRules = !disabled
      mocks.activeChat = {
        SessionID: 'session-id',
        StartParams: { DisableCommandSecurityRules: !disabled, DisableBuiltinSyntaxFlowRules: false },
      }
      sessionStore.setState({ execute: true })
      render(<CommandRulesSyncHost />)

      expect(mocks.onSend).toHaveBeenCalledExactlyOnceWith(hotpatch(disabled))
      expect(mocks.setting.DisableCommandSecurityRules).toBe(disabled)
      expect(mocks.activeChat?.StartParams?.DisableCommandSecurityRules).toBe(disabled)
    })

    it('任务运行中保持原值，任务结束后才跟随全局', () => {
      mocks.globalCommandSecurityDisabled = true
      mocks.setting.DisableCommandSecurityRules = false
      mocks.activeChat = {
        SessionID: 'session-id',
        StartParams: { DisableCommandSecurityRules: false, DisableBuiltinSyntaxFlowRules: false },
      }
      sessionStore.setState({ execute: true, currentChatStatus: { status: 'processing' } })
      render(<CommandRulesSyncHost />)

      expect(mocks.onSend).not.toHaveBeenCalled()
      expect(mocks.setting.DisableCommandSecurityRules).toBe(false)

      act(() => sessionStore.setState({ currentChatStatus: { status: 'idle' } }))
      expect(mocks.onSend).toHaveBeenCalledExactlyOnceWith(hotpatch(true))
      expect(mocks.setting.DisableCommandSecurityRules).toBe(true)
    })

    it('空闲会话等全局写入完成后才同步', () => {
      mocks.configSavePending = true
      mocks.globalCommandSecurityDisabled = true
      mocks.setting.DisableCommandSecurityRules = false
      sessionStore.setState({ execute: true })
      const view = render(<CommandRulesSyncHost />)
      expect(mocks.onSend).not.toHaveBeenCalled()

      mocks.configSavePending = false
      view.rerender(<CommandRulesSyncHost />)
      expect(mocks.onSend).toHaveBeenCalledExactlyOnceWith(hotpatch(true))
    })

    it('未连接的页面只同步页面设置，不发送热更新', () => {
      mocks.setting.DisableCommandSecurityRules = true
      render(<CommandRulesSyncHost />)

      expect(mocks.onSend).not.toHaveBeenCalled()
      expect(mocks.setting.DisableCommandSecurityRules).toBe(false)
    })

    it.each([true, false])('已连接的空闲会话跟随内置规则全局值 %s，总开关不变', (builtin) => {
      mocks.globalBuiltinDisabled = builtin
      mocks.setting.DisableCommandSecurityRules = false
      mocks.setting.DisableBuiltinSyntaxFlowRules = !builtin
      sessionStore.setState({ execute: true })
      render(<CommandRulesSyncHost />)

      expect(mocks.onSend).toHaveBeenCalledExactlyOnceWith(hotpatch(false, builtin))
      expect(mocks.setting.DisableBuiltinSyntaxFlowRules).toBe(builtin)
    })

    it('任务运行中内置规则保持原值，任务结束后才跟随全局', () => {
      mocks.globalBuiltinDisabled = true
      mocks.setting.DisableCommandSecurityRules = false
      mocks.setting.DisableBuiltinSyntaxFlowRules = false
      sessionStore.setState({ execute: true, currentChatStatus: { status: 'processing' } })
      render(<CommandRulesSyncHost />)

      expect(mocks.onSend).not.toHaveBeenCalled()
      expect(mocks.setting.DisableBuiltinSyntaxFlowRules).toBe(false)

      act(() => sessionStore.setState({ currentChatStatus: { status: 'idle' } }))
      expect(mocks.onSend).toHaveBeenCalledExactlyOnceWith(hotpatch(false, true))
      expect(mocks.setting.DisableBuiltinSyntaxFlowRules).toBe(true)
    })
  })

  it('全局关闭命令执行安全规则时开关展示为关闭', () => {
    mocks.globalCommandSecurityDisabled = true
    render(<AIInputSettingPopover visible />)

    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.enableCommandSecurityRules' })).not.toBeChecked()
  })

  it('会话未建立时禁用命令执行安全规则开关', () => {
    sessionStore.setState({ execute: true })
    mocks.sessionId = ''
    render(<AIInputSettingPopover visible />)

    expect(screen.getByRole('switch', { name: 'AIReActTaskChatContent.enableCommandSecurityRules' })).toBeDisabled()
  })
})
