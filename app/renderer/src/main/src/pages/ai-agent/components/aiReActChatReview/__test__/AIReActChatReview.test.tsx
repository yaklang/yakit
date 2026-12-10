import '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import type { AIChatQSData } from '@/pages/ai-re-act/hooks/aiRender'
import { AIReActChatReview } from '../AIReActChatReview'

const store = createStore(() => ({
  execute: false,
  currentChatStatus: { status: 'processing' },
  updateStateCount: vi.fn(),
}))
const onSend = vi.fn()

vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => store,
  useCurrentRawData: () => ({}),
}))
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
    chatType: 'reAct',
    data: {
      id: 'review-1',
      tool: 'bash',
      tool_description: '',
      reason: '命中危险命令规则',
      params: { command: 'rm -rf /' },
      selectors,
    },
  }) as unknown as AIChatQSData

const createInteractiveReview = (data: Record<string, any>) =>
  ({
    id: 'review-1',
    type: 'require_user_interactive',
    chatType: 'reAct',
    data: {
      id: 'review-1',
      prompt: '规则权限策略命中，需要确认',
      ...data,
    },
  }) as unknown as AIChatQSData

const renderReview = (info: AIChatQSData) =>
  render(<AIReActChatReview info={info} chatType="reAct" expand renderNum={1} isEmbedded />)

describe('AIReActChatReview 安全规则拒绝执行', () => {
  it('拒绝选项来自 selectors 且 allow_extra_prompt=false 时直接发送', () => {
    renderReview(createToolReview(reviewSelectors))

    fireEvent.click(screen.getByRole('button', { name: '拒绝执行' }))

    expect(onSend).toHaveBeenCalledExactlyOnceWith({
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

    expect(screen.queryByRole('button', { name: '拒绝执行' })).not.toBeInTheDocument()
    expect(onSend).not.toHaveBeenCalled()
  })
})

describe('AIReActChatReview 人工询问 selectors', () => {
  it('按 allow_extra_prompt 区分列表选项与直接按钮', () => {
    renderReview(createInteractiveReview({ selectors: reviewSelectors }))

    // allow_extra_prompt=true 的选项进入列表
    expect(screen.getByRole('button', { name: '工具选择不当' })).toBeInTheDocument()
    // allow_extra_prompt=false 的选项直接展示；旧版自由文本提交不再出现
    expect(screen.getByRole('button', { name: '同意工具使用' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '拒绝执行' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'YakitButton.submitted' })).not.toBeInTheDocument()
  })

  it('点击拒绝执行直接发送交互消息', () => {
    renderReview(createInteractiveReview({ selectors: reviewSelectors }))

    fireEvent.click(screen.getByRole('button', { name: '拒绝执行' }))

    expect(onSend).toHaveBeenCalledExactlyOnceWith({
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
