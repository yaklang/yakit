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

const createInfo = (options?: { index: number; value?: string; prompt_title: string; prompt: string }[]) =>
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
      selectors: [{ value: 'continue', prompt: '继续执行', allow_extra_prompt: false }],
      options,
    },
  }) as unknown as AIChatQSData

const renderReview = (info: AIChatQSData) =>
  render(<AIReActChatReview info={info} chatType="reAct" expand renderNum={1} isEmbedded />)

describe('AIReActChatReview 安全规则拒绝执行', () => {
  it('点击拒绝执行时按 option value 发送交互消息', () => {
    renderReview(createInfo([{ index: 0, value: 'cancel', prompt_title: '拒绝执行', prompt: '拒绝执行' }]))

    fireEvent.click(screen.getByRole('button', { name: 'AIReActChatReview.rejectExecute' }))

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

  it('option 缺少 value 时按中文文案匹配并兜底为 cancel', () => {
    renderReview(createInfo([{ index: 0, prompt_title: '拒绝执行', prompt: '拒绝执行' }]))

    fireEvent.click(screen.getByRole('button', { name: 'AIReActChatReview.rejectExecute' }))

    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({ InteractiveJSONInput: JSON.stringify({ suggestion: 'cancel' }) }),
        optionValue: 'cancel',
      }),
    )
  })

  it('没有安全规则选项时不展示拒绝执行按钮', () => {
    renderReview(createInfo())

    expect(screen.queryByRole('button', { name: 'AIReActChatReview.rejectExecute' })).not.toBeInTheDocument()
    expect(onSend).not.toHaveBeenCalled()
  })
})
