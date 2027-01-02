import React from 'react'
import '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import type { AIChatQSData } from '@/pages/ai-re-act/hooks/aiRender'
import { AIReActTaskChatReview } from '../../../aiAgentChat/AIAgentChat'
import { AIReActChatReview } from '../AIReActChatReview'

const rawData = { contents: new Map<string, AIChatQSData>() }
const store = createStore(() => ({
  execute: false,
  currentReviewDetail: { token: 'review-1', renderNum: 0 },
  currentChatStatus: { status: 'processing' },
  updateStateCount: vi.fn(),
}))
const onSend = vi.fn(() => true)

vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => store,
  useCurrentRawData: () => rawData,
  useCurrentMeta: () => ({}),
}))
vi.mock('@/pages/ai-re-act/hooks/useStartAIChat', () => ({}))
vi.mock('../../../aiChatContent/AIChatContent', () => ({}))
vi.mock('../../../aiTriageChatTemplate/AITriageChatTemplate', () => ({}))
vi.mock('../../../aiModelList/utils', () => ({}))
vi.mock('../../../aiToolList/utils', () => ({}))
vi.mock('../../../components/aiMilkdownInput/utils', () => ({}))
vi.mock('@/components/yakitUI/YakitHint/YakitHint', () => ({}))
vi.mock('@/components/yakitUI/YakitCheckbox/YakitCheckbox', () => ({}))
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({}))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({ children, disabled, onClick }: any) => (
    <button disabled={disabled} onClick={onClick}>
      {children}
    </button>
  ),
}))
vi.mock('@/components/yakitUI/YakitPopover/YakitPopover', () => ({ YakitPopover: ({ children }: any) => children }))
vi.mock('@/components/yakitUI/YakitSpin/YakitSpin', () => ({ YakitSpin: ({ children }: any) => children }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/pages/ai-agent/utils', () => ({}))
vi.mock('@/pages/plugins/editDetails/utils', () => ({}))
vi.mock('@/pages/plugins/utils', () => ({}))
vi.mock('@/pages/KnowledgeBase/hooks/useKnowledgeBase', () => ({}))
vi.mock('@/pages/digitalEmployee/DigitalEmployeeContext', () => ({}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentSessionId', () => ({ default: () => 'session-1' }))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: { closeChatReview: vi.fn() },
}))
vi.mock('../../../useContext/useDispatcher', () => ({ default: () => ({ onSend }) }))
vi.mock('@/pages/ai-agent/aiPlanReviewTree/AIPlanReviewTree', () => ({ default: () => null }))
vi.mock('@/pages/plugins/operator/localPluginExecuteDetailHeard/LocalPluginExecuteDetailHeard', () => ({
  ExecuteEnterNodeByPluginParams: () => null,
}))
vi.mock('@/pages/ai-agent/grpc', () => ({ grpcGetAIForge: vi.fn() }))
// 导入链会带上 yakEditor（顶层 setTimeout 调 ipcRenderer.invoke）与 lottie-web（探测 canvas 2d），
// 本用例不渲染编辑器/动画，按仓库既有测试约定置空。
vi.mock('@/utils/monacoSpec/yakEditor', () => ({}))
vi.mock('lottie-web', () => ({}))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

afterEach(() => {
  cleanup()
  rawData.contents.clear()
  store.setState({ currentReviewDetail: { token: 'review-1', renderNum: 0 } })
  onSend.mockClear()
})

const reviewSelectors = [
  { value: 'wrong_tool', prompt: '工具选择不当', prompt_english: 'Wrong tool', allow_extra_prompt: true },
  { value: 'continue', prompt: '同意工具使用', prompt_english: 'Continue', allow_extra_prompt: false },
  { value: 'cancel', prompt: '拒绝执行', prompt_english: 'Reject execution', allow_extra_prompt: false },
]

const createToolReview = (selectors: any[]) =>
  ({
    id: 'review-1',
    type: 'tool_use_review_require',
    chatType: 'casual',
    data: {
      id: 'review-1',
      tool: 'bash',
      tool_description: '',
      reason: '命中危险命令规则',
      params: { command: 'echo example' },
      selectors,
    },
  }) as unknown as AIChatQSData

const createInteractiveReview = (data: Record<string, any>, id = 'review-1') =>
  ({
    id,
    type: 'require_user_interactive',
    chatType: 'casual',
    data: {
      id,
      prompt: '规则权限策略命中，需要确认',
      ...data,
    },
  }) as unknown as AIChatQSData

const renderReview = (info: AIChatQSData) => {
  rawData.contents.set(info.id, info)
  return render(<AIReActChatReview info={info} chatType="casual" expand renderNum={1} isEmbedded />)
}

describe('连续审批', () => {
  const showReview = (info: AIChatQSData) => {
    rawData.contents.set(info.id, info)
    act(() => store.setState({ currentReviewDetail: { token: info.id, renderNum: 0 } }))
  }

  it('相同 renderNum 下切换到仅可拒绝的审批，不保留上一个立即执行按钮', () => {
    showReview(createInteractiveReview({ prompt: '请求 A', selectors: reviewSelectors }))
    render(<AIReActTaskChatReview />)
    expect(screen.getByRole('button', { name: 'YakitButton.runNow' })).toBeInTheDocument()

    const selectors = reviewSelectors.filter((item) => item.value === 'cancel')
    showReview(createInteractiveReview({ prompt: '请求 B', selectors }, 'review-2'))

    expect(screen.queryByRole('button', { name: 'YakitButton.runNow' })).not.toBeInTheDocument()
    expect(screen.queryByText('请求 A')).not.toBeInTheDocument()
    expect(screen.getByText('请求 B')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '拒绝执行' }))
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({
          InteractiveId: 'review-2',
          InteractiveJSONInput: JSON.stringify({ suggestion: 'cancel' }),
        }),
      }),
    )
  })

  it('新审批展示自己的正文，清除上一次审批的折叠和反馈编辑状态', () => {
    showReview(createInteractiveReview({ prompt: '请求 A', selectors: reviewSelectors }))
    render(<AIReActTaskChatReview />)
    fireEvent.click(screen.getByRole('button', { name: '工具选择不当' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '给 A 的反馈' } })
    fireEvent.click(screen.getByRole('button', { name: 'AIReActTaskChatReview.hideReview' }))

    showReview(createInteractiveReview({ prompt: '请求 B', selectors: reviewSelectors }, 'review-2'))

    expect(screen.getByText('请求 B')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AIReActTaskChatReview.hideReview' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.runNow' }))
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({
          InteractiveId: 'review-2',
          InteractiveJSONInput: JSON.stringify({ suggestion: 'continue' }),
        }),
      }),
    )
  })

  it('点击前已撤回 continue 时不提交缓存的同意操作', () => {
    const selectors = [...reviewSelectors]
    showReview(createInteractiveReview({ selectors }))
    render(<AIReActTaskChatReview />)
    const button = screen.getByRole('button', { name: 'YakitButton.runNow' })

    selectors.splice(0, selectors.length)
    fireEvent.click(button)
    expect(onSend).not.toHaveBeenCalled()
  })

  it('同一 ID 重新下发时，旧按钮失效，刷新后的按钮可操作新内容', () => {
    showReview(createInteractiveReview({ prompt: '请求 A', selectors: reviewSelectors }))
    render(<AIReActTaskChatReview />)
    const button = screen.getByRole('button', { name: 'YakitButton.runNow' })

    const next = createInteractiveReview({ prompt: '请求 B', selectors: reviewSelectors })
    rawData.contents.set(next.id, next)
    fireEvent.click(button)
    expect(onSend).not.toHaveBeenCalled()

    showReview(next)
    expect(screen.getByText('请求 B')).toBeInTheDocument()
    expect(button).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.runNow' }))
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith(expect.objectContaining({ optionValue: 'continue' }))
  })

  it('同一审批仅更新 renderNum 时保留反馈草稿', () => {
    showReview(createToolReview(reviewSelectors))
    render(<AIReActTaskChatReview />)
    fireEvent.click(screen.getByRole('button', { name: '工具选择不当' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '保留反馈' } })

    act(() => store.setState({ currentReviewDetail: { token: 'review-1', renderNum: 1 } }))

    expect(screen.getByRole('textbox')).toHaveValue('保留反馈')
    expect(onSend).not.toHaveBeenCalled()
  })
})

describe('AIReActChatReview 安全规则拒绝执行', () => {
  it('拒绝选项来自 selectors 且 allow_extra_prompt=false 时直接发送', () => {
    renderReview(createToolReview(reviewSelectors))

    fireEvent.click(screen.getByRole('button', { name: '拒绝执行' }))

    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith({
      token: 'session-1',
      type: 'casual',
      params: {
        IsInteractiveMessage: true,
        InteractiveId: 'review-1',
        InteractiveJSONInput: JSON.stringify({ suggestion: 'cancel' }),
      },
      optionValue: 'cancel',
    })
  })

  it('没有 cancel selector 时不展示拒绝执行按钮', () => {
    renderReview(createToolReview(reviewSelectors.filter((item) => item.value !== 'cancel')))

    expect(screen.getByRole('button', { name: 'YakitButton.runNow' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '拒绝执行' })).not.toBeInTheDocument()
    expect(onSend).not.toHaveBeenCalled()
  })
})

describe('AIReActChatReview 人工询问 selectors', () => {
  it('手动审批显示工具和参数，替换掉的选项不能再点击', () => {
    const info = createInteractiveReview({
      selectors: reviewSelectors,
      tool: 'read_notes',
      params: { page: 'example' },
      force_manual_review: true,
    })
    renderReview(info)
    expect(screen.getByText('read_notes')).toBeInTheDocument()
    expect(screen.getByText(/"page": "example"/)).toBeInTheDocument()
    const approve = screen.getByRole('button', { name: 'YakitButton.runNow' })
    if (info.type !== 'require_user_interactive') throw new Error('Expected interactive review')
    info.data.selectors = []
    fireEvent.click(approve)
    expect(onSend).not.toHaveBeenCalled()
  })

  it('continue 只显示一个立即执行按钮，保留反馈选项和拒绝执行', () => {
    renderReview(createInteractiveReview({ selectors: reviewSelectors }))

    expect(screen.getByRole('button', { name: '工具选择不当' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '同意工具使用' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '拒绝执行' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'YakitButton.submitted' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.runNow' }))
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith({
      token: 'session-1',
      type: 'casual',
      params: {
        IsInteractiveMessage: true,
        InteractiveId: 'review-1',
        InteractiveJSONInput: JSON.stringify({ suggestion: 'continue' }),
      },
      optionValue: 'continue',
    })
  })

  it('没有 continue 时仍可拒绝，不额外提供立即执行', () => {
    renderReview(createInteractiveReview({ selectors: reviewSelectors.filter((item) => item.value !== 'continue') }))

    expect(screen.getByRole('button', { name: '拒绝执行' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'YakitButton.runNow' })).not.toBeInTheDocument()
  })

  it('填写反馈时点击立即执行不会误批准', () => {
    renderReview(createInteractiveReview({ selectors: reviewSelectors }))

    fireEvent.click(screen.getByRole('button', { name: '工具选择不当' }))
    expect(screen.queryByRole('button', { name: 'YakitButton.runNow' })).toBeNull()
    expect(onSend).not.toHaveBeenCalled()
  })

  it('允许补充说明的 continue 仍打开输入框', () => {
    const selectors = [{ value: 'continue', prompt: '补充说明', allow_extra_prompt: true }]
    renderReview(createInteractiveReview({ selectors }))

    expect(screen.queryByRole('button', { name: 'YakitButton.runNow' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '补充说明' }))
    expect(screen.getByRole('textbox')).toBeInTheDocument()
    expect(onSend).not.toHaveBeenCalled()
  })

  it('点击拒绝执行直接发送交互消息', () => {
    renderReview(createInteractiveReview({ selectors: reviewSelectors }))

    fireEvent.click(screen.getByRole('button', { name: '拒绝执行' }))

    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith({
      token: 'session-1',
      type: 'casual',
      params: {
        IsInteractiveMessage: true,
        InteractiveId: 'review-1',
        InteractiveJSONInput: JSON.stringify({ suggestion: 'cancel' }),
      },
      optionValue: 'cancel',
    })
  })

  it('澄清等旧版交互仍使用 options 渲染快捷选项', () => {
    renderReview(
      createInteractiveReview({
        options: [{ index: 0, prompt_title: '选项A', prompt: '选项A' }],
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: '选项A' }))
    const submit = screen.getByRole('button', { name: 'YakitButton.submitted' })
    expect(submit).not.toBeDisabled()
    fireEvent.click(submit)

    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({ InteractiveJSONInput: JSON.stringify({ suggestion: '选项A:' }) }),
        optionValue: '选项A',
      }),
    )
  })
})
